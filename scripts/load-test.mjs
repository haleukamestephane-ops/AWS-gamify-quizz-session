import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { SESSION_STATES, SYMBOL_IDS, TRANSITION_ACTIONS } from '../packages/shared/constants.js';
import { createQuizServer } from '../packages/backend/app.js';
import { createMemoryStore } from '../packages/backend/store.js';

const PLAYER_COUNT = Number(process.env.LOAD_PLAYERS || 500);
const TARGET_HTTP = process.env.TARGET_HTTP || '';
const TARGET_WS = process.env.TARGET_WS || '';

function percentile(sortedNums, p) {
  if (sortedNums.length === 0) return 0;
  const idx = Math.min(sortedNums.length - 1, Math.floor((p / 100) * sortedNums.length));
  return sortedNums[idx];
}

async function startEmbeddedIfNeeded() {
  if (TARGET_HTTP && TARGET_WS) {
    return { httpBase: TARGET_HTTP, wsBase: TARGET_WS, cleanup: async () => {} };
  }
  const store = createMemoryStore();
  const ctx = createQuizServer({ store });
  await new Promise((resolve) => ctx.server.listen(0, '127.0.0.1', 1024, resolve));
  const { port } = ctx.server.address();
  return {
    httpBase: `http://127.0.0.1:${port}`,
    wsBase: `ws://127.0.0.1:${port}/ws`,
    cleanup: async () => {
      ctx.gameEngine.destroy();
      ctx.wsHub.stopHeartbeat();
      ctx.wss.close();
      ctx.server.close();
    },
  };
}

async function postJson(url, body, bearer = '', expectedStatus = null) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (expectedStatus !== null) {
    assert.equal(res.status, expectedStatus, `Expected ${expectedStatus} on ${url}, got ${res.status}`);
    return data;
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} on ${url}: ${JSON.stringify(data)}`);
  }
  return data;
}

async function run() {
  const env = await startEmbeddedIfNeeded();
  const startAll = performance.now();

  try {
    console.log(`[LoadTest] Target: ${env.httpBase} | Virtual Players: ${PLAYER_COUNT}`);

    // 1. Create session & open lobby
    const session = await postJson(`${env.httpBase}/api/sessions`, {
      title: `Stress Test (${PLAYER_COUNT} Players)`,
    });
    const { sessionId, adminToken } = session;

    await postJson(
      `${env.httpBase}/api/sessions/${sessionId}/transition`,
      { action: TRANSITION_ACTIONS.OPEN_LOBBY },
      adminToken,
    );

    // 2. Register virtual players in batches of 50
    const regStart = performance.now();
    const players = [];
    for (let i = 0; i < PLAYER_COUNT; i += 50) {
      const batch = [];
      for (let j = i; j < Math.min(i + 50, PLAYER_COUNT); j += 1) {
        batch.push(
          postJson(`${env.httpBase}/api/sessions/${sessionId}/register`, {
            nickname: `Student_${j + 1}`,
          }),
        );
      }
      players.push(...(await Promise.all(batch)));
    }
    console.log(
      `[LoadTest] Registered ${players.length} players in ${Math.round(performance.now() - regStart)}ms`,
    );

    // Verify duplicate nickname rejection under concurrency
    const dupProbes = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        postJson(
          `${env.httpBase}/api/sessions/${sessionId}/register`,
          { nickname: `student_${idx + 1}` },
          '',
          409,
        ),
      ),
    );
    assert.ok(dupProbes.every((d) => d.error === 'NICKNAME_TAKEN'));

    // 3. Freeze lobby
    await postJson(
      `${env.httpBase}/api/sessions/${sessionId}/transition`,
      { action: TRANSITION_ACTIONS.FREEZE_LOBBY },
      adminToken,
    );

    // 4. Connect Stage + Admin + all player WebSockets
    const wsStart = performance.now();
    const stageSocket = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${env.wsBase}?sessionId=${encodeURIComponent(sessionId)}&role=STAGE`);
      const states = [];
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString('utf8'));
        if (msg.type === 'STATE_SYNC') states.push(msg);
      });
      ws.once('open', () => resolve({ ws, states }));
      ws.once('error', reject);
    });

    const sockets = [];
    for (let i = 0; i < players.length; i += 50) {
      const batch = players.slice(i, i + 50).map(
        (p) =>
          new Promise((resolve, reject) => {
            const ws = new WebSocket(`${env.wsBase}?token=${encodeURIComponent(p.sessionToken)}`);
            const state = {
              player: p,
              ws,
              acksByQ: new Map(),
              revealsByQ: new Map(),
              activeQs: new Set(),
              podiumMsg: null,
              ackTimes: [],
            };
            ws.on('message', (raw) => {
              const msg = JSON.parse(raw.toString('utf8'));
              if (msg.type === 'ANSWER_ACK') {
                if (!state.acksByQ.has(msg.questionIndex)) {
                  state.acksByQ.set(msg.questionIndex, msg);
                  state.ackTimes.push(performance.now());
                }
              } else if (msg.type === 'STATE_SYNC') {
                if (msg.state === SESSION_STATES.QUESTION_ACTIVE) {
                  state.activeQs.add(msg.questionIndex);
                } else if (msg.state === SESSION_STATES.QUESTION_REVEAL) {
                  state.revealsByQ.set(msg.questionIndex, msg);
                } else if (msg.state === SESSION_STATES.PODIUM_FINAL) {
                  state.podiumMsg = msg;
                }
              }
            });
            ws.once('open', () => resolve(state));
            ws.once('error', reject);
          }),
      );
      sockets.push(...(await Promise.all(batch)));
    }
    console.log(
      `[LoadTest] Connected ${sockets.length} player sockets + stage in ${Math.round(performance.now() - wsStart)}ms`,
    );

    // Run 2 full question rounds at full concurrency
    for (let qIdx = 0; qIdx < 2; qIdx += 1) {
      const action =
        qIdx === 0 ? TRANSITION_ACTIONS.START_QUESTION : TRANSITION_ACTIONS.NEXT_QUESTION;
      await postJson(
        `${env.httpBase}/api/sessions/${sessionId}/transition`,
        { action },
        adminToken,
      );
      await postJson(
        `${env.httpBase}/api/sessions/${sessionId}/transition`,
        { action: TRANSITION_ACTIONS.START_QUESTION },
        adminToken,
      );

      // Wait until all sockets receive QUESTION_ACTIVE
      const activeDeadline = Date.now() + 6000;
      while (Date.now() < activeDeadline) {
        if (sockets.every((s) => s.activeQs.has(qIdx))) break;
        await new Promise((r) => setTimeout(r, 25));
      }
      const activeHits = sockets.filter((s) => s.activeQs.has(qIdx)).length;
      assert.equal(activeHits, PLAYER_COUNT, `Q${qIdx + 1}: Not all sockets got QUESTION_ACTIVE`);

      // Fire simultaneous SUBMIT_ANSWER + duplicate replay probe
      const burstStart = performance.now();
      for (let i = 0; i < sockets.length; i += 1) {
        const s = sockets[i];
        const chosen = SYMBOL_IDS[(i + qIdx) % 4];
        const elapsed = 250 + ((i * 19) % 4500);
        s.ws.send(
          JSON.stringify({
            action: 'SUBMIT_ANSWER',
            sessionId,
            questionIndex: qIdx,
            selectedSymbol: chosen,
            timeElapsedMs: elapsed,
          }),
        );
        // Immediate duplicate replay probe
        s.ws.send(
          JSON.stringify({
            action: 'SUBMIT_ANSWER',
            sessionId,
            questionIndex: qIdx,
            selectedSymbol: SYMBOL_IDS[(i + qIdx + 1) % 4],
            timeElapsedMs: elapsed + 50,
          }),
        );
      }

      const settleDeadline = Date.now() + 10000;
      while (Date.now() < settleDeadline) {
        const acked = sockets.filter((s) => s.acksByQ.has(qIdx)).length;
        const revealed = sockets.filter((s) => s.revealsByQ.has(qIdx)).length;
        if (acked === PLAYER_COUNT && revealed === PLAYER_COUNT) break;
        await new Promise((r) => setTimeout(r, 30));
      }

      const settleMs = Math.round(performance.now() - burstStart);
      const acked = sockets.filter((s) => s.acksByQ.has(qIdx)).length;
      const revealed = sockets.filter((s) => s.revealsByQ.has(qIdx)).length;
      assert.equal(acked, PLAYER_COUNT, `Q${qIdx + 1}: Dropped ANSWER_ACK`);
      assert.equal(revealed, PLAYER_COUNT, `Q${qIdx + 1}: Dropped QUESTION_REVEAL`);

      for (let i = 0; i < sockets.length; i += 1) {
        assert.equal(sockets[i].acksByQ.get(qIdx)?.lockedSymbol, SYMBOL_IDS[(i + qIdx) % 4]);
      }

      const sampleReveal = sockets[0].revealsByQ.get(qIdx);
      const distSum = Object.values(sampleReveal.distribution).reduce((a, b) => a + b, 0);
      assert.equal(distSum, PLAYER_COUNT, `Q${qIdx + 1}: Distribution sum mismatch`);

      const ackLatencies = sockets
        .map((s) => Math.round((s.ackTimes[qIdx] || burstStart) - burstStart))
        .sort((a, b) => a - b);

      console.log(
        `[LoadTest] Q${qIdx + 1}: ${PLAYER_COUNT}/${PLAYER_COUNT} ACKs & Reveals in ${settleMs}ms | ACK p50=${percentile(ackLatencies, 50)}ms p95=${percentile(ackLatencies, 95)}ms p99=${percentile(ackLatencies, 99)}ms`,
      );
    }

    // Finish game -> verify PODIUM_FINAL across Stage + all 500 Players
    await postJson(
      `${env.httpBase}/api/sessions/${sessionId}/transition`,
      { action: TRANSITION_ACTIONS.FINISH_GAME },
      adminToken,
    );

    const podiumDeadline = Date.now() + 6000;
    while (Date.now() < podiumDeadline) {
      if (sockets.every((s) => Boolean(s.podiumMsg))) break;
      await new Promise((r) => setTimeout(r, 30));
    }

    const podiumHits = sockets.filter((s) => Boolean(s.podiumMsg)).length;
    assert.equal(podiumHits, PLAYER_COUNT, 'Not all players received PODIUM_FINAL');

    const finalStagePodium = stageSocket.states.find((m) => m.state === SESSION_STATES.PODIUM_FINAL);
    assert.ok(finalStagePodium, 'Stage socket missed PODIUM_FINAL');
    assert.equal(finalStagePodium.podiumTop3.length, 3);
    assert.ok(finalStagePodium.podiumTop3[0].score >= finalStagePodium.podiumTop3[1].score);
    assert.ok(finalStagePodium.podiumTop3[1].score >= finalStagePodium.podiumTop3[2].score);

    console.log(
      `[LoadTest] Top 3 Winners:`,
      finalStagePodium.podiumTop3.map((w) => `#${w.rank} ${w.nickname} (${w.score} pts)`),
    );
    console.log(`[LoadTest] Telemetry:`, finalStagePodium.telemetry);

    stageSocket.ws.close();
    for (const s of sockets) s.ws.close();
    console.log(`[LoadTest] PASSED (${PLAYER_COUNT} players x 2 rounds) in ${Math.round(performance.now() - startAll)}ms`);
  } finally {
    await env.cleanup();
  }
}

run().catch((err) => {
  console.error('[LoadTest] FAILED:', err);
  process.exit(1);
});

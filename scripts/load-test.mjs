import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { SESSION_STATES, SYMBOL_IDS, TRANSITION_ACTIONS } from '../packages/shared/constants.js';
import { createQuizServer } from '../packages/backend/app.js';
import { createMemoryStore } from '../packages/backend/store.js';

const PLAYER_COUNT = Number(process.env.LOAD_PLAYERS || 300);
const TARGET_HTTP = process.env.TARGET_HTTP || '';
const TARGET_WS = process.env.TARGET_WS || '';

async function startEmbeddedIfNeeded() {
  if (TARGET_HTTP && TARGET_WS) {
    return { httpBase: TARGET_HTTP, wsBase: TARGET_WS, cleanup: async () => {} };
  }
  const store = createMemoryStore();
  const ctx = createQuizServer({ store });
  await new Promise((resolve) => ctx.server.listen(0, '127.0.0.1', resolve));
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

async function postJson(url, body, bearer = '') {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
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
      title: `Load Test (${PLAYER_COUNT} Players)`,
    });
    const { sessionId, adminToken } = session;

    await postJson(
      `${env.httpBase}/api/sessions/${sessionId}/transition`,
      { action: TRANSITION_ACTIONS.OPEN_LOBBY },
      adminToken,
    );

    // 2. Register 300 virtual players in batched concurrency of 50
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

    // 3. Freeze lobby
    await postJson(
      `${env.httpBase}/api/sessions/${sessionId}/transition`,
      { action: TRANSITION_ACTIONS.FREEZE_LOBBY },
      adminToken,
    );

    // 4. Connect 300 WebSockets (in batches of 50 to respect Windows loopback SYN backlog)
    const wsStart = performance.now();
    const sockets = [];
    for (let i = 0; i < players.length; i += 50) {
      const batch = players.slice(i, i + 50).map(
        (p) =>
          new Promise((resolve, reject) => {
            const ws = new WebSocket(`${env.wsBase}?token=${encodeURIComponent(p.sessionToken)}`);
            const state = {
              player: p,
              ws,
              acks: [],
              reveals: [],
              activeReceived: false,
            };
            ws.on('message', (raw) => {
              const msg = JSON.parse(raw.toString('utf8'));
              if (msg.type === 'ANSWER_ACK') {
                state.acks.push(msg);
              } else if (msg.type === 'STATE_SYNC') {
                if (msg.state === SESSION_STATES.QUESTION_ACTIVE) state.activeReceived = true;
                if (msg.state === SESSION_STATES.QUESTION_REVEAL) state.reveals.push(msg);
              }
            });
            ws.once('open', () => resolve(state));
            ws.once('error', reject);
          }),
      );
      sockets.push(...(await Promise.all(batch)));
    }
    console.log(
      `[LoadTest] Connected ${sockets.length} WebSockets in ${Math.round(performance.now() - wsStart)}ms`,
    );

    // 5. Start question -> preview -> active
    await postJson(
      `${env.httpBase}/api/sessions/${sessionId}/transition`,
      { action: TRANSITION_ACTIONS.START_QUESTION },
      adminToken,
    );
    await postJson(
      `${env.httpBase}/api/sessions/${sessionId}/transition`,
      { action: TRANSITION_ACTIONS.START_QUESTION },
      adminToken,
    );

    // Wait briefly for QUESTION_ACTIVE fan-out
    await new Promise((r) => setTimeout(r, 150));

    const activeBroadcastHits = sockets.filter((s) => s.activeReceived).length;
    console.log(`[LoadTest] QUESTION_ACTIVE received by ${activeBroadcastHits}/${PLAYER_COUNT}`);
    assert.equal(activeBroadcastHits, PLAYER_COUNT, 'Not all sockets received QUESTION_ACTIVE');

    // 6. Fire 300 simultaneous SUBMIT_ANSWER events + 300 duplicate replay probes
    const submitStart = performance.now();
    await Promise.all(
      sockets.map((s, idx) => {
        const chosen = SYMBOL_IDS[idx % 4];
        const elapsed = 300 + ((idx * 17) % 4500);
        const payload = JSON.stringify({
          action: 'SUBMIT_ANSWER',
          sessionId,
          questionIndex: 0,
          selectedSymbol: chosen,
          timeElapsedMs: elapsed,
        });
        // Send real answer + immediate duplicate replay to verify atomic idempotency
        s.ws.send(payload);
        s.ws.send(
          JSON.stringify({
            action: 'SUBMIT_ANSWER',
            sessionId,
            questionIndex: 0,
            selectedSymbol: SYMBOL_IDS[(idx + 1) % 4],
            timeElapsedMs: elapsed + 50,
          }),
        );
        return Promise.resolve();
      }),
    );

    // Wait for all ACKs and auto-reveal
    const waitDeadline = Date.now() + 8000;
    while (Date.now() < waitDeadline) {
      const acked = sockets.filter((s) => s.acks.length >= 1).length;
      const revealed = sockets.filter((s) => s.reveals.length >= 1).length;
      if (acked === PLAYER_COUNT && revealed === PLAYER_COUNT) break;
      await new Promise((r) => setTimeout(r, 50));
    }

    const submitDuration = Math.round(performance.now() - submitStart);
    const ackedCount = sockets.filter((s) => s.acks.length >= 1).length;
    const revealedCount = sockets.filter((s) => s.reveals.length >= 1).length;

    // Verify locked symbol matches first submission (no overwrite from duplicate replay)
    for (let i = 0; i < sockets.length; i += 1) {
      assert.equal(sockets[i].acks[0]?.lockedSymbol, SYMBOL_IDS[i % 4]);
    }

    // Verify exact answer distribution count equals PLAYER_COUNT (300, NOT 600)
    const sampleReveal = sockets[0].reveals[0];
    const distTotal = Object.values(sampleReveal.distribution).reduce((a, b) => a + b, 0);

    console.log(`[LoadTest] 300 ACKs + Reveal settled in ${submitDuration}ms`);
    console.log(`[LoadTest] ACKs: ${ackedCount}/${PLAYER_COUNT} | Reveals: ${revealedCount}/${PLAYER_COUNT}`);
    console.log(`[LoadTest] Distribution sum: ${distTotal} (expected ${PLAYER_COUNT})`);
    console.log(`[LoadTest] Telemetry:`, sampleReveal.telemetry);

    assert.equal(ackedCount, PLAYER_COUNT, 'Dropped ANSWER_ACK packets detected');
    assert.equal(revealedCount, PLAYER_COUNT, 'Dropped QUESTION_REVEAL packets detected');
    assert.equal(distTotal, PLAYER_COUNT, 'Idempotency check failed: duplicate answers recorded');

    for (const s of sockets) s.ws.close();
    console.log(`[LoadTest] PASSED in ${Math.round(performance.now() - startAll)}ms`);
  } finally {
    await env.cleanup();
  }
}

run().catch((err) => {
  console.error('[LoadTest] FAILED:', err);
  process.exit(1);
});

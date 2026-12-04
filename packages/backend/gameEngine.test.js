import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { SESSION_STATES, TRANSITION_ACTIONS } from '@aws-gamify/shared';
import { createMemoryStore } from './store.js';
import { createQuizServer } from './app.js';
import { translateBatch } from './translate.js';

async function startTestServer() {
  const store = createMemoryStore();
  const ctx = createQuizServer({ store });
  await new Promise((resolve) => ctx.server.listen(0, '127.0.0.1', resolve));
  const addr = ctx.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
  return { ...ctx, baseUrl, wsUrl };
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString('utf8')));
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

async function waitForMessage(messages, predicate, timeoutMs = 4500) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = messages.find(predicate);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('Timed out waiting for WebSocket message');
}

test('full session FSM, registration freeze, idempotent answers, and personalized reveal', async (t) => {
  const srv = await startTestServer();
  t.after(() => {
    srv.gameEngine.destroy();
    srv.wsHub.stopHeartbeat();
    srv.wss.close();
    srv.server.close();
  });

  // 1. Create session
  const createRes = await fetch(`${srv.baseUrl}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Test AWS Quiz' }),
  });
  assert.equal(createRes.status, 201);
  const { sessionId, adminToken } = await createRes.json();

  // 2. Open Lobby
  const openRes = await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: TRANSITION_ACTIONS.OPEN_LOBBY }),
  });
  assert.equal(openRes.status, 200);

  // 3. Register two players (rejecting duplicate nicknames case-insensitively)
  const p1Res = await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname: 'Alice' }),
  });
  assert.equal(p1Res.status, 201);
  const p1 = await p1Res.json();
  assert.equal(p1.nickname, 'Alice');

  const dupRes = await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname: 'alice' }),
  });
  assert.equal(dupRes.status, 409);
  const dupBody = await dupRes.json();
  assert.equal(dupBody.error, 'NICKNAME_TAKEN');

  const p2Res = await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname: 'Bob' }),
  });
  assert.equal(p2Res.status, 201);
  const p2 = await p2Res.json();
  assert.equal(p2.nickname, 'Bob');

  // 4. Freeze Lobby
  const freezeRes = await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: TRANSITION_ACTIONS.FREEZE_LOBBY }),
  });
  assert.equal(freezeRes.status, 200);

  // Late registration rejected with 403 REGISTRATION_CLOSED
  const lateRes = await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname: 'LateBob' }),
  });
  assert.equal(lateRes.status, 403);

  // 5. Connect players via WebSocket
  const c1 = await connectWs(`${srv.wsUrl}?token=${encodeURIComponent(p1.sessionToken)}`);
  const c2 = await connectWs(`${srv.wsUrl}?token=${encodeURIComponent(p2.sessionToken)}`);
  t.after(() => {
    c1.ws.close();
    c2.ws.close();
  });

  await waitForMessage(c1.messages, (m) => m.state === SESSION_STATES.LOBBY_FROZEN);

  // 6. Start question -> enters QUESTION_PREVIEW, then skip straight to ACTIVE via START_QUESTION
  await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: TRANSITION_ACTIONS.START_QUESTION }),
  });
  await waitForMessage(c1.messages, (m) => m.state === SESSION_STATES.QUESTION_PREVIEW);

  await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: TRANSITION_ACTIONS.START_QUESTION }),
  });
  const activeSync = await waitForMessage(c1.messages, (m) => m.state === SESSION_STATES.QUESTION_ACTIVE);
  assert.equal(activeSync.questionData.correctSymbol, undefined);

  // 7. Submit answer for P1 (correct: TRIANGLE) twice to test idempotency, and P2 (wrong: DIAMOND)
  c1.ws.send(
    JSON.stringify({
      action: 'SUBMIT_ANSWER',
      sessionId,
      questionIndex: 0,
      selectedSymbol: 'TRIANGLE',
      timeElapsedMs: 1000,
    }),
  );
  c1.ws.send(
    JSON.stringify({
      action: 'SUBMIT_ANSWER',
      sessionId,
      questionIndex: 0,
      selectedSymbol: 'SQUARE',
      timeElapsedMs: 1200,
    }),
  );

  const ack1 = await waitForMessage(c1.messages, (m) => m.type === 'ANSWER_ACK');
  assert.equal(ack1.lockedSymbol, 'TRIANGLE');

  c2.ws.send(
    JSON.stringify({
      action: 'SUBMIT_ANSWER',
      sessionId,
      questionIndex: 0,
      selectedSymbol: 'DIAMOND',
      timeElapsedMs: 2000,
    }),
  );

  // 8. 100% answered -> auto-transitions to QUESTION_REVEAL
  const reveal1 = await waitForMessage(c1.messages, (m) => m.state === SESSION_STATES.QUESTION_REVEAL);
  const reveal2 = await waitForMessage(c2.messages, (m) => m.state === SESSION_STATES.QUESTION_REVEAL);

  assert.equal(reveal1.questionData.correctSymbol, 'TRIANGLE');
  assert.equal(reveal1.personal.isCorrect, true);
  assert.equal(reveal1.personal.rank, 1);
  assert.ok(reveal1.personal.pointsAwarded > 500);

  assert.equal(reveal2.personal.isCorrect, false);
  assert.equal(reveal2.personal.rank, 2);
  assert.equal(reveal2.personal.pointsBehindAbove, reveal1.personal.totalScore);
  assert.equal(reveal2.personal.aboveRank, 1);

  // 9. Next question: P1 times out while P2 answers -> P1 streak resets to 0 & timedOut=true
  await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: TRANSITION_ACTIONS.NEXT_QUESTION }),
  });
  await waitForMessage(
    c2.messages,
    (m) => m.state === SESSION_STATES.QUESTION_PREVIEW && m.questionIndex === 1,
  );
  await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: TRANSITION_ACTIONS.START_QUESTION }),
  });
  await waitForMessage(
    c2.messages,
    (m) => m.state === SESSION_STATES.QUESTION_ACTIVE && m.questionIndex === 1,
  );

  c2.ws.send(
    JSON.stringify({
      action: 'SUBMIT_ANSWER',
      sessionId,
      questionIndex: 1,
      selectedSymbol: 'DIAMOND',
      timeElapsedMs: 1000,
    }),
  );
  await waitForMessage(c2.messages, (m) => m.type === 'ANSWER_ACK' && m.questionIndex === 1);

  await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: TRANSITION_ACTIONS.REVEAL_ANSWER }),
  });

  const q2Reveal1 = await waitForMessage(
    c1.messages,
    (m) => m.state === SESSION_STATES.QUESTION_REVEAL && m.questionIndex === 1,
  );
  assert.equal(q2Reveal1.answerCount, 1);
  assert.equal(q2Reveal1.personal.timedOut, true);
  assert.equal(q2Reveal1.personal.streak, 0);

  // 10. Finish game -> PODIUM_FINAL delivers podiumTop3 and finalStandings
  await fetch(`${srv.baseUrl}/api/sessions/${sessionId}/transition`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: TRANSITION_ACTIONS.FINISH_GAME }),
  });

  const podiumSync = await waitForMessage(
    c1.messages,
    (m) => m.state === SESSION_STATES.PODIUM_FINAL,
  );
  assert.equal(podiumSync.podiumTop3.length, 2);
  assert.equal(podiumSync.finalStandings.length, 2);
  assert.equal(podiumSync.podiumTop3[0].rank, 1);
  assert.equal(podiumSync.podiumTop3[1].rank, 2);
});

test('POST /api/sessions requires matching hostKey when adminAccessKey is configured', async (t) => {
  const store = createMemoryStore();
  const ctx = createQuizServer({ store, adminAccessKey: 'super-secret-host-key' });
  await new Promise((resolve) => ctx.server.listen(0, '127.0.0.1', resolve));
  const addr = ctx.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  t.after(() => {
    ctx.gameEngine.destroy();
    ctx.wsHub.stopHeartbeat();
    ctx.wss.close();
    ctx.server.close();
  });

  const missingRes = await fetch(`${baseUrl}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Unauthorized Quiz' }),
  });
  assert.equal(missingRes.status, 401);

  const wrongRes = await fetch(`${baseUrl}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Unauthorized Quiz', hostKey: 'wrong-key' }),
  });
  assert.equal(wrongRes.status, 401);

  const okRes = await fetch(`${baseUrl}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Authorized Quiz', hostKey: 'super-secret-host-key' }),
  });
  assert.equal(okRes.status, 201);
});

test('bilingual question upload and admin translate endpoint', async (t) => {
  const store = createMemoryStore();
  const ctx = createQuizServer({
    store,
    translateImpl: async ({ texts, targetLang }) => texts.map((txt) => `[${targetLang}] ${txt}`),
  });
  await new Promise((resolve) => ctx.server.listen(0, '127.0.0.1', resolve));
  const addr = ctx.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  t.after(() => {
    ctx.gameEngine.destroy();
    ctx.wsHub.stopHeartbeat();
    ctx.wss.close();
    ctx.server.close();
  });

  const createRes = await fetch(`${baseUrl}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Bilingual Quiz',
      titleTranslations: { en: 'Bilingual Quiz', fr: 'Quiz Bilingue' },
    }),
  });
  assert.equal(createRes.status, 201);
  const { sessionId, adminToken } = await createRes.json();

  const trRes = await fetch(`${baseUrl}/api/sessions/${sessionId}/translate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      sourceLang: 'en',
      targetLang: 'fr',
      texts: ['What is cloud computing?'],
    }),
  });
  assert.equal(trRes.status, 200);
  const trBody = await trRes.json();
  assert.deepEqual(trBody.translations, ['[fr] What is cloud computing?']);

  const qRes = await fetch(`${baseUrl}/api/sessions/${sessionId}/questions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      questions: [
        {
          text: { en: 'What is S3?', fr: "Qu'est-ce que S3 ?" },
          durationMs: 8000,
          correctSymbol: 'TRIANGLE',
          options: [
            { symbol: 'TRIANGLE', text: { en: 'Object Storage', fr: 'Stockage objet' } },
            { symbol: 'DIAMOND', text: { en: 'Database', fr: 'Base de données' } },
            { symbol: 'CIRCLE', text: { en: 'Firewall', fr: 'Pare-feu' } },
            { symbol: 'SQUARE', text: { en: 'DNS', fr: 'DNS' } },
          ],
        },
      ],
    }),
  });
  assert.equal(qRes.status, 200);
  const saved = await qRes.json();
  assert.equal(saved.questions[0].translations.fr, "Qu'est-ce que S3 ?");
  assert.equal(saved.questions[0].options[0].translations.fr, 'Stockage objet');

  // Verify translateBatch caches and parses provider response
  let calls = 0;
  const mockFetch = async () => {
    calls += 1;
    return {
      ok: true,
      json: async () => [[['Bonjour tout le monde']]],
    };
  };
  const firstBatch = await translateBatch({
    texts: ['Hello everyone'],
    sourceLang: 'en',
    targetLang: 'fr',
    fetchImpl: mockFetch,
  });
  const secondBatch = await translateBatch({
    texts: ['Hello everyone'],
    sourceLang: 'en',
    targetLang: 'fr',
    fetchImpl: mockFetch,
  });
  assert.deepEqual(firstBatch, ['Bonjour tout le monde']);
  assert.deepEqual(secondBatch, ['Bonjour tout le monde']);
  assert.equal(calls, 1);
});

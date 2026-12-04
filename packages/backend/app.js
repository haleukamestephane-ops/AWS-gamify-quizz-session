import http from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import {
  SESSION_STATES,
  SAMPLE_QUESTIONS,
  SYMBOL_IDS,
  TIMING,
  normalizeBilingualField,
  sanitizeNickname,
} from '@aws-gamify/shared';
import { signToken, verifyToken, hashSecret } from './auth.js';
import { getStore } from './store.js';
import { WsHub } from './wsHub.js';
import { GameEngine } from './gameEngine.js';
import { translateBatch } from './translate.js';

function randomJoinCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return out;
}

function randomSessionId() {
  return `aws-${crypto.randomBytes(3).toString('hex')}`;
}

function extractBearer(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

function validateQuestionsPayload(rawQuestions) {
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    return { ok: false, error: 'Questions must be a non-empty array' };
  }

  const normalized = [];
  for (let i = 0; i < rawQuestions.length; i += 1) {
    const q = rawQuestions[i];
    const qField = normalizeBilingualField(q?.text, q?.translations);
    if (!q || !qField.text) {
      return { ok: false, error: `Question #${i + 1} is missing text` };
    }
    if (!SYMBOL_IDS.includes(q.correctSymbol)) {
      return { ok: false, error: `Question #${i + 1} has invalid correctSymbol` };
    }
    if (!Array.isArray(q.options) || q.options.length !== 4) {
      return { ok: false, error: `Question #${i + 1} must have exactly 4 options` };
    }

    const optBySym = new Map();
    for (const opt of q.options) {
      const optField = normalizeBilingualField(opt?.text, opt?.translations);
      if (!opt || !SYMBOL_IDS.includes(opt.symbol) || !optField.text) {
        return { ok: false, error: `Question #${i + 1} has an invalid option` };
      }
      optBySym.set(opt.symbol, optField);
    }
    if (optBySym.size !== 4) {
      return { ok: false, error: `Question #${i + 1} must include all 4 unique symbols` };
    }

    const durationRaw = Number(q.durationMs) || TIMING.DEFAULT_QUESTION_DURATION_MS;
    const durationMs = Math.min(
      TIMING.MAX_QUESTION_DURATION_MS,
      Math.max(TIMING.MIN_QUESTION_DURATION_MS, durationRaw),
    );

    normalized.push({
      text: qField.text,
      translations: qField.translations,
      durationMs,
      correctSymbol: q.correctSymbol,
      options: SYMBOL_IDS.map((sym) => {
        const field = optBySym.get(sym);
        return {
          symbol: sym,
          text: field.text,
          translations: field.translations,
        };
      }),
    });
  }

  return { ok: true, questions: normalized };
}

export function createQuizServer(options = {}) {
  const store = options.store || getStore();
  const wsHub = new WsHub();
  wsHub.startHeartbeat();
  const gameEngine = new GameEngine({ store, wsHub });

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const requireAdmin = async (req, res, next) => {
    const token = extractBearer(req);
    const claims = verifyToken(token);
    if (!claims || claims.role !== 'ADMIN' || claims.sessionId !== req.params.sessionId) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }
    const session = await store.getSession(req.params.sessionId);
    if (!session) {
      return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
    }
    if (session.adminSecretHash !== hashSecret(claims.adminSecret || '')) {
      return res.status(401).json({ error: 'INVALID_ADMIN_TOKEN' });
    }
    req.session = session;
    return next();
  };

  const getConfiguredHostKey = () =>
    String(options.adminAccessKey ?? process.env.ADMIN_ACCESS_KEY ?? '').trim();

  const keysMatch = (expected, provided) => {
    const a = crypto.createHash('sha256').update(String(expected)).digest();
    const b = crypto.createHash('sha256').update(String(provided)).digest();
    return crypto.timingSafeEqual(a, b);
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: store.mode,
      requiresHostKey: Boolean(getConfiguredHostKey()),
      timestamp: Date.now(),
    });
  });

  app.post('/api/sessions', async (req, res) => {
    try {
      const configuredKey = getConfiguredHostKey();
      const isProduction = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');

      if (configuredKey) {
        const providedKey = String(req.body?.hostKey ?? req.headers['x-host-key'] ?? '').trim();
        if (!providedKey || !keysMatch(configuredKey, providedKey)) {
          return res.status(401).json({
            error: 'INVALID_HOST_KEY',
            message: 'Invalid host passcode.',
          });
        }
      } else if (isProduction) {
        return res.status(503).json({
          error: 'HOST_KEY_NOT_CONFIGURED',
          message: 'ADMIN_ACCESS_KEY must be configured on the server.',
        });
      }

      const titleField = normalizeBilingualField(req.body?.title, req.body?.titleTranslations);
      const title = (titleField.text || 'Live Quiz Show').slice(0, 80);
      const titleTranslations = {
        en: (titleField.translations.en || title).slice(0, 80),
        fr: (titleField.translations.fr || '').slice(0, 80),
      };

      const sessionId = randomSessionId();
      const joinCode = randomJoinCode();
      const adminSecret = crypto.randomBytes(16).toString('hex');

      const session = {
        sessionId,
        joinCode,
        title,
        titleTranslations,
        state: SESSION_STATES.DRAFT,
        currentQuestionIndex: 0,
        questionStartedAt: null,
        adminSecretHash: hashSecret(adminSecret),
        playerCount: 0,
        createdAt: Date.now(),
      };

      await store.createSession(session);
      await store.setQuestions(sessionId, SAMPLE_QUESTIONS);

      const adminToken = signToken({
        role: 'ADMIN',
        sessionId,
        adminSecret,
      });

      res.status(201).json({
        sessionId,
        joinCode,
        title,
        state: session.state,
        adminToken,
      });
    } catch (err) {
      console.error('[POST /api/sessions]', err);
      res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  app.get('/api/sessions/resolve/:joinCode', async (req, res) => {
    try {
      const session = await store.getSessionByJoinCode(req.params.joinCode);
      if (!session) {
        return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
      }
      return res.json({
        sessionId: session.sessionId,
        joinCode: session.joinCode,
        title: session.title,
        state: session.state,
      });
    } catch (err) {
      console.error('[GET /api/sessions/resolve]', err);
      return res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  app.get('/api/sessions/:sessionId/admin', requireAdmin, async (req, res) => {
    try {
      const [questions, built] = await Promise.all([
        store.getQuestions(req.params.sessionId),
        gameEngine.buildStatePayload(req.params.sessionId),
      ]);
      res.json({
        session: {
          sessionId: req.session.sessionId,
          joinCode: req.session.joinCode,
          title: req.session.title,
          titleTranslations: req.session.titleTranslations || null,
          state: req.session.state,
          currentQuestionIndex: req.session.currentQuestionIndex,
        },
        questions,
        liveState: built?.payload || null,
      });
    } catch (err) {
      console.error('[GET /api/sessions/:id/admin]', err);
      res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  app.post('/api/sessions/:sessionId/translate', requireAdmin, async (req, res) => {
    try {
      const { texts, sourceLang, targetLang } = req.body || {};
      const runner = options.translateImpl || translateBatch;
      const translations = await runner({ texts, sourceLang, targetLang });
      return res.json({ ok: true, sourceLang, targetLang, translations });
    } catch (err) {
      if (err.message === 'UNSUPPORTED_LANGUAGE' || err.message === 'INVALID_TEXTS_ARRAY' || err.message === 'TOO_MANY_ITEMS') {
        return res.status(400).json({ error: err.message });
      }
      if (err.message === 'TRANSLATION_UNAVAILABLE') {
        return res.status(503).json({
          error: 'TRANSLATION_UNAVAILABLE',
          message: 'Automatic translation service is temporarily unreachable. You can fill in the translation manually.',
        });
      }
      console.error('[POST /api/sessions/:id/translate]', err);
      return res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  app.post('/api/sessions/:sessionId/questions', requireAdmin, async (req, res) => {
    try {
      const check = validateQuestionsPayload(req.body?.questions);
      if (!check.ok) {
        return res.status(400).json({ error: check.error });
      }
      if (req.body?.title || req.body?.titleTranslations) {
        const titleField = normalizeBilingualField(req.body?.title, req.body?.titleTranslations);
        if (titleField.text) {
          await store.updateSession(req.params.sessionId, {
            title: titleField.text.slice(0, 80),
            titleTranslations: {
              en: (titleField.translations.en || titleField.text).slice(0, 80),
              fr: (titleField.translations.fr || '').slice(0, 80),
            },
          });
        }
      }
      await store.setQuestions(req.params.sessionId, check.questions);
      await gameEngine.broadcastStateSync(req.params.sessionId);
      return res.json({ ok: true, count: check.questions.length, questions: check.questions });
    } catch (err) {
      console.error('[POST /api/sessions/:id/questions]', err);
      return res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  app.post('/api/sessions/:sessionId/register', async (req, res) => {
    try {
      const session = await store.getSession(req.params.sessionId);
      if (!session) {
        return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
      }

      if (session.state !== SESSION_STATES.LOBBY_OPEN) {
        return res.status(403).json({
          error: 'REGISTRATION_CLOSED',
          state: session.state,
        });
      }

      const sanitized = sanitizeNickname(req.body?.nickname);
      if (!sanitized.ok) {
        return res.status(400).json({
          error: sanitized.code || 'NICKNAME_INVALID',
          message: sanitized.error,
        });
      }

      const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
      const regRes = await store.registerPlayer(session.sessionId, {
        playerId,
        rawNickname: sanitized.nickname,
      });

      if (regRes.duplicateNickname) {
        return res.status(409).json({
          error: 'NICKNAME_TAKEN',
          message: 'This nickname is already taken. Please choose another one.',
        });
      }

      const { player } = regRes;

      const sessionToken = signToken({
        role: 'PLAYER',
        sessionId: session.sessionId,
        playerId: player.playerId,
        nickname: player.nickname,
      });

      return res.status(201).json({
        sessionId: session.sessionId,
        playerId: player.playerId,
        nickname: player.nickname,
        sessionToken,
      });
    } catch (err) {
      console.error('[POST /api/sessions/:id/register]', err);
      return res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  app.get('/api/sessions/:sessionId/lobby', async (req, res) => {
    try {
      const info = await store.getLobbyInfo(req.params.sessionId);
      if (!info) {
        return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
      }
      return res.json(info);
    } catch (err) {
      console.error('[GET /api/sessions/:id/lobby]', err);
      return res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  app.post('/api/sessions/:sessionId/transition', requireAdmin, async (req, res) => {
    try {
      const action = req.body?.action;
      const result = await gameEngine.transition(req.params.sessionId, action);
      if (!result.ok) {
        return res.status(result.status || 400).json({ error: result.error });
      }
      return res.json({
        ok: true,
        state: result.session?.state,
        payload: result.payload || null,
      });
    } catch (err) {
      console.error('[POST /api/sessions/:id/transition]', err);
      return res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws' && url.pathname !== '/api/ws' && url.pathname !== '/api/index') {
      socket.destroy();
      return;
    }

    const token = url.searchParams.get('token');
    const stageSessionId = url.searchParams.get('sessionId');
    const requestedRole = url.searchParams.get('role');

    let auth = null;
    if (token) {
      const claims = verifyToken(token);
      if (!claims || !claims.sessionId || !claims.role) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      auth = {
        sessionId: claims.sessionId,
        role: claims.role,
        playerId: claims.playerId || null,
        nickname: claims.nickname || null,
        adminSecret: claims.adminSecret || null,
      };
    } else if (requestedRole === 'STAGE' && stageSessionId) {
      auth = {
        sessionId: stageSessionId,
        role: 'STAGE',
        playerId: null,
        nickname: null,
      };
    } else {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request, auth);
    });
  });

  wss.on('connection', async (ws, _request, auth) => {
    const session = await store.getSession(auth.sessionId);
    if (!session) {
      ws.close(4004, 'SESSION_NOT_FOUND');
      return;
    }

    if (auth.role === 'PLAYER') {
      const player = await store.getPlayer(auth.sessionId, auth.playerId);
      if (!player) {
        ws.close(4001, 'PLAYER_NOT_FOUND');
        return;
      }
    } else if (auth.role === 'ADMIN') {
      if (session.adminSecretHash !== hashSecret(auth.adminSecret || '')) {
        ws.close(4401, 'UNAUTHORIZED');
        return;
      }
    }

    wsHub.addConnection({
      ws,
      sessionId: auth.sessionId,
      role: auth.role,
      playerId: auth.playerId,
    });

    const initial = await gameEngine.buildStatePayload(auth.sessionId, auth.playerId);
    if (initial) {
      await wsHub.sendDirect(ws, initial.payload);
    }

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8'));
        if (msg?.action === 'SUBMIT_ANSWER') {
          await gameEngine.handleSubmitAnswer({ ws, auth, message: msg });
        } else if (msg?.action === 'PING') {
          await wsHub.sendDirect(ws, { type: 'PONG', ts: Date.now() });
        }
      } catch {
        await wsHub.sendDirect(ws, { type: 'ERROR', error: 'INVALID_JSON' });
      }
    });
  });

  return { app, server, wss, wsHub, gameEngine, store };
}

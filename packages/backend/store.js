import Redis from 'ioredis';
import { normalizeNicknameKey, SYMBOL_IDS } from '@aws-gamify/shared';

const TTL_SECONDS = 86400;
const BROADCAST_CHANNEL = 'aws-gamify:broadcast';

function emptyDistribution() {
  return Object.fromEntries(SYMBOL_IDS.map((id) => [id, 0]));
}

function sortLeaderboard(players, previousRanks = {}) {
  const sorted = [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return (a.joinedAt || 0) - (b.joinedAt || 0);
  });

  return sorted.map((p, idx) => {
    const rank = idx + 1;
    const prevRank = previousRanks[p.playerId];
    const rankDelta = typeof prevRank === 'number' ? prevRank - rank : 0;
    return {
      rank,
      playerId: p.playerId,
      nickname: p.nickname,
      score: p.score,
      streak: p.streak,
      bestStreak: p.bestStreak || p.streak || 0,
      correctCount: p.correctCount,
      rankDelta,
    };
  });
}

class MemoryStore {
  constructor() {
    this.mode = 'in-memory';
    this.sessions = new Map();
    this.joinCodes = new Map();
    this.questions = new Map();
    this.players = new Map(); // sessionId -> Map<playerId, player>
    this.answers = new Map(); // `${sessionId}:${qIdx}` -> Map<playerId, answer>
    this.prevRanks = new Map(); // sessionId -> Record<playerId, rank>
    this.metrics = new Map();
    this.timerLocks = new Set();
    this.listeners = new Set();
  }

  _ensureMetrics(sessionId) {
    if (!this.metrics.has(sessionId)) {
      this.metrics.set(sessionId, {
        writeCount: 0,
        latencySumMs: 0,
        latencyCount: 0,
        broadcastCount: 0,
      });
    }
    return this.metrics.get(sessionId);
  }

  async createSession(session) {
    this.sessions.set(session.sessionId, { ...session });
    this.joinCodes.set(session.joinCode.toUpperCase(), session.sessionId);
    this.players.set(session.sessionId, new Map());
    this.questions.set(session.sessionId, []);
    const m = this._ensureMetrics(session.sessionId);
    m.writeCount += 1;
    return session;
  }

  async getSession(sessionId) {
    const s = this.sessions.get(sessionId);
    return s ? { ...s } : null;
  }

  async getSessionByJoinCode(joinCode) {
    const id = this.joinCodes.get(String(joinCode || '').trim().toUpperCase());
    return id ? this.getSession(id) : null;
  }

  async updateSession(sessionId, patch) {
    const existing = this.sessions.get(sessionId);
    if (!existing) return null;
    const updated = { ...existing, ...patch };
    this.sessions.set(sessionId, updated);
    this._ensureMetrics(sessionId).writeCount += 1;
    return { ...updated };
  }

  async setQuestions(sessionId, questions) {
    this.questions.set(sessionId, questions.map((q) => ({ ...q })));
    this._ensureMetrics(sessionId).writeCount += 1;
    return this.getQuestions(sessionId);
  }

  async getQuestions(sessionId) {
    return (this.questions.get(sessionId) || []).map((q) => ({ ...q }));
  }

  async registerPlayer(sessionId, { playerId, rawNickname }) {
    let map = this.players.get(sessionId);
    if (!map) {
      map = new Map();
      this.players.set(sessionId, map);
    }

    const nickKey = normalizeNicknameKey(rawNickname);
    for (const existing of map.values()) {
      if (normalizeNicknameKey(existing.nickname) === nickKey) {
        return { duplicateNickname: true };
      }
    }

    const player = {
      playerId,
      nickname: rawNickname,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      joinedAt: Date.now(),
    };
    map.set(playerId, player);

    const session = this.sessions.get(sessionId);
    if (session) {
      session.playerCount = map.size;
    }
    this._ensureMetrics(sessionId).writeCount += 2;
    return { duplicateNickname: false, player: { ...player } };
  }

  async getPlayer(sessionId, playerId) {
    const p = this.players.get(sessionId)?.get(playerId);
    return p ? { ...p } : null;
  }

  async listPlayers(sessionId) {
    const map = this.players.get(sessionId);
    return map ? Array.from(map.values()).map((p) => ({ ...p })) : [];
  }

  async getPlayerCount(sessionId) {
    return this.players.get(sessionId)?.size || 0;
  }

  async resetStreaks(sessionId, playerIds) {
    if (!playerIds || playerIds.length === 0) return;
    const map = this.players.get(sessionId);
    if (!map) return;
    let updated = 0;
    for (const pid of playerIds) {
      const p = map.get(pid);
      if (p && p.streak > 0) {
        p.streak = 0;
        updated += 1;
      }
    }
    if (updated > 0) {
      this._ensureMetrics(sessionId).writeCount += 1;
    }
  }

  async getLobbyInfo(sessionId) {
    const session = await this.getSession(sessionId);
    if (!session) return null;
    const all = await this.listPlayers(sessionId);
    const recentNicknames = all
      .slice(-40)
      .reverse()
      .map((p) => p.nickname);
    return {
      sessionId: session.sessionId,
      title: session.title,
      titleTranslations: session.titleTranslations || null,
      joinCode: session.joinCode,
      state: session.state,
      playerCount: all.length,
      recentNicknames,
      questionCount: (this.questions.get(sessionId) || []).length,
    };
  }

  async snapshotPreviousRanks(sessionId) {
    const lb = await this.getLeaderboard(sessionId);
    const map = {};
    for (const entry of lb) {
      map[entry.playerId] = entry.rank;
    }
    this.prevRanks.set(sessionId, map);
  }

  async getPreviousRanks(sessionId) {
    return this.prevRanks.get(sessionId) || {};
  }

  async recordAnswerAtomic({
    sessionId,
    questionIndex,
    playerId,
    selectedSymbol,
    isCorrect,
    timeRemainingMs,
    pointsAwarded,
    newStreak,
    processingLatencyMs,
  }) {
    const key = `${sessionId}:${questionIndex}`;
    let ansMap = this.answers.get(key);
    if (!ansMap) {
      ansMap = new Map();
      this.answers.set(key, ansMap);
    }

    if (ansMap.has(playerId)) {
      return { duplicate: true, existing: ansMap.get(playerId) };
    }

    const answerRecord = {
      playerId,
      selectedSymbol,
      isCorrect,
      timeRemainingMs,
      pointsAwarded,
      newStreak,
      submittedAt: Date.now(),
    };
    ansMap.set(playerId, answerRecord);

    const pMap = this.players.get(sessionId);
    const player = pMap?.get(playerId);
    if (player) {
      player.score += pointsAwarded;
      player.streak = newStreak;
      player.bestStreak = Math.max(player.bestStreak || 0, newStreak);
      if (isCorrect) player.correctCount += 1;
    }

    const m = this._ensureMetrics(sessionId);
    m.writeCount += 2;
    if (typeof processingLatencyMs === 'number') {
      m.latencySumMs += processingLatencyMs;
      m.latencyCount += 1;
    }

    return {
      duplicate: false,
      answerRecord,
      answerCount: ansMap.size,
      player: player ? { ...player } : null,
    };
  }

  async getQuestionAnswerCount(sessionId, questionIndex) {
    return this.answers.get(`${sessionId}:${questionIndex}`)?.size || 0;
  }

  async getPlayerAnswer(sessionId, questionIndex, playerId) {
    return this.answers.get(`${sessionId}:${questionIndex}`)?.get(playerId) || null;
  }

  async getQuestionAnswerStats(sessionId, questionIndex) {
    const key = `${sessionId}:${questionIndex}`;
    const ansMap = this.answers.get(key);
    const distribution = emptyDistribution();
    const byPlayer = {};

    if (ansMap) {
      for (const [pid, ans] of ansMap.entries()) {
        byPlayer[pid] = ans;
        if (Object.hasOwn(distribution, ans.selectedSymbol)) {
          distribution[ans.selectedSymbol] += 1;
        }
      }
    }

    return {
      answerCount: ansMap ? ansMap.size : 0,
      distribution,
      byPlayer,
    };
  }

  async getLeaderboard(sessionId) {
    const players = await this.listPlayers(sessionId);
    const prev = await this.getPreviousRanks(sessionId);
    return sortLeaderboard(players, prev);
  }

  async acquireTimerLock(sessionId, expectedState, questionIndex) {
    const key = `${sessionId}:${expectedState}:${questionIndex}`;
    if (this.timerLocks.has(key)) return false;
    this.timerLocks.add(key);
    return true;
  }

  async recordBroadcast(sessionId) {
    this._ensureMetrics(sessionId).broadcastCount += 1;
  }

  async getMetrics(sessionId) {
    const m = this._ensureMetrics(sessionId);
    const avgLatencyMs = m.latencyCount > 0 ? Number((m.latencySumMs / m.latencyCount).toFixed(2)) : 0;
    return {
      mode: this.mode,
      writeCount: m.writeCount,
      avgLatencyMs,
      samplesCount: m.latencyCount,
      broadcastCount: m.broadcastCount,
    };
  }

  async publishBroadcast(event) {
    for (const fn of this.listeners) {
      await fn(event);
    }
  }

  subscribeBroadcasts(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

class RedisStore {
  constructor(redisUrl) {
    this.mode = 'upstash-redis';
    const useTls = redisUrl.startsWith('rediss://') || redisUrl.includes('.upstash.io');
    const opts = {
      maxRetriesPerRequest: 3,
      enableReadyCheck: false,
      tls: useTls ? { rejectUnauthorized: false } : undefined,
    };
    this.client = new Redis(redisUrl, opts);
    this.subscriber = new Redis(redisUrl, opts);
    this.listeners = new Set();

    this.client.on('error', (err) => {
      console.error('[RedisStore] client error:', err.message);
    });
    this.subscriber.on('error', (err) => {
      console.error('[RedisStore] subscriber error:', err.message);
    });

    this.subscriber.subscribe(BROADCAST_CHANNEL).catch((err) => {
      console.error('[RedisStore] subscribe error:', err.message);
    });
    this.subscriber.on('message', (_channel, raw) => {
      try {
        const parsed = JSON.parse(raw);
        for (const fn of this.listeners) {
          Promise.resolve(fn(parsed)).catch((e) => console.error('[RedisStore] listener error:', e));
        }
      } catch (err) {
        console.error('[RedisStore] parse error:', err.message);
      }
    });
  }

  _k(sessionId, suffix) {
    return `awsquiz:s:${sessionId}:${suffix}`;
  }

  async _bumpWrites(sessionId, count = 1) {
    await this.client.hincrby(this._k(sessionId, 'metrics'), 'writeCount', count);
    await this.client.expire(this._k(sessionId, 'metrics'), TTL_SECONDS);
  }

  async createSession(session) {
    const sKey = this._k(session.sessionId, 'meta');
    const cKey = `awsquiz:code:${session.joinCode.toUpperCase()}`;
    await this.client
      .multi()
      .set(sKey, JSON.stringify(session), 'EX', TTL_SECONDS)
      .set(cKey, session.sessionId, 'EX', TTL_SECONDS)
      .hincrby(this._k(session.sessionId, 'metrics'), 'writeCount', 1)
      .expire(this._k(session.sessionId, 'metrics'), TTL_SECONDS)
      .exec();
    return session;
  }

  async getSession(sessionId) {
    const raw = await this.client.get(this._k(sessionId, 'meta'));
    return raw ? JSON.parse(raw) : null;
  }

  async getSessionByJoinCode(joinCode) {
    const sessionId = await this.client.get(`awsquiz:code:${String(joinCode || '').trim().toUpperCase()}`);
    return sessionId ? this.getSession(sessionId) : null;
  }

  async updateSession(sessionId, patch) {
    const existing = await this.getSession(sessionId);
    if (!existing) return null;
    const updated = { ...existing, ...patch };
    await this.client.set(this._k(sessionId, 'meta'), JSON.stringify(updated), 'EX', TTL_SECONDS);
    await this._bumpWrites(sessionId, 1);
    return updated;
  }

  async setQuestions(sessionId, questions) {
    await this.client.set(this._k(sessionId, 'questions'), JSON.stringify(questions), 'EX', TTL_SECONDS);
    await this._bumpWrites(sessionId, 1);
    return questions;
  }

  async getQuestions(sessionId) {
    const raw = await this.client.get(this._k(sessionId, 'questions'));
    return raw ? JSON.parse(raw) : [];
  }

  async registerPlayer(sessionId, { playerId, rawNickname }) {
    const nickKey = normalizeNicknameKey(rawNickname);
    const lockKey = this._k(sessionId, `nick:${nickKey}`);
    const acquired = await this.client.set(lockKey, playerId, 'EX', TTL_SECONDS, 'NX');
    if (acquired !== 'OK') {
      return { duplicateNickname: true };
    }

    const player = {
      playerId,
      nickname: rawNickname,
      score: 0,
      streak: 0,
      bestStreak: 0,
      correctCount: 0,
      joinedAt: Date.now(),
    };
    const pKey = this._k(sessionId, 'players');
    const rKey = this._k(sessionId, 'recent');
    await this.client
      .multi()
      .hset(pKey, playerId, JSON.stringify(player))
      .expire(pKey, TTL_SECONDS)
      .lpush(rKey, rawNickname)
      .ltrim(rKey, 0, 39)
      .expire(rKey, TTL_SECONDS)
      .hincrby(this._k(sessionId, 'metrics'), 'writeCount', 2)
      .exec();
    return { duplicateNickname: false, player };
  }

  async getPlayer(sessionId, playerId) {
    const raw = await this.client.hget(this._k(sessionId, 'players'), playerId);
    return raw ? JSON.parse(raw) : null;
  }

  async listPlayers(sessionId) {
    const all = await this.client.hgetall(this._k(sessionId, 'players'));
    return Object.values(all).map((raw) => JSON.parse(raw));
  }

  async getPlayerCount(sessionId) {
    return this.client.hlen(this._k(sessionId, 'players'));
  }

  async resetStreaks(sessionId, playerIds) {
    if (!playerIds || playerIds.length === 0) return;
    const pKey = this._k(sessionId, 'players');
    const players = await this.listPlayers(sessionId);
    const idSet = new Set(playerIds);
    const multi = this.client.multi();
    let changed = 0;
    for (const p of players) {
      if (idSet.has(p.playerId) && p.streak > 0) {
        p.streak = 0;
        multi.hset(pKey, p.playerId, JSON.stringify(p));
        changed += 1;
      }
    }
    if (changed > 0) {
      multi.hincrby(this._k(sessionId, 'metrics'), 'writeCount', 1);
      await multi.exec();
    }
  }

  async getLobbyInfo(sessionId) {
    const session = await this.getSession(sessionId);
    if (!session) return null;
    const [playerCount, recentNicknames, questions] = await Promise.all([
      this.client.hlen(this._k(sessionId, 'players')),
      this.client.lrange(this._k(sessionId, 'recent'), 0, 39),
      this.getQuestions(sessionId),
    ]);
    return {
      sessionId: session.sessionId,
      title: session.title,
      titleTranslations: session.titleTranslations || null,
      joinCode: session.joinCode,
      state: session.state,
      playerCount,
      recentNicknames,
      questionCount: questions.length,
    };
  }

  async snapshotPreviousRanks(sessionId) {
    const lb = await this.getLeaderboard(sessionId);
    const map = {};
    for (const entry of lb) {
      map[entry.playerId] = entry.rank;
    }
    await this.client.set(this._k(sessionId, 'prevRanks'), JSON.stringify(map), 'EX', TTL_SECONDS);
  }

  async getPreviousRanks(sessionId) {
    const raw = await this.client.get(this._k(sessionId, 'prevRanks'));
    return raw ? JSON.parse(raw) : {};
  }

  async recordAnswerAtomic({
    sessionId,
    questionIndex,
    playerId,
    selectedSymbol,
    isCorrect,
    timeRemainingMs,
    pointsAwarded,
    newStreak,
    processingLatencyMs,
    existingPlayer = null,
  }) {
    const lockKey = this._k(sessionId, `q:${questionIndex}:lock:${playerId}`);
    const acquired = await this.client.set(lockKey, '1', 'EX', TTL_SECONDS, 'NX');
    if (acquired !== 'OK') {
      const existingRaw = await this.client.hget(this._k(sessionId, `q:${questionIndex}:ans`), playerId);
      return {
        duplicate: true,
        existing: existingRaw ? JSON.parse(existingRaw) : null,
      };
    }

    const answerRecord = {
      playerId,
      selectedSymbol,
      isCorrect,
      timeRemainingMs,
      pointsAwarded,
      newStreak,
      submittedAt: Date.now(),
    };

    const ansKey = this._k(sessionId, `q:${questionIndex}:ans`);
    const distKey = this._k(sessionId, `q:${questionIndex}:dist`);
    const pKey = this._k(sessionId, 'players');
    const mKey = this._k(sessionId, 'metrics');

    const basePlayer = existingPlayer ? { ...existingPlayer } : await this.getPlayer(sessionId, playerId);
    if (basePlayer) {
      basePlayer.score += pointsAwarded;
      basePlayer.streak = newStreak;
      basePlayer.bestStreak = Math.max(basePlayer.bestStreak || 0, newStreak);
      if (isCorrect) basePlayer.correctCount += 1;
    }

    const multi = this.client
      .multi()
      .hset(ansKey, playerId, JSON.stringify(answerRecord))
      .expire(ansKey, TTL_SECONDS)
      .hincrby(distKey, selectedSymbol, 1)
      .expire(distKey, TTL_SECONDS)
      .hincrby(mKey, 'writeCount', 2)
      .expire(mKey, TTL_SECONDS);

    if (basePlayer) {
      multi.hset(pKey, playerId, JSON.stringify(basePlayer));
    }
    if (typeof processingLatencyMs === 'number') {
      multi.hincrbyfloat(mKey, 'latencySumMs', processingLatencyMs);
      multi.hincrby(mKey, 'latencyCount', 1);
    }

    await multi.exec();
    const answerCount = await this.client.hlen(ansKey);
    return {
      duplicate: false,
      answerRecord,
      answerCount,
      player: basePlayer,
    };
  }

  async getQuestionAnswerCount(sessionId, questionIndex) {
    return this.client.hlen(this._k(sessionId, `q:${questionIndex}:ans`));
  }

  async getPlayerAnswer(sessionId, questionIndex, playerId) {
    const raw = await this.client.hget(this._k(sessionId, `q:${questionIndex}:ans`), playerId);
    return raw ? JSON.parse(raw) : null;
  }

  async getQuestionAnswerStats(sessionId, questionIndex) {
    const [ansAll, distAll] = await Promise.all([
      this.client.hgetall(this._k(sessionId, `q:${questionIndex}:ans`)),
      this.client.hgetall(this._k(sessionId, `q:${questionIndex}:dist`)),
    ]);

    const distribution = emptyDistribution();
    for (const sym of SYMBOL_IDS) {
      if (distAll[sym]) distribution[sym] = Number(distAll[sym]) || 0;
    }

    const byPlayer = {};
    for (const [pid, raw] of Object.entries(ansAll)) {
      byPlayer[pid] = JSON.parse(raw);
    }

    return {
      answerCount: Object.keys(byPlayer).length,
      distribution,
      byPlayer,
    };
  }

  async getLeaderboard(sessionId) {
    const [players, prev] = await Promise.all([
      this.listPlayers(sessionId),
      this.getPreviousRanks(sessionId),
    ]);
    return sortLeaderboard(players, prev);
  }

  async acquireTimerLock(sessionId, expectedState, questionIndex) {
    const key = this._k(sessionId, `tlock:${expectedState}:${questionIndex}`);
    const res = await this.client.set(key, '1', 'EX', 60, 'NX');
    return res === 'OK';
  }

  async recordBroadcast(sessionId) {
    await this.client.hincrby(this._k(sessionId, 'metrics'), 'broadcastCount', 1);
  }

  async getMetrics(sessionId) {
    const raw = await this.client.hgetall(this._k(sessionId, 'metrics'));
    const writeCount = Number(raw.writeCount || 0);
    const latencySumMs = Number(raw.latencySumMs || 0);
    const latencyCount = Number(raw.latencyCount || 0);
    const broadcastCount = Number(raw.broadcastCount || 0);
    const avgLatencyMs = latencyCount > 0 ? Number((latencySumMs / latencyCount).toFixed(2)) : 0;
    return {
      mode: this.mode,
      writeCount,
      avgLatencyMs,
      samplesCount: latencyCount,
      broadcastCount,
    };
  }

  async publishBroadcast(event) {
    await this.client.publish(BROADCAST_CHANNEL, JSON.stringify(event));
  }

  subscribeBroadcasts(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

let singletonStore = null;

export function getStore() {
  if (!singletonStore) {
    const redisUrl = process.env.REDIS_URL && process.env.REDIS_URL.trim();
    singletonStore = redisUrl ? new RedisStore(redisUrl) : new MemoryStore();
  }
  return singletonStore;
}

export function createMemoryStore() {
  return new MemoryStore();
}

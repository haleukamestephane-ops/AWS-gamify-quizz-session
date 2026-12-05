import {
  SESSION_STATES,
  TRANSITION_ACTIONS,
  SYMBOL_IDS,
  TIMING,
  calculateAnswerScore,
  validateAnswerTiming,
} from '@aws-gamify/shared';

export class GameEngine {
  constructor({ store, wsHub }) {
    this.store = store;
    this.wsHub = wsHub;
    this.timers = new Map(); // sessionId -> timeoutHandle
    this.answerPulseTimers = new Map(); // sessionId -> timeoutHandle

    this.unsubscribe = this.store.subscribeBroadcasts(async (event) => {
      if (event.kind === 'STATE_SYNC') {
        await this.wsHub.broadcastToSession(event.sessionId, event.payload, event.personalByPlayer || null);
      }
    });
  }

  destroy() {
    for (const handle of this.timers.values()) clearTimeout(handle);
    for (const handle of this.answerPulseTimers.values()) clearTimeout(handle);
    this.timers.clear();
    this.answerPulseTimers.clear();
    if (this.unsubscribe) this.unsubscribe();
  }

  _clearSessionTimer(sessionId) {
    const existing = this.timers.get(sessionId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(sessionId);
    }
  }

  _clearAnswerPulse(sessionId) {
    const existing = this.answerPulseTimers.get(sessionId);
    if (existing) {
      clearTimeout(existing);
      this.answerPulseTimers.delete(sessionId);
    }
  }

  _sanitizeQuestionForClient(question, includeAnswer) {
    if (!question) return null;
    const base = {
      text: question.text,
      translations: question.translations || null,
      options: question.options,
      durationMs: question.durationMs,
    };
    if (includeAnswer) {
      base.correctSymbol = question.correctSymbol;
    }
    return base;
  }

  _buildPersonalMap({ leaderboard, byPlayer, totalQuestions, state }) {
    const personalByPlayer = {};
    for (let i = 0; i < leaderboard.length; i += 1) {
      const entry = leaderboard[i];
      const above = i > 0 ? leaderboard[i - 1] : null;
      const ans = byPlayer ? byPlayer[entry.playerId] : null;
      personalByPlayer[entry.playerId] = {
        rank: entry.rank,
        totalPlayers: leaderboard.length,
        totalScore: entry.score,
        streak: entry.streak,
        bestStreak: entry.bestStreak,
        correctCount: entry.correctCount,
        totalQuestions,
        rankDelta: entry.rankDelta,
        pointsBehindAbove: above ? Math.max(0, above.score - entry.score) : 0,
        aboveRank: above ? above.rank : null,
        aboveNickname: above ? above.nickname : null,
        ...(state === SESSION_STATES.QUESTION_REVEAL
          ? {
              answered: Boolean(ans),
              selectedSymbol: ans ? ans.selectedSymbol : null,
              isCorrect: ans ? ans.isCorrect : false,
              pointsAwarded: ans ? ans.pointsAwarded : 0,
              timedOut: !ans,
            }
          : {}),
      };
    }
    return personalByPlayer;
  }

  async buildStatePayload(sessionId, forPlayerId = null) {
    const session = await this.store.getSession(sessionId);
    if (!session) return null;

    const questions = await this.store.getQuestions(sessionId);
    const totalQuestions = questions.length;
    const qIdx = session.currentQuestionIndex ?? 0;
    const currentQ = questions[qIdx] || null;
    const includeCorrect =
      session.state === SESSION_STATES.QUESTION_REVEAL ||
      session.state === SESSION_STATES.PODIUM_FINAL;

    const counts = this.wsHub.getConnectionCounts(sessionId);
    let stats = { answerCount: 0, distribution: null, byPlayer: {} };
    if (currentQ && session.state === SESSION_STATES.QUESTION_REVEAL) {
      stats = await this.store.getQuestionAnswerStats(sessionId, qIdx);
    } else if (currentQ && session.state === SESSION_STATES.QUESTION_ACTIVE) {
      stats.answerCount = await this.store.getQuestionAnswerCount(sessionId, qIdx);
    }

    let leaderboardTop5 = null;
    let podiumTop3 = null;
    let finalStandings = null;
    let personalByPlayer = null;

    if (
      session.state === SESSION_STATES.QUESTION_REVEAL ||
      session.state === SESSION_STATES.PODIUM_FINAL
    ) {
      const fullLeaderboard = await this.store.getLeaderboard(sessionId);
      leaderboardTop5 = fullLeaderboard.slice(0, 5);
      if (session.state === SESSION_STATES.PODIUM_FINAL) {
        podiumTop3 = fullLeaderboard.slice(0, 3);
        finalStandings = fullLeaderboard.slice(0, 50);
      }
      personalByPlayer = this._buildPersonalMap({
        leaderboard: fullLeaderboard,
        byPlayer: stats.byPlayer,
        totalQuestions,
        state: session.state,
      });
    }

    const [metrics, playerCount] = await Promise.all([
      this.store.getMetrics(sessionId),
      this.store.getPlayerCount(sessionId),
    ]);

    const payload = {
      type: 'STATE_SYNC',
      sessionId: session.sessionId,
      title: session.title,
      titleTranslations: session.titleTranslations || null,
      joinCode: session.joinCode,
      state: session.state,
      questionIndex: qIdx,
      totalQuestions,
      durationMs: currentQ ? currentQ.durationMs : TIMING.DEFAULT_QUESTION_DURATION_MS,
      previewDurationMs: TIMING.PREVIEW_DURATION_MS,
      serverTimestamp: Date.now(),
      questionStartedAt: session.questionStartedAt || null,
      questionData: this._sanitizeQuestionForClient(currentQ, includeCorrect),
      answerCount: stats.answerCount,
      distribution: includeCorrect ? stats.distribution : null,
      leaderboardTop5,
      podiumTop3,
      finalStandings,
      playerCount,
      connectedCounts: counts,
      telemetry: {
        ...metrics,
        connectedSockets: counts.total,
        connectedPlayers: counts.players,
      },
    };

    if (forPlayerId) {
      if (personalByPlayer && personalByPlayer[forPlayerId]) {
        payload.personal = personalByPlayer[forPlayerId];
      } else {
        const player = await this.store.getPlayer(sessionId, forPlayerId);
        if (player) {
          const existingAns =
            stats.byPlayer?.[forPlayerId] ||
            (session.state === SESSION_STATES.QUESTION_ACTIVE
              ? await this.store.getPlayerAnswer(sessionId, qIdx, forPlayerId)
              : null);
          payload.personal = {
            totalScore: player.score,
            streak: player.streak,
            bestStreak: player.bestStreak || player.streak,
            correctCount: player.correctCount,
            totalQuestions,
            answered: Boolean(existingAns),
            selectedSymbol: existingAns?.selectedSymbol || null,
          };
        }
      }
    }

    return { payload, personalByPlayer };
  }

  async broadcastStateSync(sessionId) {
    const built = await this.buildStatePayload(sessionId);
    if (!built) return null;
    await this.store.recordBroadcast(sessionId);
    await this.store.publishBroadcast({
      kind: 'STATE_SYNC',
      sessionId,
      payload: built.payload,
      personalByPlayer: built.personalByPlayer,
    });
    return built.payload;
  }

  _schedulePreviewToActive(sessionId, questionIndex) {
    this._clearSessionTimer(sessionId);
    const handle = setTimeout(async () => {
      try {
        const current = await this.store.getSession(sessionId);
        if (
          !current ||
          current.state !== SESSION_STATES.QUESTION_PREVIEW ||
          current.currentQuestionIndex !== questionIndex
        ) {
          return;
        }
        const acquired = await this.store.acquireTimerLock(
          sessionId,
          SESSION_STATES.QUESTION_PREVIEW,
          questionIndex,
        );
        if (!acquired) return;
        await this._enterActivePhase(sessionId, questionIndex);
      } catch (err) {
        console.error('[GameEngine] preview timer error:', err);
      }
    }, TIMING.PREVIEW_DURATION_MS);
    if (typeof handle.unref === 'function') handle.unref();
    this.timers.set(sessionId, handle);
  }

  _scheduleActiveToReveal(sessionId, questionIndex, durationMs) {
    this._clearSessionTimer(sessionId);
    const handle = setTimeout(async () => {
      try {
        const current = await this.store.getSession(sessionId);
        if (
          !current ||
          current.state !== SESSION_STATES.QUESTION_ACTIVE ||
          current.currentQuestionIndex !== questionIndex
        ) {
          return;
        }
        const acquired = await this.store.acquireTimerLock(
          sessionId,
          SESSION_STATES.QUESTION_ACTIVE,
          questionIndex,
        );
        if (!acquired) return;
        await this._enterRevealPhase(sessionId);
      } catch (err) {
        console.error('[GameEngine] active timer error:', err);
      }
    }, durationMs + 300);
    if (typeof handle.unref === 'function') handle.unref();
    this.timers.set(sessionId, handle);
  }

  async _enterPreviewPhase(sessionId, questionIndex) {
    const questions = await this.store.getQuestions(sessionId);
    if (questionIndex >= questions.length) {
      return this._enterPodiumPhase(sessionId);
    }

    if (questionIndex > 0) {
      await this.store.snapshotPreviousRanks(sessionId);
    }

    const updated = await this.store.updateSession(sessionId, {
      state: SESSION_STATES.QUESTION_PREVIEW,
      currentQuestionIndex: questionIndex,
      questionStartedAt: null,
    });
    const payload = await this.broadcastStateSync(sessionId);
    this._schedulePreviewToActive(sessionId, questionIndex);
    return { session: updated, payload };
  }

  async _enterActivePhase(sessionId, questionIndex) {
    const questions = await this.store.getQuestions(sessionId);
    const currentQ = questions[questionIndex];
    if (!currentQ) {
      return this._enterPodiumPhase(sessionId);
    }

    const now = Date.now();
    const updated = await this.store.updateSession(sessionId, {
      state: SESSION_STATES.QUESTION_ACTIVE,
      currentQuestionIndex: questionIndex,
      questionStartedAt: now,
    });
    const payload = await this.broadcastStateSync(sessionId);
    this._scheduleActiveToReveal(sessionId, questionIndex, currentQ.durationMs);
    return { session: updated, payload };
  }

  async _enterRevealPhase(sessionId) {
    this._clearSessionTimer(sessionId);
    this._clearAnswerPulse(sessionId);

    const session = await this.store.getSession(sessionId);
    if (!session) return null;

    const questions = await this.store.getQuestions(sessionId);
    const qIdx = session.currentQuestionIndex ?? 0;
    const stats = await this.store.getQuestionAnswerStats(sessionId, qIdx);

    // Reset streak to 0 for players who did not submit an answer before reveal
    const players = await this.store.listPlayers(sessionId);
    const timedOutIds = players
      .filter((p) => !stats.byPlayer[p.playerId] && p.streak > 0)
      .map((p) => p.playerId);
    if (timedOutIds.length > 0) {
      await this.store.resetStreaks(sessionId, timedOutIds);
    }

    const updated = await this.store.updateSession(sessionId, {
      state: SESSION_STATES.QUESTION_REVEAL,
    });
    const payload = await this.broadcastStateSync(sessionId);
    return { session: updated, payload, totalQuestions: questions.length };
  }

  async _enterPodiumPhase(sessionId) {
    this._clearSessionTimer(sessionId);
    this._clearAnswerPulse(sessionId);
    const updated = await this.store.updateSession(sessionId, {
      state: SESSION_STATES.PODIUM_FINAL,
    });
    const payload = await this.broadcastStateSync(sessionId);
    return { session: updated, payload };
  }

  async transition(sessionId, action) {
    const session = await this.store.getSession(sessionId);
    if (!session) {
      return { ok: false, status: 404, error: 'SESSION_NOT_FOUND' };
    }

    const questions = await this.store.getQuestions(sessionId);

    switch (action) {
      case TRANSITION_ACTIONS.OPEN_LOBBY: {
        if (session.state !== SESSION_STATES.DRAFT) {
          return { ok: false, status: 409, error: `Cannot OPEN_LOBBY from ${session.state}` };
        }
        if (questions.length === 0) {
          return { ok: false, status: 400, error: 'Add at least one question before opening lobby' };
        }
        const updated = await this.store.updateSession(sessionId, {
          state: SESSION_STATES.LOBBY_OPEN,
        });
        const payload = await this.broadcastStateSync(sessionId);
        return { ok: true, session: updated, payload };
      }

      case TRANSITION_ACTIONS.FREEZE_LOBBY: {
        if (session.state !== SESSION_STATES.LOBBY_OPEN && session.state !== SESSION_STATES.DRAFT) {
          return { ok: false, status: 409, error: `Cannot FREEZE_LOBBY from ${session.state}` };
        }
        if (questions.length === 0) {
          return { ok: false, status: 400, error: 'Add at least one question before starting' };
        }
        const updated = await this.store.updateSession(sessionId, {
          state: SESSION_STATES.LOBBY_FROZEN,
          currentQuestionIndex: 0,
        });
        const payload = await this.broadcastStateSync(sessionId);
        return { ok: true, session: updated, payload };
      }

      case TRANSITION_ACTIONS.START_QUESTION: {
        if (session.state === SESSION_STATES.LOBBY_FROZEN) {
          const result = await this._enterPreviewPhase(sessionId, 0);
          return { ok: true, ...result };
        }
        if (session.state === SESSION_STATES.QUESTION_PREVIEW) {
          const acquired = await this.store.acquireTimerLock(
            sessionId,
            SESSION_STATES.QUESTION_PREVIEW,
            session.currentQuestionIndex,
          );
          if (acquired) {
            const result = await this._enterActivePhase(sessionId, session.currentQuestionIndex);
            return { ok: true, ...result };
          }
          return { ok: true, session };
        }
        return { ok: false, status: 409, error: `Cannot START_QUESTION from ${session.state}` };
      }

      case TRANSITION_ACTIONS.REVEAL_ANSWER: {
        if (session.state !== SESSION_STATES.QUESTION_ACTIVE) {
          return { ok: false, status: 409, error: `Cannot REVEAL_ANSWER from ${session.state}` };
        }
        await this.store.acquireTimerLock(
          sessionId,
          SESSION_STATES.QUESTION_ACTIVE,
          session.currentQuestionIndex,
        );
        const result = await this._enterRevealPhase(sessionId);
        return { ok: true, ...result };
      }

      case TRANSITION_ACTIONS.NEXT_QUESTION: {
        if (session.state !== SESSION_STATES.QUESTION_REVEAL) {
          return { ok: false, status: 409, error: `Cannot NEXT_QUESTION from ${session.state}` };
        }
        const nextIndex = (session.currentQuestionIndex ?? 0) + 1;
        const result = await this._enterPreviewPhase(sessionId, nextIndex);
        return { ok: true, ...result };
      }

      case TRANSITION_ACTIONS.FINISH_GAME: {
        const result = await this._enterPodiumPhase(sessionId);
        return { ok: true, ...result };
      }

      default:
        return { ok: false, status: 400, error: `Unknown transition action: ${action}` };
    }
  }

  _scheduleAnswerPulse(sessionId) {
    if (this.answerPulseTimers.has(sessionId)) return;
    const handle = setTimeout(async () => {
      this.answerPulseTimers.delete(sessionId);
      try {
        const session = await this.store.getSession(sessionId);
        if (session && session.state === SESSION_STATES.QUESTION_ACTIVE) {
          await this.broadcastStateSync(sessionId);
        }
      } catch (err) {
        console.error('[GameEngine] answer pulse error:', err);
      }
    }, 150);
    if (typeof handle.unref === 'function') handle.unref();
    this.answerPulseTimers.set(sessionId, handle);
  }

  async handleSubmitAnswer({ ws, auth, message }) {
    const startHr = performance.now();
    const { sessionId, questionIndex, selectedSymbol, timeElapsedMs } = message || {};

    if (!auth || auth.role !== 'PLAYER' || auth.sessionId !== sessionId) {
      await this.wsHub.sendDirect(ws, { type: 'ERROR', error: 'UNAUTHORIZED' });
      return;
    }

    if (!SYMBOL_IDS.includes(selectedSymbol)) {
      await this.wsHub.sendDirect(ws, { type: 'ERROR', error: 'INVALID_SYMBOL' });
      return;
    }

    const session = await this.store.getSession(sessionId);
    if (!session || session.state !== SESSION_STATES.QUESTION_ACTIVE) {
      await this.wsHub.sendDirect(ws, { type: 'ERROR', error: 'QUESTION_NOT_ACTIVE' });
      return;
    }

    if (questionIndex !== session.currentQuestionIndex) {
      await this.wsHub.sendDirect(ws, { type: 'ERROR', error: 'QUESTION_INDEX_MISMATCH' });
      return;
    }

    const questions = await this.store.getQuestions(sessionId);
    const question = questions[questionIndex];
    if (!question) {
      await this.wsHub.sendDirect(ws, { type: 'ERROR', error: 'QUESTION_NOT_FOUND' });
      return;
    }

    const timing = validateAnswerTiming({
      timeElapsedMs,
      totalDurationMs: question.durationMs,
      questionStartedAt: session.questionStartedAt,
      serverReceiveTime: Date.now(),
    });

    if (!timing.valid) {
      await this.wsHub.sendDirect(ws, {
        type: 'ANSWER_REJECTED',
        reason: timing.reason,
        questionIndex,
      });
      return;
    }

    const player = await this.store.getPlayer(sessionId, auth.playerId);
    if (!player) {
      await this.wsHub.sendDirect(ws, { type: 'ERROR', error: 'PLAYER_NOT_FOUND' });
      return;
    }

    const isCorrect = selectedSymbol === question.correctSymbol;
    const scored = calculateAnswerScore({
      isCorrect,
      timeElapsedMs,
      totalDurationMs: question.durationMs,
      previousStreak: player.streak || 0,
    });

    const processingLatencyMs = Number((performance.now() - startHr).toFixed(2));
    const writeRes = await this.store.recordAnswerAtomic({
      sessionId,
      questionIndex,
      playerId: auth.playerId,
      selectedSymbol,
      isCorrect,
      timeRemainingMs: scored.timeRemainingMs,
      pointsAwarded: scored.pointsAwarded,
      newStreak: scored.newStreak,
      processingLatencyMs,
      existingPlayer: player,
    });

    if (writeRes.duplicate) {
      await this.wsHub.sendDirect(ws, {
        type: 'ANSWER_ACK',
        received: true,
        duplicate: true,
        lockedSymbol: writeRes.existing?.selectedSymbol || selectedSymbol,
        questionIndex,
      });
      return;
    }

    await this.wsHub.sendDirect(ws, {
      type: 'ANSWER_ACK',
      received: true,
      lockedSymbol: selectedSymbol,
      questionIndex,
    });

    const totalPlayers = await this.store.getPlayerCount(sessionId);
    if (totalPlayers > 0 && writeRes.answerCount >= totalPlayers) {
      const acquired = await this.store.acquireTimerLock(
        sessionId,
        SESSION_STATES.QUESTION_ACTIVE,
        questionIndex,
      );
      if (acquired) {
        await this._enterRevealPhase(sessionId);
        return;
      }
    }

    this._scheduleAnswerPulse(sessionId);
  }
}

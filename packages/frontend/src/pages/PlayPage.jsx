import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { SESSION_STATES, SYMBOLS, TIMING } from '@aws-gamify/shared';
import { apiFetch, getStoredPlayerSession, savePlayerSession } from '../lib/api.js';
import { LanguageSwitcher, useLanguage } from '../lib/i18n.jsx';
import { useQuizSocket } from '../lib/useQuizSocket.js';
import { SymbolIcon } from '../components/SymbolIcon.jsx';

export default function PlayPage() {
  const { sessionId } = useParams();
  const { lang, t, tError } = useLanguage();

  const [playerSession, setPlayerSession] = useState(() => getStoredPlayerSession(sessionId));
  const [nicknameInput, setNicknameInput] = useState('');
  const [regError, setRegError] = useState('');
  const [registering, setRegistering] = useState(false);

  const [lobby, setLobby] = useState(null);
  const [lobbyError, setLobbyError] = useState('');
  const [localLockedSymbol, setLocalLockedSymbol] = useState(null);

  useEffect(() => {
    let sentinel = null;
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
          sentinel = await navigator.wakeLock.request('screen');
        }
      } catch {
        // ignore
      }
    };

    requestWakeLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (sentinel) {
        sentinel.release().catch(() => {});
      }
    };
  }, []);

  const hasToken = Boolean(playerSession?.sessionToken);
  const lobbyLeftOpen = Boolean(
    lobby &&
      lobby.state !== SESSION_STATES.DRAFT &&
      lobby.state !== SESSION_STATES.LOBBY_OPEN,
  );

  useEffect(() => {
    if (lobbyLeftOpen) return undefined;
    let active = true;

    const pollLobby = async () => {
      try {
        const data = await apiFetch(`/api/sessions/${sessionId}/lobby`);
        if (active) {
          setLobby(data);
          setLobbyError('');
        }
      } catch (err) {
        if (active) setLobbyError(tError(err.message));
      }
    };

    pollLobby();
    const timer = setInterval(pollLobby, TIMING.LOBBY_POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [sessionId, lobbyLeftOpen, tError]);

  const wsEnabled = hasToken && lobbyLeftOpen;

  const { status, gameState, answerAck, lastError, sendMessage, getElapsedMs } = useQuizSocket({
    enabled: wsEnabled,
    urlQuery: playerSession?.sessionToken
      ? `token=${encodeURIComponent(playerSession.sessionToken)}`
      : '',
  });

  useEffect(() => {
    setLocalLockedSymbol(null);
  }, [gameState?.questionIndex, gameState?.state]);

  const handleRegister = async (e) => {
    e.preventDefault();
    setRegError('');
    if (!nicknameInput.trim()) {
      setRegError(t('enterNicknameError'));
      return;
    }

    setRegistering(true);
    try {
      const reg = await apiFetch(`/api/sessions/${sessionId}/register`, {
        method: 'POST',
        body: JSON.stringify({ nickname: nicknameInput.trim() }),
      });
      const stored = {
        playerId: reg.playerId,
        nickname: reg.nickname,
        sessionToken: reg.sessionToken,
      };
      savePlayerSession(sessionId, stored);
      setPlayerSession(stored);
    } catch (err) {
      setRegError(tError(err.message));
    } finally {
      setRegistering(false);
    }
  };

  const handleSymbolTap = (symbolId) => {
    if (localLockedSymbol || answerAck?.received) return;
    if (gameState?.state !== SESSION_STATES.QUESTION_ACTIVE) return;

    if (navigator.vibrate) {
      navigator.vibrate(40);
    }

    const timeElapsedMs = Math.max(100, getElapsedMs());
    setLocalLockedSymbol(symbolId);

    sendMessage({
      action: 'SUBMIT_ANSWER',
      sessionId,
      questionIndex: gameState.questionIndex,
      selectedSymbol: symbolId,
      timeElapsedMs,
    });
  };

  const localizedTitle =
    lobby?.titleTranslations?.[lang]?.trim() ||
    gameState?.titleTranslations?.[lang]?.trim() ||
    gameState?.title ||
    lobby?.title ||
    t('joinLiveQuizTitle');

  if (!hasToken) {
    return (
      <main className="play-shell ambient-backdrop">
        <header className="play-header">
          <div className="play-header-left">
            <span className="badge badge-stage">{t('playerController')}</span>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.86rem', fontWeight: 700 }}>
              {lobby?.joinCode ? `${t('roomPrefix')}: ${lobby.joinCode}` : sessionId}
            </span>
          </div>
          <div className="play-header-right">
            <LanguageSwitcher />
          </div>
        </header>
        <section className="play-center-screen">
          <div className="card" style={{ width: '100%', maxWidth: 370 }}>
            <h1 style={{ margin: '0 0 14px', fontSize: '1.5rem' }}>{localizedTitle}</h1>
            {lobbyError ? (
              <div className="error-banner">{lobbyError}</div>
            ) : (
              <form
                onSubmit={handleRegister}
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <input
                  className="input"
                  placeholder={t('pickNicknamePlaceholder')}
                  maxLength={18}
                  value={nicknameInput}
                  onChange={(e) => setNicknameInput(e.target.value)}
                  autoFocus
                />
                {regError && <div className="error-banner">{regError}</div>}
                <button
                  className="btn btn-primary"
                  type="submit"
                  disabled={registering || (lobby && lobby.state !== SESSION_STATES.LOBBY_OPEN)}
                >
                  {registering
                    ? t('joining')
                    : lobby && lobby.state !== SESSION_STATES.LOBBY_OPEN
                      ? lobby.state === SESSION_STATES.DRAFT
                        ? t('waitingHostOpen')
                        : t('quizAlreadyStarted')
                      : t('joinQuizBtn')}
                </button>
              </form>
            )}
          </div>
        </section>
      </main>
    );
  }

  const activeState = gameState?.state || lobby?.state || SESSION_STATES.LOBBY_OPEN;
  const personal = gameState?.personal || {};
  const lockedChoice = answerAck?.lockedSymbol || localLockedSymbol || personal.selectedSymbol;

  return (
    <main className="play-shell ambient-backdrop">
      <header className="play-header">
        <div className="play-header-left">
          <span className="play-nickname">{playerSession.nickname}</span>
          {typeof personal.totalScore === 'number' && (
            <span style={{ fontWeight: 800, color: 'var(--aws-orange)', fontSize: '0.92rem', flexShrink: 0 }}>
              {personal.totalScore.toLocaleString()} pts
            </span>
          )}
        </div>
        <div className="play-header-right">
          <LanguageSwitcher />
          <span
            className={`badge ${
              !wsEnabled ? 'badge-stage' : status === 'connected' ? 'badge-live' : 'badge-warn'
            }`}
          >
            {wsEnabled && status === 'connected' && <span className="live-dot" />}
            {!wsEnabled
              ? t('waitingRoom')
              : status === 'connected'
                ? t('connected')
                : t('reconnecting')}
          </span>
        </div>
      </header>

      {lastError && (
        <div className="error-banner" style={{ margin: '10px 14px 0' }}>
          {tError(lastError)}
        </div>
      )}

      {(activeState === SESSION_STATES.DRAFT || activeState === SESSION_STATES.LOBBY_OPEN) && (
        <section className="play-center-screen">
          <div className="pulse-ring" aria-hidden="true">
            <SymbolIcon symbolId="CIRCLE" size={26} color="#FF9900" />
          </div>
          <span className="badge badge-live">{t('youreIn')}</span>
          <h2 style={{ margin: 0, fontSize: '1.75rem' }}>{t('watchBigScreen')}</h2>
          <p style={{ color: 'var(--text-muted)', maxWidth: 310, margin: 0, lineHeight: 1.5 }}>
            {t('spotSavedBody')}
          </p>
        </section>
      )}

      {(activeState === SESSION_STATES.LOBBY_FROZEN ||
        activeState === SESSION_STATES.QUESTION_PREVIEW) && (
        <section className="play-center-screen">
          <div className="pulse-ring" aria-hidden="true">
            <SymbolIcon symbolId="DIAMOND" size={26} color="#FF9900" />
          </div>
          <span className="badge badge-stage">
            {activeState === SESSION_STATES.QUESTION_PREVIEW
              ? t('questionOf', {
                  current: (gameState?.questionIndex ?? 0) + 1,
                  total: gameState?.totalQuestions || 0,
                })
              : t('startingSoon')}
          </span>
          <h2 style={{ margin: 0, fontSize: '1.75rem' }}>
            {activeState === SESSION_STATES.QUESTION_PREVIEW
              ? t('eyesOnScreen')
              : t('waitingQuestion1')}
          </h2>
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>{t('buttonsUnlockHint')}</p>
        </section>
      )}

      {activeState === SESSION_STATES.QUESTION_ACTIVE && (
        <>
          <section className="play-pad-grid" aria-label="Answer Pad">
            {SYMBOLS.map((sym) => {
              const isChosen = lockedChoice === sym.id;
              const isDimmed = Boolean(lockedChoice) && !isChosen;
              return (
                <button
                  key={sym.id}
                  type="button"
                  disabled={Boolean(lockedChoice)}
                  onClick={() => handleSymbolTap(sym.id)}
                  className={`play-symbol-btn ${isChosen ? 'locked' : ''} ${isDimmed ? 'dimmed' : ''}`}
                  style={{ backgroundColor: sym.color }}
                  aria-label={sym.label}
                >
                  <SymbolIcon symbolId={sym.id} size={74} />
                </button>
              );
            })}
          </section>
          {lockedChoice && <div className="play-lock-banner">{t('lockedInBanner')}</div>}
        </>
      )}

      {activeState === SESSION_STATES.QUESTION_REVEAL && (
        <section className="play-center-screen">
          <div className={`result-card ${personal.isCorrect ? 'correct' : 'wrong'}`}>
            <div className="display-font" style={{ fontSize: '1.9rem', fontWeight: 900 }}>
              {personal.isCorrect
                ? t('correctResult')
                : personal.timedOut
                  ? t('timesUpResult')
                  : t('incorrectResult')}
            </div>
            <div className="display-font" style={{ fontSize: '2.3rem', fontWeight: 900 }}>
              +{personal.pointsAwarded || 0} pts
            </div>
            {personal.streak > 0 && (
              <span
                className="badge"
                style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', borderColor: 'rgba(255,255,255,0.35)' }}
              >
                {t('streakBadge', { count: personal.streak })}
              </span>
            )}
            <div style={{ fontSize: '1.08rem', fontWeight: 700, marginTop: 4 }}>
              {t('totalScoreLabel', { score: (personal.totalScore || 0).toLocaleString() })}
            </div>
            {typeof personal.rank === 'number' && (
              <div style={{ fontSize: '1rem', fontWeight: 700, opacity: 0.95 }}>
                {personal.rank === 1
                  ? t('rankFirst')
                  : t('rankBehind', {
                      rank: personal.rank,
                      pts: personal.pointsBehindAbove,
                      name: personal.aboveNickname || `#${personal.aboveRank}`,
                      aboveRank: personal.aboveRank,
                    })}
              </div>
            )}
          </div>
        </section>
      )}

      {activeState === SESSION_STATES.PODIUM_FINAL && (
        <section className="play-center-screen">
          <span className="badge badge-stage">{t('gameOver')}</span>
          <h2 style={{ margin: 0, fontSize: '1.9rem' }}>
            {personal.rank ? t('placedRank', { rank: personal.rank }) : t('thanksForPlaying')}
          </h2>
          <div className="card" style={{ width: '100%', maxWidth: 350 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 700 }}>
                  {t('finalScore')}
                </div>
                <div
                  className="display-font"
                  style={{ fontSize: '1.65rem', fontWeight: 800, color: 'var(--aws-orange)' }}
                >
                  {(personal.totalScore || 0).toLocaleString()}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 700 }}>
                  {t('accuracy')}
                </div>
                <div className="display-font" style={{ fontSize: '1.65rem', fontWeight: 800 }}>
                  {personal.correctCount || 0} / {personal.totalQuestions || 0}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 700 }}>
                  {t('bestStreak')}
                </div>
                <div className="display-font" style={{ fontSize: '1.4rem', fontWeight: 800 }}>
                  x{personal.bestStreak || 0}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 700 }}>
                  {t('playersLabel')}
                </div>
                <div className="display-font" style={{ fontSize: '1.4rem', fontWeight: 800 }}>
                  {personal.totalPlayers || '-'}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

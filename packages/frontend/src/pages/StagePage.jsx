import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { SESSION_STATES, SYMBOL_MAP, TIMING, pickLocalizedText } from '@aws-gamify/shared';
import { apiFetch } from '../lib/api.js';
import { LanguageSwitcher, useLanguage } from '../lib/i18n.jsx';
import { useQuizSocket } from '../lib/useQuizSocket.js';
import { stageSound } from '../lib/stageSound.js';
import { SymbolIcon } from '../components/SymbolIcon.jsx';
import { PodiumCeremony } from '../components/PodiumCeremony.jsx';

const PILL_COLORS = ['#E11D48', '#2563EB', '#D97706', '#059669', '#0284C7', '#9333EA', '#EA580C'];

export default function StagePage() {
  const { sessionId } = useParams();
  const { lang, t, tError } = useLanguage();

  const [lobby, setLobby] = useState(null);
  const [lobbyError, setLobbyError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [countdownPct, setCountdownPct] = useState(100);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [previewSecs, setPreviewSecs] = useState(3);
  const [showLeaderboardInReveal, setShowLeaderboardInReveal] = useState(false);
  const [showFullFinalRankings, setShowFullFinalRankings] = useState(false);
  const [ceremonyReplayKey, setCeremonyReplayKey] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const prevPlayerCountRef = useRef(0);
  const lastSoundStateRef = useRef('');
  const lastTickSecRef = useRef(-1);

  const joinUrl = useMemo(() => `${window.location.origin}/play/${sessionId}`, [sessionId]);

  useEffect(() => {
    QRCode.toDataURL(joinUrl, {
      width: 300,
      margin: 1,
      color: { dark: '#0F1B2A', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [joinUrl]);

  const wsEnabled = Boolean(
    lobby &&
      lobby.state !== SESSION_STATES.DRAFT &&
      lobby.state !== SESSION_STATES.LOBBY_OPEN,
  );

  useEffect(() => {
    if (wsEnabled) return undefined;
    let active = true;

    const loadLobby = async () => {
      try {
        const data = await apiFetch(`/api/sessions/${sessionId}/lobby`);
        if (active) {
          if (data.playerCount > prevPlayerCountRef.current && prevPlayerCountRef.current > 0) {
            stageSound.playPlayerJoin();
          }
          prevPlayerCountRef.current = data.playerCount;
          setLobby(data);
          setLobbyError('');
        }
      } catch (err) {
        if (active) setLobbyError(tError(err.message));
      }
    };

    loadLobby();
    const timer = setInterval(loadLobby, TIMING.LOBBY_POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [sessionId, wsEnabled, tError]);

  const { gameState, status } = useQuizSocket({
    enabled: wsEnabled,
    urlQuery: `sessionId=${encodeURIComponent(sessionId)}&role=STAGE`,
  });

  const activeState = gameState?.state || lobby?.state || SESSION_STATES.DRAFT;

  useEffect(() => {
    const key = `${activeState}:${gameState?.questionIndex ?? 0}`;
    if (lastSoundStateRef.current === key) return;
    lastSoundStateRef.current = key;
    if (activeState === SESSION_STATES.QUESTION_ACTIVE) {
      stageSound.playQuestionStart();
    } else if (activeState === SESSION_STATES.QUESTION_REVEAL) {
      stageSound.playReveal();
    } else if (activeState === SESSION_STATES.PODIUM_FINAL) {
      stageSound.playPodium();
    }
  }, [activeState, gameState?.questionIndex]);

  useEffect(() => {
    if (activeState !== SESSION_STATES.QUESTION_PREVIEW) {
      setPreviewSecs(3);
      return undefined;
    }
    setPreviewSecs(3);
    const t1 = setTimeout(() => setPreviewSecs(2), 1000);
    const t2 = setTimeout(() => setPreviewSecs(1), 2000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [activeState, gameState?.questionIndex]);

  useEffect(() => {
    if (activeState !== SESSION_STATES.QUESTION_ACTIVE || !gameState?.durationMs) {
      setCountdownPct(100);
      setSecondsLeft(0);
      lastTickSecRef.current = -1;
      return undefined;
    }

    const alreadyElapsed = gameState.questionStartedAt
      ? Math.max(0, (gameState.serverTimestamp || Date.now()) - gameState.questionStartedAt)
      : 0;
    const startTime = performance.now() - alreadyElapsed;
    const duration = gameState.durationMs;
    let rafId = 0;

    const tick = () => {
      const elapsed = performance.now() - startTime;
      const remaining = Math.max(0, duration - elapsed);
      const pct = Math.max(0, (remaining / duration) * 100);
      const secs = Math.ceil(remaining / 1000);

      setCountdownPct(pct);
      setSecondsLeft(secs);
      if (secs <= 3 && secs > 0 && secs !== lastTickSecRef.current) {
        lastTickSecRef.current = secs;
        stageSound.playTick();
      }
      if (pct > 0) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    activeState,
    gameState?.questionIndex,
    gameState?.questionStartedAt,
    gameState?.serverTimestamp,
    gameState?.durationMs,
  ]);

  useEffect(() => {
    if (activeState !== SESSION_STATES.QUESTION_REVEAL) {
      setShowLeaderboardInReveal(false);
      return undefined;
    }
    const timer = setTimeout(() => {
      setShowLeaderboardInReveal(true);
    }, 3200);
    return () => clearTimeout(timer);
  }, [activeState, gameState?.questionIndex]);

  const toggleSound = () => {
    if (soundEnabled) {
      stageSound.disable();
      setSoundEnabled(false);
    } else {
      stageSound.enable();
      setSoundEnabled(true);
    }
  };

  if (lobbyError && !gameState) {
    return (
      <main
        className="stage-page ambient-backdrop"
        style={{ justifyContent: 'center', alignItems: 'center' }}
      >
        <div style={{ position: 'absolute', top: 18, right: 20 }}>
          <LanguageSwitcher />
        </div>
        <div className="card" style={{ maxWidth: 480, textAlign: 'center' }}>
          <h2>{t('stageUnavailable')}</h2>
          <p className="error-banner">{lobbyError}</p>
        </div>
      </main>
    );
  }

  const titleObj = {
    text: gameState?.title || lobby?.title || 'AWS Live Quiz',
    translations: gameState?.titleTranslations || lobby?.titleTranslations || null,
  };
  const displayTitle = pickLocalizedText(titleObj, lang);

  const joinCode = gameState?.joinCode || lobby?.joinCode || '------';
  const playerCount = gameState?.playerCount ?? lobby?.playerCount ?? 0;

  if (activeState === SESSION_STATES.DRAFT || activeState === SESSION_STATES.LOBBY_OPEN) {
    return (
      <main className="stage-page ambient-backdrop">
        <header className="stage-topbar">
          <div>
            <span className="badge badge-stage">
              {activeState === SESSION_STATES.DRAFT ? t('settingUp') : t('joinNow')}
            </span>
            <h1 style={{ margin: '6px 0 0', fontSize: 'clamp(1.3rem, 2.5vw, 1.9rem)' }}>
              {displayTitle}
            </h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <LanguageSwitcher />
            <button type="button" className="btn btn-stage-ghost" onClick={toggleSound}>
              {soundEnabled ? t('soundOn') : t('soundOff')}
            </button>
            <div style={{ textAlign: 'right' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 700 }}>
                {t('roomCodeLabel')}
              </div>
              <div className="stage-room-code" style={{ fontSize: '1.9rem' }}>
                {joinCode}
              </div>
            </div>
          </div>
        </header>

        <section className="stage-lobby-grid">
          <div className="stage-qr-panel">
            <div className="stage-qr-box">
              {qrDataUrl ? <img src={qrDataUrl} alt="QR Code" /> : <span>{t('loadingQr')}</span>}
            </div>
            <div className="stage-room-code">{joinCode}</div>
            <div className="stage-join-url">{joinUrl}</div>
          </div>

          <div className="stage-players-panel">
            <div className="stage-player-count-big">
              <span key={playerCount}>{playerCount}</span>{' '}
              {playerCount === 1 ? t('playerWordSingular') : t('playerWordPlural')}{' '}
              {t('readySuffix')}
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: '1.15rem', margin: 0 }}>
              {activeState === SESSION_STATES.DRAFT ? t('waitingHostLobby') : t('scanQrPrompt')}
            </p>
            <div className="nickname-cloud">
              {(lobby?.recentNicknames || []).map((name, idx) => {
                const bg = PILL_COLORS[idx % PILL_COLORS.length];
                return (
                  <span
                    key={`${name}-${idx}`}
                    className="nickname-pill"
                    style={{ backgroundColor: bg }}
                  >
                    <span className="nickname-avatar">{name.slice(0, 1).toUpperCase()}</span>
                    {name}
                  </span>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    );
  }

  if (activeState === SESSION_STATES.LOBBY_FROZEN) {
    const connectedPlayers = gameState?.connectedCounts?.players || 0;
    return (
      <main className="stage-page stage-fit ambient-backdrop">
        <header className="stage-topbar">
          <h1 style={{ margin: 0, fontSize: 'clamp(1.25rem, 2.4vw, 1.85rem)' }}>{displayTitle}</h1>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <LanguageSwitcher />
            <button type="button" className="btn btn-stage-ghost" onClick={toggleSound}>
              {soundEnabled ? t('soundOn') : t('soundOff')}
            </button>
            <span className={`badge ${status === 'connected' ? 'badge-live' : 'badge-stage'}`}>
              {status === 'connected' && <span className="live-dot" />}
              {status === 'connected' ? t('liveBadge') : t('connectingBadge')}
            </span>
          </div>
        </header>
        <div className="stage-question-center">
          <div className="stage-question-banner">
            <span className="badge" style={{ marginBottom: 12 }}>
              {t('doorsLocked')}
            </span>
            <h2 className="stage-question-text">{t('eyesUpTitle')}</h2>
            <p style={{ fontSize: '1.35rem', color: 'var(--text-muted)', margin: '12px 0 0' }}>
              {t('playersConnectedCount', { connected: connectedPlayers, total: playerCount })}
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (activeState === SESSION_STATES.PODIUM_FINAL) {
    const podium = gameState?.podiumTop3 || [];
    const rest = (gameState?.leaderboardTop5 || []).slice(3, 5);
    const fullStandings = gameState?.finalStandings || gameState?.leaderboardTop5 || [];
    const totalQ = gameState?.totalQuestions || 0;

    return (
      <main className="stage-page ambient-backdrop">
        <header className="stage-topbar" style={{ position: 'relative', zIndex: 4 }}>
          <h1 style={{ margin: 0, fontSize: 'clamp(1.25rem, 2.3vw, 1.85rem)' }}>
            {displayTitle} — {t('finalWinners')}
          </h1>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <LanguageSwitcher />
            <button type="button" className="btn btn-stage-ghost" onClick={toggleSound}>
              {soundEnabled ? t('soundOn') : t('soundOff')}
            </button>
            {!showFullFinalRankings && (
              <button
                type="button"
                className="btn btn-stage-ghost"
                onClick={() => setCeremonyReplayKey((k) => k + 1)}
              >
                {t('replayCeremony')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => setShowFullFinalRankings((v) => !v)}
            >
              {showFullFinalRankings ? t('backToPodium') : t('showFullRankings')}
            </button>
          </div>
        </header>

        {showFullFinalRankings ? (
          <div
            className="stage-question-center"
            style={{ justifyContent: 'flex-start', paddingTop: 18, position: 'relative', zIndex: 3 }}
          >
            <h2 style={{ margin: '0 0 18px', fontSize: '1.65rem' }}>
              {t('fullFinalRankingsTitle')}
            </h2>
            <div className="leaderboard-list">
              {fullStandings.map((entry) => {
                const pct = totalQ > 0 ? Math.round(((entry.correctCount || 0) / totalQ) * 100) : 0;
                return (
                  <div
                    key={entry.playerId}
                    className={`leaderboard-row ${entry.rank === 1 ? 'rank-1' : ''}`}
                  >
                    <span style={{ color: 'var(--aws-orange)' }}>#{entry.rank}</span>
                    <span>{entry.nickname}</span>
                    <span style={{ color: 'var(--text-muted)', fontSize: '1rem' }}>
                      {entry.correctCount}/{totalQ} ({pct}%)
                    </span>
                    <span style={{ textAlign: 'right' }}>{entry.score.toLocaleString()} pts</span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <PodiumCeremony
            podiumTop3={podium}
            restTop5={rest}
            totalQuestions={totalQ}
            replayKey={ceremonyReplayKey}
          />
        )}
      </main>
    );
  }

  const q = gameState?.questionData;
  const qNum = (gameState?.questionIndex ?? 0) + 1;
  const totalQ = gameState?.totalQuestions || 0;
  const answered = gameState?.answerCount || 0;
  const denom = Math.max(gameState?.connectedCounts?.players || 0, playerCount, 1);
  const distribution = gameState?.distribution || {};
  const totalDistVotes = Object.values(distribution).reduce((acc, v) => acc + v, 0);

  if (activeState === SESSION_STATES.QUESTION_REVEAL && showLeaderboardInReveal) {
    const top5 = gameState?.leaderboardTop5 || [];
    return (
      <main className="stage-page stage-fit ambient-backdrop">
        <header className="stage-topbar">
          <div className="stage-counter">{t('top5Standings', { q: qNum, total: totalQ })}</div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <LanguageSwitcher />
            <button
              type="button"
              className="btn btn-stage-ghost"
              onClick={() => setShowLeaderboardInReveal(false)}
            >
              {t('showAnswerBreakdown')}
            </button>
          </div>
        </header>

        <div className="stage-question-center" style={{ justifyContent: 'flex-start', paddingTop: 18 }}>
          <div className="leaderboard-list">
            {top5.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', fontSize: '1.25rem' }}>
                {t('noScoresYet')}
              </div>
            ) : (
              top5.map((row, idx) => (
                <div
                  key={row.playerId}
                  className={`leaderboard-row ${row.rank === 1 ? 'rank-1' : ''}`}
                  style={{ animationDelay: `${idx * 0.08}s` }}
                >
                  <span style={{ color: 'var(--aws-orange)' }}>#{row.rank}</span>
                  <span>{row.nickname}</span>
                  <span>
                    {row.rankDelta > 0 && <span className="rank-delta-up">▲ {row.rankDelta}</span>}
                    {row.rankDelta < 0 && (
                      <span className="rank-delta-down">▼ {Math.abs(row.rankDelta)}</span>
                    )}
                    {row.rankDelta === 0 && <span className="rank-delta-flat">—</span>}
                  </span>
                  <span style={{ textAlign: 'right' }}>{row.score.toLocaleString()} pts</span>
                </div>
              ))
            )}
          </div>
        </div>
      </main>
    );
  }

  const barBackground =
    countdownPct > 45
      ? 'repeating-linear-gradient(45deg, #10b981, #10b981 20px, #059669 20px, #059669 40px)'
      : countdownPct > 22
        ? 'repeating-linear-gradient(45deg, #ffad33, #ffad33 20px, #ff9900 20px, #ff9900 40px)'
        : 'repeating-linear-gradient(45deg, #f43f5e, #f43f5e 20px, #e11d48 20px, #e11d48 40px)';

  const qText = q ? pickLocalizedText(q, lang) : t('loadingQuestion');

  return (
    <main className="stage-page stage-fit ambient-backdrop">
      <header className="stage-topbar">
        <div className="stage-counter">{t('questionOf', { current: qNum, total: totalQ })}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <LanguageSwitcher />
          {activeState === SESSION_STATES.QUESTION_PREVIEW && (
            <span className="badge badge-stage">{t('readTheScreen')}</span>
          )}
          {activeState === SESSION_STATES.QUESTION_ACTIVE && (
            <span className="badge badge-live" style={{ fontSize: '1rem' }}>
              <span className="live-dot" />
              {t('secondsLeft', { secs: secondsLeft })}
            </span>
          )}
          {activeState === SESSION_STATES.QUESTION_REVEAL && (
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => setShowLeaderboardInReveal(true)}
            >
              {t('showTop5')}
            </button>
          )}
        </div>
        <div className="stage-answered">{t('answeredCount', { answered, total: denom })}</div>
      </header>

      {activeState === SESSION_STATES.QUESTION_ACTIVE && (
        <div className="countdown-track" aria-label="Time remaining">
          <div
            className={`countdown-fill ${countdownPct <= 22 ? 'urgent' : ''}`}
            style={{ width: `${countdownPct}%`, backgroundImage: barBackground }}
          />
        </div>
      )}

      <section className="stage-question-center">
        <div className="stage-question-banner">
          <h2 className="stage-question-text">{qText}</h2>
        </div>
        {activeState === SESSION_STATES.QUESTION_PREVIEW && (
          <div className="preview-countdown-pill">{previewSecs}</div>
        )}
      </section>

      <section className="stage-options-grid">
        {(q?.options || []).map((opt) => {
          const meta = SYMBOL_MAP[opt.symbol];
          const isReveal = activeState === SESSION_STATES.QUESTION_REVEAL;
          const isWinner = isReveal && q?.correctSymbol === opt.symbol;
          const isDimmed = isReveal && !isWinner;
          const votes = distribution[opt.symbol] || 0;
          const pct = totalDistVotes > 0 ? Math.round((votes / totalDistVotes) * 100) : 0;
          const optText = pickLocalizedText(opt, lang);

          return (
            <div
              key={opt.symbol}
              className={`stage-option-card ${isWinner ? 'winner' : ''} ${isDimmed ? 'dimmed' : ''}`}
              style={{ backgroundColor: meta?.color || '#2563EB' }}
            >
              {isReveal && <div className="stage-option-fill-bar" style={{ width: `${pct}%` }} />}
              <SymbolIcon symbolId={opt.symbol} size={40} />
              <div className="stage-option-text">{optText}</div>
              {isReveal && (
                <div className="stage-option-pct">
                  {isWinner ? '✓ ' : ''}
                  {pct}% ({votes})
                </div>
              )}
            </div>
          );
        })}
      </section>
    </main>
  );
}

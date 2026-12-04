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

const PILL_COLORS = ['#E21B3C', '#1368CE', '#D89E00', '#26890C', '#7C3AED', '#DB2777', '#0891B2'];
const STAGE_MODE_KEY = 'livequiz:stageMode';

export default function StagePage() {
  const { sessionId } = useParams();
  const { lang, setLang, t, tError } = useLanguage();

  const [stageMode, setStageMode] = useState(() => {
    try {
      const saved = localStorage.getItem(STAGE_MODE_KEY);
      if (saved === 'en' || saved === 'fr' || saved === 'both') return saved;
    } catch {
      // ignore
    }
    return 'both';
  });

  const handleStageModeChange = (mode) => {
    setStageMode(mode);
    try {
      localStorage.setItem(STAGE_MODE_KEY, mode);
    } catch {
      // ignore
    }
    if (mode === 'en' || mode === 'fr') {
      setLang(mode);
    }
  };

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
      width: 320,
      margin: 1,
      color: { dark: '#2D0E5E', light: '#FFFFFF' },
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

  const renderStageLanguagePill = () => (
    <LanguageSwitcher
      value={stageMode}
      onChange={handleStageModeChange}
      extraOptions={[
        { id: 'en', label: 'EN' },
        { id: 'fr', label: 'FR' },
        { id: 'both', label: 'EN + FR' },
      ]}
    />
  );

  if (lobbyError && !gameState) {
    return (
      <main
        className="stage-page ambient-backdrop"
        style={{ justifyContent: 'center', alignItems: 'center' }}
      >
        <div style={{ position: 'absolute', top: 18, right: 20 }}>
          {renderStageLanguagePill()}
        </div>
        <div className="card" style={{ maxWidth: 480, textAlign: 'center' }}>
          <h2>{t('stageUnavailable')}</h2>
          <p className="error-banner">{lobbyError}</p>
        </div>
      </main>
    );
  }

  const titleObj = {
    text: gameState?.title || lobby?.title || 'Live Quiz Show',
    translations: gameState?.titleTranslations || lobby?.titleTranslations || null,
  };
  const titleEn = pickLocalizedText(titleObj, 'en');
  const titleFr = pickLocalizedText(titleObj, 'fr');
  const displayTitle =
    stageMode === 'both'
      ? titleEn !== titleFr && titleFr
        ? `${titleEn} / ${titleFr}`
        : titleEn
      : pickLocalizedText(titleObj, stageMode);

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
            <h1 style={{ margin: '6px 0 0', fontSize: '1.9rem' }}>{displayTitle}</h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {renderStageLanguagePill()}
            <button type="button" className="btn btn-stage-ghost" onClick={toggleSound}>
              {soundEnabled ? t('soundOn') : t('soundOff')}
            </button>
            <div style={{ textAlign: 'right' }}>
              <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: '0.82rem', fontWeight: 700 }}>
                {t('roomCodeLabel')}
              </div>
              <div className="stage-room-code" style={{ fontSize: '2.1rem', color: '#FBBF24' }}>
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
            <p style={{ color: 'rgba(255,255,255,0.88)', fontSize: '1.2rem', margin: 0 }}>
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
      <main className="stage-page ambient-backdrop">
        <header className="stage-topbar">
          <h1 style={{ margin: 0, fontSize: '1.9rem' }}>{displayTitle}</h1>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            {renderStageLanguagePill()}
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
            <span className="badge" style={{ marginBottom: 14 }}>
              {t('doorsLocked')}
            </span>
            <h2 className="stage-question-text">{t('eyesUpTitle')}</h2>
            <p style={{ fontSize: '1.5rem', color: 'var(--ink-muted)', margin: '14px 0 0' }}>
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
          <h1 style={{ margin: 0, fontSize: '1.9rem' }}>
            {displayTitle} — {t('finalWinners')}
          </h1>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {renderStageLanguagePill()}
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
            <h2 style={{ margin: '0 0 18px', fontSize: '1.75rem' }}>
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
                    <span style={{ color: 'var(--brand-purple)' }}>#{entry.rank}</span>
                    <span>{entry.nickname}</span>
                    <span style={{ color: 'var(--ink-muted)', fontSize: '1.05rem' }}>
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
      <main className="stage-page ambient-backdrop">
        <header className="stage-topbar">
          <div className="stage-counter">{t('top5Standings', { q: qNum, total: totalQ })}</div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            {renderStageLanguagePill()}
            <button
              type="button"
              className="btn btn-stage-ghost"
              onClick={() => setShowLeaderboardInReveal(false)}
            >
              {t('showAnswerBreakdown')}
            </button>
          </div>
        </header>

        <div className="stage-question-center" style={{ justifyContent: 'flex-start', paddingTop: 22 }}>
          <div className="leaderboard-list">
            {top5.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', fontSize: '1.3rem' }}>
                {t('noScoresYet')}
              </div>
            ) : (
              top5.map((row, idx) => (
                <div
                  key={row.playerId}
                  className={`leaderboard-row ${row.rank === 1 ? 'rank-1' : ''}`}
                  style={{ animationDelay: `${idx * 0.08}s` }}
                >
                  <span style={{ color: 'var(--brand-purple)' }}>#{row.rank}</span>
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
      ? 'repeating-linear-gradient(45deg, #22c55e, #22c55e 20px, #16a34a 20px, #16a34a 40px)'
      : countdownPct > 22
        ? 'repeating-linear-gradient(45deg, #fbbf24, #fbbf24 20px, #f59e0b 20px, #f59e0b 40px)'
        : 'repeating-linear-gradient(45deg, #f43f5e, #f43f5e 20px, #e11d48 20px, #e11d48 40px)';

  const qPrimaryLang = stageMode === 'both' ? (lang === 'fr' ? 'fr' : 'en') : stageMode;
  const qSecondaryLang = qPrimaryLang === 'en' ? 'fr' : 'en';
  const qPrimaryText = q ? pickLocalizedText(q, qPrimaryLang) : t('loadingQuestion');
  const qSecondaryText =
    q && stageMode === 'both' ? pickLocalizedText(q, qSecondaryLang) : '';
  const showQSub = Boolean(qSecondaryText && qSecondaryText !== qPrimaryText);

  return (
    <main className="stage-page ambient-backdrop">
      <header className="stage-topbar">
        <div className="stage-counter">{t('questionOf', { current: qNum, total: totalQ })}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {renderStageLanguagePill()}
          {activeState === SESSION_STATES.QUESTION_PREVIEW && (
            <span className="badge badge-stage">{t('readTheScreen')}</span>
          )}
          {activeState === SESSION_STATES.QUESTION_ACTIVE && (
            <span className="badge badge-live" style={{ fontSize: '1.05rem' }}>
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
          <h2 className="stage-question-text">{qPrimaryText}</h2>
          {showQSub && <p className="stage-question-sub">{qSecondaryText}</p>}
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

          const optPrimary = pickLocalizedText(opt, qPrimaryLang);
          const optSecondary = stageMode === 'both' ? pickLocalizedText(opt, qSecondaryLang) : '';
          const showOptSub = Boolean(optSecondary && optSecondary !== optPrimary);

          return (
            <div
              key={opt.symbol}
              className={`stage-option-card ${isWinner ? 'winner' : ''} ${isDimmed ? 'dimmed' : ''}`}
              style={{ backgroundColor: meta?.color || '#1368CE' }}
            >
              {isReveal && <div className="stage-option-fill-bar" style={{ width: `${pct}%` }} />}
              <SymbolIcon symbolId={opt.symbol} size={44} />
              <div className="stage-option-text">
                <div>{optPrimary}</div>
                {showOptSub && <div className="stage-option-sub">{optSecondary}</div>}
              </div>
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

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { SESSION_STATES, SYMBOL_MAP, TIMING } from '@aws-gamify/shared';
import { apiFetch } from '../lib/api.js';
import { useQuizSocket } from '../lib/useQuizSocket.js';
import { stageSound } from '../lib/stageSound.js';
import { SymbolIcon } from '../components/SymbolIcon.jsx';

const PILL_COLORS = ['#E11D48', '#2563EB', '#D97706', '#059669', '#7C3AED', '#DB2777', '#0891B2'];
const CONFETTI_COLORS = ['#FFB703', '#E11D48', '#2563EB', '#10B981', '#A855F7', '#FFFFFF'];

export default function StagePage() {
  const { sessionId } = useParams();
  const [lobby, setLobby] = useState(null);
  const [lobbyError, setLobbyError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [countdownPct, setCountdownPct] = useState(100);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [previewSecs, setPreviewSecs] = useState(3);
  const [showLeaderboardInReveal, setShowLeaderboardInReveal] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const prevPlayerCountRef = useRef(0);
  const lastSoundStateRef = useRef('');
  const lastTickSecRef = useRef(-1);

  const joinUrl = useMemo(() => `${window.location.origin}/play/${sessionId}`, [sessionId]);

  useEffect(() => {
    QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 1,
      color: { dark: '#141132', light: '#FFFFFF' },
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
        if (active) setLobbyError(err.message || 'Session not found');
      }
    };

    loadLobby();
    const timer = setInterval(loadLobby, TIMING.LOBBY_POLL_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [sessionId, wsEnabled]);

  const { gameState, status } = useQuizSocket({
    enabled: wsEnabled,
    urlQuery: `sessionId=${encodeURIComponent(sessionId)}&role=STAGE`,
  });

  const activeState = gameState?.state || lobby?.state || SESSION_STATES.DRAFT;

  // Stage sound effects on state transitions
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

  // 3-2-1 reading buffer countdown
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

  // Smooth countdown bar via requestAnimationFrame during QUESTION_ACTIVE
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
      <main className="stage-page ambient-backdrop" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="card" style={{ maxWidth: 520, textAlign: 'center' }}>
          <h2>Stage Unavailable</h2>
          <p className="error-banner">{lobbyError}</p>
        </div>
      </main>
    );
  }

  const title = gameState?.title || lobby?.title || 'Live Quiz Show';
  const joinCode = gameState?.joinCode || lobby?.joinCode || '------';
  const playerCount = gameState?.playerCount ?? lobby?.playerCount ?? 0;

  if (activeState === SESSION_STATES.DRAFT || activeState === SESSION_STATES.LOBBY_OPEN) {
    return (
      <main className="stage-page ambient-backdrop">
        <header className="stage-topbar">
          <div>
            <span className="badge">
              {activeState === SESSION_STATES.DRAFT ? 'Setting Up...' : 'Join Now'}
            </span>
            <h1 style={{ margin: '6px 0 0', fontSize: '2.1rem' }}>{title}</h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <button type="button" className="btn btn-secondary" onClick={toggleSound}>
              {soundEnabled ? '🔊 Sound On' : '🔇 Sound Off'}
            </button>
            <div style={{ textAlign: 'right' }}>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem', fontWeight: 700 }}>
                ROOM CODE
              </div>
              <div className="stage-room-code" style={{ fontSize: '2.3rem' }}>
                {joinCode}
              </div>
            </div>
          </div>
        </header>

        <section className="stage-lobby-grid">
          <div className="stage-qr-panel">
            <div className="stage-qr-box">
              {qrDataUrl ? <img src={qrDataUrl} alt="Join Quiz QR Code" /> : <span>Loading QR...</span>}
            </div>
            <div className="stage-room-code">{joinCode}</div>
            <div className="stage-join-url">{joinUrl}</div>
          </div>

          <div className="stage-players-panel">
            <div className="stage-player-count-big">
              <span key={playerCount}>{playerCount}</span> {playerCount === 1 ? 'Player' : 'Players'} Ready
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: '1.25rem', margin: 0 }}>
              {activeState === SESSION_STATES.DRAFT
                ? 'Waiting for the host to open registration...'
                : 'Scan the QR code or enter the code above on your phone to join!'}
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
          <h1 style={{ margin: 0, fontSize: '2rem' }}>{title}</h1>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <button type="button" className="btn btn-secondary" onClick={toggleSound}>
              {soundEnabled ? '🔊 Sound On' : '🔇 Sound Off'}
            </button>
            <span className={`badge ${status === 'connected' ? 'badge-live' : ''}`}>
              {status === 'connected' ? 'Live' : 'Connecting...'}
            </span>
          </div>
        </header>
        <div className="stage-question-center">
          <span className="badge" style={{ fontSize: '1.1rem', marginBottom: 18 }}>
            Doors Locked — Starting in a Moment
          </span>
          <h2 className="stage-question-text">Eyes Up! Question 1 Is Coming Up</h2>
          <p style={{ fontSize: '1.7rem', color: 'var(--text-muted)', marginTop: 20 }}>
            <strong style={{ color: 'var(--accent-gold)' }}>{connectedPlayers}</strong> / {playerCount}{' '}
            players connected
          </p>
        </div>
      </main>
    );
  }

  if (activeState === SESSION_STATES.PODIUM_FINAL) {
    const podium = gameState?.podiumTop3 || [];
    const first = podium[0];
    const second = podium[1];
    const third = podium[2];
    const rest = (gameState?.leaderboardTop5 || []).slice(3, 5);

    return (
      <main className="stage-page ambient-backdrop">
        <div className="confetti-layer" aria-hidden="true">
          {Array.from({ length: 28 }).map((_, i) => (
            <span
              key={i}
              className="confetti-piece"
              style={{
                left: `${(i * 3.6) % 100}%`,
                backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                animationDelay: `${(i % 7) * 0.45}s`,
                animationDuration: `${3.4 + (i % 4) * 0.5}s`,
              }}
            />
          ))}
        </div>

        <header className="stage-topbar" style={{ position: 'relative', zIndex: 3 }}>
          <h1 style={{ margin: 0, fontSize: '2.1rem' }}>{title} — Final Winners</h1>
          <span className="badge">Congratulations!</span>
        </header>

        <div className="podium-stage">
          {second && (
            <div className="podium-pillar podium-2" style={{ animationDelay: '0.18s' }}>
              <div style={{ fontSize: '2.1rem', fontWeight: 900 }}>🥈 #2</div>
              <div style={{ fontSize: '1.7rem', fontWeight: 900 }}>{second.nickname}</div>
              <div style={{ fontSize: '1.45rem', fontWeight: 800 }}>
                {second.score.toLocaleString()} pts
              </div>
            </div>
          )}
          {first && (
            <div className="podium-pillar podium-1">
              <div style={{ fontSize: '2.7rem', fontWeight: 900 }}>👑 #1</div>
              <div style={{ fontSize: '2rem', fontWeight: 900 }}>{first.nickname}</div>
              <div style={{ fontSize: '1.7rem', fontWeight: 900 }}>
                {first.score.toLocaleString()} pts
              </div>
            </div>
          )}
          {third && (
            <div className="podium-pillar podium-3" style={{ animationDelay: '0.32s' }}>
              <div style={{ fontSize: '1.9rem', fontWeight: 900 }}>🥉 #3</div>
              <div style={{ fontSize: '1.55rem', fontWeight: 900 }}>{third.nickname}</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                {third.score.toLocaleString()} pts
              </div>
            </div>
          )}
        </div>

        {rest.length > 0 && (
          <div className="leaderboard-list" style={{ marginBottom: 12, position: 'relative', zIndex: 3 }}>
            {rest.map((entry) => (
              <div key={entry.playerId} className="leaderboard-row">
                <span>#{entry.rank}</span>
                <span>{entry.nickname}</span>
                <span style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }}>
                  {entry.correctCount} right
                </span>
                <span style={{ textAlign: 'right' }}>{entry.score.toLocaleString()} pts</span>
              </div>
            ))}
          </div>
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
          <div className="stage-counter">
            Top 5 Standings — After Q{qNum} / {totalQ}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowLeaderboardInReveal(false)}
          >
            Show Answer Breakdown
          </button>
        </header>

        <div className="stage-question-center" style={{ justifyContent: 'flex-start', paddingTop: 24 }}>
          <div className="leaderboard-list">
            {top5.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', fontSize: '1.4rem' }}>
                No scores recorded yet.
              </div>
            ) : (
              top5.map((row, idx) => (
                <div
                  key={row.playerId}
                  className={`leaderboard-row ${row.rank === 1 ? 'rank-1' : ''}`}
                  style={{ animationDelay: `${idx * 0.08}s` }}
                >
                  <span style={{ color: 'var(--accent-gold)' }}>
                    {row.rank === 1 ? '👑 #1' : `#${row.rank}`}
                  </span>
                  <span>{row.nickname}</span>
                  <span>
                    {row.rankDelta > 0 && <span className="rank-delta-up">▲ {row.rankDelta}</span>}
                    {row.rankDelta < 0 && <span className="rank-delta-down">▼ {Math.abs(row.rankDelta)}</span>}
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
      ? 'linear-gradient(90deg, #10B981, #FFB703)'
      : countdownPct > 22
        ? 'linear-gradient(90deg, #FFB703, #F97316)'
        : 'linear-gradient(90deg, #F43F5E, #E11D48)';

  return (
    <main className="stage-page ambient-backdrop">
      <header className="stage-topbar">
        <div className="stage-counter">
          Question {qNum} / {totalQ}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {activeState === SESSION_STATES.QUESTION_PREVIEW && (
            <span className="badge">Read the Screen!</span>
          )}
          {activeState === SESSION_STATES.QUESTION_ACTIVE && (
            <span className="badge badge-live" style={{ fontSize: '1.05rem' }}>
              ⏱ {secondsLeft}s left
            </span>
          )}
          {activeState === SESSION_STATES.QUESTION_REVEAL && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowLeaderboardInReveal(true)}
            >
              Show Top 5 Leaderboard
            </button>
          )}
        </div>
        <div className="stage-answered">
          {answered} / {denom} answered
        </div>
      </header>

      {activeState === SESSION_STATES.QUESTION_ACTIVE && (
        <div className="countdown-track" aria-label="Time remaining">
          <div
            className={`countdown-fill ${countdownPct <= 22 ? 'urgent' : ''}`}
            style={{ width: `${countdownPct}%`, background: barBackground }}
          />
        </div>
      )}

      <section className="stage-question-center">
        <h2 className="stage-question-text">{q?.text || 'Loading question...'}</h2>
        {activeState === SESSION_STATES.QUESTION_PREVIEW && (
          <div key={previewSecs} className="preview-countdown-pill">
            {previewSecs}
          </div>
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

          return (
            <div
              key={opt.symbol}
              className={`stage-option-card ${isWinner ? 'winner' : ''} ${isDimmed ? 'dimmed' : ''}`}
              style={{ backgroundColor: meta?.color || '#2563EB' }}
            >
              {isReveal && <div className="stage-option-fill-bar" style={{ width: `${pct}%` }} />}
              <SymbolIcon symbolId={opt.symbol} size={46} />
              <div className="stage-option-text">{opt.text}</div>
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

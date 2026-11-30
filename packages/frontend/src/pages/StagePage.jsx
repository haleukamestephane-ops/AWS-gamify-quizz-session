import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { SESSION_STATES, SYMBOL_MAP, TIMING } from '@aws-gamify/shared';
import { apiFetch } from '../lib/api.js';
import { useQuizSocket } from '../lib/useQuizSocket.js';
import { SymbolIcon } from '../components/SymbolIcon.jsx';

export default function StagePage() {
  const { sessionId } = useParams();
  const [lobby, setLobby] = useState(null);
  const [lobbyError, setLobbyError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [countdownPct, setCountdownPct] = useState(100);
  const [showLeaderboardInReveal, setShowLeaderboardInReveal] = useState(false);

  const joinUrl = useMemo(() => `${window.location.origin}/play/${sessionId}`, [sessionId]);

  useEffect(() => {
    QRCode.toDataURL(joinUrl, {
      width: 320,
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

  // Poll /lobby every 5 seconds during DRAFT / LOBBY_OPEN (no idle WebSockets)
  useEffect(() => {
    if (wsEnabled) return undefined;
    let active = true;

    const loadLobby = async () => {
      try {
        const data = await apiFetch(`/api/sessions/${sessionId}/lobby`);
        if (active) {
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

  // Smooth countdown bar via requestAnimationFrame during QUESTION_ACTIVE
  useEffect(() => {
    if (activeState !== SESSION_STATES.QUESTION_ACTIVE || !gameState?.durationMs) {
      setCountdownPct(100);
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
      const pct = Math.max(0, 100 - (elapsed / duration) * 100);
      setCountdownPct(pct);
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

  // In QUESTION_REVEAL, show answer distribution first then transition smoothly to Top 5 Leaderboard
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

  if (lobbyError && !gameState) {
    return (
      <main className="stage-page" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="card" style={{ maxWidth: 520, textAlign: 'center' }}>
          <h2>Stage Unavailable</h2>
          <p className="error-banner">{lobbyError}</p>
        </div>
      </main>
    );
  }

  const title = gameState?.title || lobby?.title || 'AWS University Cloud Quiz';
  const joinCode = gameState?.joinCode || lobby?.joinCode || '------';
  const playerCount = gameState?.playerCount ?? lobby?.playerCount ?? 0;

  if (activeState === SESSION_STATES.DRAFT || activeState === SESSION_STATES.LOBBY_OPEN) {
    return (
      <main className="stage-page">
        <header className="stage-topbar">
          <div>
            <span className="badge">
              {activeState === SESSION_STATES.DRAFT ? 'Setup in Progress' : 'Lobby Open — Scan to Join'}
            </span>
            <h1 style={{ margin: '6px 0 0', fontSize: '2rem' }}>{title}</h1>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>ROOM CODE</div>
            <div className="stage-room-code" style={{ fontSize: '2.4rem' }}>
              {joinCode}
            </div>
          </div>
        </header>

        <section className="stage-lobby-grid">
          <div className="stage-qr-panel">
            <div className="stage-qr-box">
              {qrDataUrl ? <img src={qrDataUrl} alt="Join Quiz QR Code" /> : <span>Generating QR...</span>}
            </div>
            <div className="stage-room-code">{joinCode}</div>
            <div className="stage-join-url">{joinUrl}</div>
          </div>

          <div className="stage-players-panel">
            <div className="stage-player-count-big">
              <span>{playerCount}</span> {playerCount === 1 ? 'Player' : 'Players'} Joined
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: '1.25rem', margin: 0 }}>
              {activeState === SESSION_STATES.DRAFT
                ? 'Host is preparing questions. Registration opens momentarily...'
                : 'Keep your phone awake — gameplay starts once the host locks the lobby.'}
            </p>
            <div className="nickname-cloud">
              {(lobby?.recentNicknames || []).map((name, idx) => (
                <span key={`${name}-${idx}`} className="nickname-pill">
                  {name}
                </span>
              ))}
            </div>
          </div>
        </section>
      </main>
    );
  }

  if (activeState === SESSION_STATES.LOBBY_FROZEN) {
    const connectedPlayers = gameState?.connectedCounts?.players || 0;
    return (
      <main className="stage-page">
        <header className="stage-topbar">
          <h1 style={{ margin: 0, fontSize: '2rem' }}>{title}</h1>
          <span className={`badge ${status === 'connected' ? 'badge-live' : ''}`}>
            {status === 'connected' ? 'Live Stage Connected' : 'Connecting...'}
          </span>
        </header>
        <div className="stage-question-center">
          <span className="badge" style={{ fontSize: '1.1rem', marginBottom: 16 }}>
            Registration Closed — Establishing Real-Time Links
          </span>
          <h2 className="stage-question-text">Get Ready! Question 1 is about to begin</h2>
          <p style={{ fontSize: '1.8rem', color: 'var(--text-muted)', marginTop: 20 }}>
            <strong style={{ color: 'var(--aws-orange)' }}>{connectedPlayers}</strong> / {playerCount} phones
            connected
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
      <main className="stage-page">
        <header className="stage-topbar">
          <h1 style={{ margin: 0, fontSize: '2.1rem' }}>{title} — Final Podium</h1>
          <span className="badge">Event Complete</span>
        </header>

        <div className="podium-stage">
          {second && (
            <div className="podium-pillar podium-2" style={{ animationDelay: '0.15s' }}>
              <div style={{ fontSize: '2rem', fontWeight: 900 }}>#2</div>
              <div style={{ fontSize: '1.65rem', fontWeight: 800 }}>{second.nickname}</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.5rem', fontWeight: 900 }}>
                {second.score.toLocaleString()} pts
              </div>
            </div>
          )}
          {first && (
            <div className="podium-pillar podium-1">
              <div style={{ fontSize: '2.6rem', fontWeight: 900 }}>#1</div>
              <div style={{ fontSize: '1.95rem', fontWeight: 900 }}>{first.nickname}</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.75rem', fontWeight: 900 }}>
                {first.score.toLocaleString()} pts
              </div>
            </div>
          )}
          {third && (
            <div className="podium-pillar podium-3" style={{ animationDelay: '0.28s' }}>
              <div style={{ fontSize: '1.8rem', fontWeight: 900 }}>#3</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{third.nickname}</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.4rem', fontWeight: 900 }}>
                {third.score.toLocaleString()} pts
              </div>
            </div>
          )}
        </div>

        {rest.length > 0 && (
          <div className="leaderboard-list" style={{ marginBottom: 12 }}>
            {rest.map((entry) => (
              <div key={entry.playerId} className="leaderboard-row">
                <span>#{entry.rank}</span>
                <span>{entry.nickname}</span>
                <span style={{ color: 'var(--text-muted)', fontSize: '1.1rem' }}>
                  {entry.correctCount} correct
                </span>
                <span style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                  {entry.score.toLocaleString()} pts
                </span>
              </div>
            ))}
          </div>
        )}
      </main>
    );
  }

  // QUESTION_PREVIEW, QUESTION_ACTIVE, QUESTION_REVEAL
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
      <main className="stage-page">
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

        <div className="stage-question-center" style={{ justifyContent: 'flex-start', paddingTop: 28 }}>
          <div className="leaderboard-list">
            {top5.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', fontSize: '1.4rem' }}>
                No player scores recorded yet.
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
                    {row.rankDelta < 0 && <span className="rank-delta-down">▼ {Math.abs(row.rankDelta)}</span>}
                    {row.rankDelta === 0 && <span className="rank-delta-flat">—</span>}
                  </span>
                  <span style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                    {row.score.toLocaleString()} pts
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="stage-page">
      <header className="stage-topbar">
        <div className="stage-counter">
          Question {qNum} / {totalQ}
        </div>
        <div>
          {activeState === SESSION_STATES.QUESTION_PREVIEW && (
            <span className="badge">Read the Screen — Starting in 3s</span>
          )}
          {activeState === SESSION_STATES.QUESTION_ACTIVE && (
            <span className="badge badge-live">Tap Your Phone Now!</span>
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
          <div className="countdown-fill" style={{ width: `${countdownPct}%` }} />
        </div>
      )}

      <section className="stage-question-center">
        <h2 className="stage-question-text">{q?.text || 'Loading question...'}</h2>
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
              style={{ backgroundColor: meta?.color || '#1E3148' }}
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

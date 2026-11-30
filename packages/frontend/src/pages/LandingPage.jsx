import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, savePlayerSession } from '../lib/api.js';
import { SymbolIcon } from '../components/SymbolIcon.jsx';

export default function LandingPage() {
  const navigate = useNavigate();

  const [joinCode, setJoinCode] = useState('');
  const [nickname, setNickname] = useState('');
  const [joinError, setJoinError] = useState('');
  const [joining, setJoining] = useState(false);

  const handleJoin = async (e) => {
    e.preventDefault();
    setJoinError('');
    const code = joinCode.trim();
    if (!code) {
      setJoinError('Enter the 6-character room code shown on stage.');
      return;
    }

    setJoining(true);
    try {
      let targetSessionId = code;
      if (!code.startsWith('aws-')) {
        const resolved = await apiFetch(`/api/sessions/resolve/${encodeURIComponent(code)}`);
        targetSessionId = resolved.sessionId;
      }

      if (nickname.trim()) {
        const reg = await apiFetch(`/api/sessions/${targetSessionId}/register`, {
          method: 'POST',
          body: JSON.stringify({ nickname: nickname.trim() }),
        });
        savePlayerSession(targetSessionId, {
          playerId: reg.playerId,
          nickname: reg.nickname,
          sessionToken: reg.sessionToken,
        });
      }

      navigate(`/play/${targetSessionId}`);
    } catch (err) {
      if (err.message === 'REGISTRATION_CLOSED') {
        setJoinError('Registration is closed for this room. Only already-registered players can reconnect.');
      } else if (err.message === 'NICKNAME_TAKEN') {
        setJoinError('This nickname is already taken. Please choose another one.');
      } else if (err.message === 'SESSION_NOT_FOUND') {
        setJoinError('Room code not found. Double-check the projector screen.');
      } else {
        setJoinError(err.message || 'Unable to join room.');
      }
    } finally {
      setJoining(false);
    }
  };

  return (
    <main className="landing-page ambient-backdrop">
      <div className="floating-shapes" aria-hidden="true">
        <div className="floating-shape" style={{ top: '10%', left: '8%' }}>
          <SymbolIcon symbolId="TRIANGLE" size={64} color="#E11D48" />
        </div>
        <div className="floating-shape" style={{ top: '18%', right: '10%', animationDelay: '2s' }}>
          <SymbolIcon symbolId="DIAMOND" size={58} color="#2563EB" />
        </div>
        <div className="floating-shape" style={{ bottom: '14%', left: '14%', animationDelay: '4s' }}>
          <SymbolIcon symbolId="CIRCLE" size={54} color="#FFB703" />
        </div>
        <div className="floating-shape" style={{ bottom: '18%', right: '12%', animationDelay: '6s' }}>
          <SymbolIcon symbolId="SQUARE" size={62} color="#10B981" />
        </div>
      </div>

      <header className="landing-header">
        <span className="badge">Live Interactive Quiz</span>
        <h1>
          Ready to <span style={{ color: 'var(--accent-gold)' }}>Play Live?</span>
        </h1>
        <p>
          Look at the big screen for the room code, pick your nickname, and answer fast to climb the leaderboard.
        </p>
      </header>

      <section style={{ width: '100%', maxWidth: 440 }}>
        <div className="card">
          <form className="landing-form" onSubmit={handleJoin}>
            <input
              className="input code-input"
              placeholder="ROOM CODE"
              maxLength={12}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              aria-label="Room Code"
              autoFocus
            />
            <input
              className="input"
              placeholder="Your Nickname (max 18)"
              maxLength={18}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              aria-label="Nickname"
            />
            {joinError && <div className="error-banner">{joinError}</div>}
            <button className="btn btn-primary" type="submit" disabled={joining}>
              {joining ? 'Joining Room...' : 'Join Game'}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, savePlayerSession } from '../lib/api.js';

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
    <main className="landing-page">
      <header className="landing-header">
        <span className="badge">Live Audience Quiz</span>
        <h1>
          AWS University <span style={{ color: 'var(--aws-orange)' }}>Cloud Quiz</span>
        </h1>
        <p>
          Enter the room code from the big screen and choose a unique nickname to play from your phone.
        </p>
      </header>

      <section style={{ width: '100%', maxWidth: 460 }}>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Join Game</h2>
          <p style={{ color: 'var(--text-muted)', marginTop: 4 }}>
            Look at the projector for the 6-character room code.
          </p>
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
              placeholder="Nickname (max 18 chars)"
              maxLength={18}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              aria-label="Nickname"
            />
            {joinError && <div className="error-banner">{joinError}</div>}
            <button className="btn btn-primary" type="submit" disabled={joining}>
              {joining ? 'Joining...' : 'Join Quiz'}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}

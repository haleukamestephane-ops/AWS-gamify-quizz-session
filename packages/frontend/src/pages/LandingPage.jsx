import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, savePlayerSession } from '../lib/api.js';
import { LanguageSwitcher, useLanguage } from '../lib/i18n.jsx';
import { SymbolIcon } from '../components/SymbolIcon.jsx';

export default function LandingPage() {
  const navigate = useNavigate();
  const { t, tError } = useLanguage();

  const [joinCode, setJoinCode] = useState('');
  const [nickname, setNickname] = useState('');
  const [joinError, setJoinError] = useState('');
  const [joining, setJoining] = useState(false);

  const handleJoin = async (e) => {
    e.preventDefault();
    setJoinError('');
    const code = joinCode.trim();
    if (!code) {
      setJoinError(t('enterRoomCodeError'));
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
      setJoinError(tError(err.message));
    } finally {
      setJoining(false);
    }
  };

  return (
    <main className="landing-page ambient-backdrop">
      <div className="landing-top-nav">
        <LanguageSwitcher />
      </div>

      <div className="floating-shapes" aria-hidden="true">
        <div className="floating-shape" style={{ top: '12%', left: '8%' }}>
          <SymbolIcon symbolId="TRIANGLE" size={64} color="#FF9900" />
        </div>
        <div className="floating-shape" style={{ top: '20%', right: '10%', animationDelay: '2s' }}>
          <SymbolIcon symbolId="DIAMOND" size={58} color="#2563EB" />
        </div>
        <div className="floating-shape" style={{ bottom: '14%', left: '14%', animationDelay: '4s' }}>
          <SymbolIcon symbolId="CIRCLE" size={54} color="#FF9900" />
        </div>
        <div className="floating-shape" style={{ bottom: '18%', right: '12%', animationDelay: '6s' }}>
          <SymbolIcon symbolId="SQUARE" size={62} color="#059669" />
        </div>
      </div>

      <div className="landing-center">
        <header className="landing-header">
          <span className="badge badge-stage">{t('liveQuizBadge')}</span>
          <h1>
            {t('landingTitlePre')}{' '}
            <span style={{ color: 'var(--aws-orange)' }}>{t('landingTitleHighlight')}</span>
          </h1>
          <p>{t('landingSubtitle')}</p>
        </header>

        <section style={{ width: '100%', maxWidth: 420 }}>
          <div className="card">
            <form className="landing-form" onSubmit={handleJoin}>
              <input
                className="input code-input"
                placeholder={t('roomCodePlaceholder')}
                maxLength={12}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                aria-label={t('roomCodePlaceholder')}
                autoFocus
              />
              <input
                className="input"
                placeholder={t('nicknamePlaceholder')}
                maxLength={18}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                aria-label={t('nicknamePlaceholder')}
              />
              {joinError && <div className="error-banner">{joinError}</div>}
              <button className="btn btn-primary" type="submit" disabled={joining}>
                {joining ? t('joiningRoom') : t('joinGame')}
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}

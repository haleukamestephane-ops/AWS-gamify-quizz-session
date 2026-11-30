import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, saveAdminToken } from '../lib/api.js';
import { SymbolIcon } from '../components/SymbolIcon.jsx';

export default function HostPage() {
  const navigate = useNavigate();
  const [quizTitle, setQuizTitle] = useState('Live Quiz Show');
  const [hostKey, setHostKey] = useState('');
  const [requiresHostKey, setRequiresHostKey] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    apiFetch('/api/health')
      .then((info) => {
        if (typeof info.requiresHostKey === 'boolean') {
          setRequiresHostKey(info.requiresHostKey);
        }
      })
      .catch(() => {});
  }, []);

  const handleCreateSession = async (e) => {
    e.preventDefault();
    setError('');
    if (requiresHostKey && !hostKey.trim()) {
      setError('Enter your Host Passcode to create a quiz.');
      return;
    }

    setCreating(true);
    try {
      const created = await apiFetch('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          title: quizTitle.trim() || 'Live Quiz Show',
          hostKey: hostKey.trim(),
        }),
      });
      saveAdminToken(created.sessionId, created.adminToken);
      navigate(`/admin/${created.sessionId}`);
    } catch (err) {
      if (err.message === 'INVALID_HOST_KEY') {
        setError('Wrong host passcode. Please check and try again.');
      } else if (err.message === 'HOST_KEY_NOT_CONFIGURED') {
        setError('Server is missing ADMIN_ACCESS_KEY in environment variables.');
      } else {
        setError(err.message || 'Could not create quiz session.');
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <main className="landing-page ambient-backdrop">
      <div className="floating-shapes" aria-hidden="true">
        <div className="floating-shape" style={{ top: '12%', left: '10%' }}>
          <SymbolIcon symbolId="TRIANGLE" size={60} color="#E11D48" />
        </div>
        <div className="floating-shape" style={{ bottom: '15%', right: '10%', animationDelay: '3s' }}>
          <SymbolIcon symbolId="DIAMOND" size={60} color="#2563EB" />
        </div>
      </div>

      <header className="landing-header">
        <span className="badge">Host Studio</span>
        <h1>
          Start a <span style={{ color: 'var(--accent-gold)' }}>Live Quiz</span>
        </h1>
        <p>Give your quiz a name and enter your host passcode to open your control panel.</p>
      </header>

      <section style={{ width: '100%', maxWidth: 440 }}>
        <div className="card">
          <form className="landing-form" onSubmit={handleCreateSession}>
            <input
              className="input"
              placeholder="Event Title (e.g. Friday Trivia Night)"
              maxLength={80}
              value={quizTitle}
              onChange={(e) => setQuizTitle(e.target.value)}
              aria-label="Event Title"
            />
            <input
              className="input"
              type="password"
              placeholder={
                requiresHostKey
                  ? 'Host Passcode'
                  : 'Host Passcode (Optional locally)'
              }
              value={hostKey}
              onChange={(e) => setHostKey(e.target.value)}
              aria-label="Host Passcode"
            />
            {error && <div className="error-banner">{error}</div>}
            <button className="btn btn-primary" type="submit" disabled={creating}>
              {creating ? 'Opening Studio...' : 'Create Quiz'}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}

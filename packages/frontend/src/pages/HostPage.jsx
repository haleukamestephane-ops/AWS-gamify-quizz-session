import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, saveAdminToken } from '../lib/api.js';

export default function HostPage() {
  const navigate = useNavigate();
  const [quizTitle, setQuizTitle] = useState('AWS University Cloud Quiz');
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
      setError('Enter the Host Passcode to create a quiz.');
      return;
    }

    setCreating(true);
    try {
      const created = await apiFetch('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          title: quizTitle.trim() || 'AWS University Cloud Quiz',
          hostKey: hostKey.trim(),
        }),
      });
      saveAdminToken(created.sessionId, created.adminToken);
      navigate(`/admin/${created.sessionId}`);
    } catch (err) {
      if (err.message === 'INVALID_HOST_KEY') {
        setError('Wrong host passcode. Check your ADMIN_ACCESS_KEY setting.');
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
    <main className="landing-page">
      <header className="landing-header">
        <span className="badge">Authorized Host Portal</span>
        <h1>
          Host a <span style={{ color: 'var(--aws-orange)' }}>Live Quiz</span>
        </h1>
        <p>Enter your host passcode to launch the Admin Control Panel and Stage Projector.</p>
      </header>

      <section style={{ width: '100%', maxWidth: 460 }}>
        <div className="card">
          <form className="landing-form" onSubmit={handleCreateSession}>
            <input
              className="input"
              placeholder="Event Title"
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
                  ? 'Host Passcode (Required)'
                  : 'Host Passcode (Optional in local dev)'
              }
              value={hostKey}
              onChange={(e) => setHostKey(e.target.value)}
              aria-label="Host Passcode"
            />
            {error && <div className="error-banner">{error}</div>}
            <button className="btn btn-primary" type="submit" disabled={creating}>
              {creating ? 'Creating Session...' : 'Create Quiz & Open Host Panel'}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}

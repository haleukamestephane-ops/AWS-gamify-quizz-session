import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, saveAdminToken } from '../lib/api.js';
import { LanguageSwitcher, useLanguage } from '../lib/i18n.jsx';
import { SymbolIcon } from '../components/SymbolIcon.jsx';

export default function HostPage() {
  const navigate = useNavigate();
  const { t, tError } = useLanguage();

  const [titleEn, setTitleEn] = useState('AWS Live Quiz');
  const [titleFr, setTitleFr] = useState('Quiz Live AWS');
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
      setError(t('enterHostPasscodeError'));
      return;
    }

    setCreating(true);
    try {
      const enVal = titleEn.trim() || titleFr.trim() || 'AWS Live Quiz';
      const frVal = titleFr.trim();
      const created = await apiFetch('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          title: enVal,
          titleTranslations: { en: enVal, fr: frVal },
          hostKey: hostKey.trim(),
        }),
      });
      saveAdminToken(created.sessionId, created.adminToken);
      navigate(`/admin/${created.sessionId}`);
    } catch (err) {
      setError(tError(err.message));
    } finally {
      setCreating(false);
    }
  };

  return (
    <main className="landing-page ambient-backdrop">
      <div className="landing-top-nav">
        <LanguageSwitcher />
      </div>

      <div className="floating-shapes" aria-hidden="true">
        <div className="floating-shape" style={{ top: '12%', left: '10%' }}>
          <SymbolIcon symbolId="TRIANGLE" size={60} color="#FF9900" />
        </div>
        <div className="floating-shape" style={{ bottom: '15%', right: '10%', animationDelay: '3s' }}>
          <SymbolIcon symbolId="DIAMOND" size={60} color="#2563EB" />
        </div>
      </div>

      <div className="landing-center">
        <header className="landing-header">
          <span className="badge badge-stage">{t('hostStudioBadge')}</span>
          <h1>
            {t('hostTitlePre')}{' '}
            <span style={{ color: 'var(--aws-orange)' }}>{t('hostTitleHighlight')}</span>
          </h1>
          <p>{t('hostSubtitle')}</p>
        </header>

        <section style={{ width: '100%', maxWidth: 440 }}>
          <div className="card">
            <form className="landing-form" onSubmit={handleCreateSession}>
              <input
                className="input"
                placeholder={t('eventTitleEnPlaceholder')}
                maxLength={80}
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                aria-label={t('eventTitleEnPlaceholder')}
              />
              <input
                className="input"
                placeholder={t('eventTitleFrPlaceholder')}
                maxLength={80}
                value={titleFr}
                onChange={(e) => setTitleFr(e.target.value)}
                aria-label={t('eventTitleFrPlaceholder')}
              />
              <input
                className="input"
                type="password"
                placeholder={requiresHostKey ? t('hostPasscodeRequired') : t('hostPasscodeOptional')}
                value={hostKey}
                onChange={(e) => setHostKey(e.target.value)}
                aria-label={t('hostPasscodeRequired')}
              />
              {error && <div className="error-banner">{error}</div>}
              <button className="btn btn-primary" type="submit" disabled={creating}>
                {creating ? t('openingStudio') : t('createQuizBtn')}
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}

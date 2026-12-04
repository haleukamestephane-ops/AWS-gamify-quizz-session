import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  SAMPLE_QUESTIONS,
  SESSION_STATES,
  SYMBOLS,
  TRANSITION_ACTIONS,
  hasBothLanguages,
  normalizeBilingualField,
  pickLocalizedText,
} from '@aws-gamify/shared';
import { apiFetch, getStoredAdminToken, saveAdminToken } from '../lib/api.js';
import { LanguageSwitcher, useLanguage } from '../lib/i18n.jsx';
import { useQuizSocket } from '../lib/useQuizSocket.js';

function createBlankQuestion() {
  return {
    text: 'New Question',
    translations: { en: 'New Question', fr: 'Nouvelle question' },
    durationMs: 8000,
    correctSymbol: 'TRIANGLE',
    options: [
      { symbol: 'TRIANGLE', text: 'Option A', translations: { en: 'Option A', fr: 'Option A' } },
      { symbol: 'DIAMOND', text: 'Option B', translations: { en: 'Option B', fr: 'Option B' } },
      { symbol: 'CIRCLE', text: 'Option C', translations: { en: 'Option C', fr: 'Option C' } },
      { symbol: 'SQUARE', text: 'Option D', translations: { en: 'Option D', fr: 'Option D' } },
    ],
  };
}

function getLangValue(item, lang) {
  return item?.translations?.[lang] ?? (lang === 'en' ? item?.text || '' : '');
}

function withLangValue(item, lang, value) {
  const currentEn = item?.translations?.en ?? item?.text ?? '';
  const currentFr = item?.translations?.fr ?? '';
  const nextTrans = {
    en: lang === 'en' ? value : currentEn,
    fr: lang === 'fr' ? value : currentFr,
  };
  return {
    ...item,
    text: nextTrans.en || nextTrans.fr,
    translations: nextTrans,
  };
}

export default function AdminPage() {
  const { sessionId } = useParams();
  const { lang, dict, t, tError } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [adminToken, setAdminToken] = useState(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('token');
    if (fromUrl) {
      saveAdminToken(sessionId, fromUrl);
      return fromUrl;
    }
    return getStoredAdminToken(sessionId);
  });

  useEffect(() => {
    if (searchParams.has('token')) {
      const next = new URLSearchParams(searchParams);
      next.delete('token');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [manualTokenInput, setManualTokenInput] = useState('');
  const [sessionMeta, setSessionMeta] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [initialLiveState, setInitialLiveState] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const [busyTransition, setBusyTransition] = useState(false);
  const [translatingKey, setTranslatingKey] = useState('');

  const [showJsonPanel, setShowJsonPanel] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [importAutoTranslate, setImportAutoTranslate] = useState(true);
  const [importSourceLang, setImportSourceLang] = useState('en');
  const [copiedLabel, setCopiedLabel] = useState('');
  const [dirtyQuestions, setDirtyQuestions] = useState(false);
  const dirtyQuestionsRef = useRef(false);

  const markQuestionsDirty = (nextDirty) => {
    dirtyQuestionsRef.current = nextDirty;
    setDirtyQuestions(nextDirty);
  };

  const loadAdminData = useCallback(async () => {
    if (!adminToken) return;
    try {
      const data = await apiFetch(`/api/sessions/${sessionId}/admin`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      setSessionMeta(data.session);
      if (!dirtyQuestionsRef.current) {
        setQuestions(data.questions || []);
      }
      setInitialLiveState(data.liveState);
      setLoadError('');
    } catch (err) {
      setLoadError(tError(err.message));
    }
  }, [sessionId, adminToken, tError]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const { status, gameState } = useQuizSocket({
    enabled: Boolean(adminToken && sessionMeta),
    urlQuery: adminToken ? `token=${encodeURIComponent(adminToken)}` : '',
  });

  const live = gameState || initialLiveState;
  const currentState = live?.state || sessionMeta?.state || SESSION_STATES.DRAFT;

  useEffect(() => {
    if (!adminToken || currentState !== SESSION_STATES.LOBBY_OPEN) return undefined;
    const timer = setInterval(loadAdminData, 4000);
    return () => clearInterval(timer);
  }, [adminToken, currentState, loadAdminData]);

  const handleSaveQuestions = useCallback(
    async (nextQuestions = questions) => {
      setActionError('');
      setSaveNotice('');
      try {
        const res = await apiFetch(`/api/sessions/${sessionId}/questions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ questions: nextQuestions }),
        });
        setQuestions(res.questions);
        markQuestionsDirty(false);
        setSaveNotice(t('savedQuestionsCount', { count: res.count }));
        setTimeout(() => setSaveNotice(''), 2500);
        return true;
      } catch (err) {
        setActionError(tError(err.message));
        return false;
      }
    },
    [adminToken, questions, sessionId, t, tError],
  );

  const triggerTransition = useCallback(
    async (action) => {
      if (!adminToken || busyTransition) return;
      setBusyTransition(true);
      setActionError('');
      try {
        if (dirtyQuestionsRef.current) {
          const saved = await handleSaveQuestions(questions);
          if (!saved) return;
        }
        await apiFetch(`/api/sessions/${sessionId}/transition`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ action }),
        });
        await loadAdminData();
      } catch (err) {
        setActionError(tError(err.message));
      } finally {
        setBusyTransition(false);
      }
    },
    [adminToken, busyTransition, sessionId, loadAdminData, handleSaveQuestions, questions, tError],
  );

  const primaryAction = useMemo(() => {
    switch (currentState) {
      case SESSION_STATES.DRAFT:
        return { action: TRANSITION_ACTIONS.OPEN_LOBBY, label: dict.actions.OPEN_LOBBY };
      case SESSION_STATES.LOBBY_OPEN:
        return { action: TRANSITION_ACTIONS.FREEZE_LOBBY, label: dict.actions.FREEZE_LOBBY };
      case SESSION_STATES.LOBBY_FROZEN:
        return { action: TRANSITION_ACTIONS.START_QUESTION, label: dict.actions.START_QUESTION_FIRST };
      case SESSION_STATES.QUESTION_PREVIEW:
        return { action: TRANSITION_ACTIONS.START_QUESTION, label: dict.actions.UNLOCK_ANSWERS };
      case SESSION_STATES.QUESTION_ACTIVE:
        return { action: TRANSITION_ACTIONS.REVEAL_ANSWER, label: dict.actions.REVEAL_ANSWER };
      case SESSION_STATES.QUESTION_REVEAL: {
        const qIdx = live?.questionIndex ?? 0;
        const total = live?.totalQuestions ?? questions.length;
        if (qIdx + 1 >= total) {
          return { action: TRANSITION_ACTIONS.FINISH_GAME, label: dict.actions.FINISH_GAME };
        }
        return {
          action: TRANSITION_ACTIONS.NEXT_QUESTION,
          label: dict.actions.NEXT_QUESTION({ num: qIdx + 2 }),
        };
      }
      default:
        return null;
    }
  }, [currentState, live?.questionIndex, live?.totalQuestions, questions.length, dict]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' || e.code === 'ArrowRight') {
        if (primaryAction) {
          e.preventDefault();
          triggerTransition(primaryAction.action);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [primaryAction, triggerTransition]);

  const translateQuestionsList = async (sourceQuestions, indices, sourceLang, targetLang) => {
    const texts = [];
    for (const idx of indices) {
      const q = sourceQuestions[idx];
      texts.push(getLangValue(q, sourceLang));
      for (const opt of q.options) {
        texts.push(getLangValue(opt, sourceLang));
      }
    }

    const res = await apiFetch(`/api/sessions/${sessionId}/translate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ sourceLang, targetLang, texts }),
    });

    let cursor = 0;
    const idxSet = new Set(indices);
    return sourceQuestions.map((q, qIdx) => {
      if (!idxSet.has(qIdx)) return q;
      const translatedPrompt = res.translations[cursor++] || getLangValue(q, targetLang);
      let updatedQ = withLangValue(q, targetLang, translatedPrompt);
      updatedQ = {
        ...updatedQ,
        options: updatedQ.options.map((opt) => {
          const translatedOpt = res.translations[cursor++] || getLangValue(opt, targetLang);
          return withLangValue(opt, targetLang, translatedOpt);
        }),
      };
      return updatedQ;
    });
  };

  const handleAutoTranslateIndices = async (indices, sourceLang, targetLang, busyId) => {
    setActionError('');
    setTranslatingKey(busyId);
    try {
      const updated = await translateQuestionsList(questions, indices, sourceLang, targetLang);
      setQuestions(updated);
      markQuestionsDirty(true);
      setSaveNotice(t('translatedAllNotice'));
      setTimeout(() => setSaveNotice(''), 3500);
    } catch (err) {
      setActionError(tError(err.message));
    } finally {
      setTranslatingKey('');
    }
  };

  const updateQuestionField = (idx, patch) => {
    markQuestionsDirty(true);
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const updateQuestionLang = (idx, targetLang, val) => {
    markQuestionsDirty(true);
    setQuestions((prev) => prev.map((q, i) => (i === idx ? withLangValue(q, targetLang, val) : q)));
  };

  const updateOptionLang = (qIdx, symId, targetLang, text) => {
    markQuestionsDirty(true);
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        return {
          ...q,
          options: q.options.map((opt) =>
            opt.symbol === symId ? withLangValue(opt, targetLang, text) : opt,
          ),
        };
      }),
    );
  };

  const handleOpenJsonImport = () => {
    setJsonText(JSON.stringify(questions, null, 2));
    setShowJsonPanel((v) => !v);
  };

  const handleApplyJson = async () => {
    setActionError('');
    try {
      const parsed = JSON.parse(jsonText);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error('JSON must be a non-empty array');
      }

      // Normalize imported items into canonical bilingual shape
      let normalized = parsed.map((q) => {
        const qField =
          typeof q.text === 'string' && !q.translations && importSourceLang === 'fr'
            ? { text: q.text, translations: { en: '', fr: q.text.trim() } }
            : normalizeBilingualField(q.text, q.translations);

        return {
          ...q,
          text: qField.text,
          translations: qField.translations,
          options: (q.options || []).map((opt) => {
            const optField =
              typeof opt.text === 'string' && !opt.translations && importSourceLang === 'fr'
                ? { text: opt.text, translations: { en: '', fr: opt.text.trim() } }
                : normalizeBilingualField(opt.text, opt.translations);
            return {
              ...opt,
              text: optField.text,
              translations: optField.translations,
            };
          }),
        };
      });

      if (importAutoTranslate) {
        const targetLang = importSourceLang === 'en' ? 'fr' : 'en';
        const needsIndices = normalized
          .map((q, i) => (!hasBothLanguages(q) ? i : -1))
          .filter((i) => i >= 0);

        if (needsIndices.length > 0) {
          setTranslatingKey('import');
          try {
            normalized = await translateQuestionsList(
              normalized,
              needsIndices,
              importSourceLang,
              targetLang,
            );
          } catch (trErr) {
            setActionError(tError(trErr.message));
          } finally {
            setTranslatingKey('');
          }
        }
      }

      const saved = await handleSaveQuestions(normalized);
      if (saved) setShowJsonPanel(false);
    } catch (err) {
      setActionError(`JSON: ${err.message}`);
    }
  };

  const copyLink = async (path, label) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopiedLabel(label);
      setTimeout(() => setCopiedLabel(''), 2000);
    } catch {
      // ignore
    }
  };

  if (!adminToken) {
    return (
      <main className="landing-page ambient-backdrop">
        <div style={{ position: 'absolute', top: 18, right: 20 }}>
          <LanguageSwitcher />
        </div>
        <div className="card" style={{ maxWidth: 460, width: '100%' }}>
          <h2>{t('hostAccessRequired')}</h2>
          <p style={{ color: 'var(--text-muted)' }}>{t('hostAccessHint')}</p>
          <form
            className="landing-form"
            onSubmit={(e) => {
              e.preventDefault();
              saveAdminToken(sessionId, manualTokenInput.trim());
              setAdminToken(manualTokenInput.trim());
            }}
          >
            <input
              className="input"
              placeholder={t('pasteHostTokenPlaceholder')}
              value={manualTokenInput}
              onChange={(e) => setManualTokenInput(e.target.value)}
            />
            <button className="btn btn-primary" type="submit">
              {t('openHostPanel')}
            </button>
          </form>
        </div>
      </main>
    );
  }

  const top5 = live?.leaderboardTop5 || [];
  const allIndices = questions.map((_, i) => i);
  const localizedTitle =
    sessionMeta?.titleTranslations?.[lang]?.trim() || sessionMeta?.title || 'Live Quiz Show';

  return (
    <main className="admin-page ambient-backdrop">
      <header className="admin-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="badge">{t('hostPanel')}</span>
            <span className={`badge ${status === 'connected' ? 'badge-live' : ''}`}>
              {status === 'connected' ? t('liveSync') : t('connectingBadge')}
            </span>
            <span className="badge">
              {t('roomCodeLabel')}: {sessionMeta?.joinCode || '------'}
            </span>
            <LanguageSwitcher />
          </div>
          <h1 style={{ margin: '8px 0 0', fontSize: '2rem' }}>{localizedTitle}</h1>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link
            className="btn btn-primary"
            to={`/stage/${sessionId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('openBigScreen')}
          </Link>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => copyLink(`/play/${sessionId}`, 'player')}
          >
            {copiedLabel === 'player' ? t('copied') : t('copyPlayerLink')}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              copyLink(`/admin/${sessionId}?token=${encodeURIComponent(adminToken)}`, 'cohost')
            }
          >
            {copiedLabel === 'cohost' ? t('copied') : t('inviteCohost')}
          </button>
        </div>
      </header>

      {(loadError || actionError) && <div className="error-banner">{loadError || actionError}</div>}

      <section className="admin-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>{t('stageControl')}</h2>
              <span className="badge">{dict.stateLabels[currentState] || currentState}</span>
            </div>
            <p style={{ color: 'var(--text-muted)', marginTop: 6 }}>{t('keyboardHint')}</p>

            {primaryAction && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', padding: '16px 20px', fontSize: '1.15rem', marginBottom: 14 }}
                disabled={busyTransition}
                onClick={() => triggerTransition(primaryAction.action)}
              >
                {busyTransition ? t('updating') : primaryAction.label}
              </button>
            )}

            {currentState !== SESSION_STATES.DRAFT &&
              currentState !== SESSION_STATES.PODIUM_FINAL && (
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busyTransition}
                  onClick={() => triggerTransition(TRANSITION_ACTIONS.FINISH_GAME)}
                >
                  {t('endQuizBtn')}
                </button>
              )}

            <div className="room-pulse-grid">
              <div className="room-pulse-box">
                <div className="room-pulse-val">{live?.playerCount ?? 0}</div>
                <div className="room-pulse-label">{t('joinedStat')}</div>
              </div>
              <div className="room-pulse-box">
                <div className="room-pulse-val">{live?.connectedCounts?.players ?? 0}</div>
                <div className="room-pulse-label">{t('onlineNowStat')}</div>
              </div>
              <div className="room-pulse-box">
                <div className="room-pulse-val">{live?.answerCount ?? 0}</div>
                <div className="room-pulse-label">{t('answeredStat')}</div>
              </div>
            </div>
          </div>

          <div className="card">
            <h2 style={{ margin: '0 0 10px' }}>
              {currentState === SESSION_STATES.PODIUM_FINAL
                ? t('fullFinalRankingsTitle')
                : t('whatsOnStage')}
            </h2>
            {currentState === SESSION_STATES.PODIUM_FINAL &&
            (live?.finalStandings || top5).length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(live?.finalStandings || top5).map((row) => {
                  const totalQ = live?.totalQuestions || questions.length || 1;
                  const pct = Math.round(((row.correctCount || 0) / totalQ) * 100);
                  const medal =
                    row.rank === 1 ? '👑' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : '';
                  return (
                    <div
                      key={row.playerId}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 12px',
                        background:
                          row.rank <= 3
                            ? 'rgba(255, 183, 3, 0.16)'
                            : 'rgba(13, 10, 36, 0.45)',
                        border:
                          row.rank === 1
                            ? '1px solid rgba(255, 183, 3, 0.55)'
                            : '1px solid transparent',
                        borderRadius: 10,
                        fontWeight: 700,
                      }}
                    >
                      <span>
                        {medal} #{row.rank} {row.nickname}
                      </span>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                        {row.correctCount}/{totalQ} ({pct}%)
                      </span>
                      <span style={{ color: 'var(--accent-gold)' }}>
                        {row.score.toLocaleString()} pts
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : live?.questionData ? (
              <div>
                <div style={{ fontWeight: 800, fontSize: '1.1rem', lineHeight: 1.4 }}>
                  Q{(live.questionIndex ?? 0) + 1} / {live.totalQuestions}:{' '}
                  {pickLocalizedText(live.questionData, lang)}
                </div>
                {top5.length > 0 && (
                  <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      {t('currentTop5')}
                    </div>
                    {top5.map((row) => (
                      <div
                        key={row.playerId}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          background: 'rgba(13, 10, 36, 0.45)',
                          borderRadius: 10,
                          fontWeight: 700,
                        }}
                      >
                        <span>
                          #{row.rank} {row.nickname}
                        </span>
                        <span style={{ color: 'var(--accent-gold)' }}>
                          {row.score.toLocaleString()} pts
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                {currentState === SESSION_STATES.LOBBY_OPEN
                  ? t('lobbyOpenHint')
                  : currentState === SESSION_STATES.LOBBY_FROZEN
                    ? t('lobbyFrozenHint')
                    : t('draftHint')}
              </p>
            )}
          </div>
        </div>

        {/* Right: Bilingual Question Builder */}
        <div className="card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              marginBottom: 14,
            }}
          >
            <h2 style={{ margin: 0 }}>{t('questionsTitle', { count: questions.length })}</h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={Boolean(translatingKey) || questions.length === 0}
                onClick={() => handleAutoTranslateIndices(allIndices, 'en', 'fr', 'all-fr')}
              >
                {translatingKey === 'all-fr' ? t('translating') : t('translateAllEnToFr')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={Boolean(translatingKey) || questions.length === 0}
                onClick={() => handleAutoTranslateIndices(allIndices, 'fr', 'en', 'all-en')}
              >
                {translatingKey === 'all-en' ? t('translating') : t('translateAllFrToEn')}
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleOpenJsonImport}>
                {showJsonPanel ? t('closeImport') : t('bulkImport')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  markQuestionsDirty(true);
                  setQuestions(SAMPLE_QUESTIONS);
                }}
              >
                {t('sampleQuestions')}
              </button>
            </div>
          </div>

          {dirtyQuestions && (
            <div className="badge" style={{ marginBottom: 12, marginRight: 8 }}>
              {t('unsavedEdits')}
            </div>
          )}
          {saveNotice && (
            <div className="badge badge-live" style={{ marginBottom: 12 }}>
              {saveNotice}
            </div>
          )}

          {showJsonPanel && (
            <div style={{ marginBottom: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', margin: 0 }}>
                {t('importHint')}
              </p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  className="input"
                  style={{ width: 'auto', padding: '8px 12px' }}
                  value={importSourceLang}
                  onChange={(e) => setImportSourceLang(e.target.value)}
                >
                  <option value="en">{t('importSourceEn')}</option>
                  <option value="fr">{t('importSourceFr')}</option>
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.9rem' }}>
                  <input
                    type="checkbox"
                    checked={importAutoTranslate}
                    onChange={(e) => setImportAutoTranslate(e.target.checked)}
                  />
                  {t('autoTranslateOnImport')}
                </label>
              </div>
              <textarea
                className="input"
                rows={10}
                style={{ fontSize: '0.88rem' }}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={translatingKey === 'import'}
                onClick={handleApplyJson}
              >
                {translatingKey === 'import' ? t('translating') : t('importAndSave')}
              </button>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {questions.map((q, qIdx) => {
              const qHasBoth =
                hasBothLanguages(q) && q.options.every((opt) => hasBothLanguages(opt));
              const qMissingFr = !getLangValue(q, 'fr').trim();

              return (
                <div key={qIdx} className="question-editor-card">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong>{t('questionHeader', { num: qIdx + 1 })}</strong>
                      <span className={`badge ${qHasBoth ? 'badge-live' : ''}`}>
                        {qHasBoth
                          ? t('bilingualReady')
                          : qMissingFr
                            ? t('missingFr')
                            : t('missingEn')}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                        disabled={Boolean(translatingKey)}
                        onClick={() =>
                          handleAutoTranslateIndices([qIdx], 'en', 'fr', `q-${qIdx}-fr`)
                        }
                      >
                        {translatingKey === `q-${qIdx}-fr`
                          ? t('translating')
                          : t('autoTranslateQuestionEnFr')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                        disabled={Boolean(translatingKey)}
                        onClick={() =>
                          handleAutoTranslateIndices([qIdx], 'fr', 'en', `q-${qIdx}-en`)
                        }
                      >
                        {translatingKey === `q-${qIdx}-en`
                          ? t('translating')
                          : t('autoTranslateQuestionFrEn')}
                      </button>
                      <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                        {t('timeLabel')}
                        <select
                          className="input"
                          style={{ width: 84, padding: '6px 8px', marginLeft: 6, display: 'inline-block' }}
                          value={q.durationMs}
                          onChange={(e) =>
                            updateQuestionField(qIdx, { durationMs: Number(e.target.value) || 8000 })
                          }
                        >
                          <option value={5000}>5s</option>
                          <option value={8000}>8s</option>
                          <option value={10000}>10s</option>
                          <option value={15000}>15s</option>
                          <option value={20000}>20s</option>
                        </select>
                      </label>
                      {questions.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ padding: '6px 10px', fontSize: '0.82rem' }}
                          onClick={() => {
                            markQuestionsDirty(true);
                            setQuestions((prev) => prev.filter((_, i) => i !== qIdx));
                          }}
                        >
                          {t('removeBtn')}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="bilingual-input-pair">
                    <input
                      className="input"
                      value={getLangValue(q, 'en')}
                      onChange={(e) => updateQuestionLang(qIdx, 'en', e.target.value)}
                      placeholder={t('questionPromptEnPlaceholder')}
                    />
                    <input
                      className="input"
                      value={getLangValue(q, 'fr')}
                      onChange={(e) => updateQuestionLang(qIdx, 'fr', e.target.value)}
                      placeholder={t('questionPromptFrPlaceholder')}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {SYMBOLS.map((sym) => {
                      const opt = q.options.find((o) => o.symbol === sym.id) || { text: '' };
                      const isCorrect = q.correctSymbol === sym.id;
                      return (
                        <div
                          key={sym.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                            background: isCorrect
                              ? 'rgba(16, 185, 129, 0.22)'
                              : 'rgba(20, 17, 50, 0.65)',
                            border: isCorrect
                              ? '2px solid #34d399'
                              : '1px solid var(--border-subtle)',
                            borderRadius: 10,
                            padding: 8,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                              type="radio"
                              name={`correct-${qIdx}`}
                              checked={isCorrect}
                              onChange={() => updateQuestionField(qIdx, { correctSymbol: sym.id })}
                              title={sym.label}
                            />
                            <span style={{ color: sym.color, fontWeight: 900 }}>{sym.glyph}</span>
                            <input
                              className="input"
                              style={{ padding: '6px 8px', fontSize: '0.86rem' }}
                              value={getLangValue(opt, 'en')}
                              placeholder={t('optionEnPlaceholder')}
                              onChange={(e) => updateOptionLang(qIdx, sym.id, 'en', e.target.value)}
                            />
                          </div>
                          <input
                            className="input"
                            style={{ padding: '6px 8px', fontSize: '0.86rem' }}
                            value={getLangValue(opt, 'fr')}
                            placeholder={t('optionFrPlaceholder')}
                            onChange={(e) => updateOptionLang(qIdx, sym.id, 'fr', e.target.value)}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                markQuestionsDirty(true);
                setQuestions((prev) => [...prev, createBlankQuestion()]);
              }}
            >
              {t('addQuestion')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={() => handleSaveQuestions(questions)}
            >
              {t('saveQuestions')}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}

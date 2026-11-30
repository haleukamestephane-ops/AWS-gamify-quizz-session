import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  SAMPLE_QUESTIONS,
  SESSION_STATES,
  SYMBOLS,
  TRANSITION_ACTIONS,
} from '@aws-gamify/shared';
import { apiFetch, getStoredAdminToken, saveAdminToken } from '../lib/api.js';
import { useQuizSocket } from '../lib/useQuizSocket.js';

const STATE_LABELS = {
  [SESSION_STATES.DRAFT]: '1. Preparing Quiz',
  [SESSION_STATES.LOBBY_OPEN]: '2. Players Joining',
  [SESSION_STATES.LOBBY_FROZEN]: '3. Ready to Start',
  [SESSION_STATES.QUESTION_PREVIEW]: 'Reading Time (3s)',
  [SESSION_STATES.QUESTION_ACTIVE]: 'Answering Live',
  [SESSION_STATES.QUESTION_REVEAL]: 'Showing Results',
  [SESSION_STATES.PODIUM_FINAL]: '4. Final Winners',
};

function createBlankQuestion() {
  return {
    text: 'New Question',
    durationMs: 8000,
    correctSymbol: 'TRIANGLE',
    options: [
      { symbol: 'TRIANGLE', text: 'Option A' },
      { symbol: 'DIAMOND', text: 'Option B' },
      { symbol: 'CIRCLE', text: 'Option C' },
      { symbol: 'SQUARE', text: 'Option D' },
    ],
  };
}

export default function AdminPage() {
  const { sessionId } = useParams();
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

  const [showJsonPanel, setShowJsonPanel] = useState(false);
  const [jsonText, setJsonText] = useState('');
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
      setLoadError(err.message || 'Failed to load host session');
    }
  }, [sessionId, adminToken]);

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
        setSaveNotice(`Saved ${res.count} questions`);
        setTimeout(() => setSaveNotice(''), 2500);
        return true;
      } catch (err) {
        setActionError(err.message || 'Failed to save questions');
        return false;
      }
    },
    [adminToken, questions, sessionId],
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
        setActionError(err.message || 'Could not update stage');
      } finally {
        setBusyTransition(false);
      }
    },
    [adminToken, busyTransition, sessionId, loadAdminData, handleSaveQuestions, questions],
  );

  const primaryAction = useMemo(() => {
    switch (currentState) {
      case SESSION_STATES.DRAFT:
        return { action: TRANSITION_ACTIONS.OPEN_LOBBY, label: 'Open Lobby (Let Players Join)' };
      case SESSION_STATES.LOBBY_OPEN:
        return { action: TRANSITION_ACTIONS.FREEZE_LOBBY, label: 'Lock Room & Get Ready' };
      case SESSION_STATES.LOBBY_FROZEN:
        return { action: TRANSITION_ACTIONS.START_QUESTION, label: 'Start Question 1' };
      case SESSION_STATES.QUESTION_PREVIEW:
        return { action: TRANSITION_ACTIONS.START_QUESTION, label: 'Unlock Answers Now' };
      case SESSION_STATES.QUESTION_ACTIVE:
        return { action: TRANSITION_ACTIONS.REVEAL_ANSWER, label: 'Stop Timer & Show Results' };
      case SESSION_STATES.QUESTION_REVEAL: {
        const qIdx = live?.questionIndex ?? 0;
        const total = live?.totalQuestions ?? questions.length;
        if (qIdx + 1 >= total) {
          return { action: TRANSITION_ACTIONS.FINISH_GAME, label: 'Show Final Winners' };
        }
        return { action: TRANSITION_ACTIONS.NEXT_QUESTION, label: `Next Question (#${qIdx + 2})` };
      }
      default:
        return null;
    }
  }, [currentState, live?.questionIndex, live?.totalQuestions, questions.length]);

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

  const updateQuestionField = (idx, patch) => {
    markQuestionsDirty(true);
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const updateOptionText = (qIdx, symId, text) => {
    markQuestionsDirty(true);
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        return {
          ...q,
          options: q.options.map((opt) => (opt.symbol === symId ? { ...opt, text } : opt)),
        };
      }),
    );
  };

  const handleOpenJsonImport = () => {
    setJsonText(JSON.stringify(questions, null, 2));
    setShowJsonPanel((v) => !v);
  };

  const handleApplyJson = async () => {
    try {
      const parsed = JSON.parse(jsonText);
      await handleSaveQuestions(parsed);
      setShowJsonPanel(false);
    } catch (err) {
      setActionError(`JSON Error: ${err.message}`);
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
        <div className="card" style={{ maxWidth: 460, width: '100%' }}>
          <h2>Host Access Required</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            Ask the main host to send you the <strong>Co-Host Link</strong>, or paste your host token below.
          </p>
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
              placeholder="Paste host token..."
              value={manualTokenInput}
              onChange={(e) => setManualTokenInput(e.target.value)}
            />
            <button className="btn btn-primary" type="submit">
              Open Host Panel
            </button>
          </form>
        </div>
      </main>
    );
  }

  const top5 = live?.leaderboardTop5 || [];

  return (
    <main className="admin-page ambient-backdrop">
      <header className="admin-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="badge">Host Panel</span>
            <span className={`badge ${status === 'connected' ? 'badge-live' : ''}`}>
              {status === 'connected' ? 'Live Sync' : 'Connecting...'}
            </span>
            <span className="badge">Room Code: {sessionMeta?.joinCode || '------'}</span>
          </div>
          <h1 style={{ margin: '8px 0 0', fontSize: '2rem' }}>
            {sessionMeta?.title || 'Live Quiz Show'}
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link
            className="btn btn-primary"
            to={`/stage/${sessionId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open Big Screen ↗
          </Link>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => copyLink(`/play/${sessionId}`, 'player')}
          >
            {copiedLabel === 'player' ? 'Copied!' : 'Copy Player Link'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              copyLink(`/admin/${sessionId}?token=${encodeURIComponent(adminToken)}`, 'cohost')
            }
          >
            {copiedLabel === 'cohost' ? 'Copied!' : 'Invite Co-Host'}
          </button>
        </div>
      </header>

      {(loadError || actionError) && <div className="error-banner">{loadError || actionError}</div>}

      <section className="admin-layout">
        {/* Left: Stage Flow + Live Room Pulse */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>Stage Control</h2>
              <span className="badge">{STATE_LABELS[currentState] || currentState}</span>
            </div>
            <p style={{ color: 'var(--text-muted)', marginTop: 6 }}>
              Press <kbd>Space</kbd> or <kbd>→</kbd> anytime to move the show forward.
            </p>

            {primaryAction && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', padding: '16px 20px', fontSize: '1.15rem', marginBottom: 14 }}
                disabled={busyTransition}
                onClick={() => triggerTransition(primaryAction.action)}
              >
                {busyTransition ? 'Updating...' : primaryAction.label}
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
                  End Quiz & Show Winners
                </button>
              )}

            <div className="room-pulse-grid">
              <div className="room-pulse-box">
                <div className="room-pulse-val">{live?.playerCount ?? 0}</div>
                <div className="room-pulse-label">Joined</div>
              </div>
              <div className="room-pulse-box">
                <div className="room-pulse-val">{live?.connectedCounts?.players ?? 0}</div>
                <div className="room-pulse-label">Online Now</div>
              </div>
              <div className="room-pulse-box">
                <div className="room-pulse-val">{live?.answerCount ?? 0}</div>
                <div className="room-pulse-label">Answered</div>
              </div>
            </div>
          </div>

          <div className="card">
            <h2 style={{ margin: '0 0 10px' }}>What&apos;s On Stage</h2>
            {live?.questionData ? (
              <div>
                <div style={{ fontWeight: 800, fontSize: '1.1rem', lineHeight: 1.4 }}>
                  Q{(live.questionIndex ?? 0) + 1} of {live.totalQuestions}: {live.questionData.text}
                </div>
                {top5.length > 0 && (
                  <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      CURRENT TOP 5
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
                  ? 'Players can scan the QR code on the Big Screen right now.'
                  : currentState === SESSION_STATES.LOBBY_FROZEN
                    ? 'Room is locked. Click "Start Question 1" whenever everyone is looking at the screen!'
                    : 'Edit your questions on the right, then click "Open Lobby" when ready.'}
              </p>
            )}
          </div>
        </div>

        {/* Right: Question Builder */}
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
            <h2 style={{ margin: 0 }}>Questions ({questions.length})</h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" onClick={handleOpenJsonImport}>
                {showJsonPanel ? 'Close Import' : 'Bulk Import'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  markQuestionsDirty(true);
                  setQuestions(SAMPLE_QUESTIONS);
                }}
              >
                Sample Questions
              </button>
            </div>
          </div>

          {dirtyQuestions && (
            <div className="badge" style={{ marginBottom: 12, marginRight: 8 }}>
              Unsaved edits
            </div>
          )}
          {saveNotice && (
            <div className="badge badge-live" style={{ marginBottom: 12 }}>
              {saveNotice}
            </div>
          )}

          {showJsonPanel && (
            <div style={{ marginBottom: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <textarea
                className="input"
                rows={10}
                style={{ fontSize: '0.88rem' }}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
              />
              <button type="button" className="btn btn-primary" onClick={handleApplyJson}>
                Import & Save Questions
              </button>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {questions.map((q, qIdx) => (
              <div key={qIdx} className="question-editor-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <strong>Question #{qIdx + 1}</strong>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      Time:
                      <select
                        className="input"
                        style={{ width: 92, padding: '6px 8px', marginLeft: 6, display: 'inline-block' }}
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
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                <input
                  className="input"
                  value={q.text}
                  onChange={(e) => updateQuestionField(qIdx, { text: e.target.value })}
                  placeholder="Type your question..."
                />

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {SYMBOLS.map((sym) => {
                    const opt = q.options.find((o) => o.symbol === sym.id) || { text: '' };
                    const isCorrect = q.correctSymbol === sym.id;
                    return (
                      <div
                        key={sym.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          background: isCorrect ? 'rgba(16, 185, 129, 0.22)' : 'rgba(20, 17, 50, 0.65)',
                          border: isCorrect ? '2px solid #34d399' : '1px solid var(--border-subtle)',
                          borderRadius: 10,
                          padding: 6,
                        }}
                      >
                        <input
                          type="radio"
                          name={`correct-${qIdx}`}
                          checked={isCorrect}
                          onChange={() => updateQuestionField(qIdx, { correctSymbol: sym.id })}
                          title={`Mark ${sym.label} as correct`}
                        />
                        <span style={{ color: sym.color, fontWeight: 900 }}>{sym.glyph}</span>
                        <input
                          className="input"
                          style={{ padding: '6px 8px', fontSize: '0.9rem' }}
                          value={opt.text}
                          onChange={(e) => updateOptionText(qIdx, sym.id, e.target.value)}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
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
              + Add Question
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={() => handleSaveQuestions(questions)}
            >
              Save Questions
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}

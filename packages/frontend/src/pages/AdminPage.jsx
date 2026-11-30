import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  SAMPLE_AWS_QUESTIONS,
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
  [SESSION_STATES.QUESTION_PREVIEW]: 'Reading Question (3s)',
  [SESSION_STATES.QUESTION_ACTIVE]: 'Answering Live',
  [SESSION_STATES.QUESTION_REVEAL]: 'Showing Results',
  [SESSION_STATES.PODIUM_FINAL]: '4. Final Winners',
};

function createBlankQuestion() {
  return {
    text: 'New Cloud Question',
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

  // Remove ?token=... from address bar once stored so it isn't shown on screen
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
      setLoadError(err.message || 'Failed to load admin session');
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

  // Poll admin stats periodically while in LOBBY_OPEN so playerCount stays fresh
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
        setSaveNotice(`Saved ${res.count} questions.`);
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
        setActionError(err.message || 'Transition failed');
      } finally {
        setBusyTransition(false);
      }
    },
    [adminToken, busyTransition, sessionId, loadAdminData, handleSaveQuestions, questions],
  );

  const primaryAction = useMemo(() => {
    switch (currentState) {
      case SESSION_STATES.DRAFT:
        return { action: TRANSITION_ACTIONS.OPEN_LOBBY, label: 'Open Lobby (Start Registration)' };
      case SESSION_STATES.LOBBY_OPEN:
        return { action: TRANSITION_ACTIONS.FREEZE_LOBBY, label: 'Freeze Registration & Start' };
      case SESSION_STATES.LOBBY_FROZEN:
        return { action: TRANSITION_ACTIONS.START_QUESTION, label: 'Start Question 1' };
      case SESSION_STATES.QUESTION_PREVIEW:
        return { action: TRANSITION_ACTIONS.START_QUESTION, label: 'Unlock Answers Now' };
      case SESSION_STATES.QUESTION_ACTIVE:
        return { action: TRANSITION_ACTIONS.REVEAL_ANSWER, label: 'Reveal Answer Early' };
      case SESSION_STATES.QUESTION_REVEAL: {
        const qIdx = live?.questionIndex ?? 0;
        const total = live?.totalQuestions ?? questions.length;
        if (qIdx + 1 >= total) {
          return { action: TRANSITION_ACTIONS.FINISH_GAME, label: 'Show Final Podium' };
        }
        return { action: TRANSITION_ACTIONS.NEXT_QUESTION, label: `Next Question (#${qIdx + 2})` };
      }
      default:
        return null;
    }
  }, [currentState, live?.questionIndex, live?.totalQuestions, questions.length]);

  // Keyboard shortcuts: Spacebar or Right Arrow advances stage state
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
      <main className="landing-page">
        <div className="card" style={{ maxWidth: 460, width: '100%' }}>
          <h2>Admin Token Required</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            Paste your Admin Bearer Token for session <code>{sessionId}</code>.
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
              placeholder="Paste adminToken..."
              value={manualTokenInput}
              onChange={(e) => setManualTokenInput(e.target.value)}
            />
            <button className="btn btn-primary" type="submit">
              Unlock Control Deck
            </button>
          </form>
        </div>
      </main>
    );
  }

  const telemetry = live?.telemetry || {};

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="badge">Host Control Panel</span>
            <span className={`badge ${status === 'connected' ? 'badge-live' : ''}`}>
              Connection: {status === 'connected' ? 'Live' : 'Connecting...'}
            </span>
            <span className="badge">Room Code: {sessionMeta?.joinCode || '------'}</span>
          </div>
          <h1 style={{ margin: '8px 0 0', fontSize: '1.85rem' }}>
            {sessionMeta?.title || 'AWS University Cloud Quiz'}
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link
            className="btn btn-primary"
            to={`/stage/${sessionId}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open Stage Projector ↗
          </Link>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => copyLink(`/play/${sessionId}`, 'player')}
          >
            {copiedLabel === 'player' ? 'Copied Player Link!' : 'Copy Player Join URL'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              copyLink(`/admin/${sessionId}?token=${encodeURIComponent(adminToken)}`, 'cohost')
            }
          >
            {copiedLabel === 'cohost' ? 'Copied Co-Host Link!' : 'Copy Co-Host Link'}
          </button>
        </div>
      </header>

      {(loadError || actionError) && <div className="error-banner">{loadError || actionError}</div>}

      <section className="admin-layout">
        {/* Left: Live Stage Controller + Telemetry */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>Stage Flow</h2>
              <span className="badge">{STATE_LABELS[currentState] || currentState}</span>
            </div>
            <p style={{ color: 'var(--text-muted)', marginTop: 6 }}>
              Tip: Press <kbd>Space</kbd> or <kbd>→</kbd> anytime to move to the next step.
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
                  End Quiz & Show Final Winners
                </button>
              )}

            {/* Live Mini Projector Preview */}
            <div
              style={{
                marginTop: 20,
                background: '#0A1420',
                border: '1px solid var(--border-subtle)',
                borderRadius: 12,
                padding: 16,
              }}
            >
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                LIVE PROJECTOR PREVIEW
              </div>
              {live?.questionData ? (
                <>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: 8 }}>
                    Q{(live.questionIndex ?? 0) + 1}/{live.totalQuestions}: {live.questionData.text}
                  </div>
                  <div style={{ color: 'var(--aws-orange)', fontSize: '0.9rem' }}>
                    Answers received: {live.answerCount || 0} /{' '}
                    {live.connectedCounts?.players || live.playerCount || 0}
                  </div>
                </>
              ) : (
                <div style={{ color: 'var(--text-muted)' }}>
                  State: <strong>{currentState}</strong> — {live?.playerCount ?? 0} registered players
                </div>
              )}
            </div>
          </div>

          {/* System Telemetry Showcase Panel */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>Live Architecture Telemetry</h2>
              <span className="badge badge-live">{telemetry.mode || 'in-memory'}</span>
            </div>
            <p style={{ color: 'var(--text-muted)', marginTop: 6, fontSize: '0.92rem' }}>
              Real-time backend metrics for the end-of-event engineering walkthrough.
            </p>
            <div className="telemetry-grid">
              <div className="telemetry-stat">
                <div className="telemetry-stat-label">Connected Sockets</div>
                <div className="telemetry-stat-val">{telemetry.connectedSockets ?? 0}</div>
              </div>
              <div className="telemetry-stat">
                <div className="telemetry-stat-label">Registered Players</div>
                <div className="telemetry-stat-val">{live?.playerCount ?? 0}</div>
              </div>
              <div className="telemetry-stat">
                <div className="telemetry-stat-label">Avg Answer Latency</div>
                <div className="telemetry-stat-val">{telemetry.avgLatencyMs ?? 0} ms</div>
              </div>
              <div className="telemetry-stat">
                <div className="telemetry-stat-label">Atomic State Writes</div>
                <div className="telemetry-stat-val">{telemetry.writeCount ?? 0}</div>
              </div>
              <div className="telemetry-stat">
                <div className="telemetry-stat-label">Batch Broadcasts</div>
                <div className="telemetry-stat-val">{telemetry.broadcastCount ?? 0}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Question Builder & JSON Bulk Import/Export */}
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
            <h2 style={{ margin: 0 }}>Question Builder ({questions.length})</h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" onClick={handleOpenJsonImport}>
                {showJsonPanel ? 'Close JSON' : 'JSON Import / Export'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  markQuestionsDirty(true);
                  setQuestions(SAMPLE_AWS_QUESTIONS);
                }}
              >
                Load 5-Q AWS Pack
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
                style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
              />
              <button type="button" className="btn btn-primary" onClick={handleApplyJson}>
                Import & Save JSON Pack
              </button>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {questions.map((q, qIdx) => (
              <div key={qIdx} className="question-editor-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>Question #{qIdx + 1}</strong>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <label style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      Timer (ms):
                      <input
                        type="number"
                        min={4000}
                        max={30000}
                        step={1000}
                        className="input"
                        style={{ width: 96, padding: '6px 8px', marginLeft: 6, display: 'inline-block' }}
                        value={q.durationMs}
                        onChange={(e) =>
                          updateQuestionField(qIdx, { durationMs: Number(e.target.value) || 8000 })
                        }
                      />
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
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                <input
                  className="input"
                  value={q.text}
                  onChange={(e) => updateQuestionField(qIdx, { text: e.target.value })}
                  placeholder="Question prompt..."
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
                          background: isCorrect ? 'rgba(5, 150, 105, 0.2)' : '#111F31',
                          border: isCorrect ? '1px solid #34d399' : '1px solid var(--border-subtle)',
                          borderRadius: 8,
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
                          style={{ padding: '6px 8px', fontSize: '0.88rem' }}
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

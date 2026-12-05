import { useEffect, useRef, useState, useCallback } from 'react';
import { SESSION_STATES } from '@aws-gamify/shared';
import { getWsBaseUrl } from './api.js';

const BACKOFF_STEPS_MS = [500, 1000, 2000, 4000];

export function useQuizSocket({ enabled, urlQuery }) {
  const [status, setStatus] = useState('disconnected'); // disconnected | connecting | connected
  const [gameState, setGameState] = useState(null);
  const [answerAck, setAnswerAck] = useState(null);
  const [lastError, setLastError] = useState(null);

  const wsRef = useRef(null);
  const attemptRef = useRef(0);
  const renderStartRef = useRef(null);
  const activeQuestionKeyRef = useRef('');
  const latestStateRef = useRef(null);

  const sendMessage = useCallback((obj) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    if (!enabled || !urlQuery) {
      setStatus('disconnected');
      return undefined;
    }

    let cancelled = false;
    let reconnectTimer = null;
    let proactiveTimer = null;
    let pingTimer = null;

    const connect = () => {
      if (cancelled) return;
      setStatus('connecting');
      const ws = new WebSocket(`${getWsBaseUrl()}/ws?${urlQuery}`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        attemptRef.current = 0;
        setStatus('connected');
        setLastError(null);

        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ action: 'PING' }));
          }
        }, 25000);

        // Proactive jittered recycle before Vercel Hobby's 300s function ceiling
        const recycleMs = 230000 + Math.floor(Math.random() * 25000);
        proactiveTimer = setTimeout(() => {
          if (
            !cancelled &&
            latestStateRef.current !== SESSION_STATES.QUESTION_ACTIVE &&
            ws.readyState === WebSocket.OPEN
          ) {
            ws.close(4000, 'PROACTIVE_RECONNECT');
          }
        }, recycleMs);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'STATE_SYNC') {
            latestStateRef.current = msg.state;
            if (msg.state === SESSION_STATES.QUESTION_ACTIVE) {
              const qKey = `${msg.questionIndex}:${msg.questionStartedAt}`;
              if (activeQuestionKeyRef.current !== qKey) {
                activeQuestionKeyRef.current = qKey;
                renderStartRef.current = performance.now();
                setAnswerAck(null);
                setLastError(null);
              }
            } else if (msg.state === SESSION_STATES.QUESTION_PREVIEW) {
              setAnswerAck(null);
              setLastError(null);
            }
            setGameState(msg);
          } else if (msg.type === 'ANSWER_ACK') {
            setAnswerAck(msg);
          } else if (msg.type === 'ANSWER_REJECTED' || msg.type === 'ERROR') {
            setLastError(msg.reason || msg.error || 'Socket error');
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = (event) => {
        clearInterval(pingTimer);
        clearTimeout(proactiveTimer);
        if (cancelled) return;
        setStatus('disconnected');
        // Stop reconnecting on permanent auth/session rejections
        if (event.code === 4001 || event.code === 4004 || event.code === 4401) {
          setLastError(event.reason || 'Session ended or invalid token');
          return;
        }
        const delay = BACKOFF_STEPS_MS[Math.min(attemptRef.current, BACKOFF_STEPS_MS.length - 1)];
        attemptRef.current += 1;
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    };

    connect();

    return () => {
      cancelled = true;
      clearTimeout(reconnectTimer);
      clearTimeout(proactiveTimer);
      clearInterval(pingTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [enabled, urlQuery]);

  const getElapsedMs = useCallback(() => {
    if (typeof renderStartRef.current !== 'number') return 250;
    return Math.round(performance.now() - renderStartRef.current);
  }, []);

  return {
    status,
    gameState,
    answerAck,
    lastError,
    sendMessage,
    getElapsedMs,
    setAnswerAck,
  };
}

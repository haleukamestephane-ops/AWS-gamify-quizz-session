const API_BASE = import.meta.env.VITE_API_URL || '';

export function getWsBaseUrl() {
  if (import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}

export async function apiFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP_${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function getStoredPlayerSession(sessionId) {
  try {
    const raw = localStorage.getItem(`awsquiz:player:${sessionId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function savePlayerSession(sessionId, data) {
  localStorage.setItem(`awsquiz:player:${sessionId}`, JSON.stringify(data));
}

export function getStoredAdminToken(sessionId) {
  return localStorage.getItem(`awsquiz:admin:${sessionId}`) || '';
}

export function saveAdminToken(sessionId, token) {
  localStorage.setItem(`awsquiz:admin:${sessionId}`, token);
}

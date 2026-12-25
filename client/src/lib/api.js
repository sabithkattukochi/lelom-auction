import { useEffect, useState, useCallback, useRef } from 'react';
import { getAuthToken } from './auth.js';

export function getShareKeyFromUrl() {
  if (typeof window === 'undefined') return '';
  try {
    return new URLSearchParams(window.location.search).get('key') || '';
  } catch {
    return '';
  }
}

export function withShareKey(path, explicitKey = '') {
  const key = explicitKey || getShareKeyFromUrl();
  if (!key) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}key=${encodeURIComponent(key)}`;
}

export async function apiRequest(path, options = {}) {
  const token = getAuthToken();
  const shareKey = getShareKeyFromUrl();
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(shareKey ? { 'x-share-key': shareKey } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code || '';
    err.whatsappUrl = data.whatsappUrl || '';
    err.data = data;
    throw err;
  }
  return data;
}

export function useTournamentLive(code) {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const wsRef = useRef(null);

  const fetchSnapshot = useCallback(async () => {
    if (!code) return;
    try {
      const data = await apiRequest(`/tournaments/${encodeURIComponent(code)}`);
      setSnapshot(data);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    setLoading(true);
    fetchSnapshot();
  }, [fetchSnapshot]);

  useEffect(() => {
    if (!code) return;
    let closed = false;
    let reconnectTimer = null;
    let pingTimer = null;
    let pollTimer = null;
    let sse = null;
    let backoffMs = 1000;

    function applyIncomingSnapshot(data) {
      if (!data) return;
      setSnapshot((prev) => {
        // Preserve private organizer fields by refreshing via REST when signed in as organizer
        if (prev?.isOrganizer) {
          fetchSnapshot();
          return prev;
        }
        return { ...data, isOrganizer: false, isCreator: false };
      });
      setError('');
      setLoading(false);
    }

    function stopFallbacks() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (sse) {
        sse.close();
        sse = null;
      }
    }

    function startFallbacks() {
      if (closed) return;
      if (!sse && typeof EventSource !== 'undefined') {
        try {
          const authToken = getAuthToken();
          const shareKey = getShareKeyFromUrl();
          const qs = new URLSearchParams();
          if (authToken) qs.set('token', authToken);
          if (shareKey) qs.set('shareKey', shareKey);
          const streamUrl = `/api/tournaments/${encodeURIComponent(code)}/stream${qs.toString() ? `?${qs.toString()}` : ''}`;
          sse = new EventSource(streamUrl);
          sse.addEventListener('snapshot', (event) => {
            try {
              const data = JSON.parse(event.data);
              setConnected(true);
              applyIncomingSnapshot(data);
            } catch {
              // ignore
            }
          });
          sse.onerror = () => {
            if (sse) {
              sse.close();
              sse = null;
            }
          };
        } catch {
          // ignore
        }
      }
      if (!pollTimer) {
        pollTimer = setInterval(() => {
          if (!closed && document.visibilityState !== 'hidden') {
            fetchSnapshot();
          }
        }, 2000);
      }
    }

    function connectWs() {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({ code });
      const authToken = getAuthToken();
      const shareKey = getShareKeyFromUrl();
      if (authToken) qs.set('token', authToken);
      if (shareKey) qs.set('shareKey', shareKey);
      const wsUrl = `${proto}//${window.location.host}/ws?${qs.toString()}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        backoffMs = 1000;
        setConnected(true);
        stopFallbacks();
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'PING' }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'SNAPSHOT' && msg.data) {
            applyIncomingSnapshot(msg.data);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        startFallbacks();
        if (!closed) {
          const delay = backoffMs;
          backoffMs = Math.min(backoffMs * 2, 10000);
          reconnectTimer = setTimeout(connectWs, delay);
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      };
    }

    connectWs();
    return () => {
      closed = true;
      stopFallbacks();
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
      }
    };
  }, [code, fetchSnapshot]);

  return { snapshot, setSnapshot, loading, error, connected, refresh: fetchSnapshot };
}

import { useEffect, useState, useCallback, useRef } from 'react';
import { getAuthToken } from './auth.js';

export async function apiRequest(path, options = {}) {
  const token = getAuthToken();
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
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
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        setConnected(true);
      }
    } catch (err) {
      setError(err.message);
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        setConnected(false);
      }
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
    let pollTimer = null;

    const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname) ||
      window.location.hostname.startsWith('192.168.') ||
      window.location.hostname.startsWith('10.');

    function startPolling() {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        if (!closed && document.visibilityState !== 'hidden') {
          fetchSnapshot();
        }
      }, 2500);
    }

    function stopPolling() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    function connect() {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws?code=${encodeURIComponent(code)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        stopPolling();
      };
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'SNAPSHOT' && msg.data) {
            setSnapshot((prev) => {
              // Preserve private organizer flags/fields by refreshing via REST if user is organizer
              if (prev?.isOrganizer) {
                fetchSnapshot();
                return prev;
              }
              return { ...msg.data, isOrganizer: false, isCreator: false };
            });
            setError('');
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        setConnected(false);
        startPolling();
        if (!closed && isLocalHost) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };
      ws.onerror = () => ws.close();
    }

    if (isLocalHost) {
      connect();
    } else {
      startPolling();
    }

    return () => {
      closed = true;
      stopPolling();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [code, fetchSnapshot]);

  return { snapshot, setSnapshot, loading, error, connected, refresh: fetchSnapshot };
}

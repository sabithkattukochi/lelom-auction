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

export function useTournamentLive(code, { fastSync = false } = {}) {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const wsRef = useRef(null);
  const bcRef = useRef(null);
  const versionRef = useRef(0);
  const rosterSigRef = useRef('');
  const statusRef = useRef('UPCOMING');
  const hasActivePlayerRef = useRef(false);
  const crowdSaverRef = useRef(false);
  const isOrganizerRef = useRef(false);

  const applySnapshotState = useCallback((data) => {
    if (!data || data.unchanged) return;
    if (data?.tournament?.sync_version) {
      versionRef.current = Number(data.tournament.sync_version);
    }
    if (data?.roster_sig) {
      rosterSigRef.current = String(data.roster_sig);
    }
    if (data?.tournament?.status) {
      statusRef.current = data.tournament.status;
    }
    hasActivePlayerRef.current = Boolean(data?.activePlayer);
    crowdSaverRef.current = Boolean(data?.tournament?.crowd_saver_mode);
    isOrganizerRef.current = Boolean(data?.isOrganizer);

    if (data.livePatch) {
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              roster_sig: data.roster_sig,
              tournament: data.tournament,
              activePlayer: data.activePlayer,
              leadingTeam: data.leadingTeam,
              activeBids: data.activeBids,
              lastEvent: data.lastEvent,
              isOrganizer: data.isOrganizer ?? prev.isOrganizer,
              isCreator: data.isCreator ?? prev.isCreator,
            }
          : prev
      );
      return;
    }
    setSnapshot(data);
  }, []);

  const fetchSnapshot = useCallback(
    async ({ lightCheck = false } = {}) => {
      if (!code) return;
      const qs = new URLSearchParams();
      if (lightCheck && versionRef.current > 0) {
        qs.set('v', String(versionRef.current));
        if (rosterSigRef.current) {
          qs.set('live', '1');
          qs.set('rv', rosterSigRef.current);
        }
      }
      if (!fastSync && !getAuthToken() && !getShareKeyFromUrl()) {
        qs.set('pub', '1');
      }
      const queryStr = qs.toString();
      const url = `/tournaments/${encodeURIComponent(code)}${queryStr ? `?${queryStr}` : ''}`;
      try {
        let data;
        try {
          data = await apiRequest(url);
        } catch (firstErr) {
          const isAuthOrNotFound = firstErr?.status === 401 || firstErr?.status === 403 || firstErr?.status === 404;
          if (isAuthOrNotFound) throw firstErr;
          await new Promise((r) => setTimeout(r, 450));
          data = await apiRequest(url);
        }
        setConnected(true);
        if (data?.unchanged) {
          setError('');
          return;
        }
        if (data?.livePatch && !rosterSigRef.current) {
          await fetchSnapshot({ lightCheck: false });
          return;
        }
        applySnapshotState(data);
        setError('');
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [code, fastSync, applySnapshotState]
  );

  useEffect(() => {
    versionRef.current = 0;
    rosterSigRef.current = '';
    setLoading(true);
    fetchSnapshot({ lightCheck: false });
  }, [fetchSnapshot]);

  useEffect(() => {
    if (!code) return;
    let closed = false;
    let reconnectTimer = null;
    let pingTimer = null;
    let pollTimer = null;
    let sse = null;
    let backoffMs = 1500;
    let wsFailures = 0;

    function applyIncomingSnapshot(data) {
      if (!data) return;
      const incomingVer = Number(data?.tournament?.sync_version || 0);
      setSnapshot((prev) => {
        // Preserve private organizer fields by refreshing via REST only when version changed
        if (prev?.isOrganizer) {
          if (!incomingVer || incomingVer !== versionRef.current) {
            fetchSnapshot({ lightCheck: false });
          }
          return prev;
        }
        if (incomingVer) versionRef.current = incomingVer;
        if (data?.tournament?.status) statusRef.current = data.tournament.status;
        hasActivePlayerRef.current = Boolean(data?.activePlayer);
        crowdSaverRef.current = Boolean(data?.tournament?.crowd_saver_mode);
        isOrganizerRef.current = false;
        return { ...data, isOrganizer: false, isCreator: false };
      });
      setError('');
      setLoading(false);
    }

    function stopFallbacks() {
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (sse) {
        sse.close();
        sse = null;
      }
    }

    function scheduleNextPoll() {
      if (closed) return;
      if (pollTimer) clearTimeout(pollTimer);
      const isLive = statusRef.current === 'LIVE' || hasActivePlayerRef.current;
      let delayMs;
      if (fastSync) {
        delayMs = isLive ? 1200 : statusRef.current === 'COMPLETED' ? 12000 : 2200;
      } else {
        const liveInterval = !isOrganizerRef.current && crowdSaverRef.current ? 10000 : 5000;
        delayMs = isLive ? liveInterval : statusRef.current === 'COMPLETED' ? 60000 : 25000;
      }
      pollTimer = setTimeout(async () => {
        if (closed) return;
        if (document.visibilityState !== 'hidden') {
          await fetchSnapshot({ lightCheck: true });
        }
        scheduleNextPoll();
      }, delayMs);
    }

    function startFallbacks() {
      if (closed) return;
      // On local/dedicated Node servers SSE is fast; on stateless HTTPS serverless keep SSE only if few reconnects
      const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      if (isLocal && !sse && typeof EventSource !== 'undefined') {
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
        scheduleNextPoll();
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
        wsFailures = 0;
        backoffMs = 1500;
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
        wsFailures += 1;
        // Stop retrying WebSocket on serverless hosts after 2 failed handshakes; adaptive ?v= polling handles sync
        const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        if (!closed && (isLocal || wsFailures < 2)) {
          const delay = backoffMs;
          backoffMs = Math.min(backoffMs * 2, 15000);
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

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchSnapshot({ lightCheck: true });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(`lelom_live_${String(code).toUpperCase()}`);
        bcRef.current = channel;
        channel.onmessage = (ev) => {
          const msg = ev?.data;
          if (!msg || msg.type !== 'SNAPSHOT' || !msg.snapshot) return;
          const incomingVer = Number(msg.snapshot?.tournament?.sync_version || 0);
          if (incomingVer && incomingVer <= versionRef.current) return;
          setConnected(true);
          if (isOrganizerRef.current) {
            fetchSnapshot({ lightCheck: false });
          } else {
            applySnapshotState({ ...msg.snapshot, isOrganizer: false, isCreator: false });
            setError('');
            setLoading(false);
          }
        };
      } catch {
        channel = null;
      }
    }

    connectWs();
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      stopFallbacks();
      if (channel) {
        try {
          channel.close();
        } catch {
          // ignore
        }
        bcRef.current = null;
      }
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
  }, [code, fetchSnapshot, applySnapshotState]);

  const setSnapshotSynced = useCallback(
    (updater) => {
      setSnapshot((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (next?.tournament?.sync_version) versionRef.current = Number(next.tournament.sync_version);
        if (next?.roster_sig) rosterSigRef.current = String(next.roster_sig);
        if (next?.tournament?.status) statusRef.current = next.tournament.status;
        hasActivePlayerRef.current = Boolean(next?.activePlayer);
        if (next && bcRef.current) {
          try {
            const { isOrganizer: _org, isCreator: _crt, ...safeSnap } = next;
            bcRef.current.postMessage({ type: 'SNAPSHOT', snapshot: safeSnap });
          } catch {
            // ignore
          }
        }
        return next;
      });
    },
    []
  );

  return { snapshot, setSnapshot: setSnapshotSynced, loading, error, connected, refresh: fetchSnapshot };
}

export function getOrCreateViewerId() {
  if (typeof window === 'undefined') return '';
  try {
    let vid = localStorage.getItem('lelom_viewer_id');
    if (!vid || vid.length < 6) {
      vid = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('lelom_viewer_id', vid);
    }
    return vid;
  } catch {
    return `v_${Math.random().toString(36).slice(2, 10)}`;
  }
}

/**
 * Registers an active tournament viewer heartbeat (live viewers + unique visitors count)
 * visible exclusively in the Organiser Console.
 */
export function useTournamentVisitorPing(code, enabled = true) {
  useEffect(() => {
    if (!code || !enabled) return undefined;
    const viewerId = getOrCreateViewerId();
    if (!viewerId) return undefined;

    let cancelled = false;
    const sendPing = (sessionNew = false) => {
      if (cancelled || document.visibilityState === 'hidden') return;
      apiRequest(`/tournaments/${encodeURIComponent(code)}/ping-view`, {
        method: 'POST',
        body: JSON.stringify({ viewerId, sessionNew }),
      }).catch(() => {});
    };

    sendPing(true);
    const id = setInterval(() => sendPing(false), 30000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [code, enabled]);
}

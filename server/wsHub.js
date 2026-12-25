import { WebSocketServer } from 'ws';
import {
  canAccessTournamentViewer,
  getTournamentByCode,
  getTournamentSnapshot,
  isUserTournamentOrganizer,
  startPgListener,
} from './db.js';
import { verifyToken } from './auth.js';

/** @type {Map<string, Set<import('ws').WebSocket>>} */
const wsRooms = new Map();

/** @type {Map<string, Set<import('node:http').ServerResponse>>} */
const sseRooms = new Map();

async function clientHasRealtimeAccess(t, authInfo) {
  if (!t) return false;
  const user = authInfo?.token ? verifyToken(authInfo.token) : null;
  const isOrganizer = user ? await isUserTournamentOrganizer(t, user) : false;
  return canAccessTournamentViewer(t, { isOrganizer, shareKey: authInfo?.shareKey || '' });
}

async function subscribeWsClient(ws, code, authInfo = {}) {
  const roomKey = String(code || '').toUpperCase();
  if (!roomKey) return;

  const t = await getTournamentByCode(roomKey);
  if (!t || !(await clientHasRealtimeAccess(t, authInfo))) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify({ type: 'ERROR', error: 'Access restricted for this tournament.' }));
      ws.close(1008, 'Access restricted');
    }
    return;
  }

  if (ws._roomKey && wsRooms.has(ws._roomKey)) {
    wsRooms.get(ws._roomKey).delete(ws);
  }
  ws._roomKey = roomKey;
  ws._authInfo = { token: authInfo.token || '', shareKey: authInfo.shareKey || '' };
  if (!wsRooms.has(roomKey)) wsRooms.set(roomKey, new Set());
  wsRooms.get(roomKey).add(ws);

  const snapshot = await getTournamentSnapshot(roomKey, { includeOrganizerPrivate: false });
  if (snapshot && ws.readyState === 1) {
    ws.send(JSON.stringify({ type: 'SNAPSHOT', data: snapshot }));
  }
}

export function registerSseClient(code, res, authInfo = {}) {
  const roomKey = String(code || '').toUpperCase();
  res._authInfo = { token: authInfo.token || '', shareKey: authInfo.shareKey || '' };
  if (!sseRooms.has(roomKey)) sseRooms.set(roomKey, new Set());
  sseRooms.get(roomKey).add(res);
  return () => {
    const set = sseRooms.get(roomKey);
    if (set) {
      set.delete(res);
      if (set.size === 0) sseRooms.delete(roomKey);
    }
  };
}

export function hasRealtimeSubscribers(code) {
  const roomKey = String(code || '').toUpperCase();
  const wsClients = wsRooms.get(roomKey);
  const sseClients = sseRooms.get(roomKey);
  return Boolean((wsClients && wsClients.size > 0) || (sseClients && sseClients.size > 0));
}

export async function broadcastTournament(code, snapshot) {
  const roomKey = String(code || '').toUpperCase();
  const wsClients = wsRooms.get(roomKey);
  const sseClients = sseRooms.get(roomKey);
  if ((!wsClients || wsClients.size === 0) && (!sseClients || sseClients.size === 0)) return;

  const isPublic = String(snapshot?.tournament?.visibility || 'PUBLIC').toUpperCase() === 'PUBLIC';
  const tournamentRow = isPublic ? null : await getTournamentByCode(roomKey);

  if (wsClients && wsClients.size > 0) {
    const payload = JSON.stringify({ type: 'SNAPSHOT', data: snapshot });
    for (const client of [...wsClients]) {
      if (client.readyState !== 1) continue;
      if (!isPublic && !(await clientHasRealtimeAccess(tournamentRow, client._authInfo))) {
        wsClients.delete(client);
        try {
          client.close(1008, 'Access revoked');
        } catch {
          // ignore
        }
        continue;
      }
      client.send(payload);
    }
  }

  if (sseClients && sseClients.size > 0) {
    const ssePayload = `event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`;
    for (const res of [...sseClients]) {
      if (!isPublic && !(await clientHasRealtimeAccess(tournamentRow, res._authInfo))) {
        sseClients.delete(res);
        try {
          res.end();
        } catch {
          // ignore
        }
        continue;
      }
      try {
        res.write(ssePayload);
      } catch {
        sseClients.delete(res);
      }
    }
  }
}

export function attachRealtimeServer(server) {
  if (process.env.VERCEL || server._lelomRealtimeAttached) return;
  server._lelomRealtimeAttached = true;

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    ws._isAlive = true;
    ws.on('pong', () => {
      ws._isAlive = true;
    });

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const initialCode = url.searchParams.get('code');
    const initialAuth = {
      token: url.searchParams.get('token') || '',
      shareKey: url.searchParams.get('shareKey') || '',
    };
    if (initialCode) subscribeWsClient(ws, initialCode, initialAuth).catch(() => {});

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg.type === 'SUBSCRIBE' && msg.code) {
          subscribeWsClient(ws, msg.code, {
            token: msg.token || initialAuth.token,
            shareKey: msg.shareKey || initialAuth.shareKey,
          }).catch(() => {});
        } else if (msg.type === 'PING') {
          if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'PONG' }));
        }
      } catch {
        // Ignore malformed
      }
    });

    ws.on('close', () => {
      if (ws._roomKey && wsRooms.has(ws._roomKey)) {
        wsRooms.get(ws._roomKey).delete(ws);
      }
    });
  });

  // Keep WS & SSE connections alive through proxies
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (client._isAlive === false) {
        client.terminate();
        continue;
      }
      client._isAlive = false;
      try {
        client.ping();
      } catch {
        // ignore
      }
    }
    for (const set of sseRooms.values()) {
      for (const res of set) {
        try {
          res.write(': ping\n\n');
        } catch {
          set.delete(res);
        }
      }
    }
  }, 20000);
  if (heartbeat.unref) heartbeat.unref();

  // Cross-instance Postgres LISTEN/NOTIFY fanout
  startPgListener(async (code) => {
    const hasWs = (wsRooms.get(code)?.size || 0) > 0;
    const hasSse = (sseRooms.get(code)?.size || 0) > 0;
    if (!hasWs && !hasSse) return;
    const snapshot = await getTournamentSnapshot(code, { includeOrganizerPrivate: false });
    if (snapshot) broadcastTournament(code, snapshot);
  });
}

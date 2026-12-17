import { WebSocketServer } from 'ws';
import { getTournamentSnapshot, startPgListener } from './db.js';

/** @type {Map<string, Set<import('ws').WebSocket>>} */
const wsRooms = new Map();

/** @type {Map<string, Set<import('node:http').ServerResponse>>} */
const sseRooms = new Map();

async function subscribeWsClient(ws, code) {
  const roomKey = String(code || '').toUpperCase();
  if (!roomKey) return;
  if (ws._roomKey && wsRooms.has(ws._roomKey)) {
    wsRooms.get(ws._roomKey).delete(ws);
  }
  ws._roomKey = roomKey;
  if (!wsRooms.has(roomKey)) wsRooms.set(roomKey, new Set());
  wsRooms.get(roomKey).add(ws);

  const snapshot = await getTournamentSnapshot(roomKey, { includeOrganizerPrivate: false });
  if (snapshot && ws.readyState === 1) {
    ws.send(JSON.stringify({ type: 'SNAPSHOT', data: snapshot }));
  }
}

export function registerSseClient(code, res) {
  const roomKey = String(code || '').toUpperCase();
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

export function broadcastTournament(code, snapshot) {
  const roomKey = String(code || '').toUpperCase();
  const wsClients = wsRooms.get(roomKey);
  if (wsClients && wsClients.size > 0) {
    const payload = JSON.stringify({ type: 'SNAPSHOT', data: snapshot });
    for (const client of wsClients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  }

  const sseClients = sseRooms.get(roomKey);
  if (sseClients && sseClients.size > 0) {
    const ssePayload = `event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(ssePayload);
      } catch {
        sseClients.delete(res);
      }
    }
  }
}

export function attachRealtimeServer(server) {
  if (server._lelomRealtimeAttached) return;
  server._lelomRealtimeAttached = true;

  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    ws._isAlive = true;
    ws.on('pong', () => {
      ws._isAlive = true;
    });

    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const initialCode = url.searchParams.get('code');
    if (initialCode) subscribeWsClient(ws, initialCode).catch(() => {});

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg.type === 'SUBSCRIBE' && msg.code) {
          subscribeWsClient(ws, msg.code).catch(() => {});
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

import http from 'node:http';
import { WebSocketServer } from 'ws';
import { createApp } from './app.js';
import { getTournamentSnapshot } from './db.js';

const PORT = Number(process.env.PORT) || 3000;

/** @type {Map<string, Set<import('ws').WebSocket>>} */
const rooms = new Map();

async function subscribeClient(ws, code) {
  const roomKey = String(code || '').toUpperCase();
  if (!roomKey) return;
  if (ws._roomKey && rooms.has(ws._roomKey)) {
    rooms.get(ws._roomKey).delete(ws);
  }
  ws._roomKey = roomKey;
  if (!rooms.has(roomKey)) rooms.set(roomKey, new Set());
  rooms.get(roomKey).add(ws);

  const snapshot = await getTournamentSnapshot(roomKey, { includeOrganizerPrivate: false });
  if (snapshot && ws.readyState === 1) {
    ws.send(JSON.stringify({ type: 'SNAPSHOT', data: snapshot }));
  }
}

export function broadcastTournament(code, snapshot) {
  const roomKey = String(code || '').toUpperCase();
  const clients = rooms.get(roomKey);
  if (!clients || clients.size === 0) return;
  const payload = JSON.stringify({ type: 'SNAPSHOT', data: snapshot });
  for (const client of clients) {
    if (client.readyState === 1) {
      client.send(payload);
    }
  }
}

const app = createApp({ broadcastTournament, serveStatic: true });
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const initialCode = url.searchParams.get('code');
  if (initialCode) subscribeClient(ws, initialCode).catch(() => {});

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'SUBSCRIBE' && msg.code) {
        subscribeClient(ws, msg.code).catch(() => {});
      }
    } catch {
      // Ignore malformed
    }
  });

  ws.on('close', () => {
    if (ws._roomKey && rooms.has(ws._roomKey)) {
      rooms.get(ws._roomKey).delete(ws);
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`LELOM Auction server listening on http://localhost:${PORT}`);
});

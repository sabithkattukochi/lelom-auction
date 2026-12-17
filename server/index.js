import http from 'node:http';
import { createApp } from './app.js';
import { attachRealtimeServer, broadcastTournament } from './wsHub.js';

const PORT = Number(process.env.PORT) || 3000;
const app = createApp({ broadcastTournament, serveStatic: true });
const server = http.createServer(app);
attachRealtimeServer(server);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`LELOM Auction server listening on http://localhost:${PORT}`);
});

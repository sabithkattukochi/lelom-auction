includeimport http from 'node:http';
import { createApp } from '../server/app.js';
import { attachRealtimeServer, broadcastTournament } from '../server/wsHub.js';

const app = createApp({ broadcastTournament, serveStatic: false });
const server = http.createServer(app);
attachRealtimeServer(server);

export default server;

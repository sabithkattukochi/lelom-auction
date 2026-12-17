import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import { createApiRouter } from './routes.js';

export function createApp({ broadcastTournament = () => {}, serveStatic = true } = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '15mb' }));
  app.use('/api', createApiRouter({ broadcastTournament }));

  if (serveStatic) {
    const DIST_DIR = path.resolve(process.cwd(), 'client', 'dist');
    if (fs.existsSync(DIST_DIR)) {
      app.use(express.static(DIST_DIR));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(DIST_DIR, 'index.html'));
      });
    } else {
      app.get('/', (_req, res) => {
        res.send('LELOM Sports Auction API is running.');
      });
    }
  }

  app.use((err, _req, res, _next) => {
    console.error('[LELOM API Error]', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

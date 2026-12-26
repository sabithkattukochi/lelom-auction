import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import { createApiRouter } from './routes.js';
import { ensurePoolReady, isPostgres, syncDbOnRequest } from './db.js';
import { isAllowedCorsOrigin, securityHeadersMiddleware } from './security.js';

export function createApp({ broadcastTournament = () => {}, serveStatic = true } = {}) {
  const app = express();
  app.use(securityHeadersMiddleware);
  app.use((req, res, next) => {
    cors({
      origin(origin, cb) {
        if (isAllowedCorsOrigin(origin, req)) return cb(null, true);
        const err = new Error('Cross-origin request blocked by CORS policy.');
        err.status = 403;
        return cb(err);
      },
      credentials: false,
    })(req, res, next);
  });
  app.use(express.json({ limit: '15mb' }));

  app.use('/api', async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    if (req.path !== '/health') {
      if (isPostgres && req.path.startsWith('/media/')) {
        await ensurePoolReady();
      } else {
        await syncDbOnRequest();
      }
    }
    next();
  });

  app.get('/sitemap.xml', (req, res, next) => {
    req.url = '/api/sitemap.xml';
    return app(req, res, next);
  });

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
    if (err?.code === '53000' || /exceeded the quota/i.test(String(err?.message || ''))) {
      return res.status(503).json({
        code: 'DB_QUOTA_EXCEEDED',
        error:
          'Neon Postgres database quota exceeded. Upgrade your Neon plan in Vercel Marketplace to unlock existing data immediately.',
      });
    }
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

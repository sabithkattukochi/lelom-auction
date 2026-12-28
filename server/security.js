/**
 * Security utilities: sliding-window rate limiter, HTML escaping, safe image URL
 * validation, CORS origin verification, and HTTP security headers.
 */

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SAFE_DATA_IMG_RE = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);(base64|utf8),/i;

export function sanitizeImageUrl(raw) {
  const val = String(raw || '').trim();
  if (!val) return '';

  if (val.toLowerCase().startsWith('data:')) {
    if (!SAFE_DATA_IMG_RE.test(val)) {
      const err = new Error('Invalid image data format. Only PNG, JPEG, WEBP, GIF, or safe SVG data images are allowed.');
      err.status = 400;
      throw err;
    }
    if (val.toLowerCase().includes('svg+xml')) {
      const decoded = val.toLowerCase().includes(';utf8,')
        ? decodeURIComponent(val.slice(val.indexOf(',') + 1))
        : Buffer.from(val.slice(val.indexOf(',') + 1), 'base64').toString('utf8');
      if (/<script|\son\w+\s*=|javascript:/i.test(decoded)) {
        const err = new Error('Unsafe SVG image rejected.');
        err.status = 400;
        throw err;
      }
    }
    return val;
  }

  let parsed;
  try {
    parsed = new URL(val);
  } catch {
    const err = new Error('Image URL must be a valid http(s) URL or uploaded image.');
    err.status = 400;
    throw err;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    const err = new Error('Image URL must use https:// or http:// protocol.');
    err.status = 400;
    throw err;
  }
  return val;
}

export function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createRateLimiter({
  windowMs = 60_000,
  max = 30,
  keyGenerator = (req) => getClientIp(req),
  message = 'Too many requests. Please try again shortly.',
} = {}) {
  /** @type {Map<string, number[]>} */
  const buckets = new Map();

  function pruneStale(now) {
    if (buckets.size < 2000) return;
    const cutoff = now - windowMs;
    for (const [k, hits] of buckets) {
      if (hits.length === 0 || hits[hits.length - 1] <= cutoff) {
        buckets.delete(k);
      }
    }
  }

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    pruneStale(now);
    const key = String(keyGenerator(req) || 'global');
    const cutoff = now - windowMs;
    const hits = (buckets.get(key) || []).filter((ts) => ts > cutoff);

    if (hits.length >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({ error: message });
    }

    hits.push(now);
    buckets.set(key, hits);
    next();
  };
}

export function isAllowedCorsOrigin(origin, req) {
  if (!origin) return true;
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  const reqHost = String(req?.headers?.host || '').split(':')[0].toLowerCase();

  if (reqHost && host === reqHost) return true;
  if (host === 'localhost' || host === '127.0.0.1') return true;
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return true;
  if (
    host === 'lelom-complete-auction.vercel.app' ||
    /^lelom-complete-auction-[a-z0-9-]+\.vercel\.app$/.test(host) ||
    host === 'lelom-auction.vercel.app' ||
    /^lelom-auction-[a-z0-9-]+\.vercel\.app$/.test(host)
  ) {
    return true;
  }

  const extra = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (extra.includes(origin.toLowerCase()) || extra.includes(host)) return true;

  return false;
}

export function securityHeadersMiddleware(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
}

import crypto from 'node:crypto';
import { getAuthSecret } from './auth.js';

const DATA_IMG_PARSE_RE = /^data:(image\/(?:png|jpeg|jpg|webp|gif|svg\+xml));(base64|utf8),(.*)$/is;

/** Compute a short content digest for stored data:image URLs (empty for external URLs). */
export function mediaDigest(rawUrl) {
  const val = String(rawUrl || '').trim();
  if (!val || !val.toLowerCase().startsWith('data:')) return '';
  return crypto.createHash('sha256').update(val).digest('hex').slice(0, 12);
}

/** Sign a media resource descriptor with an HMAC tied to AUTH_SECRET. */
export function signMediaPayload(key) {
  return crypto
    .createHmac('sha256', getAuthSecret())
    .update(String(key || ''))
    .digest('hex')
    .slice(0, 24);
}

/** Verify a media HMAC signature in constant time. */
export function verifyMediaSignature(key, sig) {
  const expected = signMediaPayload(key);
  const actual = String(sig || '').trim();
  if (!actual || expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(actual, 'utf8'));
}

/**
 * Convert an inline data:image URL (or precomputed digest) into a compact signed `/api/media/...` URL.
 * External http(s) URLs and empty values are returned untouched.
 */
export function buildMediaUrl({ kind, tournamentId, recordId, field, rawUrl = '', digest = '' }) {
  const val = String(rawUrl || '').trim();
  if (val && !val.toLowerCase().startsWith('data:')) {
    return val;
  }
  const v = String(digest || '') || mediaDigest(val);
  if (!v) return '';

  const tid = Number(tournamentId || 0);
  const rid = Number(recordId || 0);
  const sig = signMediaPayload(`${kind}:${tid}:${rid}:${field}:${v}`);

  if (kind === 'tournament' && field === 'sponsor') {
    return `/api/media/tournament/${tid}/sponsor/${v}?sig=${sig}`;
  }
  if (kind === 'tournament') {
    return `/api/media/tournament/${tid}/${field}?v=${v}&sig=${sig}`;
  }
  if (kind === 'team') {
    return `/api/media/team/${rid}/${field}?t=${tid}&v=${v}&sig=${sig}`;
  }
  if (kind === 'player') {
    return `/api/media/player/${rid}/${field}?t=${tid}&v=${v}&sig=${sig}`;
  }
  return val;
}

/** Decode a validated data:image URL into raw bytes and MIME type. */
export function decodeDataImageUrl(dataUrl) {
  const val = String(dataUrl || '').trim();
  const match = DATA_IMG_PARSE_RE.exec(val);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const contentType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const encoding = match[2].toLowerCase();
  const body = match[3] || '';
  const buffer =
    encoding === 'base64'
      ? Buffer.from(body, 'base64')
      : Buffer.from(decodeURIComponent(body), 'utf8');
  return { contentType, buffer };
}

/** Preserve existing stored data:image when an edit payload echoes back a `/api/media/...` URL. */
export function resolveUpdatedImageUrl(incoming, existing, sanitizeFn) {
  if (incoming === undefined) return String(existing || '');
  const trimmed = String(incoming || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/media/')) {
    return String(existing || '');
  }
  return sanitizeFn(trimmed);
}

/** Restore existing sponsor data:image strings if the client echoed `/api/media/tournament/:id/sponsor/:digest`. */
export function resolveUpdatedSponsors(incomingSponsors, existingSponsorsJson, sanitizeArrayFn) {
  let existingList = [];
  try {
    const parsed = JSON.parse(existingSponsorsJson || '[]');
    if (Array.isArray(parsed)) existingList = parsed;
  } catch {
    existingList = [];
  }

  const byDigest = new Map();
  for (const sp of existingList) {
    const digest = mediaDigest(sp?.logo_url);
    if (digest) byDigest.set(digest, sp.logo_url);
  }

  const incomingList = Array.isArray(incomingSponsors) ? incomingSponsors : [];
  const merged = incomingList.map((sp) => {
    const logo = String(sp?.logo_url || '').trim();
    if (logo.startsWith('/api/media/')) {
      const m = /^\/api\/media\/tournament\/\d+\/sponsor\/([a-f0-9]{12})(?:\?|$)/i.exec(logo);
      const restored = m ? byDigest.get(m[1].toLowerCase()) || '' : '';
      return { ...sp, logo_url: restored };
    }
    return sp;
  });

  return sanitizeArrayFn(merged);
}

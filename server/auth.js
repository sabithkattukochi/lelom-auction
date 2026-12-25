import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

let AUTH_SECRET = process.env.AUTH_SECRET || '';
if (!AUTH_SECRET) {
  const dataDir = process.env.VERCEL ? '/tmp/lelom-data' : path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const secretFile = path.join(dataDir, '.auth-secret');
    if (fs.existsSync(secretFile)) {
      AUTH_SECRET = fs.readFileSync(secretFile, 'utf8').trim();
    } else {
      AUTH_SECRET = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(secretFile, AUTH_SECRET, 'utf8');
    }
  } catch {
    if (process.env.VERCEL) {
      console.warn('[LELOM Auth Warning] AUTH_SECRET environment variable is not set; using ephemeral key.');
    }
    AUTH_SECRET = crypto.randomBytes(32).toString('hex');
  }
}

export function getAuthSecret() {
  return AUTH_SECRET;
}

export function normalizePhone(value) {
  const digits = String(value || '').trim().replace(/[\s\-()]/g, '');
  return digits;
}

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function getSuperAdminPhones() {
  return String(process.env.SUPER_ADMIN_PHONES || '')
    .split(',')
    .map((p) => normalizePhone(p))
    .filter((p) => p.length >= 7);
}

export function isSuperAdminPhone(phone) {
  const clean = normalizePhone(phone);
  if (!clean || clean.length < 7) return false;
  return getSuperAdminPhones().includes(clean);
}

export function isSuperAdminSignupAllowed(phone, email) {
  if (!isSuperAdminPhone(phone)) return true;
  const rawAllowed = process.env.SUPER_ADMIN_EMAILS || process.env.SMTP_USER || '';
  const allowed = rawAllowed
    .split(',')
    .map((e) => normalizeEmail(e))
    .filter(Boolean);
  if (allowed.length === 0) return false;
  return allowed.includes(normalizeEmail(email));
}

export function isSuperAdminSession(dbUser, tokenPayload) {
  if (!dbUser || !tokenPayload) return false;
  if (tokenPayload.loginMethod !== 'phone') return false;
  if (Number(dbUser.id) !== Number(tokenPayload.id)) return false;
  return isSuperAdminPhone(dbUser.phone);
}

export function signToken(payload) {
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function extractBearerUser(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  return verifyToken(auth.slice(7).trim());
}

export function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(phone, otp) {
  return crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(`${normalizePhone(phone)}:${String(otp).trim()}`)
    .digest('hex');
}

export function verifyOtpHash(phone, otp, storedHex) {
  if (!otp || !storedHex) return false;
  const candidate = Buffer.from(hashOtp(phone, otp), 'hex');
  const expected = Buffer.from(String(storedHex), 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function generateInviteToken() {
  return crypto.randomBytes(12).toString('hex');
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!password || !storedHash || !String(storedHash).includes(':')) return false;
  const [salt, expectedHex] = String(storedHash).split(':');
  if (!salt || !expectedHex) return false;
  const candidate = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

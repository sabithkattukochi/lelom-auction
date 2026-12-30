import express from 'express';
import os from 'node:os';
import {
  bumpTournamentSyncVersion,
  canAccessTournamentViewer,
  copyPostgresToNewDatabase,
  execute,
  getStorageStats,
  getTournamentByCode,
  getTournamentLightByCode,
  getTournamentMediaSafeByCode,
  getTournamentMetaByCode,
  getTournamentSnapshot,
  getTournamentViewerStats,
  getTournamentsMediaSafeRows,
  hasBlobStorage,
  insertRow,
  invalidateTournamentCaches,
  isPostgres,
  isUserTournamentOrganizer,
  listTournaments,
  normalizeVisibility,
  notifyTournamentUpdate,
  queryAll,
  queryMediaOne,
  queryOne,
  recordAuditLog,
  recordTournamentVisitorPing,
  recoverDeletedTeamFromBackupAndLogs,
} from './db.js';
import { hasRealtimeSubscribers, registerSseClient } from './wsHub.js';
import {
  computeNextBidAmount,
  evaluateRegistrationStatus,
  resolveTournamentStatus,
  validateBidAttempt,
  validateTeamName,
} from './auctionEngine.js';
import {
  drawFirstMatchesPerGroup,
  drawNextMatchesPerGroup,
  generateTournamentGroups,
} from './groupEngine.js';
import {
  normalizeRegistrationFormConfig,
  sanitizeCustomFieldValues,
  VALID_JERSEY_SIZES,
  validatePlayerRegistrationSubmission,
} from './registrationForm.js';
import {
  extractBearerUser,
  generateInviteToken,
  generateOtpCode,
  getSuperAdminPhones,
  hashOtp,
  hashPassword,
  isSuperAdminSession,
  isSuperAdminSignupAllowed,
  normalizeEmail,
  normalizePhone,
  signToken,
  verifyOtpHash,
  verifyPassword,
  verifyToken,
} from './auth.js';
import { isEmailOtpConfigured, sendEmailOtp } from './mailer.js';
import { createRateLimiter, escapeHtml, getClientIp, sanitizeImageUrl } from './security.js';
import {
  buildMediaUrl,
  decodeDataImageUrl,
  mediaDigest,
  resolveUpdatedImageUrl,
  resolveUpdatedSponsors,
  verifyMediaSignature,
} from './media.js';

function sanitizeSponsorsArray(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((sp) => {
      const logoUrl = sanitizeImageUrl(sp?.logo_url || '');
      const rawName = String(sp?.name || '').trim();
      const rawTier = String(sp?.tier || 'SPONSOR').trim() || 'SPONSOR';
      if (!rawName && !logoUrl) return null;
      const placements = Array.isArray(sp?.placements)
        ? [...new Set(sp.placements.map((p) => String(p || '').toUpperCase().trim()).filter(Boolean))]
        : [];
      return {
        ...sp,
        name: rawName || rawTier,
        tier: rawTier,
        logo_url: logoUrl,
        placements,
      };
    })
    .filter(Boolean);
}

function sanitizeSlug(code) {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getLanUrls(port) {
  const isProd = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
  if (isProd) return [];
  const nets = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal && !String(net.address || '').startsWith('169.254.')) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

function makeDefaultAvatarSvg(name) {
  const initials = String(name || 'PL')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || '')
    .join('')
    .toUpperCase() || 'PL';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 400 500"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/></linearGradient></defs><rect width="400" height="500" fill="url(#g)"/><circle cx="200" cy="185" r="78" fill="#eab308" fill-opacity="0.18" stroke="#eab308" stroke-width="3"/><text x="200" y="208" font-family="Arial,sans-serif" font-size="64" font-weight="900" fill="#facc15" text-anchor="middle">${initials}</text><rect x="70" y="320" width="260" height="14" rx="7" fill="#334155"/><rect x="110" y="352" width="180" height="10" rx="5" fill="#1e293b"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function getSetBasePrice(tournament, setName, fallback) {
  if (!setName) return fallback;
  try {
    const map = JSON.parse(tournament.set_base_prices_json || '{}');
    const val = Number(map?.[setName]);
    if (Number.isFinite(val) && val >= 50) return val;
  } catch {
    // ignore
  }
  return fallback;
}

function computeNextDeadline(tournament) {
  const sec = Number(tournament?.shot_clock_seconds) || 0;
  return sec > 0 ? Date.now() + sec * 1000 : null;
}

export function createApiRouter({ broadcastTournament }) {
  const router = express.Router();

  const otpEmailIpLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 25,
    keyGenerator: (req) => `otp-ip:${getClientIp(req)}`,
    message: 'Too many OTP requests from this network. Please wait a few minutes.',
  });
  const otpEmailTargetLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 5,
    keyGenerator: (req) => `otp-email:${normalizeEmail(req.body?.email) || getClientIp(req)}`,
    message: 'Too many OTP requests for this email. Please wait 10 minutes.',
  });
  const resetOtpTargetLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 5,
    keyGenerator: (req) => {
      const id = String(req.body?.identifier || req.body?.phone || '').trim().toLowerCase();
      return `reset-otp:${id || getClientIp(req)}`;
    },
    message: 'Too many password reset OTP requests. Please wait 10 minutes.',
  });
  const loginAccountLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    keyGenerator: (req) => `login:${getClientIp(req)}:${String(req.body?.phone || '').trim().toLowerCase()}`,
    message: 'Too many login attempts for this account. Please try again in 15 minutes.',
  });
  const loginIpLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 60,
    keyGenerator: (req) => `login-ip:${getClientIp(req)}`,
    message: 'Too many login requests. Please wait a few minutes.',
  });
  const signupLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 15,
    keyGenerator: (req) => `signup:${getClientIp(req)}`,
    message: 'Too many signup attempts. Please try again shortly.',
  });
  const registerPlayerLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 25,
    keyGenerator: (req) => `reg:${getClientIp(req)}:${String(req.params.code || '').toUpperCase()}`,
    message: 'Too many registration submissions. Please wait a few minutes.',
  });
  const paddleRaiseLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 30,
    keyGenerator: (req) => `paddle:${getClientIp(req)}:${req.params.teamId}`,
    message: 'Paddle requests slowed down. Please wait a moment.',
  });

  async function requireTournament(req, res, { includeMedia = false } = {}) {
    const t = includeMedia
      ? await getTournamentByCode(req.params.code)
      : await getTournamentMetaByCode(req.params.code);
    if (!t) {
      res.status(404).json({ error: `Tournament "${req.params.code}" not found.` });
      return null;
    }
    return t;
  }

  function isTournamentCreator(tournament, user) {
    return Boolean(user && Number(tournament.owner_user_id) === Number(user.id));
  }

  function getRequestBearerToken(req) {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
    if (typeof req.query?.token === 'string' && req.query.token.trim()) {
      return req.query.token.trim();
    }
    return '';
  }

  function getRequestShareKey(req) {
    return String(req.query?.shareKey || req.query?.key || req.headers['x-share-key'] || '').trim();
  }

  async function resolveSuperAdmin(req) {
    const rawToken = getRequestBearerToken(req);
    const payload = rawToken ? verifyToken(rawToken) : null;
    if (!payload || payload.loginMethod !== 'phone') return null;
    const dbUser = await queryOne('SELECT id, name, phone, email, created_at FROM users WHERE id = ?', [payload.id]);
    if (!isSuperAdminSession(dbUser, payload)) return null;
    const superUser = { ...dbUser, isSuperAdmin: true };
    req._authUser = superUser;
    return superUser;
  }

  async function requireSuperAdmin(req, res) {
    const admin = await resolveSuperAdmin(req);
    if (!admin) {
      res.status(403).json({
        error: 'Super Admin access denied. Sign in with the authorized developer phone number.',
      });
      return null;
    }
    return admin;
  }

  async function isCreatorOrSuperAdmin(tournament, req) {
    const user = extractBearerUser(req);
    if (isTournamentCreator(tournament, user)) return true;
    return Boolean(await resolveSuperAdmin(req));
  }

  async function isTournamentOrganizer(tournament, req) {
    if (await resolveSuperAdmin(req)) return true;
    const rawToken = getRequestBearerToken(req);
    const user = rawToken ? verifyToken(rawToken) : extractBearerUser(req);
    if (!user) return false;
    req._authUser = user;
    return isUserTournamentOrganizer(tournament, user);
  }

  async function requireOrganizer(tournament, req, res) {
    if (!(await isTournamentOrganizer(tournament, req))) {
      res.status(403).json({ error: 'Organiser authentication required.' });
      return false;
    }
    return true;
  }

  function getDeveloperWhatsappNumber() {
    const explicit = normalizePhone(process.env.DEVELOPER_WHATSAPP || '');
    const source = explicit.length >= 7 ? explicit : getSuperAdminPhones()[0] || '7907740075';
    const digits = String(source).replace(/\D/g, '');
    return digits.length === 10 ? `91${digits}` : digits || '917907740075';
  }

  function requireAuctionApproved(tournament, res) {
    if (Number(tournament?.auction_approved) === 1) return true;
    const waNumber = getDeveloperWhatsappNumber();
    const msg = `Hi, please approve & unlock live auction for tournament "${tournament.name}" (Code: ${tournament.code}) on LELOM.`;
    res.status(403).json({
      code: 'AUCTION_APPROVAL_REQUIRED',
      error: 'Auction bidding and selling are locked until approved by the developer. Please contact the developer on WhatsApp.',
      whatsappUrl: `https://wa.me/${waNumber}?text=${encodeURIComponent(msg)}`,
    });
    return false;
  }

  function requireRegistrationApproved(tournament, res) {
    const isApproved =
      tournament?.registration_approved === undefined ? true : Number(tournament.registration_approved) === 1;
    if (isApproved) return true;
    const waNumber = getDeveloperWhatsappNumber();
    const msg = `Hi, please approve & unlock player registration for tournament "${tournament.name}" (Code: ${tournament.code}) on LELOM.`;
    res.status(403).json({
      code: 'REGISTRATION_APPROVAL_REQUIRED',
      error: 'Player registration is locked until approved by the developer. Please contact the developer on WhatsApp.',
      whatsappUrl: `https://wa.me/${waNumber}?text=${encodeURIComponent(msg)}`,
    });
    return false;
  }

  async function requireViewerAccess(tournament, req, res) {
    const isOrganizer = await isTournamentOrganizer(tournament, req);
    const shareKey = getRequestShareKey(req);
    if (canAccessTournamentViewer(tournament, { isOrganizer, shareKey })) {
      return { isOrganizer };
    }
    const vis = normalizeVisibility(tournament.visibility);
    const msg =
      vis === 'PRIVATE'
        ? 'This tournament is Private (Organiser Only). Sign in with an authorised organiser account to view.'
        : 'This tournament can only be opened with its shareable link or organiser account.';
    res.status(403).json({ error: msg, visibility: vis, requiresAccess: true });
    return null;
  }

  async function emitSnapshot(code) {
    await bumpTournamentSyncVersion(code);
    if (!hasRealtimeSubscribers(code)) {
      await notifyTournamentUpdate(String(code || '').toUpperCase());
      return null;
    }
    const publicSnap = await getTournamentSnapshot(code, { includeOrganizerPrivate: false });
    if (publicSnap) {
      await broadcastTournament(publicSnap.tournament.code, publicSnap);
      await notifyTournamentUpdate(publicSnap.tournament.code);
    }
    return publicSnap;
  }

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      storage: isPostgres ? 'postgres' : hasBlobStorage ? 'vercel-blob-sqlite' : 'sqlite',
      emailOtpConfigured: isEmailOtpConfigured(),
    });
  });

  function sendDecodedMedia(res, rawUrl, { isPublic = true } = {}) {
    const val = String(rawUrl || '').trim();
    if (!val) return res.status(404).end();
    if (!val.toLowerCase().startsWith('data:')) {
      return res.redirect(302, val);
    }
    const decoded = decodeDataImageUrl(val);
    if (!decoded) return res.status(404).end();
    res.removeHeader('Pragma');
    res.removeHeader('Expires');
    if (isPublic) {
      res.removeHeader('Vary');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('CDN-Cache-Control', 'public, s-maxage=31536000, immutable');
      res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'private, max-age=3600');
    }
    res.setHeader('Content-Type', decoded.contentType);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    return res.send(decoded.buffer);
  }

  router.get('/media/tournament/:id/sponsor/:digest', async (req, res) => {
    const tid = Number(req.params.id);
    const digest = String(req.params.digest || '').trim().toLowerCase();
    const sig = String(req.query.sig || '');
    if (!tid || !digest || !verifyMediaSignature(`tournament:${tid}:${tid}:sponsor:${digest}`, sig)) {
      return res.status(403).end();
    }
    const row = await queryMediaOne('SELECT visibility, sponsors_json FROM tournaments WHERE id = ?', [tid]);
    if (!row) return res.status(404).end();
    let list = [];
    try {
      list = JSON.parse(row.sponsors_json || '[]');
    } catch {
      list = [];
    }
    const match = Array.isArray(list) ? list.find((sp) => mediaDigest(sp?.logo_url) === digest) : null;
    if (!match?.logo_url) return res.status(404).end();
    return sendDecodedMedia(res, match.logo_url, {
      isPublic: normalizeVisibility(row.visibility) !== 'PRIVATE',
    });
  });

  router.get('/media/tournament/:id/:field', async (req, res) => {
    const colMap = {
      logo: 'logo_url',
      banner: 'banner_url',
      upi_qr: 'upi_qr_url',
      auctioneer_image: 'auctioneer_image_url',
    };
    const tid = Number(req.params.id);
    const field = String(req.params.field || '');
    const col = colMap[field];
    const v = String(req.query.v || '').trim().toLowerCase();
    const sig = String(req.query.sig || '');
    if (!tid || !col || !v || !verifyMediaSignature(`tournament:${tid}:${tid}:${field}:${v}`, sig)) {
      return res.status(403).end();
    }
    const row = await queryMediaOne(`SELECT visibility, ${col} AS img FROM tournaments WHERE id = ?`, [tid]);
    if (!row?.img) return res.status(404).end();
    return sendDecodedMedia(res, row.img, {
      isPublic: normalizeVisibility(row.visibility) !== 'PRIVATE',
    });
  });

  router.get('/media/team/:id/:field', async (req, res) => {
    const colMap = {
      logo: 'logo_url',
      owner_image: 'owner_image_url',
      co_owner_image: 'co_owner_image_url',
      sponsor_logo: 'sponsor_logo_url',
      icon_image: 'icon_image_url',
    };
    const rid = Number(req.params.id);
    const tid = Number(req.query.t || 0);
    const field = String(req.params.field || '');
    const col = colMap[field];
    const v = String(req.query.v || '').trim().toLowerCase();
    const sig = String(req.query.sig || '');
    if (!rid || !tid || !col || !v || !verifyMediaSignature(`team:${tid}:${rid}:${field}:${v}`, sig)) {
      return res.status(403).end();
    }
    const row = await queryMediaOne(
      `SELECT tm.${col} AS img, tr.visibility FROM teams tm JOIN tournaments tr ON tr.id = tm.tournament_id WHERE tm.id = ? AND tm.tournament_id = ?`,
      [rid, tid]
    );
    if (!row?.img) return res.status(404).end();
    return sendDecodedMedia(res, row.img, {
      isPublic: normalizeVisibility(row.visibility) !== 'PRIVATE',
    });
  });

  router.get('/media/player/:id/:field', async (req, res) => {
    const colMap = {
      photo: 'photo_url',
      payment_screenshot: 'payment_screenshot_url',
    };
    const rid = Number(req.params.id);
    const tid = Number(req.query.t || 0);
    const field = String(req.params.field || '');
    const col = colMap[field];
    const v = String(req.query.v || '').trim().toLowerCase();
    const sig = String(req.query.sig || '');
    if (!rid || !tid || !col || !v || !verifyMediaSignature(`player:${tid}:${rid}:${field}:${v}`, sig)) {
      return res.status(403).end();
    }
    const row = await queryMediaOne(
      `SELECT p.${col} AS img, tr.visibility FROM players p JOIN tournaments tr ON tr.id = p.tournament_id WHERE p.id = ? AND p.tournament_id = ?`,
      [rid, tid]
    );
    if (!row?.img) return res.status(404).end();
    return sendDecodedMedia(res, row.img, {
      isPublic: field !== 'payment_screenshot' && normalizeVisibility(row.visibility) !== 'PRIVATE',
    });
  });

  // Server-Sent Events fallback stream for realtime auction updates
  router.get('/tournaments/:code/stream', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    const access = await requireViewerAccess(t, req, res);
    if (!access) return;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const snap = await getTournamentSnapshot(t.code, { includeOrganizerPrivate: false });
    if (snap) {
      res.write(`event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`);
    }

    const cleanup = registerSseClient(t.code, res, {
      token: getRequestBearerToken(req),
      shareKey: getRequestShareKey(req),
    });
    // Close cleanly before Vercel 300s serverless timeout; EventSource reconnects automatically
    const maxLifeTimer = setTimeout(() => {
      cleanup();
      try {
        res.end();
      } catch {
        // ignore
      }
    }, 240_000);
    if (maxLifeTimer.unref) maxLifeTimer.unref();

    req.on('close', () => {
      clearTimeout(maxLifeTimer);
      cleanup();
    });
  });

  // ---------------- EMAIL OTP SIGNUP + PHONE/EMAIL PASSWORD LOGIN ----------------
  router.post('/auth/request-email-otp', otpEmailIpLimiter, otpEmailTargetLimiter, async (req, res) => {
    const { name, phone, email, password } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanPhone = normalizePhone(phone);
    const cleanEmail = normalizeEmail(email);
    const rawPassword = String(password || '');

    if (!cleanName) return res.status(400).json({ error: 'Full name is required.' });
    if (!cleanPhone || cleanPhone.length < 7) {
      return res.status(400).json({ error: 'Please enter a valid phone number.' });
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address for OTP verification.' });
    }
    if (rawPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const existingPhone = await queryOne('SELECT id FROM users WHERE phone = ?', [cleanPhone]);
    if (existingPhone) {
      return res.status(409).json({ error: 'This phone number is already registered. Please log in.' });
    }
    const existingEmail = await queryOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [cleanEmail]);
    if (existingEmail) {
      return res.status(409).json({ error: 'This email address is already registered. Please log in.' });
    }
    if (!isSuperAdminSignupAllowed(cleanPhone, cleanEmail)) {
      return res.status(403).json({
        error: 'This phone number is reserved for the Super Admin. Sign up using the developer Gmail configured on the server.',
      });
    }

    if (!isEmailOtpConfigured()) {
      return res.status(503).json({
        error: 'Email OTP delivery is not configured on the server yet. Set SMTP_USER (Gmail) and SMTP_PASS (Google App Password) in Vercel Environment Variables.',
      });
    }

    const otp = generateOtpCode();
    const otpHash = hashOtp(cleanEmail, otp);
    const expiresAt = Date.now() + 10 * 60 * 1000;
    const otpKey = `email:${cleanEmail}`;

    await execute('UPDATE auth_otps SET used = 1 WHERE phone = ? AND used = 0', [otpKey]);
    await execute('INSERT INTO auth_otps (phone, otp_hash, expires_at) VALUES (?, ?, ?)', [
      otpKey,
      otpHash,
      expiresAt,
    ]);

    try {
      await sendEmailOtp({ to: cleanEmail, name: cleanName, otp });
    } catch (err) {
      console.error('[LELOM Email OTP Error]', err?.message || err);
      return res.status(502).json({
        error: `Failed to send OTP email: ${err?.message || 'Check Gmail SMTP credentials.'}`,
      });
    }

    res.json({ ok: true, expiresInSeconds: 600 });
  });

  router.post('/auth/signup', signupLimiter, async (req, res) => {
    const { name, phone, email, password, otp } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanPhone = normalizePhone(phone);
    const cleanEmail = normalizeEmail(email);
    const rawPassword = String(password || '');
    const cleanOtp = String(otp || '').trim();

    if (!cleanName) return res.status(400).json({ error: 'Full name is required.' });
    if (!cleanPhone || cleanPhone.length < 7) {
      return res.status(400).json({ error: 'Please enter a valid phone number.' });
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Valid email address is required.' });
    }
    if (rawPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    if (cleanOtp.length !== 6) {
      return res.status(400).json({ error: 'Please enter the 6-digit Email OTP.' });
    }

    const otpKey = `email:${cleanEmail}`;
    const otpRecord = await queryOne(
      'SELECT * FROM auth_otps WHERE phone = ? AND used = 0 ORDER BY id DESC LIMIT 1',
      [otpKey]
    );
    if (!otpRecord) {
      return res.status(400).json({ error: 'No active Email OTP found. Please request a new OTP.' });
    }
    if (Number(otpRecord.expires_at) < Date.now()) {
      await execute('UPDATE auth_otps SET used = 1 WHERE id = ?', [otpRecord.id]);
      return res.status(400).json({ error: 'Email OTP expired. Please request a new OTP.' });
    }
    if (Number(otpRecord.attempts) >= 5) {
      await execute('UPDATE auth_otps SET used = 1 WHERE id = ?', [otpRecord.id]);
      return res.status(429).json({ error: 'Too many invalid attempts. Please request a new OTP.' });
    }
    if (!verifyOtpHash(cleanEmail, cleanOtp, otpRecord.otp_hash)) {
      await execute('UPDATE auth_otps SET attempts = attempts + 1 WHERE id = ?', [otpRecord.id]);
      return res.status(400).json({ error: 'Invalid Email OTP code.' });
    }

    const existingPhone = await queryOne('SELECT id FROM users WHERE phone = ?', [cleanPhone]);
    if (existingPhone) {
      return res.status(409).json({ error: 'This phone number is already registered. Please log in.' });
    }
    const existingEmail = await queryOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [cleanEmail]);
    if (existingEmail) {
      return res.status(409).json({ error: 'This email address is already registered. Please log in.' });
    }
    if (!isSuperAdminSignupAllowed(cleanPhone, cleanEmail)) {
      return res.status(403).json({
        error: 'This phone number is reserved for the Super Admin. Sign up using the developer Gmail configured on the server.',
      });
    }

    await execute('UPDATE auth_otps SET used = 1 WHERE id = ?', [otpRecord.id]);

    const passwordHash = hashPassword(rawPassword);
    const inserted = await insertRow(
      'INSERT INTO users (name, phone, email, password_hash) VALUES (?, ?, ?, ?)',
      [cleanName, cleanPhone, cleanEmail, passwordHash]
    );
    const user = await queryOne('SELECT id, name, phone, email, created_at FROM users WHERE id = ?', [
      inserted.lastInsertRowid,
    ]);

    await execute(
      "UPDATE tournament_organizers SET user_id = ? WHERE email != '' AND LOWER(email) = LOWER(?) AND user_id IS NULL",
      [user.id, cleanEmail]
    );

    const token = signToken({ id: user.id, name: user.name, phone: user.phone, email: user.email, loginMethod: 'email_otp' });
    res.status(201).json({ token, user: { ...user, isSuperAdmin: false } });
  });

  async function findUserByLoginInput(rawInput) {
    const raw = String(rawInput || '').trim();
    if (!raw) return null;
    if (raw.includes('@')) {
      return queryOne('SELECT * FROM users WHERE LOWER(email) = LOWER(?)', [normalizeEmail(raw)]);
    }
    const cleanPhone = normalizePhone(raw);
    if (!cleanPhone) return null;
    const exact = await queryOne('SELECT * FROM users WHERE phone = ?', [cleanPhone]);
    if (exact) return exact;
    if (/^\d{10}$/.test(cleanPhone)) {
      return queryOne('SELECT * FROM users WHERE phone = ?', [`+91${cleanPhone}`]);
    }
    if (/^\+91\d{10}$/.test(cleanPhone)) {
      return queryOne('SELECT * FROM users WHERE phone = ?', [cleanPhone.slice(3)]);
    }
    return null;
  }

  function maskEmail(email) {
    const clean = normalizeEmail(email);
    const [local, domain] = clean.split('@');
    if (!local || !domain) return '***';
    const shown = local.length <= 2 ? local[0] : `${local.slice(0, 2)}***${local.slice(-1)}`;
    return `${shown}@${domain}`;
  }

  router.post('/auth/login', loginIpLimiter, loginAccountLimiter, async (req, res) => {
    const { phone, password } = req.body || {};
    const rawLogin = String(phone || '').trim();
    const loginMethod = rawLogin.includes('@') ? 'email' : 'phone';
    const rawPassword = String(password || '');

    if (!rawLogin) {
      return res.status(400).json({ error: 'Please enter your phone number or email.' });
    }
    if (!rawPassword) {
      return res.status(400).json({ error: 'Password / PIN is required.' });
    }

    const userRow = await findUserByLoginInput(rawLogin);

    if (!userRow) {
      return res.status(404).json({ error: 'Account not found. Please sign up first.' });
    }
    if (!userRow.password_hash) {
      return res.status(401).json({ error: 'No password set on this account. Please sign up with Email OTP.' });
    }
    if (!verifyPassword(rawPassword, userRow.password_hash)) {
      return res.status(401).json({ error: 'Incorrect credentials or password / PIN.' });
    }

    await execute(
      "UPDATE tournament_organizers SET user_id = ? WHERE email != '' AND LOWER(email) = LOWER(?) AND user_id IS NULL",
      [userRow.id, normalizeEmail(userRow.email)]
    );

    const tokenPayload = {
      id: userRow.id,
      name: userRow.name,
      phone: userRow.phone,
      email: userRow.email,
      loginMethod,
    };
    const isSuperAdmin = isSuperAdminSession(userRow, tokenPayload);
    const user = {
      id: userRow.id,
      name: userRow.name,
      phone: userRow.phone,
      email: userRow.email,
      created_at: userRow.created_at,
      isSuperAdmin,
    };
    const token = signToken(tokenPayload);
    res.json({ token, user });
  });

  router.post('/auth/forgot-password/request-otp', otpEmailIpLimiter, resetOtpTargetLimiter, async (req, res) => {
    const rawInput = String(req.body?.identifier || req.body?.phone || req.body?.email || '').trim();
    if (!rawInput) {
      return res.status(400).json({ error: 'Please enter your registered phone number or email.' });
    }

    const userRow = await findUserByLoginInput(rawInput);
    if (!userRow) {
      return res.status(404).json({ error: 'No account found with that phone number or email.' });
    }

    const cleanEmail = normalizeEmail(userRow.email);
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'No verified email address is linked to this account for OTP reset.' });
    }

    if (!isEmailOtpConfigured()) {
      return res.status(503).json({
        error: 'Email OTP delivery is not configured on the server yet.',
      });
    }

    const otp = generateOtpCode();
    const otpHash = hashOtp(cleanEmail, otp);
    const expiresAt = Date.now() + 10 * 60 * 1000;
    const otpKey = `reset:${cleanEmail}`;

    await execute('UPDATE auth_otps SET used = 1 WHERE phone = ? AND used = 0', [otpKey]);
    await execute('INSERT INTO auth_otps (phone, otp_hash, expires_at) VALUES (?, ?, ?)', [
      otpKey,
      otpHash,
      expiresAt,
    ]);

    try {
      await sendEmailOtp({
        to: cleanEmail,
        name: userRow.name,
        otp,
        purpose: 'reset your LELOM account password',
      });
    } catch (err) {
      console.error('[LELOM Password Reset Email Error]', err?.message || err);
      return res.status(502).json({
        error: `Failed to send reset OTP email: ${err?.message || 'Check Gmail SMTP credentials.'}`,
      });
    }

    res.json({
      ok: true,
      maskedEmail: maskEmail(cleanEmail),
      expiresInSeconds: 600,
    });
  });

  router.post('/auth/forgot-password/reset', signupLimiter, async (req, res) => {
    const rawInput = String(req.body?.identifier || req.body?.phone || req.body?.email || '').trim();
    const cleanOtp = String(req.body?.otp || '').trim();
    const newPassword = String(req.body?.newPassword || req.body?.password || '');

    if (!rawInput) {
      return res.status(400).json({ error: 'Phone number or email is required.' });
    }
    if (cleanOtp.length !== 6) {
      return res.status(400).json({ error: 'Please enter the 6-digit Email OTP.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters.' });
    }

    const userRow = await findUserByLoginInput(rawInput);
    if (!userRow) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const cleanEmail = normalizeEmail(userRow.email);
    const otpKey = `reset:${cleanEmail}`;
    const otpRecord = await queryOne(
      'SELECT * FROM auth_otps WHERE phone = ? AND used = 0 ORDER BY id DESC LIMIT 1',
      [otpKey]
    );
    if (!otpRecord) {
      return res.status(400).json({ error: 'No active reset OTP found. Please request a new OTP.' });
    }
    if (Number(otpRecord.expires_at) < Date.now()) {
      await execute('UPDATE auth_otps SET used = 1 WHERE id = ?', [otpRecord.id]);
      return res.status(400).json({ error: 'Reset OTP expired. Please request a new OTP.' });
    }
    if (Number(otpRecord.attempts) >= 5) {
      await execute('UPDATE auth_otps SET used = 1 WHERE id = ?', [otpRecord.id]);
      return res.status(429).json({ error: 'Too many invalid attempts. Please request a new OTP.' });
    }
    if (!verifyOtpHash(cleanEmail, cleanOtp, otpRecord.otp_hash)) {
      await execute('UPDATE auth_otps SET attempts = attempts + 1 WHERE id = ?', [otpRecord.id]);
      return res.status(400).json({ error: 'Invalid Email OTP code.' });
    }

    await execute('UPDATE auth_otps SET used = 1 WHERE id = ?', [otpRecord.id]);
    const nextHash = hashPassword(newPassword);
    await execute('UPDATE users SET password_hash = ? WHERE id = ?', [nextHash, userRow.id]);

    res.json({
      ok: true,
      message: 'Password updated successfully. You can now log in with your new password.',
    });
  });

  // Disabled legacy phone OTP routes (Email OTP is strictly required)
  router.post('/auth/request-otp', (_req, res) => {
    res.status(410).json({ error: 'Legacy phone OTP is disabled. Please sign up using verified Email OTP.' });
  });

  router.post('/auth/verify-otp', (_req, res) => {
    res.status(410).json({ error: 'Legacy phone OTP is disabled. Please log in or sign up with Email OTP.' });
  });

  router.get('/auth/me', async (req, res) => {
    const rawToken = getRequestBearerToken(req);
    const payload = rawToken ? verifyToken(rawToken) : null;
    if (!payload) return res.status(401).json({ error: 'Not signed in.' });
    const user = await queryOne('SELECT id, name, phone, email, created_at FROM users WHERE id = ?', [payload.id]);
    if (!user) return res.status(401).json({ error: 'Session user not found.' });
    res.json({
      user: {
        ...user,
        isSuperAdmin: isSuperAdminSession(user, payload),
      },
    });
  });

  // ---------------- SERVER & TOURNAMENTS ----------------
  router.get('/server-info', (_req, res) => {
    const port = Number(process.env.PORT) || 3000;
    const isDev = !process.env.VERCEL && process.env.NODE_ENV !== 'production';
    if (!isDev) {
      res.removeHeader('Pragma');
      res.removeHeader('Expires');
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
      res.setHeader('CDN-Cache-Control', 'public, s-maxage=3600');
    }
    res.json({ port, isDev, lanUrls: getLanUrls(port) });
  });

  // Dynamic XML Sitemap for Search Engines
  router.get('/sitemap.xml', async (req, res) => {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'lelom-complete-auction.vercel.app';
    const origin = `${proto}://${host}`;
    const publicRows = await queryAll(
      "SELECT code, name, created_at FROM tournaments WHERE COALESCE(visibility, 'PUBLIC') = 'PUBLIC' ORDER BY id DESC LIMIT 200"
    );

    const slugify = (name) =>
      String(name || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);

    const urls = [
      { loc: `${origin}/`, priority: '1.0', changefreq: 'daily' },
      { loc: `${origin}/privacy`, priority: '0.4', changefreq: 'monthly' },
      { loc: `${origin}/terms`, priority: '0.4', changefreq: 'monthly' },
      ...publicRows.map((row) => {
        const slug = slugify(row.name);
        const pathUrl = slug ? `/t/${row.code}/${slug}` : `/t/${row.code}`;
        return {
          loc: `${origin}${pathUrl}`,
          priority: '0.8',
          changefreq: 'hourly',
          lastmod: row.created_at ? new Date(row.created_at).toISOString().split('T')[0] : undefined,
        };
      }),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map(
        (u) =>
          `  <url>\n    <loc>${escapeHtml(u.loc)}</loc>${
            u.lastmod ? `\n    <lastmod>${escapeHtml(u.lastmod)}</lastmod>` : ''
          }\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
      )
      .join('\n')}\n</urlset>`;

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(xml);
  });

  // Dynamic Open Graph Share HTML for WhatsApp / Social Crawlers + Redirect
  router.get('/share/tournament/:code', async (req, res) => {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host || 'lelom-complete-auction.vercel.app';
    const origin = `${proto}://${host}`;
    const t = await getTournamentMediaSafeByCode(req.params.code);

    const slugify = (name) =>
      String(name || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);

    if (!t || normalizeVisibility(t.visibility) === 'PRIVATE') {
      const title = 'LELOM — Sports Player Auction Platform';
      const desc = 'Run live multi-sport player auctions with smart purse math, player cards PDF, and real-time projector view.';
      const targetUrl = `${origin}/`;
      const ogImg = `${origin}/lelom-logo.jpg`;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(`<!doctype html><html lang="en"><head><meta charset="utf-8" /><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(desc)}" /><meta property="og:type" content="website" /><meta property="og:title" content="${escapeHtml(title)}" /><meta property="og:description" content="${escapeHtml(desc)}" /><meta property="og:image" content="${escapeHtml(ogImg)}" /><meta property="og:url" content="${escapeHtml(targetUrl)}" /><meta name="twitter:card" content="summary_large_image" /><meta http-equiv="refresh" content="0;url=${escapeHtml(targetUrl)}" /></head><body><script>window.location.replace(${JSON.stringify(targetUrl)});</script></body></html>`);
    }

    const vis = normalizeVisibility(t.visibility);
    const shareKey = getRequestShareKey(req);
    const unlistedLocked = vis === 'UNLISTED' && shareKey !== String(t.share_access_token || '');
    const slug = slugify(t.name);
    const basePath = slug ? `/t/${t.code}/${slug}` : `/t/${t.code}`;
    const targetUrl = `${origin}${basePath}${shareKey ? `?key=${encodeURIComponent(shareKey)}` : ''}`;

    const statusLabel = resolveTournamentStatus(t);
    const title = unlistedLocked
      ? 'LELOM Private Link Auction'
      : `${t.name} (${String(t.sport || '').toUpperCase()}) — ${statusLabel} | LELOM Auction`;
    const descParts = unlistedLocked
      ? ['Open the shared tournament link to view live bids, teams & player pool on LELOM.']
      : [
          t.venue ? `Venue: ${t.venue}` : '',
          t.auction_date_time ? `Auction: ${t.auction_date_time}` : t.date_time ? `Date: ${t.date_time}` : '',
          'Watch live bids, team purses, squads & player pool on LELOM.',
        ].filter(Boolean);
    const desc = descParts.join(' • ');

    let ogImg = `${origin}/lelom-logo.jpg`;
    if (!unlistedLocked) {
      const candidate =
        buildMediaUrl({ kind: 'tournament', tournamentId: t.id, recordId: t.id, field: 'banner', rawUrl: t.banner_url, digest: t.banner_url_digest || '' }) ||
        buildMediaUrl({ kind: 'tournament', tournamentId: t.id, recordId: t.id, field: 'logo', rawUrl: t.logo_url, digest: t.logo_url_digest || '' });
      if (candidate) {
        ogImg = candidate.startsWith('http') ? candidate : `${origin}${candidate}`;
      }
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=120');
    return res.send(`<!doctype html><html lang="en"><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(desc)}" />
<meta property="og:site_name" content="LELOM Sports Auction" />
<meta property="og:type" content="website" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(desc)}" />
<meta property="og:image" content="${escapeHtml(ogImg)}" />
<meta property="og:url" content="${escapeHtml(targetUrl)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(desc)}" />
<meta name="twitter:image" content="${escapeHtml(ogImg)}" />
<meta http-equiv="refresh" content="0;url=${escapeHtml(targetUrl)}" />
</head><body style="background:#0b0d12;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;">
<div><h1>${escapeHtml(t.name)}</h1><p>${escapeHtml(desc)}</p><a href="${escapeHtml(targetUrl)}" style="color:#f59e0b;">Open Tournament →</a></div>
<script>window.location.replace(${JSON.stringify(targetUrl)});</script>
</body></html>`);
  });

  router.get('/tournaments', async (req, res) => {
    const superAdmin = await resolveSuperAdmin(req);
    const user = superAdmin || extractBearerUser(req);
    if (!user && req.query.pub === '1' && !req.headers.authorization) {
      res.removeHeader('Pragma');
      res.removeHeader('Expires');
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15, stale-while-revalidate=30');
      res.setHeader('CDN-Cache-Control', 'public, s-maxage=15, stale-while-revalidate=30');
    }
    res.json({ tournaments: await listTournaments(user) });
  });

  router.post('/tournaments', async (req, res) => {
    const user = extractBearerUser(req);
    if (!user) return res.status(401).json({ error: 'Please sign up or login with OTP to create a tournament.' });

    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Tournament name is required.' });

    const sport = String(b.sport || 'cricket').toLowerCase();
    const rawCode = b.code || `${sport.slice(0, 3)}-${Date.now().toString().slice(-4)}`;
    const code = sanitizeSlug(rawCode);
    if (!code) return res.status(400).json({ error: 'Valid tournament code is required.' });
    if (await getTournamentByCode(code)) {
      return res.status(409).json({ error: `Tournament code "${code}" already exists.` });
    }

    const inviteToken = generateInviteToken();
    const maxTeams = Math.max(2, Number(b.max_teams) || 12);
    const maxPlayers = Math.max(2, Number(b.max_players) || 120);
    const budget = Math.max(100, Number(b.budget_per_team) || 100000);
    const baseBid = Math.max(50, Number(b.base_bid) || 1000);
    const bidInc = Math.max(50, Number(b.bid_increment) || 1000);
    const maxSquad = Math.max(1, Number(b.max_squad_size) || 11);
    const minSquad = Math.min(maxSquad, Math.max(1, Number(b.min_squad_size) || maxSquad));
    const paymentRequired = b.payment_required === false || b.payment_required === 0 ? 0 : 1;
    const regFee = Math.max(0, Number(b.registration_fee) || 0);
    const sponsorsJson = JSON.stringify(sanitizeSponsorsArray(b.sponsors));
    const sponsorConfigJson = JSON.stringify(
      b.sponsor_config && typeof b.sponsor_config === 'object'
        ? {
            mode: String(b.sponsor_config.mode || 'STATIC').toUpperCase() === 'DYNAMIC' ? 'DYNAMIC' : 'STATIC',
            placements: Array.isArray(b.sponsor_config.placements)
              ? [...new Set(b.sponsor_config.placements.map((p) => String(p || '').toUpperCase().trim()).filter(Boolean))]
              : ['INFO'],
          }
        : { mode: 'STATIC', placements: ['INFO'] }
    );
    const setsJson = JSON.stringify(Array.isArray(b.auction_sets) ? b.auction_sets : []);
    const setBasePricesJson = JSON.stringify(b.set_base_prices && typeof b.set_base_prices === 'object' ? b.set_base_prices : {});
    const incRulesJson = JSON.stringify(Array.isArray(b.increment_rules) ? b.increment_rules : []);
    const validAvailModes = ['NEXT', 'RANDOM', 'DRAW', 'CONFETTI', 'TOSS'];
    const availMode = validAvailModes.includes(String(b.avail_mode || '').toUpperCase())
      ? String(b.avail_mode).toUpperCase()
      : 'NEXT';
    const shotClockSeconds = Math.max(0, Math.min(180, Number(b.shot_clock_seconds) || 0));
    const paddleMode = b.paddle_mode ? 1 : 0;
    const visibility = normalizeVisibility(b.visibility);
    const shareAccessToken = generateInviteToken();
    const regLocked = b.registration_locked ? 1 : 0;
    const regDeadline = String(b.registration_deadline || '').trim();
    const regLockOnMax = b.registration_lock_on_max === false || b.registration_lock_on_max === 0 ? 0 : 1;
    const regCapBasis =
      String(b.registration_cap_basis || 'REGISTERED').toUpperCase() === 'APPROVED' ? 'APPROVED' : 'REGISTERED';
    const regFormJson =
      b.registration_form && typeof b.registration_form === 'object'
        ? JSON.stringify(normalizeRegistrationFormConfig(b.registration_form))
        : null;
    const validUiThemes = ['MIDNIGHT_GOLD', 'ROYAL_SAPPHIRE', 'EMERALD_TURF', 'CRIMSON_ARENA', 'CYBER_VIOLET', 'CLASSIC_SILVER'];
    const validCardThemes = ['ROYAL_GOLD', 'SAPPHIRE_ELITE', 'STADIUM_TURF', 'CRIMSON_PRO', 'NEON_PRISM', 'CLASSIC'];
    const uiTheme = validUiThemes.includes(String(b.ui_theme || '').toUpperCase())
      ? String(b.ui_theme).toUpperCase()
      : 'MIDNIGHT_GOLD';
    const cardTheme = validCardThemes.includes(String(b.card_theme || '').toUpperCase())
      ? String(b.card_theme).toUpperCase()
      : 'ROYAL_GOLD';

    const created = await insertRow(
      `
      INSERT INTO tournaments (
        code, name, sport, status, date_time, auction_date_time, venue, currency_symbol,
        max_teams, max_players, budget_per_team, base_bid, bid_increment,
        increment_rules_json, auction_sets_json, set_base_prices_json, min_squad_size, max_squad_size,
        logo_url, banner_url, payment_required, registration_fee,
        upi_id, upi_payee_name, upi_phone, upi_qr_url,
        auctioneer_name, auctioneer_image_url, sponsors_json, sponsor_config_json, prize_pool, match_format, helpline, avail_mode,
        shot_clock_seconds, paddle_mode, visibility, share_access_token,
        registration_locked, registration_deadline, registration_lock_on_max, registration_cap_basis, registration_form_json,
        ui_theme, card_theme,
        auction_approved, registration_approved,
        owner_user_id, panel_invite_token
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
    `,
      [
        code,
        name,
        sport,
        b.status || 'UPCOMING',
        String(b.date_time || ''),
        String(b.auction_date_time || ''),
        String(b.venue || ''),
        String(b.currency_symbol || '₹'),
        maxTeams,
        maxPlayers,
        budget,
        baseBid,
        bidInc,
        incRulesJson,
        setsJson,
        setBasePricesJson,
        minSquad,
        maxSquad,
        sanitizeImageUrl(b.logo_url || ''),
        sanitizeImageUrl(b.banner_url || ''),
        paymentRequired,
        regFee,
        String(b.upi_id || ''),
        String(b.upi_payee_name || ''),
        String(b.upi_phone || ''),
        sanitizeImageUrl(b.upi_qr_url || ''),
        String(b.auctioneer_name || ''),
        sanitizeImageUrl(b.auctioneer_image_url || ''),
        sponsorsJson,
        sponsorConfigJson,
        String(b.prize_pool || ''),
        String(b.match_format || ''),
        String(b.helpline || ''),
        availMode,
        shotClockSeconds,
        paddleMode,
        visibility,
        shareAccessToken,
        regLocked,
        regDeadline,
        regLockOnMax,
        regCapBasis,
        regFormJson,
        uiTheme,
        cardTheme,
        user.id,
        inviteToken,
      ]
    );

    const tid = Number(created.lastInsertRowid);
    await execute(
      "INSERT INTO tournament_organizers (tournament_id, user_id, name, phone, email, role) VALUES (?, ?, ?, ?, ?, 'CREATOR')",
      [tid, user.id, user.name, normalizePhone(user.phone), normalizeEmail(user.email)]
    );
    await recordAuditLog({ tournamentId: tid, user, action: 'CREATE_TOURNAMENT', details: `Created ${name} (${code})` });

    invalidateTournamentCaches();
    const snap = await getTournamentSnapshot(code, { includeOrganizerPrivate: true });
    res.status(201).json({ ...snap, isOrganizer: true, isCreator: true });
  });

  router.get('/tournaments/:code', async (req, res) => {
    const t = await getTournamentLightByCode(req.params.code);
    if (!t) {
      return res.status(404).json({ error: `Tournament "${req.params.code}" not found.` });
    }
    const access = await requireViewerAccess(t, req, res);
    if (!access) return;

    const allowPublicEdgeCache = Boolean(
      req.query.pub === '1' &&
        !req.headers.authorization &&
        !req.query.token &&
        !req.query.key &&
        !req.headers['x-share-key'] &&
        normalizeVisibility(t.visibility) === 'PUBLIC'
    );
    if (allowPublicEdgeCache) {
      res.removeHeader('Pragma');
      res.removeHeader('Expires');
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3, stale-while-revalidate=5');
      res.setHeader('CDN-Cache-Control', 'public, s-maxage=3, stale-while-revalidate=5');
    }

    const currentVersion = Number(t.sync_version || 1);
    const clientVersion = Number(req.query.v || 0);
    if (clientVersion > 0 && clientVersion === currentVersion) {
      return res.json({ unchanged: true, sync_version: currentVersion });
    }

    if (access.isOrganizer && !t.share_access_token) {
      await execute('UPDATE tournaments SET share_access_token = ? WHERE id = ?', [generateInviteToken(), t.id]);
      invalidateTournamentCaches();
    }
    const snap = await getTournamentSnapshot(t.code, { includeOrganizerPrivate: access.isOrganizer });
    const isCreator = await isCreatorOrSuperAdmin(t, req);

    if (req.query.live === '1' && req.query.rv && req.query.rv === snap.roster_sig) {
      return res.json({
        livePatch: true,
        roster_sig: snap.roster_sig,
        tournament: snap.tournament,
        activePlayer: snap.activePlayer,
        leadingTeam: snap.leadingTeam,
        activeBids: snap.activeBids,
        lastEvent: snap.lastEvent,
        isOrganizer: access.isOrganizer,
        isCreator,
      });
    }

    res.json({
      ...snap,
      isOrganizer: access.isOrganizer,
      isCreator,
    });
  });

  // Lightweight viewer presence heartbeat (does not expose stats publicly)
  router.post('/tournaments/:code/ping-view', async (req, res) => {
    const t = await getTournamentLightByCode(req.params.code);
    if (!t) return res.status(404).json({ error: 'Tournament not found.' });
    const access = await requireViewerAccess(t, req, res);
    if (!access) return;

    const viewerId = req.body?.viewerId || req.headers['x-viewer-id'] || '';
    const countVisit = Boolean(req.body?.sessionNew);
    await recordTournamentVisitorPing(t.id, viewerId, { countVisit });
    res.json({ ok: true });
  });

  // Organiser-only live viewers & total visitors endpoint
  router.get('/tournaments/:code/viewer-stats', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    const stats = await getTournamentViewerStats(t.id);
    res.json({ ok: true, ...stats });
  });

  router.patch('/tournaments/:code', async (req, res) => {
    const t = await requireTournament(req, res, { includeMedia: true });
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    const b = req.body || {};
    let nextCode = t.code;
    if (b.code !== undefined) {
      const candidate = sanitizeSlug(b.code).slice(0, 40).replace(/-+$/g, '');
      if (!candidate || candidate.length < 3) {
        return res.status(400).json({
          error: 'Tournament code must be at least 3 characters (letters, numbers, - or _).',
        });
      }
      if (candidate !== t.code) {
        const existingCodeRow = await getTournamentByCode(candidate);
        if (existingCodeRow && existingCodeRow.id !== t.id) {
          return res.status(409).json({
            error: `Tournament code "${candidate}" is already in use by another tournament.`,
          });
        }
        nextCode = candidate;
      }
    }

    const maxSquad = b.max_squad_size !== undefined ? Math.max(1, Number(b.max_squad_size)) : t.max_squad_size;
    const minSquad =
      b.min_squad_size !== undefined
        ? Math.min(maxSquad, Math.max(1, Number(b.min_squad_size)))
        : maxSquad;

    const sponsorsJson = Array.isArray(b.sponsors)
      ? JSON.stringify(resolveUpdatedSponsors(b.sponsors, t.sponsors_json, sanitizeSponsorsArray))
      : t.sponsors_json;
    const sponsorConfigJson =
      b.sponsor_config && typeof b.sponsor_config === 'object'
        ? JSON.stringify({
            mode: String(b.sponsor_config.mode || 'STATIC').toUpperCase() === 'DYNAMIC' ? 'DYNAMIC' : 'STATIC',
            placements: Array.isArray(b.sponsor_config.placements)
              ? [...new Set(b.sponsor_config.placements.map((p) => String(p || '').toUpperCase().trim()).filter(Boolean))]
              : ['INFO'],
            showAuctioneerOnHome:
              b.sponsor_config.showAuctioneerOnHome === undefined ? true : Boolean(b.sponsor_config.showAuctioneerOnHome),
            cardLayout:
              String(b.sponsor_config.cardLayout || 'VERTICAL').toUpperCase() === 'HORIZONTAL'
                ? 'HORIZONTAL'
                : 'VERTICAL',
          })
        : t.sponsor_config_json || JSON.stringify({ mode: 'STATIC', placements: ['INFO'], showAuctioneerOnHome: true, cardLayout: 'VERTICAL' });
    const setsJson = Array.isArray(b.auction_sets) ? JSON.stringify(b.auction_sets) : t.auction_sets_json;
    const setBasePricesJson =
      b.set_base_prices && typeof b.set_base_prices === 'object'
        ? JSON.stringify(b.set_base_prices)
        : t.set_base_prices_json || '{}';
    const incRulesJson = Array.isArray(b.increment_rules) ? JSON.stringify(b.increment_rules) : t.increment_rules_json;
    const validAvailModes = ['NEXT', 'RANDOM', 'DRAW', 'CONFETTI', 'TOSS'];
    const nextAvailMode =
      b.avail_mode !== undefined && validAvailModes.includes(String(b.avail_mode).toUpperCase())
        ? String(b.avail_mode).toUpperCase()
        : t.avail_mode || 'NEXT';
    const nextShotClock =
      b.shot_clock_seconds !== undefined
        ? Math.max(0, Math.min(180, Number(b.shot_clock_seconds) || 0))
        : Number(t.shot_clock_seconds) || 0;
    const nextPaddleMode = b.paddle_mode !== undefined ? (b.paddle_mode ? 1 : 0) : Number(t.paddle_mode) || 0;
    const nextCrowdSaverMode =
      b.crowd_saver_mode !== undefined ? (b.crowd_saver_mode ? 1 : 0) : Number(t.crowd_saver_mode) || 0;
    const nextVisibility = b.visibility !== undefined ? normalizeVisibility(b.visibility) : normalizeVisibility(t.visibility);
    const nextShareToken = b.regenerate_share_token ? generateInviteToken() : t.share_access_token || generateInviteToken();
    const nextRegLocked =
      b.registration_locked !== undefined ? (b.registration_locked ? 1 : 0) : Number(t.registration_locked) || 0;
    const nextRegDeadline =
      b.registration_deadline !== undefined ? String(b.registration_deadline || '').trim() : String(t.registration_deadline || '');
    const nextRegLockOnMax =
      b.registration_lock_on_max !== undefined
        ? b.registration_lock_on_max
          ? 1
          : 0
        : t.registration_lock_on_max === undefined
        ? 1
        : Number(t.registration_lock_on_max);
    const nextRegCapBasis =
      b.registration_cap_basis !== undefined
        ? String(b.registration_cap_basis).toUpperCase() === 'APPROVED'
          ? 'APPROVED'
          : 'REGISTERED'
        : String(t.registration_cap_basis || 'REGISTERED').toUpperCase() === 'APPROVED'
        ? 'APPROVED'
        : 'REGISTERED';
    const nextRegFormJson =
      b.registration_form !== undefined && typeof b.registration_form === 'object'
        ? JSON.stringify(normalizeRegistrationFormConfig(b.registration_form))
        : t.registration_form_json || null;
    const validUiThemes = ['MIDNIGHT_GOLD', 'ROYAL_SAPPHIRE', 'EMERALD_TURF', 'CRIMSON_ARENA', 'CYBER_VIOLET', 'CLASSIC_SILVER'];
    const validCardThemes = ['ROYAL_GOLD', 'SAPPHIRE_ELITE', 'STADIUM_TURF', 'CRIMSON_PRO', 'NEON_PRISM', 'CLASSIC'];
    const nextUiTheme =
      b.ui_theme !== undefined && validUiThemes.includes(String(b.ui_theme).toUpperCase())
        ? String(b.ui_theme).toUpperCase()
        : t.ui_theme || 'MIDNIGHT_GOLD';
    const nextCardTheme =
      b.card_theme !== undefined && validCardThemes.includes(String(b.card_theme).toUpperCase())
        ? String(b.card_theme).toUpperCase()
        : t.card_theme || 'ROYAL_GOLD';

    await execute(
      `
      UPDATE tournaments SET
        code = ?, name = ?, sport = ?, status = ?, date_time = ?, auction_date_time = ?, venue = ?, currency_symbol = ?,
        max_teams = ?, max_players = ?, budget_per_team = ?, base_bid = ?, bid_increment = ?,
        increment_rules_json = ?, auction_sets_json = ?, set_base_prices_json = ?, min_squad_size = ?, max_squad_size = ?,
        logo_url = ?, banner_url = ?, payment_required = ?, registration_fee = ?,
        upi_id = ?, upi_payee_name = ?, upi_phone = ?, upi_qr_url = ?,
        auctioneer_name = ?, auctioneer_image_url = ?, sponsors_json = ?, sponsor_config_json = ?,
        prize_pool = ?, match_format = ?, helpline = ?, avail_mode = ?,
        shot_clock_seconds = ?, paddle_mode = ?, crowd_saver_mode = ?, visibility = ?, share_access_token = ?,
        registration_locked = ?, registration_deadline = ?, registration_lock_on_max = ?, registration_cap_basis = ?,
        registration_form_json = ?, ui_theme = ?, card_theme = ?
      WHERE id = ?
    `,
      [
        nextCode,
        b.name !== undefined ? String(b.name).trim() || t.name : t.name,
        b.sport !== undefined ? String(b.sport).toLowerCase() : t.sport,
        b.status || t.status,
        b.date_time !== undefined ? String(b.date_time) : t.date_time,
        b.auction_date_time !== undefined ? String(b.auction_date_time) : t.auction_date_time || '',
        b.venue !== undefined ? String(b.venue) : t.venue,
        b.currency_symbol !== undefined ? String(b.currency_symbol) : t.currency_symbol,
        b.max_teams !== undefined ? Math.max(2, Number(b.max_teams)) : t.max_teams,
        b.max_players !== undefined ? Math.max(2, Number(b.max_players)) : t.max_players,
        b.budget_per_team !== undefined ? Math.max(100, Number(b.budget_per_team)) : t.budget_per_team,
        b.base_bid !== undefined ? Math.max(50, Number(b.base_bid)) : t.base_bid,
        b.bid_increment !== undefined ? Math.max(50, Number(b.bid_increment)) : t.bid_increment,
        incRulesJson,
        setsJson,
        setBasePricesJson,
        minSquad,
        maxSquad,
        b.logo_url !== undefined ? resolveUpdatedImageUrl(b.logo_url, t.logo_url, sanitizeImageUrl) : t.logo_url,
        b.banner_url !== undefined ? resolveUpdatedImageUrl(b.banner_url, t.banner_url, sanitizeImageUrl) : t.banner_url,
        b.payment_required !== undefined ? (b.payment_required ? 1 : 0) : t.payment_required,
        b.registration_fee !== undefined ? Math.max(0, Number(b.registration_fee)) : t.registration_fee,
        b.upi_id !== undefined ? String(b.upi_id) : t.upi_id,
        b.upi_payee_name !== undefined ? String(b.upi_payee_name) : t.upi_payee_name,
        b.upi_phone !== undefined ? String(b.upi_phone) : t.upi_phone,
        b.upi_qr_url !== undefined ? resolveUpdatedImageUrl(b.upi_qr_url, t.upi_qr_url, sanitizeImageUrl) : t.upi_qr_url,
        b.auctioneer_name !== undefined ? String(b.auctioneer_name) : t.auctioneer_name,
        b.auctioneer_image_url !== undefined
          ? resolveUpdatedImageUrl(b.auctioneer_image_url, t.auctioneer_image_url, sanitizeImageUrl)
          : t.auctioneer_image_url,
        sponsorsJson,
        sponsorConfigJson,
        b.prize_pool !== undefined ? String(b.prize_pool) : t.prize_pool,
        b.match_format !== undefined ? String(b.match_format) : t.match_format,
        b.helpline !== undefined ? String(b.helpline) : t.helpline,
        nextAvailMode,
        nextShotClock,
        nextPaddleMode,
        nextCrowdSaverMode,
        nextVisibility,
        nextShareToken,
        nextRegLocked,
        nextRegDeadline,
        nextRegLockOnMax,
        nextRegCapBasis,
        nextRegFormJson,
        nextUiTheme,
        nextCardTheme,
        t.id,
      ]
    );

    // Sync unsold default-priced players with the updated Minimum Bid / Set Base Prices
    const nextBaseBid = b.base_bid !== undefined ? Math.max(50, Number(b.base_bid)) : t.base_bid;
    let nextSetMap = {};
    try {
      nextSetMap = JSON.parse(setBasePricesJson || '{}') || {};
    } catch {
      nextSetMap = {};
    }
    if (b.reset_custom_base_prices) {
      await execute(
        "UPDATE players SET has_custom_base_price = 0, base_price = ? WHERE tournament_id = ? AND auction_status != 'SOLD'",
        [nextBaseBid, t.id]
      );
    } else {
      await execute(
        "UPDATE players SET base_price = ? WHERE tournament_id = ? AND has_custom_base_price = 0 AND auction_status != 'SOLD'",
        [nextBaseBid, t.id]
      );
    }
    for (const [sName, sPrice] of Object.entries(nextSetMap)) {
      const numPrice = Number(sPrice);
      if (Number.isFinite(numPrice) && numPrice >= 50) {
        await execute(
          "UPDATE players SET base_price = ? WHERE tournament_id = ? AND has_custom_base_price = 0 AND auction_status != 'SOLD' AND auction_set = ?",
          [Math.floor(numPrice), t.id, sName]
        );
      }
    }

    const codeNote = nextCode !== t.code ? ` (Code changed ${t.code} -> ${nextCode})` : '';
    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'UPDATE_TOURNAMENT',
      details: `Updated tournament info & rules (Visibility: ${nextVisibility})${codeNote}`,
    });
    await emitSnapshot(nextCode);
    res.json(await getTournamentSnapshot(nextCode, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/regenerate-share-link', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    const nextToken = generateInviteToken();
    await execute('UPDATE tournaments SET share_access_token = ? WHERE id = ?', [nextToken, t.id]);
    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'ROTATE_SHARE_LINK',
      details: 'Rotated shareable viewer access key',
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.delete('/tournaments/:code/audit-logs', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    await execute('DELETE FROM audit_logs WHERE tournament_id = ?', [t.id]);
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.delete('/tournaments/:code', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await isCreatorOrSuperAdmin(t, req))) {
      return res.status(403).json({ error: 'Only the tournament creator can delete this tournament.' });
    }
    await execute('DELETE FROM tournaments WHERE id = ?', [t.id]);
    invalidateTournamentCaches();
    res.json({ ok: true });
  });

  // ---------------- ORGANISING PANEL & INVITE LINK ----------------
  router.post('/tournaments/:code/panel/join', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    const user = extractBearerUser(req);
    if (!user) return res.status(401).json({ error: 'Please sign in with OTP to join the organising panel.' });

    const { inviteToken } = req.body || {};
    if (!inviteToken || String(inviteToken) !== String(t.panel_invite_token)) {
      return res.status(403).json({ error: 'Invalid or expired organising panel invite link.' });
    }

    const cleanPhone = normalizePhone(user.phone);
    const existing = await queryOne(
      'SELECT id FROM tournament_organizers WHERE tournament_id = ? AND (user_id = ? OR phone = ?)',
      [t.id, user.id, cleanPhone]
    );

    if (!existing) {
      await execute(
        "INSERT INTO tournament_organizers (tournament_id, user_id, name, phone, email, role) VALUES (?, ?, ?, ?, ?, 'PANEL')",
        [t.id, user.id, user.name, cleanPhone, normalizeEmail(user.email)]
      );
    } else {
      await execute('UPDATE tournament_organizers SET user_id = ? WHERE id = ?', [user.id, existing.id]);
    }

    res.json({
      ok: true,
      snapshot: await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }),
    });
  });

  router.post('/tournaments/:code/panel/members', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await isCreatorOrSuperAdmin(t, req))) {
      return res.status(403).json({ error: 'Only the tournament organiser can add permitted panel users.' });
    }
    const user = req._authUser || extractBearerUser(req);

    const { name, phone, email } = req.body || {};
    const cleanPhone = normalizePhone(phone);
    const cleanName = String(name || '').trim();
    const cleanEmail = normalizeEmail(email);
    if (!cleanName || !cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Co-organiser name and verified email address are required (or use the Panel Invite Link).' });
    }

    const existing = await queryOne(
      'SELECT id FROM tournament_organizers WHERE tournament_id = ? AND LOWER(email) = LOWER(?)',
      [t.id, cleanEmail]
    );
    if (existing) {
      return res.status(409).json({ error: 'This email address is already in the organising panel.' });
    }

    const matchedUser = await queryOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [cleanEmail]);
    await execute(
      "INSERT INTO tournament_organizers (tournament_id, user_id, name, phone, email, role) VALUES (?, ?, ?, ?, ?, 'PANEL')",
      [t.id, matchedUser ? matchedUser.id : null, cleanName, cleanPhone, cleanEmail]
    );

    await recordAuditLog({
      tournamentId: t.id,
      user,
      action: 'ADD_PANEL_MEMBER',
      details: `Added co-organiser ${cleanName} (${cleanEmail})`,
    });
    res.status(201).json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.delete('/tournaments/:code/panel/members/:memberId', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await isCreatorOrSuperAdmin(t, req))) {
      return res.status(403).json({ error: 'Only the tournament creator can remove panel members.' });
    }
    const member = await queryOne('SELECT * FROM tournament_organizers WHERE id = ? AND tournament_id = ?', [
      req.params.memberId,
      t.id,
    ]);
    if (!member) return res.status(404).json({ error: 'Panel member not found.' });
    if (member.role === 'CREATOR') {
      return res.status(400).json({ error: 'Cannot remove the tournament creator.' });
    }
    await execute('DELETE FROM tournament_organizers WHERE id = ?', [member.id]);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/panel/regenerate-invite', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await isCreatorOrSuperAdmin(t, req))) {
      return res.status(403).json({ error: 'Only the creator can rotate the invite link.' });
    }
    const nextToken = generateInviteToken();
    await execute('UPDATE tournaments SET panel_invite_token = ? WHERE id = ?', [nextToken, t.id]);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  // ---------------- TEAMS MODULE (ADD / EDIT / DELETE) ----------------
  router.post('/tournaments/:code/teams', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    const countRow = await queryOne('SELECT COUNT(*) AS c FROM teams WHERE tournament_id = ?', [t.id]);
    const currentCount = Number(countRow?.c || 0);
    if (currentCount >= Number(t.max_teams || 12)) {
      return res.status(400).json({ error: `Maximum number of teams (${t.max_teams}) reached.` });
    }

    const b = req.body || {};
    const nameCheck = validateTeamName(b.name);
    if (!nameCheck.ok) return res.status(400).json({ error: nameCheck.error });
    const name = nameCheck.name;
    const shortName = String(b.short_name || name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3)).toUpperCase();
    const budget = b.budget !== undefined && b.budget !== '' ? Math.max(0, Number(b.budget)) : t.budget_per_team;

    const paddleToken = generateInviteToken();
    await execute(
      `
      INSERT INTO teams (
        tournament_id, name, short_name, color, logo_url,
        owner_name, owner_image_url, co_owner_name, co_owner_image_url,
        sponsor_name, sponsor_logo_url, icon_name, icon_image_url, icon_role, paddle_token, budget
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        t.id,
        name,
        shortName,
        String(b.color || '#eab308'),
        sanitizeImageUrl(b.logo_url || ''),
        String(b.owner_name || ''),
        sanitizeImageUrl(b.owner_image_url || ''),
        String(b.co_owner_name || ''),
        sanitizeImageUrl(b.co_owner_image_url || ''),
        String(b.sponsor_name || ''),
        sanitizeImageUrl(b.sponsor_logo_url || ''),
        String(b.icon_name || ''),
        sanitizeImageUrl(b.icon_image_url || ''),
        String(b.icon_role || ''),
        paddleToken,
        budget,
      ]
    );

    await recordAuditLog({ tournamentId: t.id, user: req._authUser, action: 'ADD_TEAM', details: `Added team ${name}` });
    await emitSnapshot(t.code);
    res.status(201).json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.patch('/tournaments/:code/teams/:teamId', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    const team = await queryOne('SELECT * FROM teams WHERE id = ? AND tournament_id = ?', [req.params.teamId, t.id]);
    if (!team) return res.status(404).json({ error: 'Team not found.' });

    const b = req.body || {};
    let nextTeamName = team.name;
    if (b.name !== undefined) {
      const nameCheck = validateTeamName(b.name);
      if (!nameCheck.ok) return res.status(400).json({ error: nameCheck.error });
      nextTeamName = nameCheck.name;
    }
    const nextPaddleToken = b.rotate_paddle_token ? generateInviteToken() : team.paddle_token || generateInviteToken();
    await execute(
      `
      UPDATE teams SET
        name = ?, short_name = ?, color = ?, logo_url = ?,
        owner_name = ?, owner_image_url = ?, co_owner_name = ?, co_owner_image_url = ?,
        sponsor_name = ?, sponsor_logo_url = ?, icon_name = ?, icon_image_url = ?, icon_role = ?, paddle_token = ?, budget = ?
      WHERE id = ?
    `,
      [
        nextTeamName,
        b.short_name !== undefined ? String(b.short_name).toUpperCase() : team.short_name,
        b.color !== undefined ? String(b.color) : team.color,
        b.logo_url !== undefined ? resolveUpdatedImageUrl(b.logo_url, team.logo_url, sanitizeImageUrl) : team.logo_url,
        b.owner_name !== undefined ? String(b.owner_name) : team.owner_name,
        b.owner_image_url !== undefined
          ? resolveUpdatedImageUrl(b.owner_image_url, team.owner_image_url, sanitizeImageUrl)
          : team.owner_image_url,
        b.co_owner_name !== undefined ? String(b.co_owner_name) : team.co_owner_name,
        b.co_owner_image_url !== undefined
          ? resolveUpdatedImageUrl(b.co_owner_image_url, team.co_owner_image_url, sanitizeImageUrl)
          : team.co_owner_image_url,
        b.sponsor_name !== undefined ? String(b.sponsor_name) : team.sponsor_name,
        b.sponsor_logo_url !== undefined
          ? resolveUpdatedImageUrl(b.sponsor_logo_url, team.sponsor_logo_url, sanitizeImageUrl)
          : team.sponsor_logo_url,
        b.icon_name !== undefined ? String(b.icon_name) : team.icon_name,
        b.icon_image_url !== undefined
          ? resolveUpdatedImageUrl(b.icon_image_url, team.icon_image_url, sanitizeImageUrl)
          : team.icon_image_url,
        b.icon_role !== undefined ? String(b.icon_role) : team.icon_role,
        nextPaddleToken,
        b.budget !== undefined ? Math.max(0, Number(b.budget)) : team.budget,
        team.id,
      ]
    );

    await recordAuditLog({ tournamentId: t.id, user: req._authUser, action: 'EDIT_TEAM', details: `Updated team ${b.name || team.name}` });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.delete('/tournaments/:code/teams/:teamId', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    const teamId = Number(req.params.teamId);
    const team = await queryOne('SELECT name FROM teams WHERE id = ? AND tournament_id = ?', [teamId, t.id]);
    await execute(
      "UPDATE players SET auction_status = 'YET_TO_CALL', sold_price = 0, sold_team_id = NULL, is_retained = 0 WHERE tournament_id = ? AND sold_team_id = ?",
      [t.id, teamId]
    );
    if (t.leading_team_id === teamId) {
      await execute('UPDATE tournaments SET leading_team_id = NULL, current_bid = 0 WHERE id = ?', [t.id]);
    }
    await execute('DELETE FROM teams WHERE id = ? AND tournament_id = ?', [teamId, t.id]);
    await recordAuditLog({ tournamentId: t.id, user: req._authUser, action: 'DELETE_TEAM', details: `Deleted team ${team?.name || teamId}` });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  // ---------------- DIGITAL TEAM PADDLE (PRIVATE TOKEN PER TEAM) ----------------
  router.get('/tournaments/:code/teams/:teamId/paddle', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    const token = String(req.query.token || '').trim();
    const teamRow = await queryOne('SELECT * FROM teams WHERE id = ? AND tournament_id = ?', [req.params.teamId, t.id]);
    if (!teamRow || !teamRow.paddle_token || token !== teamRow.paddle_token) {
      return res.status(403).json({ error: 'Invalid or missing team paddle link token.' });
    }
    const snap = await getTournamentSnapshot(t.code, { includeOrganizerPrivate: false });
    const team = snap.teams.find((tm) => tm.id === teamRow.id);
    res.json({
      ...snap,
      team,
    });
  });

  router.post('/tournaments/:code/teams/:teamId/paddle-raise', paddleRaiseLimiter, async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!requireAuctionApproved(t, res)) return;
    const { paddleToken } = req.body || {};
    const teamRow = await queryOne('SELECT * FROM teams WHERE id = ? AND tournament_id = ?', [req.params.teamId, t.id]);
    if (!teamRow || !teamRow.paddle_token || String(paddleToken || '') !== teamRow.paddle_token) {
      return res.status(403).json({ error: 'Invalid team paddle token.' });
    }
    if (!t.paddle_mode) {
      return res.status(400).json({ error: 'Digital Team Paddle mode is not enabled by the organiser.' });
    }
    if (!t.active_player_id) {
      return res.status(400).json({ error: 'No player is currently on stage.' });
    }
    const snap = await getTournamentSnapshot(t.code, { includeOrganizerPrivate: false });
    const team = snap.teams.find((tm) => tm.id === teamRow.id);
    const nextBid = computeNextBidAmount(snap.tournament, snap.activePlayer);
    if (snap.tournament.leading_team_id === teamRow.id) {
      return res.status(400).json({ error: 'Your team is already the highest bidder.' });
    }
    if (team.isSquadFull) {
      return res.status(400).json({ error: 'Your squad is already full.' });
    }
    if (nextBid > team.maxAllowedBid) {
      return res.status(400).json({ error: `Max allowed bid is ${team.maxAllowedBid}.` });
    }

    let reqs = [];
    try {
      reqs = JSON.parse(t.paddle_requests_json || '[]');
      if (!Array.isArray(reqs)) reqs = [];
    } catch {
      reqs = [];
    }
    reqs = reqs.filter((r) => Number(r.playerId) === Number(t.active_player_id) && Number(r.teamId) !== teamRow.id);
    reqs.unshift({
      teamId: teamRow.id,
      teamName: teamRow.name,
      teamShort: teamRow.short_name,
      teamColor: teamRow.color,
      playerId: t.active_player_id,
      suggestedAmount: nextBid,
      requestedAt: Date.now(),
    });
    await execute('UPDATE tournaments SET paddle_requests_json = ? WHERE id = ?', [JSON.stringify(reqs.slice(0, 12)), t.id]);
    await emitSnapshot(t.code);
    res.json({ ok: true, paddle_requests: reqs });
  });

  // Public Player Registration Status Lookup by Phone Number
  router.get('/tournaments/:code/players/lookup', registerPlayerLimiter, async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireViewerAccess(t, req, res))) return;

    const cleanInput = normalizePhone(req.query.phone || '');
    if (!cleanInput || cleanInput.length < 7) {
      return res.status(400).json({ error: 'Enter at least 7 digits of your registered phone number.' });
    }
    const last10 = cleanInput.slice(-10);

    const rows = await queryAll(
      `
      SELECT p.id, p.lot_number, p.player_code, p.name, p.phone, p.place, p.category,
             p.jersey_size, p.jersey_name, p.jersey_number, p.photo_url, p.photo_hash,
             p.payment_status, p.approval_status, p.auction_status, p.auction_set,
             p.base_price, p.sold_price, p.is_retained, tm.name AS sold_team_name
      FROM players p
      LEFT JOIN teams tm ON tm.id = p.sold_team_id
      WHERE p.tournament_id = ?
      ORDER BY p.lot_number ASC, p.id ASC
    `,
      [t.id]
    );

    const matched = rows
      .filter((r) => {
        const rp = normalizePhone(r.phone || '');
        return rp && (rp === cleanInput || (last10.length >= 10 && rp.slice(-10) === last10));
      })
      .map((p) => ({
        id: p.id,
        lot_number: p.lot_number,
        player_code: p.player_code,
        name: p.name,
        category: p.category,
        place: p.place,
        jersey_size: p.jersey_size,
        jersey_name: p.jersey_name,
        jersey_number: p.jersey_number,
        photo_url:
          String(p.photo_url || '').startsWith('data:')
            ? buildMediaUrl({
                kind: 'player',
                tournamentId: t.id,
                recordId: p.id,
                field: 'photo',
                digest: p.photo_hash,
                rawUrl: p.photo_url,
              })
            : p.photo_url || '',
        payment_status: p.payment_status,
        approval_status: p.approval_status,
        auction_status: p.auction_status,
        auction_set: p.auction_set,
        base_price: p.base_price,
        sold_price: p.sold_price,
        sold_team_name: p.sold_team_name || null,
        is_retained: Boolean(p.is_retained),
      }));

    res.json({ players: matched });
  });

  // Storage Cleanup (Clear Payment Proofs or Archive Player Photos)
  async function runTournamentMediaCleanup(t, actorUser, mode) {
    const cleanMode = String(mode || '').toUpperCase();
    if (cleanMode !== 'PAYMENT_PROOFS' && cleanMode !== 'ARCHIVE_MEDIA') {
      throw new Error('Cleanup mode must be PAYMENT_PROOFS or ARCHIVE_MEDIA.');
    }

    if (cleanMode === 'PAYMENT_PROOFS') {
      const targetRow = await queryOne(
        "SELECT COUNT(*) AS c FROM players WHERE tournament_id = ? AND payment_screenshot_url != ''",
        [t.id]
      );
      await execute(
        "UPDATE players SET payment_screenshot_url = '', payment_hash = '' WHERE tournament_id = ?",
        [t.id]
      );
      const cleared = Number(targetRow?.c || 0);
      await recordAuditLog({
        tournamentId: t.id,
        user: actorUser,
        action: 'CLEANUP_PAYMENT_PROOFS',
        details: `Cleared ${cleared} player payment screenshot(s) to free DB storage`,
      });
      await emitSnapshot(t.code);
      return { mode: cleanMode, clearedCount: cleared };
    }

    const playersRows = await queryAll('SELECT id, name FROM players WHERE tournament_id = ?', [t.id]);
    let archived = 0;
    for (const p of playersRows) {
      const avatar = makeDefaultAvatarSvg(p.name || 'Player');
      await execute(
        "UPDATE players SET photo_url = ?, photo_hash = ?, payment_screenshot_url = '', payment_hash = '' WHERE id = ?",
        [avatar, mediaDigest(avatar), p.id]
      );
      archived += 1;
    }
    await recordAuditLog({
      tournamentId: t.id,
      user: actorUser,
      action: 'ARCHIVE_TOURNAMENT_MEDIA',
      details: `Archived photos & payment screenshots for ${archived} player(s) to free DB storage`,
    });
    await emitSnapshot(t.code);
    return { mode: cleanMode, clearedCount: archived };
  }

  router.post('/tournaments/:code/storage/cleanup', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    try {
      const result = await runTournamentMediaCleanup(t, req._authUser, req.body?.mode);
      const snap = await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true });
      res.json({ ok: true, ...result, ...snap });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Full Tournament Backup JSON Download
  router.get('/tournaments/:code/backup', async (req, res) => {
    const t = await requireTournament(req, res, { includeMedia: true });
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    const [organizers, teams, players, bids, auditLogs] = await Promise.all([
      queryAll('SELECT * FROM tournament_organizers WHERE tournament_id = ? ORDER BY id ASC', [t.id]),
      queryAll('SELECT * FROM teams WHERE tournament_id = ? ORDER BY id ASC', [t.id]),
      queryAll('SELECT * FROM players WHERE tournament_id = ? ORDER BY lot_number ASC, id ASC', [t.id]),
      queryAll('SELECT * FROM bids WHERE tournament_id = ? ORDER BY id ASC', [t.id]),
      queryAll('SELECT * FROM audit_logs WHERE tournament_id = ? ORDER BY id DESC', [t.id]),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      platform: 'LELOM',
      version: 1,
      tournament: t,
      organizers,
      teams,
      players,
      bids,
      auditLogs,
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${t.code}-backup.json"`);
    res.send(JSON.stringify(payload, null, 2));
  });

  // ---------------- PLAYERS MODULE (PUBLIC REGISTRATION + ORGANISER CRUD/APPROVAL) ----------------
  router.post('/tournaments/:code/players/register', registerPlayerLimiter, async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireViewerAccess(t, req, res))) return;
    if (!requireRegistrationApproved(t, res)) return;

    const b = req.body || {};
    const validation = validatePlayerRegistrationSubmission(t.registration_form_json, b, {
      sanitizeImageUrl,
      normalizePhone,
    });
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const {
      photoUrl: rawPhotoUrl,
      name,
      phone,
      place,
      category,
      jerseySize,
      jerseyName,
      jerseyNumber,
    } = validation.values;
    const photoUrl = rawPhotoUrl || makeDefaultAvatarSvg(name);
    const paymentScreenshotUrl = sanitizeImageUrl(b.payment_screenshot_url || '');

    if (t.payment_required && !paymentScreenshotUrl) {
      return res.status(400).json({ error: 'Payment screenshot is required for this tournament.' });
    }

    const [activeRow, approvedRow] = await Promise.all([
      queryOne("SELECT COUNT(*) AS c FROM players WHERE tournament_id = ? AND approval_status != 'REJECTED'", [t.id]),
      queryOne("SELECT COUNT(*) AS c FROM players WHERE tournament_id = ? AND approval_status = 'APPROVED'", [t.id]),
    ]);
    const activeCount = Number(activeRow?.c || 0);
    const approvedCount = Number(approvedRow?.c || 0);
    const regStatus = evaluateRegistrationStatus(t, { activeCount, approvedCount });
    if (!regStatus.isOpen) {
      const codeStatus = regStatus.reason === 'MANUAL' || regStatus.reason === 'DEADLINE' ? 403 : 400;
      return res.status(codeStatus).json({ error: regStatus.message, registrationStatus: regStatus });
    }

    const maxLotRow = await queryOne('SELECT COALESCE(MAX(lot_number), 0) AS max_lot FROM players WHERE tournament_id = ?', [
      t.id,
    ]);
    const lotNumber = Number(maxLotRow?.max_lot || 0) + 1;
    const playerCode = `${t.sport.slice(0, 2).toUpperCase()}-${String(lotNumber).padStart(3, '0')}`;
    const paymentStatus = paymentScreenshotUrl ? 'SUBMITTED' : t.payment_required ? 'SUBMITTED' : 'OPTIONAL_SKIPPED';
    const customFieldsJson = JSON.stringify(validation.customFields || {});

    const auctionSetReg = String(b.auction_set || '');
    const defaultRegBasePrice = getSetBasePrice(t, auctionSetReg, t.base_bid);
    const inserted = await insertRow(
      `
      INSERT INTO players (
        tournament_id, lot_number, player_code, name, phone, place, category,
        jersey_size, jersey_name, jersey_number, photo_url, photo_hash, payment_screenshot_url, payment_hash,
        payment_status, approval_status, auction_status, auction_set, base_price, has_custom_base_price, custom_fields_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 'YET_TO_CALL', ?, ?, 0, ?)
    `,
      [
        t.id,
        lotNumber,
        playerCode,
        name.toUpperCase(),
        phone,
        place.toUpperCase(),
        category,
        jerseySize,
        jerseyName.toUpperCase(),
        jerseyNumber,
        photoUrl,
        mediaDigest(photoUrl),
        paymentScreenshotUrl,
        mediaDigest(paymentScreenshotUrl),
        paymentStatus,
        auctionSetReg,
        defaultRegBasePrice,
        customFieldsJson,
      ]
    );

    await emitSnapshot(t.code);
    res.status(201).json({
      id: Number(inserted.lastInsertRowid),
      name: name.toUpperCase(),
      approval_status: 'PENDING',
      message: 'Player registration submitted! Awaiting organiser approval.',
    });
  });

  // Organiser direct add (immediately APPROVED)
  router.post('/tournaments/:code/players', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    if (!requireRegistrationApproved(t, res)) return;

    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Player name is required.' });
    const regConfig = normalizeRegistrationFormConfig(t.registration_form_json);
    const sanitizedPhoto = sanitizeImageUrl(b.photo_url || '');
    if (!sanitizedPhoto && regConfig.standardFields?.photo_url?.required !== false) {
      return res.status(400).json({ error: 'Player image is required.' });
    }
    const finalPhoto = sanitizedPhoto || makeDefaultAvatarSvg(name);

    const maxLotRow = await queryOne('SELECT COALESCE(MAX(lot_number), 0) AS max_lot FROM players WHERE tournament_id = ?', [
      t.id,
    ]);
    const lotNumber = b.lot_number ? Number(b.lot_number) : Number(maxLotRow?.max_lot || 0) + 1;
    const playerCode = String(b.player_code || `${t.sport.slice(0, 2).toUpperCase()}-${String(lotNumber).padStart(3, '0')}`);
    const auctionSet = String(b.auction_set || '');
    const defaultPrice = getSetBasePrice(t, auctionSet, t.base_bid);
    const hasCustomBasePrice =
      b.base_price !== undefined && b.base_price !== '' && b.base_price !== null && Number(b.base_price) >= 50 ? 1 : 0;
    const basePrice = hasCustomBasePrice ? Math.floor(Number(b.base_price)) : defaultPrice;
    const customFieldsJson = JSON.stringify(sanitizeCustomFieldValues(b.custom_fields));

    const defaultJerseySize = regConfig.standardFields?.jersey_size?.sizeMode === 'NUMERIC' ? '40' : 'M';
    await execute(
      `
      INSERT INTO players (
        tournament_id, lot_number, player_code, name, phone, place, category,
        jersey_size, jersey_name, jersey_number, photo_url, photo_hash, payment_status,
        approval_status, auction_status, auction_set, base_price, has_custom_base_price, stats_text, custom_fields_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ORGANISER_ADDED', 'APPROVED', 'YET_TO_CALL', ?, ?, ?, ?, ?)
    `,
      [
        t.id,
        lotNumber,
        playerCode,
        name.toUpperCase(),
        normalizePhone(b.phone || ''),
        String(b.place || '').toUpperCase(),
        String(b.category || 'ALLROUNDER').toUpperCase(),
        String(b.jersey_size || defaultJerseySize),
        String(b.jersey_name || '').toUpperCase(),
        String(b.jersey_number || ''),
        finalPhoto,
        mediaDigest(finalPhoto),
        auctionSet,
        basePrice,
        hasCustomBasePrice,
        String(b.stats_text || ''),
        customFieldsJson,
      ]
    );

    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'ADD_PLAYER',
      details: `Added #${lotNumber} ${name.toUpperCase()}`,
    });
    await emitSnapshot(t.code);
    res.status(201).json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  // Bulk import approved players (CSV / Excel)
  router.post('/tournaments/:code/players/bulk', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    if (!requireRegistrationApproved(t, res)) return;

    const list = Array.isArray(req.body?.players) ? req.body.players : [];
    if (list.length === 0) return res.status(400).json({ error: 'No players provided for import.' });
    if (list.length > 500) return res.status(400).json({ error: 'Maximum 500 players per bulk import.' });

    const maxLotRow = await queryOne('SELECT COALESCE(MAX(lot_number), 0) AS max_lot FROM players WHERE tournament_id = ?', [
      t.id,
    ]);
    let nextLot = Number(maxLotRow?.max_lot || 0) + 1;
    let importedCount = 0;

    for (const row of list) {
      const name = String(row?.name || '').trim();
      if (!name) continue;
      const lotNumber = row?.lot_number && Number(row.lot_number) >= 1 ? Math.floor(Number(row.lot_number)) : nextLot++;
      if (lotNumber >= nextLot) nextLot = lotNumber + 1;
      const playerCode = `${t.sport.slice(0, 2).toUpperCase()}-${String(lotNumber).padStart(3, '0')}`;
      const auctionSet = String(row?.auction_set || '').trim();
      const setFallback = getSetBasePrice(t, auctionSet, t.base_bid);
      const hasCustomBase = Boolean(row?.base_price && Number(row.base_price) >= 50);
      const basePrice = hasCustomBase ? Math.floor(Number(row.base_price)) : setFallback;
      const photoUrl = sanitizeImageUrl(row?.photo_url || '') || makeDefaultAvatarSvg(name);
      const regConfig = normalizeRegistrationFormConfig(t.registration_form_json);
      const fallbackSize = regConfig.standardFields?.jersey_size?.sizeMode === 'NUMERIC' ? '40' : 'M';
      const rawSize = String(row?.jersey_size || fallbackSize).trim();
      const jerseySize = VALID_JERSEY_SIZES.find((s) => s.toLowerCase() === rawSize.toLowerCase()) || fallbackSize;

      await execute(
        `
        INSERT INTO players (
          tournament_id, lot_number, player_code, name, phone, place, category,
          jersey_size, jersey_name, jersey_number, photo_url, photo_hash, payment_status,
          approval_status, auction_status, auction_set, base_price, has_custom_base_price, stats_text
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ORGANISER_ADDED', 'APPROVED', 'YET_TO_CALL', ?, ?, ?, ?)
      `,
        [
          t.id,
          lotNumber,
          playerCode,
          name.toUpperCase(),
          normalizePhone(row?.phone || ''),
          String(row?.place || '').trim().toUpperCase(),
          String(row?.category || 'ALLROUNDER').trim().toUpperCase(),
          jerseySize,
          String(row?.jersey_name || '').trim().toUpperCase(),
          String(row?.jersey_number || 'NIL').trim(),
          photoUrl,
          mediaDigest(photoUrl),
          auctionSet,
          basePrice,
          hasCustomBase ? 1 : 0,
          String(row?.stats_text || '').trim(),
        ]
      );
      importedCount += 1;
    }

    if (importedCount === 0) {
      return res.status(400).json({ error: 'No valid player rows found (Name column is required).' });
    }

    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'BULK_IMPORT',
      details: `Bulk imported ${importedCount} player(s)`,
    });
    await emitSnapshot(t.code);
    res.status(201).json({
      importedCount,
      ...(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true })),
    });
  });

  // Retain / Pre-assign player directly to a team before or during auction
  router.post('/tournaments/:code/players/:playerId/retain', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    const snap = await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true });
    const player = snap.players.find((p) => p.id === Number(req.params.playerId));
    if (!player) return res.status(404).json({ error: 'Player not found.' });
    if (player.auction_status === 'SOLD') {
      return res.status(400).json({ error: `${player.name} is already assigned/sold to ${player.sold_team_name || 'a team'}.` });
    }

    const team = snap.teams.find((tm) => tm.id === Number(req.body?.teamId));
    if (!team) return res.status(400).json({ error: 'Please select a valid team.' });
    if (team.isSquadFull) return res.status(400).json({ error: `${team.name} squad is already full.` });

    const amount = Math.max(0, Math.floor(Number(req.body?.amount ?? player.base_price ?? 0)));
    if (amount > team.remainingPurse) {
      return res.status(400).json({ error: `${team.name} only has ${team.remainingPurse} remaining in purse.` });
    }

    const rawRole = String(req.body?.assignedRole || 'RETAINED').trim().toUpperCase();
    const assignedRole = ['RETAINED', 'ICON', 'CAPTAIN', 'VC', 'OWNER'].includes(rawRole) ? rawRole : 'RETAINED';

    await execute(
      "UPDATE players SET approval_status = 'APPROVED', auction_status = 'SOLD', is_retained = 1, assigned_role = ?, sold_price = ?, sold_team_id = ?, sold_at = ? WHERE id = ?",
      [assignedRole, amount, team.id, new Date().toISOString(), player.id]
    );

    if (assignedRole === 'OWNER' || assignedRole === 'ICON') {
      const rawPlayerRow = await queryOne('SELECT photo_url FROM players WHERE id = ?', [player.id]);
      const rawPhoto = String(rawPlayerRow?.photo_url || '');
      if (assignedRole === 'OWNER') {
        await execute(
          "UPDATE teams SET owner_name = ?, owner_image_url = CASE WHEN ? != '' THEN ? ELSE owner_image_url END WHERE id = ?",
          [player.name, rawPhoto, rawPhoto, team.id]
        );
      } else {
        await execute(
          "UPDATE teams SET icon_name = ?, icon_role = ?, icon_image_url = CASE WHEN ? != '' THEN ? ELSE icon_image_url END WHERE id = ?",
          [player.name, player.category || 'ICON', rawPhoto, rawPhoto, team.id]
        );
      }
    }

    if (t.active_player_id === player.id) {
      const lastEvent = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'SOLD',
        playerId: player.id,
        playerName: player.name,
        playerCategory: player.category,
        lotNumber: player.lot_number,
        photoUrl: String(player.photo_url || '').startsWith('data:') ? '' : player.photo_url,
        teamId: team.id,
        teamName: team.name,
        teamShort: team.short_name,
        teamColor: team.color,
        teamLogo: String(team.logo_url || '').startsWith('data:') ? '' : team.logo_url,
        amount,
        assignedRole,
        timestamp: new Date().toISOString(),
      };
      await execute(
        'UPDATE tournaments SET active_player_id = NULL, current_bid = 0, leading_team_id = NULL, bid_deadline_at = NULL, paddle_requests_json = ?, last_event_json = ? WHERE id = ?',
        ['[]', JSON.stringify(lastEvent), t.id]
      );
    }

    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'RETAIN_PLAYER',
      details: `Retained #${player.lot_number} ${player.name} -> ${team.name} (${amount}) [${assignedRole}]`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.patch('/tournaments/:code/players/:playerId', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    const b = req.body || {};
    const incomingPhotoRaw = b.photo_url !== undefined ? String(b.photo_url || '').trim() : undefined;
    const isReplacingPhoto = incomingPhotoRaw !== undefined && !incomingPhotoRaw.startsWith('/api/media/');

    const p = await queryOne(
      isReplacingPhoto
        ? 'SELECT id, lot_number, name, phone, place, category, jersey_size, jersey_name, jersey_number, photo_url, photo_hash, auction_set, base_price, has_custom_base_price, payment_status, approval_status, auction_status, sold_team_id, is_retained, assigned_role, stats_text, custom_fields_json FROM players WHERE id = ? AND tournament_id = ?'
        : 'SELECT id, lot_number, name, phone, place, category, jersey_size, jersey_name, jersey_number, auction_set, base_price, has_custom_base_price, payment_status, approval_status, auction_status, sold_team_id, is_retained, assigned_role, stats_text, custom_fields_json FROM players WHERE id = ? AND tournament_id = ?',
      [req.params.playerId, t.id]
    );
    if (!p) return res.status(404).json({ error: 'Player not found.' });

    const nextApproval =
      b.approval_status && ['PENDING', 'APPROVED', 'REJECTED'].includes(String(b.approval_status).toUpperCase())
        ? String(b.approval_status).toUpperCase()
        : p.approval_status;

    const validPaymentStatuses = ['PAID', 'PENDING', 'SUBMITTED', 'WAIVED', 'ORGANISER_ADDED', 'OPTIONAL_SKIPPED'];
    const nextPaymentStatus =
      b.payment_status && validPaymentStatuses.includes(String(b.payment_status).toUpperCase())
        ? String(b.payment_status).toUpperCase()
        : p.payment_status;

    if (nextApproval !== 'APPROVED' && t.active_player_id === p.id) {
      await execute('UPDATE tournaments SET active_player_id = NULL, current_bid = 0, leading_team_id = NULL WHERE id = ?', [t.id]);
    }

    const lotNumber =
      b.lot_number !== undefined && Number(b.lot_number) >= 1
        ? Math.floor(Number(b.lot_number))
        : p.lot_number;

    const nextCustomFieldsJson =
      b.custom_fields !== undefined && typeof b.custom_fields === 'object'
        ? JSON.stringify(sanitizeCustomFieldValues(b.custom_fields))
        : p.custom_fields_json || '{}';

    const nextPhotoUrl = isReplacingPhoto
      ? resolveUpdatedImageUrl(b.photo_url, p.photo_url, sanitizeImageUrl)
      : undefined;

    const nextSet = b.auction_set !== undefined ? String(b.auction_set) : p.auction_set;
    const defaultPriceForSet = getSetBasePrice(t, nextSet, t.base_bid);
    let nextHasCustomBase = Number(p.has_custom_base_price) || 0;
    let nextBasePrice = p.base_price;
    if (b.base_price === '' || b.base_price === null) {
      nextHasCustomBase = 0;
      nextBasePrice = defaultPriceForSet;
    } else if (b.base_price !== undefined && Number.isFinite(Number(b.base_price))) {
      const incomingNum = Math.max(50, Math.floor(Number(b.base_price)));
      if (!nextHasCustomBase && incomingNum === Number(p.base_price)) {
        nextBasePrice = defaultPriceForSet;
      } else {
        nextHasCustomBase = 1;
        nextBasePrice = incomingNum;
      }
    } else if (!nextHasCustomBase) {
      nextBasePrice = defaultPriceForSet;
    }

    const validEditRoles = ['', 'RETAINED', 'ICON', 'CAPTAIN', 'VC', 'OWNER'];
    const rawAssignedRole = b.assigned_role !== undefined ? String(b.assigned_role || '').trim().toUpperCase() : undefined;
    const nextAssignedRole =
      rawAssignedRole !== undefined && validEditRoles.includes(rawAssignedRole) ? rawAssignedRole : p.assigned_role || '';
    const nextIsRetained = nextAssignedRole ? 1 : Number(p.is_retained || 0);
    const nextPlayerName = b.name !== undefined ? String(b.name).trim().toUpperCase() || p.name : p.name;
    const nextCategory = b.category !== undefined ? String(b.category).toUpperCase() : p.category;

    if (isReplacingPhoto) {
      await execute(
        `
        UPDATE players SET
          lot_number = ?, name = ?, phone = ?, place = ?, category = ?,
          jersey_size = ?, jersey_name = ?, jersey_number = ?, photo_url = ?, photo_hash = ?,
          auction_set = ?, base_price = ?, has_custom_base_price = ?, payment_status = ?, approval_status = ?, is_retained = ?, assigned_role = ?, stats_text = ?, custom_fields_json = ?
        WHERE id = ?
      `,
        [
          lotNumber,
          nextPlayerName,
          b.phone !== undefined ? normalizePhone(b.phone) : p.phone,
          b.place !== undefined ? String(b.place).toUpperCase() : p.place,
          nextCategory,
          b.jersey_size !== undefined ? String(b.jersey_size) : p.jersey_size,
          b.jersey_name !== undefined ? String(b.jersey_name).toUpperCase() : p.jersey_name,
          b.jersey_number !== undefined ? String(b.jersey_number) : p.jersey_number,
          nextPhotoUrl,
          mediaDigest(nextPhotoUrl),
          nextSet,
          nextBasePrice,
          nextHasCustomBase,
          nextPaymentStatus,
          nextApproval,
          nextIsRetained,
          nextAssignedRole,
          b.stats_text !== undefined ? String(b.stats_text) : p.stats_text,
          nextCustomFieldsJson,
          p.id,
        ]
      );
    } else {
      await execute(
        `
        UPDATE players SET
          lot_number = ?, name = ?, phone = ?, place = ?, category = ?,
          jersey_size = ?, jersey_name = ?, jersey_number = ?,
          auction_set = ?, base_price = ?, has_custom_base_price = ?, payment_status = ?, approval_status = ?, is_retained = ?, assigned_role = ?, stats_text = ?, custom_fields_json = ?
        WHERE id = ?
      `,
        [
          lotNumber,
          nextPlayerName,
          b.phone !== undefined ? normalizePhone(b.phone) : p.phone,
          b.place !== undefined ? String(b.place).toUpperCase() : p.place,
          nextCategory,
          b.jersey_size !== undefined ? String(b.jersey_size) : p.jersey_size,
          b.jersey_name !== undefined ? String(b.jersey_name).toUpperCase() : p.jersey_name,
          b.jersey_number !== undefined ? String(b.jersey_number) : p.jersey_number,
          nextSet,
          nextBasePrice,
          nextHasCustomBase,
          nextPaymentStatus,
          nextApproval,
          nextIsRetained,
          nextAssignedRole,
          b.stats_text !== undefined ? String(b.stats_text) : p.stats_text,
          nextCustomFieldsJson,
          p.id,
        ]
      );
    }

    if (p.sold_team_id && nextAssignedRole !== (p.assigned_role || '') && (nextAssignedRole === 'OWNER' || nextAssignedRole === 'ICON')) {
      const photoRow = isReplacingPhoto
        ? { photo_url: nextPhotoUrl }
        : await queryOne('SELECT photo_url FROM players WHERE id = ?', [p.id]);
      const rawPhoto = String(photoRow?.photo_url || '');
      if (nextAssignedRole === 'OWNER') {
        await execute(
          "UPDATE teams SET owner_name = ?, owner_image_url = CASE WHEN ? != '' THEN ? ELSE owner_image_url END WHERE id = ?",
          [nextPlayerName, rawPhoto, rawPhoto, p.sold_team_id]
        );
      } else {
        await execute(
          "UPDATE teams SET icon_name = ?, icon_role = ?, icon_image_url = CASE WHEN ? != '' THEN ? ELSE icon_image_url END WHERE id = ?",
          [nextPlayerName, nextCategory || 'ICON', rawPhoto, rawPhoto, p.sold_team_id]
        );
      }
    }

    const actionType =
      b.payment_status && nextPaymentStatus !== p.payment_status
        ? nextPaymentStatus === 'PAID'
          ? 'MARK_PAYMENT_PAID'
          : 'MARK_PAYMENT_PENDING'
        : b.approval_status && nextApproval !== p.approval_status
        ? nextApproval === 'APPROVED'
          ? 'APPROVE_PLAYER'
          : 'REJECT_PLAYER'
        : 'EDIT_PLAYER';
    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: actionType,
      details: `${actionType === 'APPROVE_PLAYER' ? 'Approved' : actionType === 'REJECT_PLAYER' ? 'Rejected' : 'Updated'} #${lotNumber} ${b.name || p.name}`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.delete('/tournaments/:code/players/:playerId', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    const playerId = Number(req.params.playerId);
    const p = await queryOne('SELECT name, lot_number FROM players WHERE id = ? AND tournament_id = ?', [playerId, t.id]);
    if (t.active_player_id === playerId) {
      await execute('UPDATE tournaments SET active_player_id = NULL, current_bid = 0, leading_team_id = NULL, bid_deadline_at = NULL WHERE id = ?', [t.id]);
    }
    await execute('DELETE FROM players WHERE id = ? AND tournament_id = ?', [playerId, t.id]);
    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'DELETE_PLAYER',
      details: `Deleted #${p?.lot_number || '?'} ${p?.name || playerId}`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  // ---------------- LIVE AUCTION CONTROLS (MANUAL, NEXT, DRAW, CONFETTI) ----------------
  router.post('/tournaments/:code/auction/select-player', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    if (!requireAuctionApproved(t, res)) return;

    const { playerId, mode, auctionSet = '' } = req.body || {};
    const upperMode = String(mode || t.avail_mode || 'NEXT').toUpperCase();
    let chosen = null;

    const selectPlayerCols = isPostgres
      ? `id, lot_number, name, category, auction_status, auction_set,
         CASE WHEN photo_url LIKE 'data:%' THEN '' ELSE photo_url END AS photo_url_raw,
         CASE WHEN photo_hash IS NOT NULL AND photo_hash != '' THEN photo_hash WHEN photo_url LIKE 'data:%' THEN SUBSTR(MD5(photo_url), 1, 12) ELSE '' END AS photo_hash`
      : `id, lot_number, name, category, auction_status, auction_set,
         CASE WHEN photo_url LIKE 'data:%' THEN '' ELSE photo_url END AS photo_url_raw,
         photo_hash`;

    if (playerId) {
      chosen = await queryOne(
        `SELECT ${selectPlayerCols} FROM players WHERE id = ? AND tournament_id = ? AND approval_status = 'APPROVED'`,
        [playerId, t.id]
      );
      if (!chosen) return res.status(404).json({ error: 'Approved player not found.' });
      if (chosen.auction_status === 'SOLD') {
        return res.status(400).json({ error: `${chosen.name} is already sold.` });
      }
      if (chosen.auction_status === 'UNSOLD') {
        await execute("UPDATE players SET auction_status = 'YET_TO_CALL' WHERE id = ?", [chosen.id]);
      }
    } else {
      const pool = auctionSet
        ? await queryAll(
            `SELECT ${selectPlayerCols} FROM players WHERE tournament_id = ? AND approval_status = 'APPROVED' AND auction_status = 'YET_TO_CALL' AND auction_set = ? ORDER BY lot_number ASC, id ASC`,
            [t.id, auctionSet]
          )
        : await queryAll(
            `SELECT ${selectPlayerCols} FROM players WHERE tournament_id = ? AND approval_status = 'APPROVED' AND auction_status = 'YET_TO_CALL' ORDER BY lot_number ASC, id ASC`,
            [t.id]
          );

      if (pool.length === 0) {
        return res.status(400).json({
          error: auctionSet
            ? `No pending approved players remaining in set "${auctionSet}".`
            : 'No pending approved players remaining in auction pool.',
        });
      }

      if (upperMode === 'RANDOM' || upperMode === 'DRAW' || upperMode === 'CONFETTI' || upperMode === 'TOSS') {
        chosen = pool[Math.floor(Math.random() * pool.length)];
      } else {
        chosen = pool[0];
      }
    }

    const revealPhotoUrl =
      chosen.photo_url_raw ||
      buildMediaUrl({
        kind: 'player',
        tournamentId: t.id,
        recordId: chosen.id,
        field: 'photo',
        digest: chosen.photo_hash,
      });

    const revealEvent = JSON.stringify({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'REVEAL',
      revealMode: upperMode,
      tournamentName: t.name,
      playerId: chosen.id,
      playerName: chosen.name,
      playerCategory: chosen.category,
      lotNumber: chosen.lot_number,
      photoUrl: revealPhotoUrl,
      timestamp: new Date().toISOString(),
    });

    const nextDeadline = computeNextDeadline(t);
    const drawnAtIso = new Date().toISOString();
    await execute('UPDATE players SET drawn_at = ? WHERE id = ?', [drawnAtIso, chosen.id]);
    await execute(
      `
      UPDATE tournaments
      SET active_player_id = ?, current_bid = 0, leading_team_id = NULL, status = 'LIVE', last_event_json = ?, bid_deadline_at = ?, paddle_requests_json = '[]'
      WHERE id = ?
    `,
      [chosen.id, revealEvent, nextDeadline, t.id]
    );

    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/auction/bid', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    if (!requireAuctionApproved(t, res)) return;

    const { teamId, amount } = req.body || {};
    const snap = await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true });
    const activePlayer = snap.activePlayer;
    const team = snap.teams.find((tm) => tm.id === Number(teamId));
    const proposedAmount = computeNextBidAmount(snap.tournament, activePlayer, amount);

    const check = validateBidAttempt({
      tournament: snap.tournament,
      activePlayer: activePlayer ? { ...activePlayer, status: activePlayer.auction_status } : null,
      team,
      teamFinancials: team,
      proposedAmount,
    });
    if (!check.ok) return res.status(400).json({ error: check.error });

    const nextDeadline = computeNextDeadline(t);
    await execute(
      "UPDATE tournaments SET current_bid = ?, leading_team_id = ?, status = 'LIVE', last_event_json = NULL, bid_deadline_at = ?, paddle_requests_json = ? WHERE id = ?",
      [proposedAmount, team.id, nextDeadline, '[]', t.id]
    );
    await execute('INSERT INTO bids (tournament_id, player_id, team_id, amount) VALUES (?, ?, ?, ?)', [
      t.id,
      activePlayer.id,
      team.id,
      proposedAmount,
    ]);

    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/auction/undo-bid', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    if (!t.active_player_id) return res.status(400).json({ error: 'No active player.' });

    const lastBid = await queryOne(
      'SELECT id FROM bids WHERE tournament_id = ? AND player_id = ? ORDER BY id DESC LIMIT 1',
      [t.id, t.active_player_id]
    );

    const nextDeadline = computeNextDeadline(t);
    if (!lastBid) {
      await execute('UPDATE tournaments SET current_bid = 0, leading_team_id = NULL, bid_deadline_at = ? WHERE id = ?', [
        nextDeadline,
        t.id,
      ]);
    } else {
      await execute('DELETE FROM bids WHERE id = ?', [lastBid.id]);
      const prevBid = await queryOne(
        'SELECT team_id, amount FROM bids WHERE tournament_id = ? AND player_id = ? ORDER BY id DESC LIMIT 1',
        [t.id, t.active_player_id]
      );
      await execute('UPDATE tournaments SET current_bid = ?, leading_team_id = ?, bid_deadline_at = ? WHERE id = ?', [
        prevBid ? prevBid.amount : 0,
        prevBid ? prevBid.team_id : null,
        nextDeadline,
        t.id,
      ]);
    }

    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'UNDO_BID',
      details: `Reverted last bid on player #${t.active_player_id}`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/auction/reset-lot', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    if (!t.active_player_id) return res.status(400).json({ error: 'No active player.' });

    await execute('DELETE FROM bids WHERE tournament_id = ? AND player_id = ?', [t.id, t.active_player_id]);
    await execute(
      "UPDATE tournaments SET current_bid = 0, leading_team_id = NULL, last_event_json = NULL, bid_deadline_at = ?, paddle_requests_json = '[]' WHERE id = ?",
      [computeNextDeadline(t), t.id]
    );
    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'RESET_LOT',
      details: `Reset all bids on active lot`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/auction/sold', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    if (!requireAuctionApproved(t, res)) return;

    const zeroAmount = Boolean(req.body?.zeroAmount);
    const rawRole = String(req.body?.assignedRole || '').trim().toUpperCase();
    const assignedRole = ['OWNER', 'ICON', 'CAPTAIN', 'VC', 'RETAINED'].includes(rawRole) ? rawRole : '';
    const requestedTeamId = req.body?.teamId ? Number(req.body.teamId) : Number(t.leading_team_id || 0);

    if (!t.active_player_id || !requestedTeamId || (!zeroAmount && !t.current_bid)) {
      return res.status(400).json({
        error: zeroAmount
          ? 'Select an active player and target team to sell at 0 amount.'
          : 'Need an active player and leading bid to mark SOLD.',
      });
    }

    const snap = await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true });
    const team = snap.teams.find((tm) => tm.id === requestedTeamId);
    if (!team) return res.status(400).json({ error: 'Invalid team.' });
    if (team.isSquadFull) {
      return res.status(400).json({ error: `${team.name} squad is already full.` });
    }

    const player = snap.players.find((p) => p.id === t.active_player_id);
    if (!player) return res.status(400).json({ error: 'Invalid player or team.' });

    const soldPrice = zeroAmount ? 0 : Math.max(0, Number(t.current_bid || 0));
    if (soldPrice > team.remainingPurse) {
      return res.status(400).json({ error: `${team.name} only has ${team.remainingPurse} remaining in purse.` });
    }

    await execute(
      "UPDATE players SET auction_status = 'SOLD', is_retained = ?, assigned_role = ?, sold_price = ?, sold_team_id = ?, sold_at = ? WHERE id = ?",
      [assignedRole ? 1 : 0, assignedRole, soldPrice, team.id, new Date().toISOString(), player.id]
    );

    if (zeroAmount) {
      await execute('DELETE FROM bids WHERE tournament_id = ? AND player_id = ?', [t.id, player.id]);
    }

    if (assignedRole === 'OWNER' || assignedRole === 'ICON') {
      const rawPlayerRow = await queryOne('SELECT photo_url FROM players WHERE id = ? AND tournament_id = ?', [player.id, t.id]);
      const rawPhoto = String(rawPlayerRow?.photo_url || '');
      if (assignedRole === 'OWNER') {
        await execute(
          "UPDATE teams SET owner_name = ?, owner_image_url = CASE WHEN ? != '' THEN ? ELSE owner_image_url END WHERE id = ?",
          [player.name, rawPhoto, rawPhoto, team.id]
        );
      } else {
        await execute(
          "UPDATE teams SET icon_name = ?, icon_role = ?, icon_image_url = CASE WHEN ? != '' THEN ? ELSE icon_image_url END WHERE id = ?",
          [player.name, player.category || 'ICON', rawPhoto, rawPhoto, team.id]
        );
      }
    }

    const lastEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'SOLD',
      playerId: player.id,
      playerName: player.name,
      playerCategory: player.category,
      lotNumber: player.lot_number,
      photoUrl: String(player.photo_url || '').startsWith('data:') ? '' : player.photo_url,
      teamId: team.id,
      teamName: team.name,
      teamShort: team.short_name,
      teamColor: team.color,
      teamLogo: String(team.logo_url || '').startsWith('data:') ? '' : team.logo_url,
      amount: soldPrice,
      assignedRole,
      timestamp: new Date().toISOString(),
    };

    await execute(
      "UPDATE tournaments SET active_player_id = NULL, current_bid = 0, leading_team_id = NULL, bid_deadline_at = NULL, paddle_requests_json = '[]', last_event_json = ? WHERE id = ?",
      [JSON.stringify(lastEvent), t.id]
    );

    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'SOLD',
      details: `#${player.lot_number} ${player.name} SOLD to ${team.name} for ${soldPrice}${assignedRole ? ` (${assignedRole})` : ''}`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  // Undo Sold / Release a sold or retained player back to auction pool
  router.post('/tournaments/:code/auction/undo-sold', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    if (!requireAuctionApproved(t, res)) return;

    const requestedId = req.body?.playerId ? Number(req.body.playerId) : null;
    const soldPlayer = requestedId
      ? await queryOne(
          "SELECT id, lot_number, name, sold_team_id FROM players WHERE id = ? AND tournament_id = ? AND auction_status = 'SOLD'",
          [requestedId, t.id]
        )
      : await queryOne(
          "SELECT id, lot_number, name, sold_team_id FROM players WHERE tournament_id = ? AND auction_status = 'SOLD' ORDER BY sold_at DESC, id DESC LIMIT 1",
          [t.id]
        );

    if (!soldPlayer) {
      return res.status(404).json({ error: 'No sold player found to undo.' });
    }

    const oldTeam = soldPlayer.sold_team_id
      ? await queryOne('SELECT name FROM teams WHERE id = ?', [soldPlayer.sold_team_id])
      : null;

    await execute(
      "UPDATE players SET auction_status = 'YET_TO_CALL', is_retained = 0, assigned_role = '', sold_price = 0, sold_team_id = NULL, sold_at = NULL, drawn_at = NULL WHERE id = ?",
      [soldPlayer.id]
    );
    await execute('DELETE FROM bids WHERE tournament_id = ? AND player_id = ?', [t.id, soldPlayer.id]);
    await execute(
      "DELETE FROM audit_logs WHERE tournament_id = ? AND ((action = 'SOLD' AND details LIKE ?) OR (action = 'RETAIN_PLAYER' AND details LIKE ?) OR (action = 'UNDO_BID' AND details = ?))",
      [
        t.id,
        `#${soldPlayer.lot_number} ${soldPlayer.name} SOLD%`,
        `Retained #${soldPlayer.lot_number} ${soldPlayer.name} ->%`,
        `Reverted last bid on player #${soldPlayer.id}`,
      ]
    );

    const lastEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'UNDO_SOLD',
      playerId: soldPlayer.id,
      playerName: soldPlayer.name,
      playerCategory: soldPlayer.category,
      lotNumber: soldPlayer.lot_number,
      photoUrl: String(soldPlayer.photo_url || '').startsWith('data:') ? '' : soldPlayer.photo_url,
      timestamp: new Date().toISOString(),
    };
    if (t.active_player_id === soldPlayer.id) {
      await execute(
        "UPDATE tournaments SET active_player_id = NULL, current_bid = 0, leading_team_id = NULL, bid_deadline_at = NULL, paddle_requests_json = '[]', last_event_json = ? WHERE id = ?",
        [JSON.stringify(lastEvent), t.id]
      );
    } else {
      await execute('UPDATE tournaments SET last_event_json = ? WHERE id = ?', [JSON.stringify(lastEvent), t.id]);
    }

    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'UNDO_SOLD',
      details: `Reverted sale of #${soldPlayer.lot_number} ${soldPlayer.name}${oldTeam ? ` from ${oldTeam.name}` : ''}`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/auction/unsold', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    if (!requireAuctionApproved(t, res)) return;
    if (!t.active_player_id) return res.status(400).json({ error: 'No active player on stage.' });

    const playerSelectSql = isPostgres
      ? `SELECT id, lot_number, name, category,
                CASE WHEN photo_url LIKE 'data:%' THEN '' ELSE photo_url END AS photo_url_raw,
                CASE WHEN photo_hash IS NOT NULL AND photo_hash != '' THEN photo_hash WHEN photo_url LIKE 'data:%' THEN SUBSTR(MD5(photo_url), 1, 12) ELSE '' END AS photo_hash
         FROM players WHERE id = ? AND tournament_id = ?`
      : `SELECT id, lot_number, name, category,
                CASE WHEN photo_url LIKE 'data:%' THEN '' ELSE photo_url END AS photo_url_raw,
                photo_hash
         FROM players WHERE id = ? AND tournament_id = ?`;
    const player = await queryOne(playerSelectSql, [t.active_player_id, t.id]);
    if (!player) return res.status(404).json({ error: 'Active player not found.' });
    await execute(
      "UPDATE players SET auction_status = 'UNSOLD', is_retained = 0, assigned_role = '', sold_price = 0, sold_team_id = NULL, sold_at = NULL, drawn_at = COALESCE(NULLIF(drawn_at, ''), ?) WHERE id = ?",
      [new Date().toISOString(), player.id]
    );
    await execute('DELETE FROM bids WHERE tournament_id = ? AND player_id = ?', [t.id, player.id]);

    const unsoldPhotoUrl =
      player.photo_url_raw ||
      buildMediaUrl({
        kind: 'player',
        tournamentId: t.id,
        recordId: player.id,
        field: 'photo',
        digest: player.photo_hash,
      });

    const lastEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'UNSOLD',
      playerId: player.id,
      playerName: player.name,
      playerCategory: player.category,
      lotNumber: player.lot_number,
      photoUrl: unsoldPhotoUrl,
      timestamp: new Date().toISOString(),
    };

    await execute(
      "UPDATE tournaments SET active_player_id = NULL, current_bid = 0, leading_team_id = NULL, bid_deadline_at = NULL, paddle_requests_json = '[]', last_event_json = ? WHERE id = ?",
      [JSON.stringify(lastEvent), t.id]
    );

    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'UNSOLD',
      details: `#${player.lot_number} ${player.name} marked UNSOLD`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/auction/extend-clock', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    if (!t.active_player_id) return res.status(400).json({ error: 'No active player on stage.' });

    const addSec = Math.max(5, Math.min(60, Number(req.body?.seconds) || 10));
    const baseTime = Math.max(Date.now(), Number(t.bid_deadline_at) || Date.now());
    await execute('UPDATE tournaments SET bid_deadline_at = ? WHERE id = ?', [baseTime + addSec * 1000, t.id]);
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/auction/clear-paddles', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    await execute("UPDATE tournaments SET paddle_requests_json = '[]' WHERE id = ?", [t.id]);
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/auction/requeue-unsold', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    const b = req.body || {};
    const basePriceMode = String(b.basePriceMode || 'KEEP').toUpperCase();
    const customBase = Math.max(50, Math.floor(Number(b.customBasePrice) || Number(t.base_bid) || 50));

    const unsoldRows = await queryAll(
      "SELECT id, base_price, auction_set FROM players WHERE tournament_id = ? AND approval_status = 'APPROVED' AND auction_status = 'UNSOLD'",
      [t.id]
    );

    if (unsoldRows.length === 0) {
      return res.status(400).json({ error: 'No unsold players found to re-open.' });
    }

    if (basePriceMode === 'KEEP') {
      await execute(
        "UPDATE players SET auction_status = 'YET_TO_CALL' WHERE tournament_id = ? AND approval_status = 'APPROVED' AND auction_status = 'UNSOLD'",
        [t.id]
      );
    } else {
      for (const p of unsoldRows) {
        let nextPrice = Number(p.base_price) || Number(t.base_bid) || 50;
        if (basePriceMode === 'HALF') {
          nextPrice = Math.max(50, Math.floor((nextPrice / 2) / 50) * 50 || Math.floor(nextPrice / 2));
        } else if (basePriceMode === 'TOURNAMENT_BASE') {
          nextPrice = getSetBasePrice(t, p.auction_set, t.base_bid);
        } else if (basePriceMode === 'CUSTOM') {
          nextPrice = customBase;
        }
        await execute(
          "UPDATE players SET auction_status = 'YET_TO_CALL', base_price = ?, has_custom_base_price = 1 WHERE id = ?",
          [nextPrice, p.id]
        );
      }
    }

    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'REQUEUE_UNSOLD',
      details: `Re-opened ${unsoldRows.length} UNSOLD player(s) for Round 2 (Base: ${basePriceMode})`,
    });
    await emitSnapshot(t.code);
    res.json({
      reopenedCount: unsoldRows.length,
      ...(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true })),
    });
  });

  // ---------------- GROUPS & FIRST MATCH DRAW ----------------
  router.post('/tournaments/:code/groups/generate', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    const b = req.body || {};
    const numGroups = Math.max(2, Number(b.numGroups) || 2);
    const minPerGroup = Math.max(1, Number(b.minPerGroup) || 1);
    const maxPerGroup = Math.max(minPerGroup, Number(b.maxPerGroup) || 16);
    const mode = String(b.mode || 'RANDOM').toUpperCase() === 'DRAW' ? 'DRAW' : 'RANDOM';
    const constraints = Array.isArray(b.constraints) ? b.constraints : [];

    const dbTeams = await queryAll('SELECT * FROM teams WHERE tournament_id = ? ORDER BY id ASC', [t.id]);
    let pool = [];
    if (Array.isArray(b.selectedTeamIds) && b.selectedTeamIds.length > 0) {
      const idSet = new Set(b.selectedTeamIds.map((id) => String(id)));
      pool = dbTeams.filter((tm) => idSet.has(String(tm.id)));
    } else {
      pool = [...dbTeams];
    }

    const requestedCount = b.targetTeamCount ? Math.max(2, Math.floor(Number(b.targetTeamCount))) : pool.length;
    if (requestedCount < pool.length) {
      pool = pool.slice(0, requestedCount);
    } else if (requestedCount > pool.length) {
      for (let i = pool.length + 1; i <= requestedCount; i++) {
        pool.push({
          id: `slot-${i}`,
          name: `Team ${i}`,
          short_name: `T${i}`,
          color: '#64748b',
          logo_url: '',
          isPlaceholder: true,
        });
      }
    }

    const result = generateTournamentGroups({
      teams: pool,
      numGroups,
      minPerGroup,
      maxPerGroup,
      constraints,
      mode,
    });

    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }

    const groupsData = {
      config: {
        numGroups,
        minPerGroup,
        maxPerGroup,
        targetTeamCount: pool.length,
        constraints,
        mode: result.mode,
      },
      groups: result.groups,
      firstMatchDraw: null,
      nextMatchDraws: [],
      generatedAt: new Date().toISOString(),
    };

    await execute('UPDATE tournaments SET groups_data_json = ? WHERE id = ?', [JSON.stringify(groupsData), t.id]);
    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'GENERATE_GROUPS',
      details: `Formed ${result.groups.length} groups (${pool.length} teams, mode: ${result.mode})`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/groups/draw-matches', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    let groupsData = null;
    try {
      groupsData = t.groups_data_json ? JSON.parse(t.groups_data_json) : null;
    } catch {
      groupsData = null;
    }
    if (!groupsData?.groups?.length) {
      return res.status(400).json({ error: 'Please form tournament groups first before drawing first matches.' });
    }

    const b = req.body || {};
    const excludedTeamIds = Array.isArray(b.excludedTeamIds) ? b.excludedTeamIds : [];
    const pairAllRound1 = Boolean(b.pairAllRound1);
    const mode = String(b.mode || 'DRAW').toUpperCase() === 'RANDOM' ? 'RANDOM' : 'DRAW';

    const drawRes = drawFirstMatchesPerGroup({
      groups: groupsData.groups,
      excludedTeamIds,
      pairAllRound1,
      mode,
    });
    if (!drawRes.ok) {
      return res.status(400).json({ error: drawRes.error });
    }

    const nextGroupsData = {
      ...groupsData,
      firstMatchDraw: {
        mode: drawRes.mode,
        excludedTeamIds: drawRes.excludedTeamIds,
        pairAllRound1: drawRes.pairAllRound1,
        matches: drawRes.matches,
        drawnAt: new Date().toISOString(),
      },
      nextMatchDraws: [],
    };

    await execute('UPDATE tournaments SET groups_data_json = ? WHERE id = ?', [JSON.stringify(nextGroupsData), t.id]);
    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'DRAW_FIRST_MATCHES',
      details: `Drew ${drawRes.matches.length} match(es) across groups (${drawRes.excludedTeamIds.length} excluded)`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.post('/tournaments/:code/groups/draw-next-match', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    let groupsData = null;
    try {
      groupsData = t.groups_data_json ? JSON.parse(t.groups_data_json) : null;
    } catch {
      groupsData = null;
    }
    if (!groupsData?.groups?.length) {
      return res.status(400).json({ error: 'Please form tournament groups first.' });
    }
    if (!groupsData?.firstMatchDraw?.matches?.length) {
      return res.status(400).json({ error: 'Please draw the First Match(es) before drawing Next Match fixtures.' });
    }

    const b = req.body || {};
    const excludedTeamIds = Array.isArray(b.excludedTeamIds) ? b.excludedTeamIds : [];
    const withinGroups = b.withinGroups !== undefined ? Boolean(b.withinGroups) : true;
    const pairAll = Boolean(b.pairAll);
    const mode = String(b.mode || 'DRAW').toUpperCase() === 'RANDOM' ? 'RANDOM' : 'DRAW';

    const existingNextDraws = Array.isArray(groupsData.nextMatchDraws) ? groupsData.nextMatchDraws : [];
    const priorMatchCount =
      (groupsData.firstMatchDraw?.matches?.length || 0) +
      existingNextDraws.reduce((acc, d) => acc + (d.matches?.length || 0), 0);

    const drawRes = drawNextMatchesPerGroup({
      groups: groupsData.groups,
      excludedTeamIds,
      withinGroups,
      pairAll,
      startMatchNumber: priorMatchCount + 1,
      mode,
    });
    if (!drawRes.ok) {
      return res.status(400).json({ error: drawRes.error });
    }

    const roundIndex = existingNextDraws.length + 1;
    const drawEntry = {
      id: `next-${Date.now()}`,
      roundNumber: roundIndex + 1,
      label: `Next Match Draw #${roundIndex}`,
      mode: drawRes.mode,
      excludedTeamIds: drawRes.excludedTeamIds,
      withinGroups: drawRes.withinGroups,
      pairAll,
      matches: drawRes.matches,
      drawnAt: new Date().toISOString(),
    };

    const nextGroupsData = {
      ...groupsData,
      nextMatchDraws: [...existingNextDraws, drawEntry],
    };

    await execute('UPDATE tournaments SET groups_data_json = ? WHERE id = ?', [JSON.stringify(nextGroupsData), t.id]);
    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'DRAW_NEXT_MATCHES',
      details: `Drew ${drawRes.matches.length} next match(es) (${drawRes.excludedTeamIds.length} excluded, ${drawRes.withinGroups ? 'within groups' : 'open pool'})`,
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.delete('/tournaments/:code/groups/next-matches', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;

    let groupsData = null;
    try {
      groupsData = t.groups_data_json ? JSON.parse(t.groups_data_json) : null;
    } catch {
      groupsData = null;
    }
    if (!groupsData) return res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));

    const targetId = req.query?.id ? String(req.query.id) : null;
    const existingNext = Array.isArray(groupsData.nextMatchDraws) ? groupsData.nextMatchDraws : [];
    const nextGroupsData = {
      ...groupsData,
      nextMatchDraws: targetId ? existingNext.filter((d) => String(d.id) !== targetId) : [],
    };
    await execute('UPDATE tournaments SET groups_data_json = ? WHERE id = ?', [JSON.stringify(nextGroupsData), t.id]);
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  router.delete('/tournaments/:code/groups', async (req, res) => {
    const t = await requireTournament(req, res);
    if (!t) return;
    if (!(await requireOrganizer(t, req, res))) return;
    await execute('UPDATE tournaments SET groups_data_json = NULL WHERE id = ?', [t.id]);
    await recordAuditLog({
      tournamentId: t.id,
      user: req._authUser,
      action: 'CLEAR_GROUPS',
      details: 'Cleared formed tournament groups & match draw',
    });
    await emitSnapshot(t.code);
    res.json(await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }));
  });

  // ---------------- DEVELOPER SUPER ADMIN CONSOLE ----------------
  async function buildSuperAdminOverview(adminUser) {
    const [allTournaments, allUsers, storageStats] = await Promise.all([
      getTournamentsMediaSafeRows(),
      queryAll('SELECT id, name, phone, email, created_at FROM users ORDER BY id DESC'),
      getStorageStats(),
    ]);

    const userMap = new Map(allUsers.map((u) => [Number(u.id), u]));

    const tournaments = await Promise.all(
      allTournaments.map(async (t) => {
        const [teamsRows, playersRow, pendingRow, soldRow, organizersRows, deletedTeamLogs] = await Promise.all([
          queryAll('SELECT name FROM teams WHERE tournament_id = ?', [t.id]),
          queryOne('SELECT COUNT(*) AS c FROM players WHERE tournament_id = ?', [t.id]),
          queryOne("SELECT COUNT(*) AS c FROM players WHERE tournament_id = ? AND approval_status = 'PENDING'", [t.id]),
          queryOne(
            "SELECT COUNT(*) AS c FROM players WHERE tournament_id = ? AND approval_status = 'APPROVED' AND auction_status = 'SOLD' AND COALESCE(sold_price, 0) > 0",
            [t.id]
          ),
          queryAll(
            'SELECT id, user_id, name, phone, email, role, created_at FROM tournament_organizers WHERE tournament_id = ? ORDER BY id ASC',
            [t.id]
          ),
          queryAll(
            "SELECT details, created_at FROM audit_logs WHERE tournament_id = ? AND action = 'DELETE_TEAM' ORDER BY id DESC LIMIT 5",
            [t.id]
          ),
        ]);

        const activeTeamSet = new Set(teamsRows.map((tm) => String(tm.name || '').trim().toUpperCase()));
        const recoverableTeams = [
          ...new Set(
            (deletedTeamLogs || [])
              .map((row) => String(row.details || '').replace(/^Deleted team\s+/i, '').trim())
              .filter((nm) => nm && !/^\d+$/.test(nm) && !activeTeamSet.has(nm.toUpperCase()))
          ),
        ];

        const owner = t.owner_user_id ? userMap.get(Number(t.owner_user_id)) || null : null;
        return {
          id: t.id,
          code: t.code,
          name: t.name,
          sport: t.sport,
          status: resolveTournamentStatus(t),
          auction_approved: Boolean(Number(t.auction_approved)),
          registration_approved: Boolean(Number(t.registration_approved === undefined ? 1 : t.registration_approved)),
          visibility: normalizeVisibility(t.visibility),
          venue: t.venue,
          date_time: t.date_time,
          created_at: t.created_at,
          owner_user_id: t.owner_user_id,
          share_access_token: t.share_access_token,
          owner,
          organizers: organizersRows,
          teamsCount: teamsRows.length,
          playersCount: Number(playersRow?.c || 0),
          pendingPlayersCount: Number(pendingRow?.c || 0),
          soldPlayersCount: Number(soldRow?.c || 0),
          recoverableTeams,
        };
      })
    );

    return {
      admin: adminUser,
      stats: {
        totalTournaments: tournaments.length,
        liveTournaments: tournaments.filter((t) => t.status === 'LIVE').length,
        pendingAuctionApproval: tournaments.filter((t) => !t.auction_approved).length,
        pendingRegistrationApproval: tournaments.filter((t) => !t.registration_approved).length,
        totalUsers: allUsers.length,
        totalPlayers: tournaments.reduce((sum, t) => sum + t.playersCount, 0),
        totalTeams: tournaments.reduce((sum, t) => sum + t.teamsCount, 0),
      },
      storageStats,
      tournaments,
      users: allUsers,
    };
  }

  router.get('/super-admin/overview', async (req, res) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    res.json(await buildSuperAdminOverview(admin));
  });

  router.post('/super-admin/tournaments/:code/claim-organizer', async (req, res) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const t = await requireTournament(req, res);
    if (!t) return;

    const b = req.body || {};
    const removeOldOrganizers = Boolean(b.removeOldOrganizers);

    let targetUser = admin;
    if (b.targetUserId) {
      targetUser = await queryOne('SELECT id, name, phone, email FROM users WHERE id = ?', [Number(b.targetUserId)]);
      if (!targetUser) return res.status(404).json({ error: 'Selected target user was not found.' });
    } else if (b.targetPhone || b.targetEmail) {
      const cleanPhone = normalizePhone(b.targetPhone);
      const cleanEmail = normalizeEmail(b.targetEmail);
      targetUser = cleanPhone
        ? await queryOne('SELECT id, name, phone, email FROM users WHERE phone = ?', [cleanPhone])
        : await queryOne('SELECT id, name, phone, email FROM users WHERE LOWER(email) = LOWER(?)', [cleanEmail]);
      if (!targetUser) {
        return res.status(404).json({ error: 'Target organiser account not found. Ask them to sign up first or claim for yourself.' });
      }
    }

    await execute('UPDATE tournaments SET owner_user_id = ? WHERE id = ?', [targetUser.id, t.id]);

    if (removeOldOrganizers) {
      await execute('DELETE FROM tournament_organizers WHERE tournament_id = ?', [t.id]);
    } else {
      await execute("UPDATE tournament_organizers SET role = 'PANEL' WHERE tournament_id = ? AND role = 'CREATOR'", [t.id]);
    }

    const cleanTargetPhone = normalizePhone(targetUser.phone);
    const cleanTargetEmail = normalizeEmail(targetUser.email);
    const existingOrg = await queryOne(
      "SELECT id FROM tournament_organizers WHERE tournament_id = ? AND (user_id = ? OR (phone != '' AND phone = ?) OR (email != '' AND LOWER(email) = LOWER(?)))",
      [t.id, targetUser.id, cleanTargetPhone, cleanTargetEmail]
    );
    if (existingOrg) {
      await execute(
        "UPDATE tournament_organizers SET user_id = ?, name = ?, phone = ?, email = ?, role = 'CREATOR' WHERE id = ?",
        [targetUser.id, targetUser.name, cleanTargetPhone, cleanTargetEmail, existingOrg.id]
      );
    } else {
      await execute(
        "INSERT INTO tournament_organizers (tournament_id, user_id, name, phone, email, role) VALUES (?, ?, ?, ?, ?, 'CREATOR')",
        [t.id, targetUser.id, targetUser.name, cleanTargetPhone, cleanTargetEmail]
      );
    }

    await recordAuditLog({
      tournamentId: t.id,
      user: admin,
      action: 'SUPER_ADMIN_TRANSFER_ORGANIZER',
      details: `Super Admin (${admin.phone}) assigned ${targetUser.name} (${targetUser.phone}) as CREATOR${removeOldOrganizers ? ' (removed prior panel members)' : ''}`,
    });
    await emitSnapshot(t.code);

    res.json({
      ok: true,
      snapshot: await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }),
      overview: await buildSuperAdminOverview(admin),
    });
  });

  router.delete('/super-admin/tournaments/:code/organizers/:memberId', async (req, res) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const t = await requireTournament(req, res);
    if (!t) return;

    const member = await queryOne('SELECT * FROM tournament_organizers WHERE id = ? AND tournament_id = ?', [
      req.params.memberId,
      t.id,
    ]);
    if (!member) return res.status(404).json({ error: 'Organiser entry not found.' });
    await execute('DELETE FROM tournament_organizers WHERE id = ?', [member.id]);
    await recordAuditLog({
      tournamentId: t.id,
      user: admin,
      action: 'SUPER_ADMIN_REMOVE_ORGANIZER',
      details: `Super Admin (${admin.phone}) removed ${member.name} (${member.role}) from panel`,
    });
    res.json(await buildSuperAdminOverview(admin));
  });

  router.patch('/super-admin/tournaments/:code/visibility', async (req, res) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const t = await requireTournament(req, res);
    if (!t) return;
    const vis = normalizeVisibility(req.body?.visibility);
    await execute('UPDATE tournaments SET visibility = ? WHERE id = ?', [vis, t.id]);
    await emitSnapshot(t.code);
    res.json(await buildSuperAdminOverview(admin));
  });

  router.post('/super-admin/tournaments/:code/auction-approval', async (req, res) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const t = await requireTournament(req, res);
    if (!t) return;
    const approved = req.body?.approved !== false;
    await execute('UPDATE tournaments SET auction_approved = ? WHERE id = ?', [approved ? 1 : 0, t.id]);
    await recordAuditLog({
      tournamentId: t.id,
      user: admin,
      action: approved ? 'SUPER_ADMIN_APPROVE_AUCTION' : 'SUPER_ADMIN_LOCK_AUCTION',
      details: `Super Admin (${admin.phone}) ${approved ? 'approved & unlocked' : 'locked'} live auction`,
    });
    await emitSnapshot(t.code);
    res.json({
      ok: true,
      auction_approved: approved,
      snapshot: await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }),
      overview: await buildSuperAdminOverview(admin),
    });
  });

  router.post('/super-admin/tournaments/:code/registration-approval', async (req, res) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const t = await requireTournament(req, res);
    if (!t) return;
    const approved = req.body?.approved !== false;
    await execute('UPDATE tournaments SET registration_approved = ? WHERE id = ?', [approved ? 1 : 0, t.id]);
    await recordAuditLog({
      tournamentId: t.id,
      user: admin,
      action: approved ? 'SUPER_ADMIN_APPROVE_REGISTRATION' : 'SUPER_ADMIN_LOCK_REGISTRATION',
      details: `Super Admin (${admin.phone}) ${approved ? 'approved & unlocked' : 'locked'} player registration`,
    });
    await emitSnapshot(t.code);
    res.json({
      ok: true,
      registration_approved: approved,
      snapshot: await getTournamentSnapshot(t.code, { includeOrganizerPrivate: true }),
      overview: await buildSuperAdminOverview(admin),
    });
  });

  router.post('/super-admin/tournaments/:code/storage/cleanup', async (req, res) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const t = await requireTournament(req, res);
    if (!t) return;
    try {
      const result = await runTournamentMediaCleanup(t, admin, req.body?.mode);
      res.json({ ok: true, ...result, overview: await buildSuperAdminOverview(admin) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.post('/super-admin/migrate-new-db', async (req, res) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    try {
      const result = await copyPostgresToNewDatabase();
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err.message || 'Database migration failed.' });
    }
  });

  router.post('/super-admin/tournaments/:code/recover-team', async (req, res) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    try {
      const result = await recoverDeletedTeamFromBackupAndLogs(req.params.code, req.body?.teamName);
      await recordAuditLog({
        tournamentId: (await getTournamentMetaByCode(req.params.code))?.id,
        user: admin,
        action: 'SUPER_ADMIN_RECOVER_TEAM',
        details: `Recovered deleted team ${result.teamName} (${result.playersRestoredCount} players restored)`,
      });
      await emitSnapshot(req.params.code);
      res.json({ ...result, overview: await buildSuperAdminOverview(admin) });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Failed to recover deleted team.' });
    }
  });

  router.delete('/super-admin/tournaments/:code', async (req, res) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    const t = await requireTournament(req, res);
    if (!t) return;
    await execute('DELETE FROM tournaments WHERE id = ?', [t.id]);
    res.json(await buildSuperAdminOverview(admin));
  });

  return router;
}

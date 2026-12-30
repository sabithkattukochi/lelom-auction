import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { get, put } from '@vercel/blob';
import { attachDatabasePool } from '@vercel/functions';
import {
  computeTeamFinancials,
  evaluateRegistrationStatus,
  findPlayerConflicts,
  getBidIncrementForAmount,
  resolveTournamentStatus,
} from './auctionEngine.js';
import {
  filterPublicCustomFields,
  normalizeRegistrationFormConfig,
  sanitizeCustomFieldValues,
} from './registrationForm.js';
import { buildMediaUrl, mediaDigest } from './media.js';

const { Pool, Client } = pg;

const PG_URL =
  process.env.NEW_DATABASE_URL ||
  process.env.NEW_POSTGRES_URL ||
  process.env.NEON_SABI_POSTGRES_URL ||
  process.env.NEON_SABI_DATABASE_URL ||
  process.env.NEON_SABI_POSTGRES_PRISMA_URL ||
  process.env.DATABASE_URL_POOLED ||
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  '';

const PG_DIRECT_URL =
  process.env.NEW_DATABASE_URL_UNPOOLED ||
  process.env.NEW_POSTGRES_URL_NON_POOLING ||
  process.env.NEW_DATABASE_URL ||
  process.env.NEON_SABI_POSTGRES_URL_NON_POOLING ||
  process.env.NEON_SABI_DATABASE_URL_UNPOOLED ||
  process.env.NEON_SABI_DATABASE_URL ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  PG_URL;

function hasSeparateNewTargetDb() {
  const targetUrl = process.env.NEW_DATABASE_URL_UNPOOLED || process.env.NEW_DATABASE_URL || process.env.NEW_POSTGRES_URL || '';
  if (!targetUrl || !PG_URL) return false;
  try {
    const a = new URL(PG_URL);
    const b = new URL(targetUrl);
    return a.hostname !== b.hostname || a.pathname !== b.pathname;
  } catch {
    return targetUrl !== PG_URL;
  }
}

export const isPostgres = Boolean(PG_URL);
export const hasBlobStorage = !isPostgres && Boolean(process.env.BLOB_READ_WRITE_TOKEN);

const BLOB_DB_KEY = 'lelom/auction.db';
let sqliteDb = null;
let DatabaseSyncCtor = null;
let sqliteDbPath = '';
let lastBlobEtag = null;
let lastBlobSyncAt = 0;
let blobMutex = Promise.resolve();
let pgPool = null;
let initPromise = null;
let listenerStarted = false;

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

const PG_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    email TEXT DEFAULT '',
    password_hash TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (NOW()::text)
  );

  CREATE TABLE IF NOT EXISTS auth_otps (
    id SERIAL PRIMARY KEY,
    phone TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (NOW()::text)
  );

  CREATE TABLE IF NOT EXISTS tournaments (
    id SERIAL PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    sport TEXT NOT NULL DEFAULT 'cricket',
    status TEXT NOT NULL DEFAULT 'UPCOMING',
    date_time TEXT DEFAULT '',
    auction_date_time TEXT DEFAULT '',
    venue TEXT DEFAULT '',
    currency_symbol TEXT NOT NULL DEFAULT '₹',
    max_teams INTEGER NOT NULL DEFAULT 12,
    max_players INTEGER NOT NULL DEFAULT 120,
    budget_per_team INTEGER NOT NULL DEFAULT 100000,
    base_bid INTEGER NOT NULL DEFAULT 1000,
    bid_increment INTEGER NOT NULL DEFAULT 1000,
    increment_rules_json TEXT DEFAULT '[]',
    auction_sets_json TEXT DEFAULT '[]',
    set_base_prices_json TEXT DEFAULT '{}',
    min_squad_size INTEGER NOT NULL DEFAULT 7,
    max_squad_size INTEGER NOT NULL DEFAULT 11,
    logo_url TEXT DEFAULT '',
    banner_url TEXT DEFAULT '',
    payment_required INTEGER NOT NULL DEFAULT 1,
    registration_fee INTEGER NOT NULL DEFAULT 500,
    upi_id TEXT DEFAULT '',
    upi_payee_name TEXT DEFAULT '',
    upi_phone TEXT DEFAULT '',
    upi_qr_url TEXT DEFAULT '',
    auctioneer_name TEXT DEFAULT '',
    auctioneer_image_url TEXT DEFAULT '',
    sponsors_json TEXT DEFAULT '[]',
    sponsor_config_json TEXT DEFAULT '{"mode":"STATIC","placements":["INFO"]}',
    prize_pool TEXT DEFAULT '',
    match_format TEXT DEFAULT '',
    helpline TEXT DEFAULT '',
    organiser_whatsapp TEXT DEFAULT '',
    avail_mode TEXT NOT NULL DEFAULT 'NEXT',
    shot_clock_seconds INTEGER NOT NULL DEFAULT 0,
    bid_deadline_at BIGINT DEFAULT NULL,
    paddle_mode INTEGER NOT NULL DEFAULT 0,
    paddle_requests_json TEXT DEFAULT '[]',
    owner_user_id INTEGER NOT NULL,
    panel_invite_token TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'PUBLIC',
    share_access_token TEXT DEFAULT '',
    registration_locked INTEGER NOT NULL DEFAULT 0,
    registration_deadline TEXT DEFAULT '',
    registration_lock_on_max INTEGER NOT NULL DEFAULT 1,
    registration_cap_basis TEXT NOT NULL DEFAULT 'REGISTERED',
    registration_form_json TEXT DEFAULT NULL,
    groups_data_json TEXT DEFAULT NULL,
    ui_theme TEXT NOT NULL DEFAULT 'MIDNIGHT_GOLD',
    card_theme TEXT NOT NULL DEFAULT 'ROYAL_GOLD',
    sync_version BIGINT NOT NULL DEFAULT 1,
    auction_approved INTEGER NOT NULL DEFAULT 0,
    registration_approved INTEGER NOT NULL DEFAULT 0,
    crowd_saver_mode INTEGER NOT NULL DEFAULT 0,
    active_player_id INTEGER DEFAULT NULL,
    current_bid INTEGER NOT NULL DEFAULT 0,
    leading_team_id INTEGER DEFAULT NULL,
    last_event_json TEXT DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (NOW()::text)
  );

  CREATE TABLE IF NOT EXISTS tournament_organizers (
    id SERIAL PRIMARY KEY,
    tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    user_id INTEGER DEFAULT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    role TEXT NOT NULL DEFAULT 'PANEL',
    created_at TEXT NOT NULL DEFAULT (NOW()::text)
  );

  CREATE TABLE IF NOT EXISTS teams (
    id SERIAL PRIMARY KEY,
    tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    short_name TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#eab308',
    logo_url TEXT DEFAULT '',
    owner_name TEXT DEFAULT '',
    owner_image_url TEXT DEFAULT '',
    co_owner_name TEXT DEFAULT '',
    co_owner_image_url TEXT DEFAULT '',
    sponsor_name TEXT DEFAULT '',
    sponsor_logo_url TEXT DEFAULT '',
    icon_name TEXT DEFAULT '',
    icon_image_url TEXT DEFAULT '',
    icon_role TEXT DEFAULT '',
    paddle_token TEXT DEFAULT '',
    budget INTEGER NOT NULL DEFAULT 100000,
    created_at TEXT NOT NULL DEFAULT (NOW()::text)
  );

  CREATE TABLE IF NOT EXISTS players (
    id SERIAL PRIMARY KEY,
    tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    lot_number INTEGER NOT NULL DEFAULT 1,
    player_code TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    place TEXT DEFAULT '',
    category TEXT NOT NULL DEFAULT 'ALLROUNDER',
    jersey_size TEXT NOT NULL DEFAULT 'Medium',
    jersey_name TEXT DEFAULT '',
    jersey_number TEXT DEFAULT '',
    photo_url TEXT NOT NULL DEFAULT '',
    photo_hash TEXT DEFAULT '',
    payment_screenshot_url TEXT DEFAULT '',
    payment_hash TEXT DEFAULT '',
    payment_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
    approval_status TEXT NOT NULL DEFAULT 'PENDING',
    auction_status TEXT NOT NULL DEFAULT 'YET_TO_CALL',
    auction_set TEXT DEFAULT '',
    base_price INTEGER NOT NULL DEFAULT 1000,
    has_custom_base_price INTEGER NOT NULL DEFAULT 0,
    sold_price INTEGER NOT NULL DEFAULT 0,
    sold_team_id INTEGER DEFAULT NULL,
    sold_at TEXT DEFAULT NULL,
    drawn_at TEXT DEFAULT NULL,
    is_retained INTEGER NOT NULL DEFAULT 0,
    assigned_role TEXT DEFAULT '',
    stats_text TEXT DEFAULT '',
    custom_fields_json TEXT DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (NOW()::text)
  );

  CREATE TABLE IF NOT EXISTS bids (
    id SERIAL PRIMARY KEY,
    tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    player_id INTEGER NOT NULL,
    team_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (NOW()::text)
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id SERIAL PRIMARY KEY,
    tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    actor_user_id INTEGER DEFAULT NULL,
    actor_name TEXT NOT NULL DEFAULT 'System',
    action TEXT NOT NULL,
    details TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (NOW()::text)
  );

  CREATE TABLE IF NOT EXISTS tournament_visitors (
    tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    viewer_id TEXT NOT NULL,
    first_seen_at BIGINT NOT NULL,
    last_seen_at BIGINT NOT NULL,
    views_count INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (tournament_id, viewer_id)
  );

  ALTER TABLE teams ADD COLUMN IF NOT EXISTS icon_name TEXT DEFAULT '';
  ALTER TABLE teams ADD COLUMN IF NOT EXISTS icon_image_url TEXT DEFAULT '';
  ALTER TABLE teams ADD COLUMN IF NOT EXISTS icon_role TEXT DEFAULT '';
  ALTER TABLE teams ADD COLUMN IF NOT EXISTS paddle_token TEXT DEFAULT '';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS organiser_whatsapp TEXT DEFAULT '';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS avail_mode TEXT DEFAULT 'NEXT';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS shot_clock_seconds INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS bid_deadline_at BIGINT DEFAULT NULL;
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS paddle_mode INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS paddle_requests_json TEXT DEFAULT '[]';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS set_base_prices_json TEXT DEFAULT '{}';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS sponsor_config_json TEXT DEFAULT '{"mode":"STATIC","placements":["INFO"]}';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'PUBLIC';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS share_access_token TEXT DEFAULT '';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_locked INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_deadline TEXT DEFAULT '';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_lock_on_max INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_cap_basis TEXT NOT NULL DEFAULT 'REGISTERED';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_form_json TEXT DEFAULT NULL;
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS groups_data_json TEXT DEFAULT NULL;
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS auction_approved INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS registration_approved INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS crowd_saver_mode INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS auction_date_time TEXT DEFAULT '';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS ui_theme TEXT NOT NULL DEFAULT 'MIDNIGHT_GOLD';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS card_theme TEXT NOT NULL DEFAULT 'ROYAL_GOLD';
  ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS sync_version BIGINT NOT NULL DEFAULT 1;
  ALTER TABLE players ADD COLUMN IF NOT EXISTS is_retained INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE players ADD COLUMN IF NOT EXISTS assigned_role TEXT DEFAULT '';
  ALTER TABLE players ADD COLUMN IF NOT EXISTS custom_fields_json TEXT DEFAULT '{}';
  ALTER TABLE players ADD COLUMN IF NOT EXISTS photo_hash TEXT DEFAULT '';
  ALTER TABLE players ADD COLUMN IF NOT EXISTS payment_hash TEXT DEFAULT '';
  ALTER TABLE players ADD COLUMN IF NOT EXISTS has_custom_base_price INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE players ADD COLUMN IF NOT EXISTS drawn_at TEXT DEFAULT NULL;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT DEFAULT '';
  CREATE INDEX IF NOT EXISTS idx_players_tournament_lot ON players(tournament_id, lot_number, id);
  CREATE INDEX IF NOT EXISTS idx_teams_tournament ON teams(tournament_id, id);
  CREATE INDEX IF NOT EXISTS idx_bids_tournament_player ON bids(tournament_id, player_id, id);
  CREATE INDEX IF NOT EXISTS idx_audit_tournament ON audit_logs(tournament_id, id);
  CREATE INDEX IF NOT EXISTS idx_organizers_tournament ON tournament_organizers(tournament_id);
  CREATE INDEX IF NOT EXISTS idx_visitors_tournament_last ON tournament_visitors(tournament_id, last_seen_at);
`;

const SQLITE_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    email TEXT DEFAULT '',
    password_hash TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS auth_otps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tournaments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    sport TEXT NOT NULL DEFAULT 'cricket',
    status TEXT NOT NULL DEFAULT 'UPCOMING',
    date_time TEXT DEFAULT '',
    auction_date_time TEXT DEFAULT '',
    venue TEXT DEFAULT '',
    currency_symbol TEXT NOT NULL DEFAULT '₹',
    max_teams INTEGER NOT NULL DEFAULT 12,
    max_players INTEGER NOT NULL DEFAULT 120,
    budget_per_team INTEGER NOT NULL DEFAULT 100000,
    base_bid INTEGER NOT NULL DEFAULT 1000,
    bid_increment INTEGER NOT NULL DEFAULT 1000,
    increment_rules_json TEXT DEFAULT '[]',
    auction_sets_json TEXT DEFAULT '[]',
    set_base_prices_json TEXT DEFAULT '{}',
    min_squad_size INTEGER NOT NULL DEFAULT 7,
    max_squad_size INTEGER NOT NULL DEFAULT 11,
    logo_url TEXT DEFAULT '',
    banner_url TEXT DEFAULT '',
    payment_required INTEGER NOT NULL DEFAULT 1,
    registration_fee INTEGER NOT NULL DEFAULT 500,
    upi_id TEXT DEFAULT '',
    upi_payee_name TEXT DEFAULT '',
    upi_phone TEXT DEFAULT '',
    upi_qr_url TEXT DEFAULT '',
    auctioneer_name TEXT DEFAULT '',
    auctioneer_image_url TEXT DEFAULT '',
    sponsors_json TEXT DEFAULT '[]',
    sponsor_config_json TEXT DEFAULT '{"mode":"STATIC","placements":["INFO"]}',
    prize_pool TEXT DEFAULT '',
    match_format TEXT DEFAULT '',
    helpline TEXT DEFAULT '',
    organiser_whatsapp TEXT DEFAULT '',
    avail_mode TEXT NOT NULL DEFAULT 'NEXT',
    shot_clock_seconds INTEGER NOT NULL DEFAULT 0,
    bid_deadline_at BIGINT DEFAULT NULL,
    paddle_mode INTEGER NOT NULL DEFAULT 0,
    paddle_requests_json TEXT DEFAULT '[]',
    owner_user_id INTEGER NOT NULL,
    panel_invite_token TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'PUBLIC',
    share_access_token TEXT DEFAULT '',
    registration_locked INTEGER NOT NULL DEFAULT 0,
    registration_deadline TEXT DEFAULT '',
    registration_lock_on_max INTEGER NOT NULL DEFAULT 1,
    registration_cap_basis TEXT NOT NULL DEFAULT 'REGISTERED',
    registration_form_json TEXT DEFAULT NULL,
    groups_data_json TEXT DEFAULT NULL,
    ui_theme TEXT NOT NULL DEFAULT 'MIDNIGHT_GOLD',
    card_theme TEXT NOT NULL DEFAULT 'ROYAL_GOLD',
    sync_version INTEGER NOT NULL DEFAULT 1,
    auction_approved INTEGER NOT NULL DEFAULT 0,
    registration_approved INTEGER NOT NULL DEFAULT 0,
    crowd_saver_mode INTEGER NOT NULL DEFAULT 0,
    active_player_id INTEGER DEFAULT NULL,
    current_bid INTEGER NOT NULL DEFAULT 0,
    leading_team_id INTEGER DEFAULT NULL,
    last_event_json TEXT DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tournament_organizers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tournament_id INTEGER NOT NULL,
    user_id INTEGER DEFAULT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    role TEXT NOT NULL DEFAULT 'PANEL',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS teams (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tournament_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    short_name TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#eab308',
    logo_url TEXT DEFAULT '',
    owner_name TEXT DEFAULT '',
    owner_image_url TEXT DEFAULT '',
    co_owner_name TEXT DEFAULT '',
    co_owner_image_url TEXT DEFAULT '',
    sponsor_name TEXT DEFAULT '',
    sponsor_logo_url TEXT DEFAULT '',
    icon_name TEXT DEFAULT '',
    icon_image_url TEXT DEFAULT '',
    icon_role TEXT DEFAULT '',
    paddle_token TEXT DEFAULT '',
    budget INTEGER NOT NULL DEFAULT 100000,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tournament_id INTEGER NOT NULL,
    lot_number INTEGER NOT NULL DEFAULT 1,
    player_code TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    place TEXT DEFAULT '',
    category TEXT NOT NULL DEFAULT 'ALLROUNDER',
    jersey_size TEXT NOT NULL DEFAULT 'Medium',
    jersey_name TEXT DEFAULT '',
    jersey_number TEXT DEFAULT '',
    photo_url TEXT NOT NULL DEFAULT '',
    photo_hash TEXT DEFAULT '',
    payment_screenshot_url TEXT DEFAULT '',
    payment_hash TEXT DEFAULT '',
    payment_status TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
    approval_status TEXT NOT NULL DEFAULT 'PENDING',
    auction_status TEXT NOT NULL DEFAULT 'YET_TO_CALL',
    auction_set TEXT DEFAULT '',
    base_price INTEGER NOT NULL DEFAULT 1000,
    has_custom_base_price INTEGER NOT NULL DEFAULT 0,
    sold_price INTEGER NOT NULL DEFAULT 0,
    sold_team_id INTEGER DEFAULT NULL,
    sold_at TEXT DEFAULT NULL,
    drawn_at TEXT DEFAULT NULL,
    is_retained INTEGER NOT NULL DEFAULT 0,
    assigned_role TEXT DEFAULT '',
    stats_text TEXT DEFAULT '',
    custom_fields_json TEXT DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS bids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tournament_id INTEGER NOT NULL,
    player_id INTEGER NOT NULL,
    team_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tournament_id INTEGER NOT NULL,
    actor_user_id INTEGER DEFAULT NULL,
    actor_name TEXT NOT NULL DEFAULT 'System',
    action TEXT NOT NULL,
    details TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tournament_visitors (
    tournament_id INTEGER NOT NULL,
    viewer_id TEXT NOT NULL,
    first_seen_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    views_count INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (tournament_id, viewer_id),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE
  );
`;

function openSqliteAt(dbPath) {
  const db = new DatabaseSyncCtor(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(hasBlobStorage ? 'PRAGMA journal_mode = DELETE;' : 'PRAGMA journal_mode = WAL;');
  db.exec(SQLITE_SCHEMA_SQL);

  const ensureColumn = (tableName, colName, colDef) => {
    const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
    if (!cols.some((c) => c.name === colName)) {
      db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colDef}`);
    }
  };
  ensureColumn('teams', 'icon_name', "TEXT DEFAULT ''");
  ensureColumn('teams', 'icon_image_url', "TEXT DEFAULT ''");
  ensureColumn('teams', 'icon_role', "TEXT DEFAULT ''");
  ensureColumn('teams', 'paddle_token', "TEXT DEFAULT ''");
  ensureColumn('tournaments', 'organiser_whatsapp', "TEXT DEFAULT ''");
  ensureColumn('tournaments', 'avail_mode', "TEXT DEFAULT 'NEXT'");
  ensureColumn('tournaments', 'shot_clock_seconds', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('tournaments', 'bid_deadline_at', 'INTEGER DEFAULT NULL');
  ensureColumn('tournaments', 'paddle_mode', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('tournaments', 'paddle_requests_json', "TEXT DEFAULT '[]'");
  ensureColumn('tournaments', 'set_base_prices_json', "TEXT DEFAULT '{}'");
  ensureColumn('tournaments', 'sponsor_config_json', "TEXT DEFAULT '{\"mode\":\"STATIC\",\"placements\":[\"INFO\"]}'");
  ensureColumn('tournaments', 'visibility', "TEXT NOT NULL DEFAULT 'PUBLIC'");
  ensureColumn('tournaments', 'share_access_token', "TEXT DEFAULT ''");
  ensureColumn('tournaments', 'registration_locked', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('tournaments', 'registration_deadline', "TEXT DEFAULT ''");
  ensureColumn('tournaments', 'registration_lock_on_max', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('tournaments', 'registration_cap_basis', "TEXT NOT NULL DEFAULT 'REGISTERED'");
  ensureColumn('tournaments', 'registration_form_json', 'TEXT DEFAULT NULL');
  ensureColumn('tournaments', 'groups_data_json', 'TEXT DEFAULT NULL');
  ensureColumn('tournaments', 'auction_approved', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('tournaments', 'registration_approved', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('tournaments', 'crowd_saver_mode', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('tournaments', 'auction_date_time', "TEXT DEFAULT ''");
  ensureColumn('tournaments', 'ui_theme', "TEXT NOT NULL DEFAULT 'MIDNIGHT_GOLD'");
  ensureColumn('tournaments', 'card_theme', "TEXT NOT NULL DEFAULT 'ROYAL_GOLD'");
  ensureColumn('tournaments', 'sync_version', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('players', 'is_retained', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('players', 'assigned_role', "TEXT DEFAULT ''");
  ensureColumn('players', 'custom_fields_json', "TEXT DEFAULT '{}'");
  ensureColumn('players', 'photo_hash', "TEXT DEFAULT ''");
  ensureColumn('players', 'payment_hash', "TEXT DEFAULT ''");
  ensureColumn('players', 'has_custom_base_price', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('players', 'drawn_at', 'TEXT DEFAULT NULL');
  ensureColumn('users', 'password_hash', "TEXT DEFAULT ''");
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_players_tournament_lot ON players(tournament_id, lot_number, id);
    CREATE INDEX IF NOT EXISTS idx_teams_tournament ON teams(tournament_id, id);
    CREATE INDEX IF NOT EXISTS idx_bids_tournament_player ON bids(tournament_id, player_id, id);
    CREATE INDEX IF NOT EXISTS idx_audit_tournament ON audit_logs(tournament_id, id);
    CREATE INDEX IF NOT EXISTS idx_organizers_tournament ON tournament_organizers(tournament_id);
    CREATE INDEX IF NOT EXISTS idx_visitors_tournament_last ON tournament_visitors(tournament_id, last_seen_at);
  `);
  sqliteDb = db;
  return db;
}

function withBlobLock(fn) {
  const next = blobMutex.then(fn, fn);
  blobMutex = next.catch(() => {});
  return next;
}

async function syncDbFromBlobUnlocked(force = false) {
  if (!hasBlobStorage || isPostgres || !sqliteDbPath) return;
  if (!force && Date.now() - lastBlobSyncAt < 350) return;
  try {
    const result = await get(BLOB_DB_KEY, {
      access: 'private',
      useCache: false,
      ifNoneMatch: lastBlobEtag || undefined,
    });
    if (result?.statusCode === 200 && result.stream) {
      const arrBuf = await new Response(result.stream).arrayBuffer();
      const buf = Buffer.from(arrBuf);
      if (buf.length > 0) {
        try {
          sqliteDb?.close();
        } catch {
          // ignore
        }
        sqliteDb = null;
        for (const suffix of ['-wal', '-shm']) {
          try {
            fs.unlinkSync(`${sqliteDbPath}${suffix}`);
          } catch {
            // ignore
          }
        }
        fs.writeFileSync(sqliteDbPath, buf);
        openSqliteAt(sqliteDbPath);
      }
      lastBlobEtag = result.blob?.etag || lastBlobEtag;
    } else if (result?.statusCode === 304 && result.blob?.etag) {
      lastBlobEtag = result.blob.etag;
    }
    lastBlobSyncAt = Date.now();
  } catch (err) {
    console.warn('[LELOM Blob Sync Warning]', err?.message || err);
  }
}

async function syncDbFromBlob(force = false) {
  if (!hasBlobStorage || isPostgres || !sqliteDbPath) return;
  if (!force && Date.now() - lastBlobSyncAt < 350) return;
  return withBlobLock(() => syncDbFromBlobUnlocked(force));
}

async function persistDbToBlobUnlocked() {
  if (!hasBlobStorage || isPostgres || !sqliteDbPath) return;
  const buf = fs.readFileSync(sqliteDbPath);
  const uploaded = await put(BLOB_DB_KEY, buf, {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
  });
  lastBlobEtag = uploaded?.etag || lastBlobEtag;
  lastBlobSyncAt = Date.now();
}

function isTransientPgError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return (
    code === '08P01' ||
    code === '08006' ||
    code === '08003' ||
    code === '57P01' ||
    /Query read timeout|Connection terminated|timeout expired|server conn crashed|ECONNRESET|ETIMEDOUT/i.test(msg)
  );
}

function getOrCreatePgPool() {
  if (!pgPool && isPostgres) {
    const isLocalPg = PG_URL.includes('localhost') || PG_URL.includes('127.0.0.1');
    pgPool = new Pool({
      connectionString: PG_URL,
      ssl: isLocalPg ? false : { rejectUnauthorized: false },
      max: 3,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 10000,
      statement_timeout: 25000,
      query_timeout: 25000,
    });
    pgPool.on('error', () => {
      // Prevent unhandled pool errors on idle serverless connections
    });
    attachDatabasePool(pgPool);
  }
  return pgPool;
}

async function pgQueryWithRetry(sql, params = []) {
  const pool = getOrCreatePgPool();
  const pgSql = toPgSql(sql);
  try {
    return await pool.query(pgSql, params);
  } catch (err) {
    if (isTransientPgError(err)) {
      await new Promise((r) => setTimeout(r, 220));
      return await pool.query(pgSql, params);
    }
    throw err;
  }
}

export async function ensurePoolReady() {
  if (isPostgres) {
    getOrCreatePgPool();
    return;
  }
  await ensureDbReady();
}

async function backfillPlayerMediaHashes() {
  const idRows = await (isPostgres
    ? pgPool
        .query(
          "SELECT id FROM players WHERE (photo_hash IS NULL OR photo_hash = '') OR (payment_hash IS NULL OR payment_hash = '') ORDER BY id ASC LIMIT 40"
        )
        .then((r) => r.rows)
    : Promise.resolve(
        sqliteDb
          .prepare(
            "SELECT id FROM players WHERE (photo_hash IS NULL OR photo_hash = '') OR (payment_hash IS NULL OR payment_hash = '') ORDER BY id ASC LIMIT 40"
          )
          .all()
      ));

  if (!idRows || idRows.length === 0) return;
  let updated = 0;

  for (const { id } of idRows) {
    const r = isPostgres
      ? (await pgPool.query('SELECT id, photo_url, payment_screenshot_url, photo_hash, payment_hash FROM players WHERE id = $1', [id])).rows[0]
      : sqliteDb.prepare('SELECT id, photo_url, payment_screenshot_url, photo_hash, payment_hash FROM players WHERE id = ?').get(id);
    if (!r) continue;
    const needsPhoto = !r.photo_hash && String(r.photo_url || '').startsWith('data:');
    const needsPay = !r.payment_hash && String(r.payment_screenshot_url || '').startsWith('data:');
    if (!needsPhoto && !needsPay) continue;
    const pHash = r.photo_hash || mediaDigest(r.photo_url);
    const payHash = r.payment_hash || mediaDigest(r.payment_screenshot_url);
    if (isPostgres) {
      await pgPool.query('UPDATE players SET photo_hash = $1, payment_hash = $2 WHERE id = $3', [
        pHash,
        payHash,
        r.id,
      ]);
    } else {
      sqliteDb
        .prepare('UPDATE players SET photo_hash = ?, payment_hash = ? WHERE id = ?')
        .run(pHash, payHash, r.id);
    }
    updated += 1;
  }
  if (updated > 0 && !isPostgres && hasBlobStorage) {
    await withBlobLock(() => persistDbToBlobUnlocked());
  }
}

async function migrateBlobSqliteToPostgresIfEmpty() {
  if (!isPostgres || !process.env.BLOB_READ_WRITE_TOKEN) return;

  // Lock-free fast-path: skip connecting/locking once Postgres already has users or tournaments
  try {
    const existsRes = await pgPool.query(
      'SELECT (EXISTS(SELECT 1 FROM users) OR EXISTS(SELECT 1 FROM tournaments)) AS has_data'
    );
    if (existsRes.rows[0]?.has_data) return;
  } catch {
    return;
  }

  const client = await pgPool.connect();
  const tmpPath = `/tmp/lelom-blob-migrate-${process.pid}.db`;
  try {
    const countsRes = await client.query(
      'SELECT (SELECT COUNT(*)::int FROM users) AS uc, (SELECT COUNT(*)::int FROM tournaments) AS tc'
    );
    const { uc, tc } = countsRes.rows[0] || { uc: 0, tc: 0 };
    if (uc > 0 || tc > 0) return;

    const blobRes = await get(BLOB_DB_KEY, { access: 'private', useCache: false });
    if (!blobRes || blobRes.statusCode !== 200 || !blobRes.stream) return;

    const ab = await new Response(blobRes.stream).arrayBuffer();
    const buf = Buffer.from(ab);
    if (buf.length === 0) return;

    fs.writeFileSync(tmpPath, buf);
    const { DatabaseSync } = await import('node:sqlite');
    const srcDb = new DatabaseSync(tmpPath);

    try {
      const safeAll = (table) => {
        try {
          return srcDb.prepare(`SELECT * FROM ${table}`).all();
        } catch {
          return [];
        }
      };

      const usersRows = safeAll('users');
      const otpRows = safeAll('auth_otps');
      const tournamentRows = safeAll('tournaments');
      const orgRows = safeAll('tournament_organizers');
      const teamRows = safeAll('teams');
      const playerRows = safeAll('players');
      const bidRows = safeAll('bids');
      const auditRows = safeAll('audit_logs');

      if (usersRows.length === 0 && tournamentRows.length === 0) return;

      try {
        await client.query('BEGIN');
        // Transaction-scoped advisory lock avoids holding session locks over PgBouncer
        await client.query('SELECT pg_advisory_xact_lock(88421077)');
        const doubleCheck = await client.query(
          'SELECT (EXISTS(SELECT 1 FROM users) OR EXISTS(SELECT 1 FROM tournaments)) AS has_data'
        );
        if (doubleCheck.rows[0]?.has_data) {
          await client.query('ROLLBACK');
          return;
        }
        for (const r of usersRows) {
          await client.query(
            'INSERT INTO users (id, name, phone, email, password_hash, created_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
            [r.id, r.name, r.phone, r.email || '', r.password_hash || '', r.created_at || new Date().toISOString()]
          );
        }
        for (const r of otpRows) {
          await client.query(
            'INSERT INTO auth_otps (id, phone, otp_hash, expires_at, attempts, used, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING',
            [r.id, r.phone, r.otp_hash, r.expires_at, r.attempts || 0, r.used || 0, r.created_at || new Date().toISOString()]
          );
        }
        for (const r of tournamentRows) {
          await client.query(
            `INSERT INTO tournaments (
              id, code, name, sport, status, date_time, venue, currency_symbol, max_teams, max_players,
              budget_per_team, base_bid, bid_increment, increment_rules_json, auction_sets_json, set_base_prices_json,
              min_squad_size, max_squad_size, logo_url, banner_url, payment_required, registration_fee,
              upi_id, upi_payee_name, upi_phone, upi_qr_url, auctioneer_name, auctioneer_image_url,
              sponsors_json, sponsor_config_json, prize_pool, match_format, helpline, organiser_whatsapp,
              avail_mode, shot_clock_seconds, bid_deadline_at, paddle_mode, paddle_requests_json,
              owner_user_id, panel_invite_token, visibility, share_access_token,
              registration_locked, registration_deadline, registration_lock_on_max, registration_cap_basis,
              registration_form_json, groups_data_json, active_player_id, current_bid, leading_team_id,
              last_event_json, created_at
            ) VALUES (
              $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
              $11,$12,$13,$14,$15,$16,
              $17,$18,$19,$20,$21,$22,
              $23,$24,$25,$26,$27,$28,
              $29,$30,$31,$32,$33,$34,
              $35,$36,$37,$38,$39,
              $40,$41,$42,$43,
              $44,$45,$46,$47,
              $48,$49,$50,$51,$52,
              $53,$54
            ) ON CONFLICT (id) DO NOTHING`,
            [
              r.id, r.code, r.name, r.sport || 'cricket', r.status || 'UPCOMING', r.date_time || '', r.venue || '',
              r.currency_symbol || '₹', r.max_teams ?? 12, r.max_players ?? 120,
              r.budget_per_team ?? 100000, r.base_bid ?? 1000, r.bid_increment ?? 1000,
              r.increment_rules_json || '[]', r.auction_sets_json || '[]', r.set_base_prices_json || '{}',
              r.min_squad_size ?? 7, r.max_squad_size ?? 11, r.logo_url || '', r.banner_url || '',
              r.payment_required ?? 1, r.registration_fee ?? 500,
              r.upi_id || '', r.upi_payee_name || '', r.upi_phone || '', r.upi_qr_url || '',
              r.auctioneer_name || '', r.auctioneer_image_url || '',
              r.sponsors_json || '[]', r.sponsor_config_json || '{"mode":"STATIC","placements":["INFO"]}',
              r.prize_pool || '', r.match_format || '', r.helpline || '', r.organiser_whatsapp || '',
              r.avail_mode || 'NEXT', r.shot_clock_seconds ?? 0, r.bid_deadline_at ?? null,
              r.paddle_mode ?? 0, r.paddle_requests_json || '[]',
              r.owner_user_id, r.panel_invite_token, r.visibility || 'PUBLIC', r.share_access_token || '',
              r.registration_locked ?? 0, r.registration_deadline || '', r.registration_lock_on_max ?? 1,
              r.registration_cap_basis || 'REGISTERED', r.registration_form_json ?? null, r.groups_data_json ?? null,
              r.active_player_id ?? null, r.current_bid ?? 0, r.leading_team_id ?? null,
              r.last_event_json ?? null, r.created_at || new Date().toISOString(),
            ]
          );
        }
        for (const r of orgRows) {
          await client.query(
            'INSERT INTO tournament_organizers (id, tournament_id, user_id, name, phone, email, role, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING',
            [r.id, r.tournament_id, r.user_id ?? null, r.name, r.phone, r.email || '', r.role || 'PANEL', r.created_at || new Date().toISOString()]
          );
        }
        for (const r of teamRows) {
          await client.query(
            `INSERT INTO teams (
              id, tournament_id, name, short_name, color, logo_url, owner_name, owner_image_url,
              co_owner_name, co_owner_image_url, sponsor_name, sponsor_logo_url,
              icon_name, icon_image_url, icon_role, paddle_token, budget, created_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) ON CONFLICT (id) DO NOTHING`,
            [
              r.id, r.tournament_id, r.name, r.short_name || '', r.color || '#eab308', r.logo_url || '',
              r.owner_name || '', r.owner_image_url || '', r.co_owner_name || '', r.co_owner_image_url || '',
              r.sponsor_name || '', r.sponsor_logo_url || '', r.icon_name || '', r.icon_image_url || '',
              r.icon_role || '', r.paddle_token || '', r.budget ?? 100000, r.created_at || new Date().toISOString(),
            ]
          );
        }
        for (const r of playerRows) {
          const pHash = r.photo_hash || mediaDigest(r.photo_url);
          const payHash = r.payment_hash || mediaDigest(r.payment_screenshot_url);
          await client.query(
            `INSERT INTO players (
              id, tournament_id, lot_number, player_code, name, phone, place, category,
              jersey_size, jersey_name, jersey_number, photo_url, photo_hash, payment_screenshot_url, payment_hash,
              payment_status, approval_status, auction_status, auction_set, base_price, has_custom_base_price,
              sold_price, sold_team_id, sold_at, is_retained, assigned_role, stats_text, custom_fields_json, created_at
            ) VALUES (
              $1,$2,$3,$4,$5,$6,$7,$8,
              $9,$10,$11,$12,$13,$14,$15,
              $16,$17,$18,$19,$20,$21,
              $22,$23,$24,$25,$26,$27,$28,$29
            ) ON CONFLICT (id) DO NOTHING`,
            [
              r.id, r.tournament_id, r.lot_number ?? 1, r.player_code || '', r.name, r.phone || '', r.place || '',
              r.category || 'ALLROUNDER', r.jersey_size || 'Medium', r.jersey_name || '', r.jersey_number || '',
              r.photo_url || '', pHash, r.payment_screenshot_url || '', payHash,
              r.payment_status || 'NOT_REQUIRED', r.approval_status || 'PENDING', r.auction_status || 'YET_TO_CALL',
              r.auction_set || '', r.base_price ?? 1000, r.has_custom_base_price ?? 0, r.sold_price ?? 0, r.sold_team_id ?? null, r.sold_at ?? null,
              r.is_retained ?? 0, r.assigned_role || '', r.stats_text || '', r.custom_fields_json || '{}', r.created_at || new Date().toISOString(),
            ]
          );
        }
        for (const r of bidRows) {
          await client.query(
            'INSERT INTO bids (id, tournament_id, player_id, team_id, amount, created_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING',
            [r.id, r.tournament_id, r.player_id, r.team_id, r.amount, r.created_at || new Date().toISOString()]
          );
        }
        for (const r of auditRows) {
          await client.query(
            'INSERT INTO audit_logs (id, tournament_id, actor_user_id, actor_name, action, details, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING',
            [r.id, r.tournament_id, r.actor_user_id ?? null, r.actor_name || 'System', r.action, r.details || '', r.created_at || new Date().toISOString()]
          );
        }

        for (const table of ['users', 'auth_otps', 'tournaments', 'tournament_organizers', 'teams', 'players', 'bids', 'audit_logs']) {
          await client.query(
            `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), (SELECT COUNT(*) > 0 FROM ${table}))`
          );
        }

        await client.query('COMMIT');
        console.log(
          `[LELOM Migration] Migrated ${usersRows.length} users, ${tournamentRows.length} tournaments, ${teamRows.length} teams, ${playerRows.length} players from Vercel Blob SQLite to Postgres.`
        );
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      }
    } finally {
      try {
        srcDb.close();
      } catch {
        // ignore
      }
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    }
  } catch (err) {
    console.warn('[LELOM Migration Warning]', err?.message || err);
  } finally {
    client.release();
  }
}

async function ensureDbReady() {
  if (!initPromise) {
    initPromise = (async () => {
      if (isPostgres) {
        const pool = getOrCreatePgPool();
        // Lock-free schema check on cold start checks latest added table/column before running DDL
        const colCheck = await pool.query(
          "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tournament_visitors' LIMIT 1"
        );
        if (colCheck.rowCount === 0) {
          await pool.query(PG_SCHEMA_SQL);
          await migrateBlobSqliteToPostgresIfEmpty();
          await backfillPlayerMediaHashes();
        }
      } else {
        const { DatabaseSync } = await import('node:sqlite');
        DatabaseSyncCtor = DatabaseSync;
        const dataDir = process.env.VERCEL
          ? '/tmp/lelom-data'
          : path.resolve(process.cwd(), 'data');
        if (!fs.existsSync(dataDir)) {
          fs.mkdirSync(dataDir, { recursive: true });
        }
        sqliteDbPath = path.join(dataDir, 'auction.db');
        if (hasBlobStorage) {
          await syncDbFromBlob(true);
        }
        if (!sqliteDb) {
          openSqliteAt(sqliteDbPath);
        }
        await backfillPlayerMediaHashes();
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function syncDbOnRequest() {
  await ensureDbReady();
  if (hasBlobStorage) {
    await syncDbFromBlob(false);
  }
}

export async function queryMediaOne(sql, params = []) {
  await ensurePoolReady();
  if (isPostgres) {
    const res = await pgQueryWithRetry(sql, params);
    return res.rows[0] || null;
  }
  return sqliteDb.prepare(sql).get(...params) || null;
}

export async function queryAll(sql, params = []) {
  await ensureDbReady();
  if (isPostgres) {
    const res = await pgQueryWithRetry(sql, params);
    return res.rows;
  }
  return sqliteDb.prepare(sql).all(...params);
}

export async function queryOne(sql, params = []) {
  await ensureDbReady();
  if (isPostgres) {
    const res = await pgQueryWithRetry(sql, params);
    return res.rows[0] || null;
  }
  return sqliteDb.prepare(sql).get(...params) || null;
}

export async function execute(sql, params = []) {
  await ensureDbReady();
  if (isPostgres) {
    const res = await pgPool.query(toPgSql(sql), params);
    return { changes: res.rowCount || 0 };
  }
  if (hasBlobStorage) {
    return withBlobLock(async () => {
      await syncDbFromBlobUnlocked(true);
      const info = sqliteDb.prepare(sql).run(...params);
      await persistDbToBlobUnlocked();
      return { changes: Number(info.changes || 0) };
    });
  }
  const info = sqliteDb.prepare(sql).run(...params);
  return { changes: Number(info.changes || 0) };
}

export async function insertRow(sql, params = []) {
  await ensureDbReady();
  if (isPostgres) {
    const res = await pgPool.query(`${toPgSql(sql)} RETURNING id`, params);
    return { lastInsertRowid: Number(res.rows[0]?.id || 0) };
  }
  if (hasBlobStorage) {
    return withBlobLock(async () => {
      await syncDbFromBlobUnlocked(true);
      const info = sqliteDb.prepare(sql).run(...params);
      await persistDbToBlobUnlocked();
      return { lastInsertRowid: Number(info.lastInsertRowid) };
    });
  }
  const info = sqliteDb.prepare(sql).run(...params);
  return { lastInsertRowid: Number(info.lastInsertRowid) };
}

export async function recordAuditLog({ tournamentId, user = null, action, details = '' }) {
  if (!tournamentId || !action) return;
  try {
    await execute(
      'INSERT INTO audit_logs (tournament_id, actor_user_id, actor_name, action, details) VALUES (?, ?, ?, ?, ?)',
      [
        tournamentId,
        user?.id || null,
        String(user?.name || 'Organiser'),
        String(action),
        String(details || '').slice(0, 500),
      ]
    );
  } catch (err) {
    console.warn('[LELOM Audit Log Warning]', err?.message || err);
  }
}

export async function notifyTournamentUpdate(code) {
  if (!isPostgres || !code || process.env.VERCEL) return;
  try {
    await ensureDbReady();
    await pgPool.query("SELECT pg_notify('lelom_auction', $1)", [String(code).toUpperCase()]);
  } catch {
    // non-fatal if notify fails
  }
}

export function startPgListener(onTournamentCode) {
  if (!isPostgres || listenerStarted || !PG_DIRECT_URL || process.env.VERCEL) return;
  listenerStarted = true;

  const connect = async () => {
    const isLocalPg = PG_DIRECT_URL.includes('localhost') || PG_DIRECT_URL.includes('127.0.0.1');
    const client = new Client({
      connectionString: PG_DIRECT_URL,
      ssl: isLocalPg ? false : { rejectUnauthorized: false },
    });
    client.on('notification', (msg) => {
      if (msg.channel === 'lelom_auction' && msg.payload) {
        Promise.resolve(onTournamentCode(String(msg.payload).toUpperCase())).catch(() => {});
      }
    });
    client.on('error', () => {
      try {
        client.end().catch(() => {});
      } catch {
        // ignore
      }
    });
    client.on('end', () => {
      setTimeout(connect, 3000).unref?.();
    });
    try {
      await client.connect();
      await client.query('LISTEN lelom_auction');
    } catch {
      setTimeout(connect, 5000).unref?.();
    }
  };

  connect();
}

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function normalizeSponsorConfig(raw) {
  const obj = typeof raw === 'string' ? parseJsonSafe(raw, null) : raw;
  const mode = String(obj?.mode || 'STATIC').toUpperCase() === 'DYNAMIC' ? 'DYNAMIC' : 'STATIC';
  const placements = Array.isArray(obj?.placements)
    ? obj.placements.map((p) => String(p).toUpperCase()).filter(Boolean)
    : ['INFO'];
  const showAuctioneerOnHome = obj?.showAuctioneerOnHome === undefined ? true : Boolean(obj.showAuctioneerOnHome);
  const cardLayout = String(obj?.cardLayout || 'VERTICAL').toUpperCase() === 'HORIZONTAL' ? 'HORIZONTAL' : 'VERTICAL';
  return { mode, placements, showAuctioneerOnHome, cardLayout };
}

export function normalizeVisibility(raw) {
  const v = String(raw || 'PUBLIC').toUpperCase();
  if (v === 'UNLISTED' || v === 'PRIVATE' || v === 'PUBLIC') return v;
  return 'PUBLIC';
}

function timingSafeTextEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function isUserTournamentOrganizer(tournament, user) {
  if (!tournament || !user) return false;
  if (Number(tournament.owner_user_id) === Number(user.id)) return true;
  const cleanEmail = String(user.email || '').trim().toLowerCase();
  const panelMember = await queryOne(
    "SELECT id FROM tournament_organizers WHERE tournament_id = ? AND (user_id = ? OR (email != '' AND LOWER(email) = LOWER(?)))",
    [tournament.id, user.id, cleanEmail]
  );
  return Boolean(panelMember);
}

export function canAccessTournamentViewer(tournament, { isOrganizer = false, shareKey = '' } = {}) {
  if (!tournament) return false;
  if (isOrganizer) return true;
  const vis = normalizeVisibility(tournament.visibility);
  if (vis === 'PUBLIC') return true;
  if (vis === 'UNLISTED') {
    return timingSafeTextEqual(shareKey, tournament.share_access_token);
  }
  return false;
}

function pgMediaProj(col) {
  return `CASE WHEN ${col} LIKE 'data:%' THEN '' ELSE ${col} END AS ${col}, CASE WHEN ${col} LIKE 'data:%' THEN SUBSTR(MD5(${col}), 1, 12) ELSE '' END AS ${col}_digest`;
}

const TOURNAMENT_META_COLS = `
  id, code, name, sport, status, date_time, auction_date_time, venue, currency_symbol,
  max_teams, max_players, budget_per_team, base_bid, bid_increment,
  increment_rules_json, auction_sets_json, set_base_prices_json, min_squad_size, max_squad_size,
  payment_required, registration_fee, upi_id, upi_payee_name, upi_phone,
  auctioneer_name, sponsor_config_json, prize_pool, match_format, helpline, organiser_whatsapp,
  avail_mode, shot_clock_seconds, bid_deadline_at, paddle_mode, paddle_requests_json,
  owner_user_id, panel_invite_token, visibility, share_access_token,
  registration_locked, registration_deadline, registration_lock_on_max, registration_cap_basis,
  registration_form_json, groups_data_json, ui_theme, card_theme, sync_version,
  auction_approved, registration_approved, crowd_saver_mode,
  active_player_id, current_bid, leading_team_id, last_event_json, created_at
`;

const PG_TOURNAMENT_MEDIA_SAFE_COLS = `
  ${TOURNAMENT_META_COLS},
  sponsors_json,
  ${pgMediaProj('logo_url')},
  ${pgMediaProj('banner_url')},
  ${pgMediaProj('upi_qr_url')},
  ${pgMediaProj('auctioneer_image_url')}
`;

function rewriteTournamentMediaFields(tournament, sponsorsList) {
  const tid = tournament.id;
  return {
    logo_url: buildMediaUrl({
      kind: 'tournament',
      tournamentId: tid,
      recordId: tid,
      field: 'logo',
      rawUrl: tournament.logo_url,
      digest: tournament.logo_url_digest || '',
    }),
    banner_url: buildMediaUrl({
      kind: 'tournament',
      tournamentId: tid,
      recordId: tid,
      field: 'banner',
      rawUrl: tournament.banner_url,
      digest: tournament.banner_url_digest || '',
    }),
    upi_qr_url: buildMediaUrl({
      kind: 'tournament',
      tournamentId: tid,
      recordId: tid,
      field: 'upi_qr',
      rawUrl: tournament.upi_qr_url,
      digest: tournament.upi_qr_url_digest || '',
    }),
    auctioneer_image_url: buildMediaUrl({
      kind: 'tournament',
      tournamentId: tid,
      recordId: tid,
      field: 'auctioneer_image',
      rawUrl: tournament.auctioneer_image_url,
      digest: tournament.auctioneer_image_url_digest || '',
    }),
    sponsors: (Array.isArray(sponsorsList) ? sponsorsList : []).map((sp) => ({
      ...sp,
      logo_url: buildMediaUrl({
        kind: 'tournament',
        tournamentId: tid,
        recordId: tid,
        field: 'sponsor',
        rawUrl: sp?.logo_url || '',
      }),
    })),
  };
}

export async function getTournamentsMediaSafeRows() {
  if (!isPostgres) {
    return queryAll('SELECT * FROM tournaments ORDER BY created_at DESC, id DESC');
  }
  return queryAll(`SELECT ${PG_TOURNAMENT_MEDIA_SAFE_COLS} FROM tournaments ORDER BY created_at DESC, id DESC`);
}

// Short-lived per-process caches eliminate repeated multi-MB Postgres egress across polls/viewers
const snapshotMemoryCache = new Map();
let publicListMemoryCache = null;

export function invalidateTournamentCaches() {
  snapshotMemoryCache.clear();
  publicListMemoryCache = null;
}

export async function bumpTournamentSyncVersion(codeOrId) {
  snapshotMemoryCache.clear();
  publicListMemoryCache = null;
  if (typeof codeOrId === 'number') {
    await execute('UPDATE tournaments SET sync_version = COALESCE(sync_version, 1) + 1 WHERE id = ?', [codeOrId]);
  } else {
    await execute('UPDATE tournaments SET sync_version = COALESCE(sync_version, 1) + 1 WHERE UPPER(code) = UPPER(?)', [
      String(codeOrId || ''),
    ]);
  }
}

export async function listTournaments(viewerUser = null) {
  if (!viewerUser && publicListMemoryCache && Date.now() < publicListMemoryCache.expiresAt) {
    return publicListMemoryCache.data;
  }

  const [rows, teamCounts, playerStats] = await Promise.all([
    getTournamentsMediaSafeRows(),
    queryAll('SELECT tournament_id, COUNT(*) AS c FROM teams GROUP BY tournament_id'),
    queryAll(
      `SELECT tournament_id,
              SUM(CASE WHEN approval_status != 'REJECTED' THEN 1 ELSE 0 END) AS active_count,
              SUM(CASE WHEN approval_status = 'APPROVED' THEN 1 ELSE 0 END) AS approved_count,
              SUM(CASE WHEN approval_status = 'PENDING' THEN 1 ELSE 0 END) AS pending_count,
              SUM(CASE WHEN approval_status = 'APPROVED' AND auction_status = 'SOLD' AND COALESCE(sold_price, 0) > 0 THEN 1 ELSE 0 END) AS sold_count
       FROM players
       GROUP BY tournament_id`
    ),
  ]);

  const teamCountMap = new Map(teamCounts.map((r) => [Number(r.tournament_id), Number(r.c || 0)]));
  const playerStatMap = new Map(playerStats.map((r) => [Number(r.tournament_id), r]));

  const viewerId = viewerUser ? Number(viewerUser.id) : null;
  const viewerEmail = viewerUser?.email ? String(viewerUser.email).trim().toLowerCase() : '';
  const isSuperAdmin = Boolean(viewerUser?.isSuperAdmin);

  let orgTournamentSet = null;
  if (viewerId && !isSuperAdmin) {
    const orgRows = await queryAll(
      "SELECT tournament_id FROM tournament_organizers WHERE user_id = ? OR (email != '' AND LOWER(email) = LOWER(?))",
      [viewerId, viewerEmail]
    );
    orgTournamentSet = new Set(orgRows.map((r) => Number(r.tournament_id)));
  }

  const mapped = rows
    .map((t) => {
      const canManage =
        isSuperAdmin ||
        Boolean(viewerId && Number(t.owner_user_id) === viewerId) ||
        Boolean(orgTournamentSet && orgTournamentSet.has(Number(t.id)));

      const visibility = normalizeVisibility(t.visibility);
      if (!canManage && visibility !== 'PUBLIC') {
        return null;
      }

      const pStat = playerStatMap.get(Number(t.id)) || {};
      const activeCount = Number(pStat.active_count || 0);
      const approvedCount = Number(pStat.approved_count || 0);
      const registrationStatus = evaluateRegistrationStatus(t, { activeCount, approvedCount });

      const {
        panel_invite_token: _tok,
        share_access_token,
        last_event_json: _lastEv,
        groups_data_json: _groupsRaw,
        sponsors_json: _spRaw,
        logo_url_digest: _ld,
        banner_url_digest: _bd,
        upi_qr_url_digest: _ud,
        auctioneer_image_url_digest: _ad,
        ...safe
      } = t;
      const parsedSponsors = parseJsonSafe(t.sponsors_json, []);
      return {
        ...safe,
        status: resolveTournamentStatus(t),
        ...rewriteTournamentMediaFields(t, parsedSponsors),
        auction_approved: Boolean(Number(t.auction_approved)),
        registration_approved: Boolean(Number(t.registration_approved === undefined ? 1 : t.registration_approved)),
        crowd_saver_mode: Boolean(Number(t.crowd_saver_mode || 0)),
        visibility,
        ...(canManage ? { share_access_token } : {}),
        canManage,
        registrationStatus,
        registration_form: normalizeRegistrationFormConfig(t.registration_form_json),
        sponsor_config: normalizeSponsorConfig(t.sponsor_config_json),
        auction_sets: parseJsonSafe(t.auction_sets_json, []),
        increment_rules: parseJsonSafe(t.increment_rules_json, []),
        teamsCount: teamCountMap.get(Number(t.id)) || 0,
        approvedPlayersCount: approvedCount,
        pendingPlayersCount: canManage ? Number(pStat.pending_count || 0) : 0,
        soldCount: Number(pStat.sold_count || 0),
      };
    })
    .filter(Boolean);

  if (!viewerUser) {
    publicListMemoryCache = { data: mapped, expiresAt: Date.now() + 10000 };
  }
  return mapped;
}

export async function getTournamentLightByCode(code) {
  return queryOne(
    'SELECT id, code, name, sport, status, owner_user_id, visibility, share_access_token, sync_version FROM tournaments WHERE UPPER(code) = UPPER(?)',
    [code]
  );
}

export async function getTournamentMetaByCode(code) {
  return queryOne(`SELECT ${TOURNAMENT_META_COLS} FROM tournaments WHERE UPPER(code) = UPPER(?)`, [code]);
}

export async function getTournamentMediaSafeByCode(code) {
  if (!isPostgres) {
    return getTournamentByCode(code);
  }
  return queryOne(`SELECT ${PG_TOURNAMENT_MEDIA_SAFE_COLS} FROM tournaments WHERE UPPER(code) = UPPER(?)`, [code]);
}

export async function getTournamentByCode(code) {
  return queryOne('SELECT * FROM tournaments WHERE UPPER(code) = UPPER(?)', [code]);
}

export async function getTournamentSnapshot(code, { includeOrganizerPrivate = false } = {}) {
  const tournament = await getTournamentMediaSafeByCode(code);
  if (!tournament) return null;

  const syncVer = Number(tournament.sync_version || 1);
  const cacheKey = `${tournament.id}:${syncVer}:${includeOrganizerPrivate ? 'org' : 'pub'}`;
  const cached = snapshotMemoryCache.get(cacheKey);
  if (cached) {
    if (!includeOrganizerPrivate) return cached;
    return { ...cached, viewerStats: await getTournamentViewerStats(tournament.id) };
  }

  const teamSelectSql = isPostgres
    ? `SELECT id, tournament_id, name, short_name, color, owner_name, co_owner_name,
              sponsor_name, icon_name, icon_role, paddle_token, budget, created_at,
              ${pgMediaProj('logo_url')},
              ${pgMediaProj('owner_image_url')},
              ${pgMediaProj('co_owner_image_url')},
              ${pgMediaProj('sponsor_logo_url')},
              ${pgMediaProj('icon_image_url')}
       FROM teams WHERE tournament_id = ? ORDER BY id ASC`
    : 'SELECT * FROM teams WHERE tournament_id = ? ORDER BY id ASC';

  const playerSelectSql = isPostgres
    ? `SELECT id, tournament_id, lot_number, player_code, name, phone, place, category,
              jersey_size, jersey_name, jersey_number,
              CASE WHEN photo_url LIKE 'data:%' THEN '' ELSE photo_url END AS photo_url_raw,
              CASE WHEN photo_hash IS NOT NULL AND photo_hash != '' THEN photo_hash WHEN photo_url LIKE 'data:%' THEN SUBSTR(MD5(photo_url), 1, 12) ELSE '' END AS photo_hash,
              CASE WHEN payment_screenshot_url LIKE 'data:%' THEN '' ELSE payment_screenshot_url END AS payment_url_raw,
              CASE WHEN payment_screenshot_url != '' THEN 1 ELSE 0 END AS has_payment_proof,
              CASE WHEN payment_hash IS NOT NULL AND payment_hash != '' THEN payment_hash WHEN payment_screenshot_url LIKE 'data:%' THEN SUBSTR(MD5(payment_screenshot_url), 1, 12) ELSE '' END AS payment_hash,
              payment_status, approval_status, auction_status, auction_set, base_price, has_custom_base_price,
              sold_price, sold_team_id, sold_at, drawn_at, is_retained, assigned_role, stats_text, custom_fields_json, created_at
       FROM players WHERE tournament_id = ? ORDER BY lot_number ASC, id ASC`
    : `SELECT id, tournament_id, lot_number, player_code, name, phone, place, category,
              jersey_size, jersey_name, jersey_number,
              CASE WHEN photo_url LIKE 'data:%' AND (photo_hash IS NULL OR photo_hash = '') THEN photo_url WHEN photo_url LIKE 'data:%' THEN '' ELSE photo_url END AS photo_url_raw,
              photo_hash,
              CASE WHEN payment_screenshot_url LIKE 'data:%' AND (payment_hash IS NULL OR payment_hash = '') THEN payment_screenshot_url WHEN payment_screenshot_url LIKE 'data:%' THEN '' ELSE payment_screenshot_url END AS payment_url_raw,
              CASE WHEN payment_screenshot_url != '' THEN 1 ELSE 0 END AS has_payment_proof,
              payment_hash,
              payment_status, approval_status, auction_status, auction_set, base_price, has_custom_base_price,
              sold_price, sold_team_id, sold_at, drawn_at, is_retained, assigned_role, stats_text, custom_fields_json, created_at
       FROM players WHERE tournament_id = ? ORDER BY lot_number ASC, id ASC`;

  const [teams, allPlayers, creator, organizers, auditLogs, bidWarRow] = await Promise.all([
    queryAll(teamSelectSql, [tournament.id]),
    queryAll(playerSelectSql, [tournament.id]),
    queryOne('SELECT phone FROM users WHERE id = ?', [tournament.owner_user_id]),
    includeOrganizerPrivate
      ? queryAll(
          'SELECT id, user_id, name, phone, email, role, created_at FROM tournament_organizers WHERE tournament_id = ? ORDER BY id ASC',
          [tournament.id]
        )
      : Promise.resolve([]),
    includeOrganizerPrivate
      ? queryAll(
          'SELECT id, actor_user_id, actor_name, action, details, created_at FROM audit_logs WHERE tournament_id = ? ORDER BY id DESC LIMIT 50',
          [tournament.id]
        )
      : Promise.resolve([]),
    queryOne(
      `SELECT b.player_id, COUNT(*) AS bid_count
       FROM bids b
       JOIN players p ON p.id = b.player_id
       WHERE b.tournament_id = ? AND p.approval_status = 'APPROVED' AND p.auction_status = 'SOLD' AND COALESCE(p.sold_price, 0) > 0
       GROUP BY b.player_id
       ORDER BY bid_count DESC, MAX(b.id) DESC
       LIMIT 1`,
      [tournament.id]
    ),
  ]);

  const playerPhotoById = new Map();
  const playerPhotoByLot = new Map();
  for (const p of allPlayers) {
    const resolvedPhoto =
      p.photo_url_raw ||
      buildMediaUrl({
        kind: 'player',
        tournamentId: tournament.id,
        recordId: p.id,
        field: 'photo',
        digest: p.photo_hash,
      });
    playerPhotoById.set(p.id, resolvedPhoto);
    if (p.lot_number != null && !playerPhotoByLot.has(p.lot_number)) {
      playerPhotoByLot.set(p.lot_number, resolvedPhoto);
    }
  }

  const teamMap = new Map(teams.map((t) => [t.id, t]));
  const playersByTeam = new Map(teams.map((t) => [t.id, []]));
  for (const p of allPlayers) {
    if (p.approval_status === 'APPROVED' && p.auction_status === 'SOLD' && p.sold_team_id && playersByTeam.has(p.sold_team_id)) {
      playersByTeam.get(p.sold_team_id).push(p);
    }
  }

  const enrichedTeams = teams.map((team) => {
    const squad = playersByTeam.get(team.id) || [];
    const financials = computeTeamFinancials(tournament, team, squad);
    const {
      paddle_token,
      logo_url_digest,
      owner_image_url_digest,
      co_owner_image_url_digest,
      sponsor_logo_url_digest,
      icon_image_url_digest,
      ...publicTeam
    } = team;
    return {
      ...publicTeam,
      logo_url: buildMediaUrl({ kind: 'team', tournamentId: tournament.id, recordId: team.id, field: 'logo', rawUrl: team.logo_url, digest: logo_url_digest || '' }),
      owner_image_url: buildMediaUrl({ kind: 'team', tournamentId: tournament.id, recordId: team.id, field: 'owner_image', rawUrl: team.owner_image_url, digest: owner_image_url_digest || '' }),
      co_owner_image_url: buildMediaUrl({ kind: 'team', tournamentId: tournament.id, recordId: team.id, field: 'co_owner_image', rawUrl: team.co_owner_image_url, digest: co_owner_image_url_digest || '' }),
      sponsor_logo_url: buildMediaUrl({ kind: 'team', tournamentId: tournament.id, recordId: team.id, field: 'sponsor_logo', rawUrl: team.sponsor_logo_url, digest: sponsor_logo_url_digest || '' }),
      icon_image_url: buildMediaUrl({ kind: 'team', tournamentId: tournament.id, recordId: team.id, field: 'icon_image', rawUrl: team.icon_image_url, digest: icon_image_url_digest || '' }),
      ...(includeOrganizerPrivate ? { paddle_token } : {}),
      ...financials,
      squad: squad.map((p) => ({
        id: p.id,
        lot_number: p.lot_number,
        player_code: p.player_code,
        name: p.name,
        place: p.place,
        category: p.category,
        jersey_size: p.jersey_size,
        jersey_name: p.jersey_name,
        jersey_number: p.jersey_number,
        base_price: p.base_price,
        sold_price: p.sold_price,
        photo_url: playerPhotoById.get(p.id) || '',
        auction_set: p.auction_set,
        is_retained: Boolean(p.is_retained),
        assigned_role: p.assigned_role || '',
        stats_text: p.stats_text,
        sold_at: p.sold_at,
      })),
    };
  });

  const registrationFormConfig = normalizeRegistrationFormConfig(tournament.registration_form_json);
  const setBasePricesMap = parseJsonSafe(tournament.set_base_prices_json, {});
  const resolveEffectiveBasePrice = (p) => {
    if (Number(p.has_custom_base_price) === 1 || p.auction_status === 'SOLD') {
      return Number(p.base_price) || Number(tournament.base_bid) || 1000;
    }
    const setOverride = p.auction_set ? Number(setBasePricesMap?.[p.auction_set]) : 0;
    if (Number.isFinite(setOverride) && setOverride >= 50) return setOverride;
    return Number(tournament.base_bid) || 1000;
  };

  const conflicts = includeOrganizerPrivate ? findPlayerConflicts(allPlayers) : null;
  const visiblePlayers = includeOrganizerPrivate
    ? allPlayers
    : allPlayers.filter((p) => p.approval_status === 'APPROVED');

  const enrichedPlayers = visiblePlayers.map((p) => {
    const soldTeam = p.sold_team_id ? teamMap.get(p.sold_team_id) : null;
    const rawCustom = sanitizeCustomFieldValues(p.custom_fields_json);
    const effectiveBasePrice = resolveEffectiveBasePrice(p);
    const baseObj = {
      id: p.id,
      tournament_id: p.tournament_id,
      lot_number: p.lot_number,
      player_code: p.player_code,
      name: p.name,
      place: p.place,
      category: p.category,
      jersey_size: p.jersey_size,
      jersey_name: p.jersey_name,
      jersey_number: p.jersey_number,
      photo_url: playerPhotoById.get(p.id) || '',
      payment_status: p.payment_status,
      approval_status: p.approval_status,
      auction_status: p.auction_status,
      auction_set: p.auction_set,
      base_price: effectiveBasePrice,
      has_custom_base_price: Boolean(Number(p.has_custom_base_price)),
      sold_price: p.sold_price,
      sold_team_id: p.sold_team_id,
      sold_at: p.sold_at,
      drawn_at: p.drawn_at || '',
      is_retained: Boolean(p.is_retained),
      assigned_role: p.assigned_role || '',
      stats_text: p.stats_text,
      custom_fields: includeOrganizerPrivate ? rawCustom : filterPublicCustomFields(rawCustom, registrationFormConfig),
      sold_team_name: soldTeam ? soldTeam.name : null,
      sold_team_short: soldTeam ? soldTeam.short_name : null,
      sold_team_color: soldTeam ? soldTeam.color : null,
    };
    if (includeOrganizerPrivate) {
      const cleanPhone = String(p.phone || '').replace(/[\s\-()]/g, '');
      const cleanJersey = String(p.jersey_number || '').trim().toUpperCase();
      const hasProof = Boolean(Number(p.has_payment_proof));
      const paymentProofUrl = hasProof
        ? p.payment_url_raw ||
          buildMediaUrl({
            kind: 'player',
            tournamentId: tournament.id,
            recordId: p.id,
            field: 'payment_screenshot',
            digest: p.payment_hash,
          })
        : '';
      baseObj.phone = p.phone;
      baseObj.payment_screenshot_url = paymentProofUrl;
      baseObj.has_payment_proof = hasProof;
      baseObj.has_phone_conflict = Boolean(
        p.approval_status !== 'REJECTED' && cleanPhone && conflicts?.duplicatePhones.has(cleanPhone)
      );
      baseObj.has_jersey_conflict = Boolean(
        p.approval_status !== 'REJECTED' && cleanJersey && conflicts?.duplicateJerseys.has(cleanJersey)
      );
    }
    return baseObj;
  });

  const activePlayer = enrichedPlayers.find((p) => p.id === tournament.active_player_id) || null;
  const leadingTeam = enrichedTeams.find((t) => t.id === tournament.leading_team_id) || null;

  let activeBids = [];
  if (activePlayer) {
    activeBids = await queryAll(
      `
      SELECT b.id, b.amount, b.created_at, b.team_id, t.name AS team_name, t.short_name AS team_short, t.color AS team_color
      FROM bids b
      JOIN teams t ON t.id = b.team_id
      WHERE b.tournament_id = ? AND b.player_id = ?
      ORDER BY b.id DESC
      LIMIT 15
    `,
      [tournament.id, activePlayer.id]
    );
  }

  const approvedList = allPlayers.filter((p) => p.approval_status === 'APPROVED');
  const soldPlayers = enrichedPlayers
    .filter((p) => p.approval_status === 'APPROVED' && p.auction_status === 'SOLD' && (Number(p.sold_price) || 0) > 0)
    .sort((a, b) => (b.sold_price || 0) - (a.sold_price || 0));
  const latestSoldRaw = [...soldPlayers].sort(
    (a, b) => String(b.sold_at || '').localeCompare(String(a.sold_at || '')) || (Number(b.id) || 0) - (Number(a.id) || 0)
  )[0] || null;
  const lastSoldTeam = latestSoldRaw?.sold_team_id ? teamMap.get(latestSoldRaw.sold_team_id) : null;
  const lastSoldPlayer = latestSoldRaw
    ? {
        id: latestSoldRaw.id,
        lot_number: latestSoldRaw.lot_number,
        name: latestSoldRaw.name,
        category: latestSoldRaw.category,
        place: latestSoldRaw.place || '',
        photo_url: latestSoldRaw.photo_url || '',
        sold_price: latestSoldRaw.sold_price,
        sold_team_id: latestSoldRaw.sold_team_id,
        sold_team_name: latestSoldRaw.sold_team_name,
        sold_team_short: latestSoldRaw.sold_team_short,
        sold_team_color: latestSoldRaw.sold_team_color,
        sold_team_logo: lastSoldTeam?.logo_url || '',
        sold_at: latestSoldRaw.sold_at || '',
      }
    : null;
  const totalSpent = soldPlayers.reduce((sum, p) => sum + (Number(p.sold_price) || 0), 0);

  const warPlayer = bidWarRow?.player_id
    ? enrichedPlayers.find((p) => p.id === Number(bidWarRow.player_id) && p.approval_status === 'APPROVED')
    : null;
  const biggestBiddingWar = warPlayer
    ? {
        id: warPlayer.id,
        lot_number: warPlayer.lot_number,
        name: warPlayer.name,
        category: warPlayer.category,
        photo_url: warPlayer.photo_url,
        sold_price: warPlayer.sold_price,
        sold_team_name: warPlayer.sold_team_name,
        bidsCount: Number(bidWarRow.bid_count || 0),
      }
    : null;
  const paidSpendingTeams = enrichedTeams
    .filter((t) => (Number(t.spent) || 0) > 0)
    .sort((a, b) => (b.spent || 0) - (a.spent || 0));
  const topSpendingTeam = paidSpendingTeams[0] || null;
  const biggestPurseLeftTeam =
    enrichedTeams.length > 0
      ? [...enrichedTeams].sort((a, b) => (b.remainingPurse || 0) - (a.remainingPurse || 0))[0]
      : null;

  const highlights = {
    mostExpensivePlayer: soldPlayers[0] || null,
    lastSoldPlayer,
    topBuys: soldPlayers.slice(0, 3),
    totalSpent,
    averageSoldPrice: soldPlayers.length > 0 ? Math.round(totalSpent / soldPlayers.length) : 0,
    biggestBiddingWar,
    topSpendingTeam: topSpendingTeam
      ? {
          id: topSpendingTeam.id,
          name: topSpendingTeam.name,
          short_name: topSpendingTeam.short_name,
          color: topSpendingTeam.color,
          spent: topSpendingTeam.spent,
          playersCount: topSpendingTeam.playersCount,
        }
      : null,
    biggestPurseLeftTeam: biggestPurseLeftTeam
      ? {
          id: biggestPurseLeftTeam.id,
          name: biggestPurseLeftTeam.name,
          short_name: biggestPurseLeftTeam.short_name,
          color: biggestPurseLeftTeam.color,
          remainingPurse: biggestPurseLeftTeam.remainingPurse,
          playersCount: biggestPurseLeftTeam.playersCount,
        }
      : null,
  };

  const paidProofCount = allPlayers.filter((p) => Boolean(Number(p.has_payment_proof))).length;
  const paidVerifiedCount = allPlayers.filter(
    (p) => p.approval_status !== 'REJECTED' && String(p.payment_status || '').toUpperCase() === 'PAID'
  ).length;
  const pendingPaymentCount = allPlayers.filter(
    (p) => p.approval_status !== 'REJECTED' && String(p.payment_status || '').toUpperCase() !== 'PAID'
  ).length;
  const regFeeAmount = Number(tournament.registration_fee) || 0;
  const counts = {
    totalRegistered: allPlayers.length,
    pendingApproval: allPlayers.filter((p) => p.approval_status === 'PENDING').length,
    approved: approvedList.length,
    rejected: allPlayers.filter((p) => p.approval_status === 'REJECTED').length,
    sold: approvedList.filter((p) => p.auction_status === 'SOLD' && (Number(p.sold_price) || 0) > 0).length,
    assigned: approvedList.filter((p) => p.auction_status === 'SOLD' && (Number(p.sold_price) || 0) <= 0).length,
    yetToCall: approvedList.filter((p) => p.auction_status === 'YET_TO_CALL').length,
    unsold: approvedList.filter((p) => p.auction_status === 'UNSOLD').length,
    ...(includeOrganizerPrivate
      ? {
          paidProofCount,
          paidVerifiedCount,
          pendingPaymentCount,
          collectedRegistrationFees:
            (paidVerifiedCount > 0 ? paidVerifiedCount : paidProofCount) * regFeeAmount,
          verifiedFeesCollected: paidVerifiedCount * regFeeAmount,
          pendingRegistrationFees: pendingPaymentCount * regFeeAmount,
          phoneConflicts: allPlayers.filter((p) => {
            if (p.approval_status === 'REJECTED') return false;
            const c = String(p.phone || '').replace(/[\s\-()]/g, '');
            return Boolean(c && conflicts?.duplicatePhones.has(c));
          }).length,
          jerseyConflicts: allPlayers.filter((p) => {
            if (p.approval_status === 'REJECTED') return false;
            const j = String(p.jersey_number || '').trim().toUpperCase();
            return Boolean(j && conflicts?.duplicateJerseys.has(j));
          }).length,
        }
      : {}),
  };

  const organiserWhatsapp = tournament.helpline || tournament.upi_phone || creator?.phone || '';
  const {
    panel_invite_token,
    share_access_token,
    last_event_json: _rawLastEv,
    groups_data_json: _rawGroups,
    sponsors_json: _rawSponsors,
    logo_url_digest: _rawLogoDig,
    banner_url_digest: _rawBannerDig,
    upi_qr_url_digest: _rawUpiDig,
    auctioneer_image_url_digest: _rawAucDig,
    ...safeTournament
  } = tournament;
  const parsedSponsors = parseJsonSafe(tournament.sponsors_json, []);
  const teamLogoById = new Map(enrichedTeams.map((tm) => [Number(tm.id), tm.logo_url || '']));
  const rewriteGroupTeamLogo = (tm) => {
    if (!tm || typeof tm !== 'object') return tm;
    const rawLogo = String(tm.logo_url || '');
    if (!rawLogo.startsWith('data:')) return tm;
    return { ...tm, logo_url: teamLogoById.get(Number(tm.id)) || '' };
  };
  let parsedGroupsData = parseJsonSafe(tournament.groups_data_json, null);
  if (parsedGroupsData && typeof parsedGroupsData === 'object') {
    parsedGroupsData = {
      ...parsedGroupsData,
      ...(Array.isArray(parsedGroupsData.groups)
        ? {
            groups: parsedGroupsData.groups.map((grp) => ({
              ...grp,
              teams: Array.isArray(grp.teams) ? grp.teams.map(rewriteGroupTeamLogo) : [],
            })),
          }
        : {}),
      ...(Array.isArray(parsedGroupsData.matches)
        ? {
            matches: parsedGroupsData.matches.map((m) => ({
              ...m,
              ...(m.teamA ? { teamA: rewriteGroupTeamLogo(m.teamA) } : {}),
              ...(m.teamB ? { teamB: rewriteGroupTeamLogo(m.teamB) } : {}),
            })),
          }
        : {}),
      ...(parsedGroupsData.firstMatchDraw && typeof parsedGroupsData.firstMatchDraw === 'object'
        ? {
            firstMatchDraw: {
              ...parsedGroupsData.firstMatchDraw,
              matches: Array.isArray(parsedGroupsData.firstMatchDraw.matches)
                ? parsedGroupsData.firstMatchDraw.matches.map((m) => ({
                    ...m,
                    ...(m.teamA ? { teamA: rewriteGroupTeamLogo(m.teamA) } : {}),
                    ...(m.teamB ? { teamB: rewriteGroupTeamLogo(m.teamB) } : {}),
                  }))
                : [],
            },
          }
        : {}),
    };
  }
  const rawPaddleRequests = parseJsonSafe(tournament.paddle_requests_json, []);
  const paddleRequests = Array.isArray(rawPaddleRequests)
    ? rawPaddleRequests.filter((r) => !activePlayer || Number(r.playerId) === Number(activePlayer.id))
    : [];

  const activeNonRejectedCount = allPlayers.filter((p) => p.approval_status !== 'REJECTED').length;
  const registrationStatus = evaluateRegistrationStatus(tournament, {
    activeCount: activeNonRejectedCount,
    approvedCount: approvedList.length,
  });

  let lastEvent = parseJsonSafe(tournament.last_event_json, null);
  if (lastEvent && typeof lastEvent === 'object') {
    const resolvedLastPhoto =
      (lastEvent.playerId ? playerPhotoById.get(Number(lastEvent.playerId)) : '') ||
      (lastEvent.lotNumber ? playerPhotoByLot.get(Number(lastEvent.lotNumber)) : '') ||
      (String(lastEvent.photoUrl || '').startsWith('data:') ? '' : lastEvent.photoUrl || '');
    const resolvedTeamLogo =
      (lastEvent.teamId ? teamLogoById.get(Number(lastEvent.teamId)) : '') ||
      (String(lastEvent.teamLogo || '').startsWith('data:') ? '' : lastEvent.teamLogo || '');
    lastEvent = { ...lastEvent, photoUrl: resolvedLastPhoto, teamLogo: resolvedTeamLogo };
  }

  const rosterSigRaw = JSON.stringify({
    tid: tournament.id,
    code: tournament.code,
    name: tournament.name,
    status: resolveTournamentStatus(tournament),
    maxTeams: tournament.max_teams,
    maxPlayers: tournament.max_players,
    budget: tournament.budget_per_team,
    baseBid: tournament.base_bid,
    bidInc: tournament.bid_increment,
    counts,
    teamsLen: enrichedTeams.length,
    playersLen: enrichedPlayers.length,
    totalSpent: highlights.totalSpent,
    groups: tournament.groups_data_json ? tournament.groups_data_json.length : 0,
    auditLen: auditLogs.length,
    sponsors: tournament.sponsors_json ? tournament.sponsors_json.length : 0,
    lastSoldAt: lastSoldPlayer?.sold_at || '',
  });
  const rosterSig = crypto.createHash('sha1').update(rosterSigRaw).digest('hex').slice(0, 12);

  const finalSnap = {
    roster_sig: rosterSig,
    tournament: {
      ...safeTournament,
      status: resolveTournamentStatus(tournament),
      ...rewriteTournamentMediaFields(tournament, parsedSponsors),
      auction_approved: Boolean(Number(tournament.auction_approved)),
      registration_approved: Boolean(Number(tournament.registration_approved === undefined ? 1 : tournament.registration_approved)),
      crowd_saver_mode: Boolean(Number(tournament.crowd_saver_mode || 0)),
      visibility: normalizeVisibility(tournament.visibility),
      organiser_whatsapp: organiserWhatsapp,
      ...(includeOrganizerPrivate ? { panel_invite_token, share_access_token } : {}),
      registrationStatus,
      registration_locked: Boolean(tournament.registration_locked),
      registration_lock_on_max:
        tournament.registration_lock_on_max === undefined ? true : Boolean(Number(tournament.registration_lock_on_max)),
      registration_deadline: tournament.registration_deadline || '',
      registration_cap_basis:
        String(tournament.registration_cap_basis || 'REGISTERED').toUpperCase() === 'APPROVED'
          ? 'APPROVED'
          : 'REGISTERED',
      registration_form: registrationFormConfig,
      groups_data: parsedGroupsData,
      sponsor_config: normalizeSponsorConfig(tournament.sponsor_config_json),
      auction_sets: parseJsonSafe(tournament.auction_sets_json, []),
      set_base_prices: parseJsonSafe(tournament.set_base_prices_json, {}),
      increment_rules: parseJsonSafe(tournament.increment_rules_json, []),
      paddle_requests: paddleRequests,
      paddle_mode: Boolean(tournament.paddle_mode),
      shot_clock_seconds: Number(tournament.shot_clock_seconds) || 0,
      bid_deadline_at: tournament.bid_deadline_at ? Number(tournament.bid_deadline_at) : null,
      sync_version: syncVer,
      nextIncrement: getBidIncrementForAmount(tournament, tournament.current_bid || 0),
    },
    counts,
    highlights,
    teams: enrichedTeams,
    players: enrichedPlayers,
    organizers,
    auditLogs,
    activePlayer,
    leadingTeam,
    activeBids,
    lastEvent,
  };
  if (snapshotMemoryCache.size > 30) {
    snapshotMemoryCache.clear();
  }
  snapshotMemoryCache.set(cacheKey, finalSnap);
  if (!includeOrganizerPrivate) return finalSnap;
  return {
    ...finalSnap,
    viewerStats: await getTournamentViewerStats(tournament.id),
  };
}

export async function recordTournamentVisitorPing(tournamentId, viewerId, { countVisit = false } = {}) {
  const tid = Number(tournamentId);
  const vid = String(viewerId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!tid || vid.length < 4) return;
  await ensureDbReady();
  const now = Date.now();
  const inc = countVisit ? 1 : 0;
  await execute(
    `INSERT INTO tournament_visitors (tournament_id, viewer_id, first_seen_at, last_seen_at, views_count)
     VALUES (?, ?, ?, ?, 1)
     ON CONFLICT (tournament_id, viewer_id)
     DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at,
                   views_count = tournament_visitors.views_count + ?`,
    [tid, vid, now, now, inc]
  );
}

export async function getTournamentViewerStats(tournamentId, { liveWindowMs = 60_000 } = {}) {
  const tid = Number(tournamentId);
  if (!tid) return { liveViewers: 0, totalVisitors: 0, totalViews: 0, checkedAt: new Date().toISOString() };
  await ensureDbReady();
  const since = Date.now() - liveWindowMs;
  const row = await queryOne(
    `SELECT COUNT(*) AS total_visitors,
            COALESCE(SUM(views_count), 0) AS total_views,
            COALESCE(SUM(CASE WHEN last_seen_at >= ? THEN 1 ELSE 0 END), 0) AS live_viewers
     FROM tournament_visitors
     WHERE tournament_id = ?`,
    [since, tid]
  );
  return {
    liveViewers: Number(row?.live_viewers || 0),
    totalVisitors: Number(row?.total_visitors || 0),
    totalViews: Number(row?.total_views || 0),
    checkedAt: new Date().toISOString(),
  };
}

export async function getStorageStats() {
  await ensureDbReady();
  const checkedAt = new Date().toISOString();

  if (isPostgres) {
    const [sizeRow, tMediaRow, tmMediaRow, pMediaRow, bidsRow, auditRow] = await Promise.all([
      queryOne('SELECT pg_database_size(current_database()) AS db_bytes'),
      queryOne(
        `SELECT COALESCE(SUM(
          COALESCE(octet_length(logo_url), 0) +
          COALESCE(octet_length(banner_url), 0) +
          COALESCE(octet_length(upi_qr_url), 0) +
          COALESCE(octet_length(auctioneer_image_url), 0) +
          COALESCE(octet_length(sponsors_json), 0)
        ), 0) AS bytes FROM tournaments`
      ),
      queryOne(
        `SELECT COALESCE(SUM(
          COALESCE(octet_length(logo_url), 0) +
          COALESCE(octet_length(owner_image_url), 0) +
          COALESCE(octet_length(co_owner_image_url), 0) +
          COALESCE(octet_length(sponsor_logo_url), 0)
        ), 0) AS bytes FROM teams`
      ),
      queryOne(
        `SELECT COALESCE(SUM(
          COALESCE(octet_length(photo_url), 0) +
          COALESCE(octet_length(payment_screenshot_url), 0)
        ), 0) AS bytes FROM players`
      ),
      queryOne('SELECT COUNT(*) AS c FROM bids'),
      queryOne('SELECT COUNT(*) AS c FROM audit_logs'),
    ]);

    const tournamentMediaBytes = Number(tMediaRow?.bytes || 0);
    const teamMediaBytes = Number(tmMediaRow?.bytes || 0);
    const playerMediaBytes = Number(pMediaRow?.bytes || 0);
    return {
      engine: 'postgres',
      dbBytes: Number(sizeRow?.db_bytes || 0),
      dbLimitBytes: 1024 * 1024 * 1024, // 1 GB Neon Free limit
      mediaBytes: tournamentMediaBytes + teamMediaBytes + playerMediaBytes,
      tournamentMediaBytes,
      teamMediaBytes,
      playerMediaBytes,
      bidsCount: Number(bidsRow?.c || 0),
      auditLogsCount: Number(auditRow?.c || 0),
      computeLimitCuHours: 100,
      hasNewTargetDb: hasSeparateNewTargetDb(),
      checkedAt,
    };
  }

  let dbBytes = 0;
  try {
    if (fs.existsSync(DB_PATH)) dbBytes = fs.statSync(DB_PATH).size;
  } catch {
    dbBytes = 0;
  }
  const [tMediaRow, tmMediaRow, pMediaRow, bidsRow, auditRow] = await Promise.all([
    queryOne(
      `SELECT COALESCE(SUM(
        COALESCE(LENGTH(CAST(logo_url AS BLOB)), 0) +
        COALESCE(LENGTH(CAST(banner_url AS BLOB)), 0) +
        COALESCE(LENGTH(CAST(upi_qr_url AS BLOB)), 0) +
        COALESCE(LENGTH(CAST(auctioneer_image_url AS BLOB)), 0) +
        COALESCE(LENGTH(CAST(sponsors_json AS BLOB)), 0)
      ), 0) AS bytes FROM tournaments`
    ),
    queryOne(
      `SELECT COALESCE(SUM(
        COALESCE(LENGTH(CAST(logo_url AS BLOB)), 0) +
        COALESCE(LENGTH(CAST(owner_image_url AS BLOB)), 0) +
        COALESCE(LENGTH(CAST(co_owner_image_url AS BLOB)), 0) +
        COALESCE(LENGTH(CAST(sponsor_logo_url AS BLOB)), 0)
      ), 0) AS bytes FROM teams`
    ),
    queryOne(
      `SELECT COALESCE(SUM(
        COALESCE(LENGTH(CAST(photo_url AS BLOB)), 0) +
        COALESCE(LENGTH(CAST(payment_screenshot_url AS BLOB)), 0)
      ), 0) AS bytes FROM players`
    ),
    queryOne('SELECT COUNT(*) AS c FROM bids'),
    queryOne('SELECT COUNT(*) AS c FROM audit_logs'),
  ]);
  const tournamentMediaBytes = Number(tMediaRow?.bytes || 0);
  const teamMediaBytes = Number(tmMediaRow?.bytes || 0);
  const playerMediaBytes = Number(pMediaRow?.bytes || 0);
  return {
    engine: 'sqlite',
    dbBytes,
    dbLimitBytes: null,
    mediaBytes: tournamentMediaBytes + teamMediaBytes + playerMediaBytes,
    tournamentMediaBytes,
    teamMediaBytes,
    playerMediaBytes,
    bidsCount: Number(bidsRow?.c || 0),
    auditLogsCount: Number(auditRow?.c || 0),
    computeLimitCuHours: null,
    hasNewTargetDb: false,
    checkedAt,
  };
}

const MIGRATION_TABLES = [
  {
    table: 'users',
    batchSize: 200,
    cols: ['id', 'name', 'phone', 'email', 'password_hash', 'created_at'],
  },
  {
    table: 'auth_otps',
    batchSize: 200,
    cols: ['id', 'phone', 'otp_hash', 'expires_at', 'attempts', 'used', 'created_at'],
  },
  {
    table: 'tournaments',
    batchSize: 20,
    cols: [
      'id', 'code', 'name', 'sport', 'status', 'date_time', 'auction_date_time', 'venue', 'currency_symbol',
      'max_teams', 'max_players', 'budget_per_team', 'base_bid', 'bid_increment',
      'increment_rules_json', 'auction_sets_json', 'set_base_prices_json', 'min_squad_size', 'max_squad_size',
      'logo_url', 'banner_url', 'payment_required', 'registration_fee', 'upi_id', 'upi_payee_name', 'upi_phone', 'upi_qr_url',
      'auctioneer_name', 'auctioneer_image_url', 'sponsors_json', 'sponsor_config_json', 'prize_pool', 'match_format',
      'helpline', 'organiser_whatsapp', 'avail_mode', 'shot_clock_seconds', 'bid_deadline_at', 'paddle_mode', 'paddle_requests_json',
      'owner_user_id', 'panel_invite_token', 'visibility', 'share_access_token', 'registration_locked', 'registration_deadline',
      'registration_lock_on_max', 'registration_cap_basis', 'registration_form_json', 'groups_data_json',
      'ui_theme', 'card_theme', 'sync_version', 'auction_approved', 'registration_approved', 'crowd_saver_mode',
      'active_player_id', 'current_bid', 'leading_team_id', 'last_event_json', 'created_at',
    ],
  },
  {
    table: 'tournament_organizers',
    batchSize: 200,
    cols: ['id', 'tournament_id', 'user_id', 'name', 'phone', 'email', 'role', 'created_at'],
  },
  {
    table: 'teams',
    batchSize: 50,
    cols: [
      'id', 'tournament_id', 'name', 'short_name', 'color', 'logo_url', 'owner_name', 'owner_image_url',
      'co_owner_name', 'co_owner_image_url', 'sponsor_name', 'sponsor_logo_url',
      'icon_name', 'icon_image_url', 'icon_role', 'paddle_token', 'budget', 'created_at',
    ],
  },
  {
    table: 'players',
    batchSize: 12,
    cols: [
      'id', 'tournament_id', 'lot_number', 'player_code', 'name', 'phone', 'place', 'category',
      'jersey_size', 'jersey_name', 'jersey_number', 'photo_url', 'photo_hash',
      'payment_screenshot_url', 'payment_hash', 'payment_status', 'approval_status', 'auction_status',
      'auction_set', 'base_price', 'has_custom_base_price', 'sold_price', 'sold_team_id', 'sold_at',
      'is_retained', 'assigned_role', 'stats_text', 'custom_fields_json', 'created_at',
    ],
  },
  {
    table: 'bids',
    batchSize: 200,
    cols: ['id', 'tournament_id', 'player_id', 'team_id', 'amount', 'created_at'],
  },
  {
    table: 'audit_logs',
    batchSize: 200,
    cols: ['id', 'tournament_id', 'actor_user_id', 'actor_name', 'action', 'details', 'created_at'],
  },
];

export async function copyPostgresToNewDatabase() {
  if (!isPostgres) {
    throw new Error('Source database is not Postgres.');
  }
  const targetUrl = process.env.NEW_DATABASE_URL_UNPOOLED || process.env.NEW_DATABASE_URL || process.env.NEW_POSTGRES_URL || '';
  if (!targetUrl) {
    throw new Error('NEW_DATABASE_URL is not configured on this deployment.');
  }
  if (!hasSeparateNewTargetDb()) {
    throw new Error('NEW_DATABASE_URL points to the same database that is already active.');
  }

  await ensureDbReady();
  const sourcePool = getOrCreatePgPool();
  const targetPool = new Pool({
    connectionString: targetUrl,
    ssl: { rejectUnauthorized: false },
    max: 2,
    connectionTimeoutMillis: 20000,
    statement_timeout: 55000,
    query_timeout: 55000,
  });

  try {
    await targetPool.query(PG_SCHEMA_SQL);

    for (const { table, cols, batchSize } of MIGRATION_TABLES) {
      let lastId = 0;
      const colList = cols.join(', ');
      while (true) {
        const res = await sourcePool.query(
          `SELECT ${colList} FROM ${table} WHERE id > $1 ORDER BY id ASC LIMIT $2`,
          [lastId, batchSize]
        );
        if (!res.rows || res.rows.length === 0) break;

        const values = [];
        const placeholders = res.rows.map((row, rIdx) => {
          const base = rIdx * cols.length;
          for (const col of cols) {
            values.push(row[col]);
          }
          return `(${cols.map((_, cIdx) => `$${base + cIdx + 1}`).join(', ')})`;
        });

        await targetPool.query(
          `INSERT INTO ${table} (${colList}) VALUES ${placeholders.join(', ')} ON CONFLICT (id) DO NOTHING`,
          values
        );
        lastId = Number(res.rows[res.rows.length - 1].id);
        if (res.rows.length < batchSize) break;
      }

      await targetPool.query(
        `SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), (SELECT COUNT(*) > 0 FROM ${table}))`
      );
    }

    const countQueries = MIGRATION_TABLES.map((t) => `(SELECT COUNT(*)::int FROM ${t.table}) AS ${t.table}`);
    const [srcRes, dstRes] = await Promise.all([
      sourcePool.query(`SELECT ${countQueries.join(', ')}`),
      targetPool.query(`SELECT ${countQueries.join(', ')}`),
    ]);

    return {
      ok: true,
      sourceCounts: srcRes.rows[0] || {},
      targetCounts: dstRes.rows[0] || {},
    };
  } finally {
    await targetPool.end().catch(() => {});
  }
}

export async function recoverDeletedTeamFromBackupAndLogs(tournamentCode, requestedTeamName = '') {
  const t = await getTournamentMetaByCode(tournamentCode);
  if (!t) throw new Error('Tournament not found.');

  let targetName = String(requestedTeamName || '').trim();
  if (!targetName) {
    const delLog = await queryOne(
      "SELECT details FROM audit_logs WHERE tournament_id = ? AND action = 'DELETE_TEAM' ORDER BY id DESC LIMIT 1",
      [t.id]
    );
    if (delLog?.details) {
      targetName = String(delLog.details).replace(/^Deleted team\s+/i, '').trim();
    }
  }
  if (!targetName || /^\d+$/.test(targetName)) {
    targetName = 'FASC COPA';
  }

  const existingTeams = await queryAll('SELECT id, name FROM teams WHERE tournament_id = ?', [t.id]);
  const alreadyExists = existingTeams.find(
    (tm) => String(tm.name || '').trim().toUpperCase() === targetName.toUpperCase()
  );
  if (alreadyExists) {
    throw new Error(`Team "${alreadyExists.name}" already exists (ID ${alreadyExists.id}).`);
  }

  let restoredTeamRow = null;
  const fallbackUrl =
    process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || process.env.NEON_SABI_POSTGRES_URL || '';
  if (isPostgres && fallbackUrl) {
    let sameTarget = false;
    try {
      sameTarget = new URL(fallbackUrl).hostname === new URL(PG_URL).hostname;
    } catch {
      sameTarget = fallbackUrl === PG_URL;
    }
    if (!sameTarget) {
      const oldPool = new Pool({
        connectionString: fallbackUrl,
        ssl: { rejectUnauthorized: false },
        max: 1,
        connectionTimeoutMillis: 15000,
        query_timeout: 20000,
      });
      try {
        const oldRes = await oldPool.query(
          'SELECT * FROM teams WHERE tournament_id = $1 AND UPPER(TRIM(name)) = UPPER(TRIM($2)) LIMIT 1',
          [t.id, targetName]
        );
        restoredTeamRow = oldRes.rows[0] || null;
      } catch {
        restoredTeamRow = null;
      } finally {
        await oldPool.end().catch(() => {});
      }
    }
  }

  let restoredTeamId = null;
  const idFree = restoredTeamRow?.id && !existingTeams.some((tm) => Number(tm.id) === Number(restoredTeamRow.id));

  if (restoredTeamRow && idFree) {
    const teamCols = [
      'id', 'tournament_id', 'name', 'short_name', 'color', 'logo_url', 'owner_name', 'owner_image_url',
      'co_owner_name', 'co_owner_image_url', 'sponsor_name', 'sponsor_logo_url',
      'icon_name', 'icon_image_url', 'icon_role', 'paddle_token', 'budget', 'created_at',
    ];
    await execute(
      `INSERT INTO teams (${teamCols.join(', ')}) VALUES (${teamCols.map(() => '?').join(', ')})`,
      teamCols.map((c) => restoredTeamRow[c] ?? (c === 'budget' ? t.budget_per_team : ''))
    );
    restoredTeamId = Number(restoredTeamRow.id);
    if (isPostgres) {
      await execute(
        "SELECT setval(pg_get_serial_sequence('teams', 'id'), COALESCE((SELECT MAX(id) FROM teams), 1), true)"
      );
    }
  } else {
    const src = restoredTeamRow || {};
    const ins = await insertRow(
      `INSERT INTO teams (
        tournament_id, name, short_name, color, logo_url, owner_name, owner_image_url,
        co_owner_name, co_owner_image_url, sponsor_name, sponsor_logo_url,
        icon_name, icon_image_url, icon_role, paddle_token, budget
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        t.id,
        src.name || targetName,
        src.short_name || targetName.replace(/[^A-Z0-9]/gi, '').slice(0, 4).toUpperCase() || 'TEAM',
        src.color || '#10b981',
        src.logo_url || '',
        src.owner_name || '',
        src.owner_image_url || '',
        src.co_owner_name || '',
        src.co_owner_image_url || '',
        src.sponsor_name || '',
        src.sponsor_logo_url || '',
        src.icon_name || '',
        src.icon_image_url || '',
        src.icon_role || '',
        src.paddle_token || '',
        src.budget ?? t.budget_per_team,
      ]
    );
    restoredTeamId = Number(ins.lastInsertRowid);
  }

  const waitingPlayers = await queryAll(
    "SELECT id, lot_number, name, assigned_role, is_retained FROM players WHERE tournament_id = ? AND approval_status = 'APPROVED' AND auction_status = 'YET_TO_CALL' ORDER BY lot_number ASC, id ASC",
    [t.id]
  );
  const logs = await queryAll(
    "SELECT action, details, created_at FROM audit_logs WHERE tournament_id = ? AND action IN ('SOLD', 'RETAIN_PLAYER') ORDER BY id DESC",
    [t.id]
  );

  const normalizedTarget = targetName.trim().toUpperCase();
  const byLot = new Map();
  for (const row of logs) {
    const det = String(row.details || '').trim();
    if (row.action === 'SOLD') {
      const m = /^#(\d+)\s+(.+?)\s+SOLD\s+to\s+(.+?)\s+for\s+(\d+)(?:\s+\(([A-Z]+)\))?/i.exec(det);
      if (m) {
        const lot = Number(m[1]);
        const teamPart = m[3].trim().toUpperCase();
        if (teamPart === normalizedTarget && !byLot.has(lot)) {
          byLot.set(lot, {
            amount: Number(m[4]),
            isRetained: m[5] ? 1 : 0,
            assignedRole: m[5] ? String(m[5]).toUpperCase() : '',
            soldAt: row.created_at || new Date().toISOString(),
          });
        }
      }
    } else if (row.action === 'RETAIN_PLAYER') {
      const m = /^Retained\s+#(\d+)\s+(.+?)\s+->\s+(.+?)\s+\((\d+)\)(?:\s+\[([A-Z]+)\])?/i.exec(det);
      if (m) {
        const lot = Number(m[1]);
        const teamPart = m[3].trim().toUpperCase();
        if (teamPart === normalizedTarget && !byLot.has(lot)) {
          byLot.set(lot, {
            amount: Number(m[4]),
            isRetained: 1,
            assignedRole: m[5] ? String(m[5]).toUpperCase() : 'RETAINED',
            soldAt: row.created_at || new Date().toISOString(),
          });
        }
      }
    }
  }

  const restoredPlayers = [];
  for (const p of waitingPlayers) {
    const match = byLot.get(Number(p.lot_number));
    if (match) {
      const finalRole = p.assigned_role || match.assignedRole || '';
      await execute(
        "UPDATE players SET auction_status = 'SOLD', is_retained = ?, assigned_role = ?, sold_price = ?, sold_team_id = ?, sold_at = ? WHERE id = ?",
        [match.isRetained || (finalRole ? 1 : 0), finalRole, match.amount, restoredTeamId, match.soldAt, p.id]
      );
      restoredPlayers.push({ id: p.id, lot_number: p.lot_number, name: p.name, amount: match.amount, role: finalRole });
      continue;
    }

    // Fallback: check winning bids on the restored team ID or Captain/Icon role still sitting on YET_TO_CALL
    const bidRow = await queryOne(
      'SELECT MAX(amount) AS max_amt, MAX(created_at) AS last_at FROM bids WHERE tournament_id = ? AND player_id = ? AND team_id = ?',
      [t.id, p.id, restoredTeamId]
    );
    if (Number(bidRow?.max_amt) > 0) {
      const amt = Number(bidRow.max_amt);
      await execute(
        "UPDATE players SET auction_status = 'SOLD', is_retained = 0, sold_price = ?, sold_team_id = ?, sold_at = ? WHERE id = ?",
        [amt, restoredTeamId, bidRow.last_at || new Date().toISOString(), p.id]
      );
      restoredPlayers.push({ id: p.id, lot_number: p.lot_number, name: p.name, amount: amt, role: p.assigned_role || '' });
    } else if (String(p.assigned_role || '').trim() !== '') {
      await execute(
        "UPDATE players SET auction_status = 'SOLD', is_retained = 1, sold_price = 0, sold_team_id = ?, sold_at = ? WHERE id = ?",
        [restoredTeamId, new Date().toISOString(), p.id]
      );
      restoredPlayers.push({ id: p.id, lot_number: p.lot_number, name: p.name, amount: 0, role: p.assigned_role });
    }
  }

  await bumpTournamentSyncVersion(t.code);
  return {
    ok: true,
    teamId: restoredTeamId,
    teamName: restoredTeamRow?.name || targetName,
    restoredTeamDetailsFromBackup: Boolean(restoredTeamRow),
    playersRestoredCount: restoredPlayers.length,
    restoredPlayers,
  };
}

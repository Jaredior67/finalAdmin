import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import pool from '../config/db.js';

// Persistent + in-memory token revocation.
// We store SHA-256 hashes (never raw JWTs) in both an in-memory Map (tokenHash -> expiresAtMs)
// for O(1) checks and in MySQL `revoked_tokens` so logouts survive server restarts.
const revokedTokens = new Map();
const DEFAULT_REVOCATION_TTL_MS = 24 * 60 * 60 * 1000;
let dbPersistenceReady = false;

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function getTokenExpiryMs(token) {
  try {
    const decoded = jwt.decode(token);
    if (decoded && typeof decoded.exp === 'number') {
      return decoded.exp * 1000;
    }
  } catch {
    // Fallback to default TTL
  }
  return Date.now() + DEFAULT_REVOCATION_TTL_MS;
}

function pruneExpiredRevocations(now = Date.now()) {
  for (const [hash, expMs] of revokedTokens) {
    if (expMs <= now) revokedTokens.delete(hash);
  }
}

export function revokeToken(token) {
  if (!token) return;
  const hash = hashToken(token);
  const expMs = getTokenExpiryMs(token);
  revokedTokens.set(hash, expMs);
  if (revokedTokens.size > 10000) pruneExpiredRevocations();

  // Persist to MySQL once the server has initialized DB persistence (avoids opening
  // an idle MySQL pool socket during DB-less unit tests when MySQL is running locally).
  if (dbPersistenceReady) {
    const expiresAt = new Date(expMs);
    pool.query(
      'INSERT IGNORE INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?)',
      [hash, expiresAt]
    ).catch(() => { });
  }
}

export async function loadRevokedTokens() {
  try {
    await pool.query('DELETE FROM revoked_tokens WHERE expires_at < NOW()');
    const [rows] = await pool.query(
      'SELECT token_hash, UNIX_TIMESTAMP(expires_at) * 1000 AS exp_ms FROM revoked_tokens WHERE expires_at >= NOW()'
    );
    for (const row of rows) {
      if (row.token_hash) {
        revokedTokens.set(row.token_hash, Number(row.exp_ms) || (Date.now() + DEFAULT_REVOCATION_TTL_MS));
      }
    }
    dbPersistenceReady = true;
  } catch (err) {
    console.warn('[auth] Could not load persisted revoked_tokens:', err.message);
  }
}

export function isTokenRevoked(token) {
  if (!token) return false;
  const hash = hashToken(token);
  const expMs = revokedTokens.get(hash);
  if (!expMs) return false;
  if (expMs <= Date.now()) {
    revokedTokens.delete(hash);
    return false;
  }
  return true;
}

/* The token carried { id, role, email } and the role was trusted from it for
   the whole token lifetime. So when an administrator demoted a rogue supervisor
   or deactivated a leaver's account, that account kept passing
   requireRole('supervisor') until the token expired — hours of retained
   privileged access after revocation.

   The role and the account's active flag are now re-read from the database on
   every request, so a demotion or deactivation takes effect immediately. The
   per-request cost is one indexed primary-key lookup.

   The last good row is cached for a few seconds to keep a page full of parallel
   requests from turning into a burst of identical queries. That window is the
   only thing revocation is ever delayed by. */
const HYDRATE_TTL_MS = 5000;
const hydrateCache = new Map(); // userId -> { at, user }

async function loadCurrentUser(id) {
  const cached = hydrateCache.get(id);
  if (cached && Date.now() - cached.at < HYDRATE_TTL_MS) return cached.user;

  const [rows] = await pool.query(
    'SELECT id, role, is_supervisor, email, first_name, middle_name, last_name, ext_name, department, status FROM users WHERE id = ?',
    [id]
  );
  const row = rows[0];
  if (!row) return null;

  const isSup = Boolean(row.is_supervisor || row.role === 'supervisor');
  const fullName = [row.first_name, row.middle_name, row.last_name, row.ext_name].filter(Boolean).join(' ').trim();
  const user = {
    id: row.id,
    role: row.role,
    is_supervisor: isSup ? 1 : 0,
    isSupervisor: isSup,
    email: row.email,
    name: fullName || row.email,
    first_name: row.first_name || '',
    middle_name: row.middle_name || '',
    last_name: row.last_name || '',
    ext_name: row.ext_name || '',
    firstName: row.first_name || '',
    middleName: row.middle_name || '',
    lastName: row.last_name || '',
    extName: row.ext_name || '',
    department: row.department || '',
    status: row.status
  };
  hydrateCache.set(id, { at: Date.now(), user });
  return user;
}

/** Drop a cached user so a role/status change is visible on the next request. */
export function invalidateUserCache(id) {
  hydrateCache.delete(id);
}

export async function verifyToken(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'Missing or invalid Authorization header.' });
  }
  if (isTokenRevoked(token)) {
    return res.status(401).json({ message: 'Session has been signed out. Please sign in again.' });
  }

  let payload;
  try {
    // Pinned to the algorithm this server issues. Not exploitable with an HMAC
    // secret today, but it removes the whole class of algorithm-confusion
    // attacks if the signing key ever changes shape.
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }

  try {
    const user = await loadCurrentUser(payload.id);
    if (!user) {
      return res.status(401).json({ message: 'Account no longer exists.' });
    }
    if (user.status !== 'active') {
      return res.status(403).json({ message: 'This account has been deactivated. Please contact the Administrator office.' });
    }
    // The database is authoritative for role, name and department — the token
    // is only proof of which account this is.
    req.user = user;
    next();
  } catch (err) {
    console.error('verifyToken: user lookup failed:', err.message);
    return res.status(503).json({ message: 'Could not verify your session. Please try again.' });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Not authenticated.' });
    }
    const hasRole = allowedRoles.includes(req.user.role);
    // Faculty/staff users designated as supervisors (is_supervisor = 1) are
    // allowed through any gate that lists 'supervisor' as a valid role.
    const isDesignatedSupervisor = allowedRoles.includes('supervisor') && (req.user.isSupervisor || req.user.is_supervisor);
    if (!hasRole && !isDesignatedSupervisor) {
      return res.status(403).json({ message: 'You do not have permission to perform this action.' });
    }
    next();
  };
}


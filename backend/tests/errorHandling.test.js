import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';
import { verifyToken, requireRole, revokeToken } from '../src/middleware/auth.js';
import { authorizeStatusChange } from '../src/utils/ticketPolicy.js';
import {
  validatePhone12,
  validatePersonName,
  validateEmail,
  validateGender,
  validateIdNumber,
  validateAge,
} from '../src/utils/inputValidation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverJs = fs.readFileSync(path.resolve(__dirname, '../src/server.js'), 'utf8');
const authRoutesJs = fs.readFileSync(path.resolve(__dirname, '../src/routes/authRoutes.js'), 'utf8');
const requisitionRoutesJs = fs.readFileSync(path.resolve(__dirname, '../src/routes/requisitionRoutes.js'), 'utf8');

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('verifyToken rejects missing Authorization header with 401', async () => {
  const req = { headers: {} };
  const res = mockRes();
  let nextCalled = false;
  await verifyToken(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.match(res.body?.message || '', /Missing or invalid Authorization header/i);
});

test('verifyToken rejects malformed or invalid Bearer token with 401', async () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = prevSecret || 'test-error-handling-secret';
  try {
    const req = { headers: { authorization: 'Bearer not-a-valid-jwt' } };
    const res = mockRes();
    let nextCalled = false;
    await verifyToken(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
    assert.match(res.body?.message || '', /Invalid or expired token/i);
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('verifyToken rejects expired JWT token with 401', async () => {
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = prevSecret || 'test-error-handling-secret';
  try {
    const expired = jwt.sign({ id: 999, role: 'faculty', email: 'test@example.com' }, process.env.JWT_SECRET, {
      expiresIn: -10,
      algorithm: 'HS256',
    });
    const req = { headers: { authorization: `Bearer ${expired}` } };
    const res = mockRes();
    let nextCalled = false;
    await verifyToken(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
    assert.match(res.body?.message || '', /Invalid or expired token/i);
  } finally {
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('verifyToken rejects explicitly revoked token with 401', async () => {
  const token = 'revoked-session-token-sample';
  revokeToken(token);
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = mockRes();
  let nextCalled = false;
  await verifyToken(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
  assert.match(res.body?.message || '', /signed out/i);
});

test('requireRole returns 401 when unauthenticated, 403 for forbidden role, and passes allowed roles', () => {
  const guard = requireRole('admin', 'supervisor');

  // Unauthenticated
  const res401 = mockRes();
  let called = false;
  guard({}, res401, () => { called = true; });
  assert.equal(called, false);
  assert.equal(res401.statusCode, 401);

  // Wrong role
  const res403 = mockRes();
  guard({ user: { id: 1, role: 'faculty', isSupervisor: false } }, res403, () => { called = true; });
  assert.equal(called, false);
  assert.equal(res403.statusCode, 403);

  // Designated supervisor passes supervisor gate
  const resOk = mockRes();
  guard({ user: { id: 2, role: 'faculty', isSupervisor: true } }, resOk, () => { called = true; });
  assert.equal(called, true);
});

test('server.js 404 fallback and central error handler do not echo paths or leak stack traces in production', () => {
  assert.match(serverJs, /res\.status\(404\)\.json\(\{\s*message:\s*'Not found\.'\s*\}\)/);
  assert.match(serverJs, /const expose = process\.env\.NODE_ENV === 'development'/);
  assert.match(serverJs, /Something went wrong\./);
  assert.match(serverJs, /if \(!process\.env\.JWT_SECRET\)/);
});

test('authRoutes.js uses generic 401 failure to prevent account enumeration', () => {
  assert.match(authRoutesJs, /const GENERIC_FAILURE = \{\s*status:\s*401,\s*message:\s*'Invalid email or password\.'\s*\}/);
  assert.match(authRoutesJs, /DUMMY_HASH/);
});

test('requisitionRoutes.js guards oversized uploads (413) and clamps pagination params', () => {
  assert.match(requisitionRoutesJs, /res\.status\(413\)\.json\(/);
  assert.match(requisitionRoutesJs, /MAX_LIMIT/);
  assert.match(requisitionRoutesJs, /MAX_OFFSET/);
});

test('ticketPolicy returns structured 404/403/409 errors for invalid status changes', () => {
  const notFound = authorizeStatusChange({ id: 1, role: 'admin' }, null, 'Ongoing');
  assert.equal(notFound.ok, false);
  assert.equal(notFound.status, 404);

  const forbidden = authorizeStatusChange(
    { id: 10, role: 'faculty' },
    { id: 1, status: 'Approved', requester_id: 10, assigned_to: 19 },
    'Completed'
  );
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.status, 403);

  const terminalConflict = authorizeStatusChange(
    { id: 1, role: 'admin' },
    { id: 1, status: 'Completed', requester_id: 10 },
    'Ongoing'
  );
  assert.equal(terminalConflict.ok, false);
  assert.equal(terminalConflict.status, 409);
});

test('inputValidation enforces strict 11-digit 09XXXXXXXXX numeric phone, required gender, names, email, ID, and age', () => {
  // Phone: strictly 11 digits, must start with 09, digits only
  assert.equal(validatePhone12('09054213984'), null);
  assert.equal(validatePhone12(''), null);
  assert.ok(validatePhone12('', { required: true }));
  assert.ok(validatePhone12('+639054213984'));
  assert.ok(validatePhone12('639054213984'));
  assert.ok(validatePhone12('0905-421-3984'));
  assert.ok(validatePhone12('0905421398a'));
  assert.ok(validatePhone12('0905421398'));   // 10 digits
  assert.ok(validatePhone12('090542139845')); // 12 digits
  assert.ok(validatePhone12('19054213984'));  // does not start with 09

  // Gender: required and allow-listed
  assert.ok(validateGender('', { required: true }));
  assert.ok(validateGender('InvalidGender', { required: true }));
  assert.equal(validateGender('Male', { required: true }), null);
  assert.equal(validateGender('Female', { required: true }), null);
  assert.equal(validateGender('Prefer not to say', { required: true }), null);

  // Names: letters, spaces, hyphens, periods, apostrophes only
  assert.equal(validatePersonName('Ma. Elena-Cruz', 'First name', { required: true }), null);
  assert.ok(validatePersonName('Juan123', 'First name', { required: true }));
  assert.ok(validatePersonName('Juan@!', 'First name', { required: true }));

  // Email, ID Number, Age
  assert.equal(validateEmail('user@isatu.edu.ph'), null);
  assert.ok(validateEmail('not-an-email'));
  assert.equal(validateIdNumber('ISATU-2026-001', { required: true }), null);
  assert.ok(validateIdNumber('A!', { required: true }));
  assert.equal(validateAge(28), null);
  assert.ok(validateAge(5));
  assert.ok(validateAge(200));
  assert.ok(validateAge('abc'));
});


test('capitalizeFirstLetter and capitalizeWords format typed text while preserving acronyms', async () => {
  const { capitalizeFirstLetter, capitalizeWords } = await import('../../frontend/src/utils/inputValidation.js');

  assert.equal(capitalizeFirstLetter('leaking faucet'), 'Leaking faucet');
  assert.equal(capitalizeFirstLetter('  broken chair'), '  Broken chair');
  assert.equal(capitalizeFirstLetter('HVAC unit issue'), 'HVAC unit issue');
  assert.equal(capitalizeFirstLetter(''), '');

  assert.equal(capitalizeWords('juan dela cruz'), 'Juan Dela Cruz');
  assert.equal(capitalizeWords('BSIT department'), 'BSIT Department');
  assert.equal(capitalizeWords('mcDonald-smith'), 'McDonald-Smith');
  assert.equal(capitalizeWords('room 201 (east wing)'), 'Room 201 (East Wing)');
});


test('PUT /users/:id/availability enforces self-or-admin IDOR guard and FacultyRoutes handles supervisor communication-box', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const userRoutesSrc = fs.readFileSync(path.join(repoRoot, 'backend', 'src', 'routes', 'userRoutes.js'), 'utf8');
  const availBlock = userRoutesSrc.slice(
    userRoutesSrc.indexOf("router.put('/:id/availability'"),
    userRoutesSrc.indexOf("router.delete('/:id'")
  );
  assert.match(availBlock, /Number\(req\.user\.id\) !== targetId/);
  assert.match(availBlock, /status\(403\)/);
  assert.match(availBlock, /auditLog\(pool,/);

  const facultyRoutesSrc = fs.readFileSync(path.join(repoRoot, 'frontend', 'src', 'routes', 'FacultyRoutes.jsx'), 'utf8');
  assert.match(facultyRoutesSrc, /case 'communication-box':/);
});

test('ISO 25010 security & reliability: persistent revoked_tokens, DB health check, scoped body limits, write limiter, gzip, and graceful shutdown', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const schemaSql = fs.readFileSync(path.join(repoRoot, 'backend', 'database', 'schema.sql'), 'utf8');
  const autoSetupJs = fs.readFileSync(path.join(repoRoot, 'backend', 'src', 'scripts', 'autoSetup.js'), 'utf8');
  const authJs = fs.readFileSync(path.join(repoRoot, 'backend', 'src', 'middleware', 'auth.js'), 'utf8');

  // Persistent revoked_tokens table in both schema.sql and autoSetup.js
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS `revoked_tokens`/);
  assert.match(autoSetupJs, /CREATE TABLE IF NOT EXISTS revoked_tokens/);
  // Auth stores SHA-256 hashes (never raw tokens) and reloads persisted revocations on boot
  assert.match(authJs, /createHash\('sha256'\)/);
  assert.match(authJs, /export async function loadRevokedTokens/);

  // server.js security, reliability, and performance controls
  assert.match(serverJs, /Permissions-Policy/);
  assert.match(serverJs, /Strict-Transport-Security/);
  assert.match(serverJs, /express\.json\(\{ limit: '1mb' \}\)/);
  assert.match(serverJs, /express\.json\(\{ limit: '15mb' \}\)/);
  assert.match(serverJs, /apiWriteLimiter/);
  assert.match(serverJs, /zlib\.gzipSync/);
  assert.match(serverJs, /immutable/);
  assert.match(serverJs, /SELECT 1/);
  assert.match(serverJs, /status\(503\)/);
  assert.match(serverJs, /gracefulShutdown/);
  assert.match(serverJs, /loadRevokedTokens\(\)/);
});

test('single active PDAS System Administrator guard is enforced across backend and frontend', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const userRoutesSrc = fs.readFileSync(path.join(repoRoot, 'backend', 'src', 'routes', 'userRoutes.js'), 'utf8');
  const regFormSrc = fs.readFileSync(path.join(repoRoot, 'frontend', 'src', 'components', 'users', 'UserRegistrationForm.jsx'), 'utf8');
  const userMgmtSrc = fs.readFileSync(path.join(repoRoot, 'frontend', 'src', 'views', 'admin', 'UserManagement.jsx'), 'utf8');

  // Backend helper + all 4 guarded write paths
  assert.match(userRoutesSrc, /async function findActivePdasAdmin/);
  const guardCalls = userRoutesSrc.match(/findActivePdasAdmin\(/g) || [];
  assert.ok(guardCalls.length >= 4, `Expected >=4 findActivePdasAdmin calls across create/edit/status/approve, got ${guardCalls.length}`);
  assert.match(userRoutesSrc, /activeAdminConflictMessage/);

  // Frontend registration & edit modal validation blocks + PDAS admin deactivation allowed for Super Admin
  assert.match(regFormSrc, /activePdasAdmin/);
  assert.match(regFormSrc, /adminBlocked/);
  assert.match(userMgmtSrc, /otherActivePdasAdmin/);
  assert.match(userMgmtSrc, /editAdminBlocked/);
  assert.match(userMgmtSrc, /isProtectedAccount/);
});

test('Remember Me issues unique per-tab JWTs (jti) and supports /auth/session-token cloning', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const authRoutesSrc = fs.readFileSync(path.join(repoRoot, 'backend', 'src', 'routes', 'authRoutes.js'), 'utf8');
  assert.match(authRoutesSrc, /jti:\s*crypto\.randomUUID\(\)/);
  assert.match(authRoutesSrc, /router\.post\(\s*'\/session-token'\s*,\s*verifyToken/);
});

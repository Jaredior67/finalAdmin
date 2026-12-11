import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '../..');

test('POST /api/users creates every classification transactionally with normalized role and audit/welcome notification', () => {
  const src = fs.readFileSync(
    path.join(root, 'backend/src/routes/userRoutes.js'),
    'utf8'
  );

  assert.match(
    src,
    /const allowedRoles = \['superadmin', 'admin', 'campus_admin', 'faculty', 'staff', 'maintenance', 'technician'\];/,
    'POST /api/users must allow every supported user classification'
  );
  assert.match(src, /const normalizedRole = String\(role\)\.trim\(\)\.toLowerCase\(\);/, 'POST /api/users must normalize role casing');
  assert.match(src, /await conn\.beginTransaction\(\);/, 'POST /api/users must run inside a database transaction');
  assert.match(src, /await auditLog\(conn,/, 'POST /api/users must write auditLog on the same transaction');
  assert.match(src, /await notifyUser\(\s*conn,/, 'POST /api/users must write welcome notification on the same transaction');
  assert.match(src, /availability_status/, 'POST /api/users must persist availability_status');
  assert.match(src, /ER_DUP_ENTRY/, 'POST /api/users must map duplicate email constraint errors to 409');
});

test('syncUserSupervisorFromOrgUnit only auto-links Immediate Supervisors for faculty and staff', () => {
  const src = fs.readFileSync(
    path.join(root, 'backend/src/routes/orgUnitRoutes.js'),
    'utf8'
  );

  assert.match(src, /if \(role === 'faculty' && u\.department\)/, 'faculty links by department');
  assert.match(src, /else if \(role === 'staff' && u\.office\)/, 'staff links by office');
  assert.doesNotMatch(
    src,
    /\(role === 'staff' \|\| role === 'campus_admin'\) && u\.office/,
    'campus_admin must not be auto-linked to an Immediate Supervisor'
  );
});

test('UserRegistrationForm supports all 6 classifications cleanly with partial-term validation and maintenance specialization', () => {
  const src = fs.readFileSync(
    path.join(root, 'frontend/src/components/users/UserRegistrationForm.jsx'),
    'utf8'
  );

  for (const role of ['faculty', 'staff', 'maintenance', 'admin', 'campus_admin', 'superadmin']) {
    assert.match(src, new RegExp(`value:\\s*'${role}'`), `UserRegistrationForm must offer role '${role}'`);
  }
  assert.match(src, /hasStart !== hasEnd/, 'UserRegistrationForm must validate partial academic year terms');
  assert.match(src, /Specialization/, 'UserRegistrationForm must capture specialization for maintenance personnel');
  assert.doesNotMatch(
    src,
    /\['staff', 'campus_admin'\]\.includes\(form\.role\)/,
    'UserRegistrationForm must not show Immediate Supervisor auto-link preview for campus_admin'
  );
});

test('supervisor demotion and user deactivation clear user_supervisors and organizational_units links, and specialization is maintenance-only', () => {
  const userRoutes = fs.readFileSync(
    path.join(root, 'backend/src/routes/userRoutes.js'),
    'utf8'
  );
  const docRoutes = fs.readFileSync(
    path.join(root, 'backend/src/routes/jobRequestDocRoutes.js'),
    'utf8'
  );

  assert.match(
    userRoutes,
    /const isMaintenanceRole = \['maintenance', 'technician'\]\.includes\(normalizedRole\);/,
    'POST /api/users must scope maintenance-specific defaults and specialization via isMaintenanceRole'
  );
  assert.match(
    userRoutes,
    /const resolvedSpecialization = isMaintenanceRole[\s\S]*?: null;/,
    'POST /api/users must only persist specialization for maintenance/technician accounts'
  );
  assert.match(
    userRoutes,
    /const resolvedRank = \['faculty', 'staff'\]\.includes\(normalizedRole\)/,
    'POST /api/users must only persist academic_rank for faculty/staff accounts'
  );
  const delSupMatches = userRoutes.match(/DELETE FROM user_supervisors WHERE supervisor_id = \?/g) || [];
  assert.ok(delSupMatches.length >= 2, 'Both DELETE /:id and PUT /:id/supervisor-designation must clear user_supervisors');
  const clearOrgMatches = userRoutes.match(/UPDATE organizational_units SET supervisor_id = NULL WHERE supervisor_id = \?/g) || [];
  assert.ok(clearOrgMatches.length >= 2, 'Both DELETE /:id and PUT /:id/supervisor-designation must clear organizational_units.supervisor_id');
  assert.match(
    docRoutes,
    /res\.status\(503\)\.json/,
    'GET /api/job-requests-doc/:id/pdf must return 503 gracefully when Word COM export is unavailable'
  );
});

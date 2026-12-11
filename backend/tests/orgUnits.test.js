import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_DEPARTMENTS, DEFAULT_OFFICES } from '../src/scripts/autoSetup.js';
import { validateAcademicTerm, getCurrentAcademicYearStart } from '../src/routes/orgUnitRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..', '..');
const schemaSql = fs.readFileSync(path.join(rootDir, 'backend', 'database', 'schema.sql'), 'utf8');
const autoSetupJs = fs.readFileSync(path.join(rootDir, 'backend', 'src', 'scripts', 'autoSetup.js'), 'utf8');
const orgUnitRoutesJs = fs.readFileSync(path.join(rootDir, 'backend', 'src', 'routes', 'orgUnitRoutes.js'), 'utf8');

test('organizational_units table and academic term columns exist in schema.sql and autoSetup.js', () => {
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS `organizational_units`/);
  assert.match(schemaSql, /`term_start_year`\s+SMALLINT/);
  assert.match(schemaSql, /`term_end_year`\s+SMALLINT/);
  assert.match(schemaSql, /`supervisor_term_start_year`\s+SMALLINT/);
  assert.match(schemaSql, /`supervisor_term_end_year`\s+SMALLINT/);

  assert.match(autoSetupJs, /CREATE TABLE IF NOT EXISTS \\`organizational_units\\`/);
  assert.match(autoSetupJs, /ensureColumn\(rootConn, dbName, 'users', 'term_start_year'/);
  assert.match(autoSetupJs, /ensureColumn\(rootConn, dbName, 'users', 'term_end_year'/);
});

test('deduplicated DEFAULT_DEPARTMENTS and DEFAULT_OFFICES contain no legacy duplicates', () => {
  assert.ok(DEFAULT_DEPARTMENTS.includes('BIndTech'), 'BIndTech must be present');
  assert.ok(!DEFAULT_DEPARTMENTS.includes('BIT'), 'Legacy BIT should be renamed to BIndTech');
  assert.deepEqual(DEFAULT_DEPARTMENTS, ['BSIT', 'BSHM', 'BIndTech', 'BTVTED', 'BSE']);

  assert.ok(DEFAULT_OFFICES.includes('Research Office'), 'Research Office must be present');
  assert.ok(!DEFAULT_OFFICES.includes('Research Services Office'), 'Duplicate Research Services Office must be removed');
  for (const redundant of [
    'Office of the BSIT Coordinator',
    'Office of the BSHM Coordinator',
    'Office of the BIT Coordinator',
    'Office of the BTVTED Coordinator',
    'Office of the BSE Coordinator',
  ]) {
    assert.ok(!DEFAULT_OFFICES.includes(redundant), `Duplicate office "${redundant}" must be removed`);
  }
  const uniqueOffices = new Set(DEFAULT_OFFICES.map((o) => o.toLowerCase()));
  assert.equal(uniqueOffices.size, DEFAULT_OFFICES.length, 'DEFAULT_OFFICES must have zero case-insensitive duplicates');
});

test('validateAcademicTerm and getCurrentAcademicYearStart enforce valid AY ranges', () => {
  assert.equal(validateAcademicTerm(null, null).error, null);
  assert.deepEqual(validateAcademicTerm(2025, 2026), { start: 2025, end: 2026, error: null });
  assert.ok(validateAcademicTerm(2026, 2025).error, 'End year earlier than start year must fail');
  assert.ok(validateAcademicTerm(2025, '').error, 'Partial term must fail');
  assert.ok(validateAcademicTerm(1999, 2025).error, 'Out-of-range year must fail');

  assert.equal(getCurrentAcademicYearStart(new Date('2026-09-01T00:00:00Z')), 2026);
  assert.equal(getCurrentAcademicYearStart(new Date('2026-03-15T00:00:00Z')), 2025);
});

test('orgUnitRoutes enforces superadmin-only writes, logical archive/restore (no hard delete), strict member sync, and audit logging', () => {
  assert.match(orgUnitRoutesJs, /router\.post\('\/', requireRole\('superadmin'\)/);
  assert.match(orgUnitRoutesJs, /router\.put\('\/:id', requireRole\('superadmin'\)/);
  assert.match(orgUnitRoutesJs, /router\.put\('\/:id\/archive', requireRole\('superadmin'\)/);
  assert.match(orgUnitRoutesJs, /router\.put\('\/:id\/unarchive', requireRole\('superadmin'\)/);
  assert.doesNotMatch(orgUnitRoutesJs, /router\.delete\(/);
  assert.match(orgUnitRoutesJs, /syncOrgUnitMembersAndFlags/);
  assert.match(orgUnitRoutesJs, /auditLog\(conn,/);
});

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import pool from '../config/db.js';
import { getOfficeHoursConfig } from '../utils/officeHours.js';

/**
 * One-command read-only system health & integrity check.
 * Usage: npm.cmd run check:health
 */
async function runHealthCheck() {
  let issues = 0;
  let warnings = 0;

  const ok = (msg) => console.log(`  [OK]   ${msg}`);
  const warn = (msg) => { warnings += 1; console.log(`  [WARN] ${msg}`); };
  const fail = (msg) => { issues += 1; console.log(`  [FAIL] ${msg}`); };

  console.log('=== FixIT PDAS System Health Check ===');

  // 1. MySQL connectivity
  try {
    await pool.query('SELECT 1');
    ok('MySQL database connection healthy');
  } catch (err) {
    fail(`MySQL unreachable: ${err.message}`);
    process.exit(1);
  }

  // 2. Environment readiness
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16) {
    ok('JWT_SECRET is configured');
  } else {
    fail('JWT_SECRET is missing or too short');
  }

  const officeHours = getOfficeHoursConfig();
  ok(`Office hours policy: ${officeHours.enforced ? `enforced (${officeHours.windowLabel}, ${officeHours.timeZone})` : 'disabled (24/7)'}`);

  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
    ok(`Gmail notifications enabled (${process.env.GMAIL_USER})`);
  } else {
    warn('Gmail notifications not configured (GMAIL_USER / GMAIL_APP_PASSWORD blank in backend/.env)');
  }

  // 3. Single active PDAS Admin invariant
  const [activeAdmins] = await pool.query(
    "SELECT id, email FROM users WHERE role = 'admin' AND status = 'active'"
  );
  if (activeAdmins.length === 1) {
    ok(`Single active PDAS Director verified (${activeAdmins[0].email})`);
  } else {
    fail(`Expected 1 active PDAS Director, found ${activeAdmins.length}: ${activeAdmins.map((u) => u.email).join(', ')}`);
  }

  // 4. Broken supervisor references
  const [brokenSups] = await pool.query(`
    SELECT us.user_id, u.email AS user_email, us.supervisor_id, s.email AS sup_email, s.status AS sup_status, s.is_supervisor
    FROM user_supervisors us
    JOIN users u ON u.id = us.user_id
    LEFT JOIN users s ON s.id = us.supervisor_id
    WHERE u.status = 'active' AND (s.id IS NULL OR s.status <> 'active' OR s.is_supervisor <> 1)
  `);
  if (brokenSups.length === 0) {
    ok('All active user_supervisors links point to active designated supervisors');
  } else {
    fail(`${brokenSups.length} broken supervisor link(s): ${brokenSups.map((r) => `${r.user_email}->${r.sup_email || r.supervisor_id}`).join(', ')}`);
  }

  // 5. Active non-supervisor faculty/staff without an assigned supervisor
  const [noSupUsers] = await pool.query(`
    SELECT u.id, u.email
    FROM users u
    LEFT JOIN user_supervisors us ON us.user_id = u.id
    WHERE u.status = 'active'
      AND u.role IN ('faculty', 'staff')
      AND u.is_supervisor = 0
      AND u.supervisor_id IS NULL
      AND us.user_id IS NULL
  `);
  if (noSupUsers.length === 0) {
    ok('All active Faculty/Staff accounts have an assigned Immediate Supervisor');
  } else {
    warn(`${noSupUsers.length} active Faculty/Staff account(s) have no Immediate Supervisor: ${noSupUsers.map((u) => u.email).join(', ')}`);
  }

  // 6. Active accounts missing ID number or invalid phone format
  const [missingId] = await pool.query(
    "SELECT COUNT(*) AS cnt FROM users WHERE status = 'active' AND (id_number IS NULL OR TRIM(id_number) = '')"
  );
  if (Number(missingId[0]?.cnt) === 0) {
    ok('All active accounts have an institutional ID number');
  } else {
    warn(`${missingId[0].cnt} active account(s) do not have an id_number set yet`);
  }

  const [badPhones] = await pool.query(
    "SELECT id, email, contact_number FROM users WHERE status = 'active' AND contact_number IS NOT NULL AND TRIM(contact_number) <> '' AND contact_number NOT REGEXP '^09[0-9]{9}$'"
  );
  if (badPhones.length === 0) {
    ok('All active account contact numbers match 11-digit 09XXXXXXXXX format');
  } else {
    warn(`${badPhones.length} active account(s) have non-standard phone numbers: ${badPhones.map((u) => `${u.email} (${u.contact_number})`).join(', ')}`);
  }

  // 7. CSM evaluations docCode check
  const [missingDoc] = await pool.query(
    "SELECT COUNT(*) AS cnt FROM evaluations WHERE csm_doc_code IS NULL OR TRIM(csm_doc_code) = ''"
  );
  if (Number(missingDoc[0]?.cnt) === 0) {
    ok('All CSM evaluations have valid csm_doc_code values');
  } else {
    fail(`${missingDoc[0].cnt} CSM evaluation(s) missing csm_doc_code`);
  }

  console.log(`\nSummary: ${issues} failure(s), ${warnings} warning(s).`);
  await pool.end();
  process.exit(issues > 0 ? 1 : 0);
}

runHealthCheck().catch((err) => {
  console.error('Health check crashed:', err);
  process.exit(1);
});

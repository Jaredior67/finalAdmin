/**
 * FixIt PDAS — Full Transactional Data Reset Script
 * Run: node backend/scripts/resetData.js  (from repo root or backend/)
 *
 * Clears ALL transactional data (job_requests, status history, notifications,
 * messages, audit_log, evaluations, documents, official_documents, replacements,
 * preventive maintenance, registration requests, password resets, and sequences)
 * while preserving accounts, supervisor links, organizational units, locations,
 * app settings, and revoked session blocklist.
 */

import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const { default: db } = await import('../src/config/db.js');

const TABLES_TO_CLEAR = [
  'audit_log',
  'job_request_status_history',
  'evaluations',
  'documents',
  'official_documents',
  'replacement_items',
  'message_replies',
  'messages',
  'notifications',
  'preventive_maintenance_schedules',
  'preventive_tasks',
  'registration_requests',
  'password_resets',
  'job_requests',
  'ticket_sequences',
  'tracking_sequences',
  'csm_doc_sequences',
];

const TABLES_TO_PRESERVE = [
  'users',
  'user_supervisors',
  'organizational_units',
  'campus_locations',
  'app_settings',
  'revoked_tokens',
];

async function run() {
  const conn = await db.getConnection();
  try {
    console.log('\n🔴 FixIt PDAS — Transactional Data Reset\n');
    const [tableRows] = await conn.query('SHOW TABLES');
    const existingTables = new Set(tableRows.map((row) => Object.values(row)[0]));

    console.log('Disabling FK checks...');
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    for (const table of TABLES_TO_CLEAR) {
      if (!existingTables.has(table)) {
        console.log(`  ⚠️  SKIPPED (not present): ${table}`);
        continue;
      }
      await conn.query(`TRUNCATE TABLE \`${table}\``);
      console.log(`  ✅ TRUNCATED: ${table}`);
    }

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log('\nRe-enabled FK checks.');

    // Confirmation counts
    console.log('\n── Verification ───────────────────────────────');
    for (const table of [...TABLES_TO_CLEAR, ...TABLES_TO_PRESERVE]) {
      if (!existingTables.has(table)) continue;
      const [[{ count }]] = await conn.query(`SELECT COUNT(*) AS count FROM \`${table}\``);
      const icon = TABLES_TO_CLEAR.includes(table)
        ? (count === 0 ? '✅' : '❌')
        : '👤';
      console.log(`  ${icon} ${table}: ${count} rows`);
    }

    console.log('\n✅ Reset complete. All transactional data has been cleared.');
    console.log('   Accounts, supervisor links, offices/departments, locations, and settings are preserved.');
    console.log('   Next ticket will be JR-YYYY-0001 / TRK-YYYY-0001 and CSM Doc. Code 0001.\n');
  } catch (err) {
    console.error('\n❌ Reset failed:', err.message);
    process.exitCode = 1;
  } finally {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    conn.release();
    await db.end().catch(() => {});
  }
}

run();

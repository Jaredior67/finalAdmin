/**
 * autoSetup.js
 * Runs on every server startup.
 * - Creates the fixit_pdas database if it doesn't exist.
 * - Imports schema.sql if the `users` table is missing.
 * - Runs non-destructive column/table migrations for existing schemas.
 * - Widens free-text columns (description, remarks) to TEXT so user input is
 *   never length-capped.
 * - Seeds the admin user from .env if no admin exists.
 * - Seeds default role accounts for testing.
 *
 * All steps are idempotent and safe to re-run.
 */

import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.join(__dirname, '..', '..', 'database', 'schema.sql');

/* ============================================================================
   The controlled vocabularies.

   These are the values the application can actually write. The database ENUMs
   must be a superset of them, because this MariaDB runs WITHOUT
   STRICT_TRANS_TABLES: an ENUM value that does not match is not rejected, it
   is silently stored as '' with no error and no warning, and the API still
   reports success. That is how job_requests.category lost every value except
   "Electrical", and how users.role once locked a supervisor out of login.

   Keep these lists, schema.sql and the frontend filters in step. The
   enumVocabulary.test.js suite fails if they drift.
   ========================================================================== */

/** Every category a request can be filed under. */
export const REQUEST_CATEGORIES = [
  'Electrical',
  'Air Conditioning',
  'Mechanical',
  'Water/Sanitary',
  'Physical Structures',
  'Drawing/Design',
  'Safety & Compliance',
  // Set by the urgent fast path; there is no trade selector on that screen.
  'Urgent Hazard'
];

/** Every status a ticket can be in. */
export const REQUEST_STATUSES = [
  'Draft',
  'Pending Supervisor Approval',
  'Pending',
  'Under Review',
  'For Verification',
  'Pending Final Approval',
  'Awaiting Signatures',
  'Approved',
  'Ongoing',
  'On Hold',
  /* 'Returned for Revision' is what a supervisor, admin or approver return
     writes. It is deliberately NOT terminal — the requester revises and the
     request goes back to 'Pending' — so it must be a real value rather than
     being smuggled in as 'Rejected'. */
  'Returned',
  'Completed',
  'Rejected'
];

/** Canonical deduplicated Academic Departments (ISAT U Dumangas Campus). */
export const DEFAULT_DEPARTMENTS = [
  'BSIT',
  'BSHM',
  'BIndTech',
  'BTVTED',
  'BSE'
];

/** Canonical deduplicated Administrative Offices (ISAT U Dumangas Campus). */
export const DEFAULT_OFFICES = [
  'Office of the Campus Administrator',
  'Office of Instruction',
  'Extension Services Office',
  'Research Office',
  'Office of the Bids and Awards Committee (BAC)',
  'Office of the Legal Affairs Coordinator',
  'Human Resource Management Office (HRMO)',
  'Records Section',
  "Cashier's Office",
  'Office of the Registrar and Admission',
  'Finance Management Services Office/Budget Office',
  'Accounting Office',
  'Planning Development and Auxiliary Services Office',
  "Librarian's Office",
  'Supply and Property Management Office',
  'Sports Coordinator Office',
  'Cultural Coordinator Office',
  'External Affairs / National and International Affairs Office',
  'Office of Alumni Affairs and Relations',
  'Office of Gender and Development (GAD)',
  'Office of the Management Information System (MIS)',
  'Public Information and Communications Office (PICO)/Publication Office',
  'Quality Assurance Office',
  'Medical/Dental Clinic',
  'Office of Guidance and Counseling Center',
  'Office of the Integrated Income and Resource Generation Program',
  'Office of the National Service Training Program (NSTP) Coordinator',
  'Safety, Security, Environment and Disaster Risk Reduction Management Office',
  "Office of the Parents' Affairs and Relations",
  'Industry Linkages and Development Office',
  'Office of Student Affairs and Services (OSAS)',
  'Office of the Scholarship Coordinator',
  'Office of the Student Republic'
];

/** Rendered for use inside an ENUM(...) declaration. */
const enumMembers = (values) => values.map((v) => `'${v.replace(/'/g, "''")}'`).join(',');
const CATEGORY_ENUM_MEMBERS = enumMembers(REQUEST_CATEGORIES);
const LIFECYCLE_STATUS_ENUM = `ENUM(${enumMembers(REQUEST_STATUSES)})`;

/* MariaDB reports a duplicate foreign key or unique key as errno 121
   ("Duplicate key on write or update") rather than a clean "already exists". */
const ALREADY_PRESENT = /Duplicate key name|already exists|1091|errno:\s*121|121 Duplicate/i;

/**
 * Widen an existing column that is too small.
 *
 * `ensureColumn` only handles *missing* columns. Free-text fields such as the
 * request description and the approval remarks must never carry a length cap,
 * so this widens any VARCHAR(255)-style column to TEXT. Idempotent: it is a
 * no-op once the column is already TEXT.
 *
 * `targetType` exists for columns that must hold more than TEXT's 65,535 bytes
 * — base64-encoded images. `MEDIUMTEXT` caps at 16MB, which no photo will reach
 * once the client downscales, but which no VARCHAR ever could.
 */
async function widenTextColumn(conn, dbName, tableName, columnName, targetType = 'TEXT') {
  try {
    const [rows] = await conn.query(
      `SELECT DATA_TYPE, CHARACTER_MAXIMUM_LENGTH AS max_len
         FROM information_schema.columns
        WHERE table_schema = ? AND table_name = ? AND column_name = ?`,
      [dbName, tableName, columnName]
    );
    const col = rows[0];
    if (!col) return;
    // Already TEXT / MEDIUMTEXT / LONGTEXT — nothing to do.
    if (col.DATA_TYPE !== 'varchar') return;

    await conn.query(
      `ALTER TABLE \`${tableName}\` MODIFY COLUMN \`${columnName}\` ${targetType} DEFAULT NULL`
    );
    console.log(
      `[migration] Widened \`${tableName}\`.\`${columnName}\` from VARCHAR(${col.max_len}) to ${targetType} (no length limit).`
    );
  } catch (err) {
    console.warn(`[migration] Could not widen \`${tableName}\`.\`${columnName}\`:`, err.message);
  }
}

async function ensureColumn(conn, dbName, tableName, columnName, columnDefinition) {
  const [rows] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.columns
     WHERE table_schema = ? AND table_name = ? AND column_name = ?`,
    [dbName, tableName, columnName]
  );
  if (rows[0].cnt === 0) {
    try {
      await conn.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${columnDefinition}`);
      console.log(`[migration] Added column \`${columnName}\` to \`${tableName}\`.`);
    } catch (err) {
      console.warn(`[migration] Could not add \`${columnName}\` to \`${tableName}\`:`, err.message);
    }
  }
}

export async function autoSetup() {
  const dbName = process.env.DB_NAME || 'fixit_pdas';

  let rootConn;
  rootConn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });

  try {
    // ── Step 1: Create DB if missing ──────────────────────────
    await rootConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await rootConn.query(`USE \`${dbName}\``);
    console.log(`[setup] Database "${dbName}" ready.`);

    // ── Step 2: Import schema if new tables don't exist ────────────
    // Check for `job_requests` — the canonical new-schema table.
    // The old database had a `users` table but named its tickets `requisitions`,
    // so checking only for `users` caused the schema import to be skipped even
    // when `job_requests`, `registration_requests`, etc. were absent.
    // Using IF NOT EXISTS in schema.sql means old tables are never dropped.
    const [newTableCheck] = await rootConn.query(
      `SELECT COUNT(*) AS cnt FROM information_schema.tables
       WHERE table_schema = ? AND table_name = 'job_requests'`,
      [dbName]
    );
    const jobRequestsTableExists = newTableCheck[0].cnt > 0;

    if (!jobRequestsTableExists) {
      console.log('[setup] New schema tables not found — importing schema.sql...');

      // ── 2a. Rename old-schema tables that would block FK constraints ──────
      // The legacy database has users.id as varchar(50). The new schema's FK
      // columns (reviewed_by, supervisor_id, etc.) are INT — MySQL rejects
      // CREATE TABLE IF NOT EXISTS when the referenced column type is incompatible,
      // even though it also prevents the table from being recreated. Rename the
      // old tables to _legacy_* so the new schema can be imported cleanly.
      // The old data is preserved (just under different names) in case it's needed.
      const legacyRenames = [
        ['users', '_legacy_users'],
        ['registrations', '_legacy_registrations'],
        ['requisitions', '_legacy_requisitions'],
        ['notifications', '_legacy_notifications'],
        ['departments', '_legacy_departments'],
        ['offices', '_legacy_offices'],
        ['calendar_events', '_legacy_calendar_events'],
        ['approval_history', '_legacy_approval_history'],
      ];
      for (const [oldName, newName] of legacyRenames) {
        try {
          const [tbl] = await rootConn.query(
            `SELECT COUNT(*) AS cnt FROM information_schema.tables
             WHERE table_schema = ? AND table_name = ?`,
            [dbName, oldName]
          );
          if (tbl[0].cnt > 0) {
            await rootConn.query(`RENAME TABLE \`${oldName}\` TO \`${newName}\``);
            console.log(`[migration] Renamed legacy table \`${oldName}\` → \`${newName}\`.`);
          }
        } catch (e) {
          console.warn(`[migration] Could not rename \`${oldName}\`:`, e.message);
        }
      }

      if (!fs.existsSync(SCHEMA_PATH)) {
        console.warn(`[setup] WARNING: schema.sql not found at ${SCHEMA_PATH}. Skipping.`);
      } else {
        const sql = fs.readFileSync(SCHEMA_PATH, 'utf8');
        await rootConn.query(sql);
        console.log('[setup] Schema imported successfully.');
      }
    }

    {
      console.log('[setup] Verifying schema migrations...');

      // Run dynamic non-destructive schema migrations for existing DB
      // 1. users columns
      await ensureColumn(rootConn, dbName, 'users', 'middle_name', 'VARCHAR(100) DEFAULT NULL AFTER first_name');
      await ensureColumn(rootConn, dbName, 'users', 'ext_name', "VARCHAR(20) DEFAULT NULL AFTER last_name");
      await ensureColumn(rootConn, dbName, 'users', 'id_number', 'VARCHAR(50) DEFAULT NULL AFTER ext_name');
      await ensureColumn(rootConn, dbName, 'users', 'gender', 'VARCHAR(30) DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'address', 'TEXT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'birthday', 'DATE DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'age', 'INT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'id_photo_url', 'MEDIUMTEXT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'office', 'VARCHAR(150) DEFAULT NULL AFTER department');
      await ensureColumn(rootConn, dbName, 'users', 'academic_rank', 'VARCHAR(150) DEFAULT NULL AFTER office');
      await ensureColumn(rootConn, dbName, 'users', 'is_supervisor', 'TINYINT(1) NOT NULL DEFAULT 0');
      // supervisor_id: nullable FK to users(id), used to record which designated
      // supervisor is responsible for a given Faculty/Staff member. The FK is
      await ensureColumn(rootConn, dbName, 'users', 'supervisor_id', 'INT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'availability_status', "VARCHAR(30) NOT NULL DEFAULT 'available'");
      await ensureColumn(rootConn, dbName, 'users', 'specialization', 'VARCHAR(150) DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'role_title', 'VARCHAR(150) DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'alt_email', 'VARCHAR(150) DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'bio', 'TEXT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'avatar_color', 'VARCHAR(20) DEFAULT NULL');

      // 2. registration_requests columns
      await ensureColumn(rootConn, dbName, 'registration_requests', 'middle_name', 'VARCHAR(100) DEFAULT NULL AFTER first_name');
      await ensureColumn(rootConn, dbName, 'registration_requests', 'ext_name', "VARCHAR(20) DEFAULT NULL AFTER last_name");
      await ensureColumn(rootConn, dbName, 'registration_requests', 'id_number', 'VARCHAR(50) DEFAULT NULL AFTER ext_name');
      await ensureColumn(rootConn, dbName, 'registration_requests', 'gender', 'VARCHAR(30) DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'registration_requests', 'address', 'TEXT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'registration_requests', 'birthday', 'DATE DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'registration_requests', 'age', 'INT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'registration_requests', 'id_photo_url', 'MEDIUMTEXT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'registration_requests', 'office', 'VARCHAR(150) DEFAULT NULL AFTER department');
      await ensureColumn(rootConn, dbName, 'registration_requests', 'is_supervisor', 'TINYINT(1) NOT NULL DEFAULT 0');
      // Data Privacy Act compliance: store timestamp when user gave consent
      await ensureColumn(rootConn, dbName, 'registration_requests', 'consent_at', 'DATETIME DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'users', 'consent_at', 'DATETIME DEFAULT NULL');

      // 2b. campus_locations: the QR payload printed on each room/building tag.
      // Chapter 3 states the location table lists campus areas "together with
      // their QR codes", so this is part of the requirement. The UNIQUE index
      // lets the scanner resolve a scan to exactly one place.
      await ensureColumn(rootConn, dbName, 'campus_locations', 'qr_code', 'VARCHAR(64) DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'campus_locations', 'description', 'VARCHAR(255) DEFAULT NULL');
      try {
        await rootConn.query('ALTER TABLE `campus_locations` ADD UNIQUE KEY `uq_cl_qr_code` (`qr_code`)');
      } catch (err) {
        if (!ALREADY_PRESENT.test(String(err.message))) {
          console.warn('[migration] Could not add uq_cl_qr_code:', err.message);
        }
      }

      // Seed default ISAT U Dumangas Campus buildings, offices, and rooms idempotently
      const DEFAULT_CAMPUS_LOCATIONS = [
        ['Administration Building', '2nd Floor', 'Office of the Campus Administrator', 'ISATU-ADM-ADMIN-OFFICE'],
        ['Administration Building', '2nd Floor', 'Office of Instruction', 'ISATU-ADM-INSTRUCTION'],
        ['Administration Building', '2nd Floor', 'Office of the Bids and Awards Committee (BAC)', 'ISATU-ADM-BAC'],
        ['Administration Building', '2nd Floor', 'Office of the Legal Affairs Coordinator', 'ISATU-ADM-LEGAL'],
        ['Administration Building', '2nd Floor', 'Extension Services Office', 'ISATU-ADM-EXTENSION'],
        ['Administration Building', '2nd Floor', 'Research Office', 'ISATU-ADM-RESEARCH-OFFICE'],
        ['Administration Building', '2nd Floor', 'Research Services Office', 'ISATU-ADM-RESEARCH'],
        ['Administration Building', '2nd Floor', 'Quality Assurance Office', 'ISATU-ADM-QA'],
        ['Administration Building', '2nd Floor', 'External Affairs / National and International Affairs Office', 'ISATU-ADM-EXT-AFFAIRS'],
        ['Administration Building', '2nd Floor', 'Office of Alumni Affairs and Relations', 'ISATU-ADM-ALUMNI'],
        ['Administration Building', '2nd Floor', 'Office of Gender and Development (GAD)', 'ISATU-ADM-GAD'],
        ['Administration Building', '2nd Floor', 'Public Information and Communications Office (PICO)/Publication Office', 'ISATU-ADM-PICO'],
        ['Administration Building', '2nd Floor', "Office of the Parents' Affairs and Relations", 'ISATU-ADM-PARENTS'],
        ['Administration Building', '2nd Floor', 'Industry Linkages and Development Office', 'ISATU-ADM-LINKAGES'],
        ['Administration Building', '2nd Floor', 'Executive Conference Room', 'ISATU-ADM-CONF'],
        ['Administration Building', 'Ground Floor', 'Planning Development and Auxiliary Services Office', 'ISATU-ADM-PDAS'],
        ['Administration Building', 'Ground Floor', 'Human Resource Management Office (HRMO)', 'ISATU-ADM-HRMO'],
        ['Administration Building', 'Ground Floor', 'Records Section', 'ISATU-ADM-RECORDS'],
        ['Administration Building', 'Ground Floor', "Cashier's Office", 'ISATU-ADM-CASHIER'],
        ['Administration Building', 'Ground Floor', 'Office of the Registrar and Admission', 'ISATU-ADM-REGISTRAR'],
        ['Administration Building', 'Ground Floor', 'Finance Management Services Office/Budget Office', 'ISATU-ADM-BUDGET'],
        ['Administration Building', 'Ground Floor', 'Accounting Office', 'ISATU-ADM-ACCOUNTING'],
        ['Administration Building', 'Ground Floor', 'Supply and Property Management Office', 'ISATU-ADM-SUPPLY'],
        ['Technology Building', 'Ground Floor', 'Office of the Management Information System (MIS)', 'ISATU-TECH-MIS'],
        ['Technology Building', 'Ground Floor', 'Office of the BSIT Coordinator', 'ISATU-TECH-BSIT'],
        ['Technology Building', 'Ground Floor', 'Office of the BIT Coordinator', 'ISATU-TECH-BIT'],
        ['Technology Building', 'Ground Floor', 'Office of the BTVTED Coordinator', 'ISATU-TECH-BTVTED'],
        ['Technology Building', 'Ground Floor', 'Computer Laboratory 1', 'ISATU-TECH-COMPLAB-1'],
        ['Technology Building', 'Ground Floor', 'Electronics & Circuits Workshop', 'ISATU-TECH-WORKSHOP'],
        ['Technology Building', '2nd Floor', 'Computer Laboratory 2', 'ISATU-TECH-COMPLAB-2'],
        ['Technology Building', '2nd Floor', 'IT Cisco & Networking Lab', 'ISATU-TECH-CISCO'],
        ['Technology Building', '2nd Floor', 'Room 201 Lecture Hall', 'ISATU-TECH-201'],
        ['Technology Building', '3rd Floor', 'Drafting & CAD Technology Room', 'ISATU-TECH-DRAFTING'],
        ['Technology Building', '3rd Floor', 'Room 301 Lecture Room', 'ISATU-TECH-301'],
        ['Science Building', 'Ground Floor', 'Office of the BSE Coordinator', 'ISATU-SCI-BSE'],
        ['Science Building', 'Ground Floor', 'Chemistry & Biology Laboratory', 'ISATU-SCI-CHEMLAB'],
        ['Science Building', 'Ground Floor', 'Physics & General Science Laboratory', 'ISATU-SCI-PHYSICS'],
        ['Science Building', 'Ground Floor', 'Room 101 Lecture Room', 'ISATU-SCI-101'],
        ['Science Building', '2nd Floor', 'Room 201 Lecture Room', 'ISATU-SCI-201'],
        ['Science Building', '2nd Floor', 'Faculty Room', 'ISATU-SCI-FACULTY'],
        ['HRT Rooms', 'Ground Floor', 'Office of the BSHM Coordinator', 'ISATU-HRT-BSHM'],
        ['HRT Rooms', 'Ground Floor', 'Commercial Kitchen & Food Laboratory', 'ISATU-HRT-KITCHEN'],
        ['HRT Rooms', 'Ground Floor', 'Dining & Beverage Management Room', 'ISATU-HRT-DINING'],
        ['HRT Rooms', '2nd Floor', 'Mock Hotel & Housekeeping Suite', 'ISATU-HRT-HOTEL'],
        ['HRT Rooms', '2nd Floor', 'HRT Lecture Room 201', 'ISATU-HRT-201'],
        ['Multi-purpose Hall', 'Main Hall', 'Sports Coordinator Office', 'ISATU-MPH-SPORTS'],
        ['Multi-purpose Hall', 'Main Hall', 'Cultural Coordinator Office', 'ISATU-MPH-CULTURAL'],
        ['Multi-purpose Hall', 'Main Hall', 'Main Gymnasium & Auditorium Stage', 'ISATU-MPH-MAIN'],
        ['Multi-purpose Hall', 'Main Hall', 'Bleachers & Electrical Control Panel', 'ISATU-MPH-PANEL'],
        ['Multi-purpose Hall', 'Stage Area', 'Audio-Visual & Lighting Control Booth', 'ISATU-MPH-AV'],
        ['Student Center', 'Ground Floor', 'Office of Student Affairs and Services (OSAS)', 'ISATU-SC-OSAS'],
        ['Student Center', 'Ground Floor', 'Office of the Scholarship Coordinator', 'ISATU-SC-SCHOLARSHIP'],
        ['Student Center', 'Ground Floor', 'Office of the Student Republic', 'ISATU-SC-REPUBLIC'],
        ['Student Center', 'Ground Floor', 'Office of Guidance and Counseling Center', 'ISATU-SC-GUIDANCE'],
        ['Student Center', 'Ground Floor', 'Medical/Dental Clinic', 'ISATU-SC-CLINIC'],
        ['Student Center', 'Ground Floor', 'Safety, Security, Environment and Disaster Risk Reduction Management Office', 'ISATU-SC-SAFETY'],
        ['Student Center', '2nd Floor', 'Office of the Integrated Income and Resource Generation Program', 'ISATU-SC-INCOME'],
        ['Student Center', '2nd Floor', 'Office of the National Service Training Program (NSTP) Coordinator', 'ISATU-SC-NSTP'],
        ['Student Center', '2nd Floor', 'Student Organization & Activities Center', 'ISATU-SC-ORGS'],
        ['Library', '1st Floor', "Librarian's Office", 'ISATU-LIB-OFFICE'],
        ['Library', '1st Floor', 'Circulation & Help Desk', 'ISATU-LIB-CIRC'],
        ['Library', '1st Floor', 'General Reference & Reading Hall', 'ISATU-LIB-READING'],
        ['Library', '2nd Floor', 'E-Library & Digital Research Center', 'ISATU-LIB-ELIB'],
        ['Library', '2nd Floor', 'Periodicals & Archive Wing', 'ISATU-LIB-ARCHIVE'],
        ['Canteen', 'Ground Floor', 'Main Canteen Dining & Food Stall Area', 'ISATU-CAN-MAIN'],
        ['Canteen', 'Ground Floor', 'Kitchen & Food Preparation Section', 'ISATU-CAN-KITCHEN'],
        ['GuardHouse', 'Ground Floor', 'Main Campus Gate Security Post & CCTV Desk', 'ISATU-GH-MAIN']
      ];
      for (const [bldg, flr, rm, qr] of DEFAULT_CAMPUS_LOCATIONS) {
        const [exists] = await rootConn.query(
          `SELECT id FROM campus_locations
           WHERE qr_code = ? OR (LOWER(building) = LOWER(?) AND LOWER(COALESCE(floor, '')) = LOWER(?) AND LOWER(COALESCE(room, '')) = LOWER(?))
           LIMIT 1`,
          [qr, bldg, flr, rm]
        );
        if (exists.length === 0) {
          await rootConn.query(
            'INSERT INTO campus_locations (building, floor, room, qr_code) VALUES (?, ?, ?, ?)',
            [bldg, flr, rm, qr]
          );
        }
      }

      // 3. job_requests columns & enums
      await ensureColumn(rootConn, dbName, 'job_requests', 'urgency_level', "ENUM('Low Risk','Medium Risk','High Risk') NOT NULL DEFAULT 'Medium Risk' AFTER description");
      await ensureColumn(rootConn, dbName, 'job_requests', 'request_type', "ENUM('Standard Request','Urgent Request') NOT NULL DEFAULT 'Standard Request' AFTER urgency_level");
      await ensureColumn(rootConn, dbName, 'job_requests', 'is_standard_form_filled', "BOOLEAN NOT NULL DEFAULT TRUE AFTER request_type");
      await ensureColumn(rootConn, dbName, 'job_requests', 'immediate_supervisor', "VARCHAR(150) DEFAULT NULL AFTER is_standard_form_filled");
      // The optional photo the requester attaches (ch1: "an optional photo",
      // ch3: "submit a maintenance request with a photo").
      await ensureColumn(rootConn, dbName, 'job_requests', 'photo_url', "MEDIUMTEXT DEFAULT NULL AFTER immediate_supervisor");
      await ensureColumn(rootConn, dbName, 'job_requests', 'photo_name', "VARCHAR(255) DEFAULT NULL AFTER photo_url");
      await ensureColumn(rootConn, dbName, 'job_requests', 'materials_used', "TEXT DEFAULT NULL AFTER photo_name");
      await ensureColumn(rootConn, dbName, 'job_requests', 'completion_photo_url', "MEDIUMTEXT DEFAULT NULL AFTER materials_used");
      // The QR tag the request was filed against — the link back to the
      // physical tag on the wall. Not unique: many tickets may share a room.
      await ensureColumn(rootConn, dbName, 'job_requests', 'qr_code_ref', "VARCHAR(64) DEFAULT NULL AFTER photo_name");
      await ensureColumn(rootConn, dbName, 'job_requests', 'is_archived', "BOOLEAN NOT NULL DEFAULT FALSE");
      await ensureColumn(rootConn, dbName, 'job_requests', 'archived_at', "DATETIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'is_replacement_flagged', "BOOLEAN NOT NULL DEFAULT FALSE");
      await ensureColumn(rootConn, dbName, 'job_requests', 'replacement_reason', "TEXT DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'replacement_item_specs', "TEXT DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'replacement_procurement_status', "VARCHAR(100) DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'replacement_disposition', "VARCHAR(20) DEFAULT 'replacement'");
      await ensureColumn(rootConn, dbName, 'job_requests', 'replacement_flagged_by', "VARCHAR(255) DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'replacement_flagged_at', "DATETIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'signed_form_confirmed', "BOOLEAN NOT NULL DEFAULT FALSE");
      await ensureColumn(rootConn, dbName, 'job_requests', 'signed_form_confirmed_by', "INT DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'signed_form_confirmed_at', "DATETIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'urgent_assigned_at', "DATETIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'urgent_overdue_notified', "BOOLEAN NOT NULL DEFAULT FALSE");

      // 4-Party Approval Chain & Tracking columns
      await ensureColumn(rootConn, dbName, 'job_requests', 'requester_approved', "TINYINT(1) NOT NULL DEFAULT 0");
      await ensureColumn(rootConn, dbName, 'job_requests', 'requester_approved_at', "DATETIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'supervisor_id', "INT DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'supervisor_approved', "TINYINT(1) NOT NULL DEFAULT 0");
      await ensureColumn(rootConn, dbName, 'job_requests', 'supervisor_approved_at', "DATETIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'supervisor_remarks', "TEXT DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'admin_approved', "TINYINT(1) NOT NULL DEFAULT 0");
      await ensureColumn(rootConn, dbName, 'job_requests', 'admin_approved_at', "DATETIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'admin_remarks', "TEXT DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'admin_field_remarks', "TEXT DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'campus_admin_approved', "TINYINT(1) NOT NULL DEFAULT 0");
      await ensureColumn(rootConn, dbName, 'job_requests', 'campus_admin_approved_at', "DATETIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'campus_admin_remarks', "TEXT DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'official_tracking_no', "VARCHAR(50) DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'rejection_stage', "VARCHAR(50) DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'rejection_remarks', "TEXT DEFAULT NULL");
      // request_details: JSON snapshot used by the /:id/revise endpoint to
      // carry fields (title, location, scopeOfWorks) that were removed from the
      // main UPDATE columns but still need to be preserved across revisions.
      await ensureColumn(rootConn, dbName, 'job_requests', 'request_details', "JSON DEFAULT NULL");


      // Free-text fields must have no length cap. Older databases shipped
      // job_request_status_history.remarks as VARCHAR(255), which silently
      // truncated every approval remark past 255 characters.
      await widenTextColumn(rootConn, dbName, 'job_requests', 'description');
      await widenTextColumn(rootConn, dbName, 'job_requests', 'replacement_reason');
      await widenTextColumn(rootConn, dbName, 'job_requests', 'replacement_item_specs');
      await widenTextColumn(rootConn, dbName, 'job_request_status_history', 'remarks');

      // ID photos used to sit in VARCHAR(500) on a server with strict mode OFF,
      // so any real photo was silently truncated to garbage while the API still
      // reported success. MEDIUMTEXT holds 16MB and cannot truncate.
      await widenTextColumn(rootConn, dbName, 'users', 'id_photo_url', 'MEDIUMTEXT');
      await widenTextColumn(rootConn, dbName, 'registration_requests', 'id_photo_url', 'MEDIUMTEXT');

      // Client-generated key for a request that was filed while the network was
      // down and is being retried. Without it a retry — whether automatic or
      // the user pressing submit twice — creates a second ticket, and a
      // facilities office does not quietly receive duplicates.
      await ensureColumn(rootConn, dbName, 'job_requests', 'idempotency_key', 'VARCHAR(64) DEFAULT NULL');
      const addIndexSafe = async (idxName, sql) => {
        try {
          await rootConn.query(sql);
        } catch (e) {
          if (!ALREADY_PRESENT.test(e.message)) {
            console.warn(`[migration] Notice on ${idxName}:`, e.message);
          }
        }
      };

      await addIndexSafe('uq_jr_idempotency_key', 'ALTER TABLE `job_requests` ADD UNIQUE INDEX `uq_jr_idempotency_key` (`idempotency_key`)');
      await addIndexSafe('idx_jr_archived_status', 'ALTER TABLE `job_requests` ADD INDEX `idx_jr_archived_status` (`is_archived`, `status`)');
      await addIndexSafe('idx_jr_archived_created', 'ALTER TABLE `job_requests` ADD INDEX `idx_jr_archived_created` (`is_archived`, `created_at`)');
      await addIndexSafe('idx_jr_requester', 'ALTER TABLE `job_requests` ADD INDEX `idx_jr_requester` (`requester_id`)');
      await addIndexSafe('idx_jr_assigned', 'ALTER TABLE `job_requests` ADD INDEX `idx_jr_assigned` (`assigned_to`)');
      await addIndexSafe('idx_jr_supervisor', 'ALTER TABLE `job_requests` ADD INDEX `idx_jr_supervisor` (`supervisor_id`)');

      // Login hardening columns (Phase 2)
      await ensureColumn(rootConn, dbName, 'users', 'failed_login_attempts', "INT NOT NULL DEFAULT 0");
      await ensureColumn(rootConn, dbName, 'users', 'locked_until', "DATETIME DEFAULT NULL");

      // Specific scheduled start/end time on job_requests for technician conflict prevention
      await ensureColumn(rootConn, dbName, 'job_requests', 'scheduled_start_time', "TIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'scheduled_end_time', "TIME DEFAULT NULL");

      // Maintenance personnel assignment confirmation (accept / reject with remarks)
      await ensureColumn(rootConn, dbName, 'job_requests', 'assignment_status', "ENUM('unassigned','pending','accepted','declined') NOT NULL DEFAULT 'unassigned'");
      await ensureColumn(rootConn, dbName, 'job_requests', 'assignment_responded_at', "DATETIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'assignment_decline_remarks', "TEXT DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'last_declined_by', "VARCHAR(150) DEFAULT NULL");

      // Maintenance personnel on-site request verification (valid / not valid)
      await ensureColumn(rootConn, dbName, 'job_requests', 'verifier_id', "INT DEFAULT NULL");
      await addIndexSafe('idx_jr_verifier', 'ALTER TABLE `job_requests` ADD INDEX `idx_jr_verifier` (`verifier_id`)');
      await ensureColumn(rootConn, dbName, 'job_requests', 'verification_status', "ENUM('unverified','verified','invalid') NOT NULL DEFAULT 'unverified'");
      await ensureColumn(rootConn, dbName, 'job_requests', 'verified_by', "INT DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'verified_at', "DATETIME DEFAULT NULL");
      await ensureColumn(rootConn, dbName, 'job_requests', 'verification_remarks', "TEXT DEFAULT NULL");

      // Multi-supervisor assignment join table (Superadmin can assign 1 or multiple Immediate Supervisors)
      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS \`user_supervisors\` (
          \`user_id\`       INT NOT NULL,
          \`supervisor_id\` INT NOT NULL,
          \`created_at\`    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (\`user_id\`, \`supervisor_id\`),
          INDEX \`idx_us_supervisor\` (\`supervisor_id\`),
          CONSTRAINT \`fk_us_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE,
          CONSTRAINT \`fk_us_supervisor\` FOREIGN KEY (\`supervisor_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
      try {
        await rootConn.query(`
          INSERT IGNORE INTO user_supervisors (user_id, supervisor_id)
          SELECT u.id, u.supervisor_id
          FROM users u
          JOIN users s ON s.id = u.supervisor_id
          WHERE u.supervisor_id IS NOT NULL AND u.supervisor_id <> u.id
        `);
      } catch (e) {
        console.warn('[migration] user_supervisors backfill notice:', e.message);
      }

      // Audit log table (Phase 2: who did what, when)
      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS \`audit_log\` (
          \`id\`         INT AUTO_INCREMENT PRIMARY KEY,
          \`actor_id\`   INT DEFAULT NULL,
          \`action\`     VARCHAR(100) NOT NULL,
          \`entity\`     VARCHAR(50) NOT NULL,
          \`entity_id\`  VARCHAR(50) DEFAULT NULL,
          \`details\`    TEXT DEFAULT NULL,
          \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX \`idx_audit_actor\` (\`actor_id\`),
          INDEX \`idx_audit_entity\` (\`entity\`, \`entity_id\`),
          INDEX \`idx_audit_created_at\` (\`created_at\`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
      await addIndexSafe('idx_audit_created_at', 'ALTER TABLE `audit_log` ADD INDEX `idx_audit_created_at` (`created_at`)');

      // ticket_sequences table: atomic, race-condition-safe ticket numbering.
      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS \`ticket_sequences\` (
          \`year\`    YEAR NOT NULL PRIMARY KEY,
          \`last_no\` INT  NOT NULL DEFAULT 0
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      // Sync ticket_sequences from existing job_requests so sequence never collides with existing records
      try {
        const [seqRows] = await rootConn.query(`
          SELECT 
            CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(ticket_no, '-', 2), '-', -1) AS UNSIGNED) AS yr,
            MAX(CAST(SUBSTRING_INDEX(ticket_no, '-', -1) AS UNSIGNED)) AS max_no
          FROM job_requests
          WHERE ticket_no REGEXP '^JR-[0-9]{4}-[0-9]+$'
          GROUP BY yr
        `);
        for (const row of seqRows) {
          if (row.yr && row.max_no) {
            await rootConn.query(`
              INSERT INTO ticket_sequences (\`year\`, last_no)
              VALUES (?, ?)
              ON DUPLICATE KEY UPDATE last_no = GREATEST(last_no, VALUES(last_no))
            `, [row.yr, row.max_no]);
          }
        }
      } catch (e) {
        console.warn('[migration] ticket_sequences sync notice:', e.message);
      }

      // tracking_sequences table: atomic official TRK-YYYY-NNNN generation.
      // Issued once on final approval + technician assignment to avoid conflicts.
      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS \`tracking_sequences\` (
          \`year\`    YEAR NOT NULL PRIMARY KEY,
          \`last_no\` INT  NOT NULL DEFAULT 0
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      // Sync tracking_sequences from existing job_requests
      try {
        const [trkRows] = await rootConn.query(`
          SELECT 
            CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(official_tracking_no, '-', 2), '-', -1) AS UNSIGNED) AS yr,
            MAX(CAST(SUBSTRING_INDEX(official_tracking_no, '-', -1) AS UNSIGNED)) AS max_no
          FROM job_requests
          WHERE official_tracking_no REGEXP '^TRK-[0-9]{4}-[0-9]+$'
          GROUP BY yr
        `);
        for (const row of trkRows) {
          if (row.yr && row.max_no) {
            await rootConn.query(`
              INSERT INTO tracking_sequences (\`year\`, last_no)
              VALUES (?, ?)
              ON DUPLICATE KEY UPDATE last_no = GREATEST(last_no, VALUES(last_no))
            `, [row.yr, row.max_no]);
          }
        }
      } catch (e) {
        console.warn('[migration] tracking_sequences sync notice:', e.message);
      }

      // documents: add file_size for storage quota tracking
      await ensureColumn(rootConn, dbName, 'documents', 'file_size', 'INT UNSIGNED DEFAULT NULL');

      // Update status enum for job_requests
      try {
        await rootConn.query(
          `ALTER TABLE \`job_requests\` MODIFY COLUMN \`status\`
           ${LIFECYCLE_STATUS_ENUM}
           NOT NULL DEFAULT 'Pending'`
        );
      } catch (e) {
        console.warn('[migration] Notice on job_requests status enum update:', e.message);
      }

      // The category enum was still the original six trade slugs
      // (electrical/plumbing/carpentry/ict/janitorial/other) while the app
      // writes the human-readable trade names. This MariaDB runs without
      // STRICT_TRANS_TABLES, so an unmatched ENUM value is NOT an error: it is
      // silently stored as '' with no warning and the API still answers 201.
      // Every ticket except "Electrical" therefore lost its category, and the
      // category filters and analytics had nothing left to group by.
      // Widen the enum to the real vocabulary so a value the app can produce is
      // always a value the column accepts.
      try {
        await rootConn.query(
          `ALTER TABLE \`job_requests\` MODIFY COLUMN \`category\`
           ENUM(${CATEGORY_ENUM_MEMBERS}) NOT NULL DEFAULT 'Electrical'`
        );
        console.log('[migration] job_requests.category enum aligned with the app vocabulary.');
      } catch (e) {
        console.warn('[migration] Notice on job_requests category enum update:', e.message);
      }

      // The official control number is the identifier printed on the signed
      // QF-PDAS-DC-01 form. It is generated from an atomic sequence, but an
      // admin can also override it by hand, and without a unique index two
      // tickets can end up carrying the same control number on paper. MySQL
      // allows many NULLs in a UNIQUE index, so existing un-numbered rows are
      // unaffected.
      try {
        await rootConn.query(
          'ALTER TABLE `job_requests` ADD UNIQUE KEY `uq_jr_official_tracking_no` (`official_tracking_no`)'
        );
      } catch (e) {
        // 1061 = duplicate key name (already present), 1062 = existing duplicate
        // values. Either way there is nothing further to do at boot; pre-existing
        // duplicates are reported by `npm run check:duplicates`.
        if (!ALREADY_PRESENT.test(e.message)) {
          console.warn('[migration] Notice on official_tracking_no unique index:', e.message);
        }
      }

      // 4. evaluations columns (ISO/IEC 25010)
      await ensureColumn(rootConn, dbName, 'evaluations', 'rating', 'TINYINT NOT NULL DEFAULT 5');
      await ensureColumn(rootConn, dbName, 'evaluations', 'functional_suitability', 'TINYINT NOT NULL DEFAULT 5');
      await ensureColumn(rootConn, dbName, 'evaluations', 'usability', 'TINYINT NOT NULL DEFAULT 5');
      await ensureColumn(rootConn, dbName, 'evaluations', 'reliability', 'TINYINT NOT NULL DEFAULT 5');
      await ensureColumn(rootConn, dbName, 'evaluations', 'performance_efficiency', 'TINYINT NOT NULL DEFAULT 5');
      // The fifth characteristic the paper evaluates (ch1.md:42, ch3.md:162).
      // The other four were the only ones implemented, so objective 9 could not
      // be answered for security. Runs before app.listen (server.js:171), so the
      // column exists before the first INSERT can reference it.
      await ensureColumn(rootConn, dbName, 'evaluations', 'security', 'TINYINT NOT NULL DEFAULT 5');

      // CSM (Client Satisfaction Measurement - QF-HRM-15) columns
      await ensureColumn(rootConn, dbName, 'evaluations', 'consent', 'TINYINT(1) DEFAULT 1');
      await ensureColumn(rootConn, dbName, 'evaluations', 'client_type', "VARCHAR(50) DEFAULT 'Government'");
      await ensureColumn(rootConn, dbName, 'evaluations', 'region', "VARCHAR(100) DEFAULT 'Region VI - Western Visayas'");
      await ensureColumn(rootConn, dbName, 'evaluations', 'service_availed', 'VARCHAR(255) DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'cc1', 'VARCHAR(50) DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'cc2', 'VARCHAR(50) DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'cc3', 'VARCHAR(50) DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'sqd0', 'TINYINT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'sqd1', 'TINYINT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'sqd2', 'TINYINT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'sqd3', 'TINYINT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'sqd4', 'TINYINT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'sqd5', 'TINYINT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'sqd6', 'TINYINT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'sqd7', 'TINYINT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'sqd8', 'TINYINT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'suggestions', 'TEXT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'csm_data', 'JSON DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'evaluations', 'csm_doc_code', 'VARCHAR(40) DEFAULT NULL');

      // Atomic sequence table for program/office-based Feedback / CSM Document Codes (QF-<CODE>-01)
      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS \`csm_doc_sequences\` (
          \`unit_code\` VARCHAR(24) NOT NULL PRIMARY KEY,
          \`last_no\`   INT         NOT NULL DEFAULT 0
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      // Upgrade legacy year-keyed csm_doc_sequences table to unit_code-keyed table if needed
      try {
        const [seqCols] = await rootConn.query(
          `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'csm_doc_sequences'`,
          [dbName]
        );
        const colNames = new Set(seqCols.map((c) => c.COLUMN_NAME));
        if (!colNames.has('unit_code')) {
          await rootConn.query('DROP TABLE `csm_doc_sequences`');
          await rootConn.query(`
            CREATE TABLE \`csm_doc_sequences\` (
              \`unit_code\` VARCHAR(24) NOT NULL PRIMARY KEY,
              \`last_no\`   INT         NOT NULL DEFAULT 0
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
          `);
        }
      } catch (e) {
        console.warn('[migration] Notice upgrading csm_doc_sequences:', e.message);
      }

      try {
        await rootConn.query(
          'ALTER TABLE `evaluations` ADD UNIQUE KEY `uq_eval_csm_doc_code` (`csm_doc_code`)'
        );
      } catch (e) {
        if (!ALREADY_PRESENT.test(e.message) && !/1062|Duplicate entry/i.test(e.message)) {
          console.warn('[migration] Notice on evaluations csm_doc_code unique index:', e.message);
        }
      }

      // Backfill evaluations missing csm_doc_code (or holding legacy QF-HRM-15-YYYY-NNNN codes)
      // in chronological order per requester program/office (QF-<CODE>-01).
      try {
        const { resolveCsmUnitCode, formatCsmDocCode, parseCsmDocCode } = await import('../utils/csmDocCode.js');
        const [missingCsmRows] = await rootConn.query(
          `SELECT e.id, e.csm_doc_code, e.csm_data,
                  jr.request_details,
                  COALESCE(NULLIF(TRIM(req_u.department), ''), NULLIF(TRIM(eval_u.department), ''), NULLIF(TRIM(req_u.office), ''), NULLIF(TRIM(eval_u.office), '')) AS raw_unit
             FROM \`evaluations\` e
             LEFT JOIN \`job_requests\` jr ON jr.id = e.job_request_id
             LEFT JOIN \`users\` req_u ON req_u.id = jr.requester_id
             LEFT JOIN \`users\` eval_u ON eval_u.id = e.evaluated_by
            WHERE e.\`csm_doc_code\` IS NULL
               OR TRIM(e.\`csm_doc_code\`) = ''
               OR e.\`csm_doc_code\` LIKE 'QF-HRM-15-%'
            ORDER BY e.\`created_at\` ASC, e.\`id\` ASC`
        );
        if (missingCsmRows.length > 0) {
          const [existingCodes] = await rootConn.query(
            "SELECT `csm_doc_code` FROM `evaluations` WHERE `csm_doc_code` IS NOT NULL AND TRIM(`csm_doc_code`) <> '' AND `csm_doc_code` NOT LIKE 'QF-HRM-15-%'"
          );
          const [seqRows] = await rootConn.query('SELECT `unit_code`, `last_no` FROM `csm_doc_sequences`');
          const maxByUnit = new Map();
          for (const s of seqRows) {
            maxByUnit.set(String(s.unit_code || '').toUpperCase(), Number(s.last_no) || 0);
          }
          for (const row of existingCodes) {
            const parsed = parseCsmDocCode(row.csm_doc_code);
            if (parsed) {
              maxByUnit.set(parsed.unitCode, Math.max(maxByUnit.get(parsed.unitCode) || 0, parsed.seq));
            }
          }
          for (const ev of missingCsmRows) {
            let detailsUnit = '';
            if (ev.request_details) {
              try {
                const parsedDetails = typeof ev.request_details === 'string'
                  ? JSON.parse(ev.request_details)
                  : ev.request_details;
                detailsUnit = parsedDetails?.department || parsedDetails?.office || parsedDetails?.officeOfClient || '';
              } catch { /* ignore malformed JSON */ }
            }
            const unitCode = resolveCsmUnitCode(ev.raw_unit || detailsUnit);
            const nextNo = (maxByUnit.get(unitCode) || 0) + 1;
            maxByUnit.set(unitCode, nextNo);
            const code = formatCsmDocCode(unitCode, nextNo);
            let updatedCsmData = ev.csm_data;
            if (ev.csm_data) {
              try {
                const obj = typeof ev.csm_data === 'string' ? JSON.parse(ev.csm_data) : { ...ev.csm_data };
                obj.docCode = code;
                obj.departmentCode = unitCode;
                updatedCsmData = JSON.stringify(obj);
              } catch { /* keep existing */ }
            }
            await rootConn.query(
              'UPDATE `evaluations` SET `csm_doc_code` = ?, `csm_data` = ? WHERE `id` = ?',
              [code, updatedCsmData, ev.id]
            );
          }
          for (const [unitCode, lastNo] of maxByUnit.entries()) {
            await rootConn.query(
              'INSERT INTO `csm_doc_sequences` (`unit_code`, `last_no`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `last_no` = GREATEST(`last_no`, VALUES(`last_no`))',
              [unitCode, lastNo]
            );
          }
        }
      } catch (e) {
        console.warn('[migration] Notice backfilling evaluations.csm_doc_code:', e.message);
      }

      /* One evaluation per person per request.
         The POST handler checks for an existing row before inserting, but two
         submissions in flight both read "none found" and both insert. This
         constraint is the real guard; the handler turns a violation into the
         same 409 the check would have produced. */
      try {
        await rootConn.query(
          'ALTER TABLE `evaluations` ADD UNIQUE KEY `uq_eval_job_user` (`job_request_id`, `evaluated_by`)'
        );
      } catch (e) {
        if (!ALREADY_PRESENT.test(e.message) && !/1062|Duplicate entry/i.test(e.message)) {
          console.warn('[migration] Notice on evaluations unique index:', e.message);
        }
      }

      // 5. preventive_maintenance_schedules table
      await rootConn.query(`
        CREATE TABLE IF NOT EXISTS \`preventive_maintenance_schedules\` (
          \`id\`                    INT AUTO_INCREMENT PRIMARY KEY,
          \`title\`                 VARCHAR(255) NOT NULL,
          \`category\`              VARCHAR(100) NOT NULL,
          \`scheduled_date\`        DATE NOT NULL,
          \`time_window\`           VARCHAR(100) DEFAULT '08:00 AM - 12:00 PM',
          \`location\`              VARCHAR(255) NOT NULL,
          \`assigned_to\`           INT DEFAULT NULL,
          \`in_charge_name\`        VARCHAR(150) DEFAULT NULL,
          \`status\`                ENUM('Scheduled','In Progress','Completed','Cancelled') NOT NULL DEFAULT 'Scheduled',
          \`description\`           TEXT DEFAULT NULL,
          \`recurrence\`            VARCHAR(50) DEFAULT 'Quarterly',
          \`reminder_lead\`         VARCHAR(50) DEFAULT '1 day before',
          \`completed_at\`          DATETIME DEFAULT NULL,
          \`completed_by\`          INT DEFAULT NULL,
          \`completion_notes\`      TEXT DEFAULT NULL,
          \`completion_photo\`      MEDIUMTEXT DEFAULT NULL,
          \`completion_photo_name\` VARCHAR(255) DEFAULT NULL,
          \`created_at\`            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT \`fk_pms_assigned\` FOREIGN KEY (\`assigned_to\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);
      await ensureColumn(rootConn, dbName, 'preventive_maintenance_schedules', 'description', 'TEXT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'preventive_maintenance_schedules', 'recurrence', "VARCHAR(50) DEFAULT 'Quarterly'");
      await ensureColumn(rootConn, dbName, 'preventive_maintenance_schedules', 'reminder_lead', "VARCHAR(50) DEFAULT '1 day before'");
      await ensureColumn(rootConn, dbName, 'preventive_maintenance_schedules', 'completed_at', 'DATETIME DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'preventive_maintenance_schedules', 'completed_by', 'INT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'preventive_maintenance_schedules', 'completion_notes', 'TEXT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'preventive_maintenance_schedules', 'completion_photo', 'MEDIUMTEXT DEFAULT NULL');
      await ensureColumn(rootConn, dbName, 'preventive_maintenance_schedules', 'completion_photo_name', 'VARCHAR(255) DEFAULT NULL');
      await addIndexSafe('idx_pms_status_date', 'ALTER TABLE `preventive_maintenance_schedules` ADD INDEX `idx_pms_status_date` (`status`, `scheduled_date`)');

      // messages: ensure contact_name and contact_email columns for public inquiries
      await ensureColumn(rootConn, dbName, 'messages', 'contact_name', 'VARCHAR(150) DEFAULT NULL AFTER recipient_id');
      await ensureColumn(rootConn, dbName, 'messages', 'contact_email', 'VARCHAR(150) DEFAULT NULL AFTER contact_name');

      // notifications: archive instead of permanently deleting. Older databases
      // only had is_read, so the column is added on boot for existing installs.
      await ensureColumn(rootConn, dbName, 'notifications', 'is_archived', 'BOOLEAN NOT NULL DEFAULT FALSE');
      await ensureColumn(rootConn, dbName, 'notifications', 'archived_at', 'DATETIME DEFAULT NULL');
      await addIndexSafe('idx_notif_archived', 'ALTER TABLE `notifications` ADD INDEX `idx_notif_archived` (`user_id`, `is_archived`)');
      await addIndexSafe('idx_notif_user_archived_created', 'ALTER TABLE `notifications` ADD INDEX `idx_notif_user_archived_created` (`user_id`, `is_archived`, `created_at`)');

      // password_resets: ensure table exists for secure OTP authentication
      try {
        await rootConn.query(`
          CREATE TABLE IF NOT EXISTS \`password_resets\` (
            \`id\`         INT AUTO_INCREMENT PRIMARY KEY,
            \`email\`      VARCHAR(150) NOT NULL,
            \`otp_hash\`   VARCHAR(255) NOT NULL,
            \`expires_at\` DATETIME NOT NULL,
            \`attempts\`   INT NOT NULL DEFAULT 0,
            \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX \`idx_pwd_resets_email\` (\`email\`),
            INDEX \`idx_pwd_resets_expires\` (\`expires_at\`)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
      } catch (e) {
        console.warn('[migration] password_resets table setup notice:', e.message);
      }

      // ── Supervisor role migration (one-time, idempotent) ─────────────────
      // Any user whose role is 'supervisor' becomes role='faculty' (or 'staff')
      // with is_supervisor=1. The 'supervisor' role value is then removed from
      // the ENUM. This is done before the MODIFY so no live row uses the old value.
      try {
        const [supRows] = await rootConn.query(
          "SELECT id, role FROM users WHERE role = 'supervisor'"
        );
        if (supRows.length > 0) {
          await rootConn.query(
            "UPDATE users SET role = 'faculty', is_supervisor = 1 WHERE role = 'supervisor'"
          );
          console.log(`[migration] Migrated ${supRows.length} user(s) from role='supervisor' to role='faculty' with is_supervisor=1.`);
        } else {
          console.log('[migration] No legacy supervisor role accounts found (already migrated or not yet seeded).');
        }
      } catch (e) {
        console.warn('[migration] Notice on supervisor role migration:', e.message);
      }

      // Add the supervisor_id FK constraint (deferred so column & data exist first).
      try {
        await rootConn.query(
          'ALTER TABLE `users` ADD CONSTRAINT `fk_user_supervisor` FOREIGN KEY (`supervisor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL'
        );
      } catch (e) {
        if (!ALREADY_PRESENT.test(e.message)) {
          console.warn('[migration] Notice on users.supervisor_id FK:', e.message);
        }
      }

      // Update role enum — ensure 'superadmin' is included, remove 'supervisor', keep all other values.
      try {
        await rootConn.query(
          `ALTER TABLE \`users\` MODIFY COLUMN \`role\`
           ENUM('superadmin','admin','campus_admin','faculty','staff','maintenance','technician')
           NOT NULL DEFAULT 'faculty'`
        );
        console.log('[migration] users.role ENUM: updated with superadmin value.');
      } catch (e) {
        console.warn('[migration] Notice on users role enum update:', e.message);
      }

      try {
        await rootConn.query(
          `ALTER TABLE \`registration_requests\` MODIFY COLUMN \`role\`
           ENUM('faculty','staff')
           NOT NULL DEFAULT 'faculty'`
        );
      } catch (e) {
        console.warn('[migration] Notice on registration_requests role enum update:', e.message);
      }
    }

    // ── Step 3: Seed admin user if none exists ─────────────────
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@gmail.com';
    const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
    const adminFirst = process.env.ADMIN_FIRST_NAME || 'Kristine J.';
    const adminLast = process.env.ADMIN_LAST_NAME || 'Amar';

    if (adminEmail && adminPassword) {
      const [existing] = await rootConn.query(
        'SELECT id FROM users WHERE email = ?',
        [adminEmail]
      );

      if (existing.length === 0) {
        const hash = await bcrypt.hash(adminPassword, 10);
        await rootConn.query(
          `INSERT INTO users (first_name, last_name, email, password_hash, role, status)
           VALUES (?, ?, ?, ?, 'admin', 'active')`,
          [adminFirst, adminLast, adminEmail, hash]
        );
        console.log(`[setup] Admin account created: ${adminEmail}`);
      } else {
        console.log(`[setup] Admin account already exists: ${adminEmail}`);
      }
    }

    // ── Step 4: Seed default test accounts for all roles ───────
    /* These accounts have published, well-known passwords and were re-created
       on every boot. That is fine for a thesis demo on a laptop and dangerous
       anywhere else, so production never seeds them and never falls back to a
       hard-coded admin password. */
    const isProduction = process.env.NODE_ENV === 'production';

    if (isProduction) {
      console.log('[setup] NODE_ENV=production — skipping demo account seeding.');
      if (!process.env.ADMIN_PASSWORD) {
        console.error('[setup] WARNING: ADMIN_PASSWORD is not set and the demo admin');
        console.error('        seed is disabled in production. Create the first admin');
        console.error('        with: npm run seed:admin');
      }
    } else {
      const testAccounts = [
        { firstName: 'Super', lastName: 'Administrator', email: 'superadmin@gmail.com', password: 'superadmin123', role: 'superadmin', department: 'Office of Institutional Systems' },
        { firstName: 'Dr. Ramil G.', lastName: 'Lumauag', email: 'campusadmin@gmail.com', password: 'admin123', role: 'campus_admin', department: 'Office of the Campus Administrator' },
        // Note: supervisor@gmail.com is now a faculty account with is_supervisor=1
        { firstName: 'Engr. Roberto D.', lastName: 'Cruz', email: 'supervisor@gmail.com', password: 'supervisor123', role: 'faculty', department: 'Office of Instruction', isSupervisor: 1 },
        { firstName: 'Mark', lastName: 'Villanueva', email: 'maintenance@gmail.com', password: 'tech123', role: 'maintenance', department: 'Planning, Development, and Auxiliary Services' },
        { firstName: 'Elena', lastName: 'Ramos', email: 'faculty@gmail.com', password: 'faculty123', role: 'faculty', department: 'BSIT' },
        { firstName: 'Juan', lastName: 'Santos', email: 'staff@gmail.com', password: 'staff123', role: 'staff', department: 'Planning, Development, and Auxiliary Services Office' },
      ];

      for (const acct of testAccounts) {
        const [ex] = await rootConn.query('SELECT id FROM users WHERE email = ?', [acct.email]);
        if (ex.length === 0) {
          const h = await bcrypt.hash(acct.password, 10);
          await rootConn.query(
            `INSERT INTO users (first_name, last_name, email, password_hash, role, is_supervisor, department, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
            [acct.firstName, acct.lastName, acct.email, h, acct.role, acct.isSupervisor || 0, acct.department || null]
          );
          console.log(`[setup] Test account created (${acct.role}${acct.isSupervisor ? ' [Supervisor designation]' : ''}): ${acct.email}`);
        } else if (acct.isSupervisor) {
          // If the account already exists (prior seeding as 'supervisor' role),
          // ensure is_supervisor flag is set after migration.
          await rootConn.query(
            'UPDATE users SET role = ?, is_supervisor = 1 WHERE email = ? AND (role = ? OR role = ?)',
            [acct.role, acct.email, acct.role, 'supervisor']
          );
        }
      }

      // Link faculty demo user to supervisor demo user
      const [supUser] = await rootConn.query("SELECT id FROM users WHERE email = 'supervisor@gmail.com' LIMIT 1");
      if (supUser.length) {
        await rootConn.query("UPDATE users SET supervisor_id = ? WHERE email = 'faculty@gmail.com'", [supUser[0].id]);
      }
    }

    // Seed initial preventive maintenance schedules
    const sampleSchedules = [
      {
        title: 'Gutter Clearing & Roof Drainage Inspection',
        category: 'Safety & Compliance',
        scheduled_date: '2026-10-08',
        time_window: '08:00 AM - 12:00 PM',
        location: 'ISAT U Admin Building',
        in_charge_name: 'Mark Villanueva',
        description: 'Clear leaves and debris from box gutters and downspout heads before rainy spells.',
        recurrence: 'Quarterly',
        reminder_lead: '1 day before'
      },
      {
        title: 'AC Filter Cleaning & Performance Inspection',
        category: 'Air Conditioning',
        scheduled_date: '2026-10-26',
        time_window: '09:00 AM - 12:00 PM',
        location: 'Computer Laboratory 1 & 2',
        in_charge_name: 'Mark Villanueva',
        description: 'Clean blower wheel, wash air filters, check refrigerant pressure and thermostat response.',
        recurrence: 'Monthly',
        reminder_lead: '1 day before'
      },
      {
        title: 'Electrical Panel & Circuit Breaker Check',
        category: 'Electrical',
        scheduled_date: '2026-10-28',
        time_window: '01:00 PM - 04:00 PM',
        location: 'Main Academic Building (Ground & 2nd Floor)',
        in_charge_name: 'Mark Villanueva',
        description: 'Inspect distribution boards, thermal scan connections for hot spots, tighten lug terminals.',
        recurrence: 'Quarterly',
        reminder_lead: '2 days before'
      },
      {
        title: 'Fire Extinguisher & Safety Equipment Inspection',
        category: 'Safety & Compliance',
        scheduled_date: '2026-10-30',
        time_window: '08:00 AM - 11:30 AM',
        location: 'Campus-wide (All Buildings & Laboratories)',
        in_charge_name: 'Mark Villanueva',
        description: 'Verify pressure gauges, inspect pin seals, tag certification records, check emergency exits.',
        recurrence: 'Monthly',
        reminder_lead: '1 day before'
      },
      {
        title: 'Water Storage Tank & Booster Pump Servicing',
        category: 'Water/Sanitary',
        scheduled_date: '2026-11-04',
        time_window: '08:00 AM - 12:00 PM',
        location: 'Overhead Water Reservoir & GSM Pump House',
        in_charge_name: 'Mark Villanueva',
        description: 'Check float switches, flush drainage valves, service booster pump pressure switches.',
        recurrence: 'Quarterly',
        reminder_lead: '3 days before'
      },
      {
        title: 'Backup Diesel Generator Load & Battery Health Test',
        category: 'Mechanical',
        scheduled_date: '2026-11-10',
        time_window: '09:00 AM - 11:00 AM',
        location: 'Powerhouse / Generator Shed',
        in_charge_name: 'Mark Villanueva',
        description: 'Check battery electrolyte levels, test automatic transfer switch (ATS), run 15-minute load test.',
        recurrence: 'Monthly',
        reminder_lead: '1 day before'
      }
    ];

    for (const s of sampleSchedules) {
      const [ex] = await rootConn.query(
        'SELECT id FROM preventive_maintenance_schedules WHERE title = ? AND scheduled_date = ?',
        [s.title, s.scheduled_date]
      );
      if (ex.length === 0) {
        await rootConn.query(
          `INSERT INTO preventive_maintenance_schedules 
             (title, category, scheduled_date, time_window, location, in_charge_name, description, recurrence, reminder_lead, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Scheduled')`,
          [s.title, s.category, s.scheduled_date, s.time_window, s.location, s.in_charge_name, s.description, s.recurrence, s.reminder_lead]
        );
      }
    }

    // ── Organizational Units & Academic Year Term Migrations ────────────────
    await ensureColumn(rootConn, dbName, 'users', 'term_start_year', 'SMALLINT DEFAULT NULL');
    await ensureColumn(rootConn, dbName, 'users', 'term_end_year', 'SMALLINT DEFAULT NULL');

    await rootConn.query(`
        CREATE TABLE IF NOT EXISTS \`organizational_units\` (
          \`id\`                         INT AUTO_INCREMENT PRIMARY KEY,
          \`type\`                       ENUM('office','department') NOT NULL,
          \`name\`                       VARCHAR(150) NOT NULL,
          \`supervisor_id\`              INT DEFAULT NULL,
          \`supervisor_term_start_year\` SMALLINT DEFAULT NULL,
          \`supervisor_term_end_year\`   SMALLINT DEFAULT NULL,
          \`is_archived\`                BOOLEAN NOT NULL DEFAULT FALSE,
          \`archived_at\`                DATETIME DEFAULT NULL,
          \`created_at\`                 TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          \`updated_at\`                 TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY \`uq_org_unit_type_name\` (\`type\`, \`name\`),
          INDEX \`idx_org_unit_supervisor\` (\`supervisor_id\`),
          CONSTRAINT \`fk_org_unit_supervisor\` FOREIGN KEY (\`supervisor_id\`) REFERENCES \`users\`(\`id\`) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
    await ensureColumn(rootConn, dbName, 'organizational_units', 'is_archived', 'BOOLEAN NOT NULL DEFAULT FALSE');
    await ensureColumn(rootConn, dbName, 'organizational_units', 'archived_at', 'DATETIME DEFAULT NULL');

    // Clean legacy duplicate / renamed labels on existing user rows
    await rootConn.query("UPDATE users SET department = 'BIndTech' WHERE department = 'BIT'");
    await rootConn.query("UPDATE users SET office = 'Research Office' WHERE office = 'Research Services Office'");

    // Seed deduplicated Departments & Offices (idempotent)
    for (const deptName of DEFAULT_DEPARTMENTS) {
      await rootConn.query(
        "INSERT IGNORE INTO organizational_units (type, name) VALUES ('department', ?)",
        [deptName]
      );
    }
    for (const officeName of DEFAULT_OFFICES) {
      await rootConn.query(
        "INSERT IGNORE INTO organizational_units (type, name) VALUES ('office', ?)",
        [officeName]
      );
    }
    // Remove legacy duplicate rows from organizational_units if they existed
    await rootConn.query(
      `DELETE FROM organizational_units
          WHERE (type = 'office' AND name IN (
            'Research Services Office',
            'Office of the BSIT Coordinator',
            'Office of the BSHM Coordinator',
            'Office of the BIT Coordinator',
            'Office of the BTVTED Coordinator',
            'Office of the BSE Coordinator'
          ))
          OR (type = 'department' AND name = 'BIT')`
    );

    // Auto-link designated heads if their registered active accounts already exist in `users`
    const knownHeads = [
      { type: 'department', name: 'BSIT', firstLike: 'Sonia%', lastLike: 'Bolivar%' },
      { type: 'department', name: 'BSHM', firstLike: 'Barbara%', lastLike: 'Tabangcura%' },
      { type: 'department', name: 'BSE', firstLike: 'Roselyn%', lastLike: 'Abuan%' },
      { type: 'department', name: 'BTVTED', firstLike: 'Roshin%', lastLike: 'Quitor%' },
      { type: 'office', name: 'Research Office', firstLike: '%Rosalie%', lastLike: 'Diaday%' },
    ];
    for (const kh of knownHeads) {
      const [unitRows] = await rootConn.query(
        'SELECT id, supervisor_id FROM organizational_units WHERE type = ? AND name = ? LIMIT 1',
        [kh.type, kh.name]
      );
      if (unitRows.length && !unitRows[0].supervisor_id) {
        const [uRows] = await rootConn.query(
          "SELECT id FROM users WHERE status = 'active' AND first_name LIKE ? AND last_name LIKE ? LIMIT 1",
          [kh.firstLike, kh.lastLike]
        );
        if (uRows.length) {
          await rootConn.query(
            'UPDATE organizational_units SET supervisor_id = ? WHERE id = ?',
            [uRows[0].id, unitRows[0].id]
          );
          await rootConn.query('UPDATE users SET is_supervisor = 1 WHERE id = ?', [uRows[0].id]);
        }
      }
    }

    // Ensure persistent revoked_tokens table exists (survives server restarts)
    await rootConn.query(`
        CREATE TABLE IF NOT EXISTS revoked_tokens (
          token_hash CHAR(64) NOT NULL PRIMARY KEY,
          expires_at DATETIME NOT NULL,
          revoked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_revoked_tokens_expires (expires_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
    // Prune already-expired revoked tokens on startup
    await rootConn.query('DELETE FROM revoked_tokens WHERE expires_at < NOW()');

    // In-app messaging columns (nullable sender_id for public contact inquiries, ticket reference, per-user unread tracking, edit timestamps, activity sort)
    const [senderIdCol] = await rootConn.query(
      `SELECT IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'messages' AND COLUMN_NAME = 'sender_id'`,
      [dbName]
    );
    if (senderIdCol[0]?.IS_NULLABLE === 'NO') {
      await rootConn.query('ALTER TABLE messages MODIFY COLUMN sender_id INT DEFAULT NULL');
    }
    await ensureColumn(rootConn, dbName, 'messages', 'control_no', 'VARCHAR(60) DEFAULT NULL AFTER contact_email');
    await ensureColumn(rootConn, dbName, 'messages', 'last_sender_id', 'INT DEFAULT NULL AFTER is_read');
    await ensureColumn(rootConn, dbName, 'messages', 'edited_at', 'DATETIME DEFAULT NULL AFTER last_sender_id');
    await ensureColumn(rootConn, dbName, 'messages', 'updated_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at');
    await ensureColumn(rootConn, dbName, 'message_replies', 'edited_at', 'DATETIME DEFAULT NULL AFTER body');
    await rootConn.query('UPDATE messages SET last_sender_id = sender_id WHERE last_sender_id IS NULL AND sender_id IS NOT NULL');
    try {
      await rootConn.query('ALTER TABLE `messages` ADD INDEX `idx_msg_recipient_read_updated` (`recipient_id`, `is_read`, `updated_at`)');
    } catch (e) {
      if (e.errno !== 1061 && e.code !== 'ER_DUP_KEYNAME') throw e;
    }

    console.log('[setup] Auto-setup & migrations complete.');
  } finally {
    await rootConn.end();
  }
}

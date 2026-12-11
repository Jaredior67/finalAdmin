import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatLocalISODate } from '../src/routes/preventiveRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '../..');

test('formatLocalISODate formats local calendar dates without UTC day shift', () => {
  const localMidnight = new Date(2026, 11, 7, 0, 15, 0); // Dec 7, 2026 00:15 local
  assert.equal(formatLocalISODate(localMidnight), '2026-12-07');
  assert.equal(formatLocalISODate('2026-12-07'), '2026-12-07');
  assert.equal(formatLocalISODate('2026-12-07T00:00:00.000Z'), '2026-12-07');
  assert.equal(formatLocalISODate('not-a-date'), '');
});

test('preventiveRoutes enforces real-time completion rules, overdue director override, and scheduling permissions', () => {
  const src = fs.readFileSync(
    path.join(root, 'backend/src/routes/preventiveRoutes.js'),
    'utf8'
  );

  // Scheduling, rescheduling, and removal are PDAS Director (admin) / Superadmin only
  assert.match(src, /router\.post\('\/',\s*requireRole\('superadmin',\s*'admin'\)/, 'POST / must be restricted to superadmin and admin');
  assert.match(src, /router\.put\('\/:id',\s*requireRole\('superadmin',\s*'admin'\)/, 'PUT /:id must be restricted to superadmin and admin');
  assert.match(src, /router\.delete\('\/:id',\s*requireRole\('superadmin',\s*'admin'\)/, 'DELETE /:id must be restricted to superadmin and admin');

  // Campus Admin is excluded from /:id/complete
  assert.match(
    src,
    /router\.post\('\/:id\/complete',\s*requireRole\('superadmin',\s*'admin',\s*'maintenance',\s*'technician'\)/,
    'POST /:id/complete must exclude campus_admin'
  );

  // Past-date scheduling & rescheduling rejected
  assert.match(src, /Cannot schedule a maintenance task in the past/, 'POST / must reject past dates');
  assert.match(src, /Cannot reschedule a maintenance task to a past date/, 'PUT /:id must reject past dates');

  // Real-time completion guards
  assert.match(src, /already completed/, 'POST /:id/complete must reject already completed tasks');
  assert.match(src, /This task is scheduled for a future date/, 'POST /:id/complete must block early completion of future tasks');
  assert.match(src, /This task is overdue\. Only the PDAS Director can mark overdue tasks as done/, 'Maintenance must be blocked from completing overdue tasks');
  assert.match(src, /Please enter remarks explaining the late completion of this overdue task/, 'PDAS Director overdue override must require remarks');
  assert.match(src, /preventive\.completed_overdue_override/, 'Overdue override must write distinct audit action');

  // Timezone-safe date formatting on GET and recurrence
  assert.match(src, /DATE_FORMAT\(pms\.scheduled_date, '%Y-%m-%d'\) AS scheduled_date/, 'GET / must format scheduled_date as YYYY-MM-DD');
  assert.doesNotMatch(src, /nextDateObj\.toISOString\(\)\.slice\(0,\s*10\)/, 'Recurrence generation must not use UTC toISOString()');
});

test('PreventiveCalendar UI fixes KPI crash, scopes maintenance filter, and enforces real-time actions', () => {
  const src = fs.readFileSync(
    path.join(root, 'frontend/src/views/PreventiveCalendar.jsx'),
    'utf8'
  );

  assert.doesNotMatch(src, /setCurrentDate\(/, 'PreventiveCalendar must not reference nonexistent setCurrentDate');
  assert.match(src, /activeKpiFilter/, 'PreventiveCalendar must support KPI card list filtering');
  assert.match(src, /const scopedEvents = useMemo/, 'PreventiveCalendar must scope grid and KPIs consistently for Maintenance');
  assert.match(src, /Mark Done \(Overdue\)/, 'PDAS Director / Superadmin must see Mark Done (Overdue) on overdue tasks');
  assert.match(src, /Overdue — contact the PDAS Director to mark done or reschedule/, 'Maintenance must see overdue lock notice instead of Mark done');
  assert.match(src, /Reason \/ Remarks for Late Completion \*/, 'Overdue override modal must require late completion remarks');
  assert.match(src, /min=\{todayISO\}/, 'Reschedule date input must block past dates');
  assert.match(src, /err\?\.message \|\| 'Could not mark task as completed/, 'Error toast must surface backend error message');
});

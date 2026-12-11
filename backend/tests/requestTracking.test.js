import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchesTicketSearch, getRequestTrackingStage } from '../../frontend/src/utils/requestTracking.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const read = (...parts) => fs.readFileSync(path.join(repoRoot, ...parts), 'utf8');

test('matchesTicketSearch finds tickets by either JR ticket number or TRK official tracking number', () => {
  const ticket = {
    id: 42,
    controlNo: 'TRK-2026-0007',
    ticket_no: 'JR-2026-0019',
    officialTrackingNo: 'TRK-2026-0007',
    title: 'Aircon leak in Lab 2',
    location: 'IT Building - Room 202',
    requestedBy: 'Maria Santos',
    assignedTo: 'Juan Dela Cruz',
  };
  assert.equal(matchesTicketSearch(ticket, 'TRK-2026-0007'), true);
  assert.equal(matchesTicketSearch(ticket, 'JR-2026-0019'), true);
  assert.equal(matchesTicketSearch(ticket, 'maria santos'), true);
  assert.equal(matchesTicketSearch(ticket, 'juan dela cruz'), true);
  assert.equal(matchesTicketSearch(ticket, 'JR-2026-9999'), false);
});

test('getRequestTrackingStage returns accurate stage notes across the 6-step workflow', () => {
  assert.match(getRequestTrackingStage({ status: 'Pending Supervisor Approval' }).note, /Supervisor/i);
  assert.match(getRequestTrackingStage({ status: 'For Verification', verifierName: 'Engr. Cruz' }).note, /Engr\. Cruz/);
  assert.match(getRequestTrackingStage({ status: 'Pending Final Approval' }).note, /Campus Administrator/i);
  assert.match(getRequestTrackingStage({ status: 'Approved' }).note, /assign/i);
  assert.match(getRequestTrackingStage({ status: 'Ongoing', assignedTo: 'Tech A' }).note, /Tech A/);
  assert.equal(getRequestTrackingStage({ status: 'Completed' }).step, 6);
});

test('requisitionRoutes maintenance visibility scope does not leak unassigned Pending tickets', () => {
  const reqRoutes = read('backend', 'src', 'routes', 'requisitionRoutes.js');
  const scopeFn = reqRoutes.slice(
    reqRoutes.indexOf('function applyVisibilityScope'),
    reqRoutes.indexOf('const JOB_REQUEST_LIST_FIELDS')
  );
  assert.ok(!scopeFn.includes('jr.assigned_to IS NULL'), 'Maintenance scope must not include broad unassigned Pending filter');
  assert.match(scopeFn, /jr\.assigned_to = \? OR jr\.verifier_id = \?/);
});

test('ExecutiveDashboard excludes completed/archived from Open requests and FacultyStaffPortal includes For Verification', () => {
  const execDash = read('frontend', 'src', 'views', 'admin', 'ExecutiveDashboard.jsx');
  const facultyPortal = read('frontend', 'src', 'views', 'FacultyStaffPortal.jsx');
  assert.match(execDash, /if \(req\.isArchived\) return false/);
  assert.match(execDash, /req\.status === 'Completed' \|\| req\.status === 'Rejected'/);
  assert.match(facultyPortal, /value: 'for-verification'/);
  assert.match(facultyPortal, /slug === 'pending-supervisor-approval'/);
});

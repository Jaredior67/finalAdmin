import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseTimeToMinutes,
  parseTimeWindow,
  rangesOverlap,
  checkTechnicianAvailability,
} from '../src/utils/scheduleConflict.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..', '..');
const requisitionRoutesJs = fs.readFileSync(path.join(rootDir, 'backend', 'src', 'routes', 'requisitionRoutes.js'), 'utf8');

test('rangesOverlap and parseTimeWindow detect exact time overlaps and allow adjacent slots', () => {
  const s1 = parseTimeToMinutes('09:00');
  const e1 = parseTimeToMinutes('10:00');
  const s2 = parseTimeToMinutes('09:30');
  const e2 = parseTimeToMinutes('10:30');
  const s3 = parseTimeToMinutes('10:00');
  const e3 = parseTimeToMinutes('11:00');

  assert.equal(rangesOverlap(s1, e1, s2, e2), true, '09:00–10:00 overlaps 09:30–10:30');
  assert.equal(rangesOverlap(s1, e1, s3, e3), false, '09:00–10:00 is adjacent to 10:00–11:00 and allowed');

  const win = parseTimeWindow('08:00 AM - 12:00 PM');
  assert.deepEqual(win, { startMin: 480, endMin: 720 });
  assert.equal(rangesOverlap(s1, e1, win.startMin, win.endMin), true);
});

test('checkTechnicianAvailability blocks Off Duty and overlapping job/preventive schedules with Personnel Unavailable', async () => {
  // 1. Off Duty personnel
  const offDutyConn = {
    async query() {
      return [[{ id: 7, first_name: 'Mark', last_name: 'Villanueva', availability_status: 'off_duty', status: 'active' }]];
    },
  };
  const offRes = await checkTechnicianAvailability(offDutyConn, {
    technicianId: 7,
    scheduledDate: '2026-11-27',
    startTime: '09:00:00',
    endTime: '10:00:00',
  });
  assert.equal(offRes.available, false);
  assert.equal(offRes.reason, 'off_duty');
  assert.match(offRes.message, /Personnel Unavailable/i);

  // 2. Overlapping Job Request at same date & time
  let callIndex = 0;
  const conflictConn = {
    async query() {
      callIndex += 1;
      if (callIndex === 1) {
        return [[{ id: 7, first_name: 'Mark', last_name: 'Villanueva', availability_status: 'available', status: 'active' }]];
      }
      if (callIndex === 2) {
        return [[{
          id: 55,
          ticket_no: 'JR-2026-0055',
          official_tracking_no: 'TRK-2026-0010',
          scheduled_start_time: '09:00:00',
          scheduled_end_time: '10:30:00',
          assignment_status: 'accepted',
        }]];
      }
      return [[]];
    },
  };
  const conflictRes = await checkTechnicianAvailability(conflictConn, {
    technicianId: 7,
    scheduledDate: '2026-11-27',
    startTime: '09:30:00',
    endTime: '11:00:00',
    excludeJobRequestId: 99,
  });
  assert.equal(conflictRes.available, false);
  assert.equal(conflictRes.reason, 'schedule_conflict');
  assert.match(conflictRes.message, /Personnel Unavailable.*TRK-2026-0010/i);
  assert.equal(conflictRes.conflicts.length, 1);

  // 3. Non-overlapping time slot is available
  let callIndex2 = 0;
  const freeConn = {
    async query() {
      callIndex2 += 1;
      if (callIndex2 === 1) {
        return [[{ id: 7, first_name: 'Mark', last_name: 'Villanueva', availability_status: 'available', status: 'active' }]];
      }
      if (callIndex2 === 2) {
        return [[{
          id: 55,
          ticket_no: 'JR-2026-0055',
          official_tracking_no: 'TRK-2026-0010',
          scheduled_start_time: '09:00:00',
          scheduled_end_time: '10:00:00',
          assignment_status: 'accepted',
        }]];
      }
      return [[]];
    },
  };
  const freeRes = await checkTechnicianAvailability(freeConn, {
    technicianId: 7,
    scheduledDate: '2026-11-27',
    startTime: '10:00:00',
    endTime: '11:00:00',
    excludeJobRequestId: 99,
  });
  assert.equal(freeRes.available, true);
  assert.equal(freeRes.conflicts.length, 0);
});

test('requisitionRoutes enforces checkTechnicianAvailability on both assign-technician and assignment-response accept', () => {
  const assignBlock = requisitionRoutesJs.slice(
    requisitionRoutesJs.indexOf("router.post('/:id/assign-technician'"),
    requisitionRoutesJs.indexOf("router.post('/:id/assignment-response'")
  );
  assert.match(assignBlock, /Scheduled date is required/);
  assert.match(assignBlock, /Both scheduled start time and end time are required/);
  assert.match(assignBlock, /checkTechnicianAvailability/);
  assert.match(assignBlock, /PERSONNEL_UNAVAILABLE/);

  const acceptBlock = requisitionRoutesJs.slice(
    requisitionRoutesJs.indexOf("router.post('/:id/assignment-response'"),
    requisitionRoutesJs.indexOf("router.post('/:id/send-for-verification'")
  );
  assert.match(acceptBlock, /checkTechnicianAvailability/);
  assert.match(acceptBlock, /Personnel Unavailable – Schedule Conflict/);
  assert.match(acceptBlock, /PERSONNEL_UNAVAILABLE/);
});

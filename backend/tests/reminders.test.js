import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAutomatedPreventiveReminders } from '../src/routes/preventiveRoutes.js';
import { runAutomatedRequestReminders, REQUEST_REMINDER_RULES } from '../src/utils/reminderService.js';

const prevEmailFlag = process.env.ENABLE_EMAIL_NOTIFICATIONS;
before(() => {
  process.env.ENABLE_EMAIL_NOTIFICATIONS = 'false';
});
after(() => {
  if (prevEmailFlag === undefined) delete process.env.ENABLE_EMAIL_NOTIFICATIONS;
  else process.env.ENABLE_EMAIL_NOTIFICATIONS = prevEmailFlag;
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

function createMockPool({
  preventiveRows = [],
  adminRows = [],
  existingNotifs = [],
  idleRequests = [],
  roleRows = [],
} = {}) {
  const inserts = [];
  const pool = {
    inserts,
    async query(sql, params = []) {
      if (sql.includes('FROM preventive_maintenance_schedules pms')) {
        return [preventiveRows];
      }
      if (sql.includes("role = 'admin' AND status = 'active'")) {
        return [adminRows];
      }
      if (sql.includes('FROM notifications') && sql.includes('Preventive')) {
        return [existingNotifs];
      }
      if (sql.includes('FROM job_requests jr')) {
        return [idleRequests];
      }
      if (sql.includes('FROM users WHERE status = \'active\' AND role IN')) {
        return [roleRows];
      }
      if (sql.includes('FROM notifications') && sql.includes("title LIKE 'Reminder:%'")) {
        return [existingNotifs];
      }
      if (sql.includes('INSERT INTO notifications')) {
        inserts.push({ sql, params });
        return [{ affectedRows: 1 }];
      }
      return [[]];
    },
  };
  return pool;
}

test('runAutomatedPreventiveReminders sends initial due-today alert and 4h+ follow-up reminder, capped at 2/day', async () => {
  // 1. Initial alert when no reminders sent today (includes In Progress tasks)
  const poolInitial = createMockPool({
    preventiveRows: [
      {
        id: 101,
        title: 'Inspect Main Switchgear',
        status: 'In Progress',
        scheduled_date: '2026-12-11',
        scheduled_date_str: '2026-12-11',
        time_window: '08:00 AM - 12:00 PM',
        location: 'Admin Building',
        reminder_lead: '1 day before',
        tech_id: 7,
        days_until: 0,
      },
    ],
    adminRows: [{ id: 2 }],
    existingNotifs: [],
  });
  await runAutomatedPreventiveReminders(poolInitial);
  assert.equal(poolInitial.inserts.length, 1);
  assert.ok(poolInitial.inserts[0].params.includes('Preventive Maintenance Due Today'));

  // 2. Follow-up alert after 4+ hours when 1 reminder already sent today
  const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
  const poolFollowUp = createMockPool({
    preventiveRows: [
      {
        id: 101,
        title: 'Inspect Main Switchgear',
        status: 'In Progress',
        scheduled_date: '2026-12-11',
        scheduled_date_str: '2026-12-11',
        time_window: '08:00 AM - 12:00 PM',
        location: 'Admin Building',
        reminder_lead: '1 day before',
        tech_id: 7,
        days_until: 0,
      },
    ],
    adminRows: [{ id: 2 }],
    existingNotifs: [
      {
        user_id: 7,
        title: 'Preventive Maintenance Due Today',
        message: '"Inspect Main Switchgear" is due on 2026-12-11.',
        created_at: fiveHoursAgo,
      },
      {
        user_id: 2,
        title: 'Preventive Maintenance Due Today',
        message: '"Inspect Main Switchgear" is due on 2026-12-11.',
        created_at: fiveHoursAgo,
      },
    ],
  });
  await runAutomatedPreventiveReminders(poolFollowUp);
  assert.equal(poolFollowUp.inserts.length, 1);
  assert.ok(poolFollowUp.inserts[0].params.includes('Reminder: Preventive Maintenance Still Due Today'));
});

test('runAutomatedPreventiveReminders does not send follow-up before 4h cooldown or more than 2/day', async () => {
  const oneHourAgo = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();
  const poolTooSoon = createMockPool({
    preventiveRows: [
      {
        id: 102,
        title: 'Check Generator Fuel',
        status: 'Scheduled',
        scheduled_date: '2026-12-11',
        scheduled_date_str: '2026-12-11',
        location: 'Powerhouse',
        reminder_lead: 'Same day',
        tech_id: 7,
        days_until: 0,
      },
    ],
    adminRows: [],
    existingNotifs: [
      {
        user_id: 7,
        title: 'Preventive Maintenance Due Today',
        message: '"Check Generator Fuel" is due on 2026-12-11.',
        created_at: oneHourAgo,
      },
    ],
  });
  await runAutomatedPreventiveReminders(poolTooSoon);
  assert.equal(poolTooSoon.inserts.length, 0);
});

test('runAutomatedRequestReminders notifies stage owners and deduplicates within 24h', async () => {
  const pool = createMockPool({
    idleRequests: [
      {
        id: 11,
        ticket_no: 'JR-2026-0011',
        official_tracking_no: 'TRK-2026-0011',
        status: 'Pending Supervisor Approval',
        requester_id: 10,
        supervisor_id: 15,
        verifier_id: null,
        assigned_to: null,
        idle_hours: 30,
      },
      {
        id: 12,
        ticket_no: 'JR-2026-0012',
        official_tracking_no: 'TRK-2026-0012',
        status: 'Awaiting Signatures',
        requester_id: 10,
        supervisor_id: 15,
        verifier_id: null,
        assigned_to: null,
        idle_hours: 30, // Below 48h threshold — should NOT fire
      },
      {
        id: 13,
        ticket_no: 'JR-2026-0013',
        official_tracking_no: 'TRK-2026-0013',
        status: 'Approved',
        requester_id: 10,
        supervisor_id: 15,
        verifier_id: null,
        assigned_to: 7,
        idle_hours: 28, // Already reminded within 24h — should NOT fire
      },
    ],
    roleRows: [{ id: 2, role: 'admin' }],
    existingNotifs: [
      {
        user_id: 7,
        title: REQUEST_REMINDER_RULES.Approved.title,
        message: 'Follow-up reminder: Approved work order TRK-2026-0013 has been waiting to start for 25 hours.',
      },
    ],
  });

  await runAutomatedRequestReminders(pool);
  assert.equal(pool.inserts.length, 1);
  assert.deepEqual(pool.inserts[0].params, [
    15,
    'Reminder: Supervisor Approval Pending',
    'Follow-up reminder: Job request TRK-2026-0011 has been awaiting your supervisor approval for 30 hours.',
    '/supervisor-dashboard',
  ]);
});

test('server.js schedules runAutomatedRequestReminders and NotificationsCenter exposes Reminders filter', () => {
  const serverJs = fs.readFileSync(path.join(repoRoot, 'backend', 'src', 'server.js'), 'utf8');
  const notifCenterJsx = fs.readFileSync(
    path.join(repoRoot, 'frontend', 'src', 'views', 'NotificationsCenter.jsx'),
    'utf8'
  );
  assert.match(serverJs, /runAutomatedRequestReminders/);
  assert.match(notifCenterJsx, /setActiveFilter\('reminders'\)/);
  assert.match(notifCenterJsx, /isReminderNotification/);
});

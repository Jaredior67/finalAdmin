import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const read = (...parts) => fs.readFileSync(path.join(repoRoot, ...parts), 'utf8');

const notificationServiceJs = read('backend', 'src', 'utils', 'notificationService.js');
const requisitionRoutesJs = read('backend', 'src', 'routes', 'requisitionRoutes.js');
const preventiveRoutesJs = read('backend', 'src', 'routes', 'preventiveRoutes.js');
const notificationRoutesJs = read('backend', 'src', 'routes', 'notificationRoutes.js');
const notificationsCenterJsx = read('frontend', 'src', 'views', 'NotificationsCenter.jsx');
const notificationDrawerJsx = read('frontend', 'src', 'components', 'layout', 'NotificationDrawer.jsx');

test('notificationService mirrors every in-app notification to Gmail via emailUsersByIds', () => {
  assert.match(notificationServiceJs, /INSERT INTO notifications \(user_id, title, message, link\)/);
  assert.match(notificationServiceJs, /emailUsersByIds\(pool, \[userId\]/);
  assert.match(notificationServiceJs, /emailUsersByIds\(pool, unique/);
  assert.match(requisitionRoutesJs, /from '\.\.\/utils\/notificationService\.js'/);
  assert.match(preventiveRoutesJs, /from '\.\.\/utils\/notificationService\.js'/);
});

test('requisitionRoutes sends in-app + Gmail alerts for submit/e-sign, approver e-approval, technician assignment, and status changes', () => {
  // 1. Submitted & electronically signed + signed-form confirmation
  assert.match(requisitionRoutesJs, /submitted and electronically signed/i);
  assert.match(requisitionRoutesJs, /Signed Form Confirmed/);

  // 2. Electronically approved by Approver (Campus Administrator)
  assert.match(requisitionRoutesJs, /electronically approved by the Campus Administrator/i);

  // 3. Assigned to maintenance personnel
  assert.match(requisitionRoutesJs, /Work Order Assigned/);
  assert.match(requisitionRoutesJs, /Maintenance Personnel Dispatched/);

  // 4. Status changes (Returned for Revision, Ongoing, Completed)
  assert.match(requisitionRoutesJs, /Returned for Revision|returned/i);
  assert.match(requisitionRoutesJs, /Status Update:/);
  assert.match(requisitionRoutesJs, /Work Completed:/);
});

test('preventiveRoutes due/overdue reminder scan notifies both technician and PDAS admins with formatted dates', () => {
  assert.match(preventiveRoutesJs, /DATE_FORMAT\(pms\.scheduled_date, '%Y-%m-%d'\)/);
  assert.match(preventiveRoutesJs, /scheduled_date <= DATE_ADD\(CURDATE\(\), INTERVAL 7 DAY\)/);
  assert.match(preventiveRoutesJs, /Overdue Preventive Maintenance Task/);
  assert.match(preventiveRoutesJs, /Preventive Maintenance Due Today/);
  assert.match(preventiveRoutesJs, /role = 'admin' AND status = 'active'/);
  assert.match(preventiveRoutesJs, /\/preventive-calendar/);
});

test('notificationRoutes registers /read-all before /:id/read and scopes all user actions by req.user.id', () => {
  const readAllIdx = notificationRoutesJs.indexOf("router.put('/read-all'");
  const singleReadIdx = notificationRoutesJs.indexOf("router.put('/:id/read'");
  assert.ok(readAllIdx > -1 && singleReadIdx > -1, 'Both read routes must exist');
  assert.ok(readAllIdx < singleReadIdx, 'Fixed /read-all route must be registered before parameterized /:id/read');

  assert.match(notificationRoutesJs, /router\.get\('\/'/);
  assert.match(notificationRoutesJs, /router\.delete\('\/:id'/);
  assert.match(notificationRoutesJs, /router\.delete\('\/'/);
  assert.match(notificationRoutesJs, /WHERE user_id = \?/);
});

test('NotificationsCenter and NotificationDrawer provide View, Mark as Read, Mark All Read, and Archive controls', () => {
  for (const src of [notificationsCenterJsx, notificationDrawerJsx]) {
    assert.match(src, /markNotificationRead/);
    assert.match(src, /markAllNotificationsRead/);
    assert.match(src, /archiveNotification/);
    assert.match(src, /Mark all read/i);
    assert.match(src, /Archive/i);
    assert.doesNotMatch(src, /deleteNotification/);
    assert.doesNotMatch(src, /Clear all/i);
  }
  assert.match(notificationsCenterJsx, /Preventive/i);
});

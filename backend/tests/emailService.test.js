import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isEmailNotificationsEnabled,
  isDeliverableEmail,
  isPublicPortalUrl,
  formatRoleLabel,
  renderEmailHtml,
  buildPasswordResetOtpHtml,
  extractTicketBadge,
  sendNotification,
  emailUsersByIds,
} from '../src/utils/emailService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.resolve(__dirname, '../src/server.js');

test('server.js loads dotenv/config before importing route modules', () => {
  const src = fs.readFileSync(serverPath, 'utf8');
  const firstNonEmptyLine = src
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('//'));

  assert.equal(
    firstNonEmptyLine,
    "import 'dotenv/config';",
    'dotenv/config must be imported on the first line so emailService and routes see .env values at import time'
  );
});

test('isEmailNotificationsEnabled reads process.env dynamically', () => {
  const prev = process.env.ENABLE_EMAIL_NOTIFICATIONS;
  try {
    process.env.ENABLE_EMAIL_NOTIFICATIONS = 'false';
    assert.equal(isEmailNotificationsEnabled(), false);

    process.env.ENABLE_EMAIL_NOTIFICATIONS = 'true';
    assert.equal(isEmailNotificationsEnabled(), true);

    process.env.ENABLE_EMAIL_NOTIFICATIONS = 'TRUE';
    assert.equal(isEmailNotificationsEnabled(), true);

    delete process.env.ENABLE_EMAIL_NOTIFICATIONS;
    assert.equal(isEmailNotificationsEnabled(), false);
  } finally {
    if (prev === undefined) {
      delete process.env.ENABLE_EMAIL_NOTIFICATIONS;
    } else {
      process.env.ENABLE_EMAIL_NOTIFICATIONS = prev;
    }
  }
});

test('sendNotification safely no-ops when disabled or unconfigured', async () => {
  const prevEnabled = process.env.ENABLE_EMAIL_NOTIFICATIONS;
  const prevUser = process.env.GMAIL_USER;
  const prevPass = process.env.GMAIL_APP_PASSWORD;

  try {
    process.env.ENABLE_EMAIL_NOTIFICATIONS = 'false';
    const disabledRes = await sendNotification({
      to: 'test@example.com',
      subject: 'Test',
      text: 'Body',
    });
    assert.deepEqual(disabledRes, { sent: false, reason: 'disabled' });

    process.env.ENABLE_EMAIL_NOTIFICATIONS = 'true';
    delete process.env.GMAIL_USER;
    delete process.env.GMAIL_APP_PASSWORD;
    const unconfiguredRes = await sendNotification({
      to: 'test@example.com',
      subject: 'Test',
      text: 'Body',
    });
    assert.deepEqual(unconfiguredRes, { sent: false, reason: 'unconfigured' });
  } finally {
    if (prevEnabled === undefined) delete process.env.ENABLE_EMAIL_NOTIFICATIONS;
    else process.env.ENABLE_EMAIL_NOTIFICATIONS = prevEnabled;

    if (prevUser === undefined) delete process.env.GMAIL_USER;
    else process.env.GMAIL_USER = prevUser;

    if (prevPass === undefined) delete process.env.GMAIL_APP_PASSWORD;
    else process.env.GMAIL_APP_PASSWORD = prevPass;
  }
});

test('isDeliverableEmail filters out placeholder test domains while allowing real emails', () => {
  assert.equal(isDeliverableEmail('user@gmail.com'), true);
  assert.equal(isDeliverableEmail('admin@isatu.edu.ph'), true);
  assert.equal(isDeliverableEmail('faculty@fixit.com'), false);
  assert.equal(isDeliverableEmail('test@example.com'), false);
  assert.equal(isDeliverableEmail('not-an-email'), false);
  assert.equal(isDeliverableEmail(''), false);
});

test('emailUsersByIds safely no-ops when disabled or given empty userIds', async () => {
  const prevEnabled = process.env.ENABLE_EMAIL_NOTIFICATIONS;
  let queried = false;
  const fakePool = {
    query: async () => {
      queried = true;
      return [[]];
    },
  };
  try {
    process.env.ENABLE_EMAIL_NOTIFICATIONS = 'false';
    await emailUsersByIds(fakePool, [1, 2], { title: 'Test', message: 'Hello' });
    assert.equal(queried, false);

    process.env.ENABLE_EMAIL_NOTIFICATIONS = 'true';
    await emailUsersByIds(fakePool, [], { title: 'Test', message: 'Hello' });
    assert.equal(queried, false);
  } finally {
    if (prevEnabled === undefined) delete process.env.ENABLE_EMAIL_NOTIFICATIONS;
    else process.env.ENABLE_EMAIL_NOTIFICATIONS = prevEnabled;
  }
});

test('extractTicketBadge extracts JR and TRK references from notification text', () => {
  assert.equal(extractTicketBadge('New Job Request', 'JR-2026-0024 was filed'), 'JR-2026-0024');
  assert.equal(extractTicketBadge('Assigned TRK-2026-0008', 'Dispatched'), 'TRK-2026-0008');
  assert.equal(extractTicketBadge('New Message', 'Hello from PDAS'), null);
});

test('every route file mirrors in-app notifications to Gmail with zero raw unmirrored inserts', () => {
  const routesDir = path.resolve(__dirname, '../src/routes');
  const routeFiles = fs.readdirSync(routesDir).filter((f) => f.endsWith('.js'));

  for (const file of routeFiles) {
    const src = fs.readFileSync(path.join(routesDir, file), 'utf8');
    const rawInserts = [...src.matchAll(/INSERT INTO notifications/gi)];
    if (rawInserts.length === 0) continue;

    // Only requisitionRoutes.js keeps its local notify/notifyMany SQL inserts (for transaction/fan-out contract tests),
    // and both helpers must mirror to Gmail via emailUsersByIds.
    assert.equal(
      file,
      'requisitionRoutes.js',
      `${file} should use notifyUser/notifyUsers from notificationService.js instead of raw INSERT INTO notifications`
    );
    assert.equal(rawInserts.length, 2, 'requisitionRoutes.js should only insert notifications inside notify and notifyMany');
    assert.match(src, /void emailUsersByIds\(pool, \[userId\], \{ title, message \}\)/);
    assert.match(src, /void emailUsersByIds\(pool, unique, \{ title, message \}\)/);
  }
});

test('formatRoleLabel maps raw database role slugs to institutional titles', () => {
  assert.equal(formatRoleLabel('maintenance'), 'Maintenance Personnel');
  assert.equal(formatRoleLabel('technician'), 'Maintenance Personnel');
  assert.equal(formatRoleLabel('campus_admin'), 'Campus Administrator');
  assert.equal(formatRoleLabel('admin'), 'PDAS Director');
  assert.equal(formatRoleLabel('superadmin'), 'Super Administrator');
  assert.equal(formatRoleLabel('faculty'), 'Faculty');
  assert.equal(formatRoleLabel('staff'), 'Staff');
});

test('isPublicPortalUrl rejects localhost/LAN addresses and allows real public URLs', () => {
  assert.equal(isPublicPortalUrl('http://localhost:5173'), false);
  assert.equal(isPublicPortalUrl('http://127.0.0.1:5000'), false);
  assert.equal(isPublicPortalUrl('http://192.168.1.10:5173'), false);
  assert.equal(isPublicPortalUrl('https://fixit.isatu.edu.ph'), true);
});

test('renderEmailHtml and buildPasswordResetOtpHtml use clean white institutional layout with no spammy localhost buttons or emojis', () => {
  const localHtml = renderEmailHtml('Welcome', '<p>Hello Roselyn,</p>', 'Open FixIT PDAS', 'http://localhost:5173');
  assert.doesNotMatch(localHtml, /href="http:\/\/localhost:5173"/, 'localhost CTA button must not be embedded in emails');
  assert.doesNotMatch(localHtml, /#0d1b4c|linear-gradient|⏳|🔒|⚠️/i, 'email HTML must not contain dark navy backdrops, gradients, or emojis');
  assert.match(localHtml, /ISAT U Dumangas Campus/);

  const publicHtml = renderEmailHtml('Welcome', '<p>Hello Roselyn,</p>', 'Open FixIT PDAS', 'https://fixit.isatu.edu.ph');
  assert.match(publicHtml, /href="https:\/\/fixit\.isatu\.edu\.ph"/, 'public https portal URL should render CTA link');

  const otpHtml = buildPasswordResetOtpHtml({ recipientName: 'Roselyn', otpCode: '482910' });
  assert.match(otpHtml, /482910/);
  assert.match(otpHtml, /Hello Roselyn,/);
  assert.doesNotMatch(otpHtml, /#0d1b4c|linear-gradient|⏳|🔒|⚠️/i);
});

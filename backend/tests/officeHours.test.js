import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkOfficeHours } from '../src/utils/officeHours.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const requisitionRoutesJs = fs.readFileSync(path.resolve(__dirname, '../src/routes/requisitionRoutes.js'), 'utf8');

const defaultCfg = {
  startMinutes: 8 * 60,
  endMinutes: 17 * 60,
  timeZone: 'Asia/Manila',
  weekdaysOnly: false,
  enforced: true,
  windowLabel: '8:00 AM – 5:00 PM',
};

test('checkOfficeHours allows submissions during 8:00 AM – 4:59 PM Manila time', () => {
  const morning = new Date('2026-11-21T08:00:00+08:00');
  const afternoon = new Date('2026-11-21T16:59:00+08:00');
  assert.equal(checkOfficeHours(morning, defaultCfg).allowed, true);
  assert.equal(checkOfficeHours(afternoon, defaultCfg).allowed, true);
});

test('checkOfficeHours blocks evening and early-morning submissions', () => {
  const fivePm = new Date('2026-11-21T17:00:00+08:00');
  const evening = new Date('2026-11-21T19:30:00+08:00');
  const lateNight = new Date('2026-11-21T23:15:00+08:00');
  const earlyMorning = new Date('2026-11-21T06:30:00+08:00');

  assert.equal(checkOfficeHours(fivePm, defaultCfg).allowed, false);
  assert.equal(checkOfficeHours(evening, defaultCfg).allowed, false);
  assert.equal(checkOfficeHours(lateNight, defaultCfg).allowed, false);
  assert.equal(checkOfficeHours(earlyMorning, defaultCfg).allowed, false);
});

test('checkOfficeHours respects enforced=false override', () => {
  const evening = new Date('2026-11-21T20:00:00+08:00');
  assert.equal(checkOfficeHours(evening, { ...defaultCfg, enforced: false }).allowed, true);
});

test('POST /job-requests enforces checkOfficeHours for non-draft submissions', () => {
  assert.match(requisitionRoutesJs, /import \{ checkOfficeHours \} from '\.\.\/utils\/officeHours\.js'/);
  assert.match(requisitionRoutesJs, /const officeCheck = checkOfficeHours\(\)/);
});

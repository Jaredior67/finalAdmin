import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { TRANSITIONS, canViewTicket } from '../src/utils/ticketPolicy.js';
import { REQUEST_STATUSES } from '../src/scripts/autoSetup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaSql = fs.readFileSync(path.resolve(__dirname, '../database/schema.sql'), 'utf8');
const autoSetupJs = fs.readFileSync(path.resolve(__dirname, '../src/scripts/autoSetup.js'), 'utf8');
const requisitionRoutesJs = fs.readFileSync(path.resolve(__dirname, '../src/routes/requisitionRoutes.js'), 'utf8');

test('verification columns and For Verification status exist in schema.sql and autoSetup.js', () => {
  for (const col of [
    'verifier_id',
    'verification_status',
    'verified_by',
    'verified_at',
    'verification_remarks',
  ]) {
    assert.match(schemaSql, new RegExp(`\`${col}\``));
    assert.match(autoSetupJs, new RegExp(`ensureColumn\\(rootConn, dbName, 'job_requests', '${col}'`));
  }
  assert.ok(REQUEST_STATUSES.includes('For Verification'), 'REQUEST_STATUSES must include For Verification');
  assert.match(schemaSql, /'For Verification'/);
});

test('ticketPolicy allows Under Review -> For Verification -> Under Review / On Hold and verifier visibility', () => {
  assert.ok(TRANSITIONS['Under Review'].includes('For Verification'));
  assert.ok(TRANSITIONS['For Verification'].includes('Under Review'));
  assert.ok(TRANSITIONS['For Verification'].includes('On Hold'));
  assert.ok(TRANSITIONS['On Hold'].includes('For Verification'));

  const verifier = { id: 7, role: 'maintenance', name: 'Tech Seven' };
  const otherTech = { id: 8, role: 'maintenance', name: 'Tech Eight' };
  const row = { status: 'For Verification', verifier_id: 7, assigned_to: null, requester_id: 2 };
  assert.equal(canViewTicket(verifier, row), true);
  assert.equal(canViewTicket(otherTech, row), false);
});

test('POST /:id/send-for-verification and strict endorsement gate exist', () => {
  assert.match(requisitionRoutesJs, /router\.post\('\/:id\/send-for-verification', requireRole\('admin', 'superadmin'\)/);
  assert.match(requisitionRoutesJs, /action: 'request\.sent_for_verification'/);
  assert.match(requisitionRoutesJs, /On-site verification by Maintenance is required before endorsing to the Campus Administrator/);
});

test('POST /:id/verify handles For Verification -> Under Review, verified, and invalid (On Hold + remarks)', () => {
  assert.match(requisitionRoutesJs, /router\.post\('\/:id\/verify'/);
  assert.match(requisitionRoutesJs, /Please provide remarks explaining why this request is not valid\./);
  assert.match(requisitionRoutesJs, /SET status = 'On Hold',[\s\S]*?verification_status = 'invalid'/);
  assert.match(requisitionRoutesJs, /nextStatus = jr\.status === 'For Verification' \? 'Under Review' : jr\.status/);
  assert.match(requisitionRoutesJs, /verification_status = 'verified'/);
});

test('assign-technician preserves verified status when request was already verified', () => {
  assert.match(requisitionRoutesJs, /const keepVerified = jr\.verification_status === 'verified';/);
  assert.match(requisitionRoutesJs, /keepVerified \? 'verified' : 'unverified'/);
});

test('PUT /:id/status requires verification before technician can mark Completed', () => {
  assert.match(
    requisitionRoutesJs,
    /Please verify this request in 'View Photo & Verify' before marking it Completed\./
  );
});

test('JOB_REQUEST_LIST_FIELDS selects verification, verifier, assignment, and schedule time columns', () => {
  const listFieldsBlock = requisitionRoutesJs.match(/const JOB_REQUEST_LIST_FIELDS = `([\s\S]*?)`;/);
  assert.ok(listFieldsBlock, 'JOB_REQUEST_LIST_FIELDS must exist');
  for (const col of [
    'jr.verifier_id',
    'verifier_name',
    'jr.verification_status',
    'jr.verified_by',
    'jr.verified_at',
    'jr.verification_remarks',
    'jr.assignment_status',
    'jr.scheduled_start_time',
    'jr.scheduled_end_time',
  ]) {
    assert.ok(
      listFieldsBlock[1].includes(col),
      `JOB_REQUEST_LIST_FIELDS is missing ${col}`
    );
  }
});

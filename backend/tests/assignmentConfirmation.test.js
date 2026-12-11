import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaSql = fs.readFileSync(path.resolve(__dirname, '../database/schema.sql'), 'utf8');
const autoSetupJs = fs.readFileSync(path.resolve(__dirname, '../src/scripts/autoSetup.js'), 'utf8');
const requisitionRoutesJs = fs.readFileSync(path.resolve(__dirname, '../src/routes/requisitionRoutes.js'), 'utf8');

test('assignment confirmation columns exist in both schema.sql and autoSetup.js', () => {
  for (const col of [
    'assignment_status',
    'assignment_responded_at',
    'assignment_decline_remarks',
    'last_declined_by',
  ]) {
    assert.match(schemaSql, new RegExp(`\`${col}\``));
    assert.match(autoSetupJs, new RegExp(`ensureColumn\\(rootConn, dbName, 'job_requests', '${col}'`));
  }
});

test('POST /:id/assignment-response handles accept and reject with remarks and returns to Approved', () => {
  assert.match(requisitionRoutesJs, /router\.post\('\/:id\/assignment-response'/);
  assert.match(requisitionRoutesJs, /Please provide remarks explaining why you are declining this assignment\./);
  assert.match(requisitionRoutesJs, /SET status = 'Approved',\s*assigned_to = NULL/);
  assert.match(requisitionRoutesJs, /assignment_status = 'declined'/);
  assert.match(requisitionRoutesJs, /assignment_status = 'accepted'/);
});

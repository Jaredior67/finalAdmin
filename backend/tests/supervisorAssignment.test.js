import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaSql = fs.readFileSync(path.resolve(__dirname, '../database/schema.sql'), 'utf8');
const autoSetupJs = fs.readFileSync(path.resolve(__dirname, '../src/scripts/autoSetup.js'), 'utf8');
const requisitionRoutesJs = fs.readFileSync(path.resolve(__dirname, '../src/routes/requisitionRoutes.js'), 'utf8');
const authRoutesJs = fs.readFileSync(path.resolve(__dirname, '../src/routes/authRoutes.js'), 'utf8');
const userRoutesJs = fs.readFileSync(path.resolve(__dirname, '../src/routes/userRoutes.js'), 'utf8');

test('user_supervisors join table is defined in both schema.sql and autoSetup.js', () => {
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS `user_supervisors`/);
  assert.match(autoSetupJs, /CREATE TABLE IF NOT EXISTS \\`user_supervisors\\`/);
});

test('POST /job-requests enforces Superadmin-assigned supervisor without department guessing', () => {
  assert.match(requisitionRoutesJs, /FROM user_supervisors WHERE user_id = \?/);
  assert.match(requisitionRoutesJs, /assignedSupervisors\.length === 0/);
  assert.match(requisitionRoutesJs, /Please select one of your assigned Immediate Supervisors\./);
  assert.doesNotMatch(
    requisitionRoutesJs,
    /WHERE department = \? AND is_supervisor = 1 AND status = 'active' LIMIT 1/
  );
});

test('authRoutes login does not fabricate a supervisor from department fallback', () => {
  assert.match(authRoutesJs, /FROM user_supervisors WHERE user_id = \?/);
  assert.doesNotMatch(
    authRoutesJs,
    /AND department = \? LIMIT 1/
  );
});

test('userRoutes exposes GET /my-supervisors and multi-supervisor PUT /:id/assign-supervisor', () => {
  assert.match(userRoutesJs, /router\.get\('\/my-supervisors'/);
  assert.match(userRoutesJs, /Array\.isArray\(supervisorIds\)/);
  assert.match(userRoutesJs, /INSERT INTO user_supervisors \(user_id, supervisor_id\)/);
});

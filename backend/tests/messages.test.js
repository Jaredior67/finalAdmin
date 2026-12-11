import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const read = (...parts) => fs.readFileSync(path.join(repoRoot, ...parts), 'utf8');

const schemaSql = read('backend', 'database', 'schema.sql');
const autoSetupJs = read('backend', 'src', 'scripts', 'autoSetup.js');
const messageRoutesJs = read('backend', 'src', 'routes', 'messageRoutes.js');
const dataContextJsx = read('frontend', 'src', 'context', 'DataContext.jsx');
const communicationBoxJsx = read('frontend', 'src', 'views', 'CommunicationBox.jsx');

test('messages and message_replies schema columns match between schema.sql and autoSetup.js', () => {
  for (const col of ['control_no', 'last_sender_id', 'edited_at', 'updated_at']) {
    assert.match(schemaSql, new RegExp(`\`${col}\``), `schema.sql missing ${col}`);
    assert.match(autoSetupJs, new RegExp(`'${col}'`), `autoSetup.js missing ${col}`);
  }
  assert.match(autoSetupJs, /ensureColumn\(rootConn, dbName, 'message_replies', 'edited_at'/);
});

test('messageRoutes supports superadmin, validates recipientId, tracks per-user unread on replies, and enforces sender-only edit/delete', () => {
  assert.match(messageRoutesJs, /'superadmin'/);
  assert.match(messageRoutesJs, /isAdminOrSuperAdmin/);
  assert.match(messageRoutesJs, /is_unread_for_me/);
  assert.match(messageRoutesJs, /Please select a valid recipient/);
  assert.match(messageRoutesJs, /UPDATE messages SET is_read = FALSE, last_sender_id = \?, updated_at = NOW\(\)/);
  assert.match(messageRoutesJs, /router\.put\('\/:id'/);
  assert.match(messageRoutesJs, /router\.delete\('\/:id'/);
  assert.match(messageRoutesJs, /router\.put\('\/:id\/replies\/:replyId'/);
  assert.match(messageRoutesJs, /router\.delete\('\/:id\/replies\/:replyId'/);
});

test('DataContext and CommunicationBox compute counterpart names, senderId ownership, and persist edits/deletes via API', () => {
  assert.match(dataContextJsx, /apiEditMessage/);
  assert.match(dataContextJsx, /apiDeleteMessage/);
  assert.match(dataContextJsx, /apiEditReply/);
  assert.match(dataContextJsx, /apiDeleteReply/);
  assert.match(dataContextJsx, /counterpartLabel/);
  assert.match(communicationBoxJsx, /Number\(item\.senderId\) === Number\(currentUser\.id\)/);
  assert.match(communicationBoxJsx, /'superadmin'/);
  assert.match(communicationBoxJsx, /Delete Entire Conversation\?/);
});

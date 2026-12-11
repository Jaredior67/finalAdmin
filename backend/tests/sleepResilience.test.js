import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const read = (...parts) => fs.readFileSync(path.join(repoRoot, ...parts), 'utf8');

test('AuthContext removes 30-min forced idle sign-out and adds wake token renewal', () => {
  const authSrc = read('frontend', 'src', 'context', 'AuthContext.jsx');
  assert.doesNotMatch(authSrc, /IDLE_TIMEOUT_MS/);
  assert.match(authSrc, /ensureFreshSession/);
  assert.match(authSrc, /apiRefreshTabSession/);
  assert.match(authSrc, /visibilitychange/);
  assert.match(authSrc, /pageshow/);
});

test('api.js exposes getJwtExpiryMs, request timeout, and wake retry on GET requests', () => {
  const apiSrc = read('frontend', 'src', 'backend', 'api.js');
  assert.match(apiSrc, /export const getJwtExpiryMs/);
  assert.match(apiSrc, /REQUEST_TIMEOUT_MS/);
  assert.match(apiSrc, /canRetryOnWake/);
});

test('MySQL pool configures keep-alive and single retry on dead-socket errors without blocking test exit', () => {
  const dbSrc = read('backend', 'src', 'config', 'db.js');
  assert.match(dbSrc, /enableKeepAlive:\s*true/);
  assert.match(dbSrc, /keepAliveInitialDelay/);
  assert.doesNotMatch(dbSrc, /idleTimeout:/);
  assert.doesNotMatch(dbSrc, /maxIdle:/);
  assert.match(dbSrc, /TRANSIENT_SOCKET_ERRORS/);
  assert.match(dbSrc, /ECONNRESET/);
  assert.match(dbSrc, /PROTOCOL_CONNECTION_LOST/);
});

test('SettingsPage persists firstName/middleName/lastName/profile fields to MySQL, auth /me rehydrates on restart, and userRoutes returns updated user', () => {
  const settingsSrc = read('frontend', 'src', 'views', 'SettingsPage.jsx');
  const userRoutesSrc = read('backend', 'src', 'routes', 'userRoutes.js');
  const authRoutesSrc = read('backend', 'src', 'routes', 'authRoutes.js');
  const authCtxSrc = read('frontend', 'src', 'context', 'AuthContext.jsx');
  const apiSrc = read('frontend', 'src', 'backend', 'api.js');
  const schemaSql = read('backend', 'database', 'schema.sql');
  const autoSetupJs = read('backend', 'src', 'scripts', 'autoSetup.js');

  assert.match(settingsSrc, /firstName:\s*cleanFirst/);
  assert.match(settingsSrc, /middleName:\s*cleanMiddle/);
  assert.match(settingsSrc, /lastName:\s*cleanLast/);
  assert.match(settingsSrc, /roleTitle:\s*title\.trim\(\)/);
  assert.match(userRoutesSrc, /res\.json\(\{\s*message:\s*'User updated\.',\s*user:\s*updatedRow\s*\}\)/);
  assert.match(authRoutesSrc, /router\.get\('\/me',\s*verifyToken/);
  assert.match(authCtxSrc, /apiGetMe\(\)/);
  assert.match(apiSrc, /const displayName = computedName \|\| user\.name/);
  assert.match(schemaSql, /`role_title`/);
  assert.match(autoSetupJs, /'role_title'/);
});

test('Action buttons use consistent labeled Archive buttons across admin views', () => {
  const execSrc = read('frontend', 'src', 'views', 'admin', 'ExecutiveDashboard.jsx');
  const jobReviewSrc = read('frontend', 'src', 'components', 'admin', 'JobRequestReviewModal.jsx');
  const docsSrc = read('frontend', 'src', 'views', 'OfficialDocuments.jsx');
  const notifSrc = read('frontend', 'src', 'views', 'NotificationsCenter.jsx');
  const officesSrc = read('frontend', 'src', 'views', 'superadmin', 'ManageOffices.jsx');
  const selectionBarSrc = read('frontend', 'src', 'components', 'common', 'SelectionActionBar.jsx');
  const cssSrc = read('frontend', 'src', 'index.css');

  assert.match(cssSrc, /\.btn-archive\s*\{/);
  assert.match(execSrc, /btn-archive[\s\S]*?<Archive[^>]*\/>\s*Archive/);
  assert.match(jobReviewSrc, /btn-archive[\s\S]*?<Archive[^>]*\/>\s*Archive/);
  assert.match(docsSrc, /actionLabel="Archive"[\s\S]*?actionVariant="archive"/);
  assert.match(selectionBarSrc, /btn btn-archive btn-sm/);
  assert.match(selectionBarSrc, /<Icon size=\{14\} \/>/);
  assert.match(selectionBarSrc, /\$\{actionLabel\}/);
  assert.match(notifSrc, /btn-archive[\s\S]*?<Archive[^>]*\/>\s*Archive/);
  assert.match(officesSrc, /btn-archive[\s\S]*?<Archive[^>]*\/>\s*<span>Archive<\/span>/);
});

test('Security hardening: pdfGenerator uses execFile and index.php normalizes leading slashes', () => {
  const pdfSrc = read('backend', 'src', 'utils', 'pdfGenerator.js');
  const indexPhp = read('index.php');

  assert.match(pdfSrc, /import\s*\{\s*execFile\s*\}\s*from\s*'child_process'/);
  assert.doesNotMatch(pdfSrc, /execAsync\(/);
  assert.match(indexPhp, /ltrim\(\$path,\s*'\/'\)/);
});

test('Performance: QrCodeScannerModal is lazy-loaded and DataContext deduplicates wake sync bursts', () => {
  const stepSrc = read('frontend', 'src', 'components', 'common', 'JobRequestLocationStep.jsx');
  const intakeSrc = read('frontend', 'src', 'components', 'common', 'RequestIntake.jsx');
  const dataSrc = read('frontend', 'src', 'context', 'DataContext.jsx');

  assert.match(stepSrc, /lazy\(\(\)\s*=>/);
  assert.match(intakeSrc, /lazy\(\(\)\s*=>/);
  assert.match(dataSrc, /lastReqWakeSyncRef/);
  assert.match(dataSrc, /lastNotifWakeSyncRef/);
  assert.match(dataSrc, /lastMsgWakeSyncRef/);
});

test('App, DataContext, BackendStatus, and key views persist open work across sleep/wake', () => {
  const appSrc = read('frontend', 'src', 'App.jsx');
  const dataSrc = read('frontend', 'src', 'context', 'DataContext.jsx');
  const statusSrc = read('frontend', 'src', 'components', 'common', 'BackendStatus.jsx');
  const commSrc = read('frontend', 'src', 'views', 'CommunicationBox.jsx');

  assert.match(appSrc, /fixit_tab_history/);
  assert.match(appSrc, /fixit_last_tab_v1_/);
  assert.match(appSrc, /pagehide/);
  assert.match(dataSrc, /addEventListener\('online'/);
  assert.match(dataSrc, /addEventListener\('pageshow'/);
  assert.match(statusSrc, /addEventListener\('pageshow'/);
  assert.match(commSrc, /fixit_comm_state_/);
});

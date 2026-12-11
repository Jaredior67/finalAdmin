import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_DISPLAY_PREFS,
  loadDisplayPreferences,
  applyDisplayPreferences,
} from '../../frontend/src/utils/displayPreferences.js';
import {
  toLocalISODate,
  isServerBackedLocation,
} from '../../frontend/src/context/dataMappers.js';
import {
  collectSystemStatus,
  buildSafeBackupSnapshot,
} from '../src/utils/systemBackup.js';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

test('ISO 25010 Recoverability & Security: /api/system endpoints are superadmin-only and exclude secrets', () => {
  const serverSrc = read('backend', 'src', 'server.js');
  const systemRoutesSrc = read('backend', 'src', 'routes', 'systemRoutes.js');
  const backupUtilSrc = read('backend', 'src', 'utils', 'systemBackup.js');

  assert.match(serverSrc, /app\.use\(['"]\/api\/system['"],\s*systemRoutes\)/);
  assert.match(systemRoutesSrc, /router\.get\(['"]\/status['"],\s*verifyToken,\s*requireRole\(['"]superadmin['"]\)/);
  assert.match(systemRoutesSrc, /router\.get\(['"]\/backup['"],\s*verifyToken,\s*requireRole\(['"]superadmin['"]\)/);
  assert.match(systemRoutesSrc, /auditLog\(/);
  assert.doesNotMatch(backupUtilSrc, /SELECT \* FROM users/i);
  assert.doesNotMatch(backupUtilSrc, /SELECT .*password_hash/i);
  assert.doesNotMatch(backupUtilSrc, /SELECT .*reset_otp/i);
  assert.doesNotMatch(backupUtilSrc, /FROM revoked_tokens/i);
  assert.match(systemRoutesSrc, /ENABLE_WEB_BACKUP_EXPORT/);

  const superDashSrc = read('frontend', 'src', 'views', 'superadmin', 'SuperAdminDashboard.jsx');
  assert.doesNotMatch(superDashSrc, /System Health &amp; Data Recovery|Export System Backup/);
});

test('ISO 25010 Recoverability: buildSafeBackupSnapshot strips sensitive fields via safe column query', async () => {
  const executedSql = [];
  const mockPool = {
    async query(sql) {
      executedSql.push(sql);
      if (/FROM users/i.test(sql)) {
        return [[{ id: 1, email: 'admin@isatu.edu.ph', role: 'superadmin' }]];
      }
      if (/COUNT\(\*\)/i.test(sql)) {
        return [[{ total: 3 }]];
      }
      return [[]];
    },
  };

  const status = await collectSystemStatus(mockPool);
  assert.equal(status.status, 'ok');
  assert.equal(typeof status.dbLatencyMs, 'number');
  assert.equal(status.counts.users, 3);

  const snapshot = await buildSafeBackupSnapshot(mockPool);
  assert.equal(snapshot.schema, 'fixit-pdas-backup-v1');
  assert.deepEqual(snapshot.excludedSensitiveTables, ['revoked_tokens', 'password_hash', 'reset_otp']);
  const userQuery = executedSql.find((q) => /FROM users/i.test(q));
  assert.ok(userQuery && !/password_hash|reset_otp/i.test(userQuery));
});

test('ISO 25010 Performance & Flexibility: MySQL pool reads DB_POOL_LIMIT and enables keep-alive', () => {
  const dbSrc = read('backend', 'src', 'config', 'db.js');
  const envExampleSrc = read('backend', '.env.example');

  assert.match(dbSrc, /DB_POOL_LIMIT/);
  assert.match(dbSrc, /enableKeepAlive:\s*true/);
  assert.match(envExampleSrc, /DB_POOL_LIMIT=/);
});

test('ISO 25010 Interaction Capability: displayPreferences supports accessibility controls and is wired into App & Settings', () => {
  const merged = loadDisplayPreferences({ textScale: 'large', reducedMotion: true });
  assert.equal(merged.textScale, 'large');
  assert.equal(merged.reducedMotion, true);
  assert.equal(merged.tableDensity, DEFAULT_DISPLAY_PREFS.tableDensity);

  // Node-safe (no DOM) invocation returns normalized preferences without throwing
  const applied = applyDisplayPreferences({ tableDensity: 'compact', highContrastBadges: true });
  assert.equal(applied.tableDensity, 'compact');
  assert.equal(applied.highContrastBadges, true);

  const appSrc = read('frontend', 'src', 'App.jsx');
  const settingsSrc = read('frontend', 'src', 'views', 'SettingsPage.jsx');
  const cssSrc = read('frontend', 'src', 'index.css');

  assert.match(appSrc, /applyDisplayPreferences/);
  assert.match(settingsSrc, /applyDisplayPreferences/);
  assert.match(settingsSrc, /textScale/);
  assert.match(settingsSrc, /reducedMotion/);
  assert.match(cssSrc, /\[data-text-scale="large"\]/);
  assert.match(cssSrc, /\[data-high-contrast="true"\]/);
  assert.match(cssSrc, /\[data-reduced-motion="true"\]/);
});

test('ISO 25010 Safety: SafetyHazardBanner is mounted across all four operational and approval dashboards and JobRequestFormOverlay retains hazard warning', () => {
  const execSrc = read('frontend', 'src', 'views', 'admin', 'ExecutiveDashboard.jsx');
  const maintSrc = read('frontend', 'src', 'views', 'maintenance', 'MaintenanceDashboard.jsx');
  const campusSrc = read('frontend', 'src', 'views', 'campusAdmin', 'CampusAdminDashboard.jsx');
  const supSrc = read('frontend', 'src', 'views', 'supervisor', 'SupervisorDashboard.jsx');
  const overlaySrc = read('frontend', 'src', 'components', 'common', 'JobRequestFormOverlay.jsx');

  assert.match(execSrc, /<SafetyHazardBanner\b/);
  assert.match(maintSrc, /<SafetyHazardBanner\b/);
  assert.match(campusSrc, /<SafetyHazardBanner\b/);
  assert.match(supSrc, /<SafetyHazardBanner\b/);
  assert.match(overlaySrc, /electrical, water, or structural hazards/i);
});

test('ISO 25010 Security, Reliability, Performance & Accessibility hardening checks', () => {
  const serverSrc = read('backend', 'src', 'server.js');
  const schemaSrc = read('backend', 'database', 'schema.sql');
  const autoSetupSrc = read('backend', 'src', 'scripts', 'autoSetup.js');
  const appSrc = read('frontend', 'src', 'App.jsx');
  const settingsSrc = read('frontend', 'src', 'views', 'SettingsPage.jsx');

  // Security headers & framework hiding
  assert.match(serverSrc, /app\.disable\(['"]x-powered-by['"]\)/);
  assert.match(serverSrc, /Cross-Origin-Opener-Policy/);
  assert.match(serverSrc, /X-Permitted-Cross-Domain-Policies/);

  // Reliability: periodic cleanup of expired password_resets
  assert.match(serverSrc, /DELETE FROM password_resets WHERE expires_at < NOW\(\)/);

  // Performance: composite index on messages in both schema.sql and autoSetup.js
  assert.match(schemaSrc, /idx_msg_recipient_read_updated/);
  assert.match(autoSetupSrc, /idx_msg_recipient_read_updated/);

  // Interaction Capability / Accessibility: SkipLink target focusable & labeled password toggles
  assert.match(appSrc, /id="main-content"\s+tabIndex=\{-1\}/);
  assert.match(settingsSrc, /aria-label=\{showCurrentPassword \?/);
  assert.match(settingsSrc, /aria-label=\{showNewPassword \?/);
  assert.match(settingsSrc, /aria-label=\{showConfirmPassword \?/);
});

test('ISO 25010 Maintainability: dataMappers extracts pure helpers and DataContext preserves public exports', () => {
  assert.equal(toLocalISODate(new Date(2026, 11, 4)), '2026-12-04');
  assert.equal(isServerBackedLocation({ id: 42 }), true);
  assert.equal(isServerBackedLocation({ id: 'loc-1' }), false);

  const dataCtxSrc = read('frontend', 'src', 'context', 'DataContext.jsx');
  assert.match(dataCtxSrc, /from '\.\/dataMappers'/);
  assert.match(dataCtxSrc, /export \{ toLocalISODate \}/);
});

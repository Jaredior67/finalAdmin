import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

test('lookupRoutes exposes a public read-only /qr/:code endpoint with safe room columns only', () => {
  const lookupSrc = read('backend', 'src', 'routes', 'lookupRoutes.js');
  assert.match(lookupSrc, /router\.get\(['"]\/qr\/:code['"],\s*async\s*\(req,\s*res\)/);
  assert.match(lookupSrc, /SELECT id, building, floor, room, description, qr_code/);
  assert.doesNotMatch(lookupSrc, /SELECT .*FROM users/i);
});

test('qrLocationResolver generates deep-link ?qr= URLs in browser contexts and preserves locationId', () => {
  const resolverSrc = read('frontend', 'src', 'utils', 'qrLocationResolver.js');
  const apiSrc = read('frontend', 'src', 'backend', 'api.js');

  assert.match(resolverSrc, /export function extractRawQrParam/);
  assert.match(resolverSrc, /export function getSystemQrUrl/);
  assert.match(resolverSrc, /locationId:\s*numericId/);
  assert.doesNotMatch(resolverSrc, /if\s*\(!envBase && isLoopback\)\s*return tag/);
  assert.match(apiSrc, /export const apiResolveCampusQr/);
  assert.match(apiSrc, /\/lookups\/qr\//);
});

test('App.jsx resolves pending QR deep links via MySQL fallback and routes to intake for every role', () => {
  const appSrc = read('frontend', 'src', 'App.jsx');
  const loginSrc = read('frontend', 'src', 'components', 'auth', 'LoginPage.jsx');

  assert.match(appSrc, /apiResolveCampusQr/);
  assert.match(appSrc, /QrFallbackIntakeHost/);
  assert.match(appSrc, /clearPendingScannedQr\(\)/);
  assert.match(loginSrc, /apiResolveCampusQr/);
});

test('JobRequestFormOverlay protects scanned QR location fields from stale localStorage drafts', () => {
  const overlaySrc = read('frontend', 'src', 'components', 'common', 'JobRequestFormOverlay.jsx');
  const locationStepSrc = read('frontend', 'src', 'components', 'common', 'JobRequestLocationStep.jsx');
  const intakeSrc = read('frontend', 'src', 'components', 'common', 'RequestIntake.jsx');
  const scannerSrc = read('frontend', 'src', 'components', 'common', 'QrCodeScannerModal.jsx');
  const printLabelsSrc = read('frontend', 'src', 'views', 'PrintLabels.jsx');

  assert.match(overlaySrc, /hasScannedLocation/);
  assert.match(overlaySrc, /scannedBase\.qrCodeRef/);
  assert.match(locationStepSrc, /activeQrBadge/);
  assert.match(intakeSrc, /locationId:/);
  assert.match(scannerSrc, /apiResolveCampusQr/);
  assert.match(printLabelsSrc, /setPendingScannedLocation/);
});

test('QrCodeScannerModal rejects unidentified QR codes with an error instead of fabricating a room', () => {
  const scannerSrc = read('frontend', 'src', 'components', 'common', 'QrCodeScannerModal.jsx');
  assert.doesNotMatch(scannerSrc, /codeLabel:\s*'SCANNED-ROOM'/);
  assert.match(scannerSrc, /type:\s*'invalid_qr'/);
  assert.match(scannerSrc, /Unidentified QR Code/);
});

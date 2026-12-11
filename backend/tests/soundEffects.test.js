import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isSoundEnabled,
  setSoundEnabled,
  initSoundUnlock,
  playSound,
} from '../../frontend/src/utils/soundEffects.js';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

test('soundEffects utility safely no-ops in Node/SSR and toggles preference cleanly', () => {
  assert.doesNotThrow(() => initSoundUnlock());
  assert.equal(playSound('notification'), false);
  assert.equal(playSound('urgent', { force: true }), false);

  setSoundEnabled(false);
  assert.equal(isSoundEnabled(), false);

  setSoundEnabled(true);
  assert.equal(isSoundEnabled(), true);
});

test('App, DataContext, and SettingsPage wire mobile unlock, hydration guard, and Test button', () => {
  const appSrc = read('frontend', 'src', 'App.jsx');
  const dataCtxSrc = read('frontend', 'src', 'context', 'DataContext.jsx');
  const settingsSrc = read('frontend', 'src', 'views', 'SettingsPage.jsx');

  assert.match(appSrc, /initSoundUnlock\(\)/);
  assert.match(appSrc, /setSoundEnabled\(/);

  assert.match(dataCtxSrc, /hasHydratedNotifsRef/);
  assert.match(dataCtxSrc, /hasHydratedMessagesRef/);
  assert.match(dataCtxSrc, /playSound\(/);

  assert.match(settingsSrc, /Test notification sound/);
  assert.match(settingsSrc, /playSound\('notification',\s*\{\s*force:\s*true\s*\}\)/);
});

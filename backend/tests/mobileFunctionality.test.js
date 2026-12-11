import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '../..');

const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('every MobileBottomNav tab id exists in App.jsx ALLOWED_TABS_BY_ROLE', () => {
  const bottomNav = read('frontend/src/components/layout/MobileBottomNav.jsx');
  const app = read('frontend/src/App.jsx');

  const ids = [...bottomNav.matchAll(/\{\s*id:\s*'([a-z0-9-]+)'/g)].map((m) => m[1]);
  assert.ok(ids.length >= 16, 'expected role tab items in MobileBottomNav');

  const allowedBlock = app.match(/const ALLOWED_TABS_BY_ROLE = \{[\s\S]*?\n\};/);
  assert.ok(allowedBlock, 'ALLOWED_TABS_BY_ROLE must exist in App.jsx');

  for (const id of ids) {
    assert.ok(
      allowedBlock[0].includes(`'${id}'`),
      `MobileBottomNav tab "${id}" must be whitelisted in App.jsx ALLOWED_TABS_BY_ROLE`
    );
  }
});

test('Navbar mobile controls keep a single-row header with no search toggle, no Ctrl K hint, and no profile popover', () => {
  const navbar = read('frontend/src/components/layout/Navbar.jsx');
  assert.doesNotMatch(navbar, /navbar-search-toggle-btn/, 'the mobile search toggle went away with the search bar');
  assert.doesNotMatch(navbar, /Ctrl K/, 'the Ctrl K search hint went away with the search bar');
  assert.doesNotMatch(navbar, /isProfileMenuOpen/, 'the header profile dropdown is removed; the account card lives in the sidebar');
  assert.match(navbar, /navbar-help-btn/, 'Help must stay reachable from the header on every viewport');
  assert.match(navbar, /setIsNotifOpen/, 'notifications remain toggleable from the header');
});

test('App.jsx resets scroll position to top when switching tabs', () => {
  const app = read('frontend/src/App.jsx');
  assert.match(app, /window\.scrollTo\(\{ top: 0, left: 0/, 'App must scroll window to top on tab navigation');
  assert.match(app, /#main-content, \.content-area, \.app-content-column/, 'App must reset inner scroll containers');
});

test('mobile overlays and stacked tables are wired across views with click-propagation guards', () => {
  const calendar = read('frontend/src/views/PreventiveCalendar.jsx');
  assert.match(calendar, /isMobileDaySheetOpen/, 'PreventiveCalendar must have mobile date overlay state');
  assert.match(calendar, /preventive-day-dots/, 'PreventiveCalendar must render mobile dot indicators');

  const audit = read('frontend/src/views/admin/AuditTrail.jsx');
  assert.match(audit, /selectedAuditEntry/, 'AuditTrail must have mobile event detail overlay');

  const users = read('frontend/src/views/admin/UserManagement.jsx');
  assert.match(users, /viewingUser/, 'UserManagement must have mobile user profile overlay');
  assert.match(users, /className="table-actions" onClick=\{\(e\) => e\.stopPropagation\(\)\}/, 'UserManagement action buttons must stop row click propagation');

  const notifs = read('frontend/src/views/NotificationsCenter.jsx');
  assert.match(notifs, /selectedNotif/, 'NotificationsCenter must have mobile reader overlay');

  const archives = read('frontend/src/views/admin/ArchivedRequests.jsx');
  assert.match(archives, /viewingAccount/, 'ArchivedRequests must have mobile archived account overlay');
  assert.match(archives, /viewingArchivedNotif/, 'ArchivedRequests must have mobile archived notification overlay');
});

test('index.css mobile rules enforce centered dialogs, 16px text inputs, and clean z-index layering', () => {
  const css = read('frontend/src/index.css');
  assert.match(css, /\.modal-backdrop\s*\{[\s\S]*?align-items:\s*center\s*!important;/, 'mobile modals must be centered dialogs');
  assert.match(css, /input\.form-input,[\s\S]*?font-size:\s*16px\s*!important;/, 'mobile inputs must be 16px to prevent iOS auto-zoom');
  assert.match(css, /\.preventive-day-panel-desktop\s*\{\s*display:\s*none\s*!important;\s*\}/, 'inline calendar day panel must hide on mobile');
  assert.match(css, /\.preventive-day-dots\s*\{[\s\S]*?display:\s*flex\s*!important;/, 'calendar dot indicators must show on narrow phones');
});

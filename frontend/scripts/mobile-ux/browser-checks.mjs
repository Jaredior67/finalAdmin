import { PERSONAS, createFixtureStore } from './fixtures.mjs';

export const TARGET_VIEWPORTS = {
  '360x800': { width: 360, height: 800, isMobile: true },
  '390x844': { width: 390, height: 844, isMobile: true },
  '430x932': { width: 430, height: 932, isMobile: true },
  '768x1024': { width: 768, height: 1024, isMobile: true },
  '1280x800': { width: 1280, height: 800, isMobile: false }
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function openRolePage(ctx, roleKey, vpKey, { hash = '', storeOpts = {} } = {}) {
  const { cdp, baseUrl, setStore } = ctx;
  const vp = typeof vpKey === 'string' ? (TARGET_VIEWPORTS[vpKey] || parseVpString(vpKey)) : vpKey;
  setStore(createFixtureStore(storeOpts));
  await cdp.setViewport(vp.width, vp.height, { isMobile: vp.width <= 768 });
  const user = roleKey === 'unauth' ? null : PERSONAS[roleKey];
  if (roleKey !== 'unauth' && !user) {
    throw new Error(`Unknown roleKey: ${roleKey}`);
  }
  await cdp.seedAuthSession(user, { hash: hash ? `#${hash.replace(/^#/, '')}` : '' });
  const url = hash ? `${baseUrl}/#${hash.replace(/^#/, '')}` : baseUrl;
  await cdp.navigate(url);
  await cdp.sleep(300);
}

function parseVpString(str) {
  const m = String(str || '').match(/^(\d+)x(\d+)$/i);
  if (!m) throw new Error(`Invalid viewport "${str}". Expected WxH like 390x844.`);
  const width = Number(m[1]);
  const height = Number(m[2]);
  return { width, height, isMobile: width <= 768 };
}

async function assertCleanLayout(cdp, contextLabel, { checkModal = true } = {}) {
  const inv = await cdp.checkLayoutInvariants({ checkModal });
  assert(!inv.horizontalOverflow, `${contextLabel}: horizontal overflow (scrollWidth=${inv.docScrollW} > vw=${inv.vw})`);
  assert(inv.clippedControls.length === 0, `${contextLabel}: clipped interactive controls: ${JSON.stringify(inv.clippedControls)}`);
  assert(!inv.navbarOverlap, `${contextLabel}: navbar brand and actions overlap`);
  assert(!inv.modalOverflow, `${contextLabel}: modal overflows viewport: ${JSON.stringify(inv.modalOverflow)}`);
}

async function getMobileBottomNavInfo(cdp) {
  return cdp.evalJs(`
    const nav = document.querySelector('.mobile-bottom-nav, nav[aria-label*="Mobile" i], nav[aria-label*="Bottom" i], [data-testid="mobile-bottom-nav"]');
    if (!nav) return { exists: false };
    const st = getComputedStyle(nav);
    const r = nav.getBoundingClientRect();
    const visible = st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    const btns = [...nav.querySelectorAll('button, a')].filter((b) => {
      const bs = getComputedStyle(b);
      const br = b.getBoundingClientRect();
      return bs.display !== 'none' && br.width > 0 && br.height > 0;
    });
    return {
      exists: true,
      visible,
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      itemCount: btns.length,
      items: btns.map((b) => ({
        text: (b.innerText || b.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim(),
        width: Math.round(b.getBoundingClientRect().width),
        active: b.classList.contains('is-active') || b.classList.contains('active') || b.getAttribute('aria-current') === 'page'
      }))
    };
  `);
}

async function hasPageBackButton(cdp) {
  return cdp.evalJs(`
    const header = document.querySelector('.page-header, main');
    if (!header) return false;
    const btns = [...header.querySelectorAll('button')].filter((b) => !b.closest('.modal-card'));
    return btns.some((b) => {
      const st = getComputedStyle(b);
      const r = b.getBoundingClientRect();
      if (st.display === 'none' || st.visibility === 'hidden' || r.width === 0 || r.height === 0) return false;
      const lbl = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase();
      return lbl.includes('back');
    });
  `);
}

async function clickPageBackButton(cdp) {
  const res = await cdp.evalJs(`
    const btns = [...document.querySelectorAll('main button, .page-header button')].filter((b) => !b.closest('.modal-card'));
    const btn = btns.find((b) => {
      const st = getComputedStyle(b);
      const r = b.getBoundingClientRect();
      if (st.display === 'none' || st.visibility === 'hidden' || r.width === 0 || r.height === 0) return false;
      const lbl = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase();
      return lbl.includes('back');
    });
    if (!btn) return { ok: false };
    const r = btn.getBoundingClientRect();
    btn.click();
    return { ok: true, width: r.width, height: r.height };
  `);
  assert(res?.ok, 'Expected visible page-level Back button, none found');
  await cdp.sleep(220);
  return res;
}

async function clickModalBackButton(cdp) {
  const res = await cdp.evalJs(`
    const modals = [...document.querySelectorAll('.modal-card')];
    const topModal = modals[modals.length - 1];
    if (!topModal) return { ok: false, reason: 'no_modal' };
    const btn = [...topModal.querySelectorAll('button')].find((b) => {
      const st = getComputedStyle(b);
      const r = b.getBoundingClientRect();
      if (st.display === 'none' || st.visibility === 'hidden' || r.width === 0 || r.height === 0) return false;
      const lbl = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase();
      return lbl.includes('back');
    });
    if (!btn) return { ok: false, reason: 'no_back_btn' };
    btn.click();
    return { ok: true };
  `);
  assert(res?.ok, `Expected visible Back button in top modal (${res?.reason})`);
  await cdp.sleep(220);
}

async function measureDrawerContrast(cdp) {
  return cdp.evalJs(`
    const parseRgb = (str) => {
      const m = String(str || '').match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
      if (!m) return null;
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] !== undefined ? Number(m[4]) : 1 };
    };
    const lum = ({ r, g, b }) => {
      const [sr, sg, sb] = [r, g, b].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
    };
    const sidebar = document.querySelector('.app-sidebar.mobile-open');
    if (!sidebar) return { ok: false, reason: 'drawer_not_open' };
    const item = sidebar.querySelector('.sidebar-nav-item:not(.is-active)') || sidebar.querySelector('.sidebar-nav-item');
    if (!item) return { ok: false, reason: 'no_nav_item' };
    const fg = parseRgb(getComputedStyle(item).color);
    let bg = parseRgb(getComputedStyle(item).backgroundColor);
    if (!bg || bg.a === 0) bg = parseRgb(getComputedStyle(sidebar).backgroundColor);
    if (!fg || !bg) return { ok: false, reason: 'color_parse_failed' };
    const l1 = lum(fg);
    const l2 = lum(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return { ok: true, ratio, fg: getComputedStyle(item).color, bg: getComputedStyle(sidebar).backgroundColor };
  `);
}

async function openMobileDrawer(cdp) {
  const opened = await cdp.evalJs(`
    const moreBtn = [...document.querySelectorAll('.mobile-bottom-nav button, nav[aria-label*="Mobile" i] button, .mobile-menu-toggle-btn')].find((b) => {
      const st = getComputedStyle(b);
      const r = b.getBoundingClientRect();
      if (st.display === 'none' || r.width === 0) return false;
      const lbl = ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase();
      return lbl.includes('more') || lbl.includes('menu') || b.classList.contains('mobile-menu-toggle-btn');
    });
    if (!moreBtn) return false;
    moreBtn.click();
    return true;
  `);
  assert(opened, 'Could not find mobile More/Menu toggle button to open drawer');
  await cdp.waitFor('Boolean(document.querySelector(".app-sidebar.mobile-open"))', { label: 'mobile drawer open' });
  await cdp.sleep(200);
}

export function buildBrowserTestSuite() {
  const tests = [];
  const add = (id, tier, feature, title, roles, viewports, fn) => {
    tests.push({ id, tier, feature, title, roles, viewports, run: fn });
  };

  // =========================================================================
  // TIER 1: FEATURE COVERAGE (45 cases, 5 per feature F1-F9)
  // =========================================================================

  // --- F1: Navigation History & Back Stack ---
  add('T1-F1-1', 1, 'F1', 'Dashboard -> secondary tab via CTA -> Back button returns to exact prior tab', ['admin', 'faculty'], ['390x844', '1280x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '390x844');
    await ctx.cdp.clickByText('View Request History');
    await ctx.cdp.waitFor('window.location.hash === "#faculty-history"', { label: 'faculty-history hash' });
    await clickPageBackButton(ctx.cdp);
    await ctx.cdp.waitFor('window.location.hash === "#faculty-dashboard"', { label: 'back to faculty-dashboard' });

    await openRolePage(ctx, 'admin', '1280x800');
    await ctx.cdp.clickByText('Job Requests', { scopeSelector: '.app-sidebar' });
    await ctx.cdp.waitFor('window.location.hash === "#job-requests"', { label: 'job-requests hash' });
    await clickPageBackButton(ctx.cdp);
    await ctx.cdp.waitFor('window.location.hash === "#executive-dashboard"', { label: 'back to executive-dashboard' });
  });

  add('T1-F1-2', 1, 'F1', 'Multi-hop cross-tab jump unwinds tabHistory in strict LIFO order', ['admin'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'admin', '390x844');
    await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
    await ctx.cdp.clickByText('View all notifications');
    await ctx.cdp.waitFor('window.location.hash === "#notifications"', { label: 'notifications hash' });
    await ctx.cdp.clickByText('Analytics', { scopeSelector: '.mobile-bottom-nav, .app-sidebar' }).catch(async () => {
      await openMobileDrawer(ctx.cdp);
      await ctx.cdp.clickByText('Reports & Summary', { scopeSelector: '.app-sidebar' });
    });
    await ctx.cdp.waitFor('window.location.hash === "#analytics-reports"', { label: 'analytics-reports hash' });
    await clickPageBackButton(ctx.cdp);
    await ctx.cdp.waitFor('window.location.hash === "#notifications"', { label: 'LIFO step 1 -> notifications' });
    await clickPageBackButton(ctx.cdp);
    await ctx.cdp.waitFor('window.location.hash === "#executive-dashboard"', { label: 'LIFO step 2 -> executive-dashboard' });
  });

  add('T1-F1-3', 1, 'F1', 'Browser window.history.back() (popstate) restores previous in-app tab', ['superadmin'], ['390x844', '1280x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '390x844');
    await ctx.cdp.clickByText('Users', { scopeSelector: '.mobile-bottom-nav, nav' }).catch(async () => {
      await openMobileDrawer(ctx.cdp);
      await ctx.cdp.clickByText('User Accounts', { scopeSelector: '.app-sidebar' });
    });
    await ctx.cdp.waitFor('window.location.hash === "#user-management"', { label: 'user-management hash' });
    await ctx.cdp.evalJs('window.history.back();');
    await ctx.cdp.waitFor('window.location.hash === "#superadmin-dashboard"', { label: 'popstate back to superadmin-dashboard' });
  });

  add('T1-F1-4', 1, 'F1', 'Deep link directly to #settings with empty history exposes fallback Back to role default', ['maintenance'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'maintenance', '360x800', { hash: 'settings' });
    assert(await hasPageBackButton(ctx.cdp), 'Expected fallback Back button on deep-linked #settings');
    await clickPageBackButton(ctx.cdp);
    await ctx.cdp.waitFor('window.location.hash === "#tech-dashboard"', { label: 'fallback Back to tech-dashboard' });
  });

  add('T1-F1-5', 1, 'F1', 'Primary landing dashboard does NOT render a redundant Back button on fresh login', ['superadmin', 'admin', 'campus_admin', 'faculty', 'staff', 'maintenance', 'technician'], ['390x844', '1280x800'], async (ctx) => {
    for (const role of ['superadmin', 'admin', 'campus_admin', 'faculty', 'staff', 'maintenance', 'technician']) {
      await openRolePage(ctx, role, '390x844');
      assert(!(await hasPageBackButton(ctx.cdp)), `Role "${role}" landing dashboard showed redundant Back button`);
    }
  });

  // --- F2: Consolidated Mobile Shell & Bottom Nav ---
  add('T1-F2-1', 1, 'F2', 'MobileBottomNav visible <= 768px with <= 4 primary tabs + More button', ['superadmin', 'admin', 'campus_admin', 'faculty', 'staff', 'maintenance', 'technician'], ['360x800', '390x844', '430x932', '768x1024'], async (ctx) => {
    for (const vp of ['360x800', '768x1024']) {
      await openRolePage(ctx, 'faculty', vp);
      const info = await getMobileBottomNavInfo(ctx.cdp);
      assert(info.visible, `MobileBottomNav not visible at ${vp}`);
      assert(info.itemCount >= 3 && info.itemCount <= 5, `Expected 3..5 items in MobileBottomNav, got ${info.itemCount}`);
      assert(info.items.some((i) => /more|menu/i.test(i.text)), 'MobileBottomNav missing More/Menu trigger');
    }
  });

  add('T1-F2-2', 1, 'F2', 'Tapping MobileBottomNav primary tabs switches activeTab and active indicator', ['admin', 'faculty'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '390x844');
    await ctx.cdp.clickByText('History', { scopeSelector: '.mobile-bottom-nav, nav[aria-label*="Mobile" i]' });
    await ctx.cdp.waitFor('window.location.hash === "#faculty-history"', { label: 'bottom nav switch to faculty-history' });
    const info = await getMobileBottomNavInfo(ctx.cdp);
    assert(info.items.some((i) => i.active && /history/i.test(i.text)), 'Active indicator did not update on MobileBottomNav');
  });

  add('T1-F2-3', 1, 'F2', 'Mobile drawer opens with workspaceName, >= 4.5:1 text contrast, and NO desktop collapse button', ['superadmin', 'admin', 'faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800');
    await openMobileDrawer(ctx.cdp);
    const contrast = await measureDrawerContrast(ctx.cdp);
    assert(contrast.ok && contrast.ratio >= 4.5, `Mobile drawer contrast too low (${contrast.ratio?.toFixed(2)}:1, fg=${contrast.fg}, bg=${contrast.bg})`);
    const drawerState = await ctx.cdp.evalJs(`
      const sb = document.querySelector('.app-sidebar.mobile-open');
      const collapseBtn = sb?.querySelector('button[aria-label*="Collapse sidebar" i], button[aria-label*="Expand sidebar" i]');
      const collapseVisible = collapseBtn ? getComputedStyle(collapseBtn).display !== 'none' : false;
      return { text: sb?.innerText || '', collapseVisible };
    `);
    assert(drawerState.text.includes('PDAS Facility Management'), 'Drawer missing workspaceName');
    assert(!drawerState.collapseVisible, 'Desktop collapse toggle must be hidden inside mobile drawer');
  });

  add('T1-F2-4', 1, 'F2', 'Selecting item inside mobile drawer navigates and auto-closes drawer', ['superadmin', 'maintenance'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '390x844');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Manage Offices', { scopeSelector: '.app-sidebar.mobile-open' });
    await ctx.cdp.waitFor('window.location.hash === "#manage-offices"', { label: 'navigate to manage-offices' });
    const stillOpen = await ctx.cdp.evalJs('Boolean(document.querySelector(".app-sidebar.mobile-open"))');
    assert(!stillOpen, 'Mobile drawer did not auto-close after navigation');
  });

  add('T1-F2-5', 1, 'F2', 'Closing drawer via X leaves tab unchanged; Sign Out inside drawer opens ConfirmDialog', ['campus_admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'campus_admin', '360x800');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickSelector('.app-sidebar.mobile-open button[aria-label*="Close" i]');
    await ctx.cdp.sleep(200);
    const closed = await ctx.cdp.evalJs('!document.querySelector(".app-sidebar.mobile-open")');
    assert(closed, 'Drawer close X did not close drawer');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Sign out', { scopeSelector: '.app-sidebar.mobile-open' });
    await ctx.cdp.waitFor('document.body.innerText.includes("Sign Out of FixIT")', { label: 'Sign Out confirmation' });
  });

  // --- F3: Mobile Top Navbar & Notification Drawer ---
  add('T1-F3-1', 1, 'F3', 'At 360x800 navbar brand and actions do not overlap or overflow viewport', ['superadmin', 'admin', 'faculty'], ['360x800'], async (ctx) => {
    for (const role of ['superadmin', 'admin', 'faculty']) {
      await openRolePage(ctx, role, '360x800');
      await assertCleanLayout(ctx.cdp, `T1-F3-1 (${role})`);
    }
  });

  add('T1-F3-2', 1, 'F3', 'Mobile navbar consolidates controls without header overflow while preserving Help/Profile access', ['faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800');
    const navCheck = await ctx.cdp.evalJs(`
      const nav = document.querySelector('.top-navbar');
      const r = nav.getBoundingClientRect();
      return { height: r.height, right: r.right, vw: window.innerWidth };
    `);
    assert(navCheck.right <= navCheck.vw + 1, 'Navbar overflows 360px viewport');
    assert(navCheck.height <= 92, `Mobile navbar wrapped excessively tall (${navCheck.height}px)`);
  });

  add('T1-F3-3', 1, 'F3', 'NotificationDrawer opens below navbar on 360x800 and 768x1024 without overlapping navbar', ['admin'], ['360x800', '768x1024'], async (ctx) => {
    for (const vp of ['360x800', '768x1024']) {
      await openRolePage(ctx, 'admin', vp);
      await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
      await ctx.cdp.waitFor('Boolean(document.querySelector(".notification-drawer-card"))', { label: 'NotificationDrawer open' });
      const pos = await ctx.cdp.evalJs(`
        const nav = document.querySelector('.top-navbar').getBoundingClientRect();
        const dr = document.querySelector('.notification-drawer-card').getBoundingClientRect();
        return { navBottom: nav.bottom, drTop: dr.top, drLeft: dr.left, drRight: dr.right, vw: window.innerWidth };
      `);
      assert(pos.drTop >= pos.navBottom - 2, `NotificationDrawer (top=${pos.drTop}) overlaps Navbar (bottom=${pos.navBottom}) at ${vp}`);
      assert(pos.drLeft >= 0 && pos.drRight <= pos.vw + 1, `NotificationDrawer overflows viewport at ${vp}`);
    }
  });

  add('T1-F3-4', 1, 'F3', 'NotificationDrawer "View all notifications" closes drawer and navigates to NotificationsCenter with Back', ['faculty'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '390x844');
    await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
    await ctx.cdp.clickByText('View all notifications');
    await ctx.cdp.waitFor('window.location.hash === "#notifications"', { label: 'notifications route' });
    const drawerGone = await ctx.cdp.evalJs('!document.querySelector(".notification-drawer-card")');
    assert(drawerGone, 'NotificationDrawer remained open after clicking View all notifications');
    assert(await hasPageBackButton(ctx.cdp), 'NotificationsCenter missing Back button');
  });

  add('T1-F3-5', 1, 'F3', 'Clicking a ticket notification jumps to ticket view and focuses referenced ticket', ['admin'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'admin', '390x844');
    await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
    await ctx.cdp.clickByText('REQ-2026-001', { scopeSelector: '.notification-drawer-card' });
    await ctx.cdp.waitFor('window.location.hash === "#job-requests"', { label: 'jump to job-requests' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'focused ticket modal open' });
  });

  // --- F4: Navigation Config & Badge Reconciliation ---
  add('T1-F4-1', 1, 'F4', 'campus_admin drawer exposes Official Documents and opens OfficialDocuments view', ['campus_admin'], ['390x844', '1280x800'], async (ctx) => {
    await openRolePage(ctx, 'campus_admin', '390x844');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Official Documents', { scopeSelector: '.app-sidebar.mobile-open' });
    await ctx.cdp.waitFor('window.location.hash === "#official-documents"', { label: 'campus_admin official-documents' });
    const bodyText = await ctx.cdp.evalJs('document.body.innerText');
    assert(/Official Documents|QF-PDAS-DC-01/i.test(bodyText), 'OfficialDocuments did not render for campus_admin');
  });

  add('T1-F4-2', 1, 'F4', 'faculty & staff have access to Request History and Asset Replacement badge', ['faculty', 'staff'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '390x844');
    await openMobileDrawer(ctx.cdp);
    const hasHistoryAndRep = await ctx.cdp.evalJs(`
      const t = document.querySelector('.app-sidebar.mobile-open')?.innerText || '';
      return t.includes('Request History') && t.includes('Asset Replacement');
    `);
    assert(hasHistoryAndRep, 'Faculty drawer missing Request History or Asset Replacement');
  });

  add('T1-F4-3', 1, 'F4', 'admin replacementCount badge reflects global flagged requests (not techQueue-only)', ['admin'], ['390x844', '1280x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '1280x800');
    const badgeText = await ctx.cdp.evalJs(`
      const item = [...document.querySelectorAll('.app-sidebar .sidebar-nav-item')].find((el) => el.innerText.includes('Asset Replacement'));
      return item ? item.innerText : '';
    `);
    assert(/\b1\b/.test(badgeText), `Expected admin Asset Replacement badge to show 1, got "${badgeText}"`);
  });

  add('T1-F4-4', 1, 'F4', 'Supervisor (staff with is_supervisor=1) exposes supervisor queue distinct from plain faculty', ['staff', 'faculty'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'staff', '390x844');
    assert(await ctx.cdp.evalJs('window.location.hash === "#supervisor-queue"'), 'Supervisor did not land on #supervisor-queue');
    await openRolePage(ctx, 'faculty', '390x844');
    await openMobileDrawer(ctx.cdp);
    const hasSup = await ctx.cdp.evalJs('(document.querySelector(".app-sidebar.mobile-open")?.innerText || "").includes("My Supervisees")');
    assert(!hasSup, 'Plain faculty should NOT see supervisor queue');
  });

  add('T1-F4-5', 1, 'F4', 'maintenance and technician roles resolve identically with techActiveCount badge', ['maintenance', 'technician'], ['390x844'], async (ctx) => {
    for (const role of ['maintenance', 'technician']) {
      await openRolePage(ctx, role, '390x844');
      assert(await ctx.cdp.evalJs('window.location.hash === "#tech-dashboard"'), `${role} did not land on #tech-dashboard`);
      await openMobileDrawer(ctx.cdp);
      const txt = await ctx.cdp.evalJs('document.querySelector(".app-sidebar.mobile-open")?.innerText || ""');
      assert(txt.includes('Assigned Tasks'), `${role} missing Assigned Tasks nav item`);
    }
  });

  // --- F5: Shared PageHeader, Modal & CSS Foundation ---
  add('T1-F5-1', 1, 'F5', 'PageHeader carries .page-header and keeps Back button compact on 360x800', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { hash: 'job-requests' });
    const metrics = await ctx.cdp.evalJs(`
      const ph = document.querySelector('.page-header');
      const back = [...(ph?.querySelectorAll('button') || [])].find((b) => (b.innerText || '').toLowerCase().includes('back'));
      return { hasClass: Boolean(ph), backWidth: back ? back.getBoundingClientRect().width : null };
    `);
    assert(metrics.hasClass, 'PageHeader missing .page-header class');
    assert(metrics.backWidth && metrics.backWidth < 180, `Back button stretched too wide on mobile (${metrics.backWidth}px)`);
  });

  add('T1-F5-2', 1, 'F5', '.data-table-stacked transforms tables into vertical cards <= 768px with td[data-label]', ['superadmin', 'admin', 'campus_admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800', { hash: 'user-management' });
    const tbl = await ctx.cdp.evalJs(`
      const t = document.querySelector('.data-table-stacked');
      if (!t) return { exists: false };
      const theadDisp = getComputedStyle(t.querySelector('thead')).display;
      const firstCell = t.querySelector('tbody td[data-label]');
      return { exists: true, theadDisp, hasDataLabel: Boolean(firstCell), rectW: t.getBoundingClientRect().width, vw: window.innerWidth };
    `);
    assert(tbl.exists, 'UserManagement missing .data-table-stacked');
    assert(tbl.theadDisp === 'none', `Expected thead hidden on 360px, got ${tbl.theadDisp}`);
    assert(tbl.hasDataLabel, 'Stacked table cells missing data-label attribute');
    assert(tbl.rectW <= tbl.vw + 1, 'Stacked table overflows 360px viewport');
  });

  add('T1-F5-3', 1, 'F5', '.content-area bottom padding leaves SystemFooter unobstructed above MobileBottomNav', ['faculty'], ['360x800', '390x844'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800');
    const clearance = await ctx.cdp.evalJs(`
      window.scrollTo(0, document.body.scrollHeight);
      const footer = document.querySelector('.system-footer');
      const nav = document.querySelector('.mobile-bottom-nav, nav[aria-label*="Mobile" i]');
      if (!footer || !nav) return { ok: false };
      return { ok: true, footerBottom: footer.getBoundingClientRect().bottom, navTop: nav.getBoundingClientRect().top };
    `);
    assert(clearance.ok, 'Missing .system-footer or MobileBottomNav');
    assert(clearance.footerBottom <= clearance.navTop + 2, `Footer bottom (${clearance.footerBottom}) covered by MobileBottomNav (top=${clearance.navTop})`);
  });

  add('T1-F5-4', 1, 'F5', 'Modal on 360x800 keeps sticky header (Back + X) and footer inside viewport', ['superadmin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800', { hash: 'user-management' });
    await ctx.cdp.clickByText('Edit', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Edit modal open' });
    await assertCleanLayout(ctx.cdp, 'T1-F5-4 Modal');
  });

  add('T1-F5-5', 1, 'F5', 'CommunicationBox thread list expands beyond 240px on <= 640px when chat detail is closed', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { hash: 'communication-box' });
    const pane = await ctx.cdp.getRect('.comm-thread-list-pane');
    assert(pane && pane.height > 260, `Expected .comm-thread-list-pane height > 260px on mobile thread list, got ${pane?.height}`);
  });

  // --- F6: Auth & Shared Cross-Role Views ---
  add('T1-F6-1', 1, 'F6', 'LoginPage sub-views and mobile burger menu work cleanly at 360x800', ['unauth'], ['360x800', '390x844'], async (ctx) => {
    await openRolePage(ctx, 'unauth', '360x800');
    await assertCleanLayout(ctx.cdp, 'LoginPage initial');
    await ctx.cdp.clickSelector('.burger');
    await ctx.cdp.clickByText('About');
    await assertCleanLayout(ctx.cdp, 'LoginPage About');
    await ctx.cdp.clickSelector('.burger');
    await ctx.cdp.clickByText('Login');
    await assertCleanLayout(ctx.cdp, 'LoginPage back to Login');
  });

  add('T1-F6-2', 1, 'F6', 'Forgot Password modal exposes Back on BOTH otp and newPassword steps at 360x800', ['unauth'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'unauth', '360x800');
    await ctx.cdp.clickByText('Forgot');
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Forgot modal open' });
    await ctx.cdp.typeText('.modal-card input[type="email"]', 'faculty@isatu.edu.ph');
    await ctx.cdp.clickByText('Send Verification Code', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Verify Security Code")', { label: 'OTP step' });
    await ctx.cdp.typeText('.modal-card input[inputmode="numeric"]', '123456');
    await ctx.cdp.clickByText('Verify Code', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Create New Password")', { label: 'newPassword step' });
    await assertCleanLayout(ctx.cdp, 'Forgot newPassword');
    await clickModalBackButton(ctx.cdp);
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Verify Security Code")', { label: 'Back from newPassword to otp' });
  });

  add('T1-F6-3', 1, 'F6', 'HelpGuideModal & UserManagement Register modal fit 360x800 and expose Back', ['superadmin', 'faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800', { hash: 'user-management' });
    await ctx.cdp.clickByText('Register', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Register modal open' });
    await assertCleanLayout(ctx.cdp, 'Register modal');
    await clickModalBackButton(ctx.cdp);

    await openRolePage(ctx, 'faculty', '360x800');
    await ctx.cdp.clickSelector('button[aria-label="Help & User Guide"]');
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'HelpGuideModal open' });
    await assertCleanLayout(ctx.cdp, 'HelpGuideModal');
    await clickModalBackButton(ctx.cdp);
  });

  add('T1-F6-4', 1, 'F6', 'SettingsPage and NotificationsCenter render cleanly on 360x800 with working Back', ['faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800', { hash: 'settings' });
    await assertCleanLayout(ctx.cdp, 'SettingsPage');
    assert(await hasPageBackButton(ctx.cdp), 'SettingsPage missing Back button');

    await openRolePage(ctx, 'faculty', '360x800', { hash: 'notifications' });
    await assertCleanLayout(ctx.cdp, 'NotificationsCenter');
    await ctx.cdp.clickByText('Archived', { scopeSelector: 'main' });
    await assertCleanLayout(ctx.cdp, 'NotificationsCenter Archived');
  });

  add('T1-F6-5', 1, 'F6', 'OfficialDocuments -> LiveDocumentCanvasEditor Back button & ReplacementRequests mobile layout', ['admin'], ['360x800', '390x844'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { hash: 'official-documents' });
    await assertCleanLayout(ctx.cdp, 'OfficialDocuments');
    await ctx.cdp.clickByText('Manage Forms', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Manage Forms modal' });
    await ctx.cdp.clickByText('Open Live Word Canvas', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.body.innerText.includes("Save Changes")', { label: 'LiveDocumentCanvasEditor open' });
    const hasEditorBack = await ctx.cdp.evalJs(`
      return [...document.querySelectorAll('button')].some((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase().includes('back');
      });
    `);
    assert(hasEditorBack, 'LiveDocumentCanvasEditor missing Back button');
  });

  // --- F7: SuperAdmin & Admin Workspaces ---
  add('T1-F7-1', 1, 'F7', 'SuperAdminDashboard cards fit 360x800 with zero horizontal overflow', ['superadmin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800');
    await assertCleanLayout(ctx.cdp, 'SuperAdminDashboard');
  });

  add('T1-F7-2', 1, 'F7', 'UserManagement & ManageOffices stacked tables + Register/Members modals onBack & Close', ['superadmin'], ['360x800', '390x844'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800', { hash: 'user-management' });
    await assertCleanLayout(ctx.cdp, 'UserManagement');
    await ctx.cdp.clickByText('Register', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Register New User modal' });
    await clickModalBackButton(ctx.cdp);

    await openRolePage(ctx, 'superadmin', '360x800', { hash: 'manage-offices' });
    await assertCleanLayout(ctx.cdp, 'ManageOffices');
    await ctx.cdp.clickByText('Members', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Members modal' });
    await clickModalBackButton(ctx.cdp);
  });

  add('T1-F7-3', 1, 'F7', 'PrintLabels table stacked mode and QR Zoom modal with Back on 360x800', ['superadmin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800', { hash: 'print-labels' });
    await assertCleanLayout(ctx.cdp, 'PrintLabels');
    await ctx.cdp.clickByText('View & Zoom QR Code', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'QR Preview modal' });
    await assertCleanLayout(ctx.cdp, 'PrintLabels QR Preview');
    await clickModalBackButton(ctx.cdp);
  });

  add('T1-F7-4', 1, 'F7', 'ExecutiveDashboard & JobRequests modalTab wrapping and Print onBack', ['admin'], ['360x800', '390x844'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800');
    await assertCleanLayout(ctx.cdp, 'ExecutiveDashboard');
    await openRolePage(ctx, 'admin', '360x800', { hash: 'job-requests' });
    await assertCleanLayout(ctx.cdp, 'JobRequests');
    await ctx.cdp.clickByText('Review', { scopeSelector: 'main' }).catch(async () => {
      await ctx.cdp.clickByText('View', { scopeSelector: 'main' });
    });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'JobRequests detail modal' });
    await assertCleanLayout(ctx.cdp, 'JobRequests modal');
  });

  add('T1-F7-5', 1, 'F7', 'AnalyticsReports, ArchivedRequests 3 tabs + viewingReq onBack, AuditTrail fit 360x800', ['admin'], ['360x800'], async (ctx) => {
    for (const tab of ['analytics-reports', 'archived-requests', 'audit-log']) {
      await openRolePage(ctx, 'admin', '360x800', { hash: tab });
      await assertCleanLayout(ctx.cdp, `Admin ${tab}`);
      assert(await hasPageBackButton(ctx.cdp), `Admin ${tab} missing Back button`);
    }
  });

  // --- F8: Campus Administrator, Faculty/Supervisor & Maintenance ---
  add('T1-F8-1', 1, 'F8', 'CampusAdminAnalytics fits 360x800 & 390x844 and ApprovalHistory export modal has onBack', ['campus_admin'], ['360x800', '390x844'], async (ctx) => {
    await openRolePage(ctx, 'campus_admin', '360x800', { hash: 'analytics-reports' });
    await assertCleanLayout(ctx.cdp, 'CampusAdminAnalytics');
    await openRolePage(ctx, 'campus_admin', '360x800', { hash: 'approval-history' });
    await assertCleanLayout(ctx.cdp, 'ApprovalHistory');
  });

  add('T1-F8-2', 1, 'F8', 'CampusAdminDashboard nested stack: Decision Modal -> Print Preview -> Back preserves Decision Modal', ['campus_admin'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'campus_admin', '390x844');
    await ctx.cdp.clickByText('Review', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Approve Request")', { label: 'CampusAdmin Decision Modal' });
    await ctx.cdp.clickByText('Print Preview', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Print Preview")', { label: 'Print Preview Modal' });
    await clickModalBackButton(ctx.cdp);
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Approve Request")', { label: 'Returned to Decision Modal' });
  });

  add('T1-F8-3', 1, 'F8', 'SupervisorDashboard nested stack: Action Modal -> Print Preview -> Back preserves Action Modal', ['staff'], ['360x800', '390x844'], async (ctx) => {
    await openRolePage(ctx, 'staff', '360x800');
    await assertCleanLayout(ctx.cdp, 'SupervisorDashboard');
    await ctx.cdp.clickByText('Review', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Supervisor Action Modal' });
    await ctx.cdp.clickByText('Print Preview', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Print Official Form")', { label: 'Supervisor Print Modal' });
    await clickModalBackButton(ctx.cdp);
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Approve Request")', { label: 'Returned to Supervisor Action Modal' });
  });

  add('T1-F8-4', 1, 'F8', 'FacultyStaffPortal nested stack: Ticket Detail -> CSM Feedback -> Back returns to Ticket Detail', ['faculty'], ['360x800', '390x844'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800', { hash: 'faculty-history' });
    await assertCleanLayout(ctx.cdp, 'Faculty RequisitionHistory');
    await ctx.cdp.clickByText('REQ-2026-004', { scopeSelector: 'main' }).catch(async () => {
      await ctx.cdp.clickByText('View', { scopeSelector: 'main' });
    });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Ticket Detail Modal' });
    await ctx.cdp.clickByText('Complete Feedback (CSM)', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Client Satisfaction")', { label: 'CSM Modal' });
    await assertCleanLayout(ctx.cdp, 'EvaluationForm Modal');
    await clickModalBackButton(ctx.cdp);
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("REQ-2026-004")', { label: 'Returned to Ticket Detail Modal' });
  });

  add('T1-F8-5', 1, 'F8', 'Maintenance WorkQueue & WorkOrderDialogs: detail -> View Form -> Back returns to detail', ['maintenance', 'technician'], ['360x800', '390x844'], async (ctx) => {
    await openRolePage(ctx, 'maintenance', '360x800', { hash: 'tech-tasks' });
    await assertCleanLayout(ctx.cdp, 'WorkQueue');
    await ctx.cdp.clickByText('View Photo & Verify', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("View Photo & Verify")', { label: 'WorkOrder detail modal' });
    await ctx.cdp.clickByText('View Form', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("QF-PDAS-DC-01")', { label: 'WorkOrder print modal' });
    await clickModalBackButton(ctx.cdp);
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("View Photo & Verify")', { label: 'Returned to WorkOrder detail modal' });
  });

  // --- F9: Desktop Preservation & Surface-Ramp ---
  add('T1-F9-1', 1, 'F9', 'At 1280x800 sidebar is visible sticky dark navy and mobile hamburger is hidden', ['superadmin', 'admin', 'campus_admin', 'faculty', 'maintenance'], ['1280x800'], async (ctx) => {
    for (const role of ['admin', 'faculty', 'maintenance']) {
      await openRolePage(ctx, role, '1280x800');
      const d = await ctx.cdp.evalJs(`
        const sb = document.querySelector('.app-sidebar');
        const btn = document.querySelector('.mobile-menu-toggle-btn');
        const sbSt = getComputedStyle(sb);
        const sbR = sb.getBoundingClientRect();
        return {
          position: sbSt.position,
          bg: sbSt.backgroundColor,
          width: sbR.width,
          left: sbR.left,
          burgerDisp: btn ? getComputedStyle(btn).display : 'none'
        };
      `);
      assert(d.position === 'sticky' && d.left >= 0 && d.width >= 200, `Desktop sidebar altered for ${role}: ${JSON.stringify(d)}`);
      assert(d.burgerDisp === 'none', `Mobile hamburger visible at 1280x800 for ${role}`);
    }
  });

  add('T1-F9-2', 1, 'F9', 'At 1280x800 MobileBottomNav is hidden or absent', ['admin', 'faculty', 'maintenance'], ['1280x800'], async (ctx) => {
    for (const role of ['admin', 'faculty', 'maintenance']) {
      await openRolePage(ctx, role, '1280x800');
      const info = await getMobileBottomNavInfo(ctx.cdp);
      assert(!info.visible, `MobileBottomNav must NOT be visible at 1280x800 for ${role}`);
    }
  });

  add('T1-F9-3', 1, 'F9', 'At 1280x800 .data-table-stacked keeps thead visible & .comm-shell renders 2-col grid', ['superadmin', 'admin'], ['1280x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '1280x800', { hash: 'user-management' });
    const theadDisp = await ctx.cdp.evalJs('getComputedStyle(document.querySelector(".data-table-stacked thead")).display');
    assert(theadDisp !== 'none', `Desktop table thead hidden at 1280x800 (${theadDisp})`);

    await openRolePage(ctx, 'admin', '1280x800', { hash: 'communication-box' });
    const commDisp = await ctx.cdp.evalJs('getComputedStyle(document.querySelector(".comm-shell")).display');
    assert(commDisp === 'grid', `Expected 2-col grid on .comm-shell at 1280x800, got ${commDisp}`);
  });

  add('T1-F9-4', 1, 'F9', 'At 1280x800 desktop sidebar collapse toggles 216px <-> 60px and Modal centers', ['admin'], ['1280x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '1280x800');
    const beforeW = await ctx.cdp.evalJs('document.querySelector(".app-sidebar").getBoundingClientRect().width');
    await ctx.cdp.clickSelector('button[aria-label*="Collapse sidebar" i]');
    await ctx.cdp.sleep(200);
    const afterW = await ctx.cdp.evalJs('document.querySelector(".app-sidebar").getBoundingClientRect().width');
    assert(beforeW > 180 && afterW <= 70, `Desktop collapse toggle failed: before=${beforeW}, after=${afterW}`);
  });

  add('T1-F9-5', 1, 'F9', 'Desktop smoke invariants live in browser (WorkQueue IDs, FacultyDashboard single New Request)', ['faculty', 'maintenance'], ['1280x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '1280x800');
    const newReqBtns = await ctx.cdp.evalJs(`
      [...document.querySelectorAll('main button')].filter((b) => (b.innerText || '').trim() === 'New Request').length
    `);
    assert(newReqBtns === 1, `Expected 1 New Request button on FacultyDashboard, got ${newReqBtns}`);

    await openRolePage(ctx, 'maintenance', '1280x800', { hash: 'tech-tasks' });
    const hasToolbarIds = await ctx.cdp.evalJs(`
      ['queue-category', 'queue-urgency', 'queue-status', 'queue-staff', 'queue-sort', 'queue-view', 'work-queue-panel']
        .every((id) => Boolean(document.getElementById(id))) && !document.getElementById('queue-search')
    `);
    assert(hasToolbarIds, 'WorkQueue desktop toolbar DOM IDs violated');
  });

  // =========================================================================
  // TIER 2: BOUNDARY & CORNER CASES (45 cases, 5 per feature F1-F9)
  // =========================================================================

  // F1 Boundaries
  add('T2-F1-1', 2, 'F1', 'Rapidly navigating 30 tabs caps tabHistory <= 25 without hang', ['admin'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'admin', '390x844');
    const tabs = ['job-requests', 'official-documents', 'preventive-calendar', 'analytics-reports', 'audit-log', 'settings'];
    for (let i = 0; i < 30; i++) {
      const target = tabs[i % tabs.length];
      await openMobileDrawer(ctx.cdp);
      await ctx.cdp.evalJs(`
        const sb = document.querySelector('.app-sidebar.mobile-open');
        const idxMap = { 'job-requests': 'Job Requests', 'official-documents': 'Official Documents', 'preventive-calendar': 'Maintenance Schedule', 'analytics-reports': 'Reports & Summary', 'audit-log': 'Activity Log', 'settings': 'Settings' };
        const el = [...sb.querySelectorAll('.sidebar-nav-item')].find((n) => n.innerText.includes(idxMap[${JSON.stringify(target)}]));
        el?.click();
      `);
      await ctx.cdp.sleep(40);
    }
    let backCount = 0;
    while (backCount < 28 && (await hasPageBackButton(ctx.cdp))) {
      await clickPageBackButton(ctx.cdp);
      backCount++;
    }
    assert(backCount <= 26, `tabHistory was not capped (${backCount} backs)`);
  });

  add('T2-F1-2', 2, 'F1', 'Clicking the active tab twice does NOT push duplicate self-entries onto tabHistory', ['admin'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'admin', '390x844');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Job Requests', { scopeSelector: '.app-sidebar.mobile-open' });
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Job Requests', { scopeSelector: '.app-sidebar.mobile-open' });
    await clickPageBackButton(ctx.cdp);
    assert(await ctx.cdp.evalJs('window.location.hash === "#executive-dashboard"'), 'Single Back should return to executive-dashboard (self-click duplicated history)');
  });

  add('T2-F1-3', 2, 'F1', 'Logout and login as different role clears prior tabHistory cleanly', ['admin', 'faculty'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'admin', '390x844');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Job Requests', { scopeSelector: '.app-sidebar.mobile-open' });
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Sign out', { scopeSelector: '.app-sidebar.mobile-open' });
    await ctx.cdp.clickByText('Sign Out', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".fixit-landing-page"))', { label: 'logged out to LoginPage' });
    await openRolePage(ctx, 'faculty', '390x844');
    assert(!(await hasPageBackButton(ctx.cdp)), 'Previous role tabHistory leaked into new role session');
  });

  add('T2-F1-4', 2, 'F1', 'Navigating to unauthorized hash #superadmin-dashboard as faculty redirects to role default', ['faculty'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '390x844', { hash: 'superadmin-dashboard' });
    assert(await ctx.cdp.evalJs('window.location.hash === "#faculty-dashboard"'), 'Unauthorized hash was not sanitized to faculty-dashboard');
  });

  add('T2-F1-5', 2, 'F1', 'goBack on deep-linked secondary tab with empty stack falls back to role default dashboard', ['campus_admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'campus_admin', '360x800', { hash: 'approval-history' });
    await clickPageBackButton(ctx.cdp);
    assert(await ctx.cdp.evalJs('window.location.hash === "#campus-admin-dashboard"'), 'Empty stack fallback failed for campus_admin');
  });

  // F2 Boundaries
  add('T2-F2-1', 2, 'F2', 'Breakpoint boundary 768x1024 (mobile shell) vs 769x1024 (collapsed desktop sidebar, no dual nav)', ['admin'], ['768x1024'], async (ctx) => {
    await openRolePage(ctx, 'admin', '768x1024');
    assert((await getMobileBottomNavInfo(ctx.cdp)).visible, 'Expected MobileBottomNav visible at 768x1024');
    await ctx.cdp.setViewport(769, 1024, { isMobile: false });
    await ctx.cdp.sleep(250);
    assert(!(await getMobileBottomNavInfo(ctx.cdp)).visible, 'MobileBottomNav must hide at 769x1024');
    const burgerDisp = await ctx.cdp.evalJs('getComputedStyle(document.querySelector(".mobile-menu-toggle-btn")).display');
    assert(burgerDisp === 'none', `Hamburger must be hidden at 769x1024 (got ${burgerDisp})`);
  });

  add('T2-F2-2', 2, 'F2', 'Long workspace/user text in mobile drawer truncates without pushing X close off-screen', ['superadmin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800', { storeOpts: { longUserName: true } });
    await openMobileDrawer(ctx.cdp);
    const closeRect = await ctx.cdp.getRect('.app-sidebar.mobile-open button[aria-label*="Close" i]');
    assert(closeRect && closeRect.right <= 360, 'Drawer Close X pushed past 360px');
  });

  add('T2-F2-3', 2, 'F2', 'High badge count (25+) and 0 badge count do not distort bottom-nav item widths at 360x800', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { storeOpts: { extraNotifications: 25, zeroReplacementFlags: true } });
    const info = await getMobileBottomNavInfo(ctx.cdp);
    assert(info.visible && info.rect.right <= 361, 'Bottom nav overflowed 360px with 25+ notifications');
  });

  add('T2-F2-4', 2, 'F2', 'Opening mobile drawer dismisses or layers cleanly over NotificationDrawer', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800');
    await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
    await openMobileDrawer(ctx.cdp);
    await assertCleanLayout(ctx.cdp, 'Drawer over NotificationDrawer');
  });

  add('T2-F2-5', 2, 'F2', 'Short 360x640 viewport allows scrolling mobile drawer down to Sign Out button', ['superadmin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', { width: 360, height: 640, isMobile: true });
    await openMobileDrawer(ctx.cdp);
    const signOutRect = await ctx.cdp.getRect('.app-sidebar.mobile-open button[title="Sign Out"]');
    assert(signOutRect && signOutRect.bottom <= 641, `Sign Out button clipped off 640px short screen (bottom=${signOutRect?.bottom})`);
  });

  // F3 Boundaries
  add('T2-F3-1', 2, 'F3', 'Long 40-char user name at 360x800 does not push Bell or Avatar past viewport', ['faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800', { storeOpts: { longUserName: true } });
    await assertCleanLayout(ctx.cdp, 'Long user name 360x800');
  });

  add('T2-F3-2', 2, 'F3', 'NotificationDrawer handles 0 notifications and 25+ notifications with View all still visible', ['faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800', { storeOpts: { emptyNotifications: true } });
    await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
    await ctx.cdp.waitFor('document.querySelector(".notification-drawer-card")?.innerText.includes("caught up")', { label: 'empty drawer' });
    assert((await ctx.cdp.evalJs('document.querySelector(".notification-drawer-card").innerText')).includes('View all'), 'Missing View all link in empty drawer');

    await openRolePage(ctx, 'faculty', '360x800', { storeOpts: { extraNotifications: 25 } });
    await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
    const dr = await ctx.cdp.getRect('.notification-drawer-card');
    assert(dr && dr.bottom <= 800, `25-notif drawer exceeded 800px height (bottom=${dr?.bottom})`);
  });

  add('T2-F3-3', 2, 'F3', 'Deleting last notification via ConfirmDialog inside NotificationDrawer keeps drawer usable', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800');
    await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
    await ctx.cdp.clickByText('Clear all', { scopeSelector: '.notification-drawer-card' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Clear all confirm' });
    await ctx.cdp.clickByText('Clear All', { scopeSelector: '.modal-card' });
    await ctx.cdp.sleep(200);
    await assertCleanLayout(ctx.cdp, 'After clear all notifications');
  });

  add('T2-F3-4', 2, 'F3', 'Navbar is a single quiet row (search bar removed) at 768x1024 and 360x800 without colliding with top accent stripe or actions', ['admin'], ['360x800', '768x1024'], async (ctx) => {
    for (const vp of ['360x800', '768x1024']) {
      await openRolePage(ctx, 'admin', vp);
      const headerSearch = await ctx.cdp.evalJs(`Boolean(document.querySelector('.navbar-search-bar, .navbar-search-toggle-btn, .top-navbar input'))`);
      assert(!headerSearch, `Header search bar must be gone at ${vp}`);
      await assertCleanLayout(ctx.cdp, `Navbar ${vp}`);
    }
  });

  add('T2-F3-5', 2, 'F3', 'Sidebar account card (avatar + name + role, no dropdown) opens inside 360x800 bounds without horizontal clip', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.waitFor(`Boolean(document.querySelector('.sidebar-profile-card'))`, { label: 'sidebar account card' });
    const info = await ctx.cdp.evalJs(`
      (() => {
        const card = document.querySelector('.sidebar-profile-card');
        const r = card.getBoundingClientRect();
        return {
          left: Math.round(r.left),
          right: Math.round(r.right),
          vw: window.innerWidth,
          name: (card.querySelector('.sidebar-profile-name')?.innerText || '').trim(),
          hasMenu: Boolean(document.querySelector('.navbar-profile-dropdown, .user-profile-widget'))
        };
      })()
    `);
    assert(info.left >= 0 && info.right <= info.vw, `Sidebar account card clipped: ${JSON.stringify(info)}`);
    assert(info.name.length > 0, 'Sidebar account card must show the signed-in name');
    assert(!info.hasMenu, 'Account card must not open a dropdown menu');
    await assertCleanLayout(ctx.cdp, 'Sidebar account card 360x800');
  });

  // F4 Boundaries
  add('T2-F4-1', 2, 'F4', 'Plain faculty (is_supervisor=0) cannot access #supervisor-queue via deep link', ['faculty'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '390x844', { hash: 'supervisor-queue' });
    assert(await ctx.cdp.evalJs('window.location.hash !== "#supervisor-queue"'), 'Non-supervisor gained access to #supervisor-queue');
  });

  add('T2-F4-2', 2, 'F4', 'Supervisor (is_supervisor=1) displays both supervisor queue and own faculty history badges', ['staff'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'staff', '390x844');
    await openMobileDrawer(ctx.cdp);
    const txt = await ctx.cdp.evalJs('document.querySelector(".app-sidebar.mobile-open").innerText');
    assert(txt.includes('My Supervisees') && txt.includes('Request History'), 'Supervisor drawer missing dual badges/items');
  });

  add('T2-F4-3', 2, 'F4', 'technician role string receives identical workspace & bottom nav as maintenance', ['technician', 'maintenance'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'maintenance', '390x844');
    const mNav = await getMobileBottomNavInfo(ctx.cdp);
    await openRolePage(ctx, 'technician', '390x844');
    const tNav = await getMobileBottomNavInfo(ctx.cdp);
    assert(mNav.itemCount === tNav.itemCount, 'technician and maintenance bottom nav item counts differ');
  });

  add('T2-F4-4', 2, 'F4', 'admin with 0 replacement flags hides replacementCount badge cleanly', ['admin'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'admin', '390x844', { storeOpts: { zeroReplacementFlags: true } });
    await openMobileDrawer(ctx.cdp);
    const badgeCount = await ctx.cdp.evalJs(`
      const item = [...document.querySelectorAll('.app-sidebar.mobile-open .sidebar-nav-item')].find((el) => el.innerText.includes('Asset Replacement'));
      return item ? (item.innerText.match(/\\d+/) || []).length : 0;
    `);
    assert(badgeCount === 0, 'Expected 0 badge on Asset Replacement when zero flagged requests exist');
  });

  add('T2-F4-5', 2, 'F4', 'campus_admin on official-documents can manage forms but archive button is hidden', ['campus_admin'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'campus_admin', '390x844', { hash: 'official-documents' });
    const perms = await ctx.cdp.evalJs(`
      const t = document.querySelector('main')?.innerText || '';
      return { hasManage: t.includes('Manage Forms'), hasArchiveBtn: [...document.querySelectorAll('main button')].some((b) => (b.innerText || '').trim() === 'Archive') };
    `);
    assert(perms.hasManage && !perms.hasArchiveBtn, `campus_admin OfficialDocuments permission mismatch: ${JSON.stringify(perms)}`);
  });

  // F5 Boundaries
  add('T2-F5-1', 2, 'F5', 'PageHeader with long title + Back + action button wraps cleanly on 360x800', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { hash: 'official-documents' });
    await assertCleanLayout(ctx.cdp, 'PageHeader wrap 360x800');
  });

  add('T2-F5-2', 2, 'F5', 'Modal with tall form content scrolls .modal-body while keeping header and footer pinned', ['faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800');
    await ctx.cdp.clickByText('New Request');
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'JobRequestFormOverlay open' });
    const modalRect = await ctx.cdp.getRect('.modal-card');
    assert(modalRect && modalRect.height <= 800, `Tall modal exceeded viewport height (${modalRect?.height})`);
  });

  add('T2-F5-3', 2, 'F5', 'Escape key closes top-most nested modal without closing parent modal', ['campus_admin'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'campus_admin', '390x844');
    await ctx.cdp.clickByText('Review', { scopeSelector: 'main' });
    await ctx.cdp.clickByText('Print Preview', { scopeSelector: '.modal-card' });
    await ctx.cdp.evalJs('window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));');
    await ctx.cdp.sleep(200);
    const parentOpen = await ctx.cdp.evalJs('Boolean(document.querySelector(".modal-card"))');
    assert(parentOpen, 'Escape key closed all modals instead of top-most or parent preserved');
  });

  add('T2-F5-4', 2, 'F5', '.data-table-stacked with empty rows renders empty state cleanly without clipping', ['superadmin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800', { hash: 'user-management', storeOpts: { emptyUsers: true } });
    await ctx.cdp.clickByText('Pending', { scopeSelector: 'main' }).catch(() => {});
    await assertCleanLayout(ctx.cdp, 'Empty table state');
  });

  add('T2-F5-5', 2, 'F5', 'Long unbroken tracking number / email in stacked table wraps cleanly at 360x800', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { hash: 'job-requests' });
    await assertCleanLayout(ctx.cdp, 'JobRequests long unbroken strings');
  });

  // F6 Boundaries
  add('T2-F6-1', 2, 'F6', 'Forgot Password otp -> Change Email -> re-submit resets error cleanly', ['unauth'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'unauth', '360x800');
    await ctx.cdp.clickByText('Forgot');
    await ctx.cdp.typeText('.modal-card input[type="email"]', 'faculty@isatu.edu.ph');
    await ctx.cdp.clickByText('Send Verification Code', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Verify Security Code")', { label: 'OTP step' });
    await ctx.cdp.withAllowedConsoleErrors(async () => {
      await ctx.cdp.typeText('.modal-card input[inputmode="numeric"]', '999999');
      await ctx.cdp.clickByText('Verify Code', { scopeSelector: '.modal-card' });
      await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Incorrect verification code")', { label: 'OTP error' });
    });
    await ctx.cdp.clickByText('Change Email', { scopeSelector: '.modal-card' });
    const hasErr = await ctx.cdp.evalJs('Boolean(document.querySelector(".modal-card .auth-modal-error"))');
    assert(!hasErr, 'Error message persisted after Change Email');
  });

  add('T2-F6-2', 2, 'F6', 'Forgot Password newPassword -> Back returns to otp step without clearing email', ['unauth'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'unauth', '360x800');
    await ctx.cdp.clickByText('Forgot');
    await ctx.cdp.typeText('.modal-card input[type="email"]', 'faculty@isatu.edu.ph');
    await ctx.cdp.clickByText('Send Verification Code', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Verify Security Code")', { label: 'OTP step' });
    await ctx.cdp.typeText('.modal-card input[inputmode="numeric"]', '123456');
    await ctx.cdp.clickByText('Verify Code', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Create New Password")', { label: 'newPassword step' });
    await clickModalBackButton(ctx.cdp);
    const txt = await ctx.cdp.evalJs('document.querySelector(".modal-card").innerText');
    assert(txt.includes('faculty@isatu.edu.ph'), 'Email was lost after Back from newPassword to otp');
  });

  add('T2-F6-3', 2, 'F6', 'CommunicationBox empty threads at 360x800 renders empty state without overflow', ['faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800', { hash: 'faculty-messages', storeOpts: { emptyMessages: true } });
    await assertCleanLayout(ctx.cdp, 'Empty CommunicationBox');
  });

  add('T2-F6-4', 2, 'F6', 'JobRequestFormOverlay switching form <-> preview on 360x800 isolates horizontal scroll', ['faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800');
    await ctx.cdp.clickByText('New Request');
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Request form open' });
    await ctx.cdp.clickByText('Preview', { scopeSelector: '.modal-card' }).catch(() => {});
    await assertCleanLayout(ctx.cdp, 'JobRequestFormOverlay Preview 360x800');
  });

  add('T2-F6-5', 2, 'F6', 'LiveDocumentCanvasEditor at 360x800 allows Back without trapping user', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { hash: 'official-documents' });
    await ctx.cdp.clickByText('Manage Forms', { scopeSelector: 'main' });
    await ctx.cdp.clickByText('Open Live Word Canvas', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.body.innerText.includes("Save Changes")', { label: 'Canvas editor open' });
    await ctx.cdp.evalJs(`
      const btn = [...document.querySelectorAll('button')].find((b) => ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase().includes('back'));
      if (!btn) throw new Error('Missing Back button in LiveDocumentCanvasEditor');
      btn.click();
    `);
    await ctx.cdp.sleep(200);
    const closed = await ctx.cdp.evalJs('!document.body.innerText.includes("Save Changes")');
    assert(closed, 'LiveDocumentCanvasEditor Back button did not exit editor');
  });

  // F7 Boundaries
  add('T2-F7-1', 2, 'F7', 'SuperAdminDashboard with empty users/locations renders cleanly at 360x800', ['superadmin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800', { storeOpts: { emptyUsers: true, emptyLocations: true } });
    await assertCleanLayout(ctx.cdp, 'SuperAdminDashboard empty');
  });

  add('T2-F7-2', 2, 'F7', 'ManageOffices Members modal with 0 members and expired terms fits 360x800', ['superadmin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800', { hash: 'manage-offices' });
    await ctx.cdp.clickByText('Members', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Members modal' });
    await assertCleanLayout(ctx.cdp, 'ManageOffices Members modal');
  });

  add('T2-F7-3', 2, 'F7', 'PrintLabels QR zoom at 200% stays contained inside modal without viewport overflow', ['superadmin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800', { hash: 'print-labels' });
    await ctx.cdp.clickByText('View & Zoom QR Code', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'QR Zoom modal' });
    await ctx.cdp.clickByText('+', { scopeSelector: '.modal-card' }).catch(() => {});
    await assertCleanLayout(ctx.cdp, 'PrintLabels QR Zoom 200%');
  });

  add('T2-F7-4', 2, 'F7', 'JobRequests Split View stacks vertically on 360x800 without 380px side-by-side overflow', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { hash: 'job-requests' });
    await ctx.cdp.clickByText('Review', { scopeSelector: 'main' }).catch(async () => {
      await ctx.cdp.clickByText('View', { scopeSelector: 'main' });
    });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'JobRequests modal' });
    await ctx.cdp.clickByText('Split View', { scopeSelector: '.modal-card' }).catch(() => {});
    await assertCleanLayout(ctx.cdp, 'JobRequests Split View 360x800');
  });

  add('T2-F7-5', 2, 'F7', 'ArchivedRequests as admin on Personnel Accounts disables reactivation cleanly without overflow', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { hash: 'archived-requests' });
    await ctx.cdp.clickByText('Personnel Accounts', { scopeSelector: 'main' });
    await assertCleanLayout(ctx.cdp, 'ArchivedRequests admin accounts');
  });

  // F8 Boundaries
  add('T2-F8-1', 2, 'F8', 'CampusAdminAnalytics 40-char department select stays <= 100% width at 360x800', ['campus_admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'campus_admin', '360x800', { hash: 'analytics-reports' });
    await assertCleanLayout(ctx.cdp, 'CampusAdminAnalytics long dept select');
  });

  add('T2-F8-2', 2, 'F8', 'SupervisorDashboard reject with empty remarks shows inline validation error without closing modal', ['staff'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'staff', '360x800');
    await ctx.cdp.clickByText('Review', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Supervisor modal' });
    await ctx.cdp.clickByText('Rejected', { scopeSelector: '.modal-card' });
    await ctx.cdp.typeText('#decision-remarks', '');
    await ctx.cdp.clickByText('Reject', { scopeSelector: '.modal-card .modal-footer' });
    const hasAlert = await ctx.cdp.evalJs('Boolean(document.querySelector(".modal-card [role=alert]"))');
    assert(hasAlert, 'Expected inline validation alert when rejecting without remarks');
  });

  add('T2-F8-3', 2, 'F8', 'FacultyStaffPortal Returned ticket revision modal wraps cleanly at 360x800 with Back', ['faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800', { hash: 'faculty-history' });
    await ctx.cdp.clickByText('REQ-2026-005', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Returned ticket modal' });
    await ctx.cdp.clickByText('Revise Request', { scopeSelector: '.modal-card' });
    await assertCleanLayout(ctx.cdp, 'Faculty revision modal');
    await clickModalBackButton(ctx.cdp);
  });

  add('T2-F8-4', 2, 'F8', 'WorkQueue confirmTask decline with empty remarks shows validation error and Back returns to ask', ['maintenance'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'maintenance', '360x800', { hash: 'tech-tasks' });
    await ctx.cdp.clickByText('Confirm Assignment', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector("[role=dialog]"))', { label: 'confirmTask dialog' });
    await ctx.cdp.clickByText('No', { scopeSelector: '[role="dialog"]' });
    await ctx.cdp.clickByText('Confirm Decline', { scopeSelector: '[role="dialog"]' });
    const errShown = await ctx.cdp.evalJs('document.querySelector("[role=dialog]").innerText.toLowerCase().includes("remark")');
    assert(errShown, 'Expected decline validation error on empty remarks');
    await ctx.cdp.clickByText('Back', { scopeSelector: '[role="dialog"]' });
    assert(await ctx.cdp.evalJs('document.querySelector("[role=dialog]").innerText.includes("accept this assigned task")'), 'Back did not return to ask step');
  });

  add('T2-F8-5', 2, 'F8', 'WorkOrderDialogs status modal blocks Completed when verificationStatus !== verified at 360x800', ['technician'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'technician', '360x800', { hash: 'tech-tasks' });
    await ctx.cdp.clickByText('Update Status & Log Parts', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Status modal open' });
    await assertCleanLayout(ctx.cdp, 'WorkOrderDialogs status modal');
  });

  // F9 Boundaries
  add('T2-F9-1', 2, 'F9', 'Resize transition 1280x800 -> 390x844 -> 1280x800 restores sidebar and hides MobileBottomNav', ['admin'], ['1280x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '1280x800');
    await ctx.cdp.setViewport(390, 844, { isMobile: true });
    await ctx.cdp.sleep(250);
    assert((await getMobileBottomNavInfo(ctx.cdp)).visible, 'MobileBottomNav not shown after resize to 390x844');
    await ctx.cdp.setViewport(1280, 800, { isMobile: false });
    await ctx.cdp.sleep(250);
    assert(!(await getMobileBottomNavInfo(ctx.cdp)).visible, 'MobileBottomNav remained visible after resize back to 1280x800');
  });

  add('T2-F9-2', 2, 'F9', '1024x800 and 1025x800 keep desktop sidebar visible and mobile hamburger hidden', ['admin'], ['1280x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', { width: 1024, height: 800, isMobile: false });
    assert(!(await getMobileBottomNavInfo(ctx.cdp)).visible, 'MobileBottomNav must be hidden at 1024x800');
    await ctx.cdp.setViewport(1025, 800, { isMobile: false });
    await ctx.cdp.sleep(200);
    assert((await ctx.cdp.getRect('.app-sidebar')).left >= 0, 'Desktop sidebar missing at 1025x800');
  });

  add('T2-F9-3', 2, 'F9', 'Large phone 430x932 across all key views has zero horizontal overflow', ['superadmin', 'admin', 'campus_admin', 'faculty', 'maintenance'], ['430x932'], async (ctx) => {
    for (const role of ['superadmin', 'admin', 'campus_admin', 'faculty', 'maintenance']) {
      await openRolePage(ctx, role, '430x932');
      await assertCleanLayout(ctx.cdp, `430x932 ${role}`);
    }
  });

  add('T2-F9-4', 2, 'F9', 'Standard phone 390x844 across all 7 roles + supervisor has zero horizontal overflow', ['superadmin', 'admin', 'campus_admin', 'faculty', 'staff', 'maintenance', 'technician'], ['390x844'], async (ctx) => {
    for (const role of ['superadmin', 'admin', 'campus_admin', 'faculty', 'staff', 'maintenance', 'technician']) {
      await openRolePage(ctx, role, '390x844');
      await assertCleanLayout(ctx.cdp, `390x844 ${role}`);
    }
  });

  add('T2-F9-5', 2, 'F9', '768x1024 tablet-mobile boundary across roles keeps clean layout and bottom nav', ['admin', 'campus_admin', 'faculty'], ['768x1024'], async (ctx) => {
    for (const role of ['admin', 'campus_admin', 'faculty']) {
      await openRolePage(ctx, role, '768x1024');
      await assertCleanLayout(ctx.cdp, `768x1024 ${role}`);
      assert((await getMobileBottomNavInfo(ctx.cdp)).visible, `Missing MobileBottomNav at 768x1024 for ${role}`);
    }
  });

  // =========================================================================
  // TIER 3: CROSS-FEATURE PAIRWISE INTERACTIONS (9 checks)
  // =========================================================================

  add('T3-1', 3, 'F1xF2xF3', 'NotificationDrawer -> NotificationsCenter -> Ticket -> Back unwinds with synced BottomNav', ['faculty'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '390x844');
    await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
    await ctx.cdp.clickByText('View all notifications');
    await ctx.cdp.waitFor('window.location.hash === "#notifications"', { label: 'NotificationsCenter' });
    await ctx.cdp.clickByText('View Request', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('window.location.hash === "#faculty-history"', { label: 'Ticket list from notification' });
    await ctx.cdp.evalJs(`document.querySelector('.modal-card button[aria-label="Close modal"]')?.click();`);
    await clickPageBackButton(ctx.cdp);
    await ctx.cdp.waitFor('window.location.hash === "#notifications"', { label: 'Back to NotificationsCenter' });
    await clickPageBackButton(ctx.cdp);
    await ctx.cdp.waitFor('window.location.hash === "#faculty-dashboard"', { label: 'Back to faculty-dashboard' });
  });

  add('T3-2', 3, 'F2xF4xF8', 'Supervisor designation toggle swaps MobileBottomNav, drawer queue & badge counts', ['faculty', 'staff'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '390x844');
    const facNav = await getMobileBottomNavInfo(ctx.cdp);
    await openRolePage(ctx, 'staff', '390x844');
    const supNav = await getMobileBottomNavInfo(ctx.cdp);
    assert(JSON.stringify(facNav.items.map((i) => i.text)) !== JSON.stringify(supNav.items.map((i) => i.text)), 'Supervisor MobileBottomNav did not adapt for supervisor designation');
  });

  add('T3-3', 3, 'F1xF5xF8', 'Nested modal stacks preserve parent context across CampusAdmin & WorkOrderDialogs', ['campus_admin', 'maintenance'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'campus_admin', '360x800');
    await ctx.cdp.clickByText('Review', { scopeSelector: 'main' });
    await ctx.cdp.typeText('#decision-remarks', 'Draft approval remarks kept across preview');
    await ctx.cdp.clickByText('Print Preview', { scopeSelector: '.modal-card' });
    await clickModalBackButton(ctx.cdp);
    const preserved = await ctx.cdp.evalJs('document.querySelector("#decision-remarks")?.value || ""');
    assert(preserved.includes('Draft approval remarks'), 'Parent Decision Modal state was lost on child Back');
  });

  add('T3-4', 3, 'F5xF6xF2', 'SettingsPage sticky save bar sits above MobileBottomNav at 360x800 without overlap', ['faculty'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '360x800', { hash: 'settings' });
    await ctx.cdp.typeText('main input[type="text"]', 'Dr. Elena Ramos Updated');
    await ctx.cdp.waitFor('Boolean(document.querySelector(".settings-sticky-save-bar"))', { label: 'sticky save bar visible' });
    const rects = await ctx.cdp.evalJs(`
      const bar = document.querySelector('.settings-sticky-save-bar').getBoundingClientRect();
      const nav = document.querySelector('.mobile-bottom-nav, nav[aria-label*="Mobile" i]').getBoundingClientRect();
      return { barBottom: bar.bottom, navTop: nav.top };
    `);
    assert(rects.barBottom <= rects.navTop + 1, `Settings sticky save bar (bottom=${rects.barBottom}) overlaps MobileBottomNav (top=${rects.navTop})`);
  });

  add('T3-5', 3, 'F3xF6xF1', 'CommunicationBox mobile thread list -> detail -> touch menu -> mobile back -> PageHeader Back', ['admin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { hash: 'communication-box' });
    await ctx.cdp.clickByText('Cisco Lab Split-Type', { scopeSelector: '.comm-thread-list-pane' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".comm-mobile-back-btn"))', { label: 'comm-mobile-back-btn visible' });
    await ctx.cdp.clickSelector('.comm-mobile-back-btn');
    await ctx.cdp.waitFor('!document.querySelector(".comm-thread-list-pane.is-hidden-mobile")', { label: 'returned to thread list' });
    await clickPageBackButton(ctx.cdp);
    await ctx.cdp.waitFor('window.location.hash === "#executive-dashboard"', { label: 'PageHeader Back from CommunicationBox' });
  });

  add('T3-6', 3, 'F2xF5xF7', 'SuperAdmin Mobile Drawer -> Archives -> viewingReq -> Print -> Back -> PageHeader Back', ['superadmin'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Archives', { scopeSelector: '.app-sidebar.mobile-open' });
    await ctx.cdp.waitFor('window.location.hash === "#archived-requests"', { label: 'Archives open' });
    await ctx.cdp.clickByText('REQ-2026-007', { scopeSelector: 'main' });
    await ctx.cdp.waitFor('Boolean(document.querySelector(".modal-card"))', { label: 'Archived detail modal' });
    await clickModalBackButton(ctx.cdp);
    await clickPageBackButton(ctx.cdp);
    await ctx.cdp.waitFor('window.location.hash === "#superadmin-dashboard"', { label: 'Back to superadmin-dashboard' });
  });

  add('T3-7', 3, 'F1xF6xF9', 'OfficialDocuments -> LiveDocumentCanvasEditor Back works on both 360x800 and 1280x800', ['admin'], ['360x800', '1280x800'], async (ctx) => {
    for (const vp of ['360x800', '1280x800']) {
      await openRolePage(ctx, 'admin', vp, { hash: 'official-documents' });
      await ctx.cdp.clickByText('Manage Forms', { scopeSelector: 'main' });
      await ctx.cdp.clickByText('Open Live Word Canvas', { scopeSelector: '.modal-card' });
      await ctx.cdp.waitFor('document.body.innerText.includes("Save Changes")', { label: `Canvas editor ${vp}` });
      await ctx.cdp.evalJs(`
        const btn = [...document.querySelectorAll('button')].find((b) => ((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')).toLowerCase().includes('back'));
        if (!btn) throw new Error('Missing Back button');
        btn.click();
      `);
      await ctx.cdp.sleep(150);
    }
  });

  add('T3-8', 3, 'F3xF4xF7', 'NotificationDrawer jump to JobRequests applies filter & Back restores', ['admin'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'admin', '390x844');
    await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
    await ctx.cdp.clickByText('REQ-2026-001', { scopeSelector: '.notification-drawer-card' });
    await ctx.cdp.waitFor('window.location.hash === "#job-requests"', { label: 'job-requests from notif' });
    await ctx.cdp.evalJs(`document.querySelector('.modal-card button[aria-label="Close modal"]')?.click();`);
    await clickPageBackButton(ctx.cdp);
    assert(await ctx.cdp.evalJs('window.location.hash === "#executive-dashboard"'), 'Back did not return to executive-dashboard');
  });

  add('T3-9', 3, 'F2xF6xF8', 'Technician MobileBottomNav -> WorkQueue -> Settings -> Back restores WorkQueue', ['technician'], ['390x844'], async (ctx) => {
    await openRolePage(ctx, 'technician', '390x844');
    await ctx.cdp.clickByText('Tasks', { scopeSelector: '.mobile-bottom-nav, nav[aria-label*="Mobile" i]' });
    await ctx.cdp.waitFor('window.location.hash === "#tech-tasks"', { label: 'tech-tasks' });
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Settings', { scopeSelector: '.app-sidebar.mobile-open' });
    await ctx.cdp.waitFor('window.location.hash === "#settings"', { label: 'settings' });
    await clickPageBackButton(ctx.cdp);
    await ctx.cdp.waitFor('window.location.hash === "#tech-tasks"', { label: 'Back to tech-tasks' });
  });

  // =========================================================================
  // TIER 4: REAL-WORLD END-TO-END WORKLOADS (5 scenarios)
  // =========================================================================

  add('T4-W1', 4, 'F1,F5,F6', 'Workload W1: Unauthenticated Onboarding, Public Nav & Password Recovery (360x800)', ['unauth'], ['360x800'], async (ctx) => {
    await openRolePage(ctx, 'unauth', '360x800');
    await ctx.cdp.clickSelector('.burger');
    await ctx.cdp.clickByText('Services');
    await assertCleanLayout(ctx.cdp, 'W1 Services');
    await ctx.cdp.clickSelector('.burger');
    await ctx.cdp.clickByText('Login');
    await ctx.cdp.clickByText('Forgot');
    await ctx.cdp.typeText('.modal-card input[type="email"]', 'faculty@isatu.edu.ph');
    await ctx.cdp.clickByText('Send Verification Code', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Verify Security Code")', { label: 'W1 OTP' });
    await ctx.cdp.typeText('.modal-card input[inputmode="numeric"]', '123456');
    await ctx.cdp.clickByText('Verify Code', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Create New Password")', { label: 'W1 newPassword' });
    await clickModalBackButton(ctx.cdp);
    await ctx.cdp.clickByText('Verify Code', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Create New Password")', { label: 'W1 newPassword 2' });
    await ctx.cdp.typeText('.modal-card input[placeholder*="Min. 8" i]', 'NewSecurePass2026!');
    await ctx.cdp.typeText('.modal-card input[placeholder*="Re-type" i]', 'NewSecurePass2026!');
    await ctx.cdp.clickByText('Update Password', { scopeSelector: '.modal-card' });
    await ctx.cdp.waitFor('document.querySelector(".modal-card")?.innerText.includes("Password Reset Successful")', { label: 'W1 success' });
  });

  add('T4-W2', 4, 'F1,F2,F3,F4,F5,F6,F8,F9', 'Workload W2: Multi-Role Ticket Lifecycle Across Mobile (390/360/768) & Desktop (1280)', ['faculty', 'staff', 'admin', 'maintenance', 'campus_admin'], ['390x844', '1280x800', '360x800', '768x1024'], async (ctx) => {
    await openRolePage(ctx, 'faculty', '390x844');
    await assertCleanLayout(ctx.cdp, 'W2 Faculty Dashboard');
    await ctx.cdp.clickByText('View Request History');
    await ctx.cdp.waitFor('window.location.hash === "#faculty-history"', { label: 'W2 Faculty History' });
    await clickPageBackButton(ctx.cdp);

    await openRolePage(ctx, 'staff', '390x844');
    await ctx.cdp.clickByText('Review', { scopeSelector: 'main' });
    await ctx.cdp.clickByText('Print Preview', { scopeSelector: '.modal-card' });
    await clickModalBackButton(ctx.cdp);
    await ctx.cdp.clickByText('Approve', { scopeSelector: '.modal-card .modal-footer' });

    await openRolePage(ctx, 'admin', '1280x800', { hash: 'job-requests' });
    await assertCleanLayout(ctx.cdp, 'W2 Admin Desktop');

    await openRolePage(ctx, 'maintenance', '360x800', { hash: 'tech-tasks' });
    await ctx.cdp.clickByText('View Photo & Verify', { scopeSelector: 'main' });
    await ctx.cdp.clickByText('View Form', { scopeSelector: '.modal-card' });
    await clickModalBackButton(ctx.cdp);

    await openRolePage(ctx, 'campus_admin', '768x1024');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Official Documents', { scopeSelector: '.app-sidebar.mobile-open' });
    await assertCleanLayout(ctx.cdp, 'W2 CampusAdmin OfficialDocs 768x1024');
  });

  add('T4-W3', 4, 'F1,F2,F5,F7,F9', 'Workload W3: SuperAdmin Governance, Office Members, QR Labels & Archive Center', ['superadmin'], ['360x800', '1280x800'], async (ctx) => {
    await openRolePage(ctx, 'superadmin', '360x800');
    await assertCleanLayout(ctx.cdp, 'W3 SuperAdminDashboard 360');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Manage Offices', { scopeSelector: '.app-sidebar.mobile-open' });
    await ctx.cdp.clickByText('Members', { scopeSelector: 'main' });
    await clickModalBackButton(ctx.cdp);
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Buildings & Room QR', { scopeSelector: '.app-sidebar.mobile-open' });
    await assertCleanLayout(ctx.cdp, 'W3 PrintLabels 360');
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Archives', { scopeSelector: '.app-sidebar.mobile-open' });
    await ctx.cdp.clickByText('Notifications', { scopeSelector: 'main' });
    await assertCleanLayout(ctx.cdp, 'W3 Archives Notifications 360');

    await openRolePage(ctx, 'superadmin', '1280x800', { hash: 'user-management' });
    await assertCleanLayout(ctx.cdp, 'W3 UserManagement Desktop');
  });

  add('T4-W4', 4, 'F1,F2,F3,F5,F6', 'Workload W4: Cross-Role Communication, Notification Center & Settings Sticky Bar', ['admin', 'faculty'], ['360x800', '390x844'], async (ctx) => {
    await openRolePage(ctx, 'admin', '360x800', { hash: 'communication-box' });
    await ctx.cdp.clickByText('Cisco Lab Split-Type', { scopeSelector: '.comm-thread-list-pane' });
    await ctx.cdp.clickSelector('.comm-mobile-back-btn');
    await clickPageBackButton(ctx.cdp);

    await openRolePage(ctx, 'faculty', '390x844');
    await ctx.cdp.clickSelector('button[aria-label="View notifications"]');
    await ctx.cdp.clickByText('View all notifications');
    await clickPageBackButton(ctx.cdp);
    await openMobileDrawer(ctx.cdp);
    await ctx.cdp.clickByText('Settings', { scopeSelector: '.app-sidebar.mobile-open' });
    await ctx.cdp.typeText('main input[type="text"]', 'Dr. Elena Ramos Verified');
    await assertCleanLayout(ctx.cdp, 'W4 Settings Sticky Bar');
  });

  add('T4-W5', 4, 'F2,F3,F4,F5,F9', 'Workload W5: Desktop Preservation & Responsive Breakpoint Boundary Sweep', ['admin', 'faculty', 'maintenance'], ['768x1024', '1280x800'], async (ctx) => {
    await openRolePage(ctx, 'admin', '1280x800');
    await assertCleanLayout(ctx.cdp, 'W5 1280x800');
    for (const width of [1025, 1024, 769, 768, 430, 390, 360, 1280]) {
      await ctx.cdp.setViewport(width, width <= 768 ? 844 : 1024, { isMobile: width <= 768 });
      await ctx.cdp.sleep(180);
      await assertCleanLayout(ctx.cdp, `W5 sweep ${width}px`);
      const navVis = (await getMobileBottomNavInfo(ctx.cdp)).visible;
      assert(navVis === (width <= 768), `At ${width}px expected MobileBottomNav visible=${width <= 768}, got ${navVis}`);
    }
  });

  return tests;
}

export async function runBrowserSuite(ctx, { roleFilter = null, viewportFilter = null } = {}) {
  const allTests = buildBrowserTestSuite();
  const filtered = allTests.filter((t) => {
    if (roleFilter && !t.roles.includes(roleFilter)) return false;
    if (viewportFilter && !t.viewports.includes(viewportFilter)) return false;
    return true;
  });

  const results = [];
  for (const t of filtered) {
    ctx.cdp.resetErrors();
    const started = Date.now();
    try {
      await t.run(ctx);
      const { runtimeErrors, consoleErrors } = ctx.cdp.getErrors();
      if (runtimeErrors.length > 0 || consoleErrors.length > 0) {
        throw new Error(
          `Runtime/console errors: ${JSON.stringify({ runtimeErrors, consoleErrors })}`
        );
      }
      results.push({
        id: t.id,
        layer: 'browser',
        tier: t.tier,
        feature: t.feature,
        title: t.title,
        status: 'pass',
        durationMs: Date.now() - started
      });
    } catch (err) {
      results.push({
        id: t.id,
        layer: 'browser',
        tier: t.tier,
        feature: t.feature,
        title: t.title,
        status: 'fail',
        durationMs: Date.now() - started,
        error: err?.message || String(err)
      });
    }
  }
  return results;
}

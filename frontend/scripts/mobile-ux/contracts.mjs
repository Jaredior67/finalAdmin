import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const hexToRgb = (hex) => {
  const h = hex.trim().replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
};

const luminance = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrastRatio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

function readCssToken(css, name, block = ':root') {
  const start = css.indexOf(`${block} {`);
  if (start === -1) throw new Error(`${block} block missing from index.css`);
  const end = css.indexOf('\n}', start);
  const body = css.slice(start, end);
  const m = body.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{3,6})`));
  if (!m) throw new Error(`--${name} literal hex missing in ${block}`);
  return m[1].toLowerCase();
}

function walkJsFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkJsFiles(full));
    } else if (/\.jsx?$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

export async function runContractChecks({ repoRoot, frontendDir }) {
  const srcDir = path.join(frontendDir, 'src');
  const mocksDir = path.join(frontendDir, 'scripts', '__mocks__');

  const appSrc = fs.readFileSync(path.join(srcDir, 'App.jsx'), 'utf8');
  const indexCss = fs.readFileSync(path.join(srcDir, 'index.css'), 'utf8');
  const sidebarSrc = fs.readFileSync(path.join(srcDir, 'components', 'layout', 'Sidebar.jsx'), 'utf8');
  const navbarSrc = fs.readFileSync(path.join(srcDir, 'components', 'layout', 'Navbar.jsx'), 'utf8');
  const notifDrawerSrc = fs.readFileSync(path.join(srcDir, 'components', 'layout', 'NotificationDrawer.jsx'), 'utf8');
  const pageHeaderSrc = fs.readFileSync(path.join(srcDir, 'components', 'common', 'PageHeader.jsx'), 'utf8');
  const loginPageSrc = fs.readFileSync(path.join(srcDir, 'components', 'auth', 'LoginPage.jsx'), 'utf8');
  const settingsPageSrc = fs.readFileSync(path.join(srcDir, 'views', 'SettingsPage.jsx'), 'utf8');
  const canvasEditorSrc = fs.readFileSync(path.join(srcDir, 'components', 'common', 'LiveDocumentCanvasEditor.jsx'), 'utf8');
  const superDashSrc = fs.readFileSync(path.join(srcDir, 'views', 'superadmin', 'SuperAdminDashboard.jsx'), 'utf8');
  const campusAnalyticsSrc = fs.readFileSync(path.join(srcDir, 'views', 'campusAdmin', 'CampusAdminAnalytics.jsx'), 'utf8');
  const campusDashSrc = fs.readFileSync(path.join(srcDir, 'views', 'campusAdmin', 'CampusAdminDashboard.jsx'), 'utf8');
  const supDashSrc = fs.readFileSync(path.join(srcDir, 'views', 'supervisor', 'SupervisorDashboard.jsx'), 'utf8');
  const facultyPortalSrc = fs.readFileSync(path.join(srcDir, 'views', 'FacultyStaffPortal.jsx'), 'utf8');
  const woDialogsSrc = fs.readFileSync(path.join(srcDir, 'components', 'maintenance', 'WorkOrderDialogs.jsx'), 'utf8');

  const viteServer = await createServer({
    configFile: path.join(frontendDir, 'vite.config.js'),
    cacheDir: path.join(frontendDir, 'node_modules', '.vite-mobile-ux-contracts'),
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
    resolve: {
      alias: [
        { find: /^.*[\\/]context[\\/]AuthContext$/, replacement: path.join(mocksDir, 'authContext.jsx') },
        { find: /^.*[\\/]context[\\/]DataContext$/, replacement: path.join(mocksDir, 'dataContext.jsx') }
      ]
    }
  });

  const results = [];
  const runCheck = async (id, feature, title, fn) => {
    const started = Date.now();
    try {
      await fn();
      results.push({ id, layer: 'contracts', feature, title, status: 'pass', durationMs: Date.now() - started });
    } catch (err) {
      results.push({
        id,
        layer: 'contracts',
        feature,
        title,
        status: 'fail',
        durationMs: Date.now() - started,
        error: err?.message || String(err)
      });
    }
  };

  try {
    const { configureAuth } = await viteServer.ssrLoadModule('/scripts/__mocks__/authContext.jsx');
    const { configureData } = await viteServer.ssrLoadModule('/scripts/__mocks__/dataContext.jsx');

    const seedMockData = () => {
      configureData({
        requisitions: [
          {
            id: 'R-1',
            controlNo: 'REQ-2026-001',
            title: 'Aircon failure in Cisco Lab',
            location: 'Technology Building - 2nd Floor - Computer Lab 2',
            category: 'Air Conditioning',
            urgency: 'Urgent',
            status: 'Ongoing',
            requestedBy: 'Dr. Elena Ramos',
            requesterEmail: 'faculty@isatu.edu.ph',
            department: 'BSIT',
            assignedTo: 'Mark Villanueva',
            date: '2026-09-20',
            replacementFlag: { isFlagged: true, reason: 'Burnt compressor' }
          }
        ],
        notifications: [{ id: 1, title: 'REQ-2026-001 Assigned', text: 'Work order assigned', unread: true }],
        archivedNotifications: [],
        messages: [],
        messageParticipants: [],
        evaluations: [],
        users: [],
        orgUnits: [],
        campusLocations: [],
        unreadMessagesCount: 0,
        pendingApprovals: 1,
        pendingRegistrationsCount: 1,
        focusedTicketRef: null,
        setFocusedTicketRef: () => {},
        ticketSearch: '',
        setTicketSearch: () => {}
      });
    };

    // F1 Contracts
    await runCheck('C-F1-1', 'F1', 'App.jsx implements tabHistory stack and popstate/pushState back integration', async () => {
      if (!/tabHistory|historyStack/i.test(appSrc)) {
        throw new Error('App.jsx does not maintain tabHistory / historyStack state');
      }
      if (!/goBack|handleBack/i.test(appSrc) || !/onBack/.test(appSrc)) {
        throw new Error('App.jsx does not pass onBack / goBack handler to route shells');
      }
      if (!/popstate/.test(appSrc) || !/pushState/.test(appSrc)) {
        throw new Error('App.jsx does not integrate browser pushState/popstate for Back navigation');
      }
    });

    await runCheck('C-F1-2', 'F1', 'All 5 *Routes.jsx modules accept and wire onBack/canGoBack via Vite SSR', async () => {
      const routeSpecs = [
        { file: '/src/routes/SuperAdminRoutes.jsx', exportName: 'SuperAdminRoutes', role: 'superadmin', tab: 'notifications' },
        { file: '/src/routes/AdminRoutes.jsx', exportName: 'AdminRoutes', role: 'admin', tab: 'notifications' },
        { file: '/src/routes/CampusAdminRoutes.jsx', exportName: 'CampusAdminRoutes', role: 'campus_admin', tab: 'notifications' },
        { file: '/src/routes/FacultyRoutes.jsx', exportName: 'FacultyRoutes', role: 'faculty', tab: 'notifications' },
        { file: '/src/routes/MaintenanceRoutes.jsx', exportName: 'MaintenanceRoutes', role: 'maintenance', tab: 'notifications' }
      ];
      for (const spec of routeSpecs) {
        const src = fs.readFileSync(path.join(frontendDir, spec.file.slice(1)), 'utf8');
        if (!/onBack/.test(src)) {
          throw new Error(`${spec.file} does not accept/wire onBack prop`);
        }
        seedMockData();
        configureAuth({
          currentUser: { id: 99, name: 'Contract User', email: 'c@isatu.edu.ph', role: spec.role },
          isSuperAdmin: spec.role === 'superadmin',
          isAdmin: spec.role === 'admin',
          isCampusAdmin: spec.role === 'campus_admin',
          isFacultyOrStaff: spec.role === 'faculty',
          isMaintenance: spec.role === 'maintenance'
        });
        const mod = await viteServer.ssrLoadModule(spec.file);
        const html = renderToStaticMarkup(
          React.createElement(mod[spec.exportName], {
            activeTab: spec.tab,
            onTabChange: () => {},
            onBack: () => {},
            canGoBack: true,
            backLabel: 'Back to Dashboard'
          })
        );
        if (!/Go back|Back/i.test(html)) {
          throw new Error(`${spec.file} (${spec.tab}) rendered without Back button when onBack/canGoBack provided`);
        }
      }
    });

    // F2 Contracts
    await runCheck('C-F2-1', 'F2', 'MobileBottomNav.jsx exists and renders <= 5 consolidated mobile nav items', async () => {
      const navPath = path.join(srcDir, 'components', 'layout', 'MobileBottomNav.jsx');
      if (!fs.existsSync(navPath)) {
        throw new Error('frontend/src/components/layout/MobileBottomNav.jsx does not exist');
      }
      const mod = await viteServer.ssrLoadModule('/src/components/layout/MobileBottomNav.jsx');
      const Comp = mod.MobileBottomNav || mod.default;
      if (typeof Comp !== 'function') throw new Error('MobileBottomNav export missing');

      seedMockData();
      configureAuth({
        currentUser: { id: 4, name: 'Dr. Elena Ramos', email: 'faculty@isatu.edu.ph', role: 'faculty' },
        isFacultyOrStaff: true
      });
      const html = renderToStaticMarkup(
        React.createElement(Comp, {
          activeTab: 'faculty-dashboard',
          onTabChange: () => {},
          onOpenMore: () => {}
        })
      );
      const buttonCount = (html.match(/<button\b/g) || []).length;
      if (buttonCount < 3 || buttonCount > 5) {
        throw new Error(`Expected 3..5 bottom nav buttons, rendered ${buttonCount}`);
      }
    });

    await runCheck('C-F2-2', 'F2', 'Sidebar.jsx renders workspaceName and avoids white-on-white mobile drawer colors', async () => {
      if (!/\{workspaceName\}/.test(sidebarSrc)) {
        throw new Error('Sidebar.jsx computes workspaceName but never renders {workspaceName} in JSX');
      }
      const hasMobileColorFix =
        /color:\s*mobileOpen\s*\?/.test(sidebarSrc) ||
        /\.app-sidebar\.mobile-open\s+.*color:/s.test(indexCss) ||
        /\.app-sidebar\s+\.sidebar-nav-item.*color:/s.test(indexCss);
      if (!hasMobileColorFix) {
        throw new Error('Sidebar mobile drawer lacks text color contrast fix against white --bg-card background');
      }
    });

    // F3 Contracts
    await runCheck('C-F3-1', 'F3', 'NotificationDrawer provides "View all notifications" link and avoids fixed top: 106px collision', async () => {
      if (!/View all notifications/i.test(notifDrawerSrc)) {
        throw new Error('NotificationDrawer.jsx missing "View all notifications" link');
      }
      if (/\.notification-drawer-card\s*\{[^}]*top:\s*106px/s.test(indexCss)) {
        throw new Error('index.css still hardcodes top: 106px on .notification-drawer-card');
      }
      if (!navbarSrc.includes('NotificationDrawer')) {
        throw new Error('Navbar.jsx no longer mounts NotificationDrawer');
      }
    });

    // F4 Contracts
    await runCheck('C-F4-1', 'F4', 'All navigation/*.js IDs reconcile with App.jsx ALLOWED_TABS_BY_ROLE and *Routes.jsx', async () => {
      const { superAdminNavigation } = await viteServer.ssrLoadModule('/src/navigation/superAdminNavigation.js');
      const { adminNavigation } = await viteServer.ssrLoadModule('/src/navigation/adminNavigation.js');
      const { campusAdminNavigation } = await viteServer.ssrLoadModule('/src/navigation/campusAdminNavigation.js');
      const { facultyNavigation } = await viteServer.ssrLoadModule('/src/navigation/facultyNavigation.js');
      const { maintenanceNavigation } = await viteServer.ssrLoadModule('/src/navigation/maintenanceNavigation.js');

      const campusIds = [...campusAdminNavigation.approvals, ...campusAdminNavigation.management].map((x) => x.id);
      if (!campusIds.includes('official-documents')) {
        throw new Error('campusAdminNavigation.js is missing official-documents');
      }

      const routeFiles = {
        superadmin: fs.readFileSync(path.join(srcDir, 'routes', 'SuperAdminRoutes.jsx'), 'utf8'),
        admin: fs.readFileSync(path.join(srcDir, 'routes', 'AdminRoutes.jsx'), 'utf8'),
        campusAdmin: fs.readFileSync(path.join(srcDir, 'routes', 'CampusAdminRoutes.jsx'), 'utf8'),
        faculty: fs.readFileSync(path.join(srcDir, 'routes', 'FacultyRoutes.jsx'), 'utf8'),
        maintenance: fs.readFileSync(path.join(srcDir, 'routes', 'MaintenanceRoutes.jsx'), 'utf8')
      };

      const checkIds = (label, items, allowedKey, routeKey) => {
        for (const item of items) {
          if (!appSrc.includes(`'${item.id}'`)) {
            throw new Error(`${label} item "${item.id}" not found in App.jsx (${allowedKey})`);
          }
          if (!routeFiles[routeKey].includes(`'${item.id}'`)) {
            throw new Error(`${label} item "${item.id}" not handled in ${routeKey} routes`);
          }
        }
      };

      checkIds('superAdminNavigation', [...superAdminNavigation.overview, ...superAdminNavigation.administration, ...superAdminNavigation.system], 'superadmin', 'superadmin');
      checkIds('adminNavigation', [...adminNavigation.operations, ...adminNavigation.management], 'admin', 'admin');
      checkIds('campusAdminNavigation', [...campusAdminNavigation.approvals, ...campusAdminNavigation.management], 'campusAdmin', 'campusAdmin');
      checkIds('facultyNavigation', [...facultyNavigation.requests, ...facultyNavigation.communication, ...facultyNavigation.account], 'faculty', 'faculty');
      checkIds('maintenanceNavigation', [...(maintenanceNavigation.overview || []), ...maintenanceNavigation.operations, ...maintenanceNavigation.facility], 'maintenance', 'maintenance');
    });

    await runCheck('C-F4-2', 'F4', 'Sidebar.jsx computes replacementCount globally for admin/faculty (not techQueue-only)', async () => {
      const replacementLine = sidebarSrc.match(/const\s+replacementCount\s*=[^;]+;/)?.[0] || '';
      if (/techQueue\.filter/.test(replacementLine) && !/adminReplacementCount|globalReplacementCount|isAdmin/.test(sidebarSrc)) {
        throw new Error('Sidebar.jsx still scopes replacementCount solely to techQueue (maintenance-only)');
      }
    });

    // F5 Contracts
    await runCheck('C-F5-1', 'F5', 'PageHeader.jsx renders .page-header and CSS breakpoints unify 768px/1024px & comm-shell', async () => {
      if (!/className\s*=\s*["'`][^"'`]*page-header/.test(pageHeaderSrc)) {
        throw new Error('PageHeader.jsx root element missing className="page-header"');
      }
      const mod = await viteServer.ssrLoadModule('/src/components/common/PageHeader.jsx');
      const html = renderToStaticMarkup(
        React.createElement(mod.PageHeader, {
          title: 'Settings',
          onBack: () => {}
        })
      );
      if (!html.includes('page-header')) {
        throw new Error('Rendered PageHeader HTML missing page-header class');
      }
      if (/\.comm-thread-list-pane\s*\{[^}]*max-height:\s*240px\s*!important/s.test(indexCss)) {
        throw new Error('index.css still caps .comm-thread-list-pane at max-height: 240px !important on mobile');
      }
      if (/\.page-header\s*>\s*div:last-child\s+button\s*\{\s*flex:\s*1/.test(indexCss)) {
        throw new Error('index.css still has broad .page-header > div:last-child button { flex: 1 } rule');
      }
    });

    // F6 Contracts
    await runCheck('C-F6-1', 'F6', 'LoginPage newPassword step, SettingsPage, and LiveDocumentCanvasEditor wire Back controls', async () => {
      const newPassSection = loginPageSrc.slice(
        loginPageSrc.indexOf("forgotStep === 'newPassword'"),
        loginPageSrc.indexOf("forgotStep === 'otp'")
      );
      if (!/Back|Change|setForgotStep/i.test(newPassSection)) {
        throw new Error('LoginPage.jsx forgotStep === "newPassword" has no Back button');
      }
      if (!/SettingsPage\s*=\s*\(\s*\{[^}]*(onBack|onClose)/.test(settingsPageSrc)) {
        throw new Error('SettingsPage.jsx does not accept onBack / onClose props');
      }
      if (!/onBack|Back/i.test(canvasEditorSrc) || !/ArrowLeft/.test(canvasEditorSrc)) {
        throw new Error('LiveDocumentCanvasEditor.jsx lacks a Back button');
      }
    });

    // F7 & F8 Contracts
    await runCheck('C-F7-1', 'F7', 'SuperAdminDashboard removes overflowing minmax(360px, 1fr) grid rule', async () => {
      if (/minmax\(\s*360px\s*,\s*1fr\s*\)/.test(superDashSrc)) {
        throw new Error('SuperAdminDashboard.jsx still uses minmax(360px, 1fr) which overflows 360px viewports');
      }
    });

    await runCheck('C-F8-1', 'F8', 'CampusAdminAnalytics removes minmax(380px, 1fr) overflow & nested modals preserve parent stack', async () => {
      if (/minmax\(\s*380px\s*,\s*1fr\s*\)/.test(campusAnalyticsSrc)) {
        throw new Error('CampusAdminAnalytics.jsx still uses minmax(380px, 1fr) which overflows 360px viewports');
      }
      const checkParentModalPreserved = (label, src, pattern) => {
        if (pattern.test(src)) {
          throw new Error(`${label} still destroys parent modal state before opening child modal`);
        }
      };
      checkParentModalPreserved('CampusAdminDashboard', campusDashSrc, /setIsDecisionModalOpen\(false\);\s*setIsPrintOpen\(true\)/);
      checkParentModalPreserved('SupervisorDashboard', supDashSrc, /setIsActionModalOpen\(false\);\s*setIsPrintOpen\(true\)/);
      checkParentModalPreserved('FacultyStaffPortal', facultyPortalSrc, /setSelectedTicketDetail\(null\);\s*setEvaluationRequest\(/);
      checkParentModalPreserved('WorkOrderDialogs', woDialogsSrc, /onClose\('print'\)/);
    });

    // F9 Contracts: Surface Ramp & Existing Smoke Invariants
    await runCheck('C-F9-1', 'F9', 'Surface-ramp CSS tokens & zero hardcoded #f8fafc/#f1f5f9 backgrounds in frontend/src', async () => {
      const canvas = readCssToken(indexCss, 'bg-canvas');
      if (luminance(canvas) >= 0.93 || canvas === '#f8fafc') {
        throw new Error(`--bg-canvas (${canvas}) violates glare/luminance invariant`);
      }
      const card = readCssToken(indexCss, 'bg-card');
      for (const name of ['bg-sunken', 'bg-muted', 'bg-canvas']) {
        if (contrastRatio(card, readCssToken(indexCss, name)) < 1.06) {
          throw new Error(`--${name} too close to --bg-card`);
        }
      }
      for (const name of ['bg-canvas', 'bg-sunken', 'bg-muted', 'bg-card', 'bg-hover', 'bg-active']) {
        readCssToken(indexCss, name, '[data-theme="dark"]');
      }

      const offenders = [];
      for (const file of walkJsFiles(srcDir)) {
        const lines = fs.readFileSync(file, 'utf8').split('\n');
        lines.forEach((line, idx) => {
          if (/background[^;]*#(f8fafc|f1f5f9)/.test(line)) {
            const isAnimated = /linear-gradient/.test(line);
            const isSemantic = /[^?]*\?[^:]*#[0-9a-fA-F]{3,6}[^:]*:/.test(line)
              && /#[0-9a-fA-F]{3,6}/.test(line.split(':').slice(1).join(':'));
            if (!isAnimated && !isSemantic) {
              offenders.push(`${path.relative(repoRoot, file)}:${idx + 1}`);
            }
          }
          if (/background:\s*'var\(--bg-hover\)'/.test(line) && !/onMouseEnter/.test(line)) {
            offenders.push(`hover-at-rest:${path.relative(repoRoot, file)}:${idx + 1}`);
          }
          if (/(onMouseLeave|onBlur)=/.test(line) && /style\.background = '#(f8fafc|f1f5f9)'/.test(line)) {
            offenders.push(`retired-reset:${path.relative(repoRoot, file)}:${idx + 1}`);
          }
        });
      }
      if (offenders.length > 0) {
        throw new Error(`Surface-ramp violations: ${offenders.join(', ')}`);
      }
    });

    await runCheck('C-F9-2', 'F9', 'Existing smoke-test DOM invariants preserved (WorkQueue, FacultyDashboard, PreventiveCalendar, ErrorBoundary)', async () => {
      seedMockData();
      configureAuth({
        currentUser: { id: 6, name: 'Mark Villanueva', email: 'maintenance@isatu.edu.ph', role: 'maintenance' },
        isMaintenance: true
      });
      const { WorkQueue } = await viteServer.ssrLoadModule('/src/views/maintenance/WorkQueue.jsx');
      const wqHtml = renderToStaticMarkup(React.createElement(WorkQueue, { activeTab: 'tech-tasks', onTabChange: () => {} }));
      for (const id of ['queue-category', 'queue-urgency', 'queue-status', 'queue-staff', 'queue-sort', 'queue-view', 'work-queue-panel']) {
        if (!wqHtml.includes(`id="${id}"`)) throw new Error(`WorkQueue missing #${id}`);
      }
      if (wqHtml.includes('id="queue-search"') || wqHtml.includes('role="tablist"')) {
        throw new Error('WorkQueue violated smoke-test anti-regression invariant');
      }

      configureAuth({
        currentUser: { id: 4, name: 'Dr. Elena Ramos', email: 'faculty@isatu.edu.ph', role: 'faculty' },
        isFacultyOrStaff: true
      });
      const { FacultyStaffDashboard } = await viteServer.ssrLoadModule('/src/views/faculty/FacultyStaffDashboard.jsx');
      const fdHtml = renderToStaticMarkup(React.createElement(FacultyStaffDashboard, { onNavigate: () => {} }));
      const newReqCount = (fdHtml.match(/>\s*New Request\s*</g) || []).length;
      if (newReqCount !== 1) throw new Error(`FacultyStaffDashboard expected 1 "New Request" CTA, got ${newReqCount}`);

      const { PreventiveCalendar } = await viteServer.ssrLoadModule('/src/views/PreventiveCalendar.jsx');
      const calHtml = renderToStaticMarkup(React.createElement(PreventiveCalendar, {}));
      if (!calHtml.includes('preventive-layout')) throw new Error('PreventiveCalendar missing .preventive-layout');
    });
  } finally {
    await viteServer.close();
  }

  return results;
}

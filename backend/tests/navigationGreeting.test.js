import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getFirstName } from '../../frontend/src/utils/greeting.js';
import {
  isVisibleAuditEntry,
  isOperationalActivity,
  formatRecentActivity,
  formatRelativeTime
} from '../../frontend/src/utils/activityFeed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const read = (...parts) => fs.readFileSync(path.join(repoRoot, ...parts), 'utf8');

test('getFirstName preserves honorific prefixes paired with first name and drops last name', () => {
  assert.equal(getFirstName({ firstName: 'Dr. Ramil', name: 'Dr. Ramil G. Gonzales' }, 'User'), 'Dr. Ramil');
  assert.equal(getFirstName({ first_name: 'Dr.', name: 'Dr. Ramil G. Gonzales' }, 'User'), 'Dr. Ramil');
  assert.equal(getFirstName({ name: 'Engr. Mark Villanueva' }, 'Tech'), 'Engr. Mark');
  assert.equal(getFirstName({ firstName: 'Joan D.', name: 'Joan D. Japitana' }, 'User'), 'Joan');
  assert.equal(getFirstName({ name: 'Elena Ramos' }, 'Faculty Member'), 'Elena');
  assert.equal(getFirstName({}, 'PDAS Director'), 'PDAS Director');
});

test('all six role dashboards use getFirstName consistently in their Welcome header', () => {
  const dashboards = [
    ['frontend', 'src', 'views', 'admin', 'ExecutiveDashboard.jsx'],
    ['frontend', 'src', 'views', 'campusAdmin', 'CampusAdminDashboard.jsx'],
    ['frontend', 'src', 'views', 'superadmin', 'SuperAdminDashboard.jsx'],
    ['frontend', 'src', 'views', 'faculty', 'FacultyStaffDashboard.jsx'],
    ['frontend', 'src', 'views', 'maintenance', 'MaintenanceDashboard.jsx'],
    ['frontend', 'src', 'views', 'supervisor', 'SupervisorDashboard.jsx']
  ];
  for (const parts of dashboards) {
    const src = read(...parts);
    assert.match(src, /title=\{`Welcome, \$\{getFirstName\(currentUser,/, `${parts.at(-1)} should use getFirstName`);
  }

  // PageHeader must display distinct titles (such as "Welcome, Roselyn") even when breadcrumbs are present,
  // hiding the h1 only when title duplicates the last breadcrumb.
  const pageHeaderSrc = read('frontend', 'src', 'components', 'common', 'PageHeader.jsx');
  assert.match(pageHeaderSrc, /isDuplicateOfBreadcrumb/);
  assert.match(pageHeaderSrc, /const showTitle = Boolean\(title\) && !isDuplicateOfBreadcrumb;/);
  assert.doesNotMatch(pageHeaderSrc, /const showTitle = !\(breadcrumbs && breadcrumbs\.length > 0\)/);
});

test('App.jsx clears scoped ticket search on tab change, gates Back to drill-down navigation, and every list section owns its search field', () => {
  const appSrc = read('frontend', 'src', 'App.jsx');
  const navbarSrc = read('frontend', 'src', 'components', 'layout', 'Navbar.jsx');
  const sidebarSrc = read('frontend', 'src', 'components', 'layout', 'Sidebar.jsx');

  // The header search bar (and its per-tab gating) is gone; search moved into
  // the sections that need it, so nothing in App.jsx scopes a global box.
  assert.doesNotMatch(appSrc, /TICKET_SEARCH_TABS/);
  assert.doesNotMatch(appSrc, /showTicketSearch/);
  assert.doesNotMatch(navbarSrc, /showTicketSearch|onSearch|navbar-search-bar|aria-label="Search/);

  assert.match(appSrc, /setTicketSearchRef\.current\)\s*setTicketSearchRef\.current\(''\)/);
  assert.match(appSrc, /navEntrySourceRef/);

  const listSearchViews = [
    ['frontend', 'src', 'views', 'admin', 'JobRequests.jsx'],
    ['frontend', 'src', 'views', 'admin', 'ArchivedRequests.jsx'],
    ['frontend', 'src', 'views', 'admin', 'ApprovalHistory.jsx'],
    ['frontend', 'src', 'views', 'admin', 'UserManagement.jsx'],
    ['frontend', 'src', 'views', 'OfficialDocuments.jsx'],
    ['frontend', 'src', 'views', 'NotificationsCenter.jsx'],
    ['frontend', 'src', 'views', 'ReplacementRequests.jsx'],
    ['frontend', 'src', 'views', 'FacultyStaffPortal.jsx'],
    ['frontend', 'src', 'views', 'supervisor', 'SupervisorDashboard.jsx'],
    ['frontend', 'src', 'views', 'campusAdmin', 'CampusAdminDashboard.jsx'],
  ];
  for (const parts of listSearchViews) {
    const src = read(...parts);
    assert.match(
      src,
      /ListSearchField/,
      `${parts.at(-1)} must render its own in-section search field now that the header has none`
    );
  }

  assert.match(sidebarSrc, /renderSection\('Supervisor'/);
  assert.match(sidebarSrc, /renderSection\('Requests'/);
  assert.match(sidebarSrc, /renderSection\('Communication'/);
  assert.match(sidebarSrc, /renderSection\('Account'/);
  assert.doesNotMatch(sidebarSrc, /item\.id === 'faculty-history' \|\| item\.badgeKey === 'facultyActiveTicketsCount'/);
  assert.match(sidebarSrc, /onTabChange\(item\.id,\s*\{\s*source:\s*'sidebar'\s*\}\)/);
});

test('Header stays a quiet single-row bar: brand + help + bell, spacer for alignment, and the account card lives in the sidebar without a dropdown', () => {
  const navbarSrc = read('frontend', 'src', 'components', 'layout', 'Navbar.jsx');
  const sidebarSrc = read('frontend', 'src', 'components', 'layout', 'Sidebar.jsx');
  const cssSrc = read('frontend', 'src', 'index.css');

  assert.doesNotMatch(navbarSrc, /has-ticket-search/);
  assert.match(navbarSrc, /no-ticket-search/);
  assert.match(navbarSrc, /className="navbar-search-spacer"/);
  assert.match(navbarSrc, /navbar-help-btn/);
  assert.doesNotMatch(navbarSrc, /user-profile-widget|navbar-profile-dropdown|isProfileMenuOpen/);
  assert.match(cssSrc, /@media \(max-width: 1024px\)\s*\{\s*\.navbar-search-spacer\s*\{\s*display:\s*none !important;\s*\}/);
  assert.match(cssSrc, /\.top-navbar\.no-ticket-search \.notification-drawer-card/);

  // Account identity sits above Overview in the sidebar: avatar + name + role,
  // no click handler and no menu attached to it.
  assert.match(sidebarSrc, /sidebar-profile-card/);
  assert.match(sidebarSrc, /sidebar-profile-avatar/);
  assert.match(sidebarSrc, /sidebar-profile-name/);
  assert.match(sidebarSrc, /sidebar-profile-role/);
  assert.doesNotMatch(sidebarSrc, /isProfileMenuOpen|navbar-profile-dropdown/);
  assert.match(cssSrc, /\.app-sidebar \.sidebar-profile-card\s*\{/);
});

test('mobile layout safety: auto-fit grids >= 320px clamp to 100% and modal footers include safe-area inset', () => {
  const checkedViews = [
    ['frontend', 'src', 'views', 'campusAdmin', 'CampusAdminAnalytics.jsx'],
    ['frontend', 'src', 'views', 'campusAdmin', 'CampusAdminDashboard.jsx'],
    ['frontend', 'src', 'views', 'admin', 'AnalyticsReports.jsx'],
    ['frontend', 'src', 'views', 'admin', 'ExecutiveDashboard.jsx'],
    ['frontend', 'src', 'views', 'PrintLabels.jsx'],
    ['frontend', 'src', 'views', 'superadmin', 'SuperAdminDashboard.jsx'],
    ['frontend', 'src', 'components', 'common', 'Skeleton.jsx'],
  ];
  for (const parts of checkedViews) {
    const src = read(...parts);
    assert.doesNotMatch(
      src,
      /minmax\(3[2-9]\dpx,\s*1fr\)/,
      `${parts.at(-1)} must wrap >=320px minmax() in min(..., 100%) to prevent 360px phone overflow`
    );
  }
  const cssSrc = read('frontend', 'src', 'index.css');
  assert.match(cssSrc, /\.modal-footer\s*\{[^}]*env\(safe-area-inset-bottom/s);
  assert.doesNotMatch(cssSrc, /@media \(max-width: 380px\)\s*\{\s*\.kpi-grid/);
});

test('activityFeed filters unwanted backup/auth noise and formats workflow actions without raw JSON', () => {
  assert.equal(isVisibleAuditEntry({ action: 'SYSTEM_BACKUP_EXPORTED' }), false);
  assert.equal(isVisibleAuditEntry({ action: 'auth.password_reset_otp_requested' }), false);
  assert.equal(isVisibleAuditEntry({ action: 'auth.password_reset_completed' }), true);
  assert.equal(isOperationalActivity({ action: 'auth.password_reset_completed' }), false);
  assert.equal(isOperationalActivity({ action: 'request.draft' }), false);
  assert.equal(isOperationalActivity({ action: 'request.status.Completed' }), true);
  assert.equal(isOperationalActivity({ action: 'csm_evaluation_submitted' }), true);

  const completed = formatRecentActivity({
    action: 'request.status.Completed',
    actor_name: 'Mark Villanueva',
    official_tracking_no: 'TRK-2026-0001'
  });
  assert.equal(completed.text, 'Work completed: TRK-2026-0001');
  assert.equal(completed.sub, 'By Mark Villanueva');

  const verified = formatRecentActivity({
    action: 'request.verified',
    actor_name: 'Mark Villanueva',
    ticket_no: 'JR-2026-0001'
  });
  assert.equal(verified.text, 'Verified valid on-site: JR-2026-0001');

  const csm = formatRecentActivity({
    action: 'csm_evaluation_submitted',
    actor_name: 'Joan Japitana',
    details: JSON.stringify({ csm_doc_code: 'QF-BSIT-01', official_tracking_no: 'TRK-2026-0001', rating: 5 })
  });
  assert.equal(csm.text, 'CSM feedback submitted: QF-BSIT-01 · TRK-2026-0001');
  assert.doesNotMatch(csm.text, /\{|\}/);

  assert.equal(formatRelativeTime('2026-12-07 12:00:00', new Date('2026-12-07T12:15:00').getTime()), '15m ago');
});

test('all role KPI grids and Settings mobile controls use consistent 2-column responsive classes', () => {
  const roleKpiViews = [
    ['frontend', 'src', 'views', 'admin', 'ExecutiveDashboard.jsx'],
    ['frontend', 'src', 'views', 'admin', 'AuditTrail.jsx'],
    ['frontend', 'src', 'views', 'admin', 'AnalyticsReports.jsx'],
    ['frontend', 'src', 'views', 'campusAdmin', 'CampusAdminDashboard.jsx'],
    ['frontend', 'src', 'views', 'campusAdmin', 'CampusAdminAnalytics.jsx'],
    ['frontend', 'src', 'views', 'faculty', 'FacultyStaffDashboard.jsx'],
    ['frontend', 'src', 'views', 'supervisor', 'SupervisorDashboard.jsx'],
    ['frontend', 'src', 'views', 'PreventiveCalendar.jsx'],
    ['frontend', 'src', 'views', 'OfficialDocuments.jsx'],
  ];
  for (const parts of roleKpiViews) {
    assert.match(read(...parts), /role-kpi-grid|admin-stats-grid/, `${parts.at(-1)} must use .role-kpi-grid or .admin-stats-grid for consistent 2-column mobile KPI layout`);
  }

  const settingsSrc = read('frontend', 'src', 'views', 'SettingsPage.jsx');
  assert.match(settingsSrc, /settings-hero-identity/);
  assert.match(settingsSrc, /settings-tabs-bar/);
  assert.match(settingsSrc, /settings-tab-pill/);
  assert.doesNotMatch(settingsSrc, /flex:\s*'1 1 240px',\s*minHeight:\s*'20px'/);

  const cssSrc = read('frontend', 'src', 'index.css');
  assert.match(cssSrc, /\.role-kpi-grid,\s*\r?\n\s*\.queue-views:not\(\.queue-views--5\)\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(cssSrc, /\.settings-shell\s*\{[^}]*grid-template-columns:\s*240px minmax\(0,\s*1fr\)/s);
  assert.match(cssSrc, /@media \(max-width: 959px\)[\s\S]*\.settings-tabs-bar\s*\{[^}]*flex-direction:\s*row[^}]*overflow-x:\s*auto/s);
  assert.match(cssSrc, /\.toggle-switch-container\s*\{[^}]*gap:\s*12px/s);
});

test('print controls use clean Print labels without download buttons alongside Print', () => {
  const controlsSrc = read('frontend', 'src', 'components', 'common', 'PrintActionControls.jsx');
  assert.match(controlsSrc, /label\s*=\s*'Print'/);
  assert.doesNotMatch(controlsSrc, /Print \/ Open PDF|Preparing PDF/);

  const printSrc = read('frontend', 'src', 'utils', 'print.js');
  assert.doesNotMatch(printSrc, /triggerBlobDownload/);

  const qrLabelsSrc = read('frontend', 'src', 'views', 'PrintLabels.jsx');
  assert.doesNotMatch(qrLabelsSrc, /Download PNG|handleDownloadQr/);

  const checkedPrintViews = [
    ['frontend', 'src', 'components', 'admin', 'JobRequestReviewModal.jsx'],
    ['frontend', 'src', 'components', 'common', 'LiveDocumentCanvasEditor.jsx'],
    ['frontend', 'src', 'components', 'faculty', 'RequestTrackingModal.jsx'],
    ['frontend', 'src', 'views', 'supervisor', 'SupervisorDashboard.jsx'],
    ['frontend', 'src', 'views', 'ReplacementRequests.jsx'],
  ];
  for (const parts of checkedPrintViews) {
    assert.doesNotMatch(
      read(...parts),
      /Print \/ Save PDF|Print \/ PDF|Print Form \(PDF\)|View \/ Print PDF Form/,
      `${parts.at(-1)} must use a plain Print button label`
    );
  }
});

test('QR scanner offers a working photo scan on plain HTTP instead of a broken https redirect', () => {
  const scannerSrc = read('frontend', 'src', 'components', 'common', 'QrCodeScannerModal.jsx');
  assert.doesNotMatch(scannerSrc, /location\.href\.replace\('http:',\s*'https:'\)/);
  assert.match(scannerSrc, /Take Photo of QR Tag/);
  assert.match(scannerSrc, /capture="environment"/);

  const viteSrc = read('frontend', 'vite.config.js');
  assert.match(viteSrc, /mode === 'https'/);
  const frontendPkg = JSON.parse(read('frontend', 'package.json'));
  assert.equal(frontendPkg.scripts['dev:https'], 'vite --mode https');
});

test('Pagination shows all pages up to 7 and never replaces a single missing page number with an ellipsis', () => {
  const paginationSrc = read('frontend', 'src', 'components', 'ui', 'Pagination.jsx');
  assert.match(paginationSrc, /totalPages <= 7/);
  assert.match(paginationSrc, /p - prev === 2/);
  assert.match(paginationSrc, /numbers\.push\(prev \+ 1\)/);
});

test('WorkOrderDialogs places Yes/No verification buttons directly under the question with distinct styling', () => {
  const dialogsSrc = read('frontend', 'src', 'components', 'maintenance', 'WorkOrderDialogs.jsx');
  assert.match(dialogsSrc, /Yes, Valid/);
  assert.match(dialogsSrc, /No, Not Valid/);
  assert.match(dialogsSrc, /gridTemplateColumns:\s*'1fr 1fr'/);
  assert.match(dialogsSrc, /disabled=\{isCompleted \|\| isFlagged\}/);
  const cardSrc = read('frontend', 'src', 'components', 'maintenance', 'WorkOrderCard.jsx');
  assert.match(cardSrc, /Status Locked \(Flagged\)/);
});

test('ReplacementRequests removes Procurement Pipeline and Print, offering View Remarks, Return to Maintenance, and Archive', () => {
  const repSrc = read('frontend', 'src', 'views', 'ReplacementRequests.jsx');
  assert.doesNotMatch(repSrc, /PROCUREMENT_STAGES|Procurement &amp; Supply Pipeline|PrintActionControls|PrintPortal/);
  assert.match(repSrc, /View Remarks/);
  assert.match(repSrc, /Return to Maintenance/);
  assert.match(repSrc, /archiveRequisition/);
  assert.match(repSrc, /ConfirmDialog/);

  const reqRoutesSrc = read('backend', 'src', 'routes', 'requisitionRoutes.js');
  assert.match(reqRoutesSrc, /'\/:id\/return-to-maintenance'/);
  assert.doesNotMatch(reqRoutesSrc, /'Pending Purchase Request \(PR\)'/);

  const reviewModalSrc = read('frontend', 'src', 'components', 'admin', 'JobRequestReviewModal.jsx');
  assert.doesNotMatch(reviewModalSrc, /Save Procurement Status|Procurement Status/);
  const trackingSrc = read('frontend', 'src', 'components', 'faculty', 'RequestTrackingModal.jsx');
  assert.doesNotMatch(trackingSrc, /Procurement Stage:/);
});

test('Request History renders structured mobile cards with compact scope pills, filter bar, and pagination', () => {
  const portalSrc = read('frontend', 'src', 'views', 'FacultyStaffPortal.jsx');
  assert.match(portalSrc, /req-mobile-cards/);
  assert.match(portalSrc, /req-mobile-card__meta/);
  assert.match(portalSrc, /faculty-scope-pills/);

  const paginationSrc = read('frontend', 'src', 'components', 'ui', 'Pagination.jsx');
  assert.match(paginationSrc, /pagination-bar/);
  assert.match(paginationSrc, /pagination-controls/);

  const cssSrc = read('frontend', 'src', 'index.css');
  assert.match(cssSrc, /\.req-mobile-cards/);
  assert.match(cssSrc, /\.req-desktop-table\s*\{\s*display:\s*none/s);
});

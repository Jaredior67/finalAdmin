import React, { useState, useEffect, useRef, Suspense, lazy, startTransition } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider, useData } from './context/DataContext';
import { ToastProvider } from './components/ui/Toast';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { Navbar } from './components/layout/Navbar';
import { Sidebar } from './components/layout/Sidebar';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { LoginModal } from './components/auth/LoginModal';
import { LoginPage } from './components/auth/LoginPage';
import { SystemFooter } from './components/layout/SystemFooter';
import { BackendStatus } from './components/common/BackendStatus';
import { OfflineBanner } from './components/common/OfflineBanner';
import { SkipLink } from './components/common/SkipLink';
import { applyDisplayPreferences, loadDisplayPreferences } from './utils/displayPreferences';
import { initSoundUnlock, setSoundEnabled } from './utils/soundEffects';
import { apiResolveCampusQr } from './backend/api';
import { useRequestIntake, RequestIntake } from './components/common/RequestIntake';
import {
  resolveLocationFromQr,
  getPendingScannedQr,
  savePendingScannedQr,
  stripQrUrlParam,
  clearPendingScannedQr
} from './utils/qrLocationResolver';

const DYNAMIC_IMPORT_ERR_RE =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Outdated Optimize Dep/i;
const LAZY_RELOAD_KEY = 'fixit_lazy_reload_ts';

function lazyWithRetry(importer, exportName) {
  return lazy(async () => {
    try {
      const mod = await importer();
      try {
        sessionStorage.removeItem(LAZY_RELOAD_KEY);
      } catch { }
      return { default: mod[exportName] };
    } catch (err) {
      if (typeof window !== 'undefined' && DYNAMIC_IMPORT_ERR_RE.test(String(err?.message || err))) {
        // After laptop sleep, Wi-Fi/Vite may need a brief moment; retry import once
        // before considering a full page reload (and never reload while offline).
        await new Promise((resolve) => setTimeout(resolve, 400));
        try {
          const retryMod = await importer();
          return { default: retryMod[exportName] };
        } catch {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            throw err;
          }
        }
        let recentReload = false;
        try {
          const last = Number(sessionStorage.getItem(LAZY_RELOAD_KEY) || 0);
          recentReload = Number.isFinite(last) && last > 0 && Date.now() - last < 10000;
          if (!recentReload) {
            sessionStorage.setItem(LAZY_RELOAD_KEY, String(Date.now()));
          }
        } catch { }
        if (!recentReload) {
          window.location.reload();
          return new Promise(() => { });
        }
      }
      throw err;
    }
  });
}

// Role Workspaces
const SuperAdminRoutes = lazyWithRetry(() => import('./routes/SuperAdminRoutes'), 'SuperAdminRoutes');
const AdminRoutes = lazyWithRetry(() => import('./routes/AdminRoutes'), 'AdminRoutes');
const FacultyRoutes = lazyWithRetry(() => import('./routes/FacultyRoutes'), 'FacultyRoutes');
const MaintenanceRoutes = lazyWithRetry(() => import('./routes/MaintenanceRoutes'), 'MaintenanceRoutes');
const CampusAdminRoutes = lazyWithRetry(() => import('./routes/CampusAdminRoutes'), 'CampusAdminRoutes');
import { DashboardSkeleton } from './components/common/Skeleton';
import { PageTransition } from './components/common/PageTransition';

const RouteFallback = () => (
  <PageTransition>
    <div style={{ padding: '24px', maxWidth: '1280px', margin: '0 auto', width: '100%' }}>
      <DashboardSkeleton />
    </div>
  </PageTransition>
);

// Fallback QR-to-Request modal host for roles whose dashboards do not mount
// RequestIntake (Super Admin & Maintenance), so scanning a room QR still opens
// the Standard Job Request form directly with the room pre-filled.
const QrFallbackIntakeHost = ({ currentUser }) => {
  const intake = useRequestIntake({ requester: currentUser || {} });
  return <RequestIntake intake={intake} />;
};

const RoleAppShell = ({
  roleKey,
  activeTab,
  setActiveTab,
  sidebarCollapsed,
  setSidebarCollapsed,
  mobileSidebarOpen,
  setMobileSidebarOpen,
  showQrFallbackHost = false,
  currentUser,
  children,
}) => (
  <div className="app-container">
    <div className="app-top-accent-stripe" aria-hidden="true" />
    <SkipLink />
    <BackendStatus />
    <OfflineBanner />
    <div className="main-layout">
      <Sidebar
        activeTab={activeTab}
        onTabChange={(tab, opts) => { setActiveTab(tab, { source: 'sidebar', ...opts }); setMobileSidebarOpen(false); }}
        collapsed={sidebarCollapsed}
        onToggleCollapse={setSidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />
      <div className="app-content-column">
        <Navbar
          onNavigateTab={(tab, opts) => { setActiveTab(tab, opts); setMobileSidebarOpen(false); }}
          sidebarCollapsed={sidebarCollapsed}
          onToggleMobileMenu={() => setMobileSidebarOpen((prev) => !prev)}
        />
        <main className="content-area" id="main-content" tabIndex={-1}>
          <ErrorBoundary resetKey={`${roleKey}:${activeTab}`}>
            <Suspense fallback={<RouteFallback />}>
              <PageTransition key={`${roleKey}:${activeTab}`}>
                {children}
              </PageTransition>
            </Suspense>
          </ErrorBoundary>
        </main>
        <SystemFooter />
      </div>
    </div>
    <MobileBottomNav
      activeTab={activeTab}
      onNavigate={(tab, opts) => { setActiveTab(tab, { source: 'sidebar', ...opts }); setMobileSidebarOpen(false); }}
      onOpenMenu={() => setMobileSidebarOpen((prev) => !prev)}
      isMenuOpen={mobileSidebarOpen}
    />
    {showQrFallbackHost && <QrFallbackIntakeHost currentUser={currentUser} />}
    <LoginModal />
  </div>
);

const ALLOWED_TABS_BY_ROLE = {
  superadmin: [
    'superadmin-dashboard', 'register-user', 'user-management', 'manage-offices', 'print-labels',
    'archived-requests', 'audit-log', 'audit-trail', 'communication-box', 'notifications', 'settings'
  ],
  admin: [
    'executive-dashboard', 'job-requests', 'official-documents',
    'preventive-calendar', 'archived-requests', 'audit-log', 'audit-trail',
    'communication-box', 'notifications', 'analytics-reports', 'replacement-requests', 'settings'
  ],
  campusAdmin: [
    'campus-admin-dashboard', 'campus-approvals', 'executive-dashboard',
    'official-documents', 'approval-history', 'communication-box', 'notifications', 'analytics-reports', 'settings'
  ],
  maintenance: [
    'tech-dashboard', 'tech-tasks', 'tech-emergency', 'tech-history', 'tech-calendar',
    'tech-messages', 'notifications', 'replacement-requests', 'settings'
  ],
  faculty: [
    'faculty-dashboard', 'faculty-tickets', 'faculty-history', 'faculty-messages', 'communication-box', 'notifications',
    'replacement-requests', 'settings',
    'supervisor-queue', 'supervisor-approvals', 'supervisor-dashboard'
  ]
};

const TAB_LABELS = {
  // SuperAdmin
  'superadmin-dashboard': 'Dashboard',
  'register-user': 'Register User',
  'user-management': 'User Accounts',
  'manage-offices': 'Manage Offices',
  'print-labels': 'Buildings & Room QR',
  'archived-requests': 'Archives',
  'audit-log': 'Activity Log',
  'audit-trail': 'Activity Log',
  // Admin
  'executive-dashboard': 'Dashboard',
  'job-requests': 'Job Requests',
  'official-documents': 'Official Documents',
  'preventive-calendar': 'Maintenance Schedule',
  'analytics-reports': 'Reports & Summary',
  'replacement-requests': 'Asset Replacement',
  // Campus Administrator
  'campus-admin-dashboard': 'Final Approvals',
  'campus-approvals': 'Final Approvals',
  'approval-history': 'Approval History',
  // Maintenance
  'tech-dashboard': 'Dashboard',
  'tech-tasks': 'Assigned Tasks',
  'tech-emergency': 'Urgent Queue',
  'tech-history': 'Request History',
  'tech-calendar': 'Maintenance Schedule',
  'tech-messages': 'Messages',
  // Faculty / Supervisor
  'faculty-dashboard': 'Dashboard',
  'faculty-tickets': 'My Requests',
  'faculty-history': 'Request History',
  'faculty-messages': 'Messages',
  'supervisor-queue': 'Requests to Endorse',
  'supervisor-approvals': 'Requests to Endorse',
  'supervisor-dashboard': 'Requests to Endorse',
  // Shared
  'communication-box': 'Messages',
  notifications: 'Notifications',
  settings: 'Settings'
};

const MAX_TAB_HISTORY = 25;

function getTabLabel(tabId) {
  return TAB_LABELS[tabId] || 'Previous Page';
}

function getRoleDefaultTab(auth) {
  if (auth.isSuperAdmin) return 'superadmin-dashboard';
  if (auth.isMaintenance) return 'tech-dashboard';
  if (auth.isFacultyOrStaff) return auth.isSupervisor ? 'supervisor-queue' : 'faculty-dashboard';
  if (auth.isCampusAdmin) return 'campus-admin-dashboard';
  if (auth.isAdmin) return 'executive-dashboard';
  return 'executive-dashboard';
}

function validateTabForAuth(tab, auth) {
  if (!tab || typeof tab !== 'string') return null;
  const cleanTab = tab.replace(/^#\/?/, '').trim();
  if (!cleanTab) return null;

  if (auth.isSuperAdmin) {
    return ALLOWED_TABS_BY_ROLE.superadmin.includes(cleanTab) ? cleanTab : null;
  }
  if (auth.isMaintenance) {
    return ALLOWED_TABS_BY_ROLE.maintenance.includes(cleanTab) ? cleanTab : null;
  }
  if (auth.isFacultyOrStaff) {
    const supervisorTabs = ['supervisor-queue', 'supervisor-approvals', 'supervisor-dashboard'];
    if (supervisorTabs.includes(cleanTab) && !auth.isSupervisor) return null;
    return ALLOWED_TABS_BY_ROLE.faculty.includes(cleanTab) ? cleanTab : null;
  }
  if (auth.isCampusAdmin) {
    return ALLOWED_TABS_BY_ROLE.campusAdmin.includes(cleanTab) ? cleanTab : null;
  }
  if (auth.isAdmin) {
    return ALLOWED_TABS_BY_ROLE.admin.includes(cleanTab) ? cleanTab : null;
  }
  return null;
}

function AppContent() {
  const auth = useAuth();
  const { currentUser, isSuperAdmin, isAdmin, isCampusAdmin, isMaintenance, isFacultyOrStaff } = auth;

  useEffect(() => {
    initSoundUnlock();
  }, []);

  useEffect(() => {
    setSoundEnabled(currentUser?.notifPrefs?.soundEffects ?? true);
  }, [currentUser?.notifPrefs?.soundEffects]);

  // Persist activeTab per tab via URL hash & sessionStorage, with per-user remembered
  // fallback only when reopening after browser restart with no hash/sessionStorage.
  const [activeTab, setActiveTabState] = useState(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash : '';
    const fromSession = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('fixit_active_tab') : null;

    const validatedHash = validateTabForAuth(hash, auth);
    if (validatedHash) return validatedHash;

    const validatedSession = validateTabForAuth(fromSession, auth);
    if (validatedSession) return validatedSession;

    try {
      const uid = auth.currentUser?.id;
      if (uid && typeof localStorage !== 'undefined' && localStorage.getItem('fixit_pdas_remembered_session_v1')) {
        const lastSaved = localStorage.getItem(`fixit_last_tab_v1_${uid}`);
        const validatedRemembered = validateTabForAuth(lastSaved, auth);
        if (validatedRemembered) return validatedRemembered;
      }
    } catch { }

    return getRoleDefaultTab(auth);
  });
  const [tabHistory, setTabHistory] = useState(() => {
    try {
      const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('fixit_tab_history') : null;
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((t) => Boolean(validateTabForAuth(t, auth))) : [];
    } catch {
      return [];
    }
  });
  const navEntrySourceRef = useRef(
    (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('fixit_nav_source')) || 'deep'
  );
  const navIdxRef = useRef(
    typeof window !== 'undefined' && Number.isFinite(window.history.state?.navIdx)
      ? window.history.state.navIdx
      : 0
  );
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const authRef = useRef(auth);
  authRef.current = auth;

  const [jobRequestStatus, setJobRequestStatusState] = useState(() => {
    return (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('fixit_job_request_status')) || 'all';
  });
  const [jobRequestResetSeq, setJobRequestResetSeq] = useState(0);

  const { setPendingScannedLocation, campusLocations, setTicketSearch } = useData();
  const setTicketSearchRef = useRef(setTicketSearch);
  setTicketSearchRef.current = setTicketSearch;

  const setJobRequestStatus = (status) => {
    setJobRequestStatusState(status);
    try {
      sessionStorage.setItem('fixit_job_request_status', status);
    } catch { }
  };

  const applyTab = (targetTab, { pushHistory = true, updateBrowserHistory = true, source = 'drilldown' } = {}) => {
    const currentAuth = authRef.current;
    const valid = validateTabForAuth(targetTab, currentAuth) || getRoleDefaultTab(currentAuth);
    const current = activeTabRef.current;

    // Clicking "Job Requests" directly from the sidebar/mobile nav should always
    // open "All Requests" rather than retaining an earlier drill-down filter (e.g. Pending Review).
    if (source === 'sidebar' && valid === 'job-requests') {
      setJobRequestStatus('all');
      setJobRequestResetSeq((n) => n + 1);
      try { sessionStorage.removeItem('fixit_job_request_category'); } catch { }
    }

    if (valid === current) return;

    if (setTicketSearchRef.current) setTicketSearchRef.current('');

    if (source === 'sidebar') {
      navEntrySourceRef.current = 'sidebar';
      setTabHistory([]);
      if (valid === 'faculty-tickets') {
        try {
          sessionStorage.removeItem('fixit_faculty_urgency_filter');
        } catch { }
      }
    } else {
      navEntrySourceRef.current = 'drilldown';
      if (pushHistory) {
        setTabHistory(prev => {
          if (prev[prev.length - 1] === current) return prev;
          const next = [...prev, current];
          return next.length > MAX_TAB_HISTORY ? next.slice(-MAX_TAB_HISTORY) : next;
        });
      }
    }

    activeTabRef.current = valid;
    startTransition(() => {
      setActiveTabState(valid);
    });

    try {
      sessionStorage.setItem('fixit_active_tab', valid);
      sessionStorage.setItem('fixit_nav_source', navEntrySourceRef.current);
      if (currentUser?.id && typeof localStorage !== 'undefined' && localStorage.getItem('fixit_pdas_remembered_session_v1')) {
        localStorage.setItem(`fixit_last_tab_v1_${currentUser.id}`, valid);
      }
      if (updateBrowserHistory && window.location.hash !== `#${valid}`) {
        const nextIdx = navIdxRef.current + 1;
        navIdxRef.current = nextIdx;
        window.history.pushState({ tab: valid, navIdx: nextIdx }, '', `#${valid}`);
      }
    } catch { }
  };

  const setActiveTab = (tabOrFn, options = {}) => {
    const nextTab = typeof tabOrFn === 'function' ? tabOrFn(activeTabRef.current) : tabOrFn;
    applyTab(nextTab, { pushHistory: true, updateBrowserHistory: true, ...options });
  };

  // Always start at the top of the page when switching between tabs/views
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    const scrollToTop = () => {
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      } catch {
        window.scrollTo(0, 0);
      }
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
      document.querySelectorAll('#main-content, .content-area, .app-content-column').forEach((el) => {
        if (el && typeof el.scrollTop === 'number') el.scrollTop = 0;
      });
    };
    scrollToTop();
    const rafId = window.requestAnimationFrame(scrollToTop);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeTab]);

  const goBack = () => {
    const currentAuth = authRef.current;
    const defaultTab = getRoleDefaultTab(currentAuth);
    let foundIdx = -1;
    for (let i = tabHistory.length - 1; i >= 0; i -= 1) {
      if (validateTabForAuth(tabHistory[i], currentAuth)) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx >= 0) {
      const target = tabHistory[foundIdx];
      setTabHistory(tabHistory.slice(0, foundIdx));
      applyTab(target, { pushHistory: false, updateBrowserHistory: false });
      try {
        window.history.replaceState({ tab: target, navIdx: navIdxRef.current }, '', `#${target}`);
      } catch { }
      return;
    }
    if (activeTabRef.current !== defaultTab) {
      setTabHistory([]);
      applyTab(defaultTab, { pushHistory: false, updateBrowserHistory: false });
      try {
        window.history.replaceState({ tab: defaultTab, navIdx: navIdxRef.current }, '', `#${defaultTab}`);
      } catch { }
    }
  };

  // QR deep-link detection:
  // - Logged out: save ?qr= into sessionStorage across login redirect.
  // - Logged in: resolve locally OR via live MySQL /api/lookups/qr/:code,
  //   route to a request-intake view if needed, and auto-open the form.
  const lastHandledQrRef = useRef('');

  useEffect(() => {
    let active = true;

    const processPendingQr = async () => {
      if (!currentUser) {
        const raw = getPendingScannedQr();
        if (raw) {
          savePendingScannedQr(raw);
          stripQrUrlParam();
        }
        lastHandledQrRef.current = '';
        return;
      }

      const raw = getPendingScannedQr();
      if (!raw || raw === lastHandledQrRef.current) return;
      lastHandledQrRef.current = raw;

      let resolved = resolveLocationFromQr(raw, campusLocations || []);
      if (!resolved) {
        resolved = await apiResolveCampusQr(raw);
      }

      if (!active) return;
      clearPendingScannedQr();

      if (!resolved) return;

      const intakeTab = isFacultyOrStaff
        ? 'faculty-dashboard'
        : isCampusAdmin
          ? 'campus-admin-dashboard'
          : isAdmin
            ? 'executive-dashboard'
            : null;

      if (intakeTab && activeTabRef.current !== intakeTab) {
        activeTabRef.current = intakeTab;
        setActiveTabState(intakeTab);
        try {
          window.history.replaceState(
            { tab: intakeTab, navIdx: navIdxRef.current },
            '',
            `#${intakeTab}`
          );
        } catch { }
      }

      setTimeout(() => {
        if (active) setPendingScannedLocation(resolved);
      }, 150);
    };

    processPendingQr();
    const onUrlChange = () => {
      processPendingQr();
    };
    window.addEventListener('hashchange', onUrlChange);
    window.addEventListener('popstate', onUrlChange);
    return () => {
      active = false;
      window.removeEventListener('hashchange', onUrlChange);
      window.removeEventListener('popstate', onUrlChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, isFacultyOrStaff, isCampusAdmin, isAdmin]);

  // Sidebar collapse control
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Track previous user ID to detect new login / account switch
  const prevUserIdRef = useRef(currentUser?.id || null);

  // Apply persisted display & accessibility preferences cleanly on load / user change
  useEffect(() => {
    applyDisplayPreferences(loadDisplayPreferences(currentUser?.displayPrefs));
  }, [currentUser?.id, currentUser?.displayPrefs]);

  // Sync activeTab with role authorization on account switch or session refresh
  useEffect(() => {
    if (!currentUser) {
      prevUserIdRef.current = null;
      setTabHistory([]);
      setMobileSidebarOpen(false);
      return;
    }

    const currentUserId = currentUser.id;
    const isNewLogin = prevUserIdRef.current !== currentUserId;
    prevUserIdRef.current = currentUserId;

    if (isNewLogin) {
      // On fresh login or switching accounts, ALWAYS land on the role's default dashboard
      const defaultTab = getRoleDefaultTab(auth);
      setMobileSidebarOpen(false);
      navEntrySourceRef.current = 'sidebar';
      setTabHistory([]);
      if (setTicketSearchRef.current) setTicketSearchRef.current('');
      activeTabRef.current = defaultTab;
      setActiveTabState(defaultTab);
      try {
        sessionStorage.setItem('fixit_active_tab', defaultTab);
        const currentIdx = Number.isFinite(window.history.state?.navIdx)
          ? window.history.state.navIdx
          : navIdxRef.current;
        navIdxRef.current = currentIdx;
        if (
          window.location.hash !== `#${defaultTab}` ||
          window.history.state?.tab !== defaultTab ||
          !Number.isFinite(window.history.state?.navIdx)
        ) {
          window.history.replaceState({ tab: defaultTab, navIdx: currentIdx }, '', `#${defaultTab}`);
        }
      } catch { }
      return;
    }

    const hash = typeof window !== 'undefined' ? window.location.hash : '';
    const validatedFromHash = validateTabForAuth(hash, auth);
    const validatedCurrent = validateTabForAuth(activeTabRef.current, auth);

    const targetTab = validatedFromHash || validatedCurrent || getRoleDefaultTab(auth);
    setTabHistory(prev => prev.filter(t => Boolean(validateTabForAuth(t, auth))));
    if (targetTab !== activeTabRef.current) {
      activeTabRef.current = targetTab;
      setActiveTabState(targetTab);
    }

    try {
      sessionStorage.setItem('fixit_active_tab', targetTab);
      sessionStorage.setItem('fixit_nav_source', navEntrySourceRef.current);
      sessionStorage.setItem('fixit_tab_history', JSON.stringify(tabHistory));
      if (currentUser?.id && typeof localStorage !== 'undefined' && localStorage.getItem('fixit_pdas_remembered_session_v1')) {
        localStorage.setItem(`fixit_last_tab_v1_${currentUser.id}`, targetTab);
      }
      const currentIdx = Number.isFinite(window.history.state?.navIdx)
        ? window.history.state.navIdx
        : navIdxRef.current;
      navIdxRef.current = currentIdx;
      if (
        window.location.hash !== `#${targetTab}` ||
        window.history.state?.tab !== targetTab ||
        !Number.isFinite(window.history.state?.navIdx)
      ) {
        window.history.replaceState({ tab: targetTab, navIdx: currentIdx }, '', `#${targetTab}`);
      }
    } catch { }
  }, [currentUser?.id, currentUser?.role, auth.isSuperAdmin, auth.isAdmin, auth.isCampusAdmin, auth.isMaintenance, auth.isFacultyOrStaff, auth.isSupervisor]);

  // Keep per-tab history & active tab flushed across laptop sleep / pagehide
  useEffect(() => {
    try {
      sessionStorage.setItem('fixit_tab_history', JSON.stringify(tabHistory));
    } catch { }
  }, [tabHistory]);

  useEffect(() => {
    if (!currentUser?.id) return undefined;
    const flushTabState = () => {
      try {
        sessionStorage.setItem('fixit_active_tab', activeTabRef.current);
        sessionStorage.setItem('fixit_nav_source', navEntrySourceRef.current);
        if (typeof localStorage !== 'undefined' && localStorage.getItem('fixit_pdas_remembered_session_v1')) {
          localStorage.setItem(`fixit_last_tab_v1_${currentUser.id}`, activeTabRef.current);
        }
      } catch { }
    };
    window.addEventListener('pagehide', flushTabState);
    document.addEventListener('visibilitychange', flushTabState);
    return () => {
      window.removeEventListener('pagehide', flushTabState);
      document.removeEventListener('visibilitychange', flushTabState);
    };
  }, [currentUser?.id]);

  // Handle browser Back / Forward navigation buttons and URL hash edits
  useEffect(() => {
    const syncFromBrowser = (event) => {
      const candidate = event?.state?.tab || window.location.hash;
      const valid = validateTabForAuth(candidate, authRef.current);
      const eventIdx = event?.state?.navIdx ?? window.history.state?.navIdx;
      const prevIdx = navIdxRef.current;
      if (Number.isFinite(eventIdx)) {
        navIdxRef.current = eventIdx;
      }
      if (!valid || valid === activeTabRef.current) return;

      const current = activeTabRef.current;
      if (Number.isFinite(eventIdx) && eventIdx > prevIdx) {
        setTabHistory(prev => {
          if (prev[prev.length - 1] === current) return prev;
          const next = [...prev, current];
          return next.length > MAX_TAB_HISTORY ? next.slice(-MAX_TAB_HISTORY) : next;
        });
      } else {
        setTabHistory(prev => {
          const idx = prev.lastIndexOf(valid);
          return idx >= 0 ? prev.slice(0, idx) : prev;
        });
      }
      applyTab(valid, { pushHistory: false, updateBrowserHistory: false });
    };
    window.addEventListener('popstate', syncFromBrowser);
    window.addEventListener('hashchange', syncFromBrowser);
    return () => {
      window.removeEventListener('popstate', syncFromBrowser);
      window.removeEventListener('hashchange', syncFromBrowser);
    };
  }, [currentUser?.id, currentUser?.role, auth.isSuperAdmin, auth.isAdmin, auth.isCampusAdmin, auth.isMaintenance, auth.isFacultyOrStaff, auth.isSupervisor]);

  // If user is not logged in, show the dedicated FixIT Institutional Landing & Login Page
  if (!currentUser) {
    return (
      <>
        <BackendStatus />
        <LoginPage />
      </>
    );
  }

  const defaultTab = getRoleDefaultTab(auth);
  const previousTab = tabHistory.length > 0
    ? tabHistory[tabHistory.length - 1]
    : (activeTab !== defaultTab ? defaultTab : null);
  const canGoBack = navEntrySourceRef.current !== 'sidebar' && (tabHistory.length > 0 || activeTab !== defaultTab);
  const backLabel = previousTab ? `Back to ${getTabLabel(previousTab)}` : 'Back';
  const routeBackProps = {
    onBack: canGoBack ? goBack : undefined,
    canGoBack,
    previousTab,
    backLabel
  };

  const shellProps = {
    activeTab,
    setActiveTab,
    sidebarCollapsed,
    setSidebarCollapsed,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    currentUser,
  };

  if (isSuperAdmin) {
    return (
      <RoleAppShell roleKey="superadmin" showQrFallbackHost {...shellProps}>
        <SuperAdminRoutes activeTab={activeTab} onTabChange={setActiveTab} {...routeBackProps} />
      </RoleAppShell>
    );
  }

  if (isFacultyOrStaff) {
    return (
      <RoleAppShell roleKey="faculty" {...shellProps}>
        <FacultyRoutes activeTab={activeTab} onTabChange={setActiveTab} {...routeBackProps} />
      </RoleAppShell>
    );
  }

  if (isCampusAdmin) {
    return (
      <RoleAppShell roleKey="campusadmin" {...shellProps}>
        <CampusAdminRoutes activeTab={activeTab} onTabChange={setActiveTab} {...routeBackProps} />
      </RoleAppShell>
    );
  }

  if (isMaintenance) {
    return (
      <RoleAppShell roleKey="maintenance" showQrFallbackHost {...shellProps}>
        <MaintenanceRoutes activeTab={activeTab} onTabChange={setActiveTab} {...routeBackProps} />
      </RoleAppShell>
    );
  }

  return (
    <RoleAppShell roleKey="admin" {...shellProps}>
      <AdminRoutes
        activeTab={activeTab}
        onTabChange={setActiveTab}
        jobRequestStatus={jobRequestStatus}
        setJobRequestStatus={setJobRequestStatus}
        jobRequestResetSeq={jobRequestResetSeq}
        {...routeBackProps}
      />
    </RoleAppShell>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <DataProvider>
          <ErrorBoundary>
            <AppContent />
          </ErrorBoundary>
        </DataProvider>
      </AuthProvider>
    </ToastProvider>
  );
}

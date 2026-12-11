import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { apiLogin, apiLogout, apiGetMe, apiRefreshTabSession, getJwtExpiryMs, getToken, isJwtUnexpired, setToken, normalizeUser, apiRequestPasswordReset, apiVerifyResetCode, apiVerifyAndResetPassword } from '../backend/api';

const SESSION_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const SHORT_TOKEN_RENEW_WINDOW_MS = 4 * 60 * 60 * 1000;
const REMEMBERED_TOKEN_RENEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const AuthContext = createContext();

// NOTE: Role shortcuts fill in the email only — passwords are NEVER stored
// or displayed in the client. Real login always goes through the backend.
// Seeded demo accounts are created via Register + admin approval
// (or npm run seed:admin for the admin one).
export const TEST_PERSONAS = [
  {
    key: 'superadmin',
    roleName: 'Super Administrator',
    title: 'Super Administrator',
    email: 'superadmin@gmail.com',
    iconText: '👑',
  },
  {
    key: 'admin',
    roleName: 'PDAS Director',
    title: 'PDAS Director',
    email: 'admin@gmail.com',
    iconText: '🛡️',
  },
  {
    key: 'campus_admin',
    roleName: 'Campus Administrator',
    title: 'Campus Administrator',
    email: 'campusadmin@gmail.com',
    iconText: '🏷️',
  },
  {
    key: 'faculty',
    roleName: 'Faculty',
    title: 'Faculty / College Dean',
    email: 'faculty@gmail.com',
    iconText: '🎓',
  },
  {
    key: 'staff',
    roleName: 'Staff',
    title: 'Laboratory Property Custodian',
    email: 'staff@gmail.com',
    iconText: '💼',
  },
  {
    key: 'maintenance',
    roleName: 'Maintenance Personnel',
    title: 'Lead Maintenance Specialist',
    email: 'maintenance@gmail.com',
    iconText: '🔧',
  },
];

const USER_STORAGE_KEY = 'fixit_pdas_active_user_v3';
const REMEMBERED_SESSION_KEY = 'fixit_pdas_remembered_session_v1';
const TAB_OWNED_TOKEN_KEY = 'fixit_pdas_tab_owned_v1';

const clearRememberedSession = () => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(REMEMBERED_SESSION_KEY);
    }
  } catch { /* private browsing */ }
};

const writeRememberedSession = (token, user) => {
  try {
    if (typeof localStorage === 'undefined' || !token || !user) return;
    localStorage.setItem(REMEMBERED_SESSION_KEY, JSON.stringify({ token, user }));
  } catch { /* private browsing */ }
};

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(() => {
    // 1. Prefer the active session pinned to this browser tab (sessionStorage).
    const tabToken = getToken();
    try {
      const savedTabUser = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(USER_STORAGE_KEY) : null;
      if (tabToken && savedTabUser) {
        return normalizeUser(JSON.parse(savedTabUser));
      }
    } catch {
      return null;
    }

    // 2. If this tab is brand new (empty sessionStorage), check for a valid
    // "Remember me" session so closing and reopening the browser stays signed in.
    try {
      if (typeof localStorage === 'undefined') return null;
      const rawRemembered = localStorage.getItem(REMEMBERED_SESSION_KEY);
      if (!rawRemembered) return null;
      const parsed = JSON.parse(rawRemembered);
      if (parsed?.token && parsed?.user && isJwtUnexpired(parsed.token)) {
        setToken(parsed.token);
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(TAB_OWNED_TOKEN_KEY, '0');
        }
        return normalizeUser(parsed.user);
      }
      localStorage.removeItem(REMEMBERED_SESSION_KEY);
    } catch {
      clearRememberedSession();
    }
    return null;
  });

  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

  useEffect(() => {
    try {
      if (typeof sessionStorage === 'undefined') return;
      if (currentUser) {
        sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(currentUser));
      } else {
        sessionStorage.removeItem(USER_STORAGE_KEY);
      }
    } catch { /* private browsing */ }
  }, [currentUser]);

  // If this tab hydrated from a "Remember me" session, silently exchange it for
  // its own tab-specific JWT so signing out in one tab never revokes another tab.
  const currentUserId = currentUser?.id ?? null;
  useEffect(() => {
    if (!currentUserId) return undefined;
    let isRememberedClone = false;
    try {
      isRememberedClone = typeof sessionStorage !== 'undefined' && sessionStorage.getItem(TAB_OWNED_TOKEN_KEY) === '0';
    } catch {
      isRememberedClone = false;
    }
    if (!isRememberedClone) return undefined;

    let cancelled = false;
    const expectedId = currentUserId;
    apiRefreshTabSession(true)
      .then((fresh) => {
        if (cancelled || !fresh?.token || !fresh?.user) return;
        setToken(fresh.token);
        try {
          if (typeof sessionStorage !== 'undefined') {
            sessionStorage.setItem(TAB_OWNED_TOKEN_KEY, '1');
          }
        } catch { /* private browsing */ }
        writeRememberedSession(fresh.token, fresh.user);
        setCurrentUser((prev) => (prev && prev.id === expectedId ? fresh.user : prev));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401 || err?.status === 403) {
          clearRememberedSession();
          setToken(null);
          try {
            if (typeof sessionStorage !== 'undefined') {
              sessionStorage.removeItem(TAB_OWNED_TOKEN_KEY);
            }
          } catch { /* private browsing */ }
          setCurrentUser((prev) => (prev && prev.id === expectedId ? null : prev));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  const performSignOut = ({ clearRemembered = true } = {}) => {
    let ownsToken = true;
    try {
      ownsToken = typeof sessionStorage === 'undefined' || sessionStorage.getItem(TAB_OWNED_TOKEN_KEY) !== '0';
    } catch {
      ownsToken = true;
    }
    if (ownsToken) {
      apiLogout();
    }
    const signingOutUserId = currentUser?.id;
    setToken(null);
    setCurrentUser(null);
    if (clearRemembered) {
      clearRememberedSession();
      try {
        if (signingOutUserId && typeof localStorage !== 'undefined') {
          localStorage.removeItem(`fixit_last_tab_v1_${signingOutUserId}`);
        }
      } catch { /* private browsing */ }
    }
    // Clear only this tab's session keys so other open browser tabs remain intact.
    try {
      if (typeof sessionStorage !== 'undefined') {
        [
          TAB_OWNED_TOKEN_KEY,
          'fixit_active_tab',
          'fixit_tab_history',
          'fixit_nav_source',
          'fixit_settings_tab',
          'fixit_user_mgmt_tab',
          'fixit_job_request_status',
          'fixit_official_docs_type',
          'fixit_archive_section',
          `fixit_comm_state_${signingOutUserId || 'guest'}`,
          'fixit_pdas_messages_v4',
          'fixit_pdas_evaluations_v3',
          'fixit_pdas_calendar_v3',
        ].forEach((k) => sessionStorage.removeItem(k));
      }
    } catch { /* private browsing */ }
  };

  const hasRememberedSessionFor = (userId) => {
    try {
      if (typeof localStorage === 'undefined') return false;
      const raw = localStorage.getItem(REMEMBERED_SESSION_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Boolean(parsed?.token && parsed?.user && (userId == null || Number(parsed.user.id) === Number(userId)));
    } catch {
      return false;
    }
  };

  // Wake & sliding session renewal: never log out just because the laptop slept
  // or sat idle; silently renew valid tokens before expiry when the tab wakes.
  const refreshingSessionRef = useRef(false);
  useEffect(() => {
    if (!currentUserId) return undefined;

    const ensureFreshSession = async () => {
      if (refreshingSessionRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const remembered = hasRememberedSessionFor(currentUserId);
      let activeToken = getToken();

      // If this tab's session token expired while the laptop slept, check if a
      // valid remembered session exists first before requesting fresh credentials.
      if ((!activeToken || !isJwtUnexpired(activeToken)) && remembered) {
        try {
          const parsed = JSON.parse(localStorage.getItem(REMEMBERED_SESSION_KEY) || 'null');
          if (parsed?.token && isJwtUnexpired(parsed.token)) {
            activeToken = parsed.token;
            setToken(activeToken);
          }
        } catch { /* ignore */ }
      }

      if (!activeToken) return;
      const expMs = getJwtExpiryMs(activeToken);
      if (expMs == null) return;

      const remainingMs = expMs - Date.now();
      const renewWindowMs = remembered ? REMEMBERED_TOKEN_RENEW_WINDOW_MS : SHORT_TOKEN_RENEW_WINDOW_MS;
      if (remainingMs > renewWindowMs) return;

      if (!isJwtUnexpired(activeToken)) {
        // Session genuinely expired past JWT lifetime — prompt re-auth in-place
        // without wiping the current route hash or unsaved form drafts.
        setIsLoginModalOpen(true);
        return;
      }

      refreshingSessionRef.current = true;
      try {
        const fresh = await apiRefreshTabSession(remembered);
        if (fresh?.token && fresh?.user) {
          setToken(fresh.token);
          try {
            if (typeof sessionStorage !== 'undefined') {
              sessionStorage.setItem(TAB_OWNED_TOKEN_KEY, '1');
            }
          } catch { /* private browsing */ }
          if (remembered) {
            writeRememberedSession(fresh.token, fresh.user);
          }
          setCurrentUser((prev) => (prev && prev.id === currentUserId ? fresh.user : prev));
        }
      } catch (err) {
        if (err?.status === 401 || err?.status === 403) {
          setIsLoginModalOpen(true);
        }
      } finally {
        refreshingSessionRef.current = false;
      }
    };

    const timer = window.setInterval(ensureFreshSession, SESSION_CHECK_INTERVAL_MS);
    const onWake = () => { ensureFreshSession(); };
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);
    window.addEventListener('pageshow', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
      window.removeEventListener('pageshow', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [currentUserId]);

  // Previously this bypassed login entirely and faked an admin session.
  // That's not safe against a real database of real accounts, so it now
  // just opens the login form instead.
  const loginAsAdmin = async () => {
    setIsLoginModalOpen(true);
    return false;
  };

  const loginWithCredentials = async (email, password, role, rememberMe = false) => {
    try {
      const shouldRemember = Boolean(rememberMe);
      const { token, user } = await apiLogin(email, password, role, shouldRemember);
      setToken(token);
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(TAB_OWNED_TOKEN_KEY, '1');
        }
        if (shouldRemember) {
          writeRememberedSession(token, user);
        } else {
          clearRememberedSession();
        }
      } catch { /* private browsing */ }
      setCurrentUser(user);
      setIsLoginModalOpen(false);
      return { success: true, user };
    } catch (err) {
      return { success: false, error: err.message || 'Authentication failed. Please check your credentials.' };
    }
  };

  const logout = () => {
    performSignOut({ clearRemembered: true });
  };

  const switchUser = (userObj) => {
    setCurrentUser(userObj);
  };

  // Rehydrate the active user profile from MySQL on mount/reload so saved name,
  // role, and profile changes always survive browser refreshes and restarts.
  useEffect(() => {
    if (!currentUserId || !getToken()) return undefined;
    let cancelled = false;
    const expectedId = currentUserId;
    apiGetMe()
      .then((freshUser) => {
        if (cancelled || !freshUser || Number(freshUser.id) !== Number(expectedId)) return;
        setCurrentUser((prev) => {
          if (!prev || Number(prev.id) !== Number(expectedId)) return prev;
          const merged = normalizeUser({
            ...prev,
            ...freshUser,
            // Preserve client-only UI prefs while letting MySQL own profile identity fields
            notifPrefs: prev.notifPrefs,
            displayPrefs: prev.displayPrefs,
          });
          try {
            if (typeof sessionStorage !== 'undefined') {
              sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(merged));
            }
            if (typeof localStorage !== 'undefined') {
              const raw = localStorage.getItem(REMEMBERED_SESSION_KEY);
              if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed?.token && Number(parsed?.user?.id) === Number(merged.id)) {
                  writeRememberedSession(parsed.token, merged);
                }
              }
            }
          } catch { /* private browsing */ }
          return merged;
        });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401 || err?.status === 403) {
          setIsLoginModalOpen(true);
        }
      });
    return () => { cancelled = true; };
  }, [currentUserId]);

  const updateCurrentUser = (updatedFields) => {
    setCurrentUser(prev => {
      if (!prev) return prev;
      const next = normalizeUser({ ...prev, ...updatedFields });
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(next));
        }
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem(REMEMBERED_SESSION_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.token && Number(parsed?.user?.id) === Number(next.id)) {
              writeRememberedSession(parsed.token, next);
            }
          }
        }
      } catch { /* private browsing */ }
      return next;
    });
  };

  const requestPasswordReset = async (email) => {
    try {
      const res = await apiRequestPasswordReset(email);
      return { success: true, message: res.message };
    } catch (err) {
      return { success: false, error: err.message || 'Failed to send verification code.' };
    }
  };

  const verifyResetCode = async (email, otp) => {
    try {
      const res = await apiVerifyResetCode(email, otp);
      return { success: true, message: res.message };
    } catch (err) {
      return { success: false, error: err.message || 'Incorrect verification code. Please check your Gmail.' };
    }
  };

  const verifyAndResetPassword = async (email, otp, newPassword) => {
    try {
      const res = await apiVerifyAndResetPassword(email, otp, newPassword);
      return { success: true, message: res.message };
    } catch (err) {
      return { success: false, error: err.message || 'Failed to verify code and reset password.' };
    }
  };

  // Kept for backward compatibility
  const resetPassword = async (_email, _newPassword) => {
    return { success: false, error: 'Please use the 2-step Gmail verification code to reset your password.' };
  };

  const normalizedRole = String(currentUser?.role || currentUser?.userType || '').toLowerCase();
  const isSuperAdmin = Boolean(currentUser && (normalizedRole === 'superadmin' || normalizedRole === 'super_admin'));
  const isCampusAdmin = Boolean(currentUser && (normalizedRole === 'campus_admin' || normalizedRole === 'campus_administrator'));
  // A user is a supervisor if their role is 'supervisor' OR they have the
  // is_supervisor designation flag set by an admin (faculty/staff users who
  // also serve as program heads / department heads).
  const isSupervisor = Boolean(currentUser && (
    normalizedRole === 'supervisor' ||
    currentUser.is_supervisor ||
    currentUser.isSupervisor
  ));
  const isAdmin = Boolean(currentUser && (normalizedRole === 'admin' || currentUser.isAdmin));
  const isFaculty = Boolean(currentUser && normalizedRole === 'faculty');
  const isStaff = Boolean(currentUser && normalizedRole === 'staff');
  const isMaintenance = Boolean(currentUser && (normalizedRole === 'technician' || normalizedRole === 'maintenance'));
  const isFacultyOrStaff = Boolean(isFaculty || isStaff || normalizedRole === 'supervisor');


  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAdmin,
        isSuperAdmin,
        isCampusAdmin,
        isSupervisor,
        isFaculty,
        isStaff,
        isMaintenance,
        isFacultyOrStaff,
        loginAsAdmin,
        loginWithCredentials,
        switchUser,
        updateCurrentUser,
        resetPassword,
        requestPasswordReset,
        verifyResetCode,
        verifyAndResetPassword,
        logout,
        isLoginModalOpen,
        setIsLoginModalOpen,
        TEST_PERSONAS,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

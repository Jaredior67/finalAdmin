import { toLocalISODate } from '../context/dataMappers';
import { extractRawQrParam } from '../utils/qrLocationResolver';

const resolveApiBase = () => {
  // 1. Explicit override via Vite env var (highest priority)
  if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_HOST) {
    // VITE_API_HOST should include protocol and hostname, e.g., http://192.168.254.154
    // Append /api if not already present
    const base = import.meta.env.VITE_API_HOST.replace(/\/+$/, '');
    return `${base}/api`;
  }
  if (typeof window !== 'undefined') {
    const { hostname, port } = window.location;
    // Served directly by the backend on port 5000 — use relative path
    if (port === '5000') {
      return '/api';
    }
    // Served through Vite dev server (port 5173, 5174, etc. or Vite DEV mode).
    // Vite proxies /api to port 5000 automatically on the host. Using '/api'
    // prevents mobile devices from failing if port 5000 is blocked by Windows Firewall.
    const isViteDev = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) ||
      port === '5173' || port === '5174';
    if (isViteDev) {
      return '/api';
    }
    // Served through Apache (port 80/443) in production — the backend runs
    // on the same host on port 5000. Using hostname (not "localhost") means
    // a phone on the LAN hitting http://192.168.x.x/ will call
    // http://192.168.x.x:5000/api instead of the unreachable
    // http://localhost:5000/api.
    return `http://${hostname}:5000/api`;
  }
  return 'http://localhost:5000/api';
};

const API_BASE = resolveApiBase();
const TOKEN_STORAGE_KEY = 'fixit_pdas_token_v1';

const normalizeRole = (value) => {
  const role = String(value || '').trim().toLowerCase();
  if (!role) return 'faculty';
  if (['admin', 'administrator'].includes(role)) return 'admin';
  if (['campus_admin', 'campus administrator', 'approver'].includes(role)) return 'campus_admin';
  if (['supervisor', 'immediate supervisor', 'dept head', 'department head'].includes(role)) return 'supervisor';
  if (['faculty', 'faculty member', 'teacher', 'instructor'].includes(role)) return 'faculty';
  if (['staff', 'administrative staff', 'staff member', 'employee'].includes(role)) return 'staff';
  if (['maintenance', 'technician', 'tech', 'maintenance personnel'].includes(role)) return 'maintenance';
  return role;
};

const normalizeRoleTitle = (role) => {
  switch (role) {
    case 'superadmin':
      return 'Super Administrator';
    case 'admin':
      return 'PDAS Director';
    case 'campus_admin':
      return 'Campus Administrator';
    case 'supervisor':
      return 'Immediate Supervisor';
    case 'maintenance':
    case 'technician':
      return 'Maintenance Personnel';
    case 'staff':
      return 'Staff';
    case 'faculty':
    default:
      return 'Faculty';
  }
};

export const normalizeUser = (user) => {
  if (!user) return null;

  const firstName = user.first_name ?? user.firstName ?? '';
  const middleName = user.middle_name ?? user.middleName ?? '';
  const lastName = user.last_name ?? user.lastName ?? '';
  const extName = user.ext_name ?? user.extName ?? '';
  const role = normalizeRole(user.role ?? user.userType ?? user.user_type);
  const computedName = [firstName, middleName, lastName, extName].filter(Boolean).join(' ').trim();
  const displayName = computedName || user.name || user.email || 'User';

  const rawStatus = String(user.status || 'Active').trim().toLowerCase();
  const normalizedStatus = rawStatus === 'inactive' || rawStatus === 'suspended' ? 'Inactive' : 'Active';
  const customRoleTitle = String(user.role_title ?? user.roleTitle ?? '').trim();

  return {
    ...user,
    id: user.id,
    firstName,
    middleName,
    lastName,
    extName,
    name: displayName,
    initial: (firstName || displayName || 'U').charAt(0).toUpperCase(),
    email: user.email || user.gmail || '',
    department: user.department || '',
    office: user.office || '',
    contactNumber: user.contact_number ?? user.contactNumber ?? user.phone ?? '',
    altEmail: user.alt_email ?? user.altEmail ?? '',
    bio: user.bio ?? '',
    avatarColor: user.avatar_color ?? user.avatarColor ?? '',
    gender: user.gender || '',
    address: user.address || '',
    birthday: user.birthday || '',
    age: user.age || null,
    idPhotoUrl: user.id_photo_url ?? user.idPhotoUrl ?? user.idPreviewUrl ?? '',
    avatarUrl: user.avatarUrl || user.id_photo_url || user.idPhotoUrl || '',
    idNumber: user.id_number ?? user.idNumber ?? '',
    role,
    userType: user.userType ?? user.user_type ?? role,
    roleTitle: customRoleTitle || normalizeRoleTitle(role),
    title: customRoleTitle || user.title || normalizeRoleTitle(role),
    status: normalizedStatus,
    availabilityStatus: user.availability_status ?? user.availabilityStatus ?? 'available',
    specialization: (role === 'maintenance' || role === 'technician') ? (user.specialization ?? user.trade ?? '') : '',
    // Supervisor designation — the DB column is is_supervisor (0/1).
    // Normalize to a boolean so every consumer (table badge, edit checkbox)
    // can just do Boolean(user.isSupervisor) without knowing the DB shape.
    isSupervisor: Boolean(user.is_supervisor ?? user.isSupervisor),
    is_supervisor: user.is_supervisor ?? (user.isSupervisor ? 1 : 0),
    supervisorId: user.supervisor_id ?? user.supervisorId ?? null,
    supervisorName: user.supervisor_name ?? user.supervisorName ?? null,
    termStartYear: user.term_start_year ?? user.termStartYear ?? null,
    termEndYear: user.term_end_year ?? user.termEndYear ?? null,
    academicRank: user.academic_rank ?? user.academicRank ?? '',
  };
};

const normalizeRegistration = (row) => {
  if (!row) return null;
  const firstName = row.first_name ?? row.firstName ?? '';
  const middleName = row.middle_name ?? row.middleName ?? '';
  const lastName = row.last_name ?? row.lastName ?? '';
  const extName = row.ext_name ?? row.extName ?? '';
  const computedName = [firstName, middleName, lastName, extName].filter(Boolean).join(' ').trim();
  return {
    ...row,
    firstName,
    middleName,
    lastName,
    extName,
    name: row.name || computedName,
    gmail: row.email || row.gmail || '',
    email: row.email || row.gmail || '',
    contactNumber: row.contact_number ?? row.contactNumber ?? row.phone ?? '',
    department: row.department || '',
    office: row.office || '',
    gender: row.gender || '',
    address: row.address || '',
    birthday: row.birthday || '',
    age: row.age || null,
    idNumber: row.id_number ?? row.idNumber ?? '',
    idPhotoUrl: row.id_photo_url ?? row.idPhotoUrl ?? row.idPreviewUrl ?? '',
    reason: row.rejection_reason ?? row.reason ?? '',
  };
};

export const getToken = () => {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(TOKEN_STORAGE_KEY) : null;
  } catch {
    return null;
  }
};

export const setToken = (token) => {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    if (!token) return;
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage errors in private/SSR environments
  }
};

export const setAuthToken = setToken;

const REQUEST_TIMEOUT_MS = 20000;
const WAKE_RETRY_DELAY_MS = 250;

async function fetchWithTimeout(url, fetchOptions) {
  if (fetchOptions.signal || typeof AbortController === 'undefined') {
    return fetch(url, fetchOptions);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...fetchOptions, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function request(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const method = String(options.method || 'GET').toUpperCase();
  const canRetryOnWake = (method === 'GET' || method === 'HEAD') && !options.skipWakeRetry;

  let response;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      response = await fetchWithTimeout(`${API_BASE}${path}`, {
        ...options,
        headers,
      });
      break;
    } catch {
      if (attempt === 0 && canRetryOnWake) {
        await new Promise((resolve) => setTimeout(resolve, WAKE_RETRY_DELAY_MS));
        continue;
      }
      const err = new Error(
        'Cannot reach the backend server. Make sure it is running via XAMPP and start-dev.bat.'
      );
      // No response at all — a network failure rather than a rejection, so the
      // status is 0 and callers can tell "retry later" from "this is wrong".
      err.status = 0;
      err.isNetworkError = true;
      throw err;
    }
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload?.message || payload?.error || 'Request failed.';
    const err = new Error(message);
    // Carrying the status lets callers react differently: a 4xx means the
    // request itself is wrong and retrying it will fail the same way, while a
    // 5xx or a 0 is worth another attempt later.
    err.status = response.status;
    err.payload = payload;
    throw err;
  }

  return payload;
}

export const apiLogin = async (email, password, role, rememberMe = false) => {
  const payload = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, role, rememberMe: Boolean(rememberMe) }),
  });

  return {
    token: payload.token,
    user: normalizeUser(payload.user),
  };
};

export const getJwtExpiryMs = (token) => {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '=');
    const jsonStr = typeof atob === 'function'
      ? atob(padded)
      : Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(jsonStr);
    if (!payload || typeof payload.exp !== 'number') return null;
    return payload.exp * 1000;
  } catch {
    return null;
  }
};

export const isJwtUnexpired = (token) => {
  const expMs = getJwtExpiryMs(token);
  return expMs !== null && expMs > Date.now() + 5000;
};

export const apiGetMe = async () => {
  const payload = await request('/auth/me');
  return payload?.user ? normalizeUser(payload.user) : null;
};

export const apiRefreshTabSession = async (rememberMe = true) => {
  const payload = await request('/auth/session-token', {
    method: 'POST',
    body: JSON.stringify({ rememberMe: Boolean(rememberMe) }),
  });

  return {
    token: payload.token,
    user: normalizeUser(payload.user),
  };
};

// Phase 2: best-effort server-side session invalidation. Never blocks local
// sign-out (e.g. when offline) — the token is always discarded client-side.
export const apiLogout = async () => {
  try {
    await request('/auth/logout', { method: 'POST' });
  } catch {
    // Offline or already invalid — local sign-out still proceeds.
  }
};

export const apiRegister = async (regData = {}) => {
  const isSup = Boolean(regData.isSupervisor || regData.is_supervisor || regData.userType === 'Supervisor' || regData.role === 'supervisor');
  const rawRole = normalizeRole(regData.role ?? regData.userType ?? regData.user_type);
  const mappedRole = (isSup || rawRole === 'supervisor') ? 'faculty' : rawRole;
  const payload = {
    firstName: regData.firstName ?? regData.first_name ?? '',
    middleName: regData.middleName ?? regData.middle_name ?? '',
    lastName: regData.lastName ?? regData.last_name ?? '',
    idNumber: regData.idNumber ?? regData.id_number ?? null,
    email: regData.email ?? regData.gmail ?? '',
    password: regData.password ?? '',
    role: mappedRole,
    department: regData.department || null,
    office: regData.office || null,
    contactNumber: regData.contactNumber ?? regData.contact_number ?? regData.phone ?? null,
    gender: regData.gender || null,
    address: regData.address || null,
    birthday: regData.birthday || null,
    age: regData.age || null,
    idPhotoUrl: regData.idPhotoUrl ?? regData.idPreviewUrl ?? null,
    // RA 10173 consent timestamp. The server rejects registration without it.
    consentAt: regData.consentAt ?? null,
    isSupervisor: isSup,
    is_supervisor: isSup ? 1 : 0,
  };

  return request('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
};

/**
 * Public status lookup for an applicant who has no account yet.
 *
 * Resolves to `{ status: 'pending' | 'approved' | 'rejected' | 'not_found',
 * reason, submittedAt, reviewedAt }`. An applicant cannot sign in before the
 * administrator approves them, so this is the only handle they have on their
 * own application — in particular, the rejection reason that the administrator
 * typed would otherwise never reach them.
 */
export const apiGetRegistrationStatus = async (email) => {
  const query = encodeURIComponent(String(email || '').trim());
  if (!query) return { status: 'not_found' };
  const payload = await request(`/auth/registration-status?email=${query}`);
  return payload && typeof payload === 'object' ? payload : { status: 'not_found' };
};

export const apiGetUsers = async () => {
  const payload = await request('/users');
  return Array.isArray(payload) ? payload.map(normalizeUser) : [];
};

export const apiGetMessageParticipants = async () => {
  const payload = await request('/messages/participants');
  return Array.isArray(payload) ? payload.map(normalizeUser) : [];
};

export const apiSendContactMessage = async ({ name, email, message, subject }) => {
  return request('/messages/contact', {
    method: 'POST',
    body: JSON.stringify({ name, email, message, subject }),
  });
};

export const apiSendMessage = async ({ recipientId, subject, body, controlNo = null }) => {
  return request('/messages', {
    method: 'POST',
    body: JSON.stringify({ recipientId, subject, body, controlNo }),
  });
};

export const apiEditMessage = async (id, body) => {
  return request(`/messages/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ body }),
  });
};

export const apiDeleteMessage = async (id) => {
  return request(`/messages/${id}`, {
    method: 'DELETE',
  });
};

export const apiGetMessages = async () => {
  const payload = await request('/messages');
  return Array.isArray(payload) ? payload : [];
};

export const apiGetMessageThread = async (id) => {
  return request(`/messages/${id}`);
};

export const apiReplyMessage = async (id, body) => {
  return request(`/messages/${id}/replies`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
};

export const apiEditReply = async (messageId, replyId, body) => {
  return request(`/messages/${messageId}/replies/${replyId}`, {
    method: 'PUT',
    body: JSON.stringify({ body }),
  });
};

export const apiDeleteReply = async (messageId, replyId) => {
  return request(`/messages/${messageId}/replies/${replyId}`, {
    method: 'DELETE',
  });
};

export const apiMarkMessageRead = async (id) => {
  return request(`/messages/${id}/read`, {
    method: 'PUT',
  });
};

export const apiGetPendingRegistrations = async () => {
  const payload = await request('/users/registrations?status=pending');
  return Array.isArray(payload) ? payload.map(normalizeRegistration) : [];
};

export const apiGetRejectedRegistrations = async () => {
  const payload = await request('/users/registrations?status=rejected');
  return Array.isArray(payload) ? payload.map(normalizeRegistration) : [];
};

export const apiApproveRegistration = async (regId) => request(`/users/registrations/${regId}/approve`, { method: 'PUT' });

export const apiRejectRegistration = async (regId, reason = 'Application details could not be verified by PDAS.') =>
  request(`/users/registrations/${regId}/reject`, {
    method: 'PUT',
    body: JSON.stringify({ reason }),
  });

/* ---------------------------------------------------------------------------
   Audit trail. The Approval History page used to read a localStorage array that
   nothing ever wrote to, so it rendered an empty table no matter how many
   approvals had been recorded. Every decision is written to `audit_log` on the
   server inside the same transaction as the change itself — this reads it back.
   --------------------------------------------------------------------------- */
export const apiGetAuditLog = async (limit = 200) => {
  const payload = await request(`/audit-log?limit=${Number(limit) || 200}`);
  return Array.isArray(payload) ? payload : [];
};

/* ---------------------------------------------------------------------------
   Campus location registry. These used to exist only in React state and
   localStorage: the backend table was never written, so `campus_locations` sat
   empty and every `job_requests.location_id` came back NULL.
   --------------------------------------------------------------------------- */
export const apiGetCampusLocations = async () => {
  const payload = await request('/lookups/campus-locations');
  return Array.isArray(payload) ? payload : [];
};

export const apiAddCampusLocation = ({ building, floor, room, description, qrCodeRef }) =>
  request('/lookups/campus-locations', {
    method: 'POST',
    body: JSON.stringify({ building, floor, room, description, qrCode: qrCodeRef }),
  });

export const apiUpdateCampusLocation = (id, { building, floor, room, description, qrCodeRef }) =>
  request(`/lookups/campus-locations/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ building, floor, room, description, qrCode: qrCodeRef }),
  });

export const apiDeleteCampusLocation = (id) =>
  request(`/lookups/campus-locations/${id}`, { method: 'DELETE' });

// ── Organizational Units (Offices & Departments + Immediate Supervisors) ────
export const apiGetOrgUnits = async ({ includeArchived = true } = {}) => {
  const qs = includeArchived ? '?includeArchived=true' : '';
  const payload = await request(`/org-units${qs}`);
  return Array.isArray(payload) ? payload : [];
};

export const apiCreateOrgUnit = (unitData) =>
  request('/org-units', {
    method: 'POST',
    body: JSON.stringify(unitData),
  });

export const apiUpdateOrgUnit = (id, unitData) =>
  request(`/org-units/${id}`, {
    method: 'PUT',
    body: JSON.stringify(unitData),
  });

export const apiArchiveOrgUnit = (id) =>
  request(`/org-units/${id}/archive`, { method: 'PUT' });

export const apiRestoreOrgUnit = (id) =>
  request(`/org-units/${id}/unarchive`, { method: 'PUT' });

export const apiCreateUser = async (userData = {}) => {
  const payload = {
    firstName: userData.firstName ?? userData.first_name ?? '',
    middleName: userData.middleName ?? userData.middle_name ?? '',
    lastName: userData.lastName ?? userData.last_name ?? '',
    extName: userData.extName ?? userData.ext_name ?? null,
    idNumber: userData.idNumber ?? userData.id_number ?? null,
    email: userData.email ?? userData.gmail ?? '',
    password: userData.password ?? '',
    role: normalizeRole(userData.role ?? userData.userType ?? 'maintenance'),
    department: userData.department || null,
    office: userData.office || null,
    contactNumber: userData.contactNumber ?? userData.contact_number ?? userData.phone ?? null,
    gender: userData.gender || null,
    address: userData.address || null,
    birthday: userData.birthday || null,
    age: userData.age || null,
    idPhotoUrl: userData.idPhotoUrl || null,
    specialization: userData.specialization || null,
    academicRank: userData.academicRank ?? userData.academic_rank ?? null,
    termStartYear: userData.termStartYear ?? userData.term_start_year ?? null,
    termEndYear: userData.termEndYear ?? userData.term_end_year ?? null,
    isSupervisor: Boolean(userData.isSupervisor || userData.is_supervisor || userData.role === 'supervisor'),
    is_supervisor: (userData.isSupervisor || userData.is_supervisor || userData.role === 'supervisor') ? 1 : 0,
  };

  return request('/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
};

export const apiUpdateUser = async (userId, updatedFields = {}) => {
  const payload = {
    firstName: updatedFields.firstName ?? updatedFields.first_name ?? null,
    middleName: updatedFields.middleName !== undefined ? updatedFields.middleName : (updatedFields.middle_name !== undefined ? updatedFields.middle_name : null),
    lastName: updatedFields.lastName ?? updatedFields.last_name ?? null,
    extName: updatedFields.extName !== undefined ? updatedFields.extName : (updatedFields.ext_name !== undefined ? updatedFields.ext_name : undefined),
    idNumber: updatedFields.idNumber !== undefined ? updatedFields.idNumber : (updatedFields.id_number !== undefined ? updatedFields.id_number : undefined),
    department: updatedFields.department ?? null,
    office: updatedFields.office ?? null,
    contactNumber: updatedFields.contactNumber ?? updatedFields.contact_number ?? updatedFields.phone ?? null,
    gender: updatedFields.gender ?? null,
    address: updatedFields.address ?? null,
    birthday: updatedFields.birthday ?? null,
    age: updatedFields.age ?? null,
    specialization: updatedFields.specialization ?? null,
    academicRank: updatedFields.academicRank ?? updatedFields.academic_rank ?? null,
    availabilityStatus: updatedFields.availabilityStatus ?? updatedFields.availability_status ?? null,
  };

  if (updatedFields.termStartYear !== undefined || updatedFields.term_start_year !== undefined) {
    payload.termStartYear = updatedFields.termStartYear !== undefined ? updatedFields.termStartYear : updatedFields.term_start_year;
  }
  if (updatedFields.termEndYear !== undefined || updatedFields.term_end_year !== undefined) {
    payload.termEndYear = updatedFields.termEndYear !== undefined ? updatedFields.termEndYear : updatedFields.term_end_year;
  }
  if (updatedFields.roleTitle !== undefined || updatedFields.role_title !== undefined) {
    payload.roleTitle = updatedFields.roleTitle !== undefined ? updatedFields.roleTitle : updatedFields.role_title;
  }
  if (updatedFields.altEmail !== undefined || updatedFields.alt_email !== undefined) {
    payload.altEmail = updatedFields.altEmail !== undefined ? updatedFields.altEmail : updatedFields.alt_email;
  }
  if (updatedFields.bio !== undefined) {
    payload.bio = updatedFields.bio;
  }
  if (updatedFields.avatarColor !== undefined || updatedFields.avatar_color !== undefined) {
    payload.avatarColor = updatedFields.avatarColor !== undefined ? updatedFields.avatarColor : updatedFields.avatar_color;
  }

  const photoVal = updatedFields.idPhotoUrl ?? updatedFields.id_photo_url ?? updatedFields.avatarUrl;
  if (photoVal !== undefined && photoVal !== null) {
    payload.idPhotoUrl = photoVal;
  }

  const rawRole = updatedFields.role ?? updatedFields.userType ?? updatedFields.user_type;
  if (rawRole !== undefined && rawRole !== null) {
    payload.role = normalizeRole(rawRole);
  }

  // Supervisor designation ("Designate as Immediate Supervisor / Program Head"
  // checkbox). Sent only when the caller passed it — a plain profile edit must
  // not send null and rely on the server's COALESCE to keep the stored flag.
  const isSupervisor = updatedFields.isSupervisor ?? updatedFields.is_supervisor;
  if (isSupervisor !== undefined && isSupervisor !== null) {
    payload.isSupervisor = isSupervisor;
  }

  const res = await request(`/users/${userId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return res?.user ? { ...res, user: normalizeUser(res.user) } : res;
};

export const apiSetUserStatus = async (userId, status) => {
  const normalized = String(status || '').trim().toLowerCase();
  const value = normalized === 'inactive' ? 'inactive' : 'active';

  return request(`/users/${userId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status: value }),
  });
};

export const apiRemoveUser = async (userId) => request(`/users/${userId}`, { method: 'DELETE' });

/* Supervisor designation & assignment (paper: an admin designates the Supervisor
   function on a Faculty/Staff account, then assigns which Faculty/Staff accounts
   fall under each Supervisor — reassignable at any time). All three routes are
   admin-only on the server. */
export const apiGetSupervisors = async () => {
  const payload = await request('/users/supervisors');
  return Array.isArray(payload) ? payload.map(normalizeUser) : [];
};

// Public version — any authenticated user (faculty/staff/supervisor) can call this.
// Used by the Immediate Supervisor dropdown on the job request form.
export const apiGetSupervisorsList = async () => {
  const payload = await request('/users/supervisors/list');
  return Array.isArray(payload) ? payload.map(normalizeUser) : [];
};

// Returns ONLY the active Immediate Supervisor(s) explicitly assigned to the
// logged-in user by the Super Administrator.
export const apiGetMySupervisors = async () => {
  const payload = await request('/users/my-supervisors');
  return Array.isArray(payload?.supervisors) ? payload.supervisors : [];
};

// { supervisors, employees, unassigned } — employees carry supervisor_id & supervisor_ids
export const apiGetSupervisorAssignments = async () => request('/users/supervisor-assignments');

// supervisorIdsOrId: array of supervisor IDs (0, 1, or multiple), or a single ID / null.
export const apiAssignSupervisor = async (userId, supervisorIdsOrId) =>
  request(`/users/${userId}/assign-supervisor`, {
    method: 'PUT',
    body: JSON.stringify(
      Array.isArray(supervisorIdsOrId)
        ? { supervisorIds: supervisorIdsOrId }
        : { supervisorId: supervisorIdsOrId }
    ),
  });

export const apiDesignateSupervisor = async (userId, isSupervisor) =>
  request(`/users/${userId}/supervisor-designation`, {
    method: 'PUT',
    body: JSON.stringify({ isSupervisor: Boolean(isSupervisor) }),
  });

export const apiBulkAssignSupervisor = async ({ supervisorId, department, office }) =>
  request('/users/bulk-assign-supervisor', {
    method: 'PUT',
    body: JSON.stringify({ supervisorId, department, office }),
  });

export const apiUpdateMyAvailability = async (availabilityStatus) =>
  request('/auth/availability', {
    method: 'PUT',
    body: JSON.stringify({ availabilityStatus }),
  });

export const apiUpdateUserAvailability = async (userId, availabilityStatus) =>
  request(`/users/${userId}/availability`, {
    method: 'PUT',
    body: JSON.stringify({ availabilityStatus }),
  });

// Preventive Maintenance Schedules API
export const apiGetPreventiveSchedules = async () => request('/preventive-schedules');
export const apiCreatePreventiveSchedule = async (scheduleData) =>
  request('/preventive-schedules', {
    method: 'POST',
    body: JSON.stringify(scheduleData),
  });
export const apiUpdatePreventiveSchedule = async (id, scheduleData) =>
  request(`/preventive-schedules/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(scheduleData),
  });
export const apiCompletePreventiveSchedule = async (id, completionData) =>
  request(`/preventive-schedules/${encodeURIComponent(id)}/complete`, {
    method: 'POST',
    body: JSON.stringify(completionData),
  });
export const apiDeletePreventiveSchedule = async (id) =>
  request(`/preventive-schedules/${encodeURIComponent(id)}`, { method: 'DELETE' });



// Job Requests API (live MySQL data for Reports & Analytics)
export const apiGetJobRequests = async (params = {}) => {
  const qs = new URLSearchParams();
  if (params.limit) qs.set('limit', params.limit);
  if (params.offset) qs.set('offset', params.offset);
  if (params.archived) qs.set('archived', params.archived);
  const query = qs.toString() ? `?${qs}` : '';
  const data = await request(`/job-requests${query}`);
  // The endpoint answers { rows, total, limit, offset }. Older builds answered a
  // bare array; normalise so callers only ever have to handle one shape.
  if (Array.isArray(data)) {
    return { rows: data, total: data.length, limit: params.limit || 100, offset: params.offset || 0 };
  }
  return data;
};

export const apiGetJobRequestStats = async ({ archived = false } = {}) => {
  const qs = archived ? '?archived=true' : '';
  const data = await request(`/job-requests/stats${qs}`);
  if (Array.isArray(data)) return { byStatus: {}, total: data.length };
  return data;
};

/* Notifications API (live MySQL — replaces localStorage) */
export const apiGetNotifications = async ({ limit = 50, offset = 0, unread = false, archived = false } = {}) => {
  const qs = new URLSearchParams({ limit, offset });
  if (unread) qs.set('unread', 'true');
  if (archived) qs.set('archived', 'true');
  const data = await request(`/notifications?${qs}`);
  // Support both old array shape and new { notifications, unread_count } shape
  if (Array.isArray(data)) return { notifications: data, unread_count: 0 };
  return data;
};
export const apiMarkNotificationRead = (id) => request(`/notifications/${id}/read`, { method: 'PUT' });
export const apiMarkAllNotificationsRead = () => request('/notifications/read-all', { method: 'PUT' });
export const apiArchiveNotification = (id) => request(`/notifications/${id}/archive`, { method: 'PUT' });
export const apiRestoreNotification = (id) => request(`/notifications/${id}/unarchive`, { method: 'PUT' });
export const apiDeleteNotification = (id) => request(`/notifications/${id}`, { method: 'DELETE' });
export const apiClearAllNotifications = () => request('/notifications', { method: 'DELETE' });


// Evaluations API (live ISO/IEC 25010 results)
export const apiGetEvaluations = async () => request('/evaluations');
export const apiSubmitEvaluation = async (evalData) => request('/evaluations', { method: 'POST', body: JSON.stringify(evalData) });

// 4-Party Approval Workflow API calls
export const apiCreateJobRequest = async (requestData) => request('/job-requests', { method: 'POST', body: JSON.stringify(requestData) });
export const apiReviseJobRequest = async (id, revisionData) => request(`/job-requests/${id}/revise`, { method: 'PUT', body: JSON.stringify(revisionData) });
export const apiUpdateJobRequestStatus = async (id, statusData) => request(`/job-requests/${id}/status`, { method: 'PUT', body: JSON.stringify(statusData) });
export const apiSupervisorAction = async (id, actionData) => request(`/job-requests/${id}/supervisor-action`, { method: 'POST', body: JSON.stringify(actionData) });
export const apiAdminAction = async (id, actionData) => request(`/job-requests/${id}/admin-action`, { method: 'POST', body: JSON.stringify(actionData) });
export const apiApproverAction = async (id, actionData) => request(`/job-requests/${id}/approver-action`, { method: 'POST', body: JSON.stringify(actionData) });
export const apiAssignTechnician = async (id, assignData) => request(`/job-requests/${id}/assign-technician`, { method: 'POST', body: JSON.stringify(assignData) });
export const apiRespondToAssignment = async (id, responseData) => request(`/job-requests/${id}/assignment-response`, { method: 'POST', body: JSON.stringify(responseData) });
export const apiSendForVerification = async (id, payload) => request(`/job-requests/${id}/send-for-verification`, { method: 'POST', body: JSON.stringify(payload) });
export const apiVerifyJobRequest = async (id, verifyData) => request(`/job-requests/${id}/verify`, { method: 'POST', body: JSON.stringify(verifyData) });
export const apiFlagReplacement = async (id, flagData) => request(`/job-requests/${id}/replacement-flag`, { method: 'POST', body: JSON.stringify(flagData) });
export const apiReturnFlaggedToMaintenance = async (id, remarks = '') => request(`/job-requests/${id}/return-to-maintenance`, { method: 'POST', body: JSON.stringify({ remarks }) });
export const apiUpdateProcurementStatus = async (id, procurementStatus) => request(`/job-requests/${id}/replacement-flag`, { method: 'PUT', body: JSON.stringify({ procurementStatus }) });
export const apiArchiveJobRequest = async (id) => request(`/job-requests/${id}/archive`, { method: 'PUT' });
export const apiUnarchiveJobRequest = async (id) => request(`/job-requests/${id}/unarchive`, { method: 'PUT' });
export const apiGetJobRequestDocPdf = async (id) => request(`/job-requests-doc/${id}/pdf`);
export const apiCompleteStandardForm = async (id, payload) =>
  request(`/job-requests/${id}/complete-standard-form`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
export const apiApproveFollowUpForm = async (id, payload = {}) =>
  request(`/job-requests/${id}/approve-follow-up`, {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
export const apiConfirmSignedForm = async (id, { confirmed = true, scanRef = '' } = {}) =>
  request(`/job-requests/${encodeURIComponent(id)}/signed-form`, {
    method: 'PUT',
    body: JSON.stringify({ confirmed, scanRef }),
  });
export const apiGetJobRequestById = async (id) =>
  request(`/job-requests/${encodeURIComponent(id)}`);
export const apiUpdateJobRequestTrackingNo = async (id, officialTrackingNo) =>
  request(`/job-requests/${encodeURIComponent(id)}/tracking-no`, {
    method: 'PUT',
    body: JSON.stringify({ officialTrackingNo }),
  });
export const apiUpdateJobRequestFormDetails = async (id, details = {}) =>
  request(`/job-requests/${encodeURIComponent(id)}/form-details`, {
    method: 'PUT',
    body: JSON.stringify(details),
  });

// Password Reset via Gmail Security Authentication
export const apiRequestPasswordReset = async (email) => {
  return request('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
};

export const apiVerifyResetCode = async (email, otp) => {
  return request('/auth/verify-reset-code', {
    method: 'POST',
    body: JSON.stringify({ email, otp }),
  });
};

export const apiVerifyAndResetPassword = async (email, otp, newPassword) => {
  return request('/auth/verify-reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, otp, newPassword }),
  });
};

export const apiChangePassword = async (currentPassword, newPassword) => {
  return request('/auth/password', {
    method: 'PUT',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
};

// The audit-trail reader lives next to the other account-facing calls above.

export const checkBackendHealth = async () => {
  try {
    const res = await fetch(`${API_BASE}/health`, { method: 'GET' });
    if (res.ok) return { online: true };
    return { online: false, error: `Server returned ${res.status}` };
  } catch {
    return { online: false, error: 'Backend server is not reachable.' };
  }
};

export const apiGetSystemStatus = async () => request('/system/status');

export const apiDownloadSystemBackup = async () => {
  const token = getToken();
  const res = await fetch(`${API_BASE}/system/backup`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    let message = `Failed to export backup (${res.status}).`;
    try {
      const data = await res.json();
      if (data?.message) message = data.message;
    } catch { /* non-JSON error body */ }
    throw new Error(message);
  }
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match ? match[1] : `fixit-pdas-backup-${toLocalISODate(new Date())}.json`;
  const blob = await res.blob();
  return { blob, filename };
};

export const apiResolveCampusQr = async (rawCode) => {
  const tag = extractRawQrParam(rawCode);
  if (!tag) return null;
  try {
    const res = await fetch(`${API_BASE}/lookups/qr/${encodeURIComponent(tag)}`, { method: 'GET' });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.room) return null;
    return data;
  } catch {
    return null;
  }
};

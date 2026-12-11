import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Save,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../components/ui/Toast';
import { Spinner } from '../../components/ui/Spinner';
import { apiCreateUser } from '../../backend/api';
import {
  ALLOWED_GENDERS,
  sanitizePhoneInput,
  capitalizeWords,
  validatePhone12,
  validatePersonName,
  validateEmail,
  validateGender,
  validateIdNumber,
} from '../../utils/inputValidation';
import {
  getCurrentAcademicYearStart,
  getAcademicYearOptions,
} from '../../utils/academicTerm';
import {
  PasswordStrengthPanel,
  PasswordMatchHint,
} from '../common/PasswordStrengthPanel';
import {
  getPasswordValidationError,
  generateStrongPassword,
} from '../../utils/passwordPolicy';

// ─── Searchable select ───────────────────────────────────────────────────────
function SearchableSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Search or type a value…',
  getLabel = (option) => (typeof option === 'string' ? option : option?.name || option?.label || ''),
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const query = (value || '').trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!query) return options;
    return (options || []).filter((option) => getLabel(option).toLowerCase().includes(query));
  }, [getLabel, options, query]);

  useEffect(() => {
    const handler = (event) => {
      if (ref.current && !ref.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <input
        type="text"
        className="form-input"
        placeholder={placeholder}
        value={value || ''}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        autoComplete="off"
      />
      {open && filtered.length > 0 && (
        <div className="registration-select-menu">
          {filtered.map((option, index) => {
            const label = getLabel(option);
            return (
              <button
                key={`${label}-${index}`}
                type="button"
                className={`registration-select-option${label === value ? ' is-selected' : ''}`}
                onMouseDown={(event) => {
                  event.preventDefault();
                  onChange(label);
                  setOpen(false);
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const EXT_NAME_OPTIONS = ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'];
const PDAS_OFFICE_NAME = 'Planning Development and Auxiliary Services Office';
const USER_REG_DRAFT_KEY = 'fixit_user_registration_draft_v1';

const readUserRegDraft = () => {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(USER_REG_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
};

const writeUserRegDraft = (formState) => {
  const { password: _pw, confirmPassword: _cpw, ...safeFields } = formState || {};
  const payload = {
    data: safeFields,
    savedAt: new Date().toISOString(),
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(USER_REG_DRAFT_KEY, JSON.stringify(payload));
    }
    return payload;
  } catch {
    return null;
  }
};

const clearUserRegDraft = () => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(USER_REG_DRAFT_KEY);
    }
  } catch {
    /* ignore storage errors */
  }
};

// ─── Role config ───────────────────────────────────────────────────────────
const ROLES = [
  {
    value: 'faculty',
    label: 'Faculty',
    desc: 'Teachers and academic staff',
  },
  {
    value: 'staff',
    label: 'Administrative Staff',
    desc: 'Office and support staff',
  },
  {
    value: 'maintenance',
    label: 'Maintenance Personnel',
    desc: 'Maintenance and repair staff',
  },
  {
    value: 'admin',
    label: 'PDAS Director',
    desc: 'Reviews requests and assigns work orders',
  },
  {
    value: 'campus_admin',
    label: 'Campus Administrator',
    desc: 'Approves work orders for the campus',
  },
  {
    value: 'superadmin',
    label: 'Super Administrator',
    desc: 'Manages the system and user accounts',
  },
];

const DEFAULT_AY_START = getCurrentAcademicYearStart();

const INITIAL_FORM = {
  role: 'faculty',
  firstName: '',
  middleName: '',
  lastName: '',
  extName: '',
  gender: '',
  contactNumber: '',
  idNumber: '',
  email: '',
  password: '',
  confirmPassword: '',
  department: '',
  office: '',
  academicRank: '',
  specialization: 'General Campus Facility',
  termStartYear: String(DEFAULT_AY_START),
  termEndYear: String(DEFAULT_AY_START + 1),
};

function SectionHeading({ title, subtitle }) {
  return (
    <div
      style={{
        paddingBottom: '10px',
        marginBottom: '14px',
        borderBottom: '1px solid var(--border-subtle, #e2e8f0)',
      }}
    >
      <h3
        style={{
          margin: 0,
          fontSize: '13.5px',
          fontWeight: '700',
          color: '#0f172a',
          letterSpacing: '-0.01em',
        }}
      >
        {title}
      </h3>
      {subtitle && (
        <p
          style={{
            margin: '3px 0 0 0',
            fontSize: '12px',
            color: '#64748b',
            lineHeight: 1.4,
          }}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}

export function UserRegistrationForm({
  variant = 'page',
  onClose,
  onNavigate,
  onRegistered,
}) {
  const { users = [], departments = [], offices = [], orgUnits = [], refreshUserData, refreshOrgUnits } = useData() || {};
  const { toast } = useToast() || {};
  const isModal = variant === 'modal';
  const ayOptions = useMemo(() => getAcademicYearOptions(), []);

  const [initialDraft] = useState(() => readUserRegDraft());
  const [form, setForm] = useState(() => (
    initialDraft?.data
      ? { ...INITIAL_FORM, ...initialDraft.data, password: '', confirmPassword: '' }
      : { ...INITIAL_FORM }
  ));
  const [draftSavedAt, setDraftSavedAt] = useState(() => initialDraft?.savedAt || null);
  const [submitting, setSubmitting] = useState(false);
  const [successData, setSuccessData] = useState(null);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const formTopRef = useRef(null);
  const firstNameRef = useRef(null);

  // Single active PDAS Director guard
  const activePdasAdmin = useMemo(
    () =>
      users.find(
        (u) =>
          String(u.role || u.userType || '').toLowerCase() === 'admin' &&
          String(u.status || 'active').toLowerCase() === 'active'
      ) || null,
    [users]
  );
  const adminBlocked = form.role === 'admin' && Boolean(activePdasAdmin);
  const adminBlockedMessage = activePdasAdmin
    ? `Cannot create a new PDAS Director while ${activePdasAdmin.name || activePdasAdmin.email} (${activePdasAdmin.email || 'active account'}) is still active. Please deactivate or archive the current PDAS Director in User Accounts first.`
    : '';

  // Preview the Immediate Supervisor who will be automatically assigned from Manage Offices (Faculty & Staff only)
  const matchedOrgUnit = useMemo(() => {
    const unitType = form.role === 'faculty'
      ? 'department'
      : (form.role === 'staff' ? 'office' : null);
    const unitName = form.role === 'faculty' ? form.department : form.office;
    if (!unitType || !unitName) return null;
    return orgUnits.find(
      (u) => u.type === unitType && String(u.name || '').toLowerCase() === String(unitName).trim().toLowerCase()
    ) || null;
  }, [orgUnits, form.role, form.department, form.office]);

  const setField = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));

  const focusFormStart = () => {
    if (formTopRef.current) {
      formTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const validate = () => {
    if (adminBlocked) return adminBlockedMessage;
    const firstErr = validatePersonName(form.firstName, 'First name', { required: true });
    if (firstErr) return firstErr;
    const midErr = validatePersonName(form.middleName, 'Middle name', { required: false });
    if (midErr) return midErr;
    const lastErr = validatePersonName(form.lastName, 'Last name', { required: true });
    if (lastErr) return lastErr;
    const genderErr = validateGender(form.gender, { required: true });
    if (genderErr) return genderErr;
    const phoneErr = validatePhone12(form.contactNumber, { required: false, label: 'Mobile number' });
    if (phoneErr) return phoneErr;
    const idErr = validateIdNumber(form.idNumber, { required: true });
    if (idErr) return idErr;
    const emailErr = validateEmail(form.email, { required: true });
    if (emailErr) return emailErr;
    const pwErr = getPasswordValidationError(form.password, {
      firstName: form.firstName,
      lastName: form.lastName,
      email: form.email,
      idNumber: form.idNumber,
    });
    if (pwErr) return pwErr;
    if (form.password !== form.confirmPassword) return 'Passwords do not match.';
    const hasStart = Boolean(String(form.termStartYear || '').trim());
    const hasEnd = Boolean(String(form.termEndYear || '').trim());
    if (hasStart !== hasEnd) {
      return 'Please choose both the school year start and end, or leave both blank.';
    }
    if (hasStart && hasEnd && Number(form.termEndYear) < Number(form.termStartYear)) {
      return 'The school year end cannot be earlier than the start.';
    }
    return null;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      if (typeof toast === 'function') toast(validationError, 'error');
      focusFormStart();
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiCreateUser({
        firstName: form.firstName.trim(),
        middleName: form.middleName.trim() || null,
        lastName: form.lastName.trim(),
        extName: form.extName.trim() || null,
        gender: form.gender || null,
        contactNumber: form.contactNumber.trim() || null,
        idNumber: form.idNumber.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role,
        department: form.role === 'faculty'
          ? (form.department.trim() || null)
          : (form.role === 'maintenance' ? PDAS_OFFICE_NAME : null),
        office: form.role === 'admin' || form.role === 'maintenance'
          ? PDAS_OFFICE_NAME
          : (['staff', 'campus_admin', 'superadmin'].includes(form.role) ? (form.office.trim() || null) : null),
        academicRank: (form.role === 'faculty' || form.role === 'staff') ? (form.academicRank.trim() || null) : null,
        termStartYear: form.termStartYear ? Number(form.termStartYear) : null,
        termEndYear: form.termEndYear ? Number(form.termEndYear) : null,
        specialization: form.role === 'maintenance' ? (String(form.specialization || '').trim() || 'General Campus Facility') : null,
        availabilityStatus: form.role === 'maintenance' ? 'available' : null,
      });

      clearUserRegDraft();
      setDraftSavedAt(null);

      if (typeof toast === 'function') toast('User account created successfully.', 'success');
      if (typeof refreshOrgUnits === 'function') refreshOrgUnits();

      const account = {
        name: [form.firstName, form.middleName, form.lastName, form.extName]
          .filter(Boolean)
          .join(' ')
          .trim(),
        email: form.email.trim().toLowerCase(),
        role: ROLES.find((role) => role.value === form.role)?.label || form.role,
        rawRole: form.role,
        academicRank: (form.role === 'faculty' || form.role === 'staff') ? form.academicRank.trim() : '',
        specialization: form.role === 'maintenance' ? (String(form.specialization || '').trim() || 'General Campus Facility') : '',
        idNumber: form.idNumber.trim(),
        supervisorName: created?.supervisorName || '',
      };

      setSuccessData(account);

      if (typeof refreshUserData === 'function') {
        refreshUserData().catch(() => {});
      }
      if (typeof onRegistered === 'function') onRegistered(account);
    } catch (requestError) {
      const message = requestError.message || 'Failed to create user. Please try again.';
      setError(message);
      if (typeof toast === 'function') toast(message, 'error');
      focusFormStart();
    } finally {
      setSubmitting(false);
    }
  };

  // Automatically persist non-sensitive registration fields as a local draft while typing (passwords are never stored)
  useEffect(() => {
    if (successData || submitting) return undefined;
    const hasInput = Boolean(
      form.firstName.trim() ||
      form.middleName.trim() ||
      form.lastName.trim() ||
      form.extName.trim() ||
      form.gender ||
      form.contactNumber.trim() ||
      form.idNumber.trim() ||
      form.email.trim() ||
      form.department.trim() ||
      form.office.trim() ||
      form.academicRank.trim() ||
      form.role !== INITIAL_FORM.role
    );
    if (!hasInput) return undefined;
    const timer = setTimeout(() => {
      const saved = writeUserRegDraft(form);
      if (saved) setDraftSavedAt(saved.savedAt);
    }, 450);
    return () => clearTimeout(timer);
  }, [form, successData, submitting]);

  const handleDiscardDraft = () => {
    clearUserRegDraft();
    setDraftSavedAt(null);
    setForm({ ...INITIAL_FORM });
    setError('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    if (typeof toast === 'function') toast('Saved registration draft discarded.', 'info');
  };

  const handleRegisterAnother = () => {
    clearUserRegDraft();
    setDraftSavedAt(null);
    setSuccessData(null);
    setForm({ ...INITIAL_FORM });
    setError('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    requestAnimationFrame(() => firstNameRef.current?.focus());
  };

  const sectionClass = isModal ? 'registration-section' : 'content-card';
  const sectionStyle = isModal ? undefined : { marginBottom: '20px' };

  // ── Success screen ────────────────────────────────────────────────────────
  if (successData) {
    const handleCopyEmail = () => {
      if (typeof navigator !== 'undefined' && navigator.clipboard && successData.email) {
        navigator.clipboard.writeText(successData.email).then(() => {
          if (typeof toast === 'function') toast('Email copied to clipboard.', 'success');
        }).catch(() => {});
      }
    };

    return (
      <div className={isModal ? 'registration-success registration-success--modal' : 'registration-success'}>
        <div className="registration-success-header">
          <div className="registration-success-icon">
            <CheckCircle2 size={18} aria-hidden="true" />
          </div>
          <div>
            <h2 className="registration-success-title">Account Created</h2>
            <p className="registration-success-copy">
              The account is active immediately and ready for sign-in.
            </p>
          </div>
        </div>

        <div className="registration-success-summary">
          {[
            { label: 'Full name', value: successData.name },
            { label: 'ID number', value: successData.idNumber || 'Not assigned' },
            { label: 'Email', value: successData.email, copyable: true },
            { label: 'Role', value: successData.role },
            ...(successData.academicRank
              ? [{ label: 'Job title / rank', value: successData.academicRank }]
              : []),
            ...(successData.specialization
              ? [{ label: 'Specialization', value: successData.specialization }]
              : []),
            ...(successData.supervisorName
              ? [{ label: 'Immediate supervisor', value: successData.supervisorName }]
              : ((successData.rawRole === 'faculty' || successData.rawRole === 'staff')
                  ? [{ label: 'Immediate supervisor', value: 'Not assigned yet — assign one in Manage Offices' }]
                  : [])),
          ].map(({ label, value, copyable }) => (
            <div className="registration-success-row" key={label}>
              <span className="registration-success-label">{label}</span>
              <span className="registration-success-value">
                <span>{value}</span>
                {copyable && value && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleCopyEmail}
                    style={{ padding: '2px 8px', fontSize: '11.5px', minHeight: '26px' }}
                  >
                    Copy
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>

        <div className="registration-success-actions">
          <button type="button" className="btn btn-secondary" onClick={handleRegisterAnother}>
            Register Another
          </button>
          {isModal ? (
            <button type="button" className="btn btn-primary" onClick={() => onClose?.()}>
              Done
            </button>
          ) : (
            typeof onNavigate === 'function' && (
              <button type="button" className="btn btn-primary" onClick={() => onNavigate('user-management')}>
                View Directory
              </button>
            )
          )}
        </div>
      </div>
    );
  }

  // ── Registration form ─────────────────────────────────────────────────────
  const selectedRoleMeta = ROLES.find((r) => r.value === form.role) || ROLES[0];
  const isSupervisorRole = form.role === 'faculty' || form.role === 'staff';
  const isOfficeAdminRole = ['campus_admin', 'admin', 'superadmin'].includes(form.role);

  const renderTermSelect = (fieldKey, ariaLabel) => (
    <select
      aria-label={ariaLabel}
      className="form-select"
      value={form[fieldKey]}
      onChange={(event) => setField(fieldKey, event.target.value)}
    >
      <option value="">Not set</option>
      {ayOptions.map((opt) => (
        <option key={opt.value} value={String(opt.value)}>{opt.label}</option>
      ))}
    </select>
  );

  return (
    <div className={`registration-form${isModal ? ' registration-form--modal' : ''}`}>
      {!isModal && (
        <div className="page-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 className="page-title">User Registration</h1>
              <span className="registration-superadmin-badge">Super Administrator Only</span>
            </div>
            <p className="page-subtitle">
              Add a new user account. It can sign in right away — no approval needed.
            </p>
          </div>
        </div>
      )}

      <form ref={formTopRef} onSubmit={handleSubmit} noValidate>
        {draftSavedAt && (
          <div
            role="status"
            style={{
              marginBottom: '14px',
              padding: '10px 14px',
              borderRadius: '8px',
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              color: '#1e40af',
              fontSize: '12.5px',
              fontWeight: '600',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
              <Save size={14} aria-hidden="true" />
              Draft auto-saved ({new Date(draftSavedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}). Passwords are not stored in drafts.
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleDiscardDraft}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '4px 10px', fontSize: '11.5px' }}
            >
              <Trash2 size={12} /> Clear draft
            </button>
          </div>
        )}
        {error && (
          <div className={`registration-error${isModal ? ' registration-error--modal' : ''}`} role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* ── SECTION 1: Role and Assignment ── */}
        <section className={sectionClass} style={sectionStyle}>
          <SectionHeading
            title="Role and Assignment"
            subtitle="Choose what the user does, where they work, and the current school year."
          />

          <div className="registration-field-grid registration-field-grid--2">
            {/* Row 1, Col 1: User Role */}
            <div className="form-group">
              <label htmlFor="reg-personnel-role" className="form-label">
                User Role <span className="label-required">*</span>
              </label>
              <select
                id="reg-personnel-role"
                className="form-select"
                value={form.role}
                onChange={(event) => {
                  const nextRole = event.target.value;
                  setForm((previous) => ({
                    ...previous,
                    role: nextRole,
                    department: nextRole === 'faculty' ? previous.department : '',
                    office: ['staff', 'campus_admin', 'superadmin'].includes(nextRole) ? previous.office : '',
                    academicRank: ['faculty', 'staff'].includes(nextRole) ? previous.academicRank : '',
                    specialization: nextRole === 'maintenance'
                      ? (previous.specialization || 'General Campus Facility')
                      : '',
                  }));
                  setError('');
                }}
                required
              >
                {ROLES.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.value === 'admin' && activePdasAdmin
                      ? `${role.label} (already has an active account)`
                      : role.label}
                  </option>
                ))}
              </select>
              {selectedRoleMeta?.desc && (
                <p className="registration-field-hint">{selectedRoleMeta.desc}</p>
              )}
            </div>

            {/* Row 1, Col 2: Role-contextual assignment or Term for Maintenance */}
            {form.role === 'faculty' && (
              <div className="form-group">
                <label className="form-label">Department / College</label>
                <SearchableSelect
                  value={form.department}
                  onChange={(value) => setField('department', value)}
                  options={departments}
                  placeholder="Select department / college…"
                />
                <p className="registration-field-hint">The department head will be set as this user's supervisor.</p>
              </div>
            )}

            {form.role === 'staff' && (
              <div className="form-group">
                <label className="form-label">Office</label>
                <SearchableSelect
                  value={form.office}
                  onChange={(value) => setField('office', value)}
                  options={offices}
                  placeholder="Select office…"
                />
                <p className="registration-field-hint">The office head will be set as this user's supervisor.</p>
              </div>
            )}

            {form.role === 'admin' && (
              <div className="form-group">
                <label className="form-label">Office</label>
                <input
                  type="text"
                  className="form-input"
                  value={PDAS_OFFICE_NAME}
                  readOnly
                  disabled
                  style={{
                    background: 'var(--bg-sunken)',
                    color: 'var(--text-primary)',
                    cursor: 'not-allowed',
                  }}
                />
                <p className="registration-field-hint">
                  This is set automatically for the PDAS Director.
                </p>
              </div>
            )}

            {['campus_admin', 'superadmin'].includes(form.role) && (
              <div className="form-group">
                <label className="form-label">Office</label>
                <SearchableSelect
                  value={form.office}
                  onChange={(value) => setField('office', value)}
                  options={offices}
                  placeholder="Select office name…"
                />
              </div>
            )}

            {form.role === 'maintenance' && (
              <>
                <div className="form-group">
                  <label className="form-label">Specialization</label>
                  <input
                    className="form-input"
                    type="text"
                    value={form.specialization}
                    onChange={(event) => setField('specialization', capitalizeWords(event.target.value))}
                    placeholder="e.g. General Campus Facility, Electrical, HVAC, Plumbing"
                  />
                  <p className="registration-field-hint">This appears when assigning work orders and schedules.</p>
                </div>
                <div className="form-group">
                  <label className="form-label">School Year Start</label>
                  {renderTermSelect('termStartYear', 'School Year Start')}
                </div>
                <div className="form-group">
                  <label className="form-label">School Year End</label>
                  {renderTermSelect('termEndYear', 'School Year End')}
                </div>
              </>
            )}

            {/* Row 2: Rank & Term Pair (Faculty / Staff) or Split Term Start & End (Admins) */}
            {isSupervisorRole && (
              <>
                <div className="form-group">
                  <label className="form-label">Job Title / Rank</label>
                  <input
                    className="form-input"
                    type="text"
                    value={form.academicRank}
                    onChange={(event) => setField('academicRank', capitalizeWords(event.target.value))}
                    placeholder={form.role === 'faculty'
                      ? 'e.g. Instructor I, Assistant Professor II'
                      : 'e.g. Administrative Officer II, Administrative Aide III'}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">School Year (Start – End)</label>
                  <div className="registration-term-pair">
                    {renderTermSelect('termStartYear', 'School Year Start')}
                    {renderTermSelect('termEndYear', 'School Year End')}
                  </div>
                </div>
              </>
            )}

            {isOfficeAdminRole && (
              <>
                <div className="form-group">
                  <label className="form-label">School Year Start</label>
                  {renderTermSelect('termStartYear', 'School Year Start')}
                </div>
                <div className="form-group">
                  <label className="form-label">School Year End</label>
                  {renderTermSelect('termEndYear', 'School Year End')}
                </div>
              </>
            )}
          </div>

          {adminBlocked && (
            <div
              role="alert"
              style={{
                marginTop: '12px',
                padding: '10px 12px',
                borderRadius: '8px',
                background: '#fffbeb',
                border: '1px solid #fde68a',
                color: '#92400e',
                fontSize: '12.5px',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '1px', color: '#d97706' }} />
              <span>{adminBlockedMessage}</span>
            </div>
          )}

          {matchedOrgUnit && (
            <div
              style={{
                marginTop: '12px',
                padding: '10px 14px',
                borderRadius: '8px',
                background: matchedOrgUnit.supervisorId ? '#ecfdf5' : '#fffbeb',
                border: `1px solid ${matchedOrgUnit.supervisorId ? '#a7f3d0' : '#fde68a'}`,
                color: matchedOrgUnit.supervisorId ? '#065f46' : '#92400e',
                fontSize: '12.5px',
                fontWeight: '600',
              }}
            >
              {matchedOrgUnit.supervisorId ? (
                <>
                  Supervisor: <strong>{matchedOrgUnit.supervisorName}</strong> — automatically assigned as the{' '}
                  <strong>
                    {matchedOrgUnit.type === 'department'
                      ? `${matchedOrgUnit.name} Program Head`
                      : `${matchedOrgUnit.name} Head`}
                  </strong>.
                </>
              ) : (
                <>
                  No supervisor is assigned to <strong>{matchedOrgUnit.name}</strong> yet. Assign a head in{' '}
                  <strong>Manage Offices</strong> to link all members automatically.
                </>
              )}
            </div>
          )}
        </section>

        {/* ── SECTION 2: Personal Information ── */}
        <section className={sectionClass} style={sectionStyle}>
          <SectionHeading
            title="Personal Information"
            subtitle="Enter the user's full name as it appears in official records."
          />

          <div className="registration-field-grid registration-field-grid--3">
            <div className="form-group">
              <label className="form-label">First Name <span className="label-required">*</span></label>
              <input
                ref={firstNameRef}
                className="form-input"
                type="text"
                value={form.firstName}
                onChange={(event) => setField('firstName', capitalizeWords(event.target.value))}
                placeholder="Juan"
                autoComplete="given-name"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Middle Name</label>
              <input
                className="form-input"
                type="text"
                value={form.middleName}
                onChange={(event) => setField('middleName', capitalizeWords(event.target.value))}
                placeholder="Santos"
                autoComplete="additional-name"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Last Name <span className="label-required">*</span></label>
              <input
                className="form-input"
                type="text"
                value={form.lastName}
                onChange={(event) => setField('lastName', capitalizeWords(event.target.value))}
                placeholder="Dela Cruz"
                autoComplete="family-name"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Suffix</label>
              <select
                className="form-select"
                value={
                  !form.extName
                    ? ''
                    : EXT_NAME_OPTIONS.includes(form.extName)
                      ? form.extName
                      : '__other__'
                }
                onChange={(event) => {
                  const val = event.target.value;
                  setField('extName', val === '__other__' ? ' ' : val);
                }}
              >
                <option value="">None (Optional)</option>
                {EXT_NAME_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
                <option value="__other__">Other (Specify…)</option>
              </select>
              {form.extName && !EXT_NAME_OPTIONS.includes(form.extName) && (
                <input
                  className="form-input"
                  type="text"
                  maxLength={20}
                  value={form.extName.trimStart()}
                  onChange={(event) => setField('extName', event.target.value || ' ')}
                  placeholder="Enter custom suffix (e.g. VI, Ph.D.)"
                  autoComplete="honorific-suffix"
                  style={{ marginTop: '6px' }}
                />
              )}
            </div>
            <div className="form-group">
              <label className="form-label">Gender <span className="label-required">*</span></label>
              <select
                className="form-select"
                value={form.gender}
                onChange={(event) => setField('gender', event.target.value)}
                required
              >
                <option value="">Select gender</option>
                {ALLOWED_GENDERS.map((gender) => <option key={gender} value={gender}>{gender}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Mobile Number</label>
              <input
                className="form-input"
                type="tel"
                inputMode="numeric"
                maxLength={11}
                pattern="09[0-9]{9}"
                value={form.contactNumber}
                onChange={(event) => setField('contactNumber', sanitizePhoneInput(event.target.value))}
                placeholder="09123456789"
                autoComplete="tel"
              />
            </div>
          </div>
        </section>

        {/* ── SECTION 3: Credentials ── */}
        <section className={sectionClass} style={sectionStyle}>
          <SectionHeading
            title="Sign-In Details"
            subtitle="ID number, email address, and first password."
          />

          <div className="registration-field-grid registration-field-grid--2">
            <div className="form-group">
              <label className="form-label">ID Number <span className="label-required">*</span></label>
              <input
                className="form-input"
                type="text"
                value={form.idNumber}
                onChange={(event) => setField('idNumber', event.target.value)}
                placeholder="ISATU-EMP-2026-001"
                autoComplete="off"
                required
              />
              <p className="registration-field-hint">Use letters, numbers, hyphens, or slashes.</p>
            </div>
            <div className="form-group">
              <label className="form-label">Email Address <span className="label-required">*</span></label>
              <input
                className="form-input"
                type="email"
                value={form.email}
                onChange={(event) => setField('email', event.target.value)}
                placeholder="juan.delacruz@isatu.edu.ph"
                autoComplete="email"
                required
              />
            </div>
            <div className="form-group">
              <div className="pw-label-row">
                <label className="form-label" style={{ marginBottom: 0 }}>
                  Create Password <span className="label-required">*</span>
                </label>
                <button
                  type="button"
                  className="pw-generate-link"
                  onClick={() => {
                    const generated = generateStrongPassword(12);
                    setForm((previous) => ({
                      ...previous,
                      password: generated,
                      confirmPassword: generated,
                    }));
                    setShowPassword(true);
                    setShowConfirmPassword(true);
                    if (error) setError('');
                  }}
                >
                  Generate strong password
                </button>
              </div>
              <div style={{ position: 'relative', marginTop: '6px' }}>
                <input
                  className="form-input"
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(event) => setField('password', event.target.value)}
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                  style={{ paddingRight: '44px' }}
                  required
                />
                <button
                  type="button"
                  className="registration-password-toggle"
                  onClick={() => setShowPassword((previous) => !previous)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <PasswordStrengthPanel
                password={form.password}
                context={{
                  firstName: form.firstName,
                  lastName: form.lastName,
                  email: form.email,
                  idNumber: form.idNumber,
                }}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Confirm Password <span className="label-required">*</span></label>
              <div style={{ position: 'relative' }}>
                <input
                  className="form-input"
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={form.confirmPassword}
                  onChange={(event) => setField('confirmPassword', event.target.value)}
                  placeholder="Re-enter the password"
                  autoComplete="new-password"
                  style={{
                    paddingRight: '44px',
                    borderColor: form.confirmPassword && form.password !== form.confirmPassword ? '#ef4444' : undefined,
                  }}
                  required
                />
                <button
                  type="button"
                  className="registration-password-toggle"
                  onClick={() => setShowConfirmPassword((previous) => !previous)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  aria-pressed={showConfirmPassword}
                >
                  {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <PasswordMatchHint password={form.password} confirmPassword={form.confirmPassword} />
            </div>
          </div>
        </section>

        <div className="registration-form-actions">
          <div className="registration-form-note">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>Account is active right away. Share the password securely — the user can change it later in Settings.</span>
          </div>
          <div className="registration-form-buttons">
            {isModal ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onClose?.()}
                disabled={submitting}
              >
                Cancel
              </button>
            ) : (
              typeof onNavigate === 'function' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onNavigate('user-management')}
                  disabled={submitting}
                >
                  <Users size={15} /> View Directory
                </button>
              )
            )}
            <button
              type="submit"
              className="btn btn-primary registration-submit"
              disabled={submitting || adminBlocked}
              title={adminBlocked ? adminBlockedMessage : undefined}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', opacity: adminBlocked ? 0.55 : 1 }}
            >
              {submitting && <Spinner size={15} />}
              <span>{submitting ? 'Creating Account…' : 'Create Account'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export default UserRegistrationForm;

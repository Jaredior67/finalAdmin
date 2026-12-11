import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  UserPlus,
  Shield,
  GraduationCap,
  Briefcase,
  Wrench,
  Pencil,
  UserCheck,
  Archive,
  Landmark,
  Building2,
  RotateCcw
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { Spinner } from '../../components/ui/Spinner';
import { TableSkeleton, useDelayedLoading } from '../../components/common/Skeleton';
import { UserRegistrationForm } from '../../components/users/UserRegistrationForm';
import { PageHeader } from '../../components/common/PageHeader';
import { ListSearchField } from '../../components/common/ListSearchField';
import { Pagination } from '../../components/ui/Pagination';

const UserAvatar = ({ user, displayName }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const photoSrc = !imgFailed ? (user.avatarUrl || user.idPhotoUrl || user.id_photo_url || '') : '';
  const initials = String(displayName || user.email || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?';

  return (
    <div
      style={{
        width: '38px',
        height: '38px',
        borderRadius: '50%',
        flexShrink: 0,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: photoSrc ? 'var(--bg-sunken)' : '#071746',
        color: '#ffffff',
        fontSize: '13px',
        fontWeight: '700',
        letterSpacing: '0.02em',
        border: '2px solid var(--bg-card, #ffffff)',
        boxShadow: '0 0 0 1px var(--border-subtle, #e2e8f0)',
      }}
    >
      {photoSrc ? (
        <img
          src={photoSrc}
          alt={displayName}
          onError={() => setImgFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
};
import {
  ALLOWED_GENDERS,
  sanitizePhoneInput,
  capitalizeWords,
  validatePhone12,
  validatePersonName,
  validateEmail,
  validateGender,
} from '../../utils/inputValidation';
import {
  getAcademicYearOptions,
  formatAcademicTerm,
  isAcademicTermExpired,
} from '../../utils/academicTerm';

const PDAS_OFFICE_NAME = 'Planning Development and Auxiliary Services Office';

const userRoleLabel = (user) => {
  const role = String(user?.role || user?.userType || '').trim().toLowerCase();
  if (role === 'superadmin' || role === 'super_admin') return 'Super Administrator';
  if (role === 'admin' || role === 'administrator') return 'PDAS Director';
  if (role === 'campus_admin' || role === 'campus_administrator' || role === 'approver') return 'Campus Administrator';
  if (role === 'supervisor') return 'Immediate Supervisor';
  if (role === 'technician' || role === 'maintenance' || role === 'tech') return 'Maintenance Personnel';
  if (role === 'staff') return 'Staff';
  if (role === 'faculty') return 'Faculty';
  return role ? role.charAt(0).toUpperCase() + role.slice(1) : 'Faculty';
};

const getRoleBadgeStyle = (user) => {
  const role = String(user?.role || user?.userType || '').trim().toLowerCase();
  if (role === 'superadmin' || role === 'super_admin') {
    return {
      bg: '#fae8ff',
      color: '#86198f',
      border: '1px solid #f5d0fe',
      icon: <Shield size={13} />
    };
  }
  if (role === 'admin' || role === 'administrator') {
    return {
      bg: '#fee2e2',
      color: '#991b1b',
      border: '1px solid #fecaca',
      icon: <Shield size={13} />
    };
  }
  if (role === 'campus_admin' || role === 'campus_administrator' || role === 'approver') {
    return {
      bg: '#fef3c7',
      color: '#92400e',
      border: '1px solid #fde68a',
      icon: <Landmark size={13} />
    };
  }
  if (role === 'supervisor') {
    return {
      bg: '#e0e7ff',
      color: '#3730a3',
      border: '1px solid #c7d2fe',
      icon: <UserCheck size={13} />
    };
  }
  if (role === 'maintenance' || role === 'technician' || role === 'tech') {
    return {
      bg: '#fffbeb',
      color: '#b45309',
      border: '1px solid #fde68a',
      icon: <Wrench size={13} />
    };
  }
  if (role === 'staff') {
    return {
      bg: '#f5f3ff',
      color: '#6d28d9',
      border: '1px solid #ddd6fe',
      icon: <Briefcase size={13} />
    };
  }
  // Faculty
  return {
    bg: '#eff6ff',
    color: '#1d4ed8',
    border: '1px solid #bfdbfe',
    icon: <GraduationCap size={13} />
  };
};

export const UserManagement = ({ onNavigate, initialRegisterOpen = false, onBack, backLabel }) => {
  const {
    users,
    isLoadingUsers,
    toggleUserStatus,
    updateUser,
    removeUser,
    offices,
    departments,
    refreshOrgUnits,
    ticketSearch: globalSearch = '',
  } = useData();
  const { toast } = useToast();
  const { currentUser } = useAuth();
  const ayOptions = useMemo(() => getAcademicYearOptions(), []);

  // In-section search (the top Navbar no longer owns a global search bar).
  const [localSearch, setLocalSearch] = useState('');
  const searchTerm = localSearch || globalSearch || '';

  const showUsersSkeleton = useDelayedLoading(Boolean(isLoadingUsers) && users.length === 0);
  const [togglingUser, setTogglingUser] = useState(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [isRegisterOpen, setIsRegisterOpen] = useState(Boolean(initialRegisterOpen));

  useEffect(() => {
    if (initialRegisterOpen) setIsRegisterOpen(true);
  }, [initialRegisterOpen]);

  const handleCloseRegister = () => {
    setIsRegisterOpen(false);
    // The legacy #register-user deep link opens this modal over the directory.
    // Once it closes, keep the URL and active tab on Personnel Directory.
    if (typeof onNavigate === 'function') onNavigate('user-management');
  };

  const [activeTab] = useState('verified');

  const [initialFilterPreset] = useState(() => {
    try {
      const raw = sessionStorage.getItem('fixit_user_management_preset');
      if (!raw) return null;
      sessionStorage.removeItem('fixit_user_management_preset');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  });

  const [typeFilter, setTypeFilter] = useState(() => initialFilterPreset?.typeFilter || 'all');
  const [personnelView, setPersonnelView] = useState(() => initialFilterPreset?.personnelView || 'active'); // 'all' | 'active' | 'inactive' | 'faculty' | 'staff' | 'admin' | 'maintenance' | 'supervisors'
  const [sortBy, setSortBy] = useState('name-asc'); // 'name-asc' | 'name-desc' | 'newest' | 'role-asc' | 'active-first' | 'inactive-first'
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  useEffect(() => { setPage(1); }, [searchTerm, typeFilter, personnelView, sortBy]);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', role: 'Faculty', department: '', designation: '', phone: '', academicRank: '', termStartYear: '', termEndYear: '' });
  const editInitialRef = useRef('');
  const [confirmDiscardEdit, setConfirmDiscardEdit] = useState(false);

  const getUserDisplayName = (u) =>
    (u.name || `${u.firstName || ''} ${u.middleName ? u.middleName + ' ' : ''}${u.lastName || ''}${u.extName ? ' ' + u.extName : ''}`).trim();

  const filteredUsers = users
    .filter(u => {
      const statusLower = String(u.status || 'active').trim().toLowerCase();
      const roleLower = String(u.role || u.userType || '').trim().toLowerCase();
      const isSup = Boolean(u.isSupervisor || u.is_supervisor);
      if (personnelView === 'active' && statusLower !== 'active') return false;
      if (personnelView === 'inactive' && statusLower !== 'inactive') return false;
      if (personnelView === 'faculty' && roleLower !== 'faculty') return false;
      if (personnelView === 'staff' && roleLower !== 'staff') return false;
      if (personnelView === 'admin' && !['admin', 'superadmin', 'super_admin', 'campus_admin', 'campus_administrator', 'approver'].includes(roleLower)) return false;
      if (personnelView === 'maintenance' && roleLower !== 'maintenance' && roleLower !== 'technician') return false;
      if (personnelView === 'supervisors' && !isSup) return false;

      const fullName = `${u.firstName || ''} ${u.middleName || ''} ${u.lastName || ''} ${u.extName || ''} ${u.name || ''}`;
      const matchesSearch =
        fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (u.email && u.email.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (u.department && u.department.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (u.office && u.office.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (u.designation && u.designation.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (u.idNumber && u.idNumber.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (u.phone && u.phone.includes(searchTerm));
      const normalizedRole = userRoleLabel(u).toLowerCase();
      const targetType = typeFilter.toLowerCase();
      const hasAssignedSup = Boolean(
        u.supervisorId ||
        u.supervisor_id ||
        u.assignedSupervisor ||
        (Array.isArray(u.assignedSupervisors) && u.assignedSupervisors.length > 0)
      );
      const needsSupervisor = statusLower === 'active' && (roleLower === 'faculty' || roleLower === 'staff') && !isSup && !hasAssignedSup;
      const matchesType = typeFilter === 'all' ||
        (targetType === 'needs_supervisor' && needsSupervisor) ||
        normalizedRole === targetType ||
        (targetType === 'immediate supervisor' && isSup) ||
        (targetType === 'campus administrator' && String(u.role).toLowerCase().includes('campus_admin')) ||
        (targetType === 'maintenance' && normalizedRole.includes('maintenance')) ||
        String(u.role || '').toLowerCase() === targetType;
      return matchesSearch && matchesType;
    })
    .sort((a, b) => {
      if (sortBy === 'name-desc') {
        return getUserDisplayName(b).localeCompare(getUserDisplayName(a));
      }
      if (sortBy === 'role-asc') {
        const rCmp = userRoleLabel(a).localeCompare(userRoleLabel(b));
        return rCmp !== 0 ? rCmp : getUserDisplayName(a).localeCompare(getUserDisplayName(b));
      }
      if (sortBy === 'active-first') {
        const aAct = String(a.status || 'active').trim().toLowerCase() === 'active' ? 0 : 1;
        const bAct = String(b.status || 'active').trim().toLowerCase() === 'active' ? 0 : 1;
        return aAct !== bAct ? aAct - bAct : getUserDisplayName(a).localeCompare(getUserDisplayName(b));
      }
      if (sortBy === 'inactive-first') {
        const aInact = String(a.status || 'active').trim().toLowerCase() === 'inactive' ? 0 : 1;
        const bInact = String(b.status || 'active').trim().toLowerCase() === 'inactive' ? 0 : 1;
        return aInact !== bInact ? aInact - bInact : getUserDisplayName(a).localeCompare(getUserDisplayName(b));
      }
      if (sortBy === 'newest') {
        const tA = new Date(a.createdAt || a.created_at || 0).getTime() || Number(a.id || 0);
        const tB = new Date(b.createdAt || b.created_at || 0).getTime() || Number(b.id || 0);
        return tB - tA;
      }
      return getUserDisplayName(a).localeCompare(getUserDisplayName(b));
    });

  const [removingUser, setRemovingUser] = useState(null);
  const [viewingUser, setViewingUser] = useState(null);

  const handleOpenEdit = (user) => {
    setEditingUser(user);
    const rawRole = String(user.role || user.userType || '').toLowerCase();
    const normalizedRole = rawRole.includes('tech') || rawRole.includes('maint')
      ? 'Maintenance'
      : rawRole === 'staff'
        ? 'Staff'
        : rawRole === 'superadmin' || rawRole === 'super_admin'
          ? 'Super Admin'
          : rawRole === 'admin'
            ? 'Admin'
            : rawRole === 'campus_admin' || rawRole === 'campus_administrator' || rawRole === 'approver'
              ? 'Campus Admin'
              : 'Faculty';
    const nameParts = String(user.name || '').trim().split(/\s+/).filter(Boolean);
    const derivedFirst = user.firstName || user.first_name || nameParts[0] || '';
    const derivedLast = user.lastName || user.last_name || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : '');
    const initialSnapshot = {
      firstName: derivedFirst,
      middleName: user.middleName || user.middle_name || '',
      lastName: derivedLast,
      extName: user.extName || user.ext_name || '',
      name: user.name || `${derivedFirst} ${derivedLast}`.trim(),
      gender: user.gender || '',
      email: user.email || user.gmail || '',
      department: user.department || '',
      designation: user.office || user.designation || '',
      phone: sanitizePhoneInput(user.phone || user.contactNumber || ''),
      role: normalizedRole,
      academicRank: user.academicRank || '',
      termStartYear: user.termStartYear != null ? String(user.termStartYear) : '',
      termEndYear: user.termEndYear != null ? String(user.termEndYear) : '',
      specialization: user.specialization || 'General Campus Facility',
      availabilityStatus: user.availabilityStatus || 'available',
    };
    setEditForm(initialSnapshot);
    editInitialRef.current = JSON.stringify(initialSnapshot);
    setConfirmDiscardEdit(false);
    setEditError('');
    setIsEditModalOpen(true);
  };

  const handleRequestCloseEdit = () => {
    if (isSavingEdit) return;
    if (editInitialRef.current && JSON.stringify(editForm) !== editInitialRef.current) {
      setConfirmDiscardEdit(true);
      return;
    }
    setIsEditModalOpen(false);
  };

  const otherActivePdasAdmin = useMemo(() => {
    if (!editingUser) return null;
    return (
      users.find(
        (u) =>
          Number(u.id) !== Number(editingUser.id) &&
          String(u.role || u.userType || '').toLowerCase() === 'admin' &&
          String(u.status || 'active').toLowerCase() === 'active'
      ) || null
    );
  }, [users, editingUser]);

  const editAdminBlocked =
    Boolean(editingUser) &&
    String(editingUser.status || 'active').toLowerCase() === 'active' &&
    String(editForm.role || '').toLowerCase() === 'admin' &&
    Boolean(otherActivePdasAdmin);

  const editAdminBlockedMessage = otherActivePdasAdmin
    ? `Cannot assign the PDAS Director role while ${otherActivePdasAdmin.name || otherActivePdasAdmin.email} (${otherActivePdasAdmin.email || 'active account'}) is still active. Deactivate or archive the current PDAS Director first.`
    : '';

  const handleSaveEdit = async (event) => {
    event.preventDefault();
    if (!editingUser) return;
    setEditError('');

    if (editAdminBlocked) {
      setEditError(editAdminBlockedMessage);
      toast(editAdminBlockedMessage, 'error');
      return;
    }

    const cleanFirst = String(editForm.firstName || '').trim();
    const cleanMiddle = String(editForm.middleName || '').trim();
    const cleanLast = String(editForm.lastName || '').trim();
    const cleanExt = String(editForm.extName || '').trim();
    const cleanPhone = String(editForm.phone || '').trim();

    const validationErr =
      validatePersonName(cleanFirst, 'First name', { required: true }) ||
      validatePersonName(cleanMiddle, 'Middle name', { required: false }) ||
      validatePersonName(cleanLast, 'Last name', { required: true }) ||
      validateGender(editForm.gender, { required: true }) ||
      validateEmail(editForm.email, { required: true }) ||
      validatePhone12(cleanPhone, { required: false, label: 'Phone number' });
    if (validationErr) {
      setEditError(validationErr);
      toast(validationErr, 'error');
      return;
    }

    if (editForm.termStartYear && editForm.termEndYear && Number(editForm.termEndYear) < Number(editForm.termStartYear)) {
      const msg = 'Term End Academic Year cannot be earlier than Term Start Academic Year.';
      setEditError(msg);
      toast(msg, 'error');
      return;
    }

    const roleFields = editForm.role === 'Maintenance'
      ? { role: 'Technician', userType: 'Maintenance' }
      : editForm.role === 'Campus Admin' || editForm.role === 'Approver'
        ? { role: 'campus_admin', userType: 'campus_admin' }
        : editForm.role === 'Super Admin'
          ? { role: 'superadmin', userType: 'superadmin' }
          : { role: editForm.role, userType: editForm.role };
    const computedFullName = [cleanFirst, cleanMiddle, cleanLast, cleanExt].filter(Boolean).join(' ').trim();

    setIsSavingEdit(true);
    try {
      await updateUser(editingUser.id, {
        ...editForm,
        ...roleFields,
        firstName: cleanFirst || undefined,
        middleName: cleanMiddle,
        lastName: cleanLast || undefined,
        extName: cleanExt,
        gender: editForm.gender,
        department: editForm.department || null,
        office: editForm.role === 'Admin' ? PDAS_OFFICE_NAME : (editForm.designation || null),
        phone: cleanPhone,
        contactNumber: cleanPhone,
        name: computedFullName || editForm.name,
        academicRank: editForm.academicRank || undefined,
        termStartYear: editForm.termStartYear ? Number(editForm.termStartYear) : null,
        termEndYear: editForm.termEndYear ? Number(editForm.termEndYear) : null,
        specialization: editForm.role === 'Maintenance' ? editForm.specialization : undefined,
        availabilityStatus: editForm.role === 'Maintenance' ? editForm.availabilityStatus : undefined
      });
      if (typeof refreshOrgUnits === 'function') await refreshOrgUnits();
      setIsEditModalOpen(false);
      setEditingUser(null);
    } catch (requestError) {
      const msg = requestError.message || 'The account changes could not be saved.';
      setEditError(msg);
      toast(msg, 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removingUser) return;
    const roleLower = String(removingUser.role || removingUser.userType || '').toLowerCase();
    const isProtected =
      roleLower === 'superadmin' ||
      roleLower === 'super_admin' ||
      (currentUser?.id != null && Number(removingUser.id) === Number(currentUser.id));
    if (isProtected) {
      setRemovingUser(null);
      return;
    }
    await removeUser(removingUser.id);
    setRemovingUser(null);
  };

  return (
    <div>
      <PageHeader
        breadcrumbs={['Administration', 'User Accounts']}
        title="User Accounts"
        description="Campus personnel accounts and roles"
        onBack={onBack}
        backLabel={backLabel}
        action={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {typeof onNavigate === 'function' && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onNavigate('manage-offices')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}
              >
                <Building2 size={15} /> Manage Offices &amp; Heads
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setIsRegisterOpen(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}
            >
              <UserPlus size={16} /> Register User
            </button>
          </div>
        }
      />

      {/* View Switcher Dropdown Selector */}
      {(() => {
        const activeCount = users.filter(u => String(u.status || 'active').trim().toLowerCase() === 'active').length;
        const inactiveCount = users.filter(u => String(u.status || '').trim().toLowerCase() === 'inactive').length;
        const tabs = [
          { id: 'active', label: 'Active', count: activeCount },
          { id: 'inactive', label: 'Inactive', count: inactiveCount },
          { id: 'all', label: 'All', count: users.length },
        ];

        return (
          <div className="um-view-tabs" role="tablist" aria-label="Personnel Views">
            {tabs.map((tab) => {
              const isActive = personnelView === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`um-view-tab${isActive ? ' is-active' : ''}`}
                  onClick={() => setPersonnelView(tab.id)}
                >
                  <span>{tab.label}</span>
                  <span className="um-view-tab-count">({tab.count})</span>
                </button>
              );
            })}
          </div>
        );
      })()}

      {/* Filter & Sort Bar */}
      {activeTab === 'verified' && (
        <div className="filter-bar">
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <ListSearchField
              value={localSearch}
              onChange={setLocalSearch}
              placeholder="Search name, email, role, office…"
              ariaLabel="Search personnel accounts"
              style={{ flex: '1 1 200px', maxWidth: '320px', minWidth: '180px' }}
            />

            <select
              aria-label="Filter by role"
              className="select-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="all">All Roles</option>
              <option value="Super Administrator">Super Administrator</option>
              <option value="Faculty">Faculty</option>
              <option value="Staff">Staff</option>
              <option value="Immediate Supervisor">Immediate Supervisor</option>
              <option value="Maintenance">Maintenance Personnel</option>
              <option value="Campus Administrator">Campus Administrator</option>
              <option value="PDAS Director">PDAS Director</option>
              <option value="needs_supervisor">Needs Immediate Supervisor</option>
            </select>

            <select
              aria-label="Sort users"
              className="select-filter"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="name-asc">Sort: Name (A–Z)</option>
              <option value="name-desc">Sort: Name (Z–A)</option>
              <option value="newest">Sort: Newest First</option>
              <option value="role-asc">Sort: Role (A–Z)</option>
              <option value="active-first">Sort: Active Accounts First</option>
              <option value="inactive-first">Sort: Inactive Accounts First</option>
            </select>

            {(personnelView !== 'active' || typeFilter !== 'all' || sortBy !== 'name-asc') && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setPersonnelView('active');
                  setTypeFilter('all');
                  setSortBy('name-asc');
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', height: '38px' }}
              >
                <RotateCcw size={13} /> Clear
              </button>
            )}
          </div>
        </div>
      )}

      {/* Tab 1: Verified Accounts */}
      {activeTab === 'verified' && (
        <div className="content-card">
          {showUsersSkeleton ? (
            <div style={{ padding: '16px' }}>
              <TableSkeleton rows={6} cols={6} />
            </div>
          ) : (
            <>
            <div className="table-responsive">
              <table className="data-table data-table-stacked">
                <thead>
                  <tr>
                    <th>NAME &amp; ID NUMBER</th>
                    <th>EMAIL ADDRESS</th>
                    <th>DEPARTMENT / SPECIALIZATION</th>
                    <th>CONTACT NUMBER</th>
                    <th>ACCOUNT</th>
                    <th style={{ textAlign: 'right' }}>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers
                    .slice((Math.min(page, Math.max(1, Math.ceil(filteredUsers.length / pageSize))) - 1) * pageSize, Math.min(page, Math.max(1, Math.ceil(filteredUsers.length / pageSize))) * pageSize)
                    .map(user => {
                    const displayName = user.name || `${user.firstName || ''} ${user.middleName ? user.middleName + ' ' : ''}${user.lastName || ''}${user.extName ? ' ' + user.extName : ''}`;
                    const badge = getRoleBadgeStyle(user);
                    const rowRoleLower = String(user.role || user.userType || '').trim().toLowerCase();
                    const rowStatusLower = String(user.status || 'active').trim().toLowerCase();
                    const rowIsSup = Boolean(user.isSupervisor || user.is_supervisor);
                    const rowHasSup = Boolean(
                      user.supervisorId ||
                      user.supervisor_id ||
                      user.assignedSupervisor ||
                      (Array.isArray(user.assignedSupervisors) && user.assignedSupervisors.length > 0)
                    );
                    const rowNeedsSupervisor = rowStatusLower === 'active' && (rowRoleLower === 'faculty' || rowRoleLower === 'staff') && !rowIsSup && !rowHasSup;
                    return (
                      <tr
                        key={user.id}
                        onClick={() => {
                          if (typeof window !== 'undefined' && window.innerWidth <= 768) {
                            setViewingUser(user);
                          }
                        }}
                      >
                        <td data-label="Name & ID" style={{ minWidth: '240px' }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '11px' }}>
                            <UserAvatar user={user} displayName={displayName} />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: '700', color: '#0f172a', lineHeight: 1.3 }}>{displayName}</div>
                              <div style={{ fontSize: '11.5px', color: user.idNumber ? '#001f9c' : '#64748b', fontWeight: '600', marginTop: '2px', whiteSpace: 'nowrap' }}>
                                ID: {user.idNumber || 'Not assigned'}
                              </div>
                              {rowNeedsSupervisor && (
                                <div style={{ fontSize: '11px', color: '#b45309', fontWeight: '600', marginTop: '3px' }}>
                                  No Immediate Supervisor assigned
                                </div>
                              )}
                              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', marginTop: '6px' }}>
                                <span style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  fontWeight: '700',
                                  background: badge.bg,
                                  color: badge.color,
                                  border: badge.border,
                                  whiteSpace: 'nowrap'
                                }}>
                                  {badge.icon}
                                  {userRoleLabel(user)}
                                </span>
                                {Boolean(user.isSupervisor || user.is_supervisor) && (
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    padding: '2px 7px',
                                    borderRadius: '6px',
                                    fontSize: '10.5px',
                                    fontWeight: '700',
                                    background: '#e0e7ff',
                                    color: '#3730a3',
                                    border: '1px solid #c7d2fe',
                                    whiteSpace: 'nowrap'
                                  }}>
                                    <UserCheck size={11} /> Immediate Supervisor
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td data-label="Email" style={{ fontSize: '13px', color: '#334155', fontWeight: '500' }}>
                          {user.email || user.gmail}
                        </td>
                        <td data-label="Department / Trade" style={{ fontSize: '12.5px', color: '#334155', minWidth: '185px' }}>
                          {(user.department || user.office) && (
                            <div style={{ fontWeight: '600', color: '#0f172a', marginBottom: '2px' }}>
                              {user.department || user.office}
                            </div>
                          )}
                          {user.department && user.office && (
                            <div style={{ fontSize: '11.5px', color: '#1d4ed8', fontWeight: '600', marginBottom: '2px' }}>
                              Office: {user.office}
                            </div>
                          )}
                          {(user.academicRank || user.specialization) && (
                            <div style={{ fontSize: '11.5px', color: '#475569', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                              {user.academicRank && (
                                <span style={{ color: '#6366f1', fontWeight: '600' }}>{user.academicRank}</span>
                              )}
                              {user.specialization && (
                                <span style={{ color: '#d97706', fontWeight: '600' }}>Trade: {user.specialization}</span>
                              )}
                            </div>
                          )}
                          {(user.termStartYear || user.termEndYear) && (
                            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                              <span>{formatAcademicTerm(user.termStartYear, user.termEndYear)}</span>
                              {isAcademicTermExpired(user.termEndYear) && (
                                <span style={{ fontSize: '10px', fontWeight: '700', color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', padding: '1px 6px', borderRadius: '999px' }}>
                                  Expired Term
                                </span>
                              )}
                            </div>
                          )}
                          {(() => {
                            const roleLower = String(user.role || user.userType || '').toLowerCase();
                            if (roleLower === 'admin' || roleLower === 'superadmin' || roleLower === 'super_admin') return null;
                            if (user.supervisorName) {
                              return (
                                <div style={{
                                  fontSize: '11px',
                                  color: '#3730a3',
                                  fontWeight: '600',
                                  marginTop: '4px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  background: '#e0e7ff',
                                  padding: '2px 7px',
                                  borderRadius: '4px',
                                  border: '1px solid #c7d2fe',
                                  whiteSpace: 'nowrap'
                                }}>
                                  <UserCheck size={11} /> Reports to: {user.supervisorName}
                                </div>
                              );
                            }
                            if (!(user.isSupervisor || user.is_supervisor)) {
                              return (
                                <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '3px' }}>
                                  Reports to: <span style={{ color: '#d97706', fontWeight: '500' }}>Unassigned</span>
                                </div>
                              );
                            }
                            return null;
                          })()}
                        </td>
                        <td data-label="Contact" style={{ fontSize: '12.5px', color: '#64748b', whiteSpace: 'nowrap' }}>
                          {user.phone || user.contactNumber || '—'}
                        </td>
                        <td data-label="Account" style={{ whiteSpace: 'nowrap' }}>
                          {(() => {
                            const isUserActive = String(user.status || '').trim().toLowerCase() === 'active';
                            const isTech = String(user.role || user.userType || '').toLowerCase() === 'technician' || String(user.role || user.userType || '').toLowerCase() === 'maintenance';
                            const availStatus = String(user.availabilityStatus || 'available').toLowerCase();
                            return (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                                <span className={`badge ${isUserActive ? 'status-approved' : 'status-rejected'}`} style={{ whiteSpace: 'nowrap' }}>
                                  <span className="badge-dot"></span>
                                  {isUserActive ? 'Active' : 'Inactive'}
                                </span>
                                {isTech && (
                                  <span
                                    title={
                                      availStatus === 'off_duty'
                                        ? 'Off Duty / On Leave — not recommended for new dispatches'
                                        : availStatus === 'busy'
                                          ? 'Busy — currently handling active field work'
                                          : 'Available — on duty and ready for dispatch'
                                    }
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      fontSize: '11.5px',
                                      fontWeight: '700',
                                      padding: '2px 7px',
                                      borderRadius: '6px',
                                      whiteSpace: 'nowrap',
                                      background: availStatus === 'off_duty' ? '#fee2e2' : availStatus === 'busy' ? '#fef3c7' : '#ecfdf5',
                                      color: availStatus === 'off_duty' ? '#dc2626' : availStatus === 'busy' ? '#b45309' : '#047857',
                                      border: availStatus === 'off_duty' ? '1px solid #fecaca' : availStatus === 'busy' ? '1px solid #fde68a' : '1px solid #a7f3d0'
                                    }}
                                  >
                                    {availStatus === 'off_duty' ? 'Off Duty' : availStatus === 'busy' ? 'Busy' : 'Available'}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td data-label="Actions" className="stacked-actions" style={{ textAlign: 'right', verticalAlign: 'middle', whiteSpace: 'nowrap', width: '120px' }}>
                          {(() => {
                            const isUserActive = String(user.status || '').trim().toLowerCase() === 'active';
                            const roleLower = String(user.role || user.userType || '').toLowerCase();
                            const isProtectedAccount =
                              roleLower === 'superadmin' ||
                              roleLower === 'super_admin' ||
                              (currentUser?.id != null && Number(user.id) === Number(currentUser.id));
                            return (
                              <div className="table-actions" onClick={(e) => e.stopPropagation()} style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'stretch', gap: '6px', width: '96px' }}>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => handleOpenEdit(user)}
                                  title="Edit user profile"
                                  style={{ justifyContent: 'center', width: '100%' }}
                                >
                                  <Pencil size={12} />
                                  <span>Edit</span>
                                </button>

                                {isUserActive ? (
                                  <button
                                    type="button"
                                    className="btn btn-archive btn-sm"
                                    disabled={isProtectedAccount}
                                    onClick={() => !isProtectedAccount && setRemovingUser(user)}
                                    title={
                                      isProtectedAccount
                                        ? 'Super Administrator and your active session cannot be archived'
                                        : 'Archive and deactivate this account'
                                    }
                                    style={{ justifyContent: 'center', width: '100%' }}
                                  >
                                    <Archive size={12} />
                                    <span>Archive</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    disabled={isProtectedAccount}
                                    onClick={() => !isProtectedAccount && setTogglingUser(user)}
                                    title="Reactivate account access"
                                    style={{
                                      justifyContent: 'center',
                                      width: '100%',
                                      color: '#047857',
                                      background: '#ecfdf5',
                                      borderColor: '#a7f3d0',
                                    }}
                                  >
                                    {toggleBusy && togglingUser?.id === user.id
                                      ? <Spinner size={12} />
                                      : <UserCheck size={12} />}
                                    <span>{toggleBusy && togglingUser?.id === user.id ? 'Updating…' : 'Activate'}</span>
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {filteredUsers.length > 0 && (
              <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle, #e2e8f0)' }}>
                <Pagination
                  page={Math.min(page, Math.max(1, Math.ceil(filteredUsers.length / pageSize)))}
                  totalPages={Math.max(1, Math.ceil(filteredUsers.length / pageSize))}
                  onPageChange={setPage}
                  pageSize={pageSize}
                  onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
                  total={filteredUsers.length}
                  itemLabel="accounts"
                />
              </div>
            )}
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(togglingUser)}
        onClose={() => !toggleBusy && setTogglingUser(null)}
        onConfirm={async () => {
          if (!togglingUser) return;
          setToggleBusy(true);
          try {
            await toggleUserStatus(togglingUser.id);
            setTogglingUser(null);
          } finally {
            setToggleBusy(false);
          }
        }}
        title={
          String(togglingUser?.status || '').trim().toLowerCase() === 'active'
            ? 'Deactivate Account Access?'
            : 'Activate Account Access?'
        }
        message={
          togglingUser
            ? (String(togglingUser.status || '').trim().toLowerCase() === 'active'
              ? `Deactivate ${togglingUser.name || togglingUser.email}? They will not be able to sign in until reactivated (you can also Undo right after).`
              : `Reactivate ${togglingUser.name || togglingUser.email}? They will regain access to the FixIT portal.`)
            : ''
        }
        confirmText={
          String(togglingUser?.status || '').trim().toLowerCase() === 'active'
            ? 'Deactivate'
            : 'Activate'
        }
        isDanger={String(togglingUser?.status || '').trim().toLowerCase() === 'active'}
        isLoading={toggleBusy}
      />

      <ConfirmDialog
        isOpen={confirmDiscardEdit}
        onClose={() => setConfirmDiscardEdit(false)}
        onConfirm={() => {
          setConfirmDiscardEdit(false);
          setIsEditModalOpen(false);
          setEditingUser(null);
        }}
        title="Discard Unsaved Changes?"
        message="You have unsaved edits to this user account. Closing now will discard those changes."
        confirmText="Discard Changes"
        isDanger
      />

      <Modal isOpen={isEditModalOpen} onClose={handleRequestCloseEdit} title="Edit User Account" maxWidth="540px">
        <form onSubmit={handleSaveEdit}>
          <div style={{ fontSize: '12px', color: '#64748b', marginBottom: '12px' }}>
            Fields marked with <span style={{ color: '#dc2626', fontWeight: '700' }}>*</span> are required.
          </div>
          {editError && (
            <div role="alert" style={{ marginBottom: '12px', padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12.5px', fontWeight: '600' }}>
              {editError}
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
            <div className="form-group">
              <label className="form-label">First Name *</label>
              <input
                className="form-input"
                type="text"
                value={editForm.firstName ?? ''}
                onChange={event => setEditForm({ ...editForm, firstName: capitalizeWords(event.target.value) })}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Middle Name</label>
              <input
                className="form-input"
                type="text"
                value={editForm.middleName ?? ''}
                onChange={event => setEditForm({ ...editForm, middleName: capitalizeWords(event.target.value) })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Last Name *</label>
              <input
                className="form-input"
                type="text"
                value={editForm.lastName ?? ''}
                onChange={event => setEditForm({ ...editForm, lastName: capitalizeWords(event.target.value) })}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Extension Name</label>
              <select
                className="form-select"
                value={
                  !editForm.extName
                    ? ''
                    : ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'].includes(editForm.extName)
                      ? editForm.extName
                      : '__other__'
                }
                onChange={event => {
                  const val = event.target.value;
                  setEditForm({ ...editForm, extName: val === '__other__' ? ' ' : val });
                }}
              >
                <option value="">None (Optional)</option>
                {['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'].map(opt => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
                <option value="__other__">Other (Specify…)</option>
              </select>
              {editForm.extName && !['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'].includes(editForm.extName) && (
                <input
                  className="form-input"
                  type="text"
                  maxLength={20}
                  value={editForm.extName.trimStart()}
                  onChange={event => setEditForm({ ...editForm, extName: event.target.value || ' ' })}
                  placeholder="e.g. VI, Ph.D."
                  style={{ marginTop: '6px' }}
                />
              )}
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Gender *</label>
            <select
              className="form-select"
              value={editForm.gender ?? ''}
              onChange={event => setEditForm({ ...editForm, gender: event.target.value })}
              required
            >
              <option value="">Select gender</option>
              {ALLOWED_GENDERS.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Email *</label>
            <input
              className="form-input"
              type="email"
              value={editForm.email ?? ''}
              onChange={event => setEditForm({ ...editForm, email: event.target.value })}
              required
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
            <div className="form-group">
              <label className="form-label">Department</label>
              <select
                className="form-select"
                value={editForm.department ?? ''}
                onChange={event => setEditForm({ ...editForm, department: event.target.value })}
              >
                <option value="">None</option>
                {editForm.department && !departments.includes(editForm.department) && (
                  <option value={editForm.department}>{editForm.department}</option>
                )}
                {departments.map(dept => <option key={dept} value={dept}>{dept}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Office</label>
              {editForm.role === 'Admin' ? (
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
              ) : (
                <select
                  className="form-select"
                  value={editForm.designation ?? ''}
                  onChange={event => setEditForm({ ...editForm, designation: event.target.value })}
                >
                  <option value="">None</option>
                  {editForm.designation && !offices.includes(editForm.designation) && (
                    <option value={editForm.designation}>{editForm.designation}</option>
                  )}
                  {offices.map(off => <option key={off} value={off}>{off}</option>)}
                </select>
              )}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
            <div className="form-group">
              <label className="form-label">Term Start (Academic Year)</label>
              <select
                className="form-select"
                value={editForm.termStartYear ?? ''}
                onChange={event => setEditForm({ ...editForm, termStartYear: event.target.value })}
              >
                <option value="">Not set</option>
                {ayOptions.map(opt => <option key={opt.value} value={String(opt.value)}>{opt.label}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Term End (Academic Year)</label>
              <select
                className="form-select"
                value={editForm.termEndYear ?? ''}
                onChange={event => setEditForm({ ...editForm, termEndYear: event.target.value })}
              >
                <option value="">Not set</option>
                {ayOptions.map(opt => <option key={opt.value} value={String(opt.value)}>{opt.label}</option>)}
              </select>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Phone Number</label>
            <input
              className="form-input"
              type="tel"
              inputMode="numeric"
              maxLength={11}
              pattern="09[0-9]{9}"
              value={editForm.phone ?? ''}
              onChange={event => setEditForm({ ...editForm, phone: sanitizePhoneInput(event.target.value) })}
              placeholder="09123456789"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Role *</label>
            <select
              className="form-select"
              value={editForm.role}
              onChange={event => setEditForm({ ...editForm, role: event.target.value })}
              disabled={['admin', 'superadmin', 'super_admin'].includes(String(editingUser?.role || editingUser?.userType || '').toLowerCase())}
            >
              <option value="Faculty">Faculty</option>
              <option value="Staff">Staff</option>
              <option value="Maintenance">Maintenance Personnel</option>
              <option value="Campus Admin">Campus Administrator</option>
              <option value="Admin">PDAS Director</option>
              <option value="Super Admin">Super Administrator</option>
            </select>
          </div>

          {/* Academic Rank / Plantilla Position — for Faculty & Staff */}
          {(editForm.role === 'Faculty' || editForm.role === 'Staff') && (
            <div className="form-group">
              <label className="form-label">Position / Rank</label>
              <input
                className="form-input"
                type="text"
                value={editForm.academicRank ?? ''}
                onChange={e => setEditForm({ ...editForm, academicRank: capitalizeWords(e.target.value) })}
                placeholder="e.g. Instructor I, Administrative Officer II"
              />
            </div>
          )}

          {/* Maintenance Personnel Trade Specialization & Availability Status */}
          {editForm.role === 'Maintenance' && (
            <div style={{ background: '#fffbeb', padding: '12px 14px', borderRadius: '8px', border: '1px solid #fde68a', marginBottom: '16px' }}>
              <div className="form-group" style={{ marginBottom: '10px' }}>
                <label className="form-label" style={{ fontWeight: '700', color: '#92400e' }}>Trade Specialization</label>
                <select
                  className="form-select"
                  value={editForm.specialization || 'General Campus Facility'}
                  onChange={e => setEditForm({ ...editForm, specialization: e.target.value })}
                >
                  <option value="Electrical & HVAC">Electrical &amp; HVAC Systems</option>
                  <option value="Plumbing & Drainage">Plumbing &amp; Water Systems</option>
                  <option value="Carpentry & Masonry">Carpentry &amp; Structural Masonry</option>
                  <option value="Network & IT Infrastructure">Network &amp; IT Hardware</option>
                  <option value="General Campus Facility">General Campus Maintenance</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: '0' }}>
                <label className="form-label" style={{ fontWeight: '700', color: '#92400e' }}>Duty Availability Status</label>
                <select
                  className="form-select"
                  value={editForm.availabilityStatus || 'available'}
                  onChange={e => setEditForm({ ...editForm, availabilityStatus: e.target.value })}
                >
                  <option value="available">Available (On Duty - Ready for Dispatch)</option>
                  <option value="busy">Busy (Active On Field Job)</option>
                  <option value="off_duty">Off Duty / On Leave</option>
                </select>
              </div>
            </div>
          )}

          {/* Immediate Supervisor is derived from Manage Offices */}
          <div style={{ marginBottom: '14px', fontSize: '12px', color: '#64748b' }}>
            Immediate Supervisor: <strong style={{ color: '#334155' }}>{editingUser?.supervisorName || 'Assigned via Manage Offices'}</strong>
          </div>
          {editAdminBlocked && (
            <div role="alert" style={{ marginBottom: '12px', padding: '10px 12px', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '12.5px', fontWeight: '600' }}>
              {editAdminBlockedMessage}
            </div>
          )}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={isSavingEdit || editAdminBlocked}
            title={editAdminBlocked ? editAdminBlockedMessage : undefined}
            style={{ width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', opacity: editAdminBlocked ? 0.55 : 1 }}
          >
            {isSavingEdit && <Spinner size={15} />}
            <span>{isSavingEdit ? 'Saving Changes…' : 'Save Changes'}</span>
          </button>
        </form>
      </Modal>

      {/* Personnel registration opens in place so the directory stays in view. */}
      <Modal
        isOpen={isRegisterOpen}
        onClose={handleCloseRegister}
        title="Register New User"
        maxWidth="920px"
      >
        <UserRegistrationForm variant="modal" onClose={handleCloseRegister} />
      </Modal>

      {/* Mobile Quick User Profile Overlay */}
      {viewingUser && (() => {
        const displayName = getUserDisplayName(viewingUser) || viewingUser.email;
        const badge = getRoleBadgeStyle(viewingUser);
        const isUserActive = String(viewingUser.status || '').trim().toLowerCase() === 'active';
        const roleLower = String(viewingUser.role || viewingUser.userType || '').toLowerCase();
        const isProtectedAccount =
          roleLower === 'superadmin' ||
          roleLower === 'super_admin' ||
          (currentUser?.id != null && Number(viewingUser.id) === Number(currentUser.id));
        return (
          <Modal
            isOpen
            onClose={() => setViewingUser(null)}
            title="Personnel Details"
            maxWidth="480px"
            footer={
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const target = viewingUser;
                    setViewingUser(null);
                    handleOpenEdit(target);
                  }}
                >
                  <Pencil size={13} /> Edit
                </button>
                {isUserActive && !isProtectedAccount && (
                  <button
                    type="button"
                    className="btn btn-archive btn-sm"
                    onClick={() => {
                      const target = viewingUser;
                      setViewingUser(null);
                      setRemovingUser(target);
                    }}
                  >
                    <Archive size={13} /> Archive
                  </button>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewingUser(null)}>
                  Close
                </button>
              </>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <UserAvatar user={viewingUser} displayName={displayName} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: '800', fontSize: '15px', color: '#0f172a' }}>{displayName}</div>
                  <div style={{ fontSize: '12px', color: '#001f9c', fontWeight: '600' }}>
                    ID: {viewingUser.idNumber || 'Not assigned'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '3px 8px', borderRadius: '6px', fontSize: '11.5px', fontWeight: '700', background: badge.bg, color: badge.color, border: badge.border }}>
                  {badge.icon} {userRoleLabel(viewingUser)}
                </span>
                <span className={`badge ${isUserActive ? 'status-approved' : 'status-rejected'}`}>
                  <span className="badge-dot"></span>
                  {isUserActive ? 'Active' : 'Inactive'}
                </span>
                {Boolean(viewingUser.isSupervisor || viewingUser.is_supervisor) && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: '700', background: '#e0e7ff', color: '#3730a3', border: '1px solid #c7d2fe' }}>
                    <UserCheck size={11} /> Immediate Supervisor
                  </span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '12px', borderRadius: '10px', background: 'var(--bg-sunken)', border: '1px solid var(--border-subtle, #e2e8f0)', fontSize: '12.5px' }}>
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>Email</div>
                  <div style={{ fontWeight: '600', color: '#0f172a', wordBreak: 'break-word' }}>{viewingUser.email || viewingUser.gmail || '—'}</div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>Contact</div>
                  <div style={{ fontWeight: '600', color: '#0f172a' }}>{viewingUser.phone || viewingUser.contactNumber || '—'}</div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>Department / Office</div>
                  <div style={{ fontWeight: '600', color: '#0f172a' }}>{viewingUser.department || viewingUser.office || '—'}</div>
                </div>
                {(viewingUser.academicRank || viewingUser.specialization) && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>Rank / Specialization</div>
                    <div style={{ fontWeight: '600', color: '#0f172a' }}>{[viewingUser.academicRank, viewingUser.specialization].filter(Boolean).join(' • ')}</div>
                  </div>
                )}
                {viewingUser.supervisorName && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>Immediate Supervisor</div>
                    <div style={{ fontWeight: '600', color: '#3730a3' }}>{viewingUser.supervisorName}</div>
                  </div>
                )}
              </div>
            </div>
          </Modal>
        );
      })()}

      {/* Safe Archive Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(removingUser)}
        onClose={() => setRemovingUser(null)}
        onConfirm={handleConfirmRemove}
        title="Archive Personnel Account"
        message={`Are you sure you want to archive ${removingUser?.name || removingUser?.email || 'this personnel'} in FixIT? Their system access will be deactivated and preserved for institutional records.`}
        confirmText="Archive Account"
        cancelText="Cancel"
        isDanger={false}
      />
    </div>
  );
};

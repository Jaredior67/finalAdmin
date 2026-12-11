import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  GraduationCap,
  Landmark,
  Plus,
  Pencil,
  Archive,
  RotateCcw,
  Users,
  UserCheck,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../components/ui/Toast';
import { PageHeader } from '../../components/common/PageHeader';
import { ListSearchField } from '../../components/common/ListSearchField';
import { Modal } from '../../components/common/Modal';
import { SearchableUserSelect } from '../../components/common/SearchableUserSelect';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { TableSkeleton, useDelayedLoading } from '../../components/common/Skeleton';
import { Pagination } from '../../components/ui/Pagination';
import { Spinner } from '../../components/ui/Spinner';
import { capitalizeWords } from '../../utils/inputValidation';
import {
  getCurrentAcademicYearStart,
  getAcademicYearOptions,
  formatAcademicTerm,
  isAcademicTermExpired,
} from '../../utils/academicTerm';

/* Reference labels for designated heads so Super Administrator can easily spot
   which registered account to link once created. */
const DESIGNATED_HEAD_HINTS = {
  bsit: 'Sonia Lyn B. Bolivar',
  bshm: 'Barbara P. Tabangcura',
  bse: 'Roselyn G. Abuan',
  btvted: 'Roshin B. Quitor',
  'research office': 'Dr. Rosalie Diaday',
};

export const ManageOffices = ({ onBack, backLabel }) => {
  const {
    orgUnits = [],
    isLoadingOrgUnits,
    users = [],
    createOrgUnit,
    updateOrgUnit,
    archiveOrgUnit,
    restoreOrgUnit,
  } = useData();
  const { toast } = useToast();

  const ayOptions = useMemo(() => getAcademicYearOptions(), []);
  const currentAyStart = useMemo(() => getCurrentAcademicYearStart(), []);

  const [initialPreset] = useState(() => {
    try {
      const raw = sessionStorage.getItem('fixit_manage_offices_preset');
      if (!raw) return null;
      sessionStorage.removeItem('fixit_manage_offices_preset');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  });

  const [activeType, setActiveType] = useState(() => initialPreset?.activeType || 'department'); // 'all' | 'department' | 'office' | 'archived'
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(() => initialPreset?.statusFilter || 'all'); // 'all' | 'assigned' | 'unassigned' | 'expired' | 'needs_attention'

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState(null);
  const [form, setForm] = useState({
    type: 'department',
    name: '',
    supervisorId: '',
    supervisorTermStartYear: String(currentAyStart),
    supervisorTermEndYear: String(currentAyStart + 1),
  });
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Members preview modal state
  const [viewingMembersUnit, setViewingMembersUnit] = useState(null);

  // Archive / Restore confirmation state (no hard delete)
  const [archivingUnit, setArchivingUnit] = useState(null);
  const [isArchiving, setIsArchiving] = useState(false);
  const [restoringId, setRestoringId] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  useEffect(() => { setPage(1); }, [activeType, statusFilter, search]);

  const showSkeleton = useDelayedLoading(Boolean(isLoadingOrgUnits) && orgUnits.length === 0);

  // Active registered users eligible to be assigned as Immediate Supervisor
  const activeUsers = useMemo(
    () =>
      users
        .filter((u) => String(u.status || 'active').toLowerCase() === 'active')
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))),
    [users]
  );

  const activeUnits = useMemo(
    () => orgUnits.filter((u) => !u.isArchived),
    [orgUnits]
  );
  const archivedUnits = useMemo(
    () =>
      orgUnits
        .filter((u) => u.isArchived)
        .sort((a, b) => {
          const tA = a.archivedAt ? Date.parse(String(a.archivedAt).replace(' ', 'T')) || 0 : 0;
          const tB = b.archivedAt ? Date.parse(String(b.archivedAt).replace(' ', 'T')) || 0 : 0;
          return tB - tA || Number(b.id || 0) - Number(a.id || 0);
        }),
    [orgUnits]
  );
  const departmentsList = useMemo(
    () => activeUnits.filter((u) => u.type === 'department'),
    [activeUnits]
  );
  const officesList = useMemo(
    () => activeUnits.filter((u) => u.type === 'office'),
    [activeUnits]
  );

  const expiredHeadCount = useMemo(
    () => activeUnits.filter((u) => u.isTermExpired).length,
    [activeUnits]
  );
  const expiredPersonnelCount = useMemo(
    () =>
      activeUsers.filter((u) => isAcademicTermExpired(u.termEndYear)).length,
    [activeUsers]
  );
  const assignedCount = useMemo(
    () => activeUnits.filter((u) => Boolean(u.supervisorId)).length,
    [activeUnits]
  );
  const unassignedCount = activeUnits.length - assignedCount;

  const visibleUnits = useMemo(() => {
    const base =
      activeType === 'all'
        ? activeUnits
        : activeType === 'department'
          ? departmentsList
          : activeType === 'office'
            ? officesList
            : archivedUnits;
    const term = search.trim().toLowerCase();
    return base.filter((unit) => {
      const matchesSearch =
        !term ||
        String(unit.name || '').toLowerCase().includes(term) ||
        String(unit.supervisorName || '').toLowerCase().includes(term) ||
        String(DESIGNATED_HEAD_HINTS[String(unit.name || '').toLowerCase()] || '')
          .toLowerCase()
          .includes(term);
      const matchesStatus =
        activeType === 'archived' ||
        statusFilter === 'all' ||
        (statusFilter === 'assigned' && Boolean(unit.supervisorId)) ||
        (statusFilter === 'unassigned' && !unit.supervisorId) ||
        (statusFilter === 'expired' && Boolean(unit.isTermExpired)) ||
        (statusFilter === 'needs_attention' && (!unit.supervisorId || Boolean(unit.isTermExpired)));
      return matchesSearch && matchesStatus;
    });
  }, [activeType, activeUnits, departmentsList, officesList, archivedUnits, search, statusFilter]);

  const membersOfViewingUnit = useMemo(() => {
    if (!viewingMembersUnit) return [];
    const targetName = String(viewingMembersUnit.name || '').trim().toLowerCase();
    return activeUsers.filter((u) => {
      const field = viewingMembersUnit.type === 'department' ? u.department : u.office;
      return String(field || '').trim().toLowerCase() === targetName;
    });
  }, [viewingMembersUnit, activeUsers]);

  const openCreateModal = (type) => {
    setEditingUnit(null);
    setFormError('');
    setForm({
      type,
      name: '',
      supervisorId: '',
      supervisorTermStartYear: String(currentAyStart),
      supervisorTermEndYear: String(currentAyStart + 1),
    });
    setModalOpen(true);
  };

  const openEditModal = (unit) => {
    setEditingUnit(unit);
    setFormError('');
    setForm({
      type: unit.type,
      name: unit.name || '',
      supervisorId: unit.supervisorId ? String(unit.supervisorId) : '',
      supervisorTermStartYear:
        unit.supervisorTermStartYear != null ? String(unit.supervisorTermStartYear) : String(currentAyStart),
      supervisorTermEndYear:
        unit.supervisorTermEndYear != null ? String(unit.supervisorTermEndYear) : String(currentAyStart + 1),
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const cleanName = form.name.trim();
    if (!cleanName) {
      setFormError('Please enter an office or department name.');
      return;
    }

    const hasSup = Boolean(form.supervisorId);
    const startYr = hasSup && form.supervisorTermStartYear ? Number(form.supervisorTermStartYear) : null;
    const endYr = hasSup && form.supervisorTermEndYear ? Number(form.supervisorTermEndYear) : null;
    if (hasSup && startYr && endYr && endYr < startYr) {
      setFormError('Supervisor term End Academic Year cannot be earlier than Start Academic Year.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        type: form.type,
        name: cleanName,
        supervisorId: hasSup ? Number(form.supervisorId) : null,
        supervisorTermStartYear: startYr,
        supervisorTermEndYear: endYr,
      };
      if (editingUnit) {
        const res = await updateOrgUnit(editingUnit.id, payload);
        toast(res?.message || 'Office/Department updated.', 'success');
      } else {
        const res = await createOrgUnit(payload);
        toast(res?.message || 'Office/Department created.', 'success');
      }
      setModalOpen(false);
      setEditingUnit(null);
    } catch (err) {
      const msg = err?.message || 'Failed to save changes.';
      setFormError(msg);
      toast(msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archivingUnit) return;
    const unit = archivingUnit;
    setIsArchiving(true);
    try {
      await archiveOrgUnit(unit.id);
      toast(`"${unit.name}" archived.`, 'success', {
        actionLabel: 'Undo',
        onAction: () => restoreOrgUnit(unit.id).catch(() => { }),
      });
      setArchivingUnit(null);
    } catch (err) {
      toast(err?.message || 'Could not archive this office/department.', 'error');
    } finally {
      setIsArchiving(false);
    }
  };

  const handleRestoreUnit = async (unit) => {
    if (!unit || restoringId) return;
    setRestoringId(unit.id);
    try {
      await restoreOrgUnit(unit.id);
      toast(`"${unit.name}" restored to active ${unit.type === 'department' ? 'departments' : 'offices'}.`, 'success');
    } catch (err) {
      toast(err?.message || 'Could not restore this office/department.', 'error');
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <PageHeader
        breadcrumbs={['Administration', 'Manage Offices']}
        title="Manage Offices"
        description="Manage departments, offices, and assigned heads."
        onBack={onBack}
        backLabel={backLabel}
        action={
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openCreateModal('department')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Plus size={15} /> Add Department
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openCreateModal('office')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Plus size={15} /> Add Office
            </button>
          </div>
        }
      />

      {/* Non-blocking Expired Term Alert Banner */}
      {(expiredHeadCount > 0 || expiredPersonnelCount > 0) && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
            padding: '12px 16px',
            borderRadius: '10px',
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <AlertTriangle size={18} style={{ flexShrink: 0, color: '#d97706' }} />
            <span>
              <strong>Academic Year Term Renewal Needed:</strong>{' '}
              {expiredHeadCount > 0 && `${expiredHeadCount} Immediate Supervisor term${expiredHeadCount === 1 ? '' : 's'} expired`}
              {expiredHeadCount > 0 && expiredPersonnelCount > 0 ? ' · ' : ''}
              {expiredPersonnelCount > 0 && `${expiredPersonnelCount} personnel account term${expiredPersonnelCount === 1 ? '' : 's'} expired`}
              . Accounts remain active until renewed.
            </span>
          </div>
          {expiredHeadCount > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                if (statusFilter === 'expired') {
                  setStatusFilter('all');
                } else {
                  setActiveType('all');
                  setStatusFilter('expired');
                }
              }}
              style={{
                background: statusFilter === 'expired' ? '#b45309' : '#fef3c7',
                color: statusFilter === 'expired' ? '#ffffff' : '#92400e',
                border: '1px solid #fcd34d',
                fontWeight: '700',
              }}
            >
              {statusFilter === 'expired' ? 'Show All' : 'Filter Expired Heads'}
            </button>
          )}
        </div>
      )}

      {/* KPI Cards (matching SuperAdminDashboard 2x2 mobile / 4-up desktop layout) */}
      <div className="sa-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        {[
          {
            label: 'Academic Departments',
            value: departmentsList.length,
            linkText: 'View departments',
            icon: GraduationCap,
            accent: '#001f9c',
            iconBg: '#eff6ff',
            isSelected: activeType === 'department' && statusFilter === 'all',
            onClick: () => { setActiveType('department'); setStatusFilter('all'); },
          },
          {
            label: 'Administrative Offices',
            value: officesList.length,
            linkText: 'View offices',
            icon: Landmark,
            accent: '#6d28d9',
            iconBg: '#f5f3ff',
            isSelected: activeType === 'office' && statusFilter === 'all',
            onClick: () => { setActiveType('office'); setStatusFilter('all'); },
          },
          {
            label: 'Assigned Supervisors',
            value: assignedCount,
            linkText: 'Filter assigned',
            icon: UserCheck,
            accent: '#059669',
            iconBg: '#ecfdf5',
            isSelected: statusFilter === 'assigned' && activeType !== 'archived',
            onClick: () => { setActiveType('all'); setStatusFilter((prev) => (prev === 'assigned' ? 'all' : 'assigned')); },
          },
          {
            label: 'Unassigned / Expired',
            value: unassignedCount + expiredHeadCount,
            linkText: 'Needs attention',
            icon: Clock,
            accent: '#d97706',
            iconBg: '#fffbeb',
            isSelected: statusFilter === 'needs_attention' && activeType !== 'archived',
            onClick: () => { setActiveType('all'); setStatusFilter((prev) => (prev === 'needs_attention' ? 'all' : 'needs_attention')); },
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              className="sa-kpi-card"
              onClick={card.onClick}
              aria-pressed={card.isSelected}
              title={`Filter by ${card.label}`}
              style={{
                background: 'var(--bg-card)',
                borderRadius: '14px',
                padding: '20px',
                border: card.isSelected ? `2px solid ${card.accent}` : '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                cursor: 'pointer',
                textAlign: 'left',
                width: '100%',
                transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                boxShadow: card.isSelected
                  ? '0 4px 12px rgba(15, 23, 42, 0.08)'
                  : '0 1px 3px rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', width: '100%' }}>
                <span style={{ fontSize: '13px', fontWeight: '600', color: '#64748b' }}>
                  {card.label}
                </span>
                <div
                  className="sa-kpi-icon"
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '10px',
                    background: card.iconBg,
                    color: card.accent,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Icon size={20} />
                </div>
              </div>
              <div>
                <div className="sa-kpi-value" style={{ fontSize: '28px', fontWeight: '800', color: '#0f172a', lineHeight: 1.1 }}>
                  {card.value}
                </div>
              </div>
              <div className="sa-kpi-link" style={{ fontSize: '12px', color: card.accent, fontWeight: '600', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <span>{card.linkText}</span>
                <ArrowRight size={14} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Workspace Controls: Tabs + Search + Filter */}
      <div
        className="content-card mo-workspace-bar"
        style={{
          padding: '14px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div className="mo-tabs-row" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setActiveType('all')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '9px 15px',
              borderRadius: '9px',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              border: activeType === 'all' ? '1px solid #001f9c' : '1px solid var(--border-subtle, #e2e8f0)',
              background: activeType === 'all' ? '#001f9c' : 'var(--bg-card, #ffffff)',
              color: activeType === 'all' ? '#ffffff' : '#334155',
            }}
          >
            <Landmark size={15} />
            <span>All Active ({activeUnits.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveType('department')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '9px 15px',
              borderRadius: '9px',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              border: activeType === 'department' ? '1px solid #001f9c' : '1px solid var(--border-subtle, #e2e8f0)',
              background: activeType === 'department' ? '#001f9c' : 'var(--bg-card, #ffffff)',
              color: activeType === 'department' ? '#ffffff' : '#334155',
            }}
          >
            <GraduationCap size={15} />
            <span>Academic Departments ({departmentsList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveType('office')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '9px 15px',
              borderRadius: '9px',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              border: activeType === 'office' ? '1px solid #001f9c' : '1px solid var(--border-subtle, #e2e8f0)',
              background: activeType === 'office' ? '#001f9c' : 'var(--bg-card, #ffffff)',
              color: activeType === 'office' ? '#ffffff' : '#334155',
            }}
          >
            <Building2 size={15} />
            <span>Administrative Offices ({officesList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveType('archived')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '9px 15px',
              borderRadius: '9px',
              fontSize: '13px',
              fontWeight: '700',
              cursor: 'pointer',
              border: activeType === 'archived' ? '1px solid #001f9c' : '1px solid var(--border-subtle, #e2e8f0)',
              background: activeType === 'archived' ? '#001f9c' : 'var(--bg-card, #ffffff)',
              color: activeType === 'archived' ? '#ffffff' : '#334155',
            }}
          >
            <Archive size={15} />
            <span>Archived ({archivedUnits.length})</span>
          </button>
        </div>

        <div className="mo-filter-controls" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <ListSearchField
            value={search}
            onChange={setSearch}
            placeholder={
              activeType === 'department'
                ? 'Search departments or heads…'
                : activeType === 'office'
                  ? 'Search offices or heads…'
                  : activeType === 'archived'
                    ? 'Search archived units…'
                    : 'Search all offices, departments, or heads…'
            }
            ariaLabel="Search offices and departments"
            className="mo-search-wrap"
            style={{ flex: '1 1 230px', maxWidth: '280px' }}
          />
          {activeType !== 'archived' && (
            <select
              className="select-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ minHeight: '36px' }}
            >
              <option value="all">All Status</option>
              <option value="assigned">With Assigned Head</option>
              <option value="unassigned">No Head Assigned</option>
              <option value="expired">Expired Term</option>
              <option value="needs_attention">Unassigned or Expired</option>
            </select>
          )}
          {(search.trim() !== '' || (activeType !== 'archived' && statusFilter !== 'all')) && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => { setSearch(''); setStatusFilter('all'); }}
              style={{ minHeight: '36px' }}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Main Table */}
      <div className="content-card">
        {showSkeleton ? (
          <div style={{ padding: '16px' }}>
            <TableSkeleton rows={6} cols={5} />
          </div>
        ) : (
          <>
          <div className="table-responsive">
            <table className="data-table data-table-stacked">
              <thead>
                <tr>
                  <th>
                    {activeType === 'department'
                      ? 'DEPARTMENT'
                      : activeType === 'office'
                        ? 'ADMINISTRATIVE OFFICE'
                        : activeType === 'archived'
                          ? 'ARCHIVED OFFICE / DEPARTMENT'
                          : 'OFFICE / DEPARTMENT'}
                  </th>
                  <th>IMMEDIATE SUPERVISOR (HEAD)</th>
                  <th>SUPERVISOR TERM</th>
                  <th>MEMBERS</th>
                  <th style={{ textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {visibleUnits.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted, #64748b)' }}>
                      <div>
                        {activeType === 'archived'
                          ? 'No archived offices or departments.'
                          : `No ${activeType === 'department' ? 'departments' : activeType === 'office' ? 'offices' : 'offices or departments'} match your filter.`}
                      </div>
                      {(search.trim() !== '' || (activeType !== 'archived' && statusFilter !== 'all')) && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => { setSearch(''); setStatusFilter('all'); }}
                          style={{ marginTop: '10px' }}
                        >
                          Reset Filters
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  visibleUnits
                    .slice((Math.min(page, Math.max(1, Math.ceil(visibleUnits.length / pageSize))) - 1) * pageSize, Math.min(page, Math.max(1, Math.ceil(visibleUnits.length / pageSize))) * pageSize)
                    .map((unit) => {
                    const hintHead = DESIGNATED_HEAD_HINTS[String(unit.name || '').toLowerCase()];
                    return (
                      <tr key={unit.id}>
                        <td data-label="Office / Department">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: '700', color: '#0f172a', fontSize: '13.5px' }}>
                              {unit.name}
                            </span>
                            {(activeType === 'all' || activeType === 'archived') && (
                              <span style={{
                                fontSize: '10.5px',
                                fontWeight: '700',
                                padding: '1px 7px',
                                borderRadius: '999px',
                                background: unit.type === 'department' ? '#eff6ff' : '#f0f9ff',
                                color: unit.type === 'department' ? '#1d4ed8' : '#0369a1',
                                border: `1px solid ${unit.type === 'department' ? '#bfdbfe' : '#bae6fd'}`,
                              }}>
                                {unit.type === 'department' ? 'Department' : 'Office'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label="Immediate Supervisor">
                          {unit.supervisorId && unit.supervisorName ? (
                            <div>
                              <div style={{ fontWeight: '700', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <UserCheck size={14} color="#059669" />
                                <span>{unit.supervisorName}</span>
                              </div>
                              <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #64748b)' }}>
                                {unit.supervisorEmail}
                              </div>
                            </div>
                          ) : (
                            <div>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  fontSize: '12px',
                                  fontWeight: '600',
                                  color: '#b45309',
                                  background: '#fffbeb',
                                  border: '1px solid #fde68a',
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                }}
                              >
                                Unassigned
                              </span>
                              {hintHead && (
                                <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #64748b)', marginTop: '3px' }}>
                                  Designated: <strong>{hintHead}</strong> (register account to assign)
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td data-label="Supervisor Term">
                          {unit.supervisorId ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                              <span style={{ fontSize: '12.5px', fontWeight: '600', color: '#334155', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                <Calendar size={13} color="#64748b" />
                                {formatAcademicTerm(unit.supervisorTermStartYear, unit.supervisorTermEndYear)}
                              </span>
                              {unit.isTermExpired ? (
                                <span style={{ fontSize: '11px', fontWeight: '700', color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', padding: '1px 7px', borderRadius: '999px' }}>
                                  Expired Term
                                </span>
                              ) : unit.supervisorTermEndYear ? (
                                <span style={{ fontSize: '11px', fontWeight: '700', color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '1px 7px', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                  <CheckCircle2 size={11} /> Active Term
                                </span>
                              ) : null}
                            </div>
                          ) : (
                            <span style={{ fontSize: '12px', color: '#94a3b8' }}>—</span>
                          )}
                        </td>
                        <td data-label="Members">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setViewingMembersUnit(unit)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              fontSize: '12px',
                              fontWeight: '600',
                              background: '#eff6ff',
                              color: '#1e40af',
                              border: '1px solid #bfdbfe',
                              boxShadow: 'none'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = '#dbeafe';
                              e.currentTarget.style.borderColor = '#93c5fd';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = '#eff6ff';
                              e.currentTarget.style.borderColor = '#bfdbfe';
                            }}
                          >
                            <Users size={13} />
                            <span>{unit.memberCount} {unit.memberCount === 1 ? 'Member' : 'Members'}</span>
                          </button>
                        </td>
                        <td data-label="Actions" className="stacked-actions" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {unit.isArchived ? (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={restoringId === unit.id}
                              onClick={() => handleRestoreUnit(unit)}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                            >
                              {restoringId === unit.id ? <Spinner size={12} /> : <RotateCcw size={12} />}
                              <span>{restoringId === unit.id ? 'Restoring…' : 'Restore'}</span>
                            </button>
                          ) : (
                            <div className="table-actions">
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => openEditModal(unit)}
                              >
                                <Pencil size={12} />
                                <span>{unit.supervisorId ? 'Edit / Renew' : 'Assign Head'}</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-archive btn-sm"
                                onClick={() => setArchivingUnit(unit)}
                                title={`Archive ${unit.name}`}
                              >
                                <Archive size={13} />
                                <span>Archive</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {visibleUnits.length > 0 && (
            <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle, #e2e8f0)' }}>
              <Pagination
                page={Math.min(page, Math.max(1, Math.ceil(visibleUnits.length / pageSize)))}
                totalPages={Math.max(1, Math.ceil(visibleUnits.length / pageSize))}
                onPageChange={setPage}
                pageSize={pageSize}
                onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
                total={visibleUnits.length}
                itemLabel="units"
              />
            </div>
          )}
          </>
        )}
      </div>

      {/* Add / Edit Office or Department Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => !isSaving && setModalOpen(false)}
        title={
          editingUnit
            ? `Edit ${editingUnit.type === 'department' ? 'Department' : 'Office'} & Supervisor`
            : `Add New ${form.type === 'department' ? 'Academic Department' : 'Administrative Office'}`
        }
        maxWidth="520px"
      >
        <form onSubmit={handleSubmit}>
          {formError && (
            <div role="alert" style={{ marginBottom: '12px', padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12.5px', fontWeight: '600' }}>
              {formError}
            </div>
          )}

          <div className="form-group">
            <label className="form-label">
              {form.type === 'department' ? 'Department Name' : 'Office Name'} <span className="label-required">*</span>
            </label>
            <input
              type="text"
              className="form-input"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: capitalizeWords(e.target.value) }))}
              placeholder={form.type === 'department' ? 'e.g. BSIT, BIndTech' : 'e.g. Research Office'}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="manage-offices-supervisor-select">
              Assigned Immediate Supervisor (Head)
            </label>
            <SearchableUserSelect
              id="manage-offices-supervisor-select"
              value={form.supervisorId}
              users={activeUsers}
              onChange={(nextId) => setForm((prev) => ({ ...prev, supervisorId: nextId }))}
              unassignedLabel="Unassigned (assign later)"
            />
            <div className="form-help">
              Type a name, email, or role to find an active account quickly. Every member of this {form.type} will automatically report to this head.
            </div>
          </div>

          {form.supervisorId && (
            <div className="form-grid-2-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div className="form-group">
                <label className="form-label">Term Start (Academic Year)</label>
                <select
                  className="form-select"
                  value={form.supervisorTermStartYear}
                  onChange={(e) => setForm((prev) => ({ ...prev, supervisorTermStartYear: e.target.value }))}
                >
                  <option value="">Not set</option>
                  {ayOptions.map((opt) => (
                    <option key={opt.value} value={String(opt.value)}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Term End (Academic Year)</label>
                <select
                  className="form-select"
                  value={form.supervisorTermEndYear}
                  onChange={(e) => setForm((prev) => ({ ...prev, supervisorTermEndYear: e.target.value }))}
                >
                  <option value="">Not set</option>
                  {ayOptions.map((opt) => (
                    <option key={opt.value} value={String(opt.value)}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="form-actions-bar" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '16px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSaving}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
            >
              {isSaving && <Spinner size={14} />}
              <span>{isSaving ? 'Saving…' : editingUnit ? 'Save Changes' : 'Create'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Members List Modal */}
      <Modal
        isOpen={Boolean(viewingMembersUnit)}
        onClose={() => setViewingMembersUnit(null)}
        title={viewingMembersUnit ? `${viewingMembersUnit.name} — Members` : 'Members'}
        maxWidth="620px"
        footer={
          viewingMembersUnit && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setViewingMembersUnit(null)}
              >
                Close
              </button>
              {!viewingMembersUnit.isArchived && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const target = viewingMembersUnit;
                    setViewingMembersUnit(null);
                    openEditModal(target);
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <Pencil size={12} />
                  <span>{viewingMembersUnit.supervisorId ? 'Edit / Renew Head' : 'Assign Head'}</span>
                </button>
              )}
            </div>
          )
        }
      >
        {viewingMembersUnit && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'var(--bg-sunken)', border: '1px solid var(--border-subtle, #e2e8f0)', fontSize: '12.5px' }}>
              <strong>Immediate Supervisor:</strong>{' '}
              {viewingMembersUnit.supervisorName || 'Unassigned'}
              {viewingMembersUnit.supervisorId && (
                <span style={{ marginLeft: '8px', color: 'var(--text-muted, #64748b)' }}>
                  ({formatAcademicTerm(viewingMembersUnit.supervisorTermStartYear, viewingMembersUnit.supervisorTermEndYear)})
                </span>
              )}
            </div>
            {membersOfViewingUnit.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--text-muted, #64748b)', fontSize: '13px' }}>
                No active personnel are currently assigned to {viewingMembersUnit.name}.
              </div>
            ) : (
              <div className="table-responsive">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>PERSONNEL</th>
                      <th>ROLE</th>
                      <th>ACADEMIC TERM</th>
                    </tr>
                  </thead>
                  <tbody>
                    {membersOfViewingUnit.map((m) => {
                      const isHead = Number(m.id) === Number(viewingMembersUnit.supervisorId);
                      const expired = isAcademicTermExpired(m.termEndYear);
                      return (
                        <tr key={m.id}>
                          <td>
                            <div style={{ fontWeight: '700', color: '#0f172a' }}>
                              {m.name}
                              {isHead && (
                                <span style={{ marginLeft: '6px', fontSize: '10.5px', fontWeight: '700', color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '1px 6px', borderRadius: '999px' }}>
                                  Head
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '11.5px', color: 'var(--text-muted, #64748b)' }}>{m.email}</div>
                          </td>
                          <td style={{ fontSize: '12.5px', textTransform: 'capitalize' }}>{m.role}</td>
                          <td>
                            <div style={{ fontSize: '12px', fontWeight: '600', color: '#334155' }}>
                              {formatAcademicTerm(m.termStartYear, m.termEndYear)}
                            </div>
                            {expired && (
                              <span style={{ fontSize: '10.5px', fontWeight: '700', color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', padding: '1px 6px', borderRadius: '999px' }}>
                                Expired Term
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Archive Confirmation (logical archive — no hard delete) */}
      <ConfirmDialog
        isOpen={Boolean(archivingUnit)}
        onClose={() => !isArchiving && setArchivingUnit(null)}
        onConfirm={handleConfirmArchive}
        title={`Archive ${archivingUnit?.type === 'department' ? 'Department' : 'Office'}?`}
        message={
          archivingUnit
            ? `Archive "${archivingUnit.name}"? It will be hidden from new registration forms while preserving all historical records, and you can restore it anytime from the Archived tab.`
            : ''
        }
        confirmText="Archive"
        isDanger={false}
        isLoading={isArchiving}
      />
    </div>
  );
};

export default ManageOffices;

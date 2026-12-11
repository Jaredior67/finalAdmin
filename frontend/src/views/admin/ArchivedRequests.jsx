import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Archive,
  Bell,
  Building2,
  CheckCircle2,
  CheckSquare,
  FileText,
  RotateCcw,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { StatusBadge, CategoryPill, UrgencyBadge } from '../../components/common/StatusBadge';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { SelectionActionBar } from '../../components/common/SelectionActionBar';
import { Modal } from '../../components/common/Modal';
import { PageHeader } from '../../components/common/PageHeader';
import { JobRequestPrintSheet } from '../../components/common/JobRequestPrintSheet';
import { PrintPortal } from '../../components/common/PrintPortal';
import { PrintActionControls } from '../../components/common/PrintActionControls';
import { formatTicketDate } from '../../components/common/TimeGreeting';
import { TableSkeleton, useDelayedLoading } from '../../components/common/Skeleton';
import { ListSearchField } from '../../components/common/ListSearchField';
import { Pagination } from '../../components/ui/Pagination';

const toTimestampMs = (value) => {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const raw = String(value).trim();
  if (!raw) return 0;
  // Normalize MySQL "YYYY-MM-DD HH:MM:SS" to ISO-parseable string
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw) ? raw.replace(' ', 'T') : raw;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
};

const formatArchiveDate = (value) => {
  if (!value) return '—';
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const sectionButtonStyle = (active) => ({
  padding: '10px 14px',
  border: 'none',
  borderBottom: active ? '2px solid #001f9c' : '2px solid transparent',
  background: 'transparent',
  color: active ? '#001f9c' : '#64748b',
  fontSize: '13px',
  fontWeight: active ? '700' : '600',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '7px',
  whiteSpace: 'nowrap',
  flexShrink: 0,
});

const countBadgeStyle = (active) => ({
  fontSize: '11px',
  padding: '1px 7px',
  borderRadius: '999px',
  background: active ? '#eff6ff' : 'var(--bg-sunken)',
  color: active ? '#001f9c' : '#64748b',
  fontWeight: '700',
});

export const ArchivedRequests = ({ onBack, backLabel }) => {
  const {
    requisitions,
    isLoadingRequisitions,
    users,
    isLoadingUsers,
    orgUnits = [],
    archivedNotifications,
    archiveRequisition,
    unarchiveRequisition,
    toggleUserStatus,
    archiveOrgUnit,
    restoreOrgUnit,
    archiveNotification,
    restoreNotification,
    ticketSearch: globalSearch,
  } = useData();
  const { isSuperAdmin } = useAuth();
  const { toast } = useToast();

  // In-section search box (the top Navbar no longer owns a global search bar).
  const [localSearch, setLocalSearch] = useState('');
  const searchTerm = localSearch || globalSearch || '';

  const [activeSection, setActiveSection] = useState(() => {
    try {
      const saved = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('fixit_archive_section') : null;
      return ['all', 'requests', 'accounts', 'orgUnits', 'notifications'].includes(saved) ? saved : 'all';
    } catch {
      return 'all';
    }
  });

  useEffect(() => {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('fixit_archive_section', activeSection);
      }
    } catch { }
  }, [activeSection]);
  const [recordTypeFilter, setRecordTypeFilter] = useState('all');
  const [isSelectingReqs, setIsSelectingReqs] = useState(false);
  const [selectedReqIds, setSelectedReqIds] = useState([]);
  const [isBulkRestoringReqs, setIsBulkRestoringReqs] = useState(false);

  const [isSelectingNotifs, setIsSelectingNotifs] = useState(false);
  const [selectedNotifIds, setSelectedNotifIds] = useState([]);
  const [isBulkRestoringNotifs, setIsBulkRestoringNotifs] = useState(false);

  const toggleReqSelection = (id) => {
    const key = String(id);
    setSelectedReqIds((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const toggleNotifSelection = (id) => {
    const key = String(id);
    setSelectedNotifIds((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const handleBulkRestoreRequests = async () => {
    if (selectedReqIds.length === 0) return;
    setIsBulkRestoringReqs(true);
    let restoredCount = 0;
    try {
      const ids = [...selectedReqIds];
      for (const id of ids) {
        const ok = await unarchiveRequisition(id, { skipUndo: true, silent: true });
        if (ok) restoredCount += 1;
      }
      if (restoredCount > 0) {
        toast(restoredCount === 1 ? '1 request restored.' : `${restoredCount} requests restored.`, 'success');
      }
    } finally {
      setIsBulkRestoringReqs(false);
      setIsSelectingReqs(false);
      setSelectedReqIds([]);
    }
  };

  const handleBulkRestoreNotifs = async () => {
    if (selectedNotifIds.length === 0) return;
    setIsBulkRestoringNotifs(true);
    let restoredCount = 0;
    try {
      const ids = [...selectedNotifIds];
      for (const id of ids) {
        const ok = await restoreNotification(id, { skipUndo: true, silent: true });
        if (ok) restoredCount += 1;
      }
      if (restoredCount > 0) {
        toast(restoredCount === 1 ? '1 notification restored.' : `${restoredCount} notifications restored.`, 'success');
      }
    } finally {
      setIsBulkRestoringNotifs(false);
      setIsSelectingNotifs(false);
      setSelectedNotifIds([]);
    }
  };
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  useEffect(() => { setPage(1); }, [activeSection, searchTerm, categoryFilter, statusFilter]);

  const slicePage = (list) => {
    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    const safePage = Math.min(Math.max(page, 1), totalPages);
    return list.slice((safePage - 1) * pageSize, safePage * pageSize);
  };

  const renderPager = (list, itemLabel) => {
    if (!list.length) return null;
    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    const safePage = Math.min(Math.max(page, 1), totalPages);
    return (
      <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle, #e2e8f0)' }}>
        <Pagination
          page={safePage}
          totalPages={totalPages}
          onPageChange={setPage}
          pageSize={pageSize}
          onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
          total={list.length}
          itemLabel={itemLabel}
        />
      </div>
    );
  };

  // Detail view state
  const [viewingReq, setViewingReq] = useState(null);
  const [viewingAccount, setViewingAccount] = useState(null);
  const [viewingArchivedNotif, setViewingArchivedNotif] = useState(null);

  // Confirmation targets
  const [restoreRequestTarget, setRestoreRequestTarget] = useState(null);
  const [accountTarget, setAccountTarget] = useState(null);
  const [restoreOrgUnitTarget, setRestoreOrgUnitTarget] = useState(null);
  const [restoreNotificationTarget, setRestoreNotificationTarget] = useState(null);

  // Post-restore Undo banner state
  const [lastRestored, setLastRestored] = useState(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const undoTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, []);

  const showUndoBanner = (entry) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setLastRestored(entry);
    undoTimerRef.current = setTimeout(() => {
      setLastRestored(null);
    }, 10000);
  };

  const handleUndoRestore = async (entryToUndo) => {
    const target = entryToUndo || lastRestored;
    if (!target || undoBusy) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoBusy(true);
    try {
      if (target.type === 'request') {
        await archiveRequisition(target.id);
      } else if (target.type === 'account') {
        await toggleUserStatus(target.id);
      } else if (target.type === 'orgUnit') {
        await archiveOrgUnit(target.id);
      } else if (target.type === 'notification') {
        await archiveNotification(target.id);
      }
      setLastRestored(null);
    } finally {
      setUndoBusy(false);
    }
  };

  const archivedItems = useMemo(
    () => requisitions.filter(r => r.isArchived === true),
    [requisitions]
  );

  const archivedAccounts = useMemo(
    () => users.filter(u => String(u.status || '').toLowerCase() === 'inactive'),
    [users]
  );

  const archivedOrgUnits = useMemo(
    () => (orgUnits || []).filter(u => u.isArchived === true),
    [orgUnits]
  );

  const filteredRequests = useMemo(() => {
    const term = String(searchTerm || '').toLowerCase();
    return archivedItems.filter(r => {
      const matchesSearch =
        String(r.controlNo || r.id).toLowerCase().includes(term) ||
        String(r.location || '').toLowerCase().includes(term) ||
        String(r.title || '').toLowerCase().includes(term) ||
        String(r.requestedBy || '').toLowerCase().includes(term);
      const matchesCat = categoryFilter === 'all' || r.category === categoryFilter;
      const matchesStatus = statusFilter === 'all' || r.status === statusFilter;
      return matchesSearch && matchesCat && matchesStatus;
    }).sort((a, b) => {
      const diff =
        toTimestampMs(b.archivedAt || b.archived_at || b.updatedAt || b.updated_at || b.date) -
        toTimestampMs(a.archivedAt || a.archived_at || a.updatedAt || a.updated_at || a.date);
      if (diff !== 0) return diff;
      return Number(b.id_raw || b.id || 0) - Number(a.id_raw || a.id || 0);
    });
  }, [archivedItems, searchTerm, categoryFilter, statusFilter]);

  const filteredAccounts = useMemo(() => {
    const term = String(searchTerm || '').trim().toLowerCase();
    return archivedAccounts.filter(u => {
      if (!term) return true;
      const haystack = [
        u.name,
        u.firstName,
        u.lastName,
        u.email,
        u.roleTitle,
        u.role,
        u.department,
        u.office,
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(term);
    }).sort((a, b) => {
      const diff =
        toTimestampMs(b.updatedAt || b.updated_at || b.createdAt || b.created_at) -
        toTimestampMs(a.updatedAt || a.updated_at || a.createdAt || a.created_at);
      if (diff !== 0) return diff;
      return Number(b.id || 0) - Number(a.id || 0);
    });
  }, [archivedAccounts, searchTerm]);

  const filteredArchivedNotifications = useMemo(() => {
    const term = String(searchTerm || '').trim().toLowerCase();
    return archivedNotifications.filter(n => {
      if (!term) return true;
      return `${n.title || ''} ${n.text || ''} ${n.link || ''}`.toLowerCase().includes(term);
    }).sort((a, b) => {
      const diff =
        toTimestampMs(b.archivedAt || b.archived_at || b.createdAt || b.created_at) -
        toTimestampMs(a.archivedAt || a.archived_at || a.createdAt || a.created_at);
      if (diff !== 0) return diff;
      return Number(b.id || 0) - Number(a.id || 0);
    });
  }, [archivedNotifications, searchTerm]);

  const filteredOrgUnits = useMemo(() => {
    const term = String(searchTerm || '').trim().toLowerCase();
    return archivedOrgUnits.filter(u => {
      if (!term) return true;
      return `${u.name || ''} ${u.type || ''} ${u.supervisorName || ''}`.toLowerCase().includes(term);
    }).sort((a, b) => {
      const diff =
        toTimestampMs(b.archivedAt || b.updatedAt || b.createdAt) -
        toTimestampMs(a.archivedAt || a.updatedAt || a.createdAt);
      if (diff !== 0) return diff;
      return Number(b.id || 0) - Number(a.id || 0);
    });
  }, [archivedOrgUnits, searchTerm]);

  const allArchivedRecords = useMemo(() => {
    const term = String(searchTerm || '').trim().toLowerCase();
    const combined = [
      ...archivedItems.map(r => ({
        kind: 'request',
        key: `req-${r.id}`,
        id: r.id,
        title: r.controlNo || r.id,
        subtitle: r.title || r.location || 'Facility Request',
        meta: r.requestedBy ? `${r.requestedBy} · ${r.category || 'Request'}` : (r.category || 'Request'),
        archivedAt: r.archivedAt || r.archived_at || r.updatedAt || r.updated_at || r.date,
        raw: r,
      })),
      ...archivedAccounts.map(u => ({
        kind: 'account',
        key: `usr-${u.id}`,
        id: u.id,
        title: u.name || u.email,
        subtitle: u.email,
        meta: `${u.roleTitle || u.role || 'Personnel'}${u.department || u.office ? ` · ${u.department || u.office}` : ''}`,
        archivedAt: u.updatedAt || u.updated_at || u.createdAt || u.created_at,
        raw: u,
      })),
      ...archivedOrgUnits.map(o => ({
        kind: 'orgUnit',
        key: `org-${o.id}`,
        id: o.id,
        title: o.name,
        subtitle: o.type === 'department' ? 'Academic Department' : 'Campus Office',
        meta: o.supervisorName ? `Head: ${o.supervisorName}` : 'No assigned head',
        archivedAt: o.archivedAt || o.updatedAt || o.createdAt,
        raw: o,
      })),
      ...archivedNotifications.map(n => ({
        kind: 'notification',
        key: `notif-${n.id}`,
        id: n.id,
        title: n.title || 'Notification',
        subtitle: n.text || '',
        meta: 'Inbox Alert',
        archivedAt: n.archivedAt || n.archived_at || n.createdAt || n.created_at || n.time,
        raw: n,
      })),
    ];

    return combined
      .filter(item => {
        if (recordTypeFilter !== 'all' && item.kind !== recordTypeFilter) return false;
        if (!term) return true;
        return `${item.title} ${item.subtitle} ${item.meta} ${item.kind}`.toLowerCase().includes(term);
      })
      .sort((a, b) => {
        const diff = toTimestampMs(b.archivedAt) - toTimestampMs(a.archivedAt);
        if (diff !== 0) return diff;
        return Number(b.id || 0) - Number(a.id || 0);
      });
  }, [archivedItems, archivedAccounts, archivedOrgUnits, archivedNotifications, recordTypeFilter, searchTerm]);

  const handleConfirmRestoreRequest = async () => {
    if (!restoreRequestTarget) return;
    const req = restoreRequestTarget;
    const refLabel = req.controlNo || req.id;
    setRestoreRequestTarget(null);
    const ok = await unarchiveRequisition(req.id);
    if (ok !== false) {
      const undoEntry = {
        type: 'request',
        id: req.id,
        label: `Request ${refLabel} restored to active Job Requests.`,
      };
      showUndoBanner(undoEntry);
      toast(`Restored ${refLabel} from archive.`, 'success', {
        actionLabel: 'Undo',
        onAction: () => handleUndoRestore(undoEntry),
      });
    }
  };

  const handleRestoreAccount = async () => {
    if (!accountTarget) return;
    const target = accountTarget;
    const displayName = target.name || target.email;
    setAccountTarget(null);
    try {
      await toggleUserStatus(target.id);
      const undoEntry = {
        type: 'account',
        id: target.id,
        label: `Account ${displayName} has been reactivated.`,
      };
      showUndoBanner(undoEntry);
      toast(`${displayName} has been reactivated.`, 'success', {
        actionLabel: 'Undo',
        onAction: () => handleUndoRestore(undoEntry),
      });
    } catch (err) {
      toast(err?.message || 'Could not reactivate this account.', 'error');
    }
  };

  const handleConfirmRestoreNotification = async () => {
    if (!restoreNotificationTarget) return;
    const notif = restoreNotificationTarget;
    const titleLabel = notif.title || 'Notification';
    setRestoreNotificationTarget(null);
    await restoreNotification(notif.id);
    const undoEntry = {
      type: 'notification',
      id: notif.id,
      label: `"${titleLabel}" restored to your active notification inbox.`,
    };
    showUndoBanner(undoEntry);
    toast(`Restored "${titleLabel}" to inbox.`, 'success', {
      actionLabel: 'Undo',
      onAction: () => handleUndoRestore(undoEntry),
    });
  };

  const handleConfirmRestoreOrgUnit = async () => {
    if (!restoreOrgUnitTarget) return;
    const unit = restoreOrgUnitTarget;
    setRestoreOrgUnitTarget(null);
    try {
      await restoreOrgUnit(unit.id);
      const undoEntry = {
        type: 'orgUnit',
        id: unit.id,
        label: `${unit.name} restored to active ${unit.type === 'department' ? 'Departments' : 'Offices'}.`,
      };
      showUndoBanner(undoEntry);
      toast(`Restored ${unit.name}.`, 'success', {
        actionLabel: 'Undo',
        onAction: () => handleUndoRestore(undoEntry),
      });
    } catch (err) {
      toast(err?.message || 'Could not restore this unit.', 'error');
    }
  };

  const totalArchivedCount =
    archivedItems.length + archivedAccounts.length + archivedOrgUnits.length + archivedNotifications.length;

  const tabs = [
    { id: 'all', label: 'All Records', icon: Archive, count: totalArchivedCount },
    { id: 'requests', label: 'Request Records', icon: FileText, count: archivedItems.length },
    { id: 'accounts', label: 'Personnel Accounts', icon: Users, count: archivedAccounts.length },
    { id: 'offices', label: 'Offices & Departments', icon: Building2, count: archivedOrgUnits.length },
    { id: 'notifications', label: 'My Notifications', icon: Bell, count: archivedNotifications.length },
  ];

  const showArchiveSkeleton = useDelayedLoading(
    (Boolean(isLoadingRequisitions) && requisitions.length === 0) ||
    (Boolean(isLoadingUsers) && users.length === 0)
  );

  if (showArchiveSkeleton) {
    return (
      <div className="content-card" style={{ padding: '20px' }}>
        <TableSkeleton rows={6} cols={5} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        breadcrumbs={['Management', 'Archives']}
        title="Archives"
        description="Archived requests, deactivated accounts, offices, and notifications"
        onBack={onBack}
        backLabel={backLabel}
      />

      {/* Archive sections */}
      <div
        role="tablist"
        aria-label="Archive sections"
        style={{
          display: 'flex',
          gap: '4px',
          borderBottom: '1px solid var(--border-subtle, #e2e8f0)',
          marginBottom: '16px',
          overflowX: 'auto',
          flexWrap: 'nowrap',
        }}
      >
        {tabs.map(tab => {
          const Icon = tab.icon;
          const isActive = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveSection(tab.id)}
              style={sectionButtonStyle(isActive)}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
              <span style={countBadgeStyle(isActive)}>{tab.count}</span>
            </button>
          );
        })}
      </div>

      {/* Search across whichever archive section is active */}
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '16px' }}>
        <ListSearchField
          value={localSearch}
          onChange={setLocalSearch}
          placeholder="Search tracking no., title, name, location…"
          ariaLabel="Search archived records"
          style={{ flex: '1 1 auto', maxWidth: '420px' }}
        />
      </div>

      {/* ── Post-Restore Undo Banner ─────────────────────────────────────── */}
      {lastRestored && (
        <div
          role="status"
          className="animate-scale-in"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
            padding: '12px 16px',
            marginBottom: '16px',
            borderRadius: '10px',
            background: '#0f172a',
            color: '#ffffff',
            boxShadow: '0 4px 12px rgba(15, 23, 42, 0.16)',
            fontSize: '13.5px',
            fontWeight: '600',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={18} color="#34d399" />
            <span>{lastRestored.label}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              disabled={undoBusy}
              onClick={() => handleUndoRestore(lastRestored)}
              style={{
                background: '#f59e0b',
                color: '#071746',
                border: 'none',
                borderRadius: '6px',
                padding: '6px 14px',
                fontSize: '12.5px',
                fontWeight: '800',
                cursor: undoBusy ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <RotateCcw size={13} />
              {undoBusy ? 'Undoing…' : 'Undo'}
            </button>
            <button
              type="button"
              onClick={() => setLastRestored(null)}
              aria-label="Dismiss undo notice"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                padding: '4px',
                display: 'inline-flex',
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* ── Archived request records ─────────────────────────────────────── */}
      {/* ── Unified All Records ────────────────────────────────────────────── */}
      {activeSection === 'all' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Showing <strong style={{ color: 'var(--text-primary)' }}>{allArchivedRecords.length}</strong> archived{' '}
              {allArchivedRecords.length === 1 ? 'record' : 'records'} sorted newest first
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <label
                htmlFor="archive-all-type-filter"
                style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)' }}
              >
                Record Type:
              </label>
              <select
                id="archive-all-type-filter"
                className="form-select"
                value={recordTypeFilter}
                onChange={(e) => setRecordTypeFilter(e.target.value)}
                style={{ minWidth: '190px', height: '34px', fontSize: '0.82rem' }}
              >
                <option value="all">All Types</option>
                <option value="request">Request Records</option>
                <option value="account">Personnel Accounts</option>
                <option value="orgUnit">Offices &amp; Departments</option>
                <option value="notification">My Notifications</option>
              </select>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
            {allArchivedRecords.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '56px 24px', color: 'var(--text-muted)' }}>
                <Archive size={40} style={{ opacity: 0.28, marginBottom: '10px' }} />
                <p style={{ margin: '0 0 4px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  No archived records found
                </p>
                <p style={{ margin: 0, fontSize: '0.84rem' }}>
                  Archived requests, deactivated personnel accounts, offices, and notifications will appear here.
                </p>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-sunken)', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                      <th style={{ padding: '11px 16px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Type</th>
                      <th style={{ padding: '11px 16px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Record / Identifier</th>
                      <th style={{ padding: '11px 16px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Details / Status</th>
                      <th style={{ padding: '11px 16px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Archived On</th>
                      <th style={{ padding: '11px 16px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allArchivedRecords.map((item) => {
                      const isRequest = item.kind === 'request';
                      const isAccount = item.kind === 'account';
                      const isOrgUnit = item.kind === 'orgUnit';
                      const requiresSuperAdmin = isAccount || isOrgUnit;
                      const isActionDisabled = requiresSuperAdmin && !isSuperAdmin;

                      const kindMeta = {
                        request: { label: 'Request', Icon: FileText, bg: 'var(--status-info-bg, rgba(37, 99, 235, 0.1))', color: 'var(--status-info-text, #1d4ed8)' },
                        account: { label: 'Personnel', Icon: Users, bg: 'var(--status-warning-bg, rgba(217, 119, 6, 0.12))', color: 'var(--status-warning-text, #b45309)' },
                        orgUnit: { label: 'Office / Dept', Icon: Building2, bg: 'var(--bg-sunken)', color: 'var(--text-primary)' },
                        notification: { label: 'Notification', Icon: Bell, bg: 'var(--bg-sunken)', color: 'var(--text-muted)' },
                      }[item.kind];

                      const KindIcon = kindMeta.Icon;

                      const handleRestoreClick = (e) => {
                        e.stopPropagation();
                        if (isActionDisabled) return;
                        if (isRequest) setRestoreRequestTarget(item.raw);
                        else if (isAccount) setAccountTarget(item.raw);
                        else if (isOrgUnit) setRestoreOrgUnitTarget(item.raw);
                        else setRestoreNotificationTarget(item.raw);
                      };

                      return (
                        <tr
                          key={item.key}
                          onClick={() => isRequest && setViewingReq(item.raw)}
                          style={{
                            borderBottom: '1px solid var(--border-subtle)',
                            background: 'var(--bg-card)',
                            cursor: isRequest ? 'pointer' : 'default',
                          }}
                        >
                          <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '3px 9px',
                                borderRadius: '999px',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                background: kindMeta.bg,
                                color: kindMeta.color,
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              <KindIcon size={12} />
                              {kindMeta.label}
                            </span>
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{item.title}</div>
                            {item.subtitle && (
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>{item.subtitle}</div>
                            )}
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            {isRequest ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <StatusBadge status={item.raw.status} />
                                {item.raw.category && <CategoryPill category={item.raw.category} />}
                              </div>
                            ) : (
                              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{item.meta}</span>
                            )}
                          </td>
                          <td style={{ padding: '12px 16px', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                            {formatArchiveDate(item.archivedAt)}
                          </td>
                          <td style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={isActionDisabled}
                              onClick={handleRestoreClick}
                              title={isActionDisabled ? 'Only Super Admin can restore this record' : 'Restore'}
                            >
                              <RotateCcw size={13} />
                              {isAccount ? 'Reactivate' : 'Restore'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {activeSection === 'requests' && (
        <>
          <div className="filter-bar">
            <select
              className="select-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All Categories</option>
              <option value="Drawing/Design">Drawing/Design</option>
              <option value="Physical Structures">Physical Structures</option>
              <option value="Electrical">Electrical</option>
              <option value="Mechanical">Mechanical</option>
              <option value="Water/Sanitary">Water/Sanitary</option>
              <option value="Air Conditioning">Air Conditioning</option>
              <option value="Safety & Compliance">Safety &amp; Compliance</option>
            </select>

            <select
              className="select-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Under Review">Under Review</option>
              <option value="Ongoing">Ongoing</option>
              <option value="On Hold">On Hold</option>
              <option value="Completed">Completed</option>
              <option value="Rejected">Rejected</option>
            </select>

            {!isSelectingReqs && filteredRequests.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => { setIsSelectingReqs(true); setSelectedReqIds([]); }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <CheckSquare size={14} /> Select
              </button>
            )}
          </div>

          {isSelectingReqs && (() => {
            const visibleKeys = filteredRequests.map((r) => String(r.id_raw ?? r.id));
            const allVisibleSelected = visibleKeys.length > 0 && visibleKeys.every((k) => selectedReqIds.includes(k));
            return (
              <SelectionActionBar
                selectedCount={selectedReqIds.length}
                totalVisible={visibleKeys.length}
                allVisibleSelected={allVisibleSelected}
                onToggleSelectAll={() => {
                  if (allVisibleSelected) {
                    setSelectedReqIds((prev) => prev.filter((k) => !visibleKeys.includes(k)));
                  } else {
                    setSelectedReqIds((prev) => Array.from(new Set([...prev, ...visibleKeys])));
                  }
                }}
                onAction={handleBulkRestoreRequests}
                onCancel={() => { setIsSelectingReqs(false); setSelectedReqIds([]); }}
                actionLabel="Restore"
                actionVariant="restore"
                isBusy={isBulkRestoringReqs}
              />
            );
          })()}

          <div className="content-card">
            <div className="table-responsive">
              <table className="data-table data-table-stacked">
                <thead>
                  <tr>
                    {isSelectingReqs && <th scope="col" className="selection-checkbox-cell" aria-label="Select archived request" />}
                    <th scope="col">TRACKING NUMBER</th>
                    <th scope="col">WORK TITLE &amp; LOCATION</th>
                    <th scope="col">REQUESTER</th>
                    <th scope="col">CATEGORY</th>
                    <th scope="col">COMPLETION STATUS</th>
                    <th scope="col">ARCHIVED ON</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan={isSelectingReqs ? 7 : 6} style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>
                        No archived request records found. Use Select → Archive on Job Requests or Official Documents to move items here.
                      </td>
                    </tr>
                  ) : (
                    slicePage(filteredRequests).map(req => {
                      const rowKey = String(req.id_raw ?? req.id);
                      const isChecked = selectedReqIds.includes(rowKey);
                      return (
                      <tr
                        key={req.id}
                        className={isChecked ? 'selection-row-selected' : undefined}
                        style={{ cursor: 'pointer' }}
                        onClick={() => (isSelectingReqs ? toggleReqSelection(rowKey) : setViewingReq(req))}
                        title={isSelectingReqs ? 'Click to select' : 'Click to view archived request details'}
                      >
                        {isSelectingReqs && (
                          <td className="selection-checkbox-cell" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              className="selection-checkbox"
                              checked={isChecked}
                              onChange={() => toggleReqSelection(rowKey)}
                              aria-label={`Select ${req.controlNo || req.id}`}
                            />
                          </td>
                        )}
                        <td data-label="Tracking Number" style={{ fontWeight: '700', color: '#001f9c' }}>{req.controlNo || req.id}</td>
                        <td data-label="Title & Location">
                          <div style={{ fontWeight: '600', color: '#0f172a' }}>{req.title}</div>
                          <div style={{ fontSize: '12px', color: '#64748b' }}>{req.location}</div>
                        </td>
                        <td data-label="Requester">
                          <div style={{ fontSize: '13px', fontWeight: '600', color: '#0f172a' }}>{req.requestedBy}</div>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>{req.department}</div>
                        </td>
                        <td data-label="Category"><CategoryPill category={req.category} /></td>
                        <td data-label="Status"><StatusBadge status={req.status} /></td>
                        <td data-label="Archived On" style={{ color: '#64748b', fontSize: '12.5px' }}>
                          {formatTicketDate(String(req.archivedAt || req.date || '').split(',')[0])}
                        </td>
                      </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {renderPager(filteredRequests, 'requests')}
          </div>
        </>
      )}

      {/* ── Archived personnel accounts ──────────────────────────────────── */}
      {activeSection === 'accounts' && (
        <div className="content-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a' }}>Archived Personnel Accounts</div>
            </div>
          </div>

          {!isSuperAdmin && archivedAccounts.length > 0 && (
            <div style={{ margin: '14px 20px 0', padding: '10px 12px', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '12px' }}>
              Only the Super Administrator can reactivate archived personnel accounts.
            </div>
          )}

          <div className="table-responsive">
            <table className="data-table data-table-stacked">
              <thead>
                <tr>
                  <th scope="col">PERSONNEL</th>
                  <th scope="col">ROLE / POSITION</th>
                  <th scope="col">DEPARTMENT / OFFICE</th>
                  <th scope="col">ARCHIVED ON</th>
                  <th scope="col" style={{ textAlign: 'right' }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filteredAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>
                      No archived personnel accounts found. Archived accounts appear here after deactivation in the Personnel Directory.
                    </td>
                  </tr>
                ) : (
                  slicePage(filteredAccounts).map(user => (
                    <tr
                      key={user.id}
                      onClick={() => {
                        if (typeof window !== 'undefined' && window.innerWidth <= 768) {
                          setViewingAccount(user);
                        }
                      }}
                    >
                      <td data-label="Personnel">
                        <div style={{ fontWeight: '700', color: '#0f172a' }}>{user.name || user.email}</div>
                        <div style={{ fontSize: '12px', color: '#64748b' }}>{user.email}</div>
                      </td>
                      <td data-label="Role / Position">
                        <div style={{ fontSize: '12.5px', fontWeight: '600', color: '#334155' }}>{user.roleTitle || user.role || 'Personnel'}</div>
                        {user.isSupervisor && (
                          <div style={{ fontSize: '11px', color: '#0369a1', fontWeight: '700' }}>Immediate Supervisor</div>
                        )}
                      </td>
                      <td data-label="Department / Office" style={{ fontSize: '12.5px', color: '#475569' }}>
                        {user.department || user.office || '—'}
                      </td>
                      <td data-label="Archived On" style={{ fontSize: '12.5px', color: '#64748b' }}>
                        {formatArchiveDate(user.updated_at || user.created_at)}
                      </td>
                      <td className="stacked-actions" data-label="Action" style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setAccountTarget(user)}
                          disabled={!isSuperAdmin}
                          title={isSuperAdmin ? 'Reactivate this account' : 'Only the Super Administrator can reactivate accounts'}
                        >
                          <UserCheck size={13} />
                          Reactivate
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {renderPager(filteredAccounts, 'accounts')}
        </div>
      )}

      {/* ── Archived Offices & Departments ──────────────────────────────── */}
      {activeSection === 'offices' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
          {!isSuperAdmin && (
            <div style={{
              padding: '10px 16px',
              background: 'var(--bg-sunken)',
              borderBottom: '1px solid var(--border-subtle)',
              fontSize: '0.8rem',
              color: 'var(--text-muted)',
            }}>
              Only a Super Administrator can restore archived offices or departments.
            </div>
          )}
          {filteredOrgUnits.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '56px 24px', color: 'var(--text-muted)' }}>
              <Building2 size={40} style={{ opacity: 0.28, marginBottom: '10px' }} />
              <p style={{ margin: '0 0 4px', fontWeight: 600, color: 'var(--text-primary)' }}>
                No archived offices or departments
              </p>
              <p style={{ margin: 0, fontSize: '0.84rem' }}>
                Archived campus offices and academic departments will appear here.
              </p>
            </div>
          ) : (
            <>
            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="data-table data-table-stacked" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-sunken)', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                    <th style={{ padding: '11px 16px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Office / Department</th>
                    <th style={{ padding: '11px 16px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Type</th>
                    <th style={{ padding: '11px 16px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Assigned Head</th>
                    <th style={{ padding: '11px 16px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Archived On</th>
                    <th style={{ padding: '11px 16px', fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {slicePage(filteredOrgUnits).map((unit) => (
                    <tr key={unit.id} style={{ borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-card)' }}>
                      <td data-label="Office / Department" style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {unit.name}
                      </td>
                      <td data-label="Type" style={{ padding: '12px 16px', color: 'var(--text-muted)' }}>
                        {unit.type === 'department' ? 'Academic Department' : 'Campus Office'}
                      </td>
                      <td data-label="Assigned Head" style={{ padding: '12px 16px', color: 'var(--text-muted)' }}>
                        {unit.supervisorName || 'Unassigned'}
                      </td>
                      <td data-label="Archived On" style={{ padding: '12px 16px', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        {formatArchiveDate(unit.archivedAt || unit.updatedAt || unit.createdAt)}
                      </td>
                      <td className="stacked-actions" data-label="Action" style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={!isSuperAdmin}
                          onClick={() => setRestoreOrgUnitTarget(unit)}
                          title={!isSuperAdmin ? 'Only Super Admin can restore offices or departments' : 'Restore office or department'}
                        >
                          <RotateCcw size={13} />
                          Restore
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {renderPager(filteredOrgUnits, 'units')}
            </>
          )}
        </div>
      )}

      {/* ── Archived notifications ───────────────────────────────────────── */}
      {activeSection === 'notifications' && (
        <div className="content-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a' }}>My Archived Notifications</div>
            </div>
            {!isSelectingNotifs && filteredArchivedNotifications.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => { setIsSelectingNotifs(true); setSelectedNotifIds([]); }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <CheckSquare size={14} /> Select
              </button>
            )}
          </div>

          {isSelectingNotifs && (() => {
            const visibleKeys = filteredArchivedNotifications.map((n) => String(n.id));
            const allVisibleSelected = visibleKeys.length > 0 && visibleKeys.every((k) => selectedNotifIds.includes(k));
            return (
              <div style={{ padding: '12px 16px 0 16px' }}>
                <SelectionActionBar
                  selectedCount={selectedNotifIds.length}
                  totalVisible={visibleKeys.length}
                  allVisibleSelected={allVisibleSelected}
                  onToggleSelectAll={() => {
                    if (allVisibleSelected) {
                      setSelectedNotifIds((prev) => prev.filter((k) => !visibleKeys.includes(k)));
                    } else {
                      setSelectedNotifIds((prev) => Array.from(new Set([...prev, ...visibleKeys])));
                    }
                  }}
                  onAction={handleBulkRestoreNotifs}
                  onCancel={() => { setIsSelectingNotifs(false); setSelectedNotifIds([]); }}
                  actionLabel="Restore"
                  actionVariant="restore"
                  isBusy={isBulkRestoringNotifs}
                />
              </div>
            );
          })()}

          <div className="table-responsive">
            <table className="data-table data-table-stacked">
              <thead>
                <tr>
                  {isSelectingNotifs && <th scope="col" className="selection-checkbox-cell" aria-label="Select archived notification" />}
                  <th scope="col">NOTIFICATION</th>
                  <th scope="col">ARCHIVED ON</th>
                  <th scope="col" style={{ textAlign: 'right' }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filteredArchivedNotifications.length === 0 ? (
                  <tr>
                    <td colSpan={isSelectingNotifs ? 4 : 3} style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>
                      No archived notifications found. Use Select → Archive in Notifications to move alerts here.
                    </td>
                  </tr>
                ) : (
                  slicePage(filteredArchivedNotifications).map(notification => {
                    const rowKey = String(notification.id);
                    const isChecked = selectedNotifIds.includes(rowKey);
                    return (
                    <tr
                      key={notification.id}
                      className={isChecked ? 'selection-row-selected' : undefined}
                      style={{ cursor: isSelectingNotifs ? 'pointer' : undefined }}
                      onClick={() => {
                        if (isSelectingNotifs) {
                          toggleNotifSelection(rowKey);
                          return;
                        }
                        if (typeof window !== 'undefined' && window.innerWidth <= 768) {
                          setViewingArchivedNotif(notification);
                        }
                      }}
                    >
                      {isSelectingNotifs && (
                        <td className="selection-checkbox-cell" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            className="selection-checkbox"
                            checked={isChecked}
                            onChange={() => toggleNotifSelection(rowKey)}
                            aria-label={`Select notification ${notification.title || notification.id}`}
                          />
                        </td>
                      )}
                      <td data-label="Notification">
                        <div style={{ fontWeight: '700', color: '#0f172a' }}>{notification.title || 'Notification'}</div>
                        <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '2px', whiteSpace: 'normal' }}>{notification.text}</div>
                      </td>
                      <td data-label="Archived On" style={{ fontSize: '12.5px', color: '#64748b', whiteSpace: 'nowrap' }}>
                        {formatArchiveDate(notification.archivedAt || notification.time)}
                      </td>
                      <td className="stacked-actions" data-label="Action" style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                        <div className="table-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setRestoreNotificationTarget(notification)}
                            title="Restore notification to inbox"
                          >
                            <RotateCcw size={13} />
                            Restore
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {renderPager(filteredArchivedNotifications, 'notifications')}
        </div>
      )}

      {/* ── Mobile Archived Account Detail Modal ── */}
      {viewingAccount && (
        <Modal
          isOpen
          onClose={() => setViewingAccount(null)}
          title="Archived Personnel Account"
          subtitle={`Archived ${formatArchiveDate(viewingAccount.updated_at || viewingAccount.created_at)}`}
          maxWidth="460px"
          footer={
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!isSuperAdmin}
                onClick={() => {
                  const target = viewingAccount;
                  setViewingAccount(null);
                  setAccountTarget(target);
                }}
              >
                <UserCheck size={13} /> Reactivate
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewingAccount(null)}>
                Close
              </button>
            </>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
            <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--bg-sunken)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontWeight: '800', fontSize: '15px', color: '#0f172a' }}>{viewingAccount.name || viewingAccount.email}</div>
              <div style={{ fontSize: '12.5px', color: '#64748b', wordBreak: 'break-word', marginTop: '2px' }}>{viewingAccount.email}</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>Role / Position</div>
                <div style={{ fontWeight: '600', color: '#0f172a', marginTop: '2px' }}>{viewingAccount.roleTitle || viewingAccount.role || 'Personnel'}</div>
              </div>
              <div>
                <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>Department / Office</div>
                <div style={{ fontWeight: '600', color: '#0f172a', marginTop: '2px' }}>{viewingAccount.department || viewingAccount.office || '—'}</div>
              </div>
            </div>
            {!isSuperAdmin && (
              <div style={{ fontSize: '12px', color: '#64748b', padding: '8px 10px', borderRadius: '8px', background: 'var(--bg-sunken)', border: '1px solid var(--border-subtle)' }}>
                Only the Super Administrator can reactivate archived personnel accounts.
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* ── Mobile Archived Notification Detail Modal ── */}
      {viewingArchivedNotif && (
        <Modal
          isOpen
          onClose={() => setViewingArchivedNotif(null)}
          title={viewingArchivedNotif.title || 'Archived Notification'}
          subtitle={`Archived ${formatArchiveDate(viewingArchivedNotif.archivedAt || viewingArchivedNotif.time)}`}
          maxWidth="460px"
          footer={
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const target = viewingArchivedNotif;
                  setViewingArchivedNotif(null);
                  setRestoreNotificationTarget(target);
                }}
              >
                <RotateCcw size={13} /> Restore
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setViewingArchivedNotif(null)}>
                Close
              </button>
            </>
          }
        >
          <div style={{ fontSize: '13.5px', color: '#1e293b', lineHeight: 1.55, wordBreak: 'break-word', padding: '12px', borderRadius: '10px', background: 'var(--bg-sunken)', border: '1px solid var(--border-subtle)' }}>
            {viewingArchivedNotif.text || 'No additional notification text.'}
          </div>
        </Modal>
      )}

      {/* ── Archived Request Detail Modal (read-only) ── */}
      <Modal
        isOpen={Boolean(viewingReq)}
        onClose={() => setViewingReq(null)}
        title={`Archived Record — ${viewingReq?.controlNo || viewingReq?.id || ''}`}
        maxWidth="900px"
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              ISAT U Dumangas PDAS — Historical Archive Record
            </span>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <PrintActionControls
                buttonClassName="btn btn-secondary btn-sm"
                title={`QF-PDAS-DC-01 — ${viewingReq?.controlNo || viewingReq?.id || 'Archived'}`}
                filename={`QF-PDAS-DC-01_${viewingReq?.controlNo || viewingReq?.id || 'Archived'}.pdf`}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const target = viewingReq;
                  setViewingReq(null);
                  setRestoreRequestTarget(target);
                }}
                title="Restore from archive"
              >
                <RotateCcw size={14} />
                Restore
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setViewingReq(null)}
              >
                Close
              </button>
            </div>
          </div>
        }
      >
        {viewingReq && (
          <div>
            {/* Summary header (balanced 4x2 grid) */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: '12px 16px',
              background: 'var(--bg-sunken)',
              borderRadius: '12px',
              padding: '14px 16px',
              marginBottom: '16px',
              border: '1px solid var(--border-subtle, #e2e8f0)'
            }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Tracking No.</div>
                <div style={{ fontSize: '14px', fontWeight: '800', color: '#001f9c', marginTop: '2px' }}>{viewingReq.controlNo || viewingReq.id}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</div>
                <div style={{ marginTop: '3px' }}><StatusBadge status={viewingReq.status} /></div>
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Urgency</div>
                <div style={{ marginTop: '3px' }}><UrgencyBadge urgency={viewingReq.urgency} /></div>
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Category</div>
                <div style={{ marginTop: '3px' }}><CategoryPill category={viewingReq.category} /></div>
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Requester</div>
                <div style={{ fontSize: '13px', fontWeight: '600', color: '#0f172a', marginTop: '2px' }}>{viewingReq.requestedBy || '—'}</div>
                {viewingReq.department && <div style={{ fontSize: '11.5px', color: '#64748b' }}>{viewingReq.department}</div>}
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Location</div>
                <div style={{ fontSize: '13px', color: '#0f172a', marginTop: '2px', overflowWrap: 'anywhere' }}>{viewingReq.location || '—'}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Archived On</div>
                <div style={{ fontSize: '13px', color: '#475569', marginTop: '2px' }}>
                  {formatTicketDate(String(viewingReq.archivedAt || viewingReq.date || '').split(',')[0]) || '—'}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Assigned To</div>
                <div style={{ fontSize: '13px', color: viewingReq.assignedTo ? '#0f172a' : '#64748b', marginTop: '2px' }}>
                  {viewingReq.assignedTo || 'Unassigned'}
                </div>
              </div>
            </div>

            {/* Description */}
            {viewingReq.description && (
              <div style={{ marginBottom: '16px', padding: '12px 16px', background: 'var(--bg-sunken)', borderRadius: '10px', border: '1px solid var(--border-subtle, #e2e8f0)' }}>
                <div style={{ fontSize: '11.5px', fontWeight: '700', color: 'var(--text-secondary, #64748b)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>Work Description</div>
                <div style={{
                  fontSize: '13.5px',
                  color: 'var(--text-primary, #1e293b)',
                  lineHeight: 1.6,
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                  maxHeight: '140px',
                  overflowY: 'auto'
                }}>
                  {viewingReq.description}
                </div>
              </div>
            )}

            {/* Completion photo if present */}
            {viewingReq.completionPhotoUrl && (
              <div style={{ marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', background: '#f0fdf4', borderRadius: '10px', border: '1px solid #bbf7d0' }}>
                <img
                  src={viewingReq.completionPhotoUrl}
                  alt="Completion photo"
                  style={{ width: '72px', height: '72px', objectFit: 'cover', borderRadius: '8px', border: '1px solid #a7f3d0' }}
                />
                <span style={{ fontSize: '13px', color: '#047857', fontWeight: '700' }}>Completion photo on record</span>
              </div>
            )}

            {/* Official form preview */}
            <div style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              overflow: 'hidden'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px', borderBottom: '1px solid #e2e8f0', background: 'var(--bg-sunken)' }}>
                <FileText size={15} color="#001f9c" />
                <span style={{ fontSize: '12px', fontWeight: '800', color: '#1e3a8a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Official Form Preview (QF-PDAS-DC-01)
                </span>
                <span style={{ marginLeft: 'auto', fontSize: '11px', color: '#64748b', fontWeight: '600', background: 'var(--bg-sunken)', padding: '2px 8px', borderRadius: '999px', border: '1px solid #e2e8f0' }}>
                  Read-only — Archived Record
                </span>
              </div>
              <div className="jr-preview-sheet-wrap" style={{ padding: '18px', background: 'var(--bg-sunken)', overflowX: 'auto', overflowY: 'auto', maxHeight: '58vh' }}>
                <JobRequestPrintSheet req={viewingReq} />
              </div>
            </div>
          </div>
        )}
      </Modal>

      {viewingReq && (
        <PrintPortal active={Boolean(viewingReq)}>
          <JobRequestPrintSheet req={viewingReq} />
        </PrintPortal>
      )}

      <ConfirmDialog
        isOpen={Boolean(restoreRequestTarget)}
        onClose={() => setRestoreRequestTarget(null)}
        onConfirm={handleConfirmRestoreRequest}
        title="Restore Request Record?"
        message={restoreRequestTarget
          ? `Restore ${restoreRequestTarget.controlNo || restoreRequestTarget.id} (${restoreRequestTarget.title || restoreRequestTarget.category || 'Job Request'}) back to active Job Requests?`
          : ''}
        confirmText="Restore Record"
        isDanger={false}
      />

      <ConfirmDialog
        isOpen={Boolean(accountTarget)}
        onClose={() => setAccountTarget(null)}
        onConfirm={handleRestoreAccount}
        title="Reactivate Personnel Account?"
        message={accountTarget
          ? `Reactivate ${accountTarget.name || accountTarget.email}? They will regain system access and their historical records will remain intact.`
          : ''}
        confirmText="Reactivate Account"
        isDanger={false}
      />

      <ConfirmDialog
        isOpen={Boolean(restoreOrgUnitTarget)}
        onClose={() => setRestoreOrgUnitTarget(null)}
        onConfirm={handleConfirmRestoreOrgUnit}
        title="Restore Office / Department?"
        message={restoreOrgUnitTarget
          ? `Restore "${restoreOrgUnitTarget.name}" so it appears in active campus offices and departments again?`
          : ''}
        confirmText="Restore Office"
        isDanger={false}
      />

      <ConfirmDialog
        isOpen={Boolean(restoreNotificationTarget)}
        onClose={() => setRestoreNotificationTarget(null)}
        onConfirm={handleConfirmRestoreNotification}
        title="Restore Notification?"
        message={restoreNotificationTarget
          ? `Restore "${restoreNotificationTarget.title || 'this notification'}" back to your active notification inbox?`
          : ''}
        confirmText="Restore Notification"
        isDanger={false}
      />
    </div>
  );
};

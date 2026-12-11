import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  RotateCcw,
  Download,
  FileText,
  UserCheck,
  AlertCircle,
  Clock,
  Key,
  Filter,
  Calendar,
} from 'lucide-react';
import { apiGetAuditLog } from '../../backend/api';
// toLocalISODate reads the local calendar day; new Date().toISOString() is UTC,
// so a filename built from it can show tomorrow's or yesterday's date for users
// near midnight. Same helper the other admin CSV exports use.
import { toLocalISODate, useData } from '../../context/DataContext';
import { Pagination } from '../../components/ui/Pagination';
import { Spinner } from '../../components/ui/Spinner';
import { TableSkeleton, useDelayedLoading } from '../../components/common/Skeleton';
import { EmptyState } from '../../components/common/EmptyState';
import { PageHeader } from '../../components/common/PageHeader';
import { Modal } from '../../components/common/Modal';
import { isVisibleAuditEntry } from '../../utils/activityFeed';

const fmtWhen = (value) => {
  if (!value) return '—';
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(value);
  return (
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' ' +
    d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  );
};

const formatRoleLabel = (role) => {
  if (!role) return 'System';
  const key = String(role).trim().toLowerCase();
  const map = {
    superadmin: 'Super Administrator',
    super_admin: 'Super Administrator',
    admin: 'PDAS Director',
    campus_admin: 'Campus Administrator',
    campus_administrator: 'Campus Administrator',
    approver: 'Campus Administrator',
    supervisor: 'Immediate Supervisor',
    maintenance: 'Maintenance Personnel',
    technician: 'Maintenance Personnel',
    staff: 'Staff',
    faculty: 'Faculty',
    requester: 'Faculty / Staff',
    system: 'System Service',
  };
  return map[key] || role;
};

/* Master action mapping to standard human-readable labels, categories, and badges */
const ACTION_CONFIG = {
  'request.draft': { label: 'Draft Saved', category: 'Job Request', group: 'approval', color: '#475569', bg: 'var(--bg-sunken)', border: '#cbd5e1' },
  'request.submitted': { label: 'Request Submitted', category: 'Job Request', group: 'approval', color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' },
  'request.supervisor.approved': { label: 'Supervisor Endorsement', category: 'Approval Workflow', group: 'approval', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  'request.supervisor.returned': { label: 'Supervisor Returned', category: 'Revision & Return', group: 'revisions', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  'request.requester.revised': { label: 'Revision Resubmitted', category: 'Revision & Return', group: 'revisions', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  'request.admin.approved': { label: 'PDAS Director Endorsement', category: 'Approval Workflow', group: 'approval', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  'request.admin.returned': { label: 'PDAS Director Returned', category: 'Revision & Return', group: 'revisions', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  'request.approver.approved': { label: 'Campus Administrator Approval', category: 'Approval Workflow', group: 'approval', color: '#065f46', bg: '#d1fae5', border: '#6ee7b7' },
  'request.approver.rejected': { label: 'Campus Administrator Disapproved', category: 'Revision & Return', group: 'revisions', color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' },
  'request.sent_for_verification': { label: 'Sent for Verification', category: 'Verification', group: 'approval', color: '#0369a1', bg: '#f0f9ff', border: '#bae6fd' },
  'request.verification.sent': { label: 'Sent for Verification', category: 'Verification', group: 'approval', color: '#0369a1', bg: '#f0f9ff', border: '#bae6fd' },
  'request.verified': { label: 'Verified Valid On-Site', category: 'Verification', group: 'approval', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  'request.verification.verified': { label: 'Verified Valid On-Site', category: 'Verification', group: 'approval', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  'request.verification.invalid': { label: 'Flagged Not Valid', category: 'Revision & Return', group: 'revisions', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  'request.assigned': { label: 'Personnel Assignment', category: 'Work Dispatch', group: 'approval', color: '#4338ca', bg: '#eef2ff', border: '#c7d2fe' },
  'request.assignment.accepted': { label: 'Assignment Accepted', category: 'Work Progress', group: 'maintenance', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  'request.assignment.declined': { label: 'Assignment Declined', category: 'Revision & Return', group: 'revisions', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  'request.replacement_flag': { label: 'Flagged for Replacement', category: 'Work Progress', group: 'maintenance', color: '#c2410c', bg: '#fff7ed', border: '#ffedd5' },
  'request.status_change': { label: 'Job Status Updated', category: 'Work Progress', group: 'maintenance', color: '#0284c7', bg: '#f0f9ff', border: '#bae6fd' },
  'request.status.Completed': { label: 'Work Completed', category: 'Work Progress', group: 'maintenance', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  'request.status.Ongoing': { label: 'Work In Progress', category: 'Work Progress', group: 'maintenance', color: '#0284c7', bg: '#f0f9ff', border: '#bae6fd' },
  'request.status.On Hold': { label: 'Placed On Hold', category: 'Work Progress', group: 'revisions', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  'request.status.Rejected': { label: 'Request Rejected', category: 'Revision & Return', group: 'revisions', color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' },
  'csm_evaluation_submitted': { label: 'CSM Feedback Submitted', category: 'Client Feedback', group: 'maintenance', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  'request.archived': { label: 'Record Archived', category: 'Archives', group: 'archives', color: '#475569', bg: 'var(--bg-sunken)', border: '#cbd5e1' },
  'request.unarchived': { label: 'Record Restored', category: 'Archives', group: 'archives', color: '#0f766e', bg: '#f0fdfa', border: '#99f6e4' },
  'registration.submitted': { label: 'Registration Submitted', category: 'User Management', group: 'user', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  'registration.approved': { label: 'Registration Approved', category: 'User Management', group: 'user', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  'registration.rejected': { label: 'Registration Rejected', category: 'User Management', group: 'user', color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' },
  'user.created': { label: 'Account Created', category: 'User Management', group: 'user', color: '#6d28d9', bg: '#f5f3ff', border: '#ddd6fe' },
  'user.updated': { label: 'Account Updated', category: 'User Management', group: 'user', color: '#4c1d95', bg: '#f5f3ff', border: '#ddd6fe' },
  'user.activated': { label: 'Account Activated', category: 'User Management', group: 'user', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  'user.deactivated': { label: 'Account Deactivated', category: 'User Management', group: 'user', color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' },
  'user.availability_updated': { label: 'Duty Status Updated', category: 'User Management', group: 'user', color: '#0369a1', bg: '#f0f9ff', border: '#bae6fd' },
  'user.supervisor_assigned': { label: 'Supervisor Assigned', category: 'User Management', group: 'user', color: '#6d28d9', bg: '#f5f3ff', border: '#ddd6fe' },
  'user.bulk_supervisor_assigned': { label: 'Bulk Supervisor Assigned', category: 'User Management', group: 'user', color: '#6d28d9', bg: '#f5f3ff', border: '#ddd6fe' },
  'org_unit.created': { label: 'Office / Dept Created', category: 'Manage Offices', group: 'user', color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' },
  'org_unit.updated': { label: 'Office / Head Updated', category: 'Manage Offices', group: 'user', color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' },
  'org_unit.archived': { label: 'Office / Dept Archived', category: 'Archives', group: 'archives', color: '#475569', bg: 'var(--bg-sunken)', border: '#cbd5e1' },
  'org_unit.restored': { label: 'Office / Dept Restored', category: 'Archives', group: 'archives', color: '#0f766e', bg: '#f0fdfa', border: '#99f6e4' },
  'auth.login': { label: 'System Sign-In', category: 'Authentication', group: 'user', color: '#334155', bg: 'var(--bg-sunken)', border: '#cbd5e1' },
  'auth.logout': { label: 'System Sign-Out', category: 'Authentication', group: 'user', color: '#334155', bg: 'var(--bg-sunken)', border: '#cbd5e1' },
  'auth.password_reset': { label: 'Password Reset', category: 'Authentication', group: 'user', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  'auth.password_changed': { label: 'Password Changed', category: 'Authentication', group: 'user', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  'auth.password_reset_completed': { label: 'Password Reset Completed', category: 'Authentication', group: 'user', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  'preventive.scheduled': { label: 'Preventive Task Scheduled', category: 'Maintenance Schedule', group: 'maintenance', color: '#0891b2', bg: '#ecfeff', border: '#a5f3fc' },
  'preventive.updated': { label: 'Preventive Task Updated', category: 'Maintenance Schedule', group: 'maintenance', color: '#0891b2', bg: '#ecfeff', border: '#a5f3fc' },
  'preventive.completed': { label: 'Preventive Task Completed', category: 'Maintenance Schedule', group: 'maintenance', color: '#16a34a', bg: '#f0fdf4', border: '#bbf7d0' },
  'preventive.removed': { label: 'Preventive Task Removed', category: 'Maintenance Schedule', group: 'maintenance', color: '#0891b2', bg: '#ecfeff', border: '#a5f3fc' },
};

const getActionMeta = (actionCode) => {
  if (!actionCode) {
    return { label: 'System Event', category: 'General', group: 'other', color: '#475569', bg: 'var(--bg-sunken)', border: '#cbd5e1' };
  }
  if (ACTION_CONFIG[actionCode]) return ACTION_CONFIG[actionCode];

  const code = String(actionCode).toLowerCase();
  let group = 'other';
  if (code.includes('returned') || code.includes('rejected') || code.includes('declined') || code.includes('invalid') || code.includes('revised')) {
    group = 'revisions';
  } else if (code.includes('archive')) {
    group = 'archives';
  } else if (code.startsWith('user.') || code.startsWith('auth.') || code.startsWith('org_unit.') || code.startsWith('registration.')) {
    group = 'user';
  } else if (code.startsWith('preventive.') || code.includes('status') || code.includes('replacement')) {
    group = 'maintenance';
  } else if (code.startsWith('request.')) {
    group = 'approval';
  }

  const parts = String(actionCode).split('.');
  const categoryRaw = parts.length > 1 ? parts[0].replace(/_/g, ' ') : 'System';
  const category = categoryRaw.charAt(0).toUpperCase() + categoryRaw.slice(1);
  const actionName = parts.pop().replace(/_/g, ' ');
  const label = actionName.charAt(0).toUpperCase() + actionName.slice(1);

  return { label, category, group, color: '#334155', bg: 'var(--bg-sunken)', border: '#cbd5e1' };
};

const formatRecordLabel = (e) => {
  if (e.official_tracking_no) return e.official_tracking_no;
  if (e.ticket_no) return e.ticket_no;
  if (!e.entity_id) return '—';
  const entityMap = {
    user: 'User',
    organizational_unit: 'Office/Dept',
    campus_location: 'Location',
    preventive_schedule: 'Schedule',
    registration_request: 'Registration',
    job_request: 'Request',
  };
  const prefix = entityMap[String(e.entity || '').toLowerCase()] || e.entity || 'Record';
  return `${prefix} #${e.entity_id}`;
};

/* Smart detail formatter: transforms raw JSON strings or structured detail text into clean, readable text */
const formatDetails = (rawDetails) => {
  if (!rawDetails) return null;
  const str = String(rawDetails).trim();
  if (!str) return null;

  if (str.startsWith('{') || str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (typeof parsed === 'object' && parsed !== null) {
        const items = [];
        if (parsed.csm_doc_code) items.push(`CSM Code: ${parsed.csm_doc_code}`);
        if (parsed.official_tracking_no || parsed.ticket_no) {
          items.push(`Ticket: ${parsed.official_tracking_no || parsed.ticket_no}`);
        }
        if (parsed.rating !== undefined && parsed.csm_doc_code) {
          items.push(`Rating: ${parsed.rating}/5`);
        }
        if (parsed.oldStatus || parsed.newStatus) {
          items.push(`Status: ${parsed.oldStatus || 'N/A'} → ${parsed.newStatus || 'N/A'}`);
        }
        if (parsed.name && parsed.type) {
          items.push(`${parsed.type === 'department' ? 'Department' : 'Office'}: ${parsed.name}`);
        }
        if (parsed.affectedMembers !== undefined) {
          items.push(`Synced members: ${parsed.affectedMembers}`);
        }
        if (parsed.reason) items.push(`Reason: ${parsed.reason}`);
        if (parsed.remarks) items.push(`Remarks: "${parsed.remarks}"`);
        if (parsed.assignedTo) items.push(`Assigned to: ${parsed.assignedTo}`);
        if (parsed.location) items.push(`Location: ${parsed.location}`);
        if (items.length > 0) return items.join(' · ');

        return Object.entries(parsed)
          .filter(([, v]) => v !== null && v !== undefined && v !== '')
          .map(([k, v]) => {
            const formattedKey = k.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
            return `${formattedKey}: ${typeof v === 'object' ? JSON.stringify(v) : v}`;
          })
          .join(' · ');
      }
    } catch {
      // Fall through to raw string
    }
  }
  return str;
};

const DETAIL_CLAMP_CHARS = 180;

const AuditDetail = ({ detail, isOpen, onToggle }) => {
  const formattedText = formatDetails(detail);
  if (!formattedText) return <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>No additional details</span>;

  const isLong = formattedText.length > DETAIL_CLAMP_CHARS;
  const displayText = isOpen ? formattedText : (isLong ? `${formattedText.slice(0, DETAIL_CLAMP_CHARS).trimEnd()}…` : formattedText);

  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          fontSize: '12.5px',
          color: '#334155',
          lineHeight: 1.5,
          overflowWrap: 'anywhere',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        {displayText}
      </div>
      {isLong && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          style={{
            background: 'none',
            border: 'none',
            padding: '2px 0',
            marginTop: '2px',
            color: '#001f9c',
            fontSize: '11.5px',
            fontWeight: '600',
            cursor: 'pointer',
          }}
        >
          {isOpen ? 'Show less' : 'Show full detail'}
        </button>
      )}
    </div>
  );
};

export const AuditTrail = ({ onBack, backLabel }) => {
  const { ticketSearch: globalSearch = '', setTicketSearch: setGlobalSearch } = useData();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const showSkeleton = useDelayedLoading(loading, 200);
  const [loadError, setLoadError] = useState('');
  const [localSearch, setLocalSearch] = useState('');
  const [selectedAuditEntry, setSelectedAuditEntry] = useState(null);
  const [dateRange, setDateRange] = useState('all'); // 'all' | 'today' | '7d' | '30d'
  const [activeTab, setActiveTabState] = useState(() => {
    const saved = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('fixit_audit_trail_tab') : null;
    const valid = ['all', 'approval', 'user', 'revisions', 'maintenance', 'archives'];
    return valid.includes(saved) ? saved : 'all';
  });
  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    try { sessionStorage.setItem('fixit_audit_trail_tab', tab); } catch {}
  };
  const [page, setPage] = useState(1);
  const [openDetailId, setOpenDetailId] = useState(null);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const pageSize = 5;

  const loadTrail = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const rows = await apiGetAuditLog(500);
      setEntries(Array.isArray(rows) ? rows.filter(isVisibleAuditEntry) : []);
      setNowTs(Date.now());
    } catch (err) {
      setLoadError(err.message || 'Could not fetch activity log.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTrail(); }, [loadTrail]);
  useEffect(() => { setPage(1); }, [localSearch, globalSearch, activeTab, dateRange]);

  const effectiveSearch = (localSearch || globalSearch || '').trim().toLowerCase();

  // Single source of truth for category counts (KPI cards + dropdown match 100%)
  const categoryCounts = useMemo(() => {
    const counts = { all: entries.length, approval: 0, user: 0, revisions: 0, maintenance: 0, archives: 0 };
    entries.forEach((e) => {
      const g = getActionMeta(e.action).group;
      if (counts[g] !== undefined) counts[g] += 1;
    });
    return counts;
  }, [entries]);

  // Filtered dataset using the exact same group classification
  const filtered = useMemo(() => {
    const todayStr = toLocalISODate(new Date(nowTs));

    return entries.filter((e) => {
      const meta = getActionMeta(e.action);
      if (activeTab !== 'all' && meta.group !== activeTab) return false;

      if (dateRange !== 'all' && e.created_at) {
        const ts = new Date(String(e.created_at).replace(' ', 'T')).getTime();
        if (!Number.isNaN(ts)) {
          if (dateRange === 'today' && toLocalISODate(new Date(ts)) !== todayStr) return false;
          if (dateRange === '7d' && nowTs - ts > 7 * 86400 * 1000) return false;
          if (dateRange === '30d' && nowTs - ts > 30 * 86400 * 1000) return false;
        }
      }

      if (!effectiveSearch) return true;

      const recordId = formatRecordLabel(e).toLowerCase();
      const actorName = String(e.actor_name || '').toLowerCase();
      const actorRole = formatRoleLabel(e.actor_role).toLowerCase();
      const actionLabel = String(meta.label || '').toLowerCase();
      const actionCategory = String(meta.category || '').toLowerCase();
      const detailStr = String(formatDetails(e.details) || e.details || '').toLowerCase();

      return (
        recordId.includes(effectiveSearch) ||
        actorName.includes(effectiveSearch) ||
        actorRole.includes(effectiveSearch) ||
        actionLabel.includes(effectiveSearch) ||
        actionCategory.includes(effectiveSearch) ||
        detailStr.includes(effectiveSearch)
      );
    });
  }, [entries, activeTab, dateRange, effectiveSearch, nowTs]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const rows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const hasActiveFilters = activeTab !== 'all' || dateRange !== 'all' || Boolean(effectiveSearch);

  const clearAllFilters = () => {
    setActiveTab('all');
    setDateRange('all');
    setLocalSearch('');
    if (globalSearch && typeof setGlobalSearch === 'function') setGlobalSearch('');
  };

  // Download official CSV Activity Log Report
  const exportCSV = () => {
    if (filtered.length === 0) return;

    const headers = [
      'Event ID',
      'Timestamp',
      'Actor Name',
      'Actor Role',
      'Action',
      'Category',
      'Action Code',
      'Control / Record',
      'Details',
    ];

    const csvRows = filtered.map((e) => {
      const meta = getActionMeta(e.action);
      const record = formatRecordLabel(e);
      const detText = formatDetails(e.details) || e.details || '';

      return [
        e.id,
        fmtWhen(e.created_at),
        e.actor_name || (e.actor_id ? `User #${e.actor_id}` : 'System'),
        formatRoleLabel(e.actor_role),
        meta.label,
        meta.category,
        e.action || '',
        record,
        detText,
      ]
        .map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`)
        .join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...csvRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `FixIT_Activity_Log_${toLocalISODate(new Date())}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const kpiCards = [
    { key: 'all', label: 'Total Audit Events', value: categoryCounts.all, icon: FileText, bg: '#eff6ff', color: '#001f9c' },
    { key: 'approval', label: 'Approvals & Workflow', value: categoryCounts.approval, icon: UserCheck, bg: '#ecfdf5', color: '#059669' },
    { key: 'user', label: 'Accounts & Offices', value: categoryCounts.user, icon: Key, bg: '#f5f3ff', color: '#7c3aed' },
    { key: 'revisions', label: 'Revisions & Returns', value: categoryCounts.revisions, icon: AlertCircle, bg: '#fffbeb', color: '#d97706' },
  ];

  return (
    <div>
      <PageHeader
        breadcrumbs={['Management', 'Activity Log']}
        title="Activity Log"
        description="Complete record of system events, status changes, and administrative actions"
        onBack={onBack}
        backLabel={backLabel}
        style={{ marginBottom: '20px' }}
        action={
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={exportCSV}
              disabled={loading || filtered.length === 0}
              title="Export filtered activity report (CSV)"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Download size={14} /> Export CSV
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={loadTrail}
              disabled={loading}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              {loading ? <Spinner size={14} /> : <RotateCcw size={14} />}
              <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          </div>
        }
      />

      {/* Interactive KPI Summary Cards — clicking filters the table directly */}
      <div className="role-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px', marginBottom: '20px' }}>
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const isActive = activeTab === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setActiveTab(card.key)}
              className="role-kpi-card"
              style={{
                background: 'var(--bg-card)',
                borderRadius: '14px',
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                textAlign: 'left',
                cursor: 'pointer',
                width: '100%',
                border: isActive ? `2px solid ${card.color}` : '1px solid var(--border-subtle, #e2e8f0)',
                boxShadow: isActive ? `0 0 0 3px ${card.bg}` : '0 1px 3px rgba(0,0,0,0.05)',
                transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
              }}
            >
              <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: card.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', color: card.color, flexShrink: 0 }}>
                <Icon size={20} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>{card.label}</div>
                <div style={{ fontSize: '21px', fontWeight: '800', color: '#0f172a' }}>{card.value}</div>
              </div>
            </button>
          );
        })}
      </div>

      {loading && showSkeleton ? (
        <div className="content-card" style={{ padding: '20px' }}>
          <TableSkeleton rows={8} cols={5} />
        </div>
      ) : loadError && entries.length === 0 ? (
        <EmptyState
          title="Activity log unavailable"
          description={loadError}
          action={<button type="button" className="btn btn-secondary btn-sm" onClick={loadTrail}>Retry Connection</button>}
        />
      ) : (
        <div className="content-card">
          {/* Filter Bar — Category and Timeframe share one row, search sits below */}
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle, #e2e8f0)' }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '220px' }}>
                <label
                  htmlFor="audit-timeframe"
                  style={{ fontSize: '12px', fontWeight: '700', color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Calendar size={14} color="#001f9c" /> Timeframe
                </label>
                <select
                  id="audit-timeframe"
                  className="select-filter"
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value)}
                  style={{ width: '100%' }}
                >
                  <option value="all">All Dates</option>
                  <option value="today">Today</option>
                  <option value="7d">Last 7 Days</option>
                  <option value="30d">Last 30 Days</option>
                </select>
              </div>
            </div>

            <div className="search-input-wrapper" style={{ marginTop: '14px', minWidth: 0 }}>
              <Search size={15} className="search-input-icon" />
              <input
                type="text"
                className="search-input"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search actor, tracking no., detail…"
                aria-label="Search activity log"
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginTop: '12px', fontSize: '12px', color: '#64748b' }}>
              <span>Showing {filtered.length} of {entries.length} recorded activity events</span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  style={{ background: 'none', border: 'none', color: '#001f9c', cursor: 'pointer', fontSize: '12px', fontWeight: '600' }}
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {/* Audit Log Data Table */}
          <div className="table-responsive">
            <table className="data-table data-table-stacked">
              <thead>
                <tr>
                  <th scope="col" style={{ width: '16%' }}>WHEN</th>
                  <th scope="col" style={{ width: '20%' }}>ACTOR &amp; ROLE</th>
                  <th scope="col" style={{ width: '21%' }}>ACTION</th>
                  <th scope="col" style={{ width: '15%' }}>CONTROL / RECORD</th>
                  <th scope="col" style={{ width: '28%' }}>DETAILS</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                        <Filter size={24} color="#cbd5e1" />
                        <div style={{ fontWeight: '600', color: '#334155' }}>No matching activity events found</div>
                        <div style={{ fontSize: '12px' }}>Try adjusting your search keyword, timeframe, or selected category.</div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  rows.map((e) => {
                    const meta = getActionMeta(e.action);
                    const recordLabel = formatRecordLabel(e);

                    return (
                      <tr
                        key={e.id}
                        onClick={() => {
                          if (typeof window !== 'undefined' && window.innerWidth <= 768) {
                            setSelectedAuditEntry(e);
                          }
                        }}
                      >
                        <td data-label="When" style={{ whiteSpace: 'nowrap', fontSize: '12.5px', color: '#475569' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Clock size={13} color="#94a3b8" />
                            <span>{fmtWhen(e.created_at)}</span>
                          </div>
                        </td>

                        <td data-label="Actor & Role" style={{ fontSize: '13px' }}>
                          <div style={{ fontWeight: '600', color: '#0f172a' }}>
                            {e.actor_name || (e.actor_id ? `User #${e.actor_id}` : 'System')}
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '1px' }}>
                            {formatRoleLabel(e.actor_role)}
                          </div>
                        </td>

                        <td data-label="Action">
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 9px',
                              borderRadius: '6px',
                              fontSize: '12px',
                              fontWeight: '600',
                              color: meta.color,
                              background: meta.bg,
                              border: `1px solid ${meta.border}`,
                            }}
                          >
                            {meta.label}
                          </span>
                        </td>

                        <td data-label="Record" style={{ fontSize: '12.5px' }}>
                          {recordLabel !== '—' ? (
                            <span
                              style={{
                                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                                fontWeight: '600',
                                color: '#001f9c',
                                background: 'var(--bg-sunken)',
                                border: '1px solid var(--border-subtle, #e2e8f0)',
                                padding: '2px 7px',
                                borderRadius: '4px',
                                display: 'inline-block',
                              }}
                            >
                              {recordLabel}
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>—</span>
                          )}
                        </td>

                        <td data-label="Details">
                          <AuditDetail
                            detail={e.details}
                            isOpen={openDetailId === e.id}
                            onToggle={(evt) => {
                              evt?.stopPropagation?.();
                              if (typeof window !== 'undefined' && window.innerWidth <= 768) {
                                setSelectedAuditEntry(e);
                              } else {
                                setOpenDetailId(openDetailId === e.id ? null : e.id);
                              }
                            }}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Table Footer & Pagination */}
          <div style={{ padding: '12px 20px 16px 20px', borderTop: '1px solid var(--border-subtle, #e2e8f0)' }}>
            <Pagination
              page={safePage}
              totalPages={totalPages}
              onPageChange={setPage}
              pageSize={pageSize}
              total={filtered.length}
              itemLabel="events"
            />
          </div>
        </div>
      )}

      {/* Mobile Activity Event Detail Overlay */}
      {selectedAuditEntry && (() => {
        const meta = getActionMeta(selectedAuditEntry.action);
        const recordLabel = formatRecordLabel(selectedAuditEntry);
        const fullDetails = formatDetails(selectedAuditEntry.details) || 'No additional details';
        return (
          <Modal
            isOpen
            onClose={() => setSelectedAuditEntry(null)}
            title="Activity Event Details"
            subtitle={fmtWhen(selectedAuditEntry.created_at)}
            maxWidth="480px"
            footer={
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedAuditEntry(null)}>
                Close
              </button>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: '700',
                    color: meta.color,
                    background: meta.bg,
                    border: `1px solid ${meta.border}`,
                  }}
                >
                  {meta.label}
                </span>
                <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {meta.category}
                </span>
                {recordLabel !== '—' && (
                  <span
                    style={{
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                      fontWeight: '700',
                      fontSize: '12px',
                      color: '#001f9c',
                      background: 'var(--bg-sunken)',
                      border: '1px solid var(--border-subtle, #e2e8f0)',
                      padding: '2px 8px',
                      borderRadius: '5px',
                    }}
                  >
                    {recordLabel}
                  </span>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '10px 12px', borderRadius: '10px', background: 'var(--bg-sunken)', border: '1px solid var(--border-subtle, #e2e8f0)' }}>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>Actor</div>
                  <div style={{ fontSize: '13px', fontWeight: '700', color: '#0f172a', marginTop: '2px' }}>
                    {selectedAuditEntry.actor_name || (selectedAuditEntry.actor_id ? `User #${selectedAuditEntry.actor_id}` : 'System Automated Process')}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>Role</div>
                  <div style={{ fontSize: '13px', fontWeight: '600', color: '#334155', marginTop: '2px' }}>
                    {formatRoleLabel(selectedAuditEntry.actor_role)}
                  </div>
                </div>
              </div>

              <div>
                <div style={{ fontSize: '10.5px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>Details</div>
                <div style={{ fontSize: '13px', color: '#1e293b', lineHeight: 1.55, overflowWrap: 'anywhere', padding: '10px 12px', borderRadius: '10px', background: 'var(--bg-card)', border: '1px solid var(--border-subtle, #e2e8f0)' }}>
                  {fullDetails}
                </div>
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
};

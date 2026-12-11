import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  Archive,
  CheckCircle,
  Clock,
  ChevronRight,
  Eye,
  Calendar,
  Activity,
  ClipboardList,
  RotateCcw
} from 'lucide-react';
import { useData, toLocalISODate } from '../../context/DataContext';
import { apiGetPreventiveSchedules, apiGetAuditLog } from '../../backend/api';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge, UrgencyBadge, CategoryPill } from '../../components/common/StatusBadge';
import { PageHeader } from '../../components/common/PageHeader';
import { formatHeaderDate, formatTicketDate } from '../../components/common/TimeGreeting';
import { getFirstName } from '../../utils/greeting';
import {
  useRequestIntake,
  RequestIntake,
  RequestIntakeActions,
  RequestIntakePanel
} from '../../components/common/RequestIntake';
import { ChartsRow, DonutCard, BarCard, ColumnCard } from '../../components/common/DashboardCharts';
import { DashboardSkeleton, useDelayedLoading } from '../../components/common/Skeleton';
import { SafetyHazardBanner } from '../../components/common/SafetyHazardBanner';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { JobRequestReviewModal } from '../../components/admin/JobRequestReviewModal';
import { matchesTicketSearch, getRequestTrackingStage } from '../../utils/requestTracking';
import { isOperationalActivity, formatRecentActivity, formatRelativeTime } from '../../utils/activityFeed';



export const ExecutiveDashboard = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const {
    setTicketSearch,
    requisitions = [],
    ticketSearch = '',
    calendarEvents = [],
    unarchiveRequisition,
    archiveRequisition,
    isLoadingRequisitions
  } = useData();
  const searchTerm = ticketSearch;
  const showSkeleton = useDelayedLoading(isLoadingRequisitions && requisitions.length === 0);

  const [dispatchMessage, setDispatchMessage] = useState('');
  const [undoBannerAction, setUndoBannerAction] = useState(null);
  const [filterCategory, setFilterCategory] = useState('all');
  const [selectedReq, setSelectedReq] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [isArchiving, setIsArchiving] = useState(false);


  // Filing a request is the same flow every other account gets: the same two
  // buttons, the same QF-PDAS-DC-01 form, the same urgent fast path and the same
  // print sheet. Only the requester's identity differs.
  const intake = useRequestIntake({
    requester: {
      ...(currentUser || {}),
      name: currentUser?.name || '',
      email: currentUser?.email || '',
      role: 'Admin',
      department: currentUser?.department || 'PDAS Office',
      phone: currentUser?.contactNumber || currentUser?.phone || '',
      idNumber: currentUser?.idNumber || ''
    },
    onFiled: (created) => {
      if (!created) return;
      setDispatchMessage(
        `Request ${created.id} submitted. A tracking number will be issued after final approval.`
      );
    }
  });

  // Filtered open requests (active, non-terminal only)
  const filteredRequisitions = requisitions.filter(req => {
    if (req.isArchived) return false;
    if (req.status === 'Completed' || req.status === 'Rejected' || req.status === 'Draft') return false;
    const matchesSearch = matchesTicketSearch(req, searchTerm);
    const matchesCat = filterCategory === 'all' || (req.category && req.category.toLowerCase().includes(filterCategory.toLowerCase()));
    return matchesSearch && matchesCat;
  }).sort((a, b) => {
    // High Risk tickets prioritized first at the top of the Admin dashboard ahead of lower-priority requests
    const uA = /high|urgent|emergency/i.test(String(a.urgency || '')) ? 1 : (/low/i.test(String(a.urgency || '')) ? 3 : 2);
    const uB = /high|urgent|emergency/i.test(String(b.urgency || '')) ? 1 : (/low/i.test(String(b.urgency || '')) ? 3 : 2);
    if (uA !== uB) return uA - uB;
    // Within priority tier, first-come first-served (earliest submitted first)
    const dateCmp = String(a.date || '').localeCompare(String(b.date || ''));
    if (dateCmp !== 0) return dateCmp;
    return String(a.controlNo || a.id || '').localeCompare(String(b.controlNo || b.id || ''));
  });

  // The statistics row reads the whole unfiltered pipeline, the way the KPI
  // cards do — scoping it to the toolbar's search would let the charts
  // disagree with the tiles directly above them.
  const chartScope = requisitions.filter(r => !r.isArchived);

  // Pending approval items needing administrative triage & assignment
  const pendingAttention = requisitions.filter(
    r => !r.isArchived && (r.status === 'Pending' || r.status === 'Pending Supervisor Approval' || r.status === 'Under Review')
  ).sort((a, b) => {
    const uA = /high|urgent|emergency/i.test(String(a.urgency || '')) ? 1 : (/low/i.test(String(a.urgency || '')) ? 3 : 2);
    const uB = /high|urgent|emergency/i.test(String(b.urgency || '')) ? 1 : (/low/i.test(String(b.urgency || '')) ? 3 : 2);
    if (uA !== uB) return uA - uB;
    return String(a.date || '').localeCompare(String(b.date || ''));
  });

  // Header date. The greeting and first-name helpers are intentionally not
  // used here — the shared PageHeader renders its own.
  const now = new Date();
  const formattedDate = formatHeaderDate(now);

  // Live preventive schedules (MySQL) with on-device calendar fallback.
  const [liveSchedules, setLiveSchedules] = useState(null);
  useEffect(() => {
    let cancelled = false;
    apiGetPreventiveSchedules()
      .then(rows => { if (!cancelled) setLiveSchedules(Array.isArray(rows) ? rows : []); })
      .catch(() => { if (!cancelled) setLiveSchedules(null); });
    return () => { cancelled = true; };
  }, []);

  const upcomingPreventive = ((liveSchedules || calendarEvents || [])
    .map(ev => ({
      title: ev.title || ev.assetName || 'Scheduled maintenance',
      location: ev.location || '—',
      date: String(ev.scheduled_date || ev.scheduledDate || ev.date || '').slice(0, 10),
      status: ev.status || 'Scheduled',
    }))
    // Local calendar date. The UTC form of this comparison made "upcoming"
    // include yesterday's schedules for the first eight hours of the day.
    .filter(ev => /^\d{4}-\d{2}-\d{2}$/.test(ev.date) && ev.date >= toLocalISODate(new Date()) && ev.status !== 'Completed' && ev.status !== 'Cancelled')
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 4));

  // Live recent activity feed (MySQL audit_log, filtered to operational events only)
  const [recentActivities, setRecentActivities] = useState([]);
  useEffect(() => {
    let cancelled = false;
    apiGetAuditLog(30)
      .then(rows => {
        if (!cancelled) {
          const clean = (Array.isArray(rows) ? rows : [])
            .filter(isOperationalActivity)
            .slice(0, 5);
          setRecentActivities(clean);
        }
      })
      .catch(() => { if (!cancelled) setRecentActivities([]); });
    return () => { cancelled = true; };
  }, [requisitions]);

  const statusToTab = (status) => {
    switch (status) {
      case 'Pending':
      case 'Pending Supervisor Approval':
        return 'pending';
      case 'Under Review':
        return 'under-review';
      case 'Pending Final Approval':
      case 'Awaiting Signatures':
        return 'pending-final';
      case 'Approved':
        return 'approved';
      case 'Ongoing':
      case 'In Progress':
        return 'in-progress';
      case 'On Hold':
        return 'on-hold';
      case 'Returned':
        return 'returned';
      case 'Completed':
        return 'completed';
      default:
        return 'all';
    }
  };

  const handleOpenDetail = (req) => {
    setSelectedReq(req);
  };

  const handleArchiveRequest = async () => {
    if (!archiveTarget) return;
    const targetId = archiveTarget.id_raw ?? archiveTarget.id;
    const label = archiveTarget.controlNo || archiveTarget.ticket_no || targetId;
    setIsArchiving(true);
    try {
      const ok = await archiveRequisition(targetId, { skipUndo: true });
      if (ok) {
        setDispatchMessage(`${label} moved to archive.`);
        setUndoBannerAction(() => async () => {
          const restored = await unarchiveRequisition(targetId, { skipUndo: true, label });
          if (restored) setDispatchMessage(`${label} restored from archive.`);
        });
      }
    } finally {
      setIsArchiving(false);
      setArchiveTarget(null);
    }
  };

  const hasOpenFilters = filterCategory !== 'all' || Boolean(String(searchTerm || '').trim());
  const handleClearOpenFilters = () => {
    setFilterCategory('all');
    if (setTicketSearch) setTicketSearch('');
  };

  if (showSkeleton) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="admin-dashboard" style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingTop: '16px', fontFamily: "'Inter', Verdana, Geneva, Tahoma, sans-serif" }}>

      {/* Page Header */}
      <PageHeader
        breadcrumbs={['PDAS Administration', 'Overview']}
        title={`Welcome, ${getFirstName(currentUser, 'PDAS Director')}`}
        description={`Planning, Development, and Auxiliary Services · ${formattedDate}`}
        action={<RequestIntakeActions intake={intake} />}
      />

      <SafetyHazardBanner
        requisitions={requisitions}
        calendarEvents={calendarEvents}
        onViewUrgent={() => onNavigate && onNavigate('job-requests', 'all')}
        onViewPreventive={() => onNavigate && onNavigate('preventive-calendar')}
      />

      {/* Success Notification Banner */}
      {dispatchMessage && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderRadius: '10px',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#047857',
            fontSize: '15px',
            fontWeight: '600'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle size={20} />
            <span>{dispatchMessage}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {undoBannerAction && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  const fn = undoBannerAction;
                  setUndoBannerAction(null);
                  await fn();
                }}
                style={{ background: '#047857', color: '#ffffff', border: 'none', fontWeight: '700' }}
              >
                Undo
              </button>
            )}
            <button onClick={() => { setDispatchMessage(''); setUndoBannerAction(null); }} style={{ background: 'none', border: 'none', color: '#047857', cursor: 'pointer', fontSize: '13px' }}>Dismiss</button>
          </div>
        </div>
      )}


      {/* Confirmation after filing — the same screen faculty gets. Shown here
          instead of the stat grid so the filer's next step is the first thing
          on the page. */}
      {intake.filed ? (
        <div className="content-card" style={{ padding: '28px' }}>
          <RequestIntakePanel
            intake={intake}
            requesterName={currentUser?.name}
            department={currentUser?.department}
            onTrack={() => { setDispatchMessage(''); if (onNavigate) onNavigate('job-requests', 'all'); }}
          />
        </div>
      ) : null}

      {/* Statistics — clicking a donut segment, bar, or status tile navigates to the matching filter. */}
      {/* ── KPI Summary Tiles (Consistent 4px Left Accent Bar Layout) ── */}
      <div
        className="role-kpi-grid"
        role="region"
        aria-label="Executive KPI Overview"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '12px'
        }}
      >
        {[
          {
            label: 'Total Requests',
            value: chartScope.length,
            accent: '#001f9c',
            onClick: () => onNavigate && onNavigate('job-requests', 'all')
          },
          {
            label: 'Pending',
            value: chartScope.filter(r => r.status === 'Pending' || r.status === 'Pending Supervisor Approval').length,
            accent: '#f59e0b',
            onClick: () => onNavigate && onNavigate('job-requests', 'pending')
          },
          {
            label: 'Under Review',
            value: chartScope.filter(r => r.status === 'Under Review').length,
            accent: '#8b5cf6',
            onClick: () => onNavigate && onNavigate('job-requests', 'under-review')
          },
          {
            label: 'Ongoing',
            value: chartScope.filter(r => r.status === 'Ongoing' || r.status === 'In Progress').length,
            accent: '#3b82f6',
            onClick: () => onNavigate && onNavigate('job-requests', 'in-progress')
          },
          {
            label: 'Completed',
            value: chartScope.filter(r => r.status === 'Completed').length,
            accent: '#10b981',
            onClick: () => onNavigate && onNavigate('job-requests', 'completed')
          },
          {
            label: 'Replacement / Disposal',
            value: chartScope.filter(r => r.replacementFlag?.isFlagged || r.maintenanceFlag?.type === 'Disposal').length,
            accent: '#d97706',
            onClick: () => onNavigate && onNavigate('replacement-requests')
          }
        ].map((tile) => (
          <button
            key={tile.label}
            type="button"
            onClick={tile.onClick}
            title={tile.label}
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderLeft: `4px solid ${tile.accent}`,
              borderRadius: '12px',
              padding: '16px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              minWidth: 0,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'all 0.15s ease'
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {tile.label}
            </div>
            <div style={{ fontSize: '26px', fontWeight: '800', color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
              {tile.value}
            </div>
          </button>
        ))}
      </div>

      <ChartsRow isEmpty={chartScope.length === 0}>
        <DonutCard
          title="Requests by Status"
          icon="status"
          list={chartScope}
          pick={(r) => r.status}
          palette="status"
          unit="REQUESTS"
          showLegend={false}
          onCardClick={() => {
            try { sessionStorage.removeItem('fixit_job_request_category'); } catch { }
            if (onNavigate) onNavigate('job-requests', 'all');
          }}
          onSegmentClick={(label) => {
            try { sessionStorage.removeItem('fixit_job_request_category'); } catch { }
            if (onNavigate) onNavigate('job-requests', statusToTab(label));
          }}
          footer={
            <div style={{
              marginTop: '10px',
              paddingTop: '10px',
              borderTop: '1px solid #f1f5f9',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '11.5px',
              color: '#64748b'
            }}>
              <span>Open Requests:</span>
              <span style={{ fontWeight: '700', color: '#0f172a' }}>
                {chartScope.filter(r => r.status !== 'Completed' && r.status !== 'Rejected').length}
              </span>
            </div>
          }
        />
        <ColumnCard
          title="Monthly Volume"
          icon="time"
          list={chartScope}
          dateKey="date"
          months={6}
          pick={(r) => r.status}
          palette="status"
          totalLabel="requests filed in this window"
          onCardClick={() => { if (onNavigate) onNavigate('analytics-reports'); }}
          onColumnClick={(col) => {
            if (!onNavigate) return;
            if (col?.value > 0) {
              try { sessionStorage.removeItem('fixit_job_request_category'); } catch { }
              onNavigate('job-requests', 'all');
            } else {
              onNavigate('analytics-reports');
            }
          }}
          footer={
            <div style={{
              marginTop: '10px',
              paddingTop: '10px',
              borderTop: '1px solid #f1f5f9',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '11.5px',
              color: '#64748b'
            }}>
              <span>Monthly Average:</span>
              <span style={{ fontWeight: '700', color: '#0f172a' }}>
                {(chartScope.length / 6).toFixed(1)} / mo
              </span>
            </div>
          }
        />
        <BarCard
          title="Workload by Category"
          icon="category"
          list={chartScope}
          pick={(r) => r.category}
          colorPick={(r) => r.status}
          colorPalette="status"
          totalLabel="requests filed"
          onCardClick={() => {
            try { sessionStorage.removeItem('fixit_job_request_category'); } catch { }
            if (onNavigate) onNavigate('job-requests', 'all');
          }}
          onBarClick={(cat) => {
            try {
              if (cat) sessionStorage.setItem('fixit_job_request_category', cat);
              else sessionStorage.removeItem('fixit_job_request_category');
            } catch { }
            if (onNavigate) onNavigate('job-requests', 'all');
          }}
          footer={
            <div style={{
              marginTop: '10px',
              paddingTop: '10px',
              borderTop: '1px solid #f1f5f9',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '11.5px',
              color: '#64748b'
            }}>
              <span>Categories:</span>
              <span style={{ fontWeight: '700', color: '#0f172a' }}>
                {new Set(chartScope.map(r => r.category || 'General')).size}
              </span>
            </div>
          }
        />
      </ChartsRow>

      {pendingAttention.length > 0 && (
        <div style={{
          background: '#fffdf0',
          border: '1.5px solid #fde68a',
          borderRadius: '14px',
          padding: '18px 20px',
          boxShadow: 'var(--shadow-subtle)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#92400e', fontSize: '15px', fontWeight: '800' }}>
              <Clock size={18} color="#d97706" />
              <span>Needs Your Attention ({pendingAttention.length} Pending)</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate && onNavigate('job-requests', 'pending')}
              style={{
                background: 'none', border: 'none', color: '#b45309', fontWeight: '700',
                fontSize: '13px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px'
              }}
            >
              View all pending <ChevronRight size={14} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {pendingAttention.slice(0, 3).map(req => (
              <div
                key={req.id}
                onClick={() => handleOpenDetail(req)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  background: 'var(--bg-card)',
                  border: '1px solid #fed7aa',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  cursor: 'pointer',
                  flexWrap: 'wrap',
                  transition: 'border-color 0.15s, box-shadow 0.15s'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.borderColor = '#f59e0b'; e.currentTarget.style.boxShadow = '0 2px 6px rgba(245,158,11,0.12)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.borderColor = '#fed7aa'; e.currentTarget.style.boxShadow = 'none'; }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', flex: '1 1 320px', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'monospace', fontWeight: '700', color: '#001f9c', fontSize: '13px' }}>
                      {req.controlNo || req.ticket_no || req.id}
                    </span>
                    <UrgencyBadge urgency={req.urgency} />
                    <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '500' }}>
                      {formatTicketDate(req.date)}
                    </span>
                  </div>
                  <div style={{ fontSize: '13.5px', fontWeight: '600', color: '#0f172a', lineHeight: 1.4 }}>
                    {req.location || 'Campus Facilities'} — {req.title || req.category}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={(e) => { e.stopPropagation(); handleOpenDetail(req); }}
                  >
                    <Eye size={13} /> View &amp; Assign
                  </button>
                  <button
                    type="button"
                    className="btn btn-archive btn-sm"
                    onClick={(e) => { e.stopPropagation(); setArchiveTarget(req); }}
                    title="Archive request"
                  >
                    <Archive size={13} /> Archive
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Content Card: Open Requests Table (Streamlined 5-Column Layout Matching Prototype) */}
      <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '20px', boxShadow: 'var(--shadow-subtle)' }}>
        {/* Single Toolbar Row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '16px', flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: '800', color: '#0f172a', margin: 0 }}>Open requests</h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <select
              aria-label="Filter by category"
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              style={{ height: '34px', padding: '0 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12.5px', background: 'var(--bg-sunken)', color: '#334155' }}
            >
              <option value="all">All Categories</option>
              <option value="Electrical">Electrical</option>
              <option value="Air Conditioning">Air Conditioning</option>
              <option value="Water/Sanitary">Water/Sanitary</option>
              <option value="Physical Structures">Physical Structures</option>
              <option value="Mechanical">Mechanical</option>
            </select>

            {hasOpenFilters && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleClearOpenFilters}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', height: '34px' }}
              >
                <RotateCcw size={13} /> Clear
              </button>
            )}

            <button
              type="button"
              style={{ background: 'none', border: 'none', color: '#001f9c', fontWeight: '700', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
              onClick={() => onNavigate && onNavigate('job-requests', 'all')}
            >
              View All <ArrowRight size={14} />
            </button>
          </div>
        </div>

        {/* Data Table */}
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <table className="table-nowrap" style={{ width: '100%', minWidth: '720px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: 'var(--bg-sunken)', borderBottom: '1px solid #e2e8f0' }}>
                <th scope="col" style={{ padding: '12px 14px', fontWeight: '600', color: '#475569', fontSize: '12px', textTransform: 'uppercase' }}>TRACKING NO</th>
                <th scope="col" style={{ padding: '12px 14px', fontWeight: '600', color: '#475569', fontSize: '12px', textTransform: 'uppercase' }}>LOCATION</th>
                <th scope="col" className="col-category" style={{ padding: '12px 14px', fontWeight: '600', color: '#475569', fontSize: '12px', textTransform: 'uppercase' }}>CATEGORY</th>
                <th scope="col" style={{ padding: '12px 14px', fontWeight: '600', color: '#475569', fontSize: '12px', textTransform: 'uppercase' }}>REQUESTER</th>
                <th scope="col" style={{ padding: '12px 14px', fontWeight: '600', color: '#475569', fontSize: '12px', textTransform: 'uppercase' }}>STATUS</th>
                <th scope="col" style={{ padding: '12px 14px', fontWeight: '600', color: '#475569', fontSize: '12px', textTransform: 'uppercase', textAlign: 'right' }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredRequisitions.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '36px', textAlign: 'center', color: '#64748b', fontWeight: '400' }}>
                    <ClipboardList size={32} style={{ margin: '0 auto 8px auto', color: '#94a3b8' }} />
                    <div style={{ fontWeight: '600', color: '#334155' }}>No open requests right now.</div>
                  </td>
                </tr>
              ) : (
                filteredRequisitions.slice(0, 5).map(req => (
                  <tr
                    key={req.id}
                    style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer', transition: 'background 0.15s' }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-hover)'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--bg-card)'; }}
                    onClick={() => handleOpenDetail(req)}
                  >
                    <td style={{ padding: '12px 14px', fontFamily: 'monospace', fontWeight: '700', color: '#001f9c', fontSize: '13px' }}>
                      <div>{req.officialTrackingNo || req.controlNo || req.ticket_no || req.id}</div>
                      {req.officialTrackingNo && req.ticket_no && req.officialTrackingNo !== req.ticket_no && (
                        <div style={{ fontSize: '11px', fontWeight: '500', color: '#64748b' }}>{req.ticket_no}</div>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ fontWeight: '500', color: '#0f172a', fontSize: '13px' }}>{req.location || 'Campus Facilities'}</div>
                      {req.title && <div style={{ fontSize: '11.5px', color: '#64748b' }}>{req.title}</div>}
                    </td>
                    <td className="col-category" style={{ padding: '12px 14px' }}>
                      <CategoryPill category={req.category} />
                    </td>
                    <td style={{ padding: '12px 14px', color: '#334155', fontWeight: '500', fontSize: '13px' }}>
                      {req.requestedBy || req.requesterName || req.clientName || 'Staff'}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <StatusBadge status={req.status} />
                      <div style={{ fontSize: '11px', color: '#64748b', marginTop: '3px' }}>
                        {getRequestTrackingStage(req).note}
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div className="table-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleOpenDetail(req)}
                        >
                          <Eye size={13} /> View
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Two Lower Cards (NO charts): Preventive Maintenance & Recent Activity */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '20px' }}>

        {/* Upcoming Preventive Maintenance Card */}
        <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '20px', boxShadow: 'var(--shadow-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Calendar size={18} color="#001f9c" />
              <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a', margin: 0 }}>Upcoming Preventive Maintenance</h3>
            </div>
            <button
              onClick={() => onNavigate && onNavigate('preventive-calendar')}
              style={{ background: 'none', border: 'none', color: '#001f9c', fontSize: '12.5px', fontWeight: '700', cursor: 'pointer' }}
            >
              View calendar →
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {upcomingPreventive.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '20px 12px' }}>
                <div style={{ fontSize: '13px', fontWeight: '600', color: '#334155' }}>No upcoming schedules</div>
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                  {liveSchedules === null ? 'Offline mode — showing cached schedule.' : 'Schedule preventive work from the calendar.'}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: '12px' }}
                  onClick={() => onNavigate && onNavigate('preventive-calendar')}
                >
                  <Calendar size={14} /> Open Calendar
                </button>
              </div>
            ) : (
              upcomingPreventive.map((evt, idx) => (
                <div key={`${evt.date}-${idx}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '10px 12px', background: 'var(--bg-sunken)', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: '500', color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{evt.title}</div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{evt.location}</div>
                  </div>
                  <span style={{ fontSize: '11px', fontWeight: '700', padding: '3px 8px', borderRadius: '6px', background: '#eff4ff', color: '#001f9c', border: '1px solid #bfdbfe', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {formatTicketDate(evt.date)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Activity Feed Card */}
        <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '20px', boxShadow: 'var(--shadow-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Activity size={18} color="#475569" />
              <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a', margin: 0 }}>Recent Activity</h3>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('audit-log')}
                style={{ background: 'none', border: 'none', color: '#001f9c', fontSize: '12.5px', fontWeight: '700', cursor: 'pointer' }}
              >
                View all →
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {recentActivities.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '24px 12px' }}>
                <div style={{ fontSize: '13px', fontWeight: '500', color: '#475569' }}>No recent activity</div>
              </div>
            ) : (
              recentActivities.map((act) => {
                const info = formatRecentActivity(act);
                const when = formatRelativeTime(act.created_at);
                return (
                  <div key={act.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                    <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: info.dotColor || '#0284c7', marginTop: '6px', flexShrink: 0 }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '13px', color: '#0f172a', fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={info.text}>
                        {info.text}
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#64748b', fontWeight: '400' }}>
                        {info.sub}{when ? ` · ${when}` : ''}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </div>

      {/* The shared intake dialogs: standard overlay, urgent fast path, print sheet. */}
      <RequestIntake intake={intake} allowActionTaken />

      {/* In-place Review & Assignment Modal (no page navigation required) */}
      <JobRequestReviewModal
        req={selectedReq}
        onClose={() => setSelectedReq(null)}
        onActionSuccess={(msg) => {
          setDispatchMessage(msg);
          setUndoBannerAction(null);
        }}
        onArchived={(archivedRef, archivedId) => {
          setDispatchMessage(`${archivedRef} moved to archive.`);
          setUndoBannerAction(() => async () => {
            const restored = await unarchiveRequisition(archivedId, { skipUndo: true, label: archivedRef });
            if (restored) setDispatchMessage(`${archivedRef} restored from archive.`);
          });
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(archiveTarget)}
        onClose={() => !isArchiving && setArchiveTarget(null)}
        onConfirm={handleArchiveRequest}
        title={`Archive ${archiveTarget?.controlNo || archiveTarget?.ticket_no || 'this request'}?`}
        message="Move this request to the Archive Center? It will be hidden from live queues and kept in historical records."
        confirmText="Archive"
        isLoading={isArchiving}
        isDanger={false}
      />

    </div>
  );
};

import React, { useState, useEffect } from 'react';
import {
  CheckCircle,
  AlertTriangle,
  Eye,
  CheckSquare,
  RefreshCw,
  Calendar,
  X,
  RotateCcw
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { StatusBadge, UrgencyBadge, CategoryPill } from '../../components/common/StatusBadge';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { SelectionActionBar } from '../../components/common/SelectionActionBar';
import { Pagination } from '../../components/ui/Pagination';
import { isUrgentReq } from '../../utils/jobRequestIntake';
import { PageHeader } from '../../components/common/PageHeader';
import { TableSkeleton, useDelayedLoading } from '../../components/common/Skeleton';
import { JobRequestReviewModal } from '../../components/admin/JobRequestReviewModal';
import { matchesTicketSearch } from '../../utils/requestTracking';
import { ListSearchField } from '../../components/common/ListSearchField';

export const JobRequests = ({ initialStatusTab = 'all', onBack, backLabel }) => {
  const {
    requisitions,
    archiveRequisition,
    unarchiveRequisition,
    users,
    focusedTicketRef,
    setFocusedTicketRef,
    ticketSearch: searchTerm,
    refreshRequisitions,
    isLoadingRequisitions
  } = useData();

  const showTableSkeleton = useDelayedLoading(Boolean(isLoadingRequisitions) && requisitions.length === 0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [localSearch, setLocalSearch] = useState('');
  const [sortMode, setSortMode] = useState('newest');

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      if (typeof refreshRequisitions === 'function') {
        await refreshRequisitions();
      }
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const normalizeStatusTab = (tab) => {
    if (tab === 'ongoing') return 'in-progress';
    if (tab === 'under_review') return 'under-review';
    return tab || 'all';
  };

  // Sync tab if parent passes or changes initialStatusTab
  useEffect(() => {
    if (initialStatusTab) {
      setActiveStatusTab(normalizeStatusTab(initialStatusTab));
    }
  }, [initialStatusTab]);

  // Deep link: a clicked notification stores its ticket ref here — open the
  // exact record, then clear so it never reopens.
  useEffect(() => {
    if (!focusedTicketRef) return;
    if (!requisitions || requisitions.length === 0) return;
    const refStr = String(focusedTicketRef || '').trim().toLowerCase();
    const found = (requisitions || []).find(r =>
      String(r.controlNo || '').toLowerCase() === refStr ||
      String(r.id || '').toLowerCase() === refStr ||
      String(r.ticket_no || '').toLowerCase() === refStr ||
      String(r.id_raw || '').toLowerCase() === refStr ||
      String(r.officialTrackingNo || '').toLowerCase() === refStr
    );
    if (found) {
      handleOpenDetail(found);
      setFocusedTicketRef(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedTicketRef, requisitions]);

  const [activeStatusTab, setActiveStatusTab] = useState(normalizeStatusTab(initialStatusTab));
  const [categoryFilter, setCategoryFilter] = useState(() => {
    try {
      const pendingCat = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('fixit_job_request_category') : null;
      if (pendingCat) {
        sessionStorage.removeItem('fixit_job_request_category');
        return pendingCat;
      }
    } catch { /* ignore */ }
    return 'all';
  });
  const [urgencyFilter, setUrgencyFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [sortKey, setSortKey] = useState(null);
  const [sortDir, setSortDir] = useState(1);
  const [selectedReq, setSelectedReq] = useState(null);
  const [dispatchMessage, setDispatchMessage] = useState('');
  const [undoBannerAction, setUndoBannerAction] = useState(null);

  // Bulk select-to-archive state
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [isBulkArchiveOpen, setIsBulkArchiveOpen] = useState(false);
  const [isBulkArchiving, setIsBulkArchiving] = useState(false);

  const toggleSelectId = (id) => {
    const key = String(id);
    setSelectedIds((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const exitSelectionMode = () => {
    setIsSelecting(false);
    setSelectedIds([]);
  };

  // Maintenance personnel list
  const technicians = (users || []).filter(u =>
    u.role === 'technician' ||
    u.role === 'maintenance' ||
    u.userType === 'maintenance'
  );

  // Dynamic availability and workload calculation for table display
  const getTechnicianWorkload = (tech) => {
    if (!tech) return null;
    const activeJobs = (requisitions || []).filter(r => {
      const isOngoing = r.status === 'Ongoing' || r.status === 'In Progress' || r.status === 'Approved';
      const matchesId = String(r.assignedTo || '') === String(tech.id || '');
      const matchesName = String(r.assignedTo || '').toLowerCase() === String(tech.name || '').toLowerCase();
      return isOngoing && (matchesId || matchesName);
    });
    const baseStatus = String(tech.availabilityStatus || 'available').toLowerCase();
    if (baseStatus === 'off_duty') {
      return { status: 'off_duty', label: 'Off Duty / On Leave', color: '#ef4444', bgColor: '#fee2e2', activeCount: activeJobs.length, isAvailable: false };
    }
    if (baseStatus === 'busy' || activeJobs.length >= 3) {
      return { status: 'busy', label: `Busy (${activeJobs.length} active ${activeJobs.length === 1 ? 'task' : 'tasks'})`, color: '#d97706', bgColor: '#fef3c7', activeCount: activeJobs.length, isAvailable: true };
    }
    if (activeJobs.length > 0) {
      return { status: 'available', label: `On Duty (${activeJobs.length} ongoing)`, color: '#059669', bgColor: '#ecfdf5', activeCount: activeJobs.length, isAvailable: true };
    }
    return { status: 'available', label: 'Available', color: '#10b981', bgColor: '#d1fae5', activeCount: 0, isAvailable: true };
  };

  // Priority sorting: High Risk -> Medium Risk -> Low Risk
  const priorityOrder = { 'High Risk': 1, 'Urgent': 1, 'High': 1, 'Medium Risk': 2, 'Medium': 2, 'Low Risk': 3, 'Low': 3 };

  // Status segmentation tabs with live counts
  const statusTabs = [
    { id: 'all', label: 'All Requests', count: requisitions.filter(r => !r.isArchived).length },
    { id: 'pending', label: 'Pending Review', count: requisitions.filter(r => !r.isArchived && (r.status === 'Pending' || r.status === 'Pending Supervisor Approval')).length, highlight: true },
    { id: 'under-review', label: 'Under Review', count: requisitions.filter(r => !r.isArchived && r.status === 'Under Review').length },
    { id: 'for-verification', label: 'For Verification', count: requisitions.filter(r => !r.isArchived && r.status === 'For Verification').length, highlight: true },
    { id: 'pending-final', label: 'Pending Final Approval', count: requisitions.filter(r => !r.isArchived && (r.status === 'Pending Final Approval' || r.status === 'Awaiting Signatures')).length },
    { id: 'approved', label: 'Ready to Assign', count: requisitions.filter(r => !r.isArchived && r.status === 'Approved').length, highlight: true },
    { id: 'in-progress', label: 'Ongoing Work', count: requisitions.filter(r => !r.isArchived && (r.status === 'In Progress' || r.status === 'Ongoing')).length },
    { id: 'on-hold', label: 'On Hold', count: requisitions.filter(r => !r.isArchived && r.status === 'On Hold').length },
    { id: 'returned', label: 'Returned', count: requisitions.filter(r => !r.isArchived && r.status === 'Returned').length },
    { id: 'completed', label: 'Completed', count: requisitions.filter(r => !r.isArchived && r.status === 'Completed').length },
  ];

  const filteredList = requisitions
    .filter(req => !req.isArchived) // Exclude archived tickets from all regular tabs
    .filter(req => {
      const matchesTab =
        activeStatusTab === 'all' ||
        (activeStatusTab === 'pending' && (req.status === 'Pending' || req.status === 'Pending Supervisor Approval')) ||
        ((activeStatusTab === 'under-review' || activeStatusTab === 'under_review') && req.status === 'Under Review') ||
        ((activeStatusTab === 'for-verification' || activeStatusTab === 'for_verification') && req.status === 'For Verification') ||
        (activeStatusTab === 'pending-final' && (req.status === 'Pending Final Approval' || req.status === 'Awaiting Signatures')) ||
        (activeStatusTab === 'approved' && req.status === 'Approved') ||
        ((activeStatusTab === 'in-progress' || activeStatusTab === 'ongoing') && (req.status === 'In Progress' || req.status === 'Ongoing')) ||
        (activeStatusTab === 'on-hold' && req.status === 'On Hold') ||
        (activeStatusTab === 'returned' && req.status === 'Returned') ||
        (activeStatusTab === 'completed' && req.status === 'Completed') ||
        (activeStatusTab === 'flagged' && (req.replacementFlag?.isFlagged || req.maintenanceFlag?.type));

      const matchesCategory = categoryFilter === 'all' || req.category === categoryFilter;
      const matchesUrgency = urgencyFilter === 'all' ||
        (urgencyFilter === 'High' && /high|urgent|emergency/i.test(String(req.urgency || ''))) ||
        (urgencyFilter === 'Medium' && (/medium/i.test(String(req.urgency || '')) || !req.urgency)) ||
        (urgencyFilter === 'Low' && /low/i.test(String(req.urgency || ''))) ||
        req.urgency === urgencyFilter;
      const s = String(localSearch || searchTerm || '').trim();
      const matchesSearch = matchesTicketSearch(req, s);

      return matchesTab && matchesCategory && matchesUrgency && matchesSearch;
    });

  // Reset to first page whenever the result set changes
  useEffect(() => { setPage(1); }, [searchTerm, localSearch, categoryFilter, urgencyFilter, activeStatusTab, pageSize, sortMode]);

  const sortValue = (req, key) => {
    if (key === 'tracking') return String(req.controlNo || req.id || '');
    if (key === 'urgency') return priorityOrder[req.urgency] || 5;
    if (key === 'status') return String(req.status || '');
    return '';
  };

  const toggleSort = (key) => {
    if (sortKey !== key) { setSortKey(key); setSortDir(1); }
    else if (sortDir === 1) { setSortDir(-1); }
    else { setSortKey(null); setSortDir(1); }
    setPage(1);
  };

  const sortedList = [...filteredList].sort((a, b) => {
    if (sortKey) {
      const vA = sortValue(a, sortKey);
      const vB = sortValue(b, sortKey);
      if (typeof vA === 'number') return (vA - vB) * sortDir;
      return String(vA).localeCompare(String(vB)) * sortDir;
    }

    if (sortMode === 'oldest') {
      const d = String(a.date || '').localeCompare(String(b.date || ''));
      if (d !== 0) return d;
      return String(a.controlNo || a.id || '').localeCompare(String(b.controlNo || b.id || ''));
    }

    if (sortMode === 'urgency') {
      const u = (priorityOrder[a.urgency] || 5) - (priorityOrder[b.urgency] || 5);
      if (u !== 0) return u;
      return String(b.date || '').localeCompare(String(a.date || ''));
    }

    if (sortMode === 'status') {
      const s = String(a.status || '').localeCompare(String(b.status || ''));
      if (s !== 0) return s;
      return String(b.date || '').localeCompare(String(a.date || ''));
    }

    // Default: 'newest' (Newest requests appear first at the top of the table)
    const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateCmp !== 0) return dateCmp;
    return String(b.controlNo || b.id || '').localeCompare(String(a.controlNo || a.id || ''));
  });

  const totalPages = Math.max(1, Math.ceil(sortedList.length / pageSize));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const pagedList = sortedList.slice((safePage - 1) * pageSize, safePage * pageSize);

  const sortArrow = (key) => (sortKey === key ? (sortDir === 1 ? ' ▲' : ' ▼') : '');

  const sortThStyle = { cursor: 'pointer', userSelect: 'none' };

  const handleOpenDetail = (req) => {
    setSelectedReq(req);
  };

  const hasActiveFilters =
    categoryFilter !== 'all' ||
    urgencyFilter !== 'all' ||
    activeStatusTab !== 'all' ||
    Boolean(localSearch.trim());

  const handleClearFilters = () => {
    setCategoryFilter('all');
    setUrgencyFilter('all');
    setActiveStatusTab('all');
    setLocalSearch('');
    setSortMode('newest');
    setSortKey(null);
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        breadcrumbs={['Operations', 'Job Requests']}
        title="Job Requests"
        description="Review, endorse, and assign facility requests"
        onBack={onBack}
        backLabel={backLabel}
        action={
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleManualRefresh}
              disabled={isRefreshing || isLoadingRequisitions}
              title="Refresh requests from database"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: '600' }}
            >
              <RefreshCw
                size={14}
                style={{
                  transition: 'transform 0.5s ease',
                  transform: isRefreshing ? 'rotate(360deg)' : 'none',
                  animation: isRefreshing ? 'spin 0.75s linear infinite' : 'none'
                }}
              />
              <span>{isRefreshing ? 'Refreshing…' : 'Refresh'}</span>
            </button>
          </div>
        }
      />

      {dispatchMessage && (
        <div
          role="status"
          className="animate-scale-in"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 16px',
            marginBottom: '20px',
            borderRadius: '10px',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#047857',
            fontSize: '13.5px',
            fontWeight: '600'
          }}
        >
          <CheckCircle size={18} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{dispatchMessage}</span>
          {undoBannerAction && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                const action = undoBannerAction;
                setUndoBannerAction(null);
                await action();
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                background: '#071746',
                color: '#ffffff',
                border: 'none',
                fontWeight: '700'
              }}
            >
              <RotateCcw size={13} aria-hidden="true" /> Undo
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss status message"
            onClick={() => { setDispatchMessage(''); setUndoBannerAction(null); }}
            style={{ background: 'none', border: 'none', color: '#047857', cursor: 'pointer', display: 'flex', padding: '2px' }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Unified Filters & Status Control Bar */}
      {(() => {
        const secondaryIds = ['on-hold', 'returned', 'completed'];
        const primaryTabs = statusTabs.filter((t) => !secondaryIds.includes(t.id));
        const secondaryTabs = statusTabs.filter((t) => secondaryIds.includes(t.id));

        return (
          <div
            className="filter-bar"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              padding: '12px 16px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '12px',
              marginBottom: '16px'
            }}
          >
            <div className="mobile-filter-stack" style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              {/* In-section search (the top Navbar no longer has a global search box) */}
              <ListSearchField
                value={localSearch}
                onChange={setLocalSearch}
                placeholder="Search tracking no., location, requester…"
                ariaLabel="Search job requests"
                style={{ flex: '1 1 220px', minWidth: '180px' }}
              />

              {/* Status filter */}
              <select
                aria-label="Filter by status"
                className="select-filter"
                value={activeStatusTab}
                onChange={(e) => setActiveStatusTab(e.target.value)}
                style={{ height: '38px', fontWeight: '600', color: 'var(--text-primary, #0f172a)' }}
              >
                <optgroup label="Workflow Queue">
                  {primaryTabs.map((tab) => (
                    <option key={tab.id} value={tab.id}>
                      {tab.label} ({tab.count})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Other Statuses">
                  {secondaryTabs.map((tab) => (
                    <option key={tab.id} value={tab.id}>
                      {tab.label} ({tab.count})
                    </option>
                  ))}
                </optgroup>
              </select>

              {/* Category filter */}
              <select
                aria-label="Filter by category"
                className="select-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                style={{ height: '38px' }}
              >
                <option value="all">All Categories</option>
                <option value="Drawing/Design">Drawing/Design</option>
                <option value="Physical Structures">Physical Structures</option>
                <option value="Electrical">Electrical</option>
                <option value="Mechanical">Mechanical</option>
                <option value="Water/Sanitary">Water/Sanitary</option>
                <option value="Air Conditioning">Air Conditioning</option>
              </select>

              {/* Risk Level filter */}
              <select
                aria-label="Filter by urgency"
                className="select-filter"
                value={urgencyFilter}
                onChange={(e) => setUrgencyFilter(e.target.value)}
                style={{ height: '38px' }}
              >
                <option value="all">All Urgency Levels</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleClearFilters}
                  style={{ height: '38px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <RotateCcw size={14} /> Clear
                </button>
              )}

              {!isSelecting && sortedList.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => { setIsSelecting(true); setSelectedIds([]); }}
                  style={{ height: '38px', display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: 'auto' }}
                >
                  <CheckSquare size={14} /> Select
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {isSelecting && (() => {
        const visibleKeys = pagedList.map((r) => String(r.id_raw ?? r.id));
        const allVisibleSelected = visibleKeys.length > 0 && visibleKeys.every((k) => selectedIds.includes(k));
        return (
          <SelectionActionBar
            selectedCount={selectedIds.length}
            totalVisible={visibleKeys.length}
            allVisibleSelected={allVisibleSelected}
            onToggleSelectAll={() => {
              if (allVisibleSelected) {
                setSelectedIds((prev) => prev.filter((k) => !visibleKeys.includes(k)));
              } else {
                setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleKeys])));
              }
            }}
            onAction={() => setIsBulkArchiveOpen(true)}
            onCancel={exitSelectionMode}
            actionLabel="Archive"
            actionVariant="archive"
            isBusy={isBulkArchiving}
          />
        );
      })()}

      {/* Requests Table */}
      <div className="content-card">
        {showTableSkeleton ? (
          <div style={{ padding: '16px' }}>
            <TableSkeleton rows={6} cols={7} />
          </div>
        ) : (
          <>
            <div className="table-responsive">
              <table className="data-table data-table-stacked job-requests-table">
                <thead>
                  <tr>
                    {isSelecting && <th scope="col" className="selection-checkbox-cell" aria-label="Select row" />}
                    <th scope="col" onClick={() => toggleSort('tracking')} style={sortThStyle} title="Sort by tracking number">TRACKING NUMBER &amp; DATE{sortArrow('tracking')}</th>
                    <th scope="col">ISSUE &amp; LOCATION</th>
                    <th scope="col">REQUESTER</th>
                    <th scope="col">CATEGORY</th>
                    <th scope="col" onClick={() => toggleSort('urgency')} style={sortThStyle} title="Sort by urgency">URGENCY{sortArrow('urgency')}</th>
                    <th scope="col" onClick={() => toggleSort('status')} style={sortThStyle} title="Sort by status">STATUS{sortArrow('status')}</th>
                    <th scope="col">ASSIGNED TECHNICIAN</th>
                    <th scope="col" style={{ textAlign: 'right' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedList.length === 0 ? (
                    <tr>
                      <td colSpan={isSelecting ? 9 : 8} style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>
                        No matching job requests found in this view.
                      </td>
                    </tr>
                  ) : (
                    pagedList.map(req => {
                      const isFlagged = req.replacementFlag?.isFlagged;
                      const isHighPriority = isUrgentReq(req);
                      const rowKey = String(req.id_raw ?? req.id);
                      const isChecked = selectedIds.includes(rowKey);

                      return (
                        <tr
                          key={req.id}
                          className={isChecked ? 'selection-row-selected' : undefined}
                          onClick={isSelecting ? () => toggleSelectId(rowKey) : undefined}
                          style={{
                            background: isHighPriority ? 'rgba(239, 68, 68, 0.05)' : 'inherit',
                            cursor: isSelecting ? 'pointer' : undefined
                          }}
                        >
                          {isSelecting && (
                            <td className="selection-checkbox-cell" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                className="selection-checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectId(rowKey)}
                                aria-label={`Select ${req.controlNo || req.ticket_no || req.id}`}
                              />
                            </td>
                          )}
                          <td data-label="Tracking Number" style={{ fontWeight: '700', color: '#001f9c', minWidth: '132px' }}>
                            <div style={{ fontSize: '13.5px', fontWeight: '800', whiteSpace: 'nowrap' }}>{req.officialTrackingNo || req.controlNo || req.ticket_no}</div>
                            {req.officialTrackingNo && req.ticket_no && req.officialTrackingNo !== req.ticket_no && (
                              <div style={{ fontSize: '11px', color: '#64748b', fontWeight: '600', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{req.ticket_no}</div>
                            )}
                            <div style={{ fontSize: '11.5px', color: '#475569', fontWeight: '500', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                              <Calendar size={12} color="#64748b" />
                              <span>{req.date ? new Date(req.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Recent'}</span>
                            </div>
                          </td>
                          <td data-label="Issue & Location" style={{ minWidth: '185px' }}>
                            {req.title && req.title !== req.category ? (
                              <>
                                <div style={{ fontWeight: '700', color: '#0f172a' }}>{req.title}</div>
                                <div style={{ fontSize: '12px', color: '#64748b' }}>{req.location}</div>
                              </>
                            ) : (
                              <div style={{ fontWeight: '600', color: '#0f172a', fontSize: '12.5px', lineHeight: 1.4 }}>{req.location}</div>
                            )}
                            {isFlagged && (
                              <div style={{
                                marginTop: '4px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#fef2f2',
                                border: '1px solid #fecaca',
                                color: '#b91c1c',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                fontSize: '11px',
                                fontWeight: '700'
                              }}>
                                <AlertTriangle size={11} />
                                Irreparable Item
                              </div>
                            )}
                            {req.maintenanceFlag?.type && (
                              <div style={{ marginTop: '4px', fontSize: '11px', fontWeight: '700', color: '#9f1239' }}>
                                Status Flag: {req.maintenanceFlag.type}
                                {req.maintenanceFlag.type === 'Cannot Complete' && req.maintenanceFlag.scheduledDate && (
                                  <div style={{ color: '#9a3412', fontWeight: '600' }}>
                                    Follow-up: {req.maintenanceFlag.scheduledWork} on {req.maintenanceFlag.scheduledDate} at {req.maintenanceFlag.scheduledTime}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td data-label="Requester">
                            <div style={{ fontSize: '13px', fontWeight: '600', color: '#0f172a' }}>{req.requestedBy}</div>
                            <div style={{ fontSize: '11px', color: '#64748b' }}>{req.department}</div>
                            <div style={{ fontSize: '10.5px', color: '#001f9c' }}>{req.idNumber}</div>
                          </td>
                          <td data-label="Category">
                            <CategoryPill category={req.category} />
                          </td>
                          <td data-label="Urgency">
                            <UrgencyBadge urgency={req.urgency} />
                          </td>
                          <td data-label="Status">
                            <StatusBadge status={req.status} />
                          </td>
                          <td data-label="Technician" style={{ fontSize: '12.5px', color: req.assignedTo ? '#1e293b' : '#94a3b8' }}>
                            {req.assignedTo ? (
                              (() => {
                                const assignedTech = (technicians || []).find(t =>
                                  String(t.id) === String(req.assignedTo) ||
                                  String(t.name || '').toLowerCase() === String(req.assignedTo || '').toLowerCase()
                                );
                                const workload = assignedTech ? getTechnicianWorkload(assignedTech) : null;
                                const displayName = assignedTech ? (assignedTech.name || `${assignedTech.firstName || ''} ${assignedTech.lastName || ''}`.trim()) : req.assignedTo;
                                return (
                                  <div>
                                    <div style={{ fontWeight: '600', color: '#0f172a' }}>{displayName}</div>
                                    {workload ? (
                                      <div style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        fontSize: '11px',
                                        fontWeight: '600',
                                        color: workload.color,
                                        marginTop: '2px'
                                      }}>
                                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: workload.color, flexShrink: 0 }} />
                                        <span>{workload.status === 'off_duty' ? 'Off Duty' : workload.label}</span>
                                      </div>
                                    ) : (
                                      <div style={{ fontSize: '11px', color: '#64748b' }}>Assigned Personnel</div>
                                    )}
                                  </div>
                                );
                              })()
                            ) : (
                              <span style={{ color: '#d97706', fontWeight: '600' }}>Pending Assignment</span>
                            )}
                          </td>
                          <td className="stacked-actions" data-label="Actions" style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                            <div className="table-actions">
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => handleOpenDetail(req)}
                                title={req.status === 'Completed' || req.status === 'Rejected' ? 'View request details' : 'View request & assign maintenance personnel'}
                              >
                                <Eye size={13} />
                                {req.status === 'Completed' || req.status === 'Rejected'
                                  ? 'View'
                                  : req.status === 'Approved'
                                    ? 'View & Assign'
                                    : 'Review'}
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
            <div style={{ padding: '14px 20px', borderTop: '1px solid #edf1f7', background: 'var(--bg-card, #ffffff)' }}>
              <Pagination
                page={safePage}
                totalPages={totalPages}
                onPageChange={setPage}
                pageSize={pageSize}
                onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
                total={sortedList.length}
                itemLabel="requests"
              />
            </div>
          </>
        )}
      </div>

      {/* Shared Review & Dispatch Modal */}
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
            if (restored) {
              setDispatchMessage(`${archivedRef} restored from archive.`);
            }
          });
        }}
      />

      {/* Bulk Archive confirmation */}
      <ConfirmDialog
        isOpen={isBulkArchiveOpen}
        onClose={() => !isBulkArchiving && setIsBulkArchiveOpen(false)}
        onConfirm={async () => {
          if (selectedIds.length === 0) return;
          setIsBulkArchiving(true);
          let archivedCount = 0;
          try {
            const idsToArchive = [...selectedIds];
            for (const id of idsToArchive) {
              const ok = await archiveRequisition(id, { skipUndo: true, silent: true });
              if (ok) archivedCount += 1;
            }
            if (archivedCount > 0) {
              setDispatchMessage(
                archivedCount === 1
                  ? '1 request moved to archive.'
                  : `${archivedCount} requests moved to archive.`
              );
              setUndoBannerAction(null);
            }
          } finally {
            setIsBulkArchiving(false);
            setIsBulkArchiveOpen(false);
            exitSelectionMode();
          }
        }}
        title={`Archive ${selectedIds.length === 1 ? 'Selected Ticket' : `${selectedIds.length} Selected Tickets`}?`}
        message={`Move ${selectedIds.length === 1 ? 'this selected request' : `these ${selectedIds.length} selected requests`} to the Archive Center? They will be hidden from live queues and kept in historical records.`}
        confirmText={isBulkArchiving ? 'Archiving…' : `Archive (${selectedIds.length})`}
        isDanger={false}
      />
    </div>
  );
};

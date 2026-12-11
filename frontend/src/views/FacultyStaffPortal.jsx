import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  Printer,
  Eye,
  Send,
  History,
  Download,
  X,
  Edit,
  Plus
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { StatusBadge, UrgencyBadge, CategoryPill } from '../components/common/StatusBadge';
import { matchesTicketSearch, getRequestTrackingStage } from '../utils/requestTracking';
import { Modal } from '../components/common/Modal';
import { RequestTrackingModal } from '../components/faculty/RequestTrackingModal';
import { JobRequestPrintSheet } from '../components/common/JobRequestPrintSheet';
import { PrintPortal } from '../components/common/PrintPortal';
import { PrintActionControls } from '../components/common/PrintActionControls';
import { CommunicationBox } from './CommunicationBox';
import {
  useRequestIntake,
  RequestIntake,
  RequestIntakePanel
} from '../components/common/RequestIntake';
import { LimitedTextArea } from '../components/common/LimitedTextArea';
import { PageHeader } from '../components/common/PageHeader';
import { Pagination } from '../components/ui/Pagination';
import { formatTicketDate } from '../components/common/TimeGreeting';
import { CATEGORY_OPTIONS } from '../utils/jobRequestIntake';
import { filterMyRequests } from '../utils/myRequests';
import { SupervisorDashboard } from './supervisor/SupervisorDashboard';
import { DashboardSkeleton, useDelayedLoading } from '../components/common/Skeleton';
import { ListSearchField } from '../components/common/ListSearchField';



/* Shared filter options. My Open Tickets and Request History render the SAME
   control set in the SAME order at the SAME size, so switching tabs does not
   move anything around. The only difference is the actions slot on the right.
   The category list is the shared one, so a category you can file is always a
   category you can filter by. */
const URGENCY_OPTIONS = ['High', 'Medium', 'Low'];

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'under-review', label: 'Under Review' },
  { value: 'for-verification', label: 'For Verification' },
  { value: 'pending-final-approval', label: 'Pending Final Approval' },
  { value: 'awaiting-signatures', label: 'Awaiting Signatures' },
  { value: 'approved', label: 'Approved' },
  { value: 'ongoing', label: 'Ongoing' },
  { value: 'on-hold', label: 'On Hold' },
  { value: 'returned', label: 'Returned for Revision' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Rejected' }
];

/* One horizontal filter row. `statusLabel` differs per tab because the two
   pages hold different sets of tickets; everything else is identical. */
const TicketFilterBar = ({
  category,
  onCategoryChange,
  urgency,
  onUrgencyChange,
  status,
  onStatusChange,
  statusLabel,
  onReset,
  isFiltered,
  search,
  onSearchChange,
  actions
}) => (
  <div className="ticket-filter-bar">
    <ListSearchField
      value={search}
      onChange={onSearchChange}
      placeholder="Search tracking no., subject, location…"
      ariaLabel="Search my requests"
      style={{ flex: '1 1 200px', maxWidth: '300px' }}
    />

    <select
      aria-label="Filter by category"
      className="form-select"
      value={category}
      onChange={(e) => onCategoryChange(e.target.value)}
    >
      <option value="all">All Categories</option>
      {CATEGORY_OPTIONS.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>

    <select
      aria-label="Filter by urgency"
      className="form-select"
      value={urgency}
      onChange={(e) => onUrgencyChange(e.target.value)}
    >
      <option value="all">All Risk Levels</option>
      {URGENCY_OPTIONS.map((u) => (
        <option key={u} value={u}>
          {u}
        </option>
      ))}
    </select>

    <select
      aria-label="Filter by status"
      className="form-select"
      value={status}
      onChange={(e) => onStatusChange(e.target.value)}
    >
      <option value="all">{statusLabel}</option>
      {STATUS_OPTIONS.map((s) => (
        <option key={s.value} value={s.value}>
          {s.label}
        </option>
      ))}
    </select>

    {isFiltered && (
      <button type="button" className="btn btn-secondary btn-sm" onClick={onReset}>
        <X size={13} /> Clear
      </button>
    )}

    <div className="ticket-filter-bar__actions">{actions}</div>
  </div>
);

export const FacultyStaffPortal = ({ activeTab = 'faculty-tickets', onTabChange, onBack, backLabel }) => {
  const { currentUser } = useAuth();
  const {
    requisitions,
    offices,
    ticketSearch: globalSearch,
    focusedTicketRef,
    setFocusedTicketRef,
    reviseRequisition,
    isLoadingRequisitions
  } = useData();
  const showSkeleton = useDelayedLoading(isLoadingRequisitions && (!requisitions || requisitions.length === 0));

  // In-section search (the top Navbar no longer owns a global search bar).
  const [localSearch, setLocalSearch] = useState('');
  const searchTerm = localSearch || globalSearch || '';

  const [selectedTicketDetail, setSelectedTicketDetail] = useState(null);
  const [revisionTarget, setRevisionTarget] = useState(null);
  const [selectedReqForPrint, setSelectedReqForPrint] = useState(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // Deep link: a clicked notification stores its ticket ref here — open the
  // exact request tracking modal, then clear so it never reopens.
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
      setSelectedTicketDetail(found);
      setFocusedTicketRef(null);
    }
  }, [focusedTicketRef, requisitions, setFocusedTicketRef]);

  /* The shared predicate — see utils/myRequests. This list and the Dashboard
     tile counts read from the same source, so they cannot drift apart. */
  const myTickets = useMemo(() => filterMyRequests(requisitions, currentUser), [requisitions, currentUser]);

  // Revision Form State
  const [revTitle, setRevTitle] = useState('');
  const [revCategory, setRevCategory] = useState('');
  const [revLocation, setRevLocation] = useState('');
  const [revUrgency, setRevUrgency] = useState('');
  const [revSupervisor, setRevSupervisor] = useState('');
  const [revDescription, setRevDescription] = useState('');
  const [revNotes, setRevNotes] = useState('');
  const [revPhotoUrl, setRevPhotoUrl] = useState('');
  const [revPhotoName, setRevPhotoName] = useState('');
  const [isSubmittingRevision, setIsSubmittingRevision] = useState(false);
  const [revError, setRevError] = useState('');

  useEffect(() => {
    if (revisionTarget) {
      setRevTitle(revisionTarget.title || '');
      setRevCategory(revisionTarget.category || 'Carpentry');
      setRevLocation(revisionTarget.location || '');
      const rawUrg = revisionTarget.urgency || '';
      const normUrg = /high/i.test(rawUrg) ? 'High' : (/low/i.test(rawUrg) ? 'Low' : 'Medium');
      setRevUrgency(normUrg);
      setRevSupervisor(revisionTarget.immediateSupervisor || '');
      setRevDescription(revisionTarget.description || '');
      setRevNotes('');
      setRevPhotoUrl(revisionTarget.photoUrl || '');
      setRevPhotoName(revisionTarget.photoName || '');
      setRevError('');
    }
  }, [revisionTarget]);

  const handleSubmitRevision = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (!revDescription.trim()) {
      setRevError('Please provide a detailed description of the work needed.');
      return;
    }
    setIsSubmittingRevision(true);
    setRevError('');
    try {
      await reviseRequisition(revisionTarget.id, {
        title: revTitle.trim() || revCategory,
        category: revCategory,
        location: revLocation.trim(),
        urgency: revUrgency,
        immediateSupervisor: revSupervisor.trim(),
        description: revDescription.trim(),
        revisionNotes: revNotes.trim(),
        photoUrl: revPhotoUrl || null,
        photoName: revPhotoName || null
      });
      setRevisionTarget(null);
    } catch (err) {
      setRevError(err?.message || 'Failed to submit revision. Please try again.');
    } finally {
      setIsSubmittingRevision(false);
    }
  };

  const [categoryFilter, setCategoryFilter] = useState('all');
  const [urgencyFilter, setUrgencyFilter] = useState(() => {
    try {
      const pendingUrg = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('fixit_faculty_urgency_filter') : null;
      if (pendingUrg) {
        sessionStorage.removeItem('fixit_faculty_urgency_filter');
        return pendingUrg;
      }
    } catch { /* ignore */ }
    return 'all';
  });
  const [statusFilter, setStatusFilter] = useState('all');
  // Request History opens on closed records by default (separate from My Open Tickets);
  // scope pills let the user switch between All, Active, and Completed on both tabs.
  const [historyScope, setHistoryScope] = useState('completed'); // 'all' | 'active' | 'completed'
  const [ticketsScope, setTicketsScope] = useState('auto'); // 'auto' | 'all' | 'active' | 'completed'
  const [tablePage, setTablePage] = useState(1);
  const tablePageSize = 5;

  // Reset table pagination whenever the tab or filters change
  useEffect(() => { setTablePage(1); }, [activeTab, searchTerm, categoryFilter, urgencyFilter, statusFilter, historyScope, ticketsScope]);

  const handleResetFilters = () => {
    setLocalSearch('');
    setCategoryFilter('all');
    setUrgencyFilter('all');
    setStatusFilter('all');
  };

  const isFiltered = Boolean(localSearch) || categoryFilter !== 'all' || urgencyFilter !== 'all' || statusFilter !== 'all';

  const paginate = (list) => {
    const totalPages = Math.max(1, Math.ceil(list.length / tablePageSize));
    const safe = Math.min(Math.max(tablePage, 1), totalPages);
    return { totalPages, safe, rows: list.slice((safe - 1) * tablePageSize, safe * tablePageSize) };
  };

  const selectedOffice = currentUser?.role === 'staff'
    ? (currentUser?.office || currentUser?.department || offices?.[0] || '')
    : (currentUser?.department || currentUser?.office || offices?.[0] || '');

  // The request-intake flow is the shared one — the same component, buttons and
  // record shape the PDAS Administration dashboard uses. Nothing about filing a
  // request may depend on which account is signed in.
  const intake = useRequestIntake({
    requester: {
      ...(currentUser || {}),
      name: currentUser?.name || '',
      email: currentUser?.email || '',
      role: currentUser?.role || 'faculty',
      department: currentUser?.department || '',
      office: currentUser?.office || '',
      phone: currentUser?.phone || '',
      idNumber: currentUser?.idNumber || ''
    },
    office: selectedOffice
  });

  // Deep link: a clicked notification stores its ticket ref here — open the
  // exact record in the details modal, then clear so it never reopens.
  useEffect(() => {
    if (!focusedTicketRef) return;
    if (!requisitions || requisitions.length === 0) return;
    const all = [...(requisitions || [])];
    const refStr = String(focusedTicketRef || '').trim().toLowerCase();
    const found = all.find(r =>
      String(r.controlNo || '').toLowerCase() === refStr ||
      String(r.id || '').toLowerCase() === refStr ||
      String(r.ticket_no || '').toLowerCase() === refStr ||
      String(r.id_raw || '').toLowerCase() === refStr ||
      String(r.officialTrackingNo || '').toLowerCase() === refStr
    );
    if (found) {
      const isCompleted = found.status === 'Completed' || found.status === 'completed';
      const isClosed = isCompleted || found.status === 'Rejected' || found.status === 'rejected';
      if (onTabChange) onTabChange(isClosed ? 'faculty-history' : 'faculty-tickets');
      setSelectedTicketDetail(found);
      setFocusedTicketRef(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedTicketRef, requisitions]);

  // Requisition Partitioning (newest first)
  const byDateDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || ''));
  const activeTickets = useMemo(() => myTickets.filter(r => r.status !== 'Completed' && r.status !== 'Rejected'), [myTickets]);
  const completedTickets = useMemo(() => myTickets.filter(r => r.status === 'Completed' || r.status === 'Rejected'), [myTickets]);

  // On My Requests: show open tickets when any exist (preserving open vs history separation),
  // automatically show all filed requests if the requester has only completed/rejected tickets
  // or explicitly chooses Completed/Rejected in the status filter or clicks a scope pill.
  const effectiveTicketsScope = useMemo(() => {
    if (statusFilter === 'completed' || statusFilter === 'rejected') return 'all';
    if (ticketsScope !== 'auto') return ticketsScope;
    return activeTickets.length > 0 ? 'active' : 'all';
  }, [statusFilter, ticketsScope, activeTickets.length]);

  const myRequestsSource = useMemo(() => {
    if (effectiveTicketsScope === 'active') return activeTickets;
    if (effectiveTicketsScope === 'completed') return completedTickets;
    return myTickets;
  }, [effectiveTicketsScope, activeTickets, completedTickets, myTickets]);

  const scopedTickets = useMemo(() => {
    if (historyScope === 'active') return activeTickets;
    if (historyScope === 'completed') return completedTickets;
    return myTickets;
  }, [historyScope, activeTickets, completedTickets, myTickets]);

  // Filtered My Requests Tickets
  const filteredActiveTickets = myRequestsSource.filter(req => {
    const matchesSearch = matchesTicketSearch(req, searchTerm);
    const matchesCategory = categoryFilter === 'all' || req.category === categoryFilter;
    const matchesUrgency = urgencyFilter === 'all' ||
      (urgencyFilter === 'High' && /high|urgent|emergency/i.test(String(req.urgency || ''))) ||
      (urgencyFilter === 'Medium' && (/medium/i.test(String(req.urgency || '')) || !req.urgency)) ||
      (urgencyFilter === 'Low' && /low/i.test(String(req.urgency || ''))) ||
      req.urgency === urgencyFilter;
    const slug = String(req.status || '').toLowerCase().replace(/\s+/g, '-');
    const matchesStatus =
      statusFilter === 'all' ||
      slug === statusFilter ||
      (statusFilter === 'pending' && (slug === 'pending' || slug === 'pending-supervisor-approval')) ||
      (statusFilter === 'pending-final-approval' && (req.status === 'Pending Final Approval' || req.status === 'Awaiting Signatures'));
    return matchesSearch && matchesCategory && matchesUrgency && matchesStatus;
  }).sort(byDateDesc);

  // Filtered History & Tracking Tickets (Scoped by All / Active / Completed)
  const filteredHistoryTickets = useMemo(() => {
    return scopedTickets.filter(req => {
      const matchesSearch = matchesTicketSearch(req, searchTerm);
      const matchesCategory = categoryFilter === 'all' || req.category === categoryFilter;
      const matchesUrgency = urgencyFilter === 'all' ||
        (urgencyFilter === 'High' && /high|urgent|emergency/i.test(String(req.urgency || ''))) ||
        (urgencyFilter === 'Medium' && (/medium/i.test(String(req.urgency || '')) || !req.urgency)) ||
        (urgencyFilter === 'Low' && /low/i.test(String(req.urgency || ''))) ||
        req.urgency === urgencyFilter;
      const slug = String(req.status || '').toLowerCase().replace(/\s+/g, '-');
      const matchesStatus =
        statusFilter === 'all' ||
        slug === statusFilter ||
        (statusFilter === 'pending' && (slug === 'pending' || slug === 'pending-supervisor-approval')) ||
        (statusFilter === 'pending-final-approval' && (req.status === 'Pending Final Approval' || req.status === 'Awaiting Signatures'));
      return matchesSearch && matchesCategory && matchesUrgency && matchesStatus;
    }).sort(byDateDesc);
  }, [scopedTickets, searchTerm, categoryFilter, urgencyFilter, statusFilter]);

  const pagedActive = paginate(filteredActiveTickets);
  const pagedHistory = paginate(filteredHistoryTickets);

  /* My Open Tickets lists active work; Request History lists closed records.
     Both tabs reuse the same filter bar, search and status vocabulary. */
  const isHistoryTab = activeTab === 'faculty-history';
  const visibleTickets = isHistoryTab ? filteredHistoryTickets : filteredActiveTickets;
  const visiblePage = isHistoryTab ? pagedHistory : pagedActive;

  // Export the rows currently listed to CSV, so the download always matches
  // what the filters and search are showing.
  const handleExportCSV = () => {
    if (filteredHistoryTickets.length === 0) return;
    const headers = ['Tracking No', 'Title', 'Location', 'Category', 'Urgency', 'Status', 'Date Filed', 'Serviced By'];
    const rows = filteredHistoryTickets.map(req => [
      `"${req.controlNo || req.id}"`,
      `"${(req.title || req.description || '').replace(/"/g, '""')}"`,
      `"${req.location}"`,
      `"${req.category}"`,
      `"${req.urgency}"`,
      `"${req.status}"`,
      `"${req.date}"`,
      `"${req.assignedTo || 'PDAS Team'}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `ISATU_Request_History_${currentUser?.idNumber || 'Report'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (activeTab === 'supervisor-approvals' || activeTab === 'supervisor') {
    return <SupervisorDashboard />;
  }

  if (activeTab === 'faculty-messages') {
    return <CommunicationBox />;
  }

  if (showSkeleton) {
    return <div style={{ paddingTop: '16px' }}><DashboardSkeleton /></div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingTop: '16px', fontFamily: "'Inter', Verdana, Geneva, Tahoma, sans-serif" }}>

      {/* Page Header. The Scan QR / New Request pair belongs to the Dashboard
          only — the same two buttons were repeated on every list page below. */}
      <PageHeader
        breadcrumbs={['Requests', activeTab === 'faculty-history' ? 'Request History' : activeTab === 'faculty-tickets' || activeTab === 'my-tickets' ? 'My Requests' : 'Submit Request']}
        title={activeTab === 'faculty-history' ? 'Request History' : activeTab === 'faculty-tickets' || activeTab === 'my-tickets' ? 'My Requests' : 'Submit Request'}
        onBack={onBack}
        backLabel={backLabel}
      />

      {/* Summary KPI cards live on the Dashboard tab only (faculty-dashboard). */}

      {/* TAB 1: FILE A REQUEST — the shared intake flow */}
      {(activeTab === 'faculty-submit' || activeTab === 'faculty-urgent' || activeTab === 'submit') && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '24px', alignItems: 'start' }}>
          <div className="content-card" style={{ padding: '28px' }}>
            <RequestIntakePanel
              intake={intake}
              requesterName={currentUser?.name}
              department={currentUser?.department || selectedOffice}
              onTrack={() => { if (onTabChange) onTabChange('faculty-tickets'); }}
            />
          </div>
        </div>
      )}


      {/* UNIFIED REQUEST HISTORY & LIVE TRACKING TAB */}
      {(activeTab === 'faculty-history' || activeTab === 'faculty-tickets' || activeTab === 'my-tickets') && (
        <div className="content-card" style={{ paddingTop: '20px' }}>

          {/* Scope Selection Pills (both My Requests and Request History) */}
          {(() => {
            const currentScope = isHistoryTab ? historyScope : effectiveTicketsScope;
            const setScope = isHistoryTab ? setHistoryScope : setTicketsScope;
            return (
              <div
                className="faculty-scope-row"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 24px 16px 24px',
                  borderBottom: '1px solid #e2e8f0',
                  marginBottom: '16px',
                  flexWrap: 'wrap',
                  gap: '12px'
                }}
              >
                <div className="faculty-scope-pills" style={{ display: 'inline-flex', background: 'var(--bg-sunken)', padding: '3px', borderRadius: '10px', gap: '4px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setScope('all')}
                    style={{
                      padding: '7px 16px',
                      borderRadius: '8px',
                      border: 'none',
                      fontSize: '13px',
                      fontWeight: currentScope === 'all' ? '700' : '500',
                      color: currentScope === 'all' ? '#ffffff' : '#475569',
                      background: currentScope === 'all' ? '#071746' : 'transparent',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <span>All Requests</span>
                    <span style={{
                      fontSize: '11px',
                      background: currentScope === 'all' ? 'rgba(255,255,255,0.25)' : '#e2e8f0',
                      color: currentScope === 'all' ? '#ffffff' : '#475569',
                      padding: '1px 6px',
                      borderRadius: '10px',
                      fontWeight: '700'
                    }}>
                      {myTickets.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope('active')}
                    style={{
                      padding: '7px 16px',
                      borderRadius: '8px',
                      border: 'none',
                      fontSize: '13px',
                      fontWeight: currentScope === 'active' ? '700' : '500',
                      color: currentScope === 'active' ? '#ffffff' : '#475569',
                      background: currentScope === 'active' ? '#071746' : 'transparent',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <span>Active &amp; Tracking</span>
                    <span style={{
                      fontSize: '11px',
                      background: currentScope === 'active' ? 'rgba(255,255,255,0.25)' : '#e2e8f0',
                      color: currentScope === 'active' ? '#ffffff' : '#475569',
                      padding: '1px 6px',
                      borderRadius: '10px',
                      fontWeight: '700'
                    }}>
                      {activeTickets.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope('completed')}
                    style={{
                      padding: '7px 16px',
                      borderRadius: '8px',
                      border: 'none',
                      fontSize: '13px',
                      fontWeight: currentScope === 'completed' ? '700' : '500',
                      color: currentScope === 'completed' ? '#ffffff' : '#475569',
                      background: currentScope === 'completed' ? '#071746' : 'transparent',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <span>Completed</span>
                    <span style={{
                      fontSize: '11px',
                      background: currentScope === 'completed' ? 'rgba(255,255,255,0.25)' : '#e2e8f0',
                      color: currentScope === 'completed' ? '#ffffff' : '#475569',
                      padding: '1px 6px',
                      borderRadius: '10px',
                      fontWeight: '700'
                    }}>
                      {completedTickets.length}
                    </span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Filter Bar */}
          <TicketFilterBar
            category={categoryFilter}
            onCategoryChange={setCategoryFilter}
            urgency={urgencyFilter}
            onUrgencyChange={setUrgencyFilter}
            status={statusFilter}
            onStatusChange={setStatusFilter}
            statusLabel="All Statuses"
            onReset={handleResetFilters}
            isFiltered={isFiltered}
            search={localSearch}
            onSearchChange={setLocalSearch}
            actions={
              <>
                <span className="ticket-filter-bar__result">
                  {visibleTickets.length} {isHistoryTab || effectiveTicketsScope !== 'active'
                    ? `record${visibleTickets.length === 1 ? '' : 's'}`
                    : 'open'}
                </span>
                {isHistoryTab && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleExportCSV}
                    disabled={filteredHistoryTickets.length === 0}
                    title="Export the records currently listed to CSV"
                  >
                    <Download size={14} /> Export CSV
                  </button>
                )}
              </>
            }
          />

          <div className="table-responsive req-desktop-table">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">TRACKING NO</th>
                  <th scope="col">SUBJECT &amp; LOCATION</th>
                  <th scope="col">CATEGORY</th>
                  <th scope="col">URGENCY</th>
                  <th scope="col">CURRENT STATUS</th>
                  <th scope="col">DATE FILED</th>
                  <th scope="col">ASSIGNED TECH</th>
                  <th scope="col" style={{ textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {visibleTickets.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '48px 16px', color: '#94a3b8' }}>
                      <History size={36} style={{ margin: '0 auto 10px auto', opacity: 0.35, color: '#001f9c' }} />
                      <div style={{ fontSize: '15px', fontWeight: '700', color: '#1e293b' }}>
                        {myTickets.length === 0 ? 'No maintenance requests filed yet' : 'No requests match your current filters'}
                      </div>
                      <div style={{ fontSize: '13px', color: '#64748b', marginTop: '6px', maxWidth: '420px', marginInline: 'auto' }}>
                        {myTickets.length === 0 ? (
                          'Submit a request or scan a room QR code to start tracking repairs here.'
                        ) : (
                          'Clear or adjust your filters to see matching requests.'
                        )}
                      </div>
                      {myTickets.length === 0 ? (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => intake.openStandard({ autoScan: false })}
                          style={{ marginTop: '16px' }}
                        >
                          <Plus size={14} /> File a Request Now
                        </button>
                      ) : isFiltered ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={handleResetFilters}
                          style={{ marginTop: '14px' }}
                        >
                          Clear Filters
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ) : (
                  visiblePage.rows.map(req => {
                    const stageNote = getRequestTrackingStage(req).note;
                    const showStageNote = Boolean(
                      stageNote && stageNote.trim().toLowerCase() !== String(req.status || '').trim().toLowerCase()
                    );
                    return (
                      <tr
                        key={req.id}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setSelectedTicketDetail(req)}
                      >
                        <td style={{ fontWeight: '700', color: '#001f9c', whiteSpace: 'nowrap' }}>
                          {req.controlNo || req.ticket_no || req.id}
                        </td>
                        <td>
                          <div style={{ fontWeight: '700', color: '#0f172a' }}>{req.title}</div>
                          <div style={{ fontSize: '12px', color: '#64748b' }}>{req.location}</div>
                          {req.status === 'Returned' && (
                            <div style={{
                              marginTop: '4px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              background: '#fffbeb',
                              border: '1px solid #fde68a',
                              color: '#b45309',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: '700'
                            }}>
                              <AlertTriangle size={11} /> Returned for Revision
                            </div>
                          )}
                          {req.replacementFlag?.isFlagged && (
                            <div style={{
                              marginTop: '4px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              background: '#fef2f2',
                              border: '1px solid #fecaca',
                              color: '#b91c1c',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: '700'
                            }}>
                              <AlertTriangle size={11} /> Irreparable Item Flagged
                            </div>
                          )}
                        </td>
                        <td>
                          <CategoryPill category={req.category} />
                        </td>
                        <td>
                          <UrgencyBadge urgency={req.urgency} />
                        </td>
                        <td>
                          <StatusBadge status={req.status} />
                          {showStageNote && (
                            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '3px' }}>
                              {stageNote}
                            </div>
                          )}
                        </td>
                        <td style={{ fontSize: '12.5px', color: '#64748b', whiteSpace: 'nowrap' }}>
                          {formatTicketDate(req.date)}
                        </td>
                        <td style={{ fontSize: '12.5px', color: req.assignedTo ? '#0f172a' : '#94a3b8' }}>
                          {req.assignedTo || 'Pending Assignment'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '6px' }} onClick={e => e.stopPropagation()}>
                            {req.status === 'Returned' && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => setRevisionTarget(req)}
                                style={{
                                  background: '#f59e0b',
                                  color: '#ffffff',
                                  border: 'none',
                                  fontWeight: '700',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '5px 9px',
                                  borderRadius: '6px',
                                  cursor: 'pointer'
                                }}
                                title="Edit and resubmit this returned request"
                              >
                                <Edit size={13} />
                                Revise
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setSelectedTicketDetail(req)}
                              title="Track progress and view lifecycle stepper"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                            >
                              <Eye size={13} /> {req.status === 'Completed' || req.status === 'Rejected' ? 'View' : 'Track'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => { setSelectedReqForPrint(req); setIsPrintModalOpen(true); }}
                              title="Print official job request form"
                            >
                              <Printer size={13} /> Print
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

          {/* Mobile Card View (<= 768px) — zero horizontal scroll */}
          <div className="req-mobile-cards">
            {visibleTickets.length === 0 ? (
              <div className="req-mobile-empty">
                <History size={32} style={{ margin: '0 auto 8px auto', opacity: 0.35, color: '#001f9c' }} />
                <div style={{ fontSize: '14.5px', fontWeight: '700', color: '#1e293b' }}>
                  {myTickets.length === 0 ? 'No maintenance requests filed yet' : 'No requests match your current filters'}
                </div>
                <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '4px' }}>
                  {myTickets.length === 0
                    ? 'Submit a request or scan a room QR code to start tracking repairs here.'
                    : 'Clear or adjust your filters to see matching requests.'}
                </div>
                {myTickets.length === 0 ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => intake.openStandard({ autoScan: false })}
                    style={{ marginTop: '12px' }}
                  >
                    <Plus size={14} /> File a Request Now
                  </button>
                ) : isFiltered ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleResetFilters}
                    style={{ marginTop: '12px' }}
                  >
                    Clear Filters
                  </button>
                ) : null}
              </div>
            ) : (
              visiblePage.rows.map(req => {
                const actionLabel = req.status === 'Completed' || req.status === 'Rejected' ? 'View' : 'Track';
                const stageNote = getRequestTrackingStage(req).note;
                const showStageNote = Boolean(
                  stageNote && stageNote.trim().toLowerCase() !== String(req.status || '').trim().toLowerCase()
                );
                return (
                  <article
                    key={`mobile-${req.id}`}
                    className="req-mobile-card"
                    onClick={() => setSelectedTicketDetail(req)}
                  >
                    <div className="req-mobile-card__head">
                      <span className="req-mobile-card__tracking">
                        {req.controlNo || req.ticket_no || req.id}
                      </span>
                      <StatusBadge status={req.status} />
                    </div>

                    <div className="req-mobile-card__body">
                      <div className="req-mobile-card__title">{req.title}</div>
                      <div className="req-mobile-card__location">{req.location}</div>
                      {showStageNote && (
                        <div className="req-mobile-card__stage">{stageNote}</div>
                      )}
                      {(req.status === 'Returned' || req.replacementFlag?.isFlagged) && (
                        <div className="req-mobile-card__flags">
                          {req.status === 'Returned' && (
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              background: '#fffbeb',
                              border: '1px solid #fde68a',
                              color: '#b45309',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: '700'
                            }}>
                              <AlertTriangle size={11} /> Returned for Revision
                            </span>
                          )}
                          {req.replacementFlag?.isFlagged && (
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              background: '#fef2f2',
                              border: '1px solid #fecaca',
                              color: '#b91c1c',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              fontSize: '11px',
                              fontWeight: '700'
                            }}>
                              <AlertTriangle size={11} /> Irreparable Item Flagged
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="req-mobile-card__meta">
                      <div className="req-mobile-card__meta-item">
                        <span className="req-mobile-card__meta-label">Category</span>
                        <CategoryPill category={req.category} />
                      </div>
                      <div className="req-mobile-card__meta-item">
                        <span className="req-mobile-card__meta-label">Urgency</span>
                        <UrgencyBadge urgency={req.urgency} />
                      </div>
                      <div className="req-mobile-card__meta-item">
                        <span className="req-mobile-card__meta-label">Date Filed</span>
                        <span className="req-mobile-card__meta-value">{formatTicketDate(req.date)}</span>
                      </div>
                      <div className="req-mobile-card__meta-item">
                        <span className="req-mobile-card__meta-label">Assigned Tech</span>
                        <span className="req-mobile-card__meta-value" style={{ color: req.assignedTo ? '#0f172a' : '#94a3b8' }}>
                          {req.assignedTo || 'Pending Assignment'}
                        </span>
                      </div>
                    </div>

                    <div className="req-mobile-card__actions" onClick={e => e.stopPropagation()}>
                      {req.status === 'Returned' && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setRevisionTarget(req)}
                          style={{
                            background: '#f59e0b',
                            color: '#ffffff',
                            border: 'none',
                            fontWeight: '700',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '4px',
                            borderRadius: '8px',
                            cursor: 'pointer'
                          }}
                        >
                          <Edit size={13} /> Revise
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setSelectedTicketDetail(req)}
                      >
                        <Eye size={13} /> {actionLabel}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => { setSelectedReqForPrint(req); setIsPrintModalOpen(true); }}
                      >
                        <Printer size={13} /> Print
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>

          <div className="faculty-pagination-wrap" style={{ padding: '14px 24px', borderTop: '1px solid #edf1f7', background: 'var(--bg-card, #ffffff)' }}>
            <Pagination
              page={visiblePage.safe}
              totalPages={visiblePage.totalPages}
              onPageChange={setTablePage}
              pageSize={tablePageSize}
              total={visibleTickets.length}
              itemLabel={isHistoryTab ? 'records' : 'open requests'}
            />
          </div>
        </div>
      )}

      {/* Interactive Ticket Details & Progress Stepper Modal */}
      <RequestTrackingModal
        request={selectedTicketDetail}
        onClose={() => setSelectedTicketDetail(null)}
        onRevise={(target) => {
          setSelectedTicketDetail(null);
          setRevisionTarget(target);
        }}
        onPrint={(target) => {
          setSelectedReqForPrint(target);
          setIsPrintModalOpen(true);
        }}
      />

      {/* The shared intake dialogs: standard overlay, urgent fast path, print sheet. */}
      <RequestIntake intake={intake} />


      {/* Requester Revision & Resubmission Modal */}
      <Modal
        isOpen={Boolean(revisionTarget)}
        onClose={() => { if (!isSubmittingRevision) setRevisionTarget(null); }}
        title={`Revise Request: ${revisionTarget?.controlNo || revisionTarget?.id || ''}`}
        maxWidth="680px"
        footer={
          <div className="form-actions-bar" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setRevisionTarget(null)}
              disabled={isSubmittingRevision}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSubmitRevision}
              disabled={isSubmittingRevision || !revDescription.trim()}
              style={{
                background: '#d97706',
                borderColor: '#d97706',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Send size={14} />
              {isSubmittingRevision ? 'Submitting Revision...' : 'Submit Revision & Resend'}
            </button>
          </div>
        }
      >
        {revisionTarget && (
          <form onSubmit={handleSubmitRevision} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Return Remarks Alert */}
            <div style={{
              background: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '10px',
              padding: '14px 16px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#b45309', fontWeight: '800', fontSize: '13.5px', marginBottom: '6px' }}>
                <AlertTriangle size={18} />
                Revision Requested by {revisionTarget.rejectionStage === 'supervisor' ? 'Immediate Supervisor' : 'PDAS Administration'}
              </div>
              <div style={{ fontSize: '13px', color: '#92400e', lineHeight: 1.5, background: '#fef3c7', padding: '10px 12px', borderRadius: '8px' }}>
                <strong>Reviewer Instructions:</strong> {revisionTarget.rejectionRemarks || revisionTarget.supervisorRemarks || revisionTarget.adminRemarks || 'Please review and update the problem scope and specifications.'}
              </div>
            </div>

            {revError && (
              <div style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '8px',
                padding: '10px 14px',
                color: '#b91c1c',
                fontSize: '13px'
              }}>
                {revError}
              </div>
            )}

            {/* Grid: Subject & Category */}
            <div className="form-grid-2-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  Request Subject / Title *
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={revTitle}
                  onChange={(e) => setRevTitle(e.target.value)}
                  placeholder="e.g. Leaking Aircon Unit"
                  required
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  Work Category *
                </label>
                <select
                  className="form-select"
                  value={revCategory}
                  onChange={(e) => setRevCategory(e.target.value)}
                  style={{ width: '100%' }}
                >
                  {CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Grid: Location & Risk Level */}
            <div className="form-grid-2-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  Facility Location *
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={revLocation}
                  onChange={(e) => setRevLocation(e.target.value)}
                  placeholder="e.g. CEA Building - Room 204"
                  required
                  style={{ width: '100%' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  Urgency Level *
                </label>
                <select
                  className="form-select"
                  value={revUrgency}
                  onChange={(e) => setRevUrgency(e.target.value)}
                  style={{ width: '100%' }}
                >
                  {URGENCY_OPTIONS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Immediate Supervisor */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                Immediate Supervisor *
              </label>
              <div className="jr-supervisor-wrap">
                <input
                  type="text"
                  className="form-input"
                  value={revSupervisor || currentUser?.assignedSupervisor || currentUser?.supervisorName || ''}
                  disabled
                  style={{ width: '100%', background: 'var(--bg-sunken)', color: '#0f172a', fontWeight: '600', cursor: 'default' }}
                />
                <span className="jr-supervisor-badge">
                  ✓ Assigned Supervisor
                </span>
              </div>
            </div>

            {/* Problem Description with Word Count */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                Updated Problem Scope &amp; Details *
              </label>
              <LimitedTextArea
                value={revDescription}
                onChange={(val) => setRevDescription(val)}
                placeholder="Provide detailed description of the maintenance or repair needed..."
                maxWords={300}
                rows={4}
              />
            </div>

            {/* Explanation of changes */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                Revision Note (What was changed/clarified)
              </label>
              <input
                type="text"
                className="form-input"
                value={revNotes}
                onChange={(e) => setRevNotes(e.target.value)}
                placeholder="e.g. Clarified the exact room number and unit serial number."
                style={{ width: '100%' }}
              />
            </div>

            {/* Photo Attachment preview/upload */}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '700', color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                Photo Attachment (Optional)
              </label>
              {revPhotoUrl ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--bg-sunken)', padding: '10px 14px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <img
                    src={revPhotoUrl}
                    alt="Preview"
                    style={{ width: '64px', height: '64px', objectFit: 'cover', borderRadius: '6px' }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '12.5px', fontWeight: '600', color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {revPhotoName || 'Attached Photo'}
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => { setRevPhotoUrl(''); setRevPhotoName(''); }}
                      style={{ marginTop: '4px', fontSize: '11px', padding: '2px 8px' }}
                    >
                      Remove / Replace
                    </button>
                  </div>
                </div>
              ) : (
                <input
                  type="file"
                  accept="image/*"
                  className="form-input"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      setRevPhotoUrl(reader.result);
                      setRevPhotoName(file.name);
                    };
                    reader.readAsDataURL(file);
                  }}
                  style={{ width: '100%' }}
                />
              )}
            </div>
          </form>
        )}
      </Modal>


      {/* Official QF-PDAS-DC-01 Print Slip Modal */}
      {isPrintModalOpen && selectedReqForPrint && (
        <Modal
          isOpen={isPrintModalOpen}
          onClose={() => { setIsPrintModalOpen(false); setSelectedReqForPrint(null); }}
          title={`Official Job Request Slip (QF-PDAS-DC-01) — ${selectedReqForPrint.controlNo || selectedReqForPrint.id}`}
          maxWidth="920px"
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '10px' }}>
              <span style={{ fontSize: '12px', color: '#64748b' }}>
                ISAT U Dumangas Quality Management System (ISO 9001:2015 Compliant)
              </span>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => { setIsPrintModalOpen(false); setSelectedReqForPrint(null); }}
                >
                  Close
                </button>
                <PrintActionControls
                  title={`QF-PDAS-DC-01 — ${selectedReqForPrint?.controlNo || selectedReqForPrint?.id || 'Job Request'}`}
                  filename={`QF-PDAS-DC-01_${selectedReqForPrint?.controlNo || selectedReqForPrint?.id || 'JobRequest'}.pdf`}
                />
              </div>
            </div>
          }
        >
          <div style={{ padding: '8px' }}>
            <JobRequestPrintSheet req={selectedReqForPrint} />
          </div>
        </Modal>
      )}

      {/* Print-only official form rendered next to <body> for a clean sheet */}
      {selectedReqForPrint && (
        <PrintPortal active={isPrintModalOpen}>
          <JobRequestPrintSheet req={selectedReqForPrint} />
        </PrintPortal>
      )}
    </div>
  );
};

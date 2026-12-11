import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Wrench } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { PageHeader } from '../../components/common/PageHeader';
import { SkeletonList, useDelayedLoading } from '../../components/common/Skeleton';
import { WorkQueueToolbar } from '../../components/maintenance/WorkQueueToolbar';
import { WorkOrderCard } from '../../components/maintenance/WorkOrderCard';
import { WorkOrderDialogs } from '../../components/maintenance/WorkOrderDialogs';
import { Pagination } from '../../components/ui/Pagination';
import {
  QUEUE_VIEWS,
  LEGACY_TAB_VIEW,
  buildMyQueue,
  buildAssigneeOptions,
  compareBySort,
  toStatusSlug
} from '../../components/maintenance/queueConfig';

const DEFAULT_FILTERS = {
  search: '',
  category: 'all',
  urgency: 'all',
  status: 'all',
  assignee: 'all',
  sort: 'priority'
};

const EMPTY_FLAG_FORM = {
  reason: '',
  itemSpecs: '',
  scheduledWork: '',
  scheduledDate: '',
  scheduledTime: ''
};

/* ==========================================================================
   Maintenance Work Queue
   One page replaces the former "Assigned Requests", "Urgent Queue" and
   "Completed Work Logs" screens. The queue cards at the top are the saved
   views, the toolbar underneath holds every filter on a single horizontal
   row, and one shared card list renders whichever view is selected.
   ========================================================================== */
export const WorkQueue = ({ activeTab = 'tech-tasks', onTabChange, initialView, onBack, backLabel }) => {
  const { currentUser } = useAuth();
  const isHistoryView = activeTab === 'tech-history';

  const {
    requisitions,
    isLoadingRequisitions,
    updateRequisitionStatus,
    updateRequisitionForm,
    fetchRequisitionDetail,
    respondToAssignment,
    verifyJobRequest,
    raiseMaintenanceFlag,
    raiseReplacementFlag,
    evaluations,
    focusedTicketRef,
    setFocusedTicketRef,
    ticketSearch,
    setTicketSearch
  } = useData();

  const technicianName = currentUser?.name || 'Maintenance Personnel';

  /* ---- View (saved queue) state, with legacy tab ids mapped in ---- */
  const [viewId, setViewId] = useState(() => (isHistoryView ? 'completed' : initialView || LEGACY_TAB_VIEW[activeTab] || 'all'));

  useEffect(() => {
    if (isHistoryView) {
      setViewId('completed');
      return;
    }
    if (initialView) {
      setViewId(initialView);
      return;
    }
    const legacyView = LEGACY_TAB_VIEW[activeTab];
    if (legacyView) {
      setViewId(legacyView);
      if (activeTab === 'tech-emergency') {
        onTabChange?.('tech-tasks');
      }
    }
  }, [activeTab, initialView, isHistoryView, onTabChange]);

  /* ---- Filters (search is shared with the global navbar search) ---- */
  const [localSearch, setLocalSearch] = useState(DEFAULT_FILTERS.search);
  const [categoryFilter, setCategoryFilter] = useState(() => {
    try {
      const pendingCat = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('fixit_work_queue_category') : null;
      if (pendingCat) {
        sessionStorage.removeItem('fixit_work_queue_category');
        return pendingCat;
      }
    } catch { /* ignore */ }
    return DEFAULT_FILTERS.category;
  });
  const [urgencyFilter, setUrgencyFilter] = useState(DEFAULT_FILTERS.urgency);
  const [statusFilter, setStatusFilter] = useState(DEFAULT_FILTERS.status);
  const [assigneeFilter, setAssigneeFilter] = useState(DEFAULT_FILTERS.assignee);
  const [sortOrder, setSortOrder] = useState(DEFAULT_FILTERS.sort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const handleViewChange = (nextView) => {
    setViewId(nextView);
    setActionMessage('');
    // The saved views overlap the status filter — keep the two in sync so the
    // toolbar can never contradict the view the technician is looking at.
    if (nextView === 'completed') {
      setStatusFilter('completed');
      setSortOrder('newest'); // History tab defaults to most-recent-first
    } else if (nextView === 'in-progress') {
      setStatusFilter('ongoing');
    } else {
      if (statusFilter === 'completed' || statusFilter === 'ongoing') setStatusFilter('all');
    }
  };

  // The navbar search box and this toolbar are the same field — one query,
  // two entry points, so results can never disagree.
  const searchTerm = localSearch || ticketSearch || '';
  const handleSearchChange = (value) => {
    setLocalSearch(value);
    setTicketSearch(value);
  };

  const handleResetFilters = () => {
    setLocalSearch('');
    setTicketSearch('');
    setCategoryFilter('all');
    setUrgencyFilter('all');
    setStatusFilter('all');
    setAssigneeFilter('all');
    setSortOrder(DEFAULT_FILTERS.sort);
  };

  /* ---- Dialog + form state ---- */
  const [dialog, setDialog] = useState(null);
  const [activeTask, setActiveTask] = useState(null);
  const [actionMessage, setActionMessage] = useState('');

  // Deep link: a clicked notification stores its ticket ref here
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
      setActiveTask(found);
      setDialog('detail');
      setFocusedTicketRef(null);
    }
  }, [focusedTicketRef, requisitions, setFocusedTicketRef]);

  const [targetStatus, setTargetStatus] = useState('Ongoing');
  const [technicianNotes, setTechnicianNotes] = useState('');
  const [materialsUsed, setMaterialsUsed] = useState('');
  const [completionPhoto, setCompletionPhoto] = useState(null);

  const [flagType, setFlagType] = useState('Replacement');
  const [flagForm, setFlagForm] = useState(EMPTY_FLAG_FORM);

  // Simple assignment confirmation dialog (Yes to accept / No -> remarks to decline & return to Admin)
  const [confirmTask, setConfirmTask] = useState(null);
  const [confirmStep, setConfirmStep] = useState('ask'); // 'ask' | 'decline'
  const [declineRemarks, setDeclineRemarks] = useState('');
  const [declineError, setDeclineError] = useState('');
  const [acceptError, setAcceptError] = useState('');
  const [confirmBusy, setConfirmBusy] = useState(false);

  const handleOpenConfirmAssignment = (task) => {
    setConfirmTask(task);
    setConfirmStep('ask');
    setDeclineRemarks('');
    setDeclineError('');
    setAcceptError('');
  };

  const handleCloseConfirmAssignment = () => {
    if (confirmBusy) return;
    setConfirmTask(null);
    setConfirmStep('ask');
    setDeclineRemarks('');
    setDeclineError('');
    setAcceptError('');
  };

  const handleAcceptAssignment = async () => {
    if (!confirmTask || confirmBusy) return;
    setAcceptError('');
    setConfirmBusy(true);
    try {
      const ok = await respondToAssignment(confirmTask.id, 'accept');
      if (ok) {
        setActionMessage(`Accepted assignment ${confirmTask.controlNo || confirmTask.id}.`);
        setConfirmTask(null);
      } else {
        setAcceptError('Personnel Unavailable: this task conflicts with an existing schedule or your duty status. PDAS Director has been notified.');
      }
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleRejectAssignment = async () => {
    if (!confirmTask || confirmBusy) return;
    if (!declineRemarks.trim()) {
      setDeclineError('Please enter your remarks before declining.');
      return;
    }
    setConfirmBusy(true);
    try {
      const ok = await respondToAssignment(confirmTask.id, 'reject', declineRemarks.trim());
      if (ok) {
        setActionMessage(`Declined ${confirmTask.controlNo || confirmTask.id} and returned it to the PDAS Director.`);
        setConfirmTask(null);
        setConfirmStep('ask');
        setDeclineRemarks('');
        setDeclineError('');
      }
    } finally {
      setConfirmBusy(false);
    }
  };

  const closeDialog = useCallback((next) => {
    setDialog(next || null);
  }, []);

  /* ---- Data shaping ---- */
  const myQueue = useMemo(
    () => buildMyQueue(requisitions, currentUser),
    [requisitions, currentUser]
  );

  const viewCounts = useMemo(
    () =>
      QUEUE_VIEWS.reduce((acc, v) => {
        acc[v.id] = myQueue.filter(v.filter).length;
        return acc;
      }, {}),
    [myQueue]
  );

  const assignees = useMemo(() => buildAssigneeOptions(myQueue), [myQueue]);

  const evaluationScoreByKey = useMemo(() => {
    const map = new Map();
    (evaluations || []).forEach((e) => {
      const scores = [
        e.functionalSuitability,
        e.usability,
        e.reliability,
        e.performanceEfficiency,
        e.security
      ].filter(Boolean);
      if (!scores.length) return;
      const avg = (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1);
      if (e.reqId != null) map.set(e.reqId, avg);
      if (e.controlNo) map.set(e.controlNo, avg);
    });
    return map;
  }, [evaluations]);

  const activeView = useMemo(
    () => QUEUE_VIEWS.find((v) => v.id === viewId) || QUEUE_VIEWS[0],
    [viewId]
  );

  const visibleTasks = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase();

    return myQueue
      .filter(activeView.filter)
      .filter((task) => {
        const matchesSearch =
          !needle ||
          String(task.controlNo || task.id || '').toLowerCase().includes(needle) ||
          String(task.title || '').toLowerCase().includes(needle) ||
          String(task.location || '').toLowerCase().includes(needle) ||
          String(task.requestedBy || '').toLowerCase().includes(needle) ||
          String(task.assignedTo || '').toLowerCase().includes(needle);

        const matchesCategory = categoryFilter === 'all' || task.category === categoryFilter;
        const matchesUrgency = urgencyFilter === 'all' || task.urgency === urgencyFilter;
        const matchesAssignee =
          assigneeFilter === 'all' ||
          String(task.assignedTo || '').trim().toLowerCase() === assigneeFilter.toLowerCase();
        const matchesStatus =
          statusFilter === 'all' ||
          toStatusSlug(task.status) === statusFilter ||
          (statusFilter === 'ongoing' && (task.status === 'Ongoing' || task.status === 'In Progress'));

        return matchesSearch && matchesCategory && matchesUrgency && matchesAssignee && matchesStatus;
      })
      .sort((a, b) => compareBySort(sortOrder, a, b));
  }, [
    myQueue,
    activeView,
    searchTerm,
    categoryFilter,
    urgencyFilter,
    assigneeFilter,
    statusFilter,
    sortOrder
  ]);

  const viewTaskCount = viewCounts[activeView.id] ?? 0;

  useEffect(() => {
    setPage(1);
  }, [viewId, searchTerm, categoryFilter, urgencyFilter, assigneeFilter, statusFilter, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(visibleTasks.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedTasks = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return visibleTasks.slice(startIdx, startIdx + pageSize);
  }, [visibleTasks, safePage, pageSize]);


  /* ---- Actions ---- */
  const handleQuickStartWork = async (task) => {
    try {
      const logNote = `Technician ${technicianName} started on-site maintenance assessment at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`;
      await updateRequisitionStatus(task.id, 'Ongoing', technicianName, logNote);
      setActionMessage(`${task.controlNo || task.id} work started successfully.`);
    } catch (err) {
      console.error('Failed to start work:', err);
      setActionMessage(`Failed to start work: ${err.message || 'Unknown error'}`);
    }
  };

  const handleOpenStatusDialog = (task) => {
    setActiveTask(task);
    setTargetStatus(task.status === 'Pending' || task.status === 'Approved' ? 'Ongoing' : task.status);
    setTechnicianNotes(task.notes || '');
    setMaterialsUsed(task.materialsUsed || '');
    setCompletionPhoto(task.completionPhotoUrl || null);
    setDialog('status');
  };

  const handleSaveTaskStatus = async () => {
    if (!activeTask) return;
    // Completed records are locked — the service record must stay immutable.
    if (activeTask.status === 'Completed') {
      setActionMessage(`${activeTask.controlNo || activeTask.id} is already completed and cannot be changed.`);
      setDialog(null);
      return;
    }

    const finalNotes = technicianNotes || `Work performed on-site by ${technicianName}.`;

    try {
      await updateRequisitionStatus(
        activeTask.id,
        targetStatus,
        technicianName,
        finalNotes,
        materialsUsed,
        completionPhoto || undefined
      );
      if (completionPhoto) {
        await updateRequisitionForm(activeTask.id, { completionPhotoUrl: completionPhoto });
      }
      setActionMessage(`${activeTask.controlNo || activeTask.id} work log saved successfully.`);
      setDialog(null);
    } catch (err) {
      console.error('Failed to update task status:', err);
      setActionMessage(`Error saving status: ${err.message || 'Unknown error'}`);
    }
  };

  const handleOpenFlagDialog = (task) => {
    setActiveTask(task);
    setFlagType(task.maintenanceFlag?.type || 'Replacement');
    setFlagForm({
      reason:
        task.replacementFlag?.reason ||
        task.maintenanceFlag?.reason ||
        'Internal mechanical breakdown; repair costs exceed replacement threshold.',
      itemSpecs: task.replacementFlag?.itemSpecs || 'Standard ISAT U Specifications Unit',
      scheduledWork: task.maintenanceFlag?.scheduledWork || '',
      scheduledDate: task.maintenanceFlag?.scheduledDate || '',
      scheduledTime: task.maintenanceFlag?.scheduledTime || ''
    });
    setDialog('flag');
  };

  const handleSubmitFlag = async (e) => {
    e.preventDefault();
    if (!activeTask) return;
    if (
      flagType === 'Cannot Complete' &&
      (!flagForm.scheduledWork.trim() || !flagForm.scheduledDate || !flagForm.scheduledTime)
    ) {
      return;
    }

    const flaggedBy = `${currentUser?.name || 'Mark Villanueva'} (${currentUser?.roleTitle || 'Lead Specialist'
      })`;

    try {
      if (flagType === 'Replacement') {
        await raiseReplacementFlag(activeTask.id, {
          reason: flagForm.reason,
          itemSpecs: flagForm.itemSpecs,
          flaggedBy
        });
      } else {
        await raiseMaintenanceFlag(activeTask.id, {
          type: flagType,
          reason: flagForm.reason,
          scheduledWork: flagForm.scheduledWork,
          scheduledDate: flagForm.scheduledDate,
          scheduledTime: flagForm.scheduledTime,
          flaggedBy
        });
      }

      setActionMessage(`${activeTask.controlNo || activeTask.id} outcome flag submitted to the Director. You may now view or print the PDF Flag Report.`);
      setDialog(null);
    } catch (err) {
      console.error('Failed to submit flag:', err);
      setActionMessage(`Error submitting flag: ${err.message || 'Unknown error'}`);
    }
  };

  const handleViewTicket = async (task) => {
    setActiveTask(task);
    setDialog('detail');
    if (fetchRequisitionDetail) {
      const full = await fetchRequisitionDetail(task.id_raw ?? task.id);
      if (full) setActiveTask(prev => (prev && (prev.id === task.id || prev.id_raw === task.id_raw) ? { ...prev, ...full } : prev));
    }
  };

  const handlePrintFlagReport = async (task) => {
    setActiveTask(task);
    setDialog('flag-report');
    if (fetchRequisitionDetail) {
      const full = await fetchRequisitionDetail(task.id_raw ?? task.id);
      if (full) setActiveTask(prev => (prev && (prev.id === task.id || prev.id_raw === task.id_raw) ? { ...prev, ...full } : prev));
    }
  };

  /* ---- Export whatever the technician is currently looking at ---- */
  const handleExportCSV = () => {
    if (!visibleTasks.length) return;
    const headers = [
      'Tracking No',
      'Title',
      'Location',
      'Category',
      'Urgency',
      'Status',
      'Date',
      'Requester',
      'Assigned To',
      'Field Notes'
    ];
    const quote = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = visibleTasks.map((t) =>
      [
        t.controlNo || t.id,
        t.title,
        t.location,
        t.category,
        t.urgency,
        t.status,
        t.date,
        t.requestedBy,
        t.assignedTo,
        t.notes || ''
      ]
        .map(quote)
        .join(',')
    );

    const csvContent = '\uFEFF' + [headers.map(quote).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ISATU_WorkQueue_${activeView.label.replace(/\s+/g, '')}_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const showQueueSkeleton = useDelayedLoading(Boolean(isLoadingRequisitions) && requisitions.length === 0);

  /* ---- Render ---- */
  if (showQueueSkeleton) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', paddingTop: '12px' }}>
        <SkeletonList count={4} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <PageHeader
        style={{ marginBottom: '0' }}
        breadcrumbs={isHistoryView ? ['Field Operations', 'Request History'] : ['Field Operations', 'Work Queue']}
        title={isHistoryView ? 'Request History' : 'Maintenance Work Queue'}
        onBack={onBack}
        backLabel={backLabel}
        description={
          isHistoryView
            ? 'Completed repair and maintenance records'
            : 'Assigned maintenance and repair tasks'
        }
      />

      {actionMessage && (
        <div className="queue-banner" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={18} aria-hidden="true" />
            {actionMessage}
          </span>
          <button type="button" className="queue-banner__dismiss" onClick={() => setActionMessage('')}>
            Dismiss
          </button>
        </div>
      )}

      {/* The queue itself: one toolbar, one card list, every view */}
      <section
        className="content-card queue-card"
        id="work-queue-panel"
        aria-label={isHistoryView ? 'Request History' : activeView.title}
      >
        <div className="queue-card__head">
          <div style={{ minWidth: 0 }}>
            <h2 className="queue-card__title">
              {isHistoryView ? 'Completed Work Orders' : activeView.title} ({visibleTasks.length})
            </h2>
            {isHistoryView && (
              <p className="queue-card__subtitle">
                Completed repair and maintenance records across campus facilities
              </p>
            )}
          </div>
        </div>

        <WorkQueueToolbar
          view={viewId}
          onViewChange={handleViewChange}
          search={searchTerm}
          onSearchChange={handleSearchChange}
          category={categoryFilter}
          onCategoryChange={setCategoryFilter}
          urgency={urgencyFilter}
          onUrgencyChange={setUrgencyFilter}
          status={statusFilter}
          onStatusChange={setStatusFilter}
          assignee={assigneeFilter}
          onAssigneeChange={setAssigneeFilter}
          assignees={assignees}
          sort={sortOrder}
          onSortChange={setSortOrder}
          onReset={handleResetFilters}
          visibleCount={visibleTasks.length}
          totalCount={viewTaskCount}
          onExport={handleExportCSV}
          exportLabel={isHistoryView || viewId === 'completed' ? 'Export Logs (CSV)' : 'Export (CSV)'}
          hideStatusFilter={isHistoryView}
          hideViewFilter={isHistoryView}
        />

        <div className="queue-list">
          {visibleTasks.length === 0 ? (
            <div className="queue-empty">
              <Wrench size={32} style={{ margin: '0 auto', opacity: 0.4 }} aria-hidden="true" />
              <div className="queue-empty__title">
                {isHistoryView
                  ? 'No completed work history found'
                  : viewTaskCount === 0
                    ? `Nothing in the ${activeView.label} queue right now`
                    : `No ${activeView.label.toLowerCase()} work orders match these filters`}
              </div>
              <div className="queue-empty__hint">
                {isHistoryView
                  ? 'Resolved and signed-off maintenance requests will automatically appear here.'
                  : viewTaskCount === 0
                    ? 'Try another queue view above, or check back when new tasks are assigned.'
                    : 'Adjust the filters to widen the results.'}
              </div>
            </div>
          ) : (
            pagedTasks.map((task) => (
              <WorkOrderCard
                key={task.id}
                task={task}
                evaluationScore={evaluationScoreByKey.get(task.id) || evaluationScoreByKey.get(task.controlNo)}
                onStartWork={handleQuickStartWork}
                onUpdateStatus={handleOpenStatusDialog}
                onFlagOutcome={handleOpenFlagDialog}
                onViewTicket={handleViewTicket}
                onPrintFlagReport={handlePrintFlagReport}
                onConfirmAssignment={handleOpenConfirmAssignment}
              />
            ))
          )}
        </div>
        <Pagination
          page={safePage}
          pageSize={pageSize}
          totalItems={visibleTasks.length}
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />
      </section>

      <WorkOrderDialogs
        task={activeTask}
        dialog={dialog}
        onClose={closeDialog}
        targetStatus={targetStatus}
        onTargetStatusChange={setTargetStatus}
        technicianNotes={technicianNotes}
        onTechnicianNotesChange={setTechnicianNotes}
        materialsUsed={materialsUsed}
        onMaterialsUsedChange={setMaterialsUsed}
        completionPhoto={completionPhoto}
        onCompletionPhotoChange={setCompletionPhoto}
        onSaveStatus={handleSaveTaskStatus}
        flagType={flagType}
        onFlagTypeChange={setFlagType}
        flagForm={flagForm}
        onFlagFormChange={setFlagForm}
        onSubmitFlag={handleSubmitFlag}
        onVerifyRequest={async (taskToVerify, result, remarks) => {
          const ok = await verifyJobRequest(taskToVerify.id, result, remarks);
          if (ok) {
            setActionMessage(
              result === 'verified'
                ? (taskToVerify.status === 'For Verification'
                  ? `Verified ${taskToVerify.controlNo || taskToVerify.id} as valid and returned to PDAS Director for endorsement.`
                  : `Verified ${taskToVerify.controlNo || taskToVerify.id} as valid.`)
                : `Flagged ${taskToVerify.controlNo || taskToVerify.id} as not valid and placed On Hold.`
            );
            setActiveTask((prev) =>
              prev && prev.id === taskToVerify.id
                ? {
                  ...prev,
                  verificationStatus: result,
                  verificationRemarks: remarks || (result === 'verified' ? 'Verified valid on-site.' : ''),
                  assignmentStatus: result === 'verified' && prev.assignmentStatus === 'pending' ? 'accepted' : prev.assignmentStatus,
                  status: result === 'invalid'
                    ? 'On Hold'
                    : (result === 'verified' && prev.status === 'For Verification' ? 'Under Review' : prev.status),
                }
                : prev
            );
          }
          return ok;
        }}
      />

      {/* Simple Assignment Confirmation Modal (No / Yes, with remarks when No is chosen) */}
      {confirmTask && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="assign-confirm-title"
          onClick={handleCloseConfirmAssignment}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-card, #ffffff)',
              borderRadius: '12px',
              padding: '20px',
              width: '100%',
              maxWidth: '440px',
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.22)',
              border: '1px solid var(--border-subtle, #e2e8f0)'
            }}
          >
            {confirmStep === 'ask' ? (
              <>
                <div style={{
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '10px',
                  padding: '14px 16px',
                  marginBottom: '18px',
                  fontSize: '13.5px',
                  color: '#1e3a8a',
                  lineHeight: 1.6
                }}>
                  <strong id="assign-confirm-title">Do you want to accept this assigned task?</strong>
                  <div style={{ marginTop: '6px', fontSize: '12.5px', color: '#1e40af' }}>
                    <strong>{confirmTask.controlNo || confirmTask.ticket_no || confirmTask.id}</strong> — {confirmTask.title}
                    {confirmTask.location ? ` (${confirmTask.location})` : ''}
                    {confirmTask.scheduledDate ? ` · ${confirmTask.scheduledDate}` : ''}
                    {confirmTask.scheduledStartTime && confirmTask.scheduledEndTime
                      ? ` (${confirmTask.scheduledStartTime.slice(0, 5)} – ${confirmTask.scheduledEndTime.slice(0, 5)})`
                      : ''}
                  </div>
                </div>
                {acceptError && (
                  <div role="alert" style={{ marginBottom: '14px', padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12.5px', fontWeight: '600', lineHeight: 1.45 }}>
                    {acceptError}
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <button
                    type="button"
                    className="btn"
                    style={{
                      padding: '9px 16px',
                      fontSize: '14px',
                      fontWeight: '600',
                      background: 'var(--bg-card, #ffffff)',
                      color: '#334155',
                      border: '1.5px solid #cbd5e1',
                      borderRadius: '8px'
                    }}
                    disabled={confirmBusy}
                    onClick={() => setConfirmStep('decline')}
                  >
                    No
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '9px 16px', fontSize: '14px', fontWeight: '700', background: '#001f9c', borderRadius: '8px' }}
                    disabled={confirmBusy}
                    onClick={handleAcceptAssignment}
                  >
                    {confirmBusy ? 'Saving...' : 'Yes'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div style={{ marginBottom: '12px' }}>
                  <strong id="assign-confirm-title" style={{ fontSize: '14.5px', color: '#0f172a', display: 'block', marginBottom: '4px' }}>
                    Reason for declining ({confirmTask.controlNo || confirmTask.ticket_no || confirmTask.id})
                  </strong>
                  <div style={{ fontSize: '12.5px', color: '#64748b' }}>
                    This task will be returned to the Admin so it can be assigned to another personnel.
                  </div>
                </div>
                <textarea
                  className="form-input"
                  rows={3}
                  value={declineRemarks}
                  onChange={(e) => {
                    setDeclineRemarks(e.target.value);
                    if (declineError) setDeclineError('');
                  }}
                  placeholder="Enter your remarks (e.g., schedule conflict, lack of required tools, currently on another urgent repair)..."
                  disabled={confirmBusy}
                  style={{ width: '100%', resize: 'vertical', marginBottom: '6px' }}
                />
                {declineError && (
                  <div style={{ color: '#b91c1c', fontSize: '12px', fontWeight: '600', marginBottom: '10px' }}>
                    {declineError}
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '12px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '9px 18px', fontSize: '14px' }}
                    disabled={confirmBusy}
                    onClick={() => {
                      setConfirmStep('ask');
                      setDeclineError('');
                    }}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '9px 20px', fontSize: '14px', fontWeight: '700', background: '#dc2626' }}
                    disabled={confirmBusy}
                    onClick={handleRejectAssignment}
                  >
                    {confirmBusy ? 'Submitting...' : 'Confirm Decline'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default WorkQueue;

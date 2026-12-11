import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  CheckCircle2,
  XCircle,
  Printer,
  FileText,
  MapPin,
  Check,
  CheckCircle,
  Landmark,
  Columns
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { StatusBadge, UrgencyBadge, CategoryPill } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { JobRequestPrintSheet } from '../../components/common/JobRequestPrintSheet';
import { PrintPortal } from '../../components/common/PrintPortal';
import { PrintActionControls } from '../../components/common/PrintActionControls';
import { PageHeader } from '../../components/common/PageHeader';
import { ListSearchField } from '../../components/common/ListSearchField';
import { PDASJobRequestFormDocument } from '../../components/common/PDASJobRequestFormDocument';
import { LimitedTextArea } from '../../components/common/LimitedTextArea';
import { REMARKS_WORD_LIMIT } from '../../utils/wordLimit';
import { CATEGORY_OPTIONS } from '../../utils/jobRequestIntake';
import { formatHeaderDate } from '../../components/common/TimeGreeting';
import { getFirstName } from '../../utils/greeting';
import { ChartsRow, DonutCard, BarCard } from '../../components/common/DashboardCharts';
import { SafetyHazardBanner } from '../../components/common/SafetyHazardBanner';
import { useOptionalToast } from '../../components/ui/Toast';
import { Pagination } from '../../components/ui/Pagination';
import {
  useRequestIntake,
  RequestIntakeActions,
  RequestIntakePanel,
  RequestIntake
} from '../../components/common/RequestIntake';

export const SupervisorDashboard = () => {
  const { currentUser } = useAuth();
  const {
    requisitions,
    submitSupervisorAction,
    ticketSearch: globalSearch,
    focusedTicketRef,
    setFocusedTicketRef
  } = useData();

  // In-section search (the top Navbar no longer owns a global search bar).
  const [localSearch, setLocalSearch] = useState('');
  const searchTerm = localSearch || globalSearch || '';

  const now = new Date();
  const formattedDate = formatHeaderDate(now);

  /* Shared Request Intake hook — provides Scan QR and New Request buttons */
  const intake = useRequestIntake({
    requester: currentUser
  });

  const queueSectionRef = useRef(null);
  const scrollToQueue = () => {
    queueSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const [selectedReq, setSelectedReq] = useState(null);
  const [modalTab, setModalTab] = useState('split'); // 'form' | 'decision' | 'split'
  const [isActionModalOpen, setIsActionModalOpen] = useState(false);
  const [actionType, setActionType] = useState('approve'); // 'approve' | 'reject'
  const [remarks, setRemarks] = useState('');
  const [actionError, setActionError] = useState('');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isPrintOpen, setIsPrintOpen] = useState(false);
  const [tabFilter, setTabFilter] = useState('pending'); // 'pending' | 'approved' | 'rejected' | 'all'
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  useEffect(() => { setPage(1); }, [tabFilter, categoryFilter, localSearch, globalSearch]);
  const [successToast, setSuccessToast] = useState('');
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const toastCtx = useOptionalToast();
  const toast = toastCtx?.toast;

  // Requisitions relevant to supervisor:
  // Either assigned supervisor matches, department matches, or currently in Pending Supervisor Approval
  const supervisorRequisitions = useMemo(() => {
    return (requisitions || []).filter(r => !r.isArchived);
  }, [requisitions]);

  /* Where a request sits in THIS screen's pipeline: the label the Endorsement
     Record donut draws and the tint the category bars beside it inherit, plus
     the one palette both read. */
  const endorseStage = (r) => (
    (r.status === 'Returned' || r.status === 'Rejected') && r.rejectionStage === 'supervisor'
      ? 'Returned for revision'
      : r.supervisorApproved ||
        ['Under Review', 'Pending Final Approval', 'Approved', 'Ongoing', 'Completed'].includes(r.status)
        ? 'Endorsed'
        : 'Awaiting endorsement'
  );

  const ENDORSE_STAGE_COLORS = {
    'Awaiting endorsement': '#f59e0b',
    Endorsed: '#001f9c',
    'Returned for revision': '#f2a33a'
  };

  /* The row's endorsement sub-label only carries information while PDAS is
     still acting on it. Once the request is Approved or beyond, the status
     badge already says everything — a green "Endorsed" under "Completed" or
     "Ongoing" read like a second, competing status. */
  const ENDORSEMENT_NOTE_BY_STATUS = {
    'Under Review': 'Endorsed to PDAS',
    'Pending Final Approval': 'Endorsed to PDAS',
    'Awaiting Signatures': 'Endorsed to PDAS'
  };

  const canActOnTicket = useCallback((r) => {
    if (!r || !currentUser) return false;
    const assignedSupId = r.supervisor_id ?? r.supervisorId;
    if (assignedSupId != null && Number(assignedSupId) > 0) {
      return Number(assignedSupId) === Number(currentUser.id);
    }
    if (r.immediateSupervisor && currentUser.name) {
      return String(r.immediateSupervisor).toLowerCase().includes(String(currentUser.name).toLowerCase());
    }
    return false;
  }, [currentUser]);

  const isPendingReview = useCallback((r) =>
    !r.supervisorApproved &&
    canActOnTicket(r) &&
    (r.status === 'Pending Supervisor Approval' ||
      (r.status === 'Pending' && Boolean(r.immediateSupervisor))),
    [canActOnTicket]);

  const pendingApproval = useMemo(() => {
    return supervisorRequisitions.filter(isPendingReview);
  }, [supervisorRequisitions, isPendingReview]);

  const approvedBySupervisor = useMemo(() => {
    return supervisorRequisitions.filter(r =>
      r.supervisorApproved ||
      ['Under Review', 'Pending Final Approval', 'Approved', 'Ongoing', 'Completed'].includes(r.status)
    );
  }, [supervisorRequisitions]);

  const rejectedBySupervisor = useMemo(() => {
    return supervisorRequisitions.filter(r =>
      (r.status === 'Returned' || r.status === 'Rejected') && r.rejectionStage === 'supervisor'
    );
  }, [supervisorRequisitions]);

  const isUrgentReq = (r) =>
    /high|urgent|emergency|critical/i.test(String(r?.urgency || '')) ||
    r?.requestType === 'Urgent Request' ||
    r?.category === 'Urgent Hazard';

  const filteredRequisitions = useMemo(() => {
    return supervisorRequisitions.filter(r => {
      const searchLower = String(searchTerm || '').toLowerCase();
      const matchesSearch =
        !searchTerm ||
        String(r.controlNo || r.id).toLowerCase().includes(searchLower) ||
        String(r.title || '').toLowerCase().includes(searchLower) ||
        String(r.requestedBy || '').toLowerCase().includes(searchLower) ||
        String(r.department || '').toLowerCase().includes(searchLower) ||
        String(r.location || '').toLowerCase().includes(searchLower);

      const matchesCategory = categoryFilter === 'all' || r.category === categoryFilter;

      let matchesTab = true;
      if (tabFilter === 'pending') {
        matchesTab = isPendingReview(r);
      } else if (tabFilter === 'approved') {
        matchesTab = r.supervisorApproved || ['Under Review', 'Pending Final Approval', 'Approved', 'Ongoing', 'Completed'].includes(r.status);
      } else if (tabFilter === 'rejected') {
        matchesTab = (r.status === 'Returned' || r.status === 'Rejected') && r.rejectionStage === 'supervisor';
      }

      return matchesSearch && matchesCategory && matchesTab;
    }).sort((a, b) => {
      // Default sorting: Newest requests first
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.controlNo || b.id || '').localeCompare(String(a.controlNo || a.id || ''));
    });
  }, [supervisorRequisitions, searchTerm, categoryFilter, tabFilter, isPendingReview]);

  const handleOpenAction = (req, type) => {
    setSelectedReq(req);
    setActionType(type);
    setActionError('');
    setModalTab('split');
    setRemarks(type === 'approve' ? 'Electronically signed' : '');
    setIsActionModalOpen(true);
  };

  const handleApplyAction = async () => {
    if (!selectedReq) return;
    if (actionType === 'reject' && !remarks.trim()) {
      const msg = 'Remarks are required when returning a request for revision.';
      setActionError(msg);
      if (modalTab === 'form') setModalTab('decision');
      if (toast) toast(msg, 'error');
      return;
    }

    setActionError('');
    setIsConfirmOpen(true);
  };

  const proceedWithAction = async () => {
    setIsConfirmOpen(false);
    setIsSubmitting(true);
    try {
      const ok = await submitSupervisorAction(selectedReq.id || selectedReq.controlNo, actionType, remarks.trim());
      if (!ok) return;
      const msg = actionType === 'approve'
        ? `Request ${selectedReq.controlNo || selectedReq.id} approved and routed to PDAS Director.`
        : `Request ${selectedReq.controlNo || selectedReq.id} returned to requester for revision.`;
      setSuccessToast(msg);
      if (toast) toast(msg, actionType === 'approve' ? 'success' : 'info');
      setIsActionModalOpen(false);
      setTimeout(() => setSuccessToast(''), 5000);
    } catch (err) {
      if (toast) toast(err.message || 'Action failed.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Deep link: a clicked notification opens that exact ticket directly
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
      if (isPendingReview(found)) {
        handleOpenAction(found, 'approve');
      } else {
        setSelectedReq(found);
        setIsPreviewOpen(true);
      }
      setFocusedTicketRef(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedTicketRef, requisitions]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingTop: '16px', fontFamily: "'Inter', Verdana, Geneva, Tahoma, sans-serif" }}>
      {/* Page Header — Replaced static authority badge with Scan QR and New Request buttons */}
      <PageHeader
        breadcrumbs={['Immediate Supervisor', 'Overview']}
        title={`Welcome, ${getFirstName(currentUser, 'Immediate Supervisor')}`}
        description={`Departmental Review & Endorsements · ${formattedDate}`}
        action={<RequestIntakeActions intake={intake} />}
      />

      <SafetyHazardBanner
        requisitions={supervisorRequisitions}
        onViewUrgent={() => setTabFilter('pending')}
      />

      {/* Filing Confirmation Banner if request was just filed */}
      {intake.filed ? (
        <div className="content-card" style={{ padding: '28px' }}>
          <RequestIntakePanel
            intake={intake}
            requesterName={currentUser?.name}
            department={currentUser?.department}
          />
        </div>
      ) : null}

      {successToast && (
        <div className="animate-scale-in" style={{
          background: '#ecfdf5',
          border: '1px solid #a7f3d0',
          borderRadius: '10px',
          padding: '12px 18px',
          color: '#047857',
          fontSize: '13px',
          fontWeight: '700',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          <CheckCircle size={18} color="#059669" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Statistics — consolidated pipeline breakdown without top redundant tiles */}
      {/* ── KPI Metric Cards Row (Consistent 4px Left Accent Bar Layout) ── */}
      <div
        className="role-kpi-grid"
        role="region"
        aria-label="Supervisor KPI Overview"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '12px'
        }}
      >
        {[
          {
            label: 'Total in Department',
            value: supervisorRequisitions.length,
            accent: '#001f9c',
            onClick: () => setTabFilter('all')
          },
          {
            label: 'Awaiting Endorsement',
            value: pendingApproval.length,
            accent: '#f59e0b',
            onClick: () => setTabFilter('pending')
          },
          {
            label: 'For Verification',
            value: supervisorRequisitions.filter(r => r.status === 'For Verification').length,
            accent: '#0d9488',
            onClick: () => setTabFilter('all')
          },
          {
            label: 'Endorsed to PDAS',
            value: approvedBySupervisor.length,
            accent: '#10b981',
            onClick: () => setTabFilter('approved')
          },
          {
            label: 'Returned / Revision',
            value: rejectedBySupervisor.length,
            accent: '#64748b',
            onClick: () => setTabFilter('rejected')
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

      <ChartsRow
        isEmpty={supervisorRequisitions.length === 0}
        emptyTitle="Endorsement statistics"
        emptyCopy="No departmental work orders to endorse yet."
      >
        <DonutCard
          title="Endorsement Record"
          icon="endorse"
          list={supervisorRequisitions}
          pick={endorseStage}
          palette={ENDORSE_STAGE_COLORS}
          unit="REQUESTS"
          showLegend={true}
          onCardClick={() => {
            setTabFilter('all');
            setCategoryFilter('all');
            scrollToQueue();
          }}
          onSegmentClick={(label) => {
            const lower = String(label).toLowerCase();
            if (lower.includes('awaiting') || lower.includes('pending')) {
              setTabFilter('pending');
            } else if (lower.includes('endorsed') || lower.includes('approved')) {
              setTabFilter('approved');
            } else if (lower.includes('returned') || lower.includes('revision') || lower.includes('rejected')) {
              setTabFilter('rejected');
            } else {
              setTabFilter('all');
            }
            scrollToQueue();
          }}
        />
        <DonutCard
          title="Endorsements by Urgency"
          icon="urgency"
          list={supervisorRequisitions}
          pick={(r) => r.urgency}
          palette="urgency"
          unit="REQUESTS"
          showLegend={true}
          onCardClick={() => {
            setTabFilter('all');
            scrollToQueue();
          }}
          onSegmentClick={() => {
            setTabFilter('all');
            scrollToQueue();
          }}
        />
        <BarCard
          title="Endorsements by Category"
          icon="category"
          list={supervisorRequisitions}
          pick={(r) => r.category}
          colorPick={endorseStage}
          colorPalette={ENDORSE_STAGE_COLORS}
          totalLabel="departmental work orders"
          onCardClick={() => {
            setCategoryFilter('all');
            scrollToQueue();
          }}
          onBarClick={(cat) => {
            setCategoryFilter(cat);
            scrollToQueue();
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
                {new Set(supervisorRequisitions.map(r => r.category || 'General')).size}
              </span>
            </div>
          }
        />
      </ChartsRow>

      {/* Tabs & Filter Bar */}
      <div ref={queueSectionRef} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '12.5px', fontWeight: '700', color: '#64748b' }}>Queue View:</span>
          <select
            aria-label="Queue View"
            className="form-select form-select-sm supervisor-queue-select"
            value={tabFilter}
            onChange={(e) => setTabFilter(e.target.value)}
            style={{ minWidth: '210px', fontWeight: '700', borderRadius: '8px', padding: '6px 12px', fontSize: '13px', background: '#ffffff', border: '1px solid #cbd5e1' }}
          >
            <option value="pending">Pending Review ({pendingApproval.length})</option>
            <option value="approved">Approved &amp; Endorsed ({approvedBySupervisor.length})</option>
            <option value="rejected">Returned for Revision ({rejectedBySupervisor.length})</option>
            <option value="all">All Assigned Tickets ({supervisorRequisitions.length})</option>
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <ListSearchField
            value={localSearch}
            onChange={setLocalSearch}
            placeholder="Search tracking no., requester, location…"
            ariaLabel="Search requests to endorse"
            style={{ flex: '1 1 200px', maxWidth: '280px' }}
          />

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="form-control"
            style={{ width: 'auto', minWidth: '160px', padding: '8px 12px', fontSize: '13px' }}
          >
            <option value="all">All Categories</option>
            {CATEGORY_OPTIONS.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Requests List */}
      <div style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        {filteredRequisitions.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
            <CheckCircle2 size={40} color="#94a3b8" style={{ marginBottom: '12px' }} />
            <div style={{ fontSize: '16px', fontWeight: '700', color: '#1e293b', marginBottom: '4px' }}>No requests in this queue</div>
            <div style={{ fontSize: '13px' }}>No requests matching your filters.</div>
          </div>
        ) : (
          <>
          <div className="table-responsive">
            <table className="table data-table-stacked" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ background: 'var(--bg-sunken)', borderBottom: '1px solid #e2e8f0', color: '#475569', textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px', fontWeight: '700' }}>Control / Ref</th>
                  <th style={{ padding: '12px 16px', fontWeight: '700' }}>Requester</th>
                  <th style={{ padding: '12px 16px', fontWeight: '700' }}>Category &amp; Location</th>
                  <th style={{ padding: '12px 16px', fontWeight: '700' }}>Urgency</th>
                  <th style={{ padding: '12px 16px', fontWeight: '700' }}>Status</th>
                  <th style={{ padding: '12px 16px', fontWeight: '700', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRequisitions
                  .slice((Math.min(page, Math.max(1, Math.ceil(filteredRequisitions.length / pageSize))) - 1) * pageSize, Math.min(page, Math.max(1, Math.ceil(filteredRequisitions.length / pageSize))) * pageSize)
                  .map((req) => {
                  const isPending = isPendingReview(req);
                  return (
                    <tr key={req.id || req.controlNo} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td data-label="Control / Ref" style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                        <div style={{ fontWeight: '800', color: '#0f172a' }}>{req.controlNo || req.id}</div>
                        <div style={{ fontSize: '11px', color: '#64748b' }}>{req.date}</div>
                        {req.urgency === 'High Risk' && (
                          <span style={{ display: 'inline-block', marginTop: '4px', fontSize: '10.5px', background: '#fee2e2', color: '#b91c1c', padding: '2px 6px', borderRadius: '4px', fontWeight: '700' }}>
                            Priority
                          </span>
                        )}
                      </td>

                      <td data-label="Requester" style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                        <div style={{ fontWeight: '700', color: '#1e293b' }}>{req.requestedBy || 'Faculty / Staff'}</div>
                        <div style={{ fontSize: '12px', color: '#64748b' }}>{req.department || 'Department'}</div>
                        {req.contactNumber && (
                          <div style={{ fontSize: '11.5px', color: '#94a3b8' }}>{req.contactNumber}</div>
                        )}
                      </td>

                      <td data-label="Category & Location" style={{ padding: '14px 16px', verticalAlign: 'top', maxWidth: '280px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                          <CategoryPill category={req.category} />
                        </div>
                        <div style={{ fontSize: '12px', color: '#475569', display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '4px' }}>
                          <MapPin size={13} color="#94a3b8" />
                          <span>{req.location || 'Campus Facilities'}</span>
                        </div>
                        <div style={{ fontSize: '12px', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {req.description || req.title || 'No description provided'}
                        </div>
                      </td>

                      <td data-label="Urgency" style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                        <UrgencyBadge urgency={req.urgency} />
                      </td>

                      <td data-label="Status" style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                        <StatusBadge status={req.status} />
                        {req.supervisorApproved && ENDORSEMENT_NOTE_BY_STATUS[req.status] && (
                          <div className="endorse-note">
                            <CheckCircle2 size={11} />
                            <span>{ENDORSEMENT_NOTE_BY_STATUS[req.status]}</span>
                          </div>
                        )}
                      </td>

                      <td data-label="Actions" className="stacked-actions" style={{ padding: '14px 16px', verticalAlign: 'top', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div className="table-actions">
                          {/* Primary action button — blue in all cases, matching admin 'View & Assign' */}
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            title={req.status === 'Completed' ? 'View completed request' : 'View request and take action'}
                            onClick={() => {
                              setSelectedReq(req);
                              if (isPending) {
                                handleOpenAction(req, 'approve');
                              } else {
                                setIsPreviewOpen(true);
                              }
                            }}
                          >
                            <FileText size={13} /> {isPending ? 'Review & Endorse' : 'View'}
                          </button>

                          {/* Return button only appears when the request is still pending */}
                          {isPending && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleOpenAction(req, 'reject')}
                            >
                              <XCircle size={13} /> Return
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filteredRequisitions.length > 0 && (
            <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border-subtle, #e2e8f0)' }}>
              <Pagination
                page={Math.min(page, Math.max(1, Math.ceil(filteredRequisitions.length / pageSize)))}
                totalPages={Math.max(1, Math.ceil(filteredRequisitions.length / pageSize))}
                onPageChange={setPage}
                pageSize={pageSize}
                onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
                total={filteredRequisitions.length}
                itemLabel="requests"
              />
            </div>
          )}
          </>
        )}
      </div>

      {/* FINAL ACTION REVIEW & APPROVE MODAL WITH LIVE QF-PDAS-DC-01 PREVIEW */}
      {isActionModalOpen && selectedReq && (
        <Modal
          isOpen={isActionModalOpen}
          onClose={() => setIsActionModalOpen(false)}
          title={`${actionType === 'reject' ? 'Return Request for Revision' : 'Endorse Request'} — ${selectedReq?.controlNo || selectedReq?.id}`}
          maxWidth="1240px"
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '12px', color: '#64748b' }}>
                Tracking: <strong>{selectedReq?.controlNo || selectedReq?.id}</strong>
              </span>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => { setIsActionModalOpen(false); setIsPrintOpen(true); }}
                >
                  <Printer size={14} /> Print
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setIsActionModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleApplyAction}
                  disabled={isSubmitting}
                  style={{ background: actionType === 'approve' ? '#059669' : '#dc2626', border: 'none', opacity: isSubmitting ? 0.6 : 1 }}
                >
                  <Check size={14} />
                  {isSubmitting ? 'Recording…' : actionType === 'approve' ? 'Endorse' : 'Return'}
                </button>
              </div>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Modal Tab Switcher */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
              padding: '8px 12px',
              background: 'var(--bg-sunken)',
              borderRadius: '10px',
              border: '1px solid #e2e8f0'
            }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${modalTab === 'form' ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setModalTab('form')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: '700' }}
                >
                  <FileText size={15} /> Official Form (QF-PDAS-DC-01)
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${modalTab === 'decision' ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setModalTab('decision')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: '700' }}
                >
                  <CheckCircle2 size={15} /> Decision
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${modalTab === 'split' ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setModalTab('split')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: '700' }}
                >
                  <Columns size={15} /> Split View
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: '800', color: '#1e3a8a', background: '#eff6ff', padding: '3px 10px', borderRadius: '999px', border: '1px solid #bfdbfe' }}>
                  {selectedReq.controlNo || selectedReq.ticket_no || selectedReq.id}
                </span>
                <StatusBadge status={selectedReq.status} />
              </div>
            </div>

            <div
              className={modalTab === 'split' ? 'decision-grid' : undefined}
              style={{
                display: modalTab === 'split' ? 'grid' : 'block',
                gridTemplateColumns: modalTab === 'split' ? '380px 1fr' : undefined,
                gap: '20px',
                alignItems: 'start'
              }}
            >
              {/* Decision Panel Column */}
              {(modalTab === 'decision' || modalTab === 'split') && (
                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px',
                  minWidth: 0,
                  maxWidth: modalTab === 'decision' ? '780px' : undefined,
                  margin: modalTab === 'decision' ? '0 auto' : undefined
                }}>
                  {(selectedReq.actionTaken?.endorsedGSMHead?.checked || selectedReq.actionTaken?.endorsedDesignTeam?.checked || selectedReq.actionTaken?.returnedToClient?.checked) && (
                    <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '10px 16px', fontSize: '13px', color: '#1e3a8a' }}>
                      <strong>PDAS Review ({selectedReq.actionTaken?.pdasHeadName || selectedReq.pdasHeadName || 'PDAS Director'}): </strong>
                      {selectedReq.actionTaken?.endorsedGSMHead?.checked ? 'Endorsed to GSM Head — work order to be issued.' :
                        selectedReq.actionTaken?.endorsedDesignTeam?.checked ? 'Endorsed to Design Team for plans and estimate.' :
                          'Returned to requester for preparation.'}
                    </div>
                  )}

                  {/* Standard Decision Form Container */}
                  <div style={{ background: 'var(--bg-sunken)', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '22px' }}>
                    <div style={{ fontSize: '14px', fontWeight: '800', color: '#1e3a8a', textTransform: 'uppercase', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Landmark size={18} /> YOUR DECISION
                    </div>

                    {/* Decision Radio Buttons */}
                    <div style={{ marginBottom: '16px' }}>
                      <label className="form-label" style={{ fontSize: '13px', fontWeight: '700', marginBottom: '8px', display: 'block' }}>
                        Decision *
                      </label>
                      <div className="form-grid-2-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <label style={{
                          padding: '14px 12px',
                          borderRadius: '10px',
                          border: actionType === 'approve' ? '2px solid #059669' : '1px solid #cbd5e1',
                          background: actionType === 'approve' ? '#ecfdf5' : '#ffffff',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          fontSize: '14.5px',
                          fontWeight: '700',
                          whiteSpace: 'nowrap',
                          color: actionType === 'approve' ? '#047857' : '#334155'
                        }}>
                          <input
                            type="radio"
                            name="supervisorDecisionRadio"
                            value="approve"
                            checked={actionType === 'approve'}
                            onChange={() => {
                              setActionType('approve');
                              if (!remarks || remarks === 'Please revise as per notes.') {
                                setRemarks('Electronically signed');
                              }
                              setActionError('');
                            }}
                            style={{ accentColor: '#059669', width: '16px', height: '16px' }}
                          />
                          Endorse
                        </label>

                        <label style={{
                          padding: '14px 12px',
                          borderRadius: '10px',
                          border: actionType === 'reject' ? '2px solid #dc2626' : '1px solid #cbd5e1',
                          background: actionType === 'reject' ? '#fef2f2' : '#ffffff',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          fontSize: '14.5px',
                          fontWeight: '700',
                          whiteSpace: 'nowrap',
                          color: actionType === 'reject' ? '#b91c1c' : '#334155'
                        }}>
                          <input
                            type="radio"
                            name="supervisorDecisionRadio"
                            value="reject"
                            checked={actionType === 'reject'}
                            onChange={() => {
                              setActionType('reject');
                              if (remarks === 'Electronically signed' || remarks === 'Electronically approved') {
                                setRemarks('');
                              }
                              setActionError('');
                            }}
                            style={{ accentColor: '#dc2626', width: '16px', height: '16px' }}
                          />
                          Return for Revision
                        </label>
                      </div>
                    </div>

                    {/* Remarks Textarea */}
                    <div className="form-group" style={{ marginBottom: '16px' }}>
                      <LimitedTextArea
                        id="decision-remarks"
                        label="Remarks"
                        required={actionType === 'reject'}
                        rows={5}
                        value={remarks}
                        onChange={(v) => { setRemarks(v); if (actionError) setActionError(''); }}
                        placeholder="e.g. Approved for immediate procurement of replacement parts and work order issuance..."
                        style={{ minHeight: '120px', fontSize: '13.5px' }}
                        limit={REMARKS_WORD_LIMIT}
                      />
                      {actionError && (
                        <div role="alert" style={{ marginTop: '6px', fontSize: '12.5px', color: '#b91c1c', fontWeight: '600' }}>
                          {actionError}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Official Form Preview Column */}
              {(modalTab === 'form' || modalTab === 'split') && (
                <div style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  minWidth: 0,
                  maxWidth: modalTab === 'form' ? '840px' : undefined,
                  margin: modalTab === 'form' ? '0 auto' : undefined
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', padding: '12px 16px', borderBottom: '1px solid #e2e8f0', background: 'var(--bg-sunken)' }}>
                    <span style={{ fontSize: '12px', fontWeight: '800', color: '#1e3a8a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Official Form Preview (QF-PDAS-DC-01)
                    </span>
                    <span style={{
                      fontSize: '12px',
                      fontWeight: '700',
                      color: isUrgentReq(selectedReq) ? '#991b1b' : actionType === 'approve' ? '#047857' : '#b91c1c',
                      background: isUrgentReq(selectedReq) ? '#fff1f2' : actionType === 'approve' ? '#ecfdf5' : '#fef2f2',
                      border: `1px solid ${isUrgentReq(selectedReq) ? '#fecdd3' : actionType === 'approve' ? '#a7f3d0' : '#fecaca'}`,
                      borderRadius: '9999px',
                      padding: '3px 10px'
                    }}>
                      {selectedReq.controlNo || selectedReq.id} • {actionType === 'approve' ? 'Approved' : 'Rejected'}
                    </span>
                  </div>
                  <div className="jr-preview-sheet-wrap" style={{ overflowX: 'auto', padding: '20px', background: 'var(--bg-sunken)' }}>
                    <JobRequestPrintSheet req={{
                      ...selectedReq,
                      supervisorApproved: actionType === 'approve',
                      supervisorApprovedAt: new Date().toISOString(),
                      supervisorApprovedBy: currentUser?.name || selectedReq.immediateSupervisor || 'Immediate Supervisor',
                      supervisorRemarks: remarks,
                      finalAction: selectedReq.finalAction || { status: actionType === 'approve' ? 'Approved' : 'Disapproved', remarks: remarks }
                    }} />
                  </div>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Document Preview Modal */}
      {isPreviewOpen && selectedReq && (
        <Modal
          isOpen={isPreviewOpen}
          onClose={() => setIsPreviewOpen(false)}
          title={`Official Form Preview — ${selectedReq.controlNo || selectedReq.id}`}
          maxWidth="900px"
          footer={
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => { setIsPreviewOpen(false); setIsPrintOpen(true); }}
              >
                <Printer size={15} /> Print
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setIsPreviewOpen(false)}>
                Close Preview
              </button>
            </div>
          }
        >
          <div className="jr-preview-sheet-wrap" style={{ overflowX: 'auto', padding: '10px' }}>
            <PDASJobRequestFormDocument req={selectedReq} />
          </div>
        </Modal>
      )}

      {/* Print Sheet Modal */}
      {isPrintOpen && selectedReq && (
        <Modal
          isOpen={isPrintOpen}
          onClose={() => setIsPrintOpen(false)}
          onBack={() => setIsPrintOpen(false)}
          title={`Print Official Form — ${selectedReq.controlNo || selectedReq.id}`}
          maxWidth="900px"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '10px', width: '100%', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIsPrintOpen(false)}>Close</button>
              <PrintActionControls
                title={`QF-PDAS-DC-01 — ${selectedReq.controlNo || selectedReq.id}`}
                filename={`QF-PDAS-DC-01_${selectedReq.controlNo || selectedReq.id}.pdf`}
              />
            </div>
          }
        >
          <div className="jr-preview-sheet-wrap" style={{ overflowX: 'auto' }}>
            <JobRequestPrintSheet req={selectedReq} />
          </div>
        </Modal>
      )}

      {/* Print-only official form — mounted next to <body> so the modal and
          page chrome are excluded from the printout. */}
      {selectedReq && (
        <PrintPortal active={isPrintOpen}>
          <JobRequestPrintSheet req={selectedReq} />
        </PrintPortal>
      )}

      <ConfirmDialog
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={proceedWithAction}
        title={actionType === 'approve' ? 'Endorse Request?' : 'Return Request for Revision?'}
        message={`You are about to ${actionType === 'approve' ? 'endorse' : 'return'} this Job Request. This will record your electronic decision and notify the relevant parties.`}
        confirmText={actionType === 'approve' ? 'Endorse' : 'Return'}
        isDanger={actionType === 'reject'}
      />

      {/* Mount Shared Request Intake Flow (Scan QR & New Request modals) */}
      <RequestIntake intake={intake} />
    </div>
  );
};

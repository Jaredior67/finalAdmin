import React, { useState, useMemo, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Package,
  Trash2,
  Clock,
  Eye,
  CheckSquare,
  RotateCcw
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useOptionalToast } from '../components/ui/Toast';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { SelectionActionBar } from '../components/common/SelectionActionBar';
import { PageHeader } from '../components/common/PageHeader';
import { ListSearchField } from '../components/common/ListSearchField';
import { Pagination } from '../components/ui/Pagination';

// Resolve the actual disposition of a flagged request, including the new
// 'cannot_complete' type that was previously invisible in this view.
const getDisposition = (request) => {
  if (request.maintenanceFlag?.type === 'Cannot Complete') return 'cannot_complete';
  if (request.replacementFlag?.disposition === 'cannot_complete') return 'cannot_complete';
  if (request.replacementFlag?.disposition) return request.replacementFlag.disposition;
  if (request.maintenanceFlag?.type === 'Disposal') return 'disposal';
  return 'replacement';
};

export const ReplacementRequests = ({ onBack, backLabel }) => {
  const { requisitions, archiveRequisition, returnFlaggedToMaintenance, ticketSearch: globalSearch = '', focusedTicketRef, setFocusedTicketRef } = useData();
  const { currentUser, isAdmin } = useAuth();
  const toastCtx = useOptionalToast();
  const toast = toastCtx?.toast;

  // 'all' | 'replacement' | 'disposal' | 'cannot_complete'
  const [dispositionFilter, setDispositionFilter] = useState('all');
  // In-section search (the top Navbar no longer owns a global search bar).
  const [localSearch, setLocalSearch] = useState('');
  const searchTerm = localSearch || globalSearch || '';
  const [remarksReq, setRemarksReq] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnRemarks, setReturnRemarks] = useState('');
  const [returning, setReturning] = useState(false);
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [isBulkArchiveOpen, setIsBulkArchiveOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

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
      setRemarksReq(found);
      setFocusedTicketRef(null);
    }
  }, [focusedTicketRef, requisitions, setFocusedTicketRef]);

  const toggleSelectId = (id) => {
    const key = String(id);
    setSelectedIds((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const exitSelection = () => {
    setIsSelecting(false);
    setSelectedIds([]);
  };

  const handleConfirmReturn = async (e) => {
    e?.preventDefault();
    if (!returnTarget || !returnFlaggedToMaintenance) return;
    setReturning(true);
    try {
      const res = await returnFlaggedToMaintenance(returnTarget.id, returnRemarks.trim());
      if (res?.ok) {
        toast?.('Request returned to Maintenance (Ongoing).', 'success');
        setReturnTarget(null);
        setReturnRemarks('');
      }
    } finally {
      setReturning(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (selectedIds.length === 0 || !archiveRequisition) return;
    setArchiving(true);
    let count = 0;
    try {
      const ids = [...selectedIds];
      for (const id of ids) {
        const ok = await archiveRequisition(id, { skipUndo: true, silent: true });
        if (ok) count += 1;
      }
      if (count > 0) {
        toast?.(count === 1 ? '1 record moved to Archive Center.' : `${count} records moved to Archive Center.`, 'success');
      } else {
        toast?.('Could not archive selected records. Please try again.', 'error');
      }
    } catch {
      toast?.('Could not archive selected records. Please try again.', 'error');
    } finally {
      setArchiving(false);
      setIsBulkArchiveOpen(false);
      exitSelection();
    }
  };

  const isMaintenance = currentUser?.role === 'maintenance' || currentUser?.role === 'technician';

  // Include all three flag types: replacement, disposal, and cannot_complete
  const flaggedRequests = useMemo(() => {
    return requisitions.filter(request => {
      const hasReplacementFlag = request.replacementFlag?.isFlagged;
      const hasDisposalFlag = request.maintenanceFlag?.type === 'Disposal';
      const hasCannotCompleteFlag =
        request.maintenanceFlag?.type === 'Cannot Complete' ||
        request.replacementFlag?.disposition === 'cannot_complete';
      if (!hasReplacementFlag && !hasDisposalFlag && !hasCannotCompleteFlag) return false;
      if (isAdmin || isMaintenance) return true;
      const flaggedBy = request.replacementFlag?.flaggedBy || request.maintenanceFlag?.flaggedBy || '';
      return (
        request.requesterEmail?.toLowerCase() === currentUser?.email?.toLowerCase() ||
        (currentUser?.name && flaggedBy.toLowerCase().includes(currentUser.name.toLowerCase()))
      );
    });
  }, [requisitions, isAdmin, isMaintenance, currentUser]);

  const replacementCount = useMemo(
    () => flaggedRequests.filter(r => getDisposition(r) === 'replacement').length,
    [flaggedRequests]
  );
  const disposalCount = useMemo(
    () => flaggedRequests.filter(r => getDisposition(r) === 'disposal').length,
    [flaggedRequests]
  );
  const cannotCompleteCount = useMemo(
    () => flaggedRequests.filter(r => getDisposition(r) === 'cannot_complete').length,
    [flaggedRequests]
  );

  const filteredRequests = useMemo(() => {
    return flaggedRequests.filter(req => {
      const disposition = getDisposition(req);
      const matchesDisposition = dispositionFilter === 'all' || disposition === dispositionFilter;
      const term = searchTerm.toLowerCase();
      const matchesSearch =
        !searchTerm ||
        String(req.controlNo || '').toLowerCase().includes(term) ||
        String(req.replacementFlag?.itemSpecs || req.title || '').toLowerCase().includes(term) ||
        String(req.replacementFlag?.reason || req.maintenanceFlag?.reason || '').toLowerCase().includes(term) ||
        String(req.location || '').toLowerCase().includes(term) ||
        String(req.replacementFlag?.flaggedBy || req.maintenanceFlag?.flaggedBy || '').toLowerCase().includes(term);
      return matchesDisposition && matchesSearch;
    });
  }, [flaggedRequests, dispositionFilter, searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [dispositionFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredRequests.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRequests = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return filteredRequests.slice(startIdx, startIdx + pageSize);
  }, [filteredRequests, safePage, pageSize]);

  return (
    <div>
      <PageHeader
        breadcrumbs={['Management', 'Asset Replacement']}
        title="Asset Replacement"
        description="Flagged equipment and assets requiring replacement, disposal, or contractor coordination (outside active system scope)"
        onBack={onBack}
        backLabel={backLabel}
      />

      {/* Filter Bar */}
      <div className="filter-bar" style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
        <select
          className="select-filter"
          value={dispositionFilter}
          onChange={(e) => setDispositionFilter(e.target.value)}
          aria-label="Filter by disposition"
        >
          <option value="all">All Items ({flaggedRequests.length})</option>
          <option value="replacement">For Replacement ({replacementCount})</option>
          <option value="disposal">For Disposal ({disposalCount})</option>
          <option value="cannot_complete">Cannot Complete ({cannotCompleteCount})</option>
        </select>

        <ListSearchField
          value={localSearch}
          onChange={setLocalSearch}
          placeholder="Search tracking no., item, location…"
          ariaLabel="Search replacement requests"
          style={{ flex: '1 1 200px', maxWidth: '320px' }}
        />

        {isAdmin && !isSelecting && filteredRequests.length > 0 && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => { setIsSelecting(true); setSelectedIds([]); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <CheckSquare size={14} /> Select
          </button>
        )}
      </div>

      {isSelecting && (() => {
        const visibleKeys = filteredRequests.map((r) => String(r.id_raw ?? r.id));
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
            onCancel={exitSelection}
            actionLabel="Archive"
            actionVariant="archive"
            isBusy={archiving}
          />
        );
      })()}

      {/* List */}
      <div className="content-card">
        <div className="card-header">
          <h2 className="card-title">Reported Items ({filteredRequests.length})</h2>
          <span style={{ fontSize: '12.5px', color: '#64748b', display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ background: '#eff6ff', color: '#1d4ed8', fontWeight: '700', padding: '2px 8px', borderRadius: '6px' }}>
              Replacement: {replacementCount}
            </span>
            <span style={{ background: 'var(--bg-muted)', color: '#475569', fontWeight: '700', padding: '2px 8px', borderRadius: '6px' }}>
              Disposal: {disposalCount}
            </span>
            {cannotCompleteCount > 0 && (
              <span style={{ background: '#fff7ed', color: '#c2410c', fontWeight: '700', padding: '2px 8px', borderRadius: '6px' }}>
                Cannot Complete: {cannotCompleteCount}
              </span>
            )}
          </span>
        </div>

        {filteredRequests.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#94a3b8' }}>
            <CheckCircle2 size={36} color="#059669" style={{ margin: '0 auto 10px auto' }} />
            <p style={{ margin: 0, fontWeight: '600', color: '#475569' }}>
              No flagged items matching current filter criteria.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '16px' }}>
            {pagedRequests.map(request => {
              const disposition = getDisposition(request);
              const borderColor =
                disposition === 'disposal' ? '#64748b'
                  : disposition === 'cannot_complete' ? '#ea580c'
                    : '#2563eb';
              const rowKey = String(request.id_raw ?? request.id);
              const isChecked = selectedIds.includes(rowKey);

              return (
                <div
                  key={request.id}
                  className={isChecked ? 'selection-row-selected' : undefined}
                  onClick={isSelecting ? () => toggleSelectId(rowKey) : undefined}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderLeft: `4px solid ${borderColor}`,
                    borderRadius: '12px',
                    padding: '18px 20px',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                    cursor: isSelecting ? 'pointer' : undefined
                  }}
                >
                  {/* Header row */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                      {isSelecting && (
                        <input
                          type="checkbox"
                          className="selection-checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectId(rowKey)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Select ${request.controlNo || request.ticket_no || request.id}`}
                          style={{ marginTop: '3px' }}
                        />
                      )}
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '14px', fontWeight: '800', color: '#001f9c' }}>
                            {request.controlNo || request.ticket_no || request.id}
                          </span>

                          {/* Type badge — disposition-aware label (Bug 6 fix) */}
                          <span style={{
                            background: '#fef2f2', color: '#b91c1c',
                            fontSize: '11px', fontWeight: '700',
                            padding: '2px 8px', borderRadius: '6px',
                            display: 'inline-flex', alignItems: 'center', gap: '4px'
                          }}>
                            <AlertTriangle size={12} />
                            {disposition === 'disposal'
                              ? 'Condemned Asset'
                              : disposition === 'cannot_complete'
                                ? 'Cannot Complete'
                                : 'Irreparable'}
                          </span>

                          {/* Disposition pill */}
                          <span style={{
                            background: disposition === 'disposal' ? 'var(--bg-sunken)' : (disposition === 'cannot_complete' ? '#fff7ed' : '#eff6ff'),
                            color: disposition === 'disposal' ? '#475569'
                              : disposition === 'cannot_complete' ? '#c2410c'
                                : '#1d4ed8',
                            border: `1px solid ${disposition === 'disposal' ? '#cbd5e1'
                              : disposition === 'cannot_complete' ? '#fed7aa'
                                : '#bfdbfe'}`,
                            fontSize: '11px', fontWeight: '800',
                            padding: '2px 8px', borderRadius: '6px',
                            display: 'inline-flex', alignItems: 'center', gap: '4px'
                          }}>
                            {disposition === 'disposal'
                              ? <><Trash2 size={12} /> For Disposal</>
                              : disposition === 'cannot_complete'
                                ? <><Clock size={12} /> External Contractor Needed</>
                                : <><Package size={12} /> For Replacement</>}
                          </span>
                        </div>

                        <h3 style={{ fontSize: '16px', fontWeight: '800', color: '#0f172a', margin: '4px 0 2px 0' }}>
                          {disposition === 'cannot_complete'
                            ? (request.maintenanceFlag?.scheduledWork || request.title || 'Pending Contractor Work')
                            : (request.replacementFlag?.itemSpecs || request.title || 'Condemned Asset')}
                        </h3>

                        <div style={{ fontSize: '12.5px', color: '#64748b', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                          <span><strong>Location:</strong> {request.location}</span>
                          <span><strong>Flagged By:</strong> {request.replacementFlag?.flaggedBy || request.maintenanceFlag?.flaggedBy || '—'}</span>
                          <span><strong>Date:</strong> {request.replacementFlag?.flaggedDate || request.maintenanceFlag?.flaggedDate || '—'}</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-sm"
                        onClick={() => setRemarksReq(request)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700 }}
                        title="View maintenance personnel remarks"
                      >
                        <Eye size={14} /> View Remarks
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setReturnTarget(request);
                            setReturnRemarks('');
                          }}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 700 }}
                          title="Return this request to Maintenance (Ongoing)"
                        >
                          <RotateCcw size={14} /> Return to Maintenance
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <Pagination
          page={safePage}
          pageSize={pageSize}
          totalItems={filteredRequests.length}
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />
      </div>

      {/* Maintenance Remarks Modal */}
      {remarksReq && (() => {
        const disposition = getDisposition(remarksReq);
        const flagReason = remarksReq.replacementFlag?.reason || remarksReq.maintenanceFlag?.reason || '';
        const techNotes = remarksReq.technicianNotes || '';
        const flaggedBy = remarksReq.replacementFlag?.flaggedBy || remarksReq.maintenanceFlag?.flaggedBy || 'Maintenance Personnel';
        const flaggedDate = remarksReq.replacementFlag?.flaggedDate || remarksReq.maintenanceFlag?.flaggedDate || '—';
        const itemSpecs = remarksReq.replacementFlag?.itemSpecs || '';
        const scheduledWork = remarksReq.maintenanceFlag?.scheduledWork || '';
        const scheduledDate = remarksReq.maintenanceFlag?.scheduledDate || '';
        const scheduledTime = remarksReq.maintenanceFlag?.scheduledTime || '';
        const showAdditionalNotes = Boolean(techNotes && techNotes.trim() && techNotes.trim() !== flagReason.trim());

        return (
          <Modal
            isOpen={Boolean(remarksReq)}
            onClose={() => setRemarksReq(null)}
            title={`Maintenance Remarks — ${remarksReq.controlNo || remarksReq.ticket_no || remarksReq.id}`}
            maxWidth="560px"
            footer={
              <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%', alignItems: 'center', gap: '8px' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRemarksReq(null)}>
                  Close
                </button>
              </div>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{
                background: 'var(--bg-sunken)',
                border: '1px solid var(--border-subtle, #e2e8f0)',
                borderRadius: '10px',
                padding: '12px 14px',
                fontSize: '12.5px',
                color: '#475569',
                display: 'grid',
                gap: '4px'
              }}>
                <div style={{ fontSize: '14px', fontWeight: '800', color: '#0f172a' }}>
                  {disposition === 'cannot_complete'
                    ? (scheduledWork || remarksReq.title || 'Pending Contractor Work')
                    : (itemSpecs || remarksReq.title || 'Condemned Asset')}
                </div>
                <div><strong>Location:</strong> {remarksReq.location || '—'}</div>
                <div><strong>Flagged By:</strong> {flaggedBy} · <strong>Date:</strong> {flaggedDate}</div>
              </div>

              <div style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle, #e2e8f0)',
                borderLeft: '4px solid #001f9c',
                borderRadius: '10px',
                padding: '14px 16px'
              }}>
                <div style={{ fontSize: '11.5px', fontWeight: '800', color: '#001f9c', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '6px' }}>
                  Maintenance Personnel Remarks
                </div>
                <div style={{ fontSize: '13.5px', color: '#0f172a', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                  {flagReason || techNotes || 'No remarks recorded by maintenance personnel.'}
                </div>
              </div>

              {itemSpecs && disposition === 'replacement' && (
                <div style={{
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  fontSize: '12.5px',
                  color: '#1e3a8a'
                }}>
                  <strong>Recommended Replacement / Unit Specs:</strong> {itemSpecs}
                </div>
              )}

              {disposition === 'cannot_complete' && (
                <div style={{
                  background: '#fff7ed',
                  border: '1px solid #fed7aa',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  fontSize: '12.5px',
                  color: '#9a3412'
                }}>
                  {scheduledDate ? (
                    <>
                      <strong>Proposed Follow-Up:</strong> {scheduledWork} on <strong>{scheduledDate}</strong>
                      {scheduledTime ? ` at ${scheduledTime}` : ''}
                    </>
                  ) : (
                    'Awaiting contractor coordination — no proposed date yet.'
                  )}
                </div>
              )}

              {showAdditionalNotes && (
                <div style={{
                  background: 'var(--bg-sunken)',
                  border: '1px solid var(--border-subtle, #e2e8f0)',
                  borderRadius: '10px',
                  padding: '10px 14px',
                  fontSize: '12.5px',
                  color: '#334155'
                }}>
                  <strong>Technician Work Log:</strong> {techNotes}
                </div>
              )}
            </div>
          </Modal>
        );
      })()}

      {/* Return to Maintenance Modal */}
      {returnTarget && (
        <Modal
          isOpen={Boolean(returnTarget)}
          onClose={() => !returning && setReturnTarget(null)}
          title={`Return to Maintenance — ${returnTarget.controlNo || returnTarget.ticket_no || returnTarget.id}`}
          maxWidth="480px"
        >
          <form onSubmit={handleConfirmReturn}>
            <p style={{ margin: '0 0 12px 0', fontSize: '13.5px', color: '#475569', lineHeight: 1.5 }}>
              This will move the request back to <strong>Ongoing</strong> in the assigned maintenance personnel&apos;s work queue and remove it from Asset Replacement.
            </p>
            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label className="form-label" htmlFor="return-maint-remarks">
                Note for Maintenance Personnel (Optional)
              </label>
              <textarea
                id="return-maint-remarks"
                className="form-input"
                rows={3}
                value={returnRemarks}
                onChange={(e) => setReturnRemarks(e.target.value)}
                placeholder="e.g., Replacement unit delivered — proceed with installation, or please re-inspect."
                disabled={returning}
                style={{ width: '100%', resize: 'vertical' }}
              />
            </div>
            <div className="form-actions-bar" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="btn btn-outline-primary btn-sm"
                onClick={() => setReturnTarget(null)}
                disabled={returning}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={returning}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <RotateCcw size={14} /> {returning ? 'Returning…' : 'Return to Maintenance'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      <ConfirmDialog
        isOpen={isBulkArchiveOpen}
        onClose={() => !archiving && setIsBulkArchiveOpen(false)}
        onConfirm={handleConfirmArchive}
        title={`Archive ${selectedIds.length === 1 ? 'Selected Item' : `${selectedIds.length} Selected Items`}?`}
        message={`Move ${selectedIds.length === 1 ? 'this selected record' : `these ${selectedIds.length} selected records`} to the Archive Center? You can restore them anytime from Archives.`}
        confirmText={archiving ? 'Archiving…' : `Archive (${selectedIds.length})`}
        cancelText="Cancel"
        isLoading={archiving}
      />
    </div>
  );
};

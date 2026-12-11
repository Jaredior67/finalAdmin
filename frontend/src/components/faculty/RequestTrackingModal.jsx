import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Edit,
  Printer,
  XCircle,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { StatusBadge } from '../common/StatusBadge';
import { formatTicketDate } from '../common/TimeGreeting';
import { useData } from '../../context/DataContext';
import { getRequestTrackingStage } from '../../utils/requestTracking';

const formatHistoryTime = (val) => {
  if (!val) return '';
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return String(val);
  return dt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

export const RequestTrackingModal = ({
  request,
  onClose,
  onRevise = null,
  onPrint = null,
}) => {
  const { fetchRequisitionDetail } = useData();
  const [liveDetail, setLiveDetail] = useState(null);

  const reqKey = request?.id_raw ?? request?.id ?? null;

  useEffect(() => {
    let active = true;
    setLiveDetail(null);
    if (!reqKey || typeof fetchRequisitionDetail !== 'function') return undefined;

    fetchRequisitionDetail(reqKey)
      .then((detail) => {
        if (active && detail) setLiveDetail(detail);
      })
      .catch(() => {});

    return () => { active = false; };
  }, [reqKey, fetchRequisitionDetail]);

  if (!request) return null;

  const ticket = {
    ...request,
    ...(liveDetail || {}),
    timeline: (liveDetail?.timeline && liveDetail.timeline.length > 0)
      ? liveDetail.timeline
      : (request.timeline || []),
  };

  const status = String(ticket.status || '').trim();
  const isDraft = status === 'Draft';
  const isReturned = status === 'Returned';
  const isRejected = status === 'Rejected';
  const isCompleted = status === 'Completed';
  const stageInfo = getRequestTrackingStage(ticket);

  const supervisorDone =
    Boolean(ticket.supervisorApproved) ||
    ['For Verification', 'Under Review', 'Pending Final Approval', 'Awaiting Signatures', 'Approved', 'Ongoing', 'In Progress', 'On Hold', 'Completed'].includes(status);

  const pdasDone =
    Boolean(ticket.adminApproved) ||
    ['Pending Final Approval', 'Awaiting Signatures', 'Approved', 'Ongoing', 'In Progress', 'On Hold', 'Completed'].includes(status);

  const approvedDone =
    Boolean(ticket.campusAdminApproved) ||
    ['Approved', 'Ongoing', 'In Progress', 'On Hold', 'Completed'].includes(status);

  const steps = [
    { key: 'submitted', label: 'Submitted', done: !isDraft, active: isDraft },
    {
      key: 'supervisor',
      label: 'Supervisor',
      done: supervisorDone,
      active: !supervisorDone && !isDraft && ['Pending', 'Pending Supervisor Approval', 'Returned'].includes(status),
    },
    {
      key: 'pdas',
      label: 'PDAS Review',
      done: pdasDone,
      active: !pdasDone && ['For Verification', 'Under Review'].includes(status),
    },
    {
      key: 'approved',
      label: ticket.assignedTo ? `Assigned (${ticket.assignedTo})` : 'Approved & Assigned',
      done: approvedDone,
      active: ['Pending Final Approval', 'Awaiting Signatures', 'Approved', 'Ongoing', 'In Progress', 'On Hold'].includes(status),
    },
    {
      key: 'completed',
      label: 'Completed',
      done: isCompleted,
      active: false,
    },
  ];

  const timelineRows = Array.isArray(ticket.timeline) ? ticket.timeline : [];

  return (
    <Modal
      isOpen={Boolean(request)}
      onClose={onClose}
      title={`Request Details: ${ticket.controlNo || ticket.id || ''}`}
      maxWidth="680px"
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
          >
            Close
          </button>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            {isReturned && onRevise && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onRevise(ticket)}
                style={{
                  background: '#d97706',
                  color: '#ffffff',
                  border: 'none',
                  fontWeight: '700',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Edit size={14} /> Revise Request
              </button>
            )}
            {onPrint && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onPrint(ticket)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Printer size={14} /> Print
              </button>
            )}
          </div>
        </div>
      }
    >
      <div>
        {/* Returned for revision notice */}
        {isReturned && (
          <div style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            borderRadius: '10px',
            padding: '14px 16px',
            marginBottom: '16px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#b45309', fontWeight: '700', fontSize: '13.5px', marginBottom: '6px' }}>
              <AlertTriangle size={17} /> Returned for Revision by {ticket.rejectionStage === 'supervisor' ? 'Immediate Supervisor' : 'PDAS Office'}
            </div>
            <div style={{ fontSize: '13px', color: '#92400e', lineHeight: 1.5, marginBottom: onRevise ? '10px' : 0 }}>
              <strong>Remarks:</strong> {ticket.rejectionRemarks || ticket.supervisorRemarks || ticket.adminRemarks || 'Please update the request details and resubmit.'}
            </div>
            {onRevise && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onRevise(ticket)}
                style={{
                  background: '#d97706',
                  color: '#ffffff',
                  border: 'none',
                  fontWeight: '700',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Edit size={14} /> Edit &amp; Resubmit Request
              </button>
            )}
          </div>
        )}

        {/* Disapproved / Rejected notice */}
        {isRejected && (
          <div style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '10px',
            padding: '14px 16px',
            marginBottom: '16px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#b91c1c', fontWeight: '700', fontSize: '13.5px', marginBottom: '4px' }}>
              <XCircle size={17} /> Request Disapproved
            </div>
            <div style={{ fontSize: '13px', color: '#991b1b', lineHeight: 1.5 }}>
              <strong>Remarks:</strong> {ticket.rejectionRemarks || ticket.campusAdminRemarks || 'This request was disapproved.'}
            </div>
          </div>
        )}

        {/* 5-step progress tracker */}
        <div style={{
          background: 'var(--bg-sunken)',
          border: '1px solid var(--border-subtle, #e2e8f0)',
          borderRadius: '12px',
          padding: '16px',
          marginBottom: '18px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '11.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Progress Tracker
            </span>
            <span style={{ fontSize: '12px', fontWeight: '600', color: '#001f9c' }}>
              {stageInfo.note}
            </span>
          </div>

          <div className="tracking-stepper-wrap">
            <div className="tracking-stepper-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '6px', textAlign: 'center' }}>
              {steps.map((s, idx) => {
                const circleBg = s.done ? '#10b981' : (s.active ? '#001f9c' : '#cbd5e1');
                return (
                  <div key={s.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0 }}>
                    <div style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      background: circleBg,
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '12px',
                      fontWeight: '700',
                      marginBottom: '6px',
                    }}>
                      {s.done ? <Check size={14} /> : idx + 1}
                    </div>
                    <span style={{
                      fontSize: '11px',
                      fontWeight: (s.done || s.active) ? '700' : '500',
                      color: (s.done || s.active) ? '#0f172a' : '#64748b',
                      lineHeight: 1.25,
                      wordBreak: 'break-word',
                    }}>
                      {s.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Request Details Grid */}
        <div className="form-grid-2-mobile" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '13px', marginBottom: '16px' }}>
          <div>
            <span style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase' }}>Subject</span>
            <div style={{ fontWeight: '700', color: '#0f172a' }}>{ticket.title || ticket.category}</div>
          </div>
          <div>
            <span style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase' }}>Facility Location</span>
            <div style={{ fontWeight: '600', color: '#0f172a' }}>{ticket.location || 'Campus Facilities'}</div>
          </div>
          <div>
            <span style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase' }}>Category</span>
            <div style={{ fontWeight: '600', color: '#0f172a' }}>{ticket.category || 'General'}</div>
          </div>
          <div>
            <span style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase' }}>Urgency</span>
            <div style={{ fontWeight: '600', color: '#0f172a' }}>{ticket.urgency || 'Medium'}</div>
          </div>
          <div>
            <span style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase' }}>Status</span>
            <div><StatusBadge status={ticket.status} /></div>
          </div>
          <div>
            <span style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase' }}>Date Filed</span>
            <div style={{ fontWeight: '600', color: '#334155' }}>{formatTicketDate(ticket.date)}</div>
          </div>
          <div>
            <span style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase' }}>Immediate Supervisor</span>
            <div style={{ fontWeight: '600', color: '#334155' }}>{ticket.immediateSupervisor || 'Unassigned'}</div>
          </div>
          <div>
            <span style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase' }}>Assigned Personnel</span>
            <div style={{ fontWeight: '600', color: ticket.assignedTo ? '#001f9c' : '#64748b' }}>
              {ticket.assignedTo || 'Pending Assignment'}
            </div>
          </div>
        </div>

        {/* Description */}
        <div style={{ paddingTop: '14px', borderTop: '1px solid var(--border-subtle, #e2e8f0)', marginBottom: '16px' }}>
          <div style={{ fontSize: '11.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>
            Work Description
          </div>
          <div style={{ fontSize: '13px', color: '#1e293b', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
            {ticket.description}
          </div>
        </div>

        {/* Attached Photo */}
        {ticket.photoUrl && (
          <div style={{ marginBottom: '16px' }}>
            <div style={{ fontSize: '11.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
              Attached Photo
            </div>
            <img
              src={ticket.photoUrl}
              alt={ticket.photoName || 'Attached issue'}
              style={{ maxWidth: '100%', maxHeight: '220px', borderRadius: '8px', border: '1px solid var(--border-subtle, #e2e8f0)', objectFit: 'contain' }}
            />
          </div>
        )}

        {/* Completion Photo */}
        {ticket.completionPhotoUrl && (
          <div style={{ marginBottom: '16px' }}>
            <div style={{ fontSize: '11.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
              Completion Photo
            </div>
            <img
              src={ticket.completionPhotoUrl}
              alt="Completed work"
              style={{ maxWidth: '100%', maxHeight: '220px', borderRadius: '8px', border: '1px solid var(--border-subtle, #e2e8f0)', objectFit: 'contain' }}
            />
          </div>
        )}

        {/* Replacement / Irreparable Flag */}
        {ticket.replacementFlag?.isFlagged && (
          <div style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '10px',
            padding: '12px 16px',
            color: '#991b1b',
            fontSize: '12.5px',
            marginBottom: '16px',
          }}>
            <div style={{ fontWeight: '700', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
              <AlertTriangle size={15} color="#dc2626" />
              Irreparable Item Flagged for Replacement
            </div>
            <div><strong>Reason:</strong> {ticket.replacementFlag.reason}</div>
            {ticket.replacementFlag.itemSpecs && (
              <div><strong>Recommended Unit:</strong> {ticket.replacementFlag.itemSpecs}</div>
            )}
          </div>
        )}

        {/* Activity Timeline */}
        <div style={{ paddingTop: '14px', borderTop: '1px solid var(--border-subtle, #e2e8f0)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: '700', color: '#475569', textTransform: 'uppercase', marginBottom: '10px' }}>
            <Clock size={13} />
            <span>Status History</span>
          </div>
          {timelineRows.length === 0 ? (
            <div style={{ fontSize: '12.5px', color: '#64748b' }}>
              Submitted on {formatTicketDate(ticket.date)} — currently {status}.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {timelineRows.map((entry, idx) => (
                <div
                  key={entry.id || idx}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '10px',
                    paddingBottom: idx < timelineRows.length - 1 ? '8px' : 0,
                    borderBottom: idx < timelineRows.length - 1 ? '1px solid var(--border-subtle, #e2e8f0)' : 'none',
                    fontSize: '12.5px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: '700', color: '#0f172a' }}>
                      {entry.to_status || entry.status || 'Update'}
                    </div>
                    {(entry.actor_name || entry.actor) && (
                      <div style={{ fontSize: '11.5px', color: '#64748b' }}>
                        {entry.actor_name || entry.actor}
                      </div>
                    )}
                    {(entry.remarks || entry.note) && (
                      <div style={{ fontSize: '12px', color: '#334155', marginTop: '2px' }}>
                        {entry.remarks || entry.note}
                      </div>
                    )}
                  </div>
                  <div style={{ fontSize: '11.5px', color: '#64748b', whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {formatHistoryTime(entry.created_at || entry.timestamp)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default RequestTrackingModal;

import React, { useEffect, useState } from 'react';
import {
  CheckCircle,
  AlertTriangle,
  Eye,
  CheckCircle2,
  Printer,
  Archive,
  FileSignature,
  Lock,
  RotateCcw
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { StatusBadge, UrgencyBadge } from '../common/StatusBadge';
import { Modal } from '../common/Modal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { JobRequestPrintSheet } from '../common/JobRequestPrintSheet';
import { PrintPortal } from '../common/PrintPortal';
import { PrintActionControls } from '../common/PrintActionControls';
import { LimitedTextArea } from '../common/LimitedTextArea';
import { TechnicianDropdownPicker } from '../common/TechnicianDropdownPicker';

const parseTimeMins = (val) => {
  if (!val) return null;
  const raw = String(val).trim();
  const m12 = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (m12) {
    let h = Number(m12[1]);
    const m = Number(m12[2]);
    const mer = m12[3].toUpperCase();
    if (mer === 'AM' && h === 12) h = 0;
    if (mer === 'PM' && h !== 12) h += 12;
    return h * 60 + m;
  }
  const m24 = raw.match(/^(\d{1,2}):(\d{2})/);
  if (m24) return Number(m24[1]) * 60 + Number(m24[2]);
  return null;
};

const formatTime12 = (val) => {
  const mins = typeof val === 'number' ? val : parseTimeMins(val);
  if (mins === null) return '';
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const mer = h24 >= 12 ? 'PM' : 'AM';
  return `${h24 % 12 || 12}:${String(m).padStart(2, '0')} ${mer}`;
};

const addOneHour = (timeStr) => {
  const mins = parseTimeMins(timeStr);
  if (mins === null) return '10:00';
  const next = Math.min(mins + 60, 23 * 60 + 59);
  return `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
};

const localTodayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const JobRequestReviewModal = ({
  req,
  onClose,
  onActionSuccess,
  onArchived,
}) => {
  const {
    requisitions = [],
    calendarEvents = [],
    users = [],
    reviewRequisition,
    approveRequisition,
    rejectRequisition,
    confirmSignatures,
    assignTechnician,
    sendForVerification,
    updateRequisitionStatus,
    archiveRequisition,
  } = useData();

  const [modalTab, setModalTab] = useState('details');
  const [assignee, setAssignee] = useState('');
  const [verifierId, setVerifierId] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledStartTime, setScheduledStartTime] = useState('09:00');
  const [scheduledEndTime, setScheduledEndTime] = useState('10:00');
  const [decisionError, setDecisionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [signaturesConfirmed, setSignaturesConfirmed] = useState(false);
  const [scanUrl, setScanUrl] = useState('');
  const [isPrintDocModalOpen, setIsPrintDocModalOpen] = useState(false);
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);

  // Keep selectedReq synced with the latest live copy in requisitions
  const selectedReq = req
    ? (requisitions.find((r) => String(r.id) === String(req.id)) || req)
    : null;

  const reqKey = req ? String(req.id) : '';
  useEffect(() => {
    if (!req) return;
    const mustExcludePrevious =
      (req.status === 'On Hold' && req.verificationStatus === 'invalid') ||
      req.assignmentStatus === 'declined';
    setAssignee(mustExcludePrevious ? '' : (req.assignedToId ? String(req.assignedToId) : ''));
    setVerifierId(mustExcludePrevious ? '' : (req.verifierId ? String(req.verifierId) : ''));
    setScheduledDate(req.scheduledDate || localTodayISO());
    const initStart = req.scheduledStartTime || '09:00';
    setScheduledStartTime(initStart);
    setScheduledEndTime(req.scheduledEndTime || addOneHour(initStart));
    setAdminNotes('');
    setDecisionError('');
    setSignaturesConfirmed(Boolean(req.signedFormScanUrl || req.signaturesConfirmed));
    setScanUrl(req.signedFormScanUrl || '');
    setConfirmArchiveOpen(false);
    setModalTab('details');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reqKey]);

  const technicians = (users || []).filter((u) =>
    u.role === 'technician' ||
    u.role === 'maintenance' ||
    u.userType === 'maintenance'
  );

  const getTechnicianWorkload = (tech) => {
    if (!tech) return null;
    const activeJobs = (requisitions || []).filter((r) => {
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
    return { status: 'available', label: 'Available (Ready for dispatch)', color: '#10b981', bgColor: '#d1fae5', activeCount: 0, isAvailable: true };
  };

  const getTechnicianConflict = (tech, dateStr, startStr, endStr, excludeReqId = null) => {
    if (!tech || !dateStr || !startStr || !endStr) return null;
    const startMin = parseTimeMins(startStr);
    const endMin = parseTimeMins(endStr);
    if (startMin === null || endMin === null || endMin <= startMin) return null;

    const techIdStr = String(tech.id || '');
    const techNameLow = String(tech.name || `${tech.firstName || ''} ${tech.lastName || ''}`).trim().toLowerCase();

    for (const r of (requisitions || [])) {
      if (excludeReqId && (String(r.id) === String(excludeReqId) || String(r.id_raw) === String(excludeReqId))) continue;
      if (r.isArchived) continue;
      if (!['Approved', 'Ongoing', 'In Progress'].includes(r.status)) continue;
      const rDate = String(r.scheduledDate || '').slice(0, 10);
      if (rDate !== dateStr) continue;
      const matchesTech =
        (r.assignedToId && String(r.assignedToId) === techIdStr) ||
        String(r.assignedTo || '') === techIdStr ||
        (techNameLow && String(r.assignedTo || '').trim().toLowerCase() === techNameLow);
      if (!matchesTech) continue;
      const rStart = parseTimeMins(r.scheduledStartTime);
      if (rStart === null) continue;
      const rEnd = parseTimeMins(r.scheduledEndTime) ?? Math.min(rStart + 60, 23 * 60 + 59);
      if (startMin < rEnd && rStart < endMin) {
        return {
          ref: r.controlNo || r.ticket_no || `#${r.id}`,
          timeLabel: `${formatTime12(rStart)}–${formatTime12(rEnd)}`,
          source: 'Job Request',
        };
      }
    }

    for (const ev of (calendarEvents || [])) {
      if (ev.status !== 'Scheduled') continue;
      const evDate = String(ev.date || ev.scheduledDate || '').slice(0, 10);
      if (evDate !== dateStr) continue;
      const matchesTech =
        (ev.assignedToId && String(ev.assignedToId) === techIdStr) ||
        (ev.assignedTo && String(ev.assignedTo) === techIdStr) ||
        (techNameLow && String(ev.inCharge || ev.inChargeName || '').trim().toLowerCase() === techNameLow);
      if (!matchesTech) continue;
      const parts = String(ev.time || ev.timeWindow || '08:00 AM - 12:00 PM').split(/\s*[-–—]\s*/);
      const evStart = parseTimeMins(parts[0]) ?? 8 * 60;
      const evEnd = parseTimeMins(parts[1]) ?? 12 * 60;
      if (startMin < evEnd && evStart < endMin) {
        return {
          ref: ev.title || 'Preventive Task',
          timeLabel: `${formatTime12(evStart)}–${formatTime12(evEnd)}`,
          source: 'Preventive Calendar',
        };
      }
    }
    return null;
  };

  const handleScheduleChange = (nextDate, nextStart, nextEnd) => {
    setScheduledDate(nextDate);
    setScheduledStartTime(nextStart);
    setScheduledEndTime(nextEnd);
    setDecisionError('');
    if (assignee) {
      const person = technicians.find((t) => String(t.id) === String(assignee));
      const conflict = getTechnicianConflict(person, nextDate, nextStart, nextEnd, selectedReq?.id);
      if (conflict) {
        setAssignee('');
        setDecisionError(`${person?.name || 'Selected technician'} is unavailable on ${nextDate} (${conflict.ref}, ${conflict.timeLabel}). Please choose another time or technician.`);
      }
    }
  };

  const handleClearInputs = () => {
    setAdminNotes('');
    setVerifierId('');
    setAssignee('');
    setScheduledDate(localTodayISO());
    setScheduledStartTime('09:00');
    setScheduledEndTime('10:00');
    setDecisionError('');
  };

  const hasClearableInput = Boolean(adminNotes.trim() || verifierId || assignee || decisionError);

  const runAction = async (label, action) => {
    if (!selectedReq) return;
    setBusy(true);
    setDecisionError('');
    try {
      const ok = await action();
      if (ok) {
        const ref = selectedReq.controlNo || selectedReq.ticket_no || selectedReq.id;
        onActionSuccess?.(`${ref} — ${label}`);
        onClose?.();
      }
    } finally {
      setBusy(false);
    }
  };

  const onBeginReview = () => runAction('placed under PDAS review.', () =>
    reviewRequisition(selectedReq.id, adminNotes || 'Placed under PDAS review.'));

  const onSendForVerification = () => {
    const person = technicians.find((t) => String(t.id) === String(verifierId));
    if (!person) {
      setDecisionError('Choose a maintenance personnel to inspect and verify this request on-site.');
      return;
    }
    return runAction(
      `sent to ${person.name} for on-site verification.`,
      () => sendForVerification(selectedReq.id, person.id, adminNotes)
    );
  };

  const onEndorse = () => runAction('endorsed to the Campus Administrator.', () =>
    approveRequisition(selectedReq.id, adminNotes || 'Endorsed by PDAS.'));

  const onReturn = () => runAction('returned to the requester.', () =>
    rejectRequisition(selectedReq.id, adminNotes || 'Returned to the requester for revision.'));

  const onRestore = () => runAction('restored to Pending.', () =>
    updateRequisitionStatus(selectedReq.id, 'Pending', 'PDAS Director', adminNotes || 'Revision received — returned to the approval chain.'));

  const onCloseReturned = () => runAction('closed.', () =>
    updateRequisitionStatus(selectedReq.id, 'Rejected', 'PDAS Director', adminNotes || 'Closed without further action.'));

  const onAssign = () => {
    if (!scheduledDate || !scheduledStartTime || !scheduledEndTime) {
      setDecisionError('Select the scheduled date, start time, and end time first.');
      return;
    }
    const startMin = parseTimeMins(scheduledStartTime);
    const endMin = parseTimeMins(scheduledEndTime);
    if (startMin === null || endMin === null || endMin <= startMin) {
      setDecisionError('End time must be later than start time.');
      return;
    }
    const person = technicians.find((t) => String(t.id) === String(assignee));
    if (!person) {
      setDecisionError('Choose an available maintenance person who will carry out the work.');
      return;
    }
    const conflict = getTechnicianConflict(person, scheduledDate, scheduledStartTime, scheduledEndTime, selectedReq?.id);
    if (conflict) {
      setDecisionError(`${person.name} is already assigned to ${conflict.ref} (${conflict.timeLabel}) on ${scheduledDate}. Choose another time or technician.`);
      return;
    }
    return runAction(
      `assigned to ${person.name} (${scheduledDate}, ${formatTime12(startMin)} – ${formatTime12(endMin)}).`,
      () => assignTechnician(selectedReq.id, person, person.id, scheduledDate, scheduledStartTime, scheduledEndTime)
    );
  };

  const onReleaseHold = () => runAction('released back to ongoing work.', () =>
    updateRequisitionStatus(selectedReq.id, 'Ongoing', 'PDAS Director', adminNotes || 'Released from hold.'));

  const stageFor = (r) => {
    switch (r?.status) {
      case 'Pending':
      case 'Pending Supervisor Approval':
        return {
          heading: 'PDAS Endorsement & Evaluation',
          note: 'Move this request into PDAS review to begin assessment, or return to requester if revision is required.',
          actions: [
            { key: 'review', label: 'Begin Review', icon: Eye, onClick: onBeginReview },
            { key: 'return', label: 'Return to Requester', icon: AlertTriangle, onClick: onReturn, variant: 'danger' },
          ],
        };
      case 'Under Review':
        if (r.verificationStatus === 'verified') {
          return {
            heading: 'PDAS Assessment — Verified On-Site',
            note: 'Maintenance has verified this request on-site. Endorsing routes this to the Campus Administrator for final approval.',
            actions: [
              { key: 'endorse', label: 'Endorse to Campus Administrator', icon: CheckCircle2, onClick: onEndorse },
              { key: 'return', label: 'Return to Requester', icon: AlertTriangle, onClick: onReturn, variant: 'danger' },
            ],
          };
        }
        return {
          heading: 'PDAS Assessment — Verification Required',
          note: 'Select a Maintenance personnel below to inspect and verify this request on-site before endorsing it to the Campus Administrator.',
          actions: [
            { key: 'send-verify', label: 'Send for Verification', icon: Eye, onClick: onSendForVerification },
            {
              key: 'endorse',
              label: 'Endorse to Campus Administrator',
              icon: CheckCircle2,
              onClick: onEndorse,
              disabled: true,
              title: 'On-site verification by Maintenance is required before endorsing to the Campus Administrator.',
            },
            { key: 'return', label: 'Return to Requester', icon: AlertTriangle, onClick: onReturn, variant: 'danger' },
          ],
        };
      case 'For Verification':
        return {
          heading: 'For On-Site Verification',
          note: r.verifierName
            ? `Assigned to ${r.verifierName} for on-site verification. Once verified valid, it will return to Under Review for endorsement.`
            : 'Waiting for Maintenance personnel to complete on-site verification.',
          actions: [
            { key: 'send-verify', label: 'Reassign Verifier', icon: Eye, onClick: onSendForVerification, variant: 'secondary' },
            { key: 'return', label: 'Return to Requester', icon: AlertTriangle, onClick: onReturn, variant: 'danger' },
          ],
        };
      case 'Pending Final Approval':
      case 'Awaiting Signatures':
        return {
          heading: 'Awaiting Final Approval',
          note: 'With the Campus Administrator. It returns to this queue once approved, and the work order is issued then.',
          actions: [],
        };
      case 'Approved':
        return {
          heading: 'Issue the Work Order',
          note: 'Assign the approved work. A control number is issued automatically.',
          actions: [
            { key: 'assign', label: 'Assign Work Order', icon: CheckCircle2, onClick: onAssign },
            { key: 'return', label: 'Return to Requester', icon: AlertTriangle, onClick: onReturn, variant: 'danger' },
          ],
        };
      case 'Ongoing':
        return {
          heading: 'Work in progress',
          note: 'Maintenance personnel are carrying out the work. The technician marks it complete.',
          actions: [],
        };
      case 'On Hold':
        if (r.verificationStatus === 'invalid' && !r.campusAdminApproved) {
          return {
            heading: 'On hold — flagged not valid',
            note: 'Maintenance personnel flagged this request as not valid during on-site verification. You can send it to another verifier, return it to the requester, or close the request.',
            actions: [
              { key: 'send-verify', label: 'Send to Another Verifier', icon: Eye, onClick: onSendForVerification },
              { key: 'return', label: 'Return to Requester', icon: AlertTriangle, onClick: onReturn, variant: 'secondary' },
              { key: 'close', label: 'Close Request', icon: AlertTriangle, onClick: onCloseReturned, variant: 'danger' },
            ],
          };
        }
        return {
          heading: r.verificationStatus === 'invalid' ? 'On hold — flagged not valid' : 'On hold',
          note: r.verificationStatus === 'invalid'
            ? 'Maintenance personnel flagged this request as not valid. You can assign another maintenance personnel, release it back to ongoing work, or return it to the requester.'
            : 'Assign another maintenance personnel, release the ticket to resume, or return it to the requester.',
          actions: [
            { key: 'assign', label: 'Assign Another Personnel', icon: CheckCircle2, onClick: onAssign },
            { key: 'hold', label: 'Release to Ongoing', icon: CheckCircle2, onClick: onReleaseHold, variant: 'secondary' },
            { key: 'return', label: 'Return to Requester', icon: AlertTriangle, onClick: onReturn, variant: 'danger' },
          ],
        };
      case 'Completed':
      case 'Rejected':
        return {
          heading: r.status === 'Completed' ? 'Closed — completed' : 'Closed — rejected',
          note: 'This record is closed. It cannot be moved; archive it or raise a new request.',
          actions: [],
        };
      case 'Returned':
        return {
          heading: 'Returned for revision',
          note: 'Sent back by a Supervisor, PDAS or the Campus Administrator — this is NOT a closed record. Restore it to Pending once the revision is in, or close it outright.',
          actions: [
            { key: 'restore', label: 'Restore to Pending', icon: CheckCircle2, onClick: onRestore },
            { key: 'close', label: 'Close Request', icon: AlertTriangle, onClick: onCloseReturned, variant: 'danger' },
          ],
        };
      default:
        return {
          heading: 'No action available',
          note: `"${r?.status}" is not a stage PDAS can act on.`,
          actions: [],
        };
    }
  };

  const stage = stageFor(selectedReq);

  return (
    <>
      <Modal
        isOpen={Boolean(selectedReq)}
        onClose={() => !busy && onClose?.()}
        title="Job Request Details"
        maxWidth="840px"
        footer={
          selectedReq ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onClose?.()}
                  disabled={busy}
                >
                  Close
                </button>
                {stage.actions.length > 0 && hasClearableInput && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleClearInputs}
                    disabled={busy}
                    title="Clear remarks, selected personnel, and schedule inputs"
                  >
                    <RotateCcw size={14} /> Clear
                  </button>
                )}
                {modalTab === 'form' && (
                  <>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setIsPrintDocModalOpen(true)}
                      disabled={busy}
                    >
                      <Printer size={14} /> Print
                    </button>
                    {!selectedReq.isArchived && (
                      <button
                        type="button"
                        className="btn btn-archive btn-sm"
                        onClick={() => setConfirmArchiveOpen(true)}
                        disabled={busy}
                        title="Move this request to the archive"
                      >
                        <Archive size={14} /> Archive
                      </button>
                    )}
                  </>
                )}
              </div>
              <div className="form-actions-bar" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginLeft: 'auto' }}>
                {stage.actions.map(({ key, label, icon: Icon, onClick, variant, disabled, title }) => (
                  <button
                    key={key}
                    type="button"
                    className={
                      variant === 'danger'
                        ? 'btn btn-danger btn-sm'
                        : variant === 'secondary'
                          ? 'btn btn-secondary btn-sm'
                          : 'btn btn-primary btn-sm'
                    }
                    onClick={onClick}
                    disabled={busy || Boolean(disabled)}
                    title={title}
                    style={disabled ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                  >
                    {Icon && <Icon size={14} />}
                    {busy ? 'Working…' : label}
                  </button>
                ))}
              </div>
            </div>
          ) : null
        }
      >
        {selectedReq && stage && (
          <div>
            {/* 1. Compact Record Header & Standard Underline Tabs */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
              paddingBottom: '10px',
              marginBottom: '14px',
              borderBottom: '1px solid var(--border-subtle, #e2e8f0)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span
                  title="System-assigned tracking number (read-only)"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '13.5px',
                    fontWeight: '700',
                    color: '#0f172a',
                    fontVariantNumeric: 'tabular-nums',
                    userSelect: 'all'
                  }}
                >
                  <Lock size={12} style={{ color: '#64748b', flexShrink: 0 }} aria-hidden="true" />
                  <span>{selectedReq.officialTrackingNo || selectedReq.controlNo || selectedReq.ticket_no || selectedReq.id}</span>
                </span>
                <StatusBadge status={selectedReq.status} />
                <UrgencyBadge urgency={selectedReq.urgency} />
              </div>

              <div
                role="tablist"
                aria-label="Job request view"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '16px',
                  borderBottom: '1px solid transparent'
                }}
              >
                {[
                  { id: 'details', label: 'Details' },
                  { id: 'form', label: 'Official Form' },
                ].map(({ id, label }) => {
                  const active = modalTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setModalTab(id)}
                      style={{
                        padding: '6px 2px',
                        border: 'none',
                        borderBottom: active ? '2px solid var(--primary, #001f9c)' : '2px solid transparent',
                        background: 'transparent',
                        fontSize: '13px',
                        fontWeight: active ? '700' : '500',
                        cursor: 'pointer',
                        color: active ? 'var(--primary, #001f9c)' : 'var(--text-muted, #64748b)',
                        transition: 'color 0.14s ease, border-color 0.14s ease'
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Subtle Institutional Progress Stepper */}
            {(() => {
              const steps = [
                { key: 'submitted', label: 'Submitted' },
                { key: 'review', label: 'PDAS Review' },
                { key: 'verify', label: 'Verification' },
                { key: 'final', label: 'Final Approval' },
                { key: 'work', label: 'Work Order' },
                { key: 'done', label: 'Completed' },
              ];
              const st = selectedReq.status;
              const isException = st === 'On Hold' || st === 'Returned' || st === 'Rejected';
              let activeIdx = 0;
              if (st === 'Pending' || st === 'Pending Supervisor Approval' || st === 'Draft') activeIdx = 0;
              else if (st === 'Under Review') activeIdx = selectedReq.verificationStatus === 'verified' ? 2 : 1;
              else if (st === 'For Verification') activeIdx = 2;
              else if (st === 'Pending Final Approval' || st === 'Awaiting Signatures') activeIdx = 3;
              else if (st === 'Approved' || st === 'Ongoing' || st === 'In Progress') activeIdx = 4;
              else if (st === 'Completed') activeIdx = 5;
              else if (st === 'On Hold') activeIdx = selectedReq.campusAdminApproved ? 4 : 2;
              else if (st === 'Returned' || st === 'Rejected') activeIdx = 1;

              return (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  overflowX: 'auto',
                  padding: '8px 2px 12px',
                  marginBottom: '12px',
                  borderBottom: '1px solid var(--border-subtle, #e2e8f0)'
                }}>
                  {steps.map((step, idx) => {
                    const isDone = idx < activeIdx || (st === 'Completed' && idx === 5) || (st === 'Under Review' && selectedReq.verificationStatus === 'verified' && idx <= 2);
                    const isCurrent = !isException && idx === activeIdx && st !== 'Completed';
                    return (
                      <React.Fragment key={step.key}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
                          <span style={{
                            width: '18px',
                            height: '18px',
                            borderRadius: '999px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '10.5px',
                            fontWeight: '700',
                            background: isCurrent ? 'var(--primary, #001f9c)' : isDone ? '#eef2ff' : 'var(--bg-sunken)',
                            color: isCurrent ? '#ffffff' : isDone ? 'var(--primary, #001f9c)' : 'var(--text-muted, #64748b)',
                            border: isCurrent ? 'none' : isDone ? '1px solid #c7d2fe' : '1px solid var(--border-subtle, #cbd5e1)'
                          }}>
                            {isDone ? <CheckCircle size={11} /> : idx + 1}
                          </span>
                          <span style={{
                            fontSize: '12px',
                            fontWeight: isCurrent ? '700' : isDone ? '600' : '500',
                            color: isCurrent ? 'var(--primary, #001f9c)' : isDone ? '#0f172a' : 'var(--text-muted, #64748b)',
                            whiteSpace: 'nowrap'
                          }}>
                            {step.label}
                          </span>
                        </div>
                        {idx < steps.length - 1 && (
                          <div style={{
                            flex: '1 1 16px',
                            minWidth: '10px',
                            height: '1px',
                            background: isDone ? '#c7d2fe' : 'var(--border-subtle, #e2e8f0)'
                          }} />
                        )}
                      </React.Fragment>
                    );
                  })}
                  {isException && (
                    <span style={{
                      marginLeft: '8px',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      fontSize: '11px',
                      fontWeight: '600',
                      background: '#fef2f2',
                      color: '#b91c1c',
                      border: '1px solid #fecaca',
                      flexShrink: 0
                    }}>
                      {st}
                    </span>
                  )}
                </div>
              );
            })()}

            {modalTab === 'details' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Request Overview */}
                <div style={{
                  padding: '16px 18px',
                  background: 'var(--bg-card, #ffffff)',
                  borderRadius: '12px',
                  border: '1px solid var(--border-subtle, #e2e8f0)'
                }}>
                  <div style={{ fontSize: '16px', fontWeight: '800', color: 'var(--text-primary, #0f172a)', marginBottom: '6px' }}>
                    {selectedReq.title || selectedReq.category}
                  </div>
                  {selectedReq.description && (
                    <p style={{
                      margin: '0 0 14px',
                      fontSize: '13.5px',
                      color: 'var(--text-secondary, #334155)',
                      lineHeight: 1.55,
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word'
                    }}>
                      {selectedReq.description}
                    </p>
                  )}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                    gap: '12px 16px',
                    paddingTop: '12px',
                    borderTop: '1px solid var(--border-subtle, #e2e8f0)',
                    fontSize: '12.5px'
                  }}>
                    <div>
                      <div style={{ color: 'var(--text-muted, #64748b)', fontSize: '11px', fontWeight: '600', marginBottom: '2px' }}>Location</div>
                      <div style={{ color: 'var(--text-primary, #0f172a)', fontWeight: '600' }}>{selectedReq.location || '—'}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted, #64748b)', fontSize: '11px', fontWeight: '600', marginBottom: '2px' }}>Requester</div>
                      <div style={{ color: 'var(--text-primary, #0f172a)', fontWeight: '600' }}>
                        {selectedReq.requestedBy || '—'}{selectedReq.department ? ` (${selectedReq.department})` : ''}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted, #64748b)', fontSize: '11px', fontWeight: '600', marginBottom: '2px' }}>Date Filed</div>
                      <div style={{ color: 'var(--text-primary, #0f172a)', fontWeight: '600' }}>{selectedReq.date || '—'}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted, #64748b)', fontSize: '11px', fontWeight: '600', marginBottom: '2px' }}>
                        {selectedReq.assignedTo ? 'Assigned Tech' : selectedReq.verifierName ? 'Site Verifier' : 'Category'}
                      </div>
                      <div style={{ color: 'var(--text-primary, #0f172a)', fontWeight: '600' }}>
                        {selectedReq.assignedTo || selectedReq.verifierName || selectedReq.category || '—'}
                      </div>
                    </div>
                  </div>
                  {selectedReq.completionPhotoUrl && (
                    <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle, #e2e8f0)', display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <img src={selectedReq.completionPhotoUrl} alt="Completed work" style={{ width: '52px', height: '52px', objectFit: 'cover', borderRadius: '8px', border: '1px solid var(--border-subtle, #cbd5e1)' }} />
                      <span style={{ fontSize: '12.5px', color: '#047857', fontWeight: '700' }}>Completion photo attached by technician</span>
                    </div>
                  )}
                </div>

                {/* Hardcopy Archive (Optional) */}
                {(selectedReq.status === 'Pending Final Approval' || selectedReq.status === 'Awaiting Signatures') && (
                  <div style={{ background: 'var(--bg-sunken)', border: '1px solid var(--border-subtle, #e2e8f0)', borderRadius: '12px', padding: '16px' }}>
                    <div style={{ fontWeight: '800', color: '#1e293b', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px' }}>
                      <FileSignature size={18} color="#001f9c" />
                      Hardcopy Archive &amp; Scanned Form Attachment (Optional)
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: '700', color: '#0f172a', marginBottom: '10px' }}>
                      <input
                        type="checkbox"
                        checked={signaturesConfirmed}
                        onChange={(e) => setSignaturesConfirmed(e.target.checked)}
                        style={{ width: '18px', height: '18px', accentColor: '#059669' }}
                      />
                      Record hardcopy QF-PDAS-DC-01 archive on file
                    </label>
                    <div className="form-group" style={{ marginBottom: '10px' }}>
                      <label className="form-label" style={{ fontSize: '12px' }}>Upload Scanned/Photographed Form or Reference (optional)</label>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          className="form-input"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              const reader = new FileReader();
                              reader.onloadend = () => setScanUrl(reader.result);
                              reader.readAsDataURL(file);
                            }
                          }}
                          style={{ fontSize: '12px', padding: '6px' }}
                        />
                        <input
                          type="text"
                          className="form-input"
                          placeholder="Or enter URL/reference link to scanned signed form..."
                          value={scanUrl.startsWith('data:') ? '' : scanUrl}
                          onChange={(e) => setScanUrl(e.target.value)}
                          style={{ fontSize: '12px' }}
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!signaturesConfirmed}
                      onClick={() => {
                        confirmSignatures(selectedReq.id, adminNotes || 'Signed hardcopy received and verified.', scanUrl);
                        onClose?.();
                      }}
                      style={{ opacity: signaturesConfirmed ? 1 : 0.5 }}
                    >
                      <CheckCircle size={15} />
                      Confirm Signatures → Send for Final Approval
                    </button>
                  </div>
                )}

                {selectedReq.replacementFlag?.isFlagged && (
                  <div style={{ background: '#fef2f2', border: '1.5px solid #fecaca', borderRadius: '12px', padding: '14px 16px', fontSize: '13px', color: '#991b1b' }}>
                    <div style={{ fontWeight: '800', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                      <AlertTriangle size={16} color="#dc2626" />
                      MARKED AS BEYOND REPAIR (NEEDS REPLACEMENT)
                    </div>
                    <div><strong>Defect Reason:</strong> {selectedReq.replacementFlag.reason}</div>
                    <div><strong>Recommended Replacement Specs:</strong> {selectedReq.replacementFlag.itemSpecs}</div>
                  </div>
                )}

                {/* Decision & Assignment Panel (omits redundant "Closed" box when ticket is already Completed/Rejected) */}
                {(stage.actions.length > 0 || (selectedReq.status !== 'Completed' && selectedReq.status !== 'Rejected') || selectedReq.verificationStatus === 'verified' || selectedReq.verificationStatus === 'invalid') && (
                  <div style={{
                    background: stage.actions.length ? 'var(--bg-sunken)' : 'var(--bg-card)',
                    border: '1px solid var(--border-subtle, #e2e8f0)',
                    borderRadius: '10px',
                    padding: '14px 16px'
                  }}>
                    {(stage.actions.length > 0 || (selectedReq.status !== 'Completed' && selectedReq.status !== 'Rejected')) && (
                      <>
                        <div style={{ fontWeight: '700', color: '#0f172a', fontSize: '14px', marginBottom: '3px' }}>
                          {stage.heading}
                        </div>
                        <div style={{ fontSize: '13px', color: '#475569', lineHeight: 1.5, marginBottom: (stage.actions.length > 0 || selectedReq.verificationStatus === 'verified' || selectedReq.verificationStatus === 'invalid') ? '12px' : 0 }}>
                          {stage.note}
                        </div>
                      </>
                    )}

                    {selectedReq.verificationStatus === 'verified' && (() => {
                      const rawRemark = String(selectedReq.verificationRemarks || '').trim();
                      const isRedundantRemark = !rawRemark || /^verified valid on-site\.?$/i.test(rawRemark);
                      return (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '9px 12px',
                          borderRadius: '8px',
                          background: '#f0fdf4',
                          border: '1px solid #bbf7d0',
                          color: '#166534',
                          fontSize: '12.5px',
                          lineHeight: 1.45,
                          marginBottom: stage.actions.length > 0 ? '12px' : 0
                        }}>
                          <CheckCircle2 size={15} style={{ flexShrink: 0, color: '#16a34a' }} aria-hidden="true" />
                          <span>
                            <strong>Verified on-site</strong>
                            {selectedReq.verifierName ? ` by ${selectedReq.verifierName}` : ''}
                            {!isRedundantRemark ? ` — ${rawRemark}` : '.'}
                          </span>
                        </div>
                      );
                    })()}

                  {selectedReq.verificationStatus === 'invalid' && (
                    <div role="alert" style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '12.5px', lineHeight: 1.5, marginBottom: stage.actions.length > 0 ? '14px' : 0 }}>
                      <strong>Flagged Not Valid by Maintenance Personnel:</strong>{' '}
                      {selectedReq.verificationRemarks || 'No remarks provided.'}
                    </div>
                  )}

                  {((selectedReq.status === 'Under Review' && selectedReq.verificationStatus !== 'verified') ||
                    selectedReq.status === 'For Verification' ||
                    (selectedReq.status === 'On Hold' && selectedReq.verificationStatus === 'invalid' && !selectedReq.campusAdminApproved)) && (
                      <div className="form-group" style={{ marginBottom: '12px' }}>
                        <label className="form-label">
                          {selectedReq.status === 'For Verification' ? 'Assigned Maintenance Verifier *' : 'Select Maintenance Personnel for Verification *'}
                        </label>
                        {(() => {
                          const isExcludedVerifier = (t) => {
                            if (selectedReq.status === 'On Hold' && selectedReq.verificationStatus === 'invalid') {
                              if (selectedReq.verifiedBy && String(t.id) === String(selectedReq.verifiedBy)) return true;
                              if (selectedReq.verifierId && String(t.id) === String(selectedReq.verifierId)) return true;
                            }
                            return false;
                          };
                          const verifierCandidates = technicians.filter((t) => !isExcludedVerifier(t));
                          const verifierOptions = verifierCandidates.map((t) => {
                            const name = t.name || `${t.firstName || ''} ${t.lastName || ''}`.trim();
                            const spec = t.specialization || t.title || 'General Maintenance';
                            const wl = getTechnicianWorkload(t);
                            const badgeText = wl.status === 'off_duty' ? 'Off Duty' : wl.activeCount > 0 ? `${wl.activeCount} active` : 'Available';
                            const badgeColor = wl.status === 'off_duty' ? '#dc2626' : wl.activeCount >= 3 ? '#d97706' : '#059669';
                            const badgeBg = wl.status === 'off_duty' ? '#fee2e2' : wl.activeCount >= 3 ? '#fef3c7' : '#d1fae5';
                            return { value: String(t.id), name, spec, conflict: false, badgeText, badgeColor, badgeBg, disabled: false };
                          });
                          return (
                            <TechnicianDropdownPicker
                              value={verifierId}
                              options={verifierOptions}
                              onChange={(val) => { setVerifierId(val); setDecisionError(''); }}
                              disabled={busy}
                              emptyMessage={
                                technicians.length === 0
                                  ? 'No maintenance accounts exist. Add one under User Accounts first.'
                                  : 'No other maintenance personnel available to verify.'
                              }
                            />
                          );
                        })()}
                        {decisionError && (
                          <div style={{ marginTop: '6px', fontSize: '12.5px', color: '#b91c1c', fontWeight: '600' }}>{decisionError}</div>
                        )}
                      </div>
                    )}

                  {(selectedReq.status === 'Approved' || (selectedReq.status === 'On Hold' && (selectedReq.campusAdminApproved || selectedReq.verificationStatus !== 'invalid'))) && (
                    <>
                      {selectedReq.assignmentStatus === 'declined' && selectedReq.assignmentDeclineRemarks && (
                        <div role="alert" style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '12.5px', lineHeight: 1.5, marginBottom: '12px' }}>
                          <strong>Previously declined by {selectedReq.lastDeclinedBy || 'maintenance personnel'}:</strong>{' '}
                          {selectedReq.assignmentDeclineRemarks}
                        </div>
                      )}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px', marginBottom: '12px' }}>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Scheduled Date *</label>
                          <input
                            type="date"
                            className="form-input"
                            value={scheduledDate}
                            onChange={(e) => handleScheduleChange(e.target.value, scheduledStartTime, scheduledEndTime)}
                            disabled={busy}
                          />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Start Time *</label>
                          <input
                            type="time"
                            className="form-input"
                            value={scheduledStartTime}
                            onChange={(e) => {
                              const nextStart = e.target.value;
                              const sMin = parseTimeMins(nextStart);
                              const eMin = parseTimeMins(scheduledEndTime);
                              const nextEnd = (sMin !== null && (eMin === null || eMin <= sMin)) ? addOneHour(nextStart) : scheduledEndTime;
                              handleScheduleChange(scheduledDate, nextStart, nextEnd);
                            }}
                            disabled={busy}
                          />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">End Time *</label>
                          <input
                            type="time"
                            className="form-input"
                            value={scheduledEndTime}
                            onChange={(e) => handleScheduleChange(scheduledDate, scheduledStartTime, e.target.value)}
                            disabled={busy}
                          />
                        </div>
                      </div>

                      <div className="form-group" style={{ marginBottom: '12px' }}>
                        <label className="form-label">Maintenance Personnel *</label>
                        {(() => {
                          const isExcludedPrevious = (t) => {
                            const tName = String(t.name || `${t.firstName || ''} ${t.lastName || ''}`).trim().toLowerCase();
                            if (selectedReq.status === 'On Hold' && selectedReq.verificationStatus === 'invalid') {
                              if (selectedReq.verifiedBy && String(t.id) === String(selectedReq.verifiedBy)) return true;
                              if (selectedReq.assignedToId && String(t.id) === String(selectedReq.assignedToId)) return true;
                              if (selectedReq.assignedTo && tName === String(selectedReq.assignedTo).trim().toLowerCase()) return true;
                            }
                            if (selectedReq.assignmentStatus === 'declined' && selectedReq.lastDeclinedBy) {
                              if (tName === String(selectedReq.lastDeclinedBy).trim().toLowerCase()) return true;
                            }
                            return false;
                          };
                          const assignableTechnicians = technicians.filter((t) => !isExcludedPrevious(t));
                          const scheduleSummary = scheduledDate
                            ? `${scheduledDate}${scheduledStartTime && scheduledEndTime ? ` · ${formatTime12(scheduledStartTime)} – ${formatTime12(scheduledEndTime)}` : ''}`
                            : '';
                          const technicianOptions = assignableTechnicians.map((t) => {
                            const name = t.name || `${t.firstName || ''} ${t.lastName || ''}`.trim();
                            const spec = t.specialization || t.title || 'General Maintenance';
                            const wl = getTechnicianWorkload(t);
                            const conflict = getTechnicianConflict(t, scheduledDate, scheduledStartTime, scheduledEndTime, selectedReq?.id);
                            const isOffDuty = wl.status === 'off_duty';
                            const isUnavailable = Boolean(conflict) || isOffDuty;
                            const badgeText = conflict ? 'Personnel Unavailable' : isOffDuty ? 'Personnel Unavailable (Off Duty)' : wl.activeCount > 0 ? `${wl.activeCount} active` : 'Available';
                            const badgeColor = isUnavailable ? '#dc2626' : wl.activeCount >= 3 ? '#d97706' : '#059669';
                            const badgeBg = isUnavailable ? '#fee2e2' : wl.activeCount >= 3 ? '#fef3c7' : wl.activeCount > 0 ? '#ecfdf5' : '#d1fae5';
                            return { value: String(t.id), name, spec, conflict, badgeText, badgeColor, badgeBg, disabled: isUnavailable };
                          });
                          return (
                            <TechnicianDropdownPicker
                              value={assignee}
                              options={technicianOptions}
                              onChange={(val) => { setAssignee(val); setDecisionError(''); }}
                              disabled={busy}
                              scheduleSummary={scheduleSummary}
                              emptyMessage={
                                technicians.length === 0
                                  ? 'No maintenance accounts exist. Add one under User Accounts first.'
                                  : 'No other maintenance personnel available to reassign.'
                              }
                            />
                          );
                        })()}
                        {decisionError && (
                          <div style={{ marginTop: '6px', fontSize: '12.5px', color: '#b91c1c', fontWeight: '600' }}>{decisionError}</div>
                        )}
                      </div>
                    </>
                  )}

                  {stage.actions.length > 0 && (
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <LimitedTextArea
                        id="admin-remarks"
                        label="Remarks"
                        rows={3}
                        value={adminNotes}
                        onChange={setAdminNotes}
                        placeholder="Optional notes recorded against this decision."
                        style={{ minHeight: '76px' }}
                      />
                    </div>
                  )}
                </div>
                )}
              </div>
            )}

            {modalTab === 'form' && (
              <div
                className="jr-preview-sheet-wrap"
                style={{
                  overflowX: 'auto',
                  padding: '18px',
                  background: 'var(--bg-sunken)',
                  borderRadius: '12px',
                  border: '1px solid var(--border-subtle, #e2e8f0)'
                }}
              >
                <JobRequestPrintSheet
                  req={{
                    ...selectedReq,
                    assignedTo: (() => {
                      const person = technicians.find((t) => String(t.id) === String(assignee));
                      return person ? (person.name || `${person.firstName} ${person.lastName}`.trim()) : selectedReq.assignedTo;
                    })(),
                    notes: adminNotes || selectedReq.notes,
                  }}
                />
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Print Sheet Modal */}
      <Modal
        isOpen={isPrintDocModalOpen}
        onClose={() => setIsPrintDocModalOpen(false)}
        onBack={() => setIsPrintDocModalOpen(false)}
        title="Official PDAS Job Request Form (QF-PDAS-DC-01)"
        maxWidth="800px"
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              {selectedReq?.controlNo || 'PENDING, issued when the work order is assigned'}
            </span>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIsPrintDocModalOpen(false)}>
                Close
              </button>
              <PrintActionControls
                title={`QF-PDAS-DC-01 — ${selectedReq?.controlNo || selectedReq?.id || 'Job Request'}`}
                filename={`QF-PDAS-DC-01_${selectedReq?.controlNo || selectedReq?.id || 'JobRequest'}.pdf`}
              />
            </div>
          </div>
        }
      >
        {selectedReq && (
          <div className="jr-preview-sheet-wrap">
            <JobRequestPrintSheet req={selectedReq} />
          </div>
        )}
      </Modal>
      {selectedReq && (
        <PrintPortal active={isPrintDocModalOpen}>
          <JobRequestPrintSheet req={selectedReq} />
        </PrintPortal>
      )}

      {/* Archive confirmation */}
      <ConfirmDialog
        isOpen={confirmArchiveOpen}
        onClose={() => !busy && setConfirmArchiveOpen(false)}
        onConfirm={async () => {
          if (!selectedReq) return;
          setBusy(true);
          try {
            const archivedId = selectedReq.id_raw ?? selectedReq.id;
            const archivedRef = selectedReq.controlNo || selectedReq.ticket_no || selectedReq.id;
            const success = await archiveRequisition(archivedId);
            if (success) {
              setConfirmArchiveOpen(false);
              onArchived?.(archivedRef, archivedId);
              onClose?.();
            }
          } finally {
            setBusy(false);
          }
        }}
        title="Archive Ticket?"
        message={selectedReq ? `Move ${selectedReq.controlNo || selectedReq.id} (${selectedReq.title || selectedReq.category}) to the archive? It will be hidden from active queues but kept in historical records.` : ''}
        confirmText="Archive Ticket"
        isDanger={false}
        isLoading={busy}
      />
    </>
  );
};

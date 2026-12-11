/**
 * Shared request search and lifecycle-stage helpers.
 * Keeps ticket lookup (JR-YYYY-XXXX and TRK-YYYY-XXXX) and human-readable
 * next-step labels consistent across dashboards and queues.
 */

export function matchesTicketSearch(req, rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return true;
  if (!req || typeof req !== 'object') return false;

  const fields = [
    req.controlNo,
    req.ticket_no,
    req.ticketNo,
    req.officialTrackingNo,
    req.official_tracking_no,
    req.id,
    req.id_raw,
    req.title,
    req.category,
    req.description,
    req.location,
    req.requestedBy,
    req.requesterName,
    req.clientName,
    req.department,
    req.office,
    req.assignedTo,
    req.assigned_to_name,
    req.status,
  ];

  return fields.some((val) => val != null && String(val).toLowerCase().includes(q));
}

export function getRequestTrackingStage(req) {
  const status = String(req?.status || '').trim();
  const assignee = String(req?.assignedTo || req?.assigned_to_name || '').trim();
  const verifier = String(req?.verifierName || req?.verifier_name || '').trim();
  const isVerified = String(req?.verificationStatus || req?.verification_status || '').toLowerCase() === 'verified';

  switch (status) {
    case 'Draft':
      return { step: 0, total: 6, note: 'Saved draft — not yet submitted' };
    case 'Pending':
    case 'Pending Supervisor Approval':
      return { step: 1, total: 6, note: 'Awaiting Immediate Supervisor' };
    case 'Returned':
      return { step: 1, total: 6, note: 'Returned to requester for revision' };
    case 'For Verification':
      return {
        step: 2,
        total: 6,
        note: verifier ? `On-site check by ${verifier}` : 'Awaiting maintenance verification',
      };
    case 'Under Review':
      return {
        step: 2,
        total: 6,
        note: isVerified ? 'Verified — ready for PDAS endorsement' : 'PDAS review (needs verification)',
      };
    case 'Pending Final Approval':
    case 'Awaiting Signatures':
      return { step: 3, total: 6, note: 'Awaiting Campus Administrator' };
    case 'Approved':
      return { step: 4, total: 6, note: 'Approved — ready to assign technician' };
    case 'Ongoing':
    case 'In Progress':
      return {
        step: 5,
        total: 6,
        note: assignee ? `Assigned to ${assignee}` : 'Work in progress',
      };
    case 'On Hold':
      return { step: 5, total: 6, note: 'On hold pending review or parts' };
    case 'Completed':
      return { step: 6, total: 6, note: 'Completed' };
    case 'Rejected':
      return { step: 6, total: 6, note: 'Disapproved / closed' };
    default:
      return { step: 1, total: 6, note: status || 'Submitted' };
  }
}

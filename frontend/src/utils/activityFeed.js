/**
 * Shared formatting and noise-filtering helpers for Recent Activity (Dashboard)
 * and Activity Log (AuditTrail).
 */

const HIDDEN_AUDIT_ACTIONS = new Set([
  'SYSTEM_BACKUP_EXPORTED',
  'system.backup.exported',
  'auth.login',
  'auth.logout',
  'auth.password_reset_otp_requested',
]);

const RECENT_ACTIVITY_EXCLUDED_PREFIXES = ['auth.', 'system.'];
const RECENT_ACTIVITY_EXCLUDED_ACTIONS = new Set([
  'SYSTEM_BACKUP_EXPORTED',
  'request.draft',
  'user.availability_updated',
]);

/**
 * Keeps meaningful accountability rows in the full Activity Log while removing
 * unwanted internal noise (backup dumps, OTP code generation, login/logout churn).
 */
export function isVisibleAuditEntry(item) {
  if (!item || typeof item !== 'object') return false;
  const action = String(item.action || '').trim();
  if (!action) return false;
  if (HIDDEN_AUDIT_ACTIONS.has(action)) return false;
  if (/^SYSTEM_/i.test(action) && action.toUpperCase().includes('BACKUP')) return false;
  return true;
}

/**
 * Stricter filter for the 5-item Recent Activity feed on the PDAS Dashboard:
 * focuses on facility, maintenance, approval, and CSM workflow activity.
 */
export function isOperationalActivity(item) {
  if (!isVisibleAuditEntry(item)) return false;
  const action = String(item.action || '').trim();
  const lower = action.toLowerCase();
  if (RECENT_ACTIVITY_EXCLUDED_ACTIONS.has(action) || RECENT_ACTIVITY_EXCLUDED_ACTIONS.has(lower)) {
    return false;
  }
  if (RECENT_ACTIVITY_EXCLUDED_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return false;
  }
  return true;
}

/**
 * Safely parse JSON detail payloads when present.
 */
export function parseAuditDetailsJson(rawDetails) {
  if (!rawDetails) return null;
  if (typeof rawDetails === 'object') return rawDetails;
  const str = String(rawDetails).trim();
  if (!str.startsWith('{') && !str.startsWith('[')) return null;
  try {
    const parsed = JSON.parse(str);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Cross-browser relative time formatter (handles MySQL "YYYY-MM-DD HH:mm:ss" cleanly on iOS/Android).
 */
export function formatRelativeTime(dateStr, nowMs = Date.now()) {
  if (!dateStr) return '';
  const parsed = new Date(String(dateStr).replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) return '';
  const diffSec = Math.floor((nowMs - parsed.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

/**
 * Human-readable label, subtitle, and status dot color for Recent Activity items.
 * Never leaks raw JSON strings to the UI.
 */
export function formatRecentActivity(item) {
  const actor = String(item?.actor_name || '').trim() || 'System';
  const action = String(item?.action || '').trim();
  const jsonDetails = parseAuditDetailsJson(item?.details);
  const plainDetails = !jsonDetails && typeof item?.details === 'string' ? item.details.trim() : '';

  const ticketRef =
    item?.official_tracking_no ||
    item?.ticket_no ||
    jsonDetails?.official_tracking_no ||
    jsonDetails?.ticket_no ||
    '';

  const sub = `By ${actor}`;

  // Handle dynamic status transition actions like "request.status.Completed" / "request.status.On Hold"
  if (action.startsWith('request.status.')) {
    const statusName = action.slice('request.status.'.length).trim() || 'Updated';
    const isCompleted = statusName.toLowerCase() === 'completed';
    const isWarning = /hold|returned/i.test(statusName);
    const isDanger = /rejected/i.test(statusName);
    return {
      text: isCompleted
        ? (ticketRef ? `Work completed: ${ticketRef}` : 'Maintenance work completed')
        : (ticketRef ? `Marked ${statusName}: ${ticketRef}` : `Request marked ${statusName}`),
      sub,
      dotColor: isCompleted ? '#059669' : (isDanger ? '#dc2626' : (isWarning ? '#d97706' : '#0284c7')),
    };
  }

  switch (action) {
    case 'request.submitted':
      return {
        text: ticketRef ? `New request filed: ${ticketRef}` : 'New request filed',
        sub,
        dotColor: '#2563eb',
      };
    case 'request.supervisor.approved':
      return {
        text: ticketRef ? `Supervisor endorsed: ${ticketRef}` : 'Supervisor endorsed request',
        sub,
        dotColor: '#059669',
      };
    case 'request.supervisor.returned':
      return {
        text: ticketRef ? `Supervisor returned: ${ticketRef}` : 'Supervisor returned request',
        sub,
        dotColor: '#d97706',
      };
    case 'request.sent_for_verification':
    case 'request.verification.sent':
      return {
        text: ticketRef ? `Sent for on-site verification: ${ticketRef}` : 'Sent for on-site verification',
        sub,
        dotColor: '#0284c7',
      };
    case 'request.verified':
    case 'request.verification.verified':
      return {
        text: ticketRef ? `Verified valid on-site: ${ticketRef}` : 'Request verified valid on-site',
        sub,
        dotColor: '#059669',
      };
    case 'request.verification.invalid':
      return {
        text: ticketRef ? `Flagged not valid (On Hold): ${ticketRef}` : 'Request flagged not valid',
        sub,
        dotColor: '#d97706',
      };
    case 'request.admin.approved':
      return {
        text: ticketRef ? `PDAS Director endorsed: ${ticketRef}` : 'PDAS Director endorsed request',
        sub,
        dotColor: '#059669',
      };
    case 'request.admin.returned':
      return {
        text: ticketRef ? `PDAS Director returned: ${ticketRef}` : 'PDAS Director returned request',
        sub,
        dotColor: '#d97706',
      };
    case 'request.approver.approved':
      return {
        text: ticketRef ? `Campus Admin approved: ${ticketRef}` : 'Campus Admin final approval granted',
        sub,
        dotColor: '#059669',
      };
    case 'request.approver.rejected':
      return {
        text: ticketRef ? `Campus Admin disapproved: ${ticketRef}` : 'Campus Admin disapproved request',
        sub,
        dotColor: '#dc2626',
      };
    case 'request.assigned':
      return {
        text: ticketRef ? `Maintenance assigned: ${ticketRef}` : 'Maintenance personnel assigned',
        sub,
        dotColor: '#4338ca',
      };
    case 'request.assignment.accepted':
      return {
        text: ticketRef ? `Assignment accepted: ${ticketRef}` : 'Maintenance accepted assignment',
        sub,
        dotColor: '#059669',
      };
    case 'request.assignment.declined':
      return {
        text: ticketRef ? `Assignment declined: ${ticketRef}` : 'Maintenance declined assignment',
        sub,
        dotColor: '#d97706',
      };
    case 'request.completed':
      return {
        text: ticketRef ? `Work completed: ${ticketRef}` : 'Maintenance work completed',
        sub,
        dotColor: '#059669',
      };
    case 'request.status_change':
      return {
        text: ticketRef ? `Status updated: ${ticketRef}` : 'Request status updated',
        sub,
        dotColor: '#0284c7',
      };
    case 'request.requester.revised':
      return {
        text: ticketRef ? `Requester revised: ${ticketRef}` : 'Requester revised request',
        sub,
        dotColor: '#2563eb',
      };
    case 'request.replacement_flag':
      return {
        text: ticketRef ? `Asset flag recorded: ${ticketRef}` : 'Asset replacement/disposal flagged',
        sub,
        dotColor: '#d97706',
      };
    case 'request.archived':
      return {
        text: ticketRef ? `Archived request: ${ticketRef}` : 'Request archived',
        sub,
        dotColor: '#64748b',
      };
    case 'request.unarchived':
      return {
        text: ticketRef ? `Restored request: ${ticketRef}` : 'Request restored from archive',
        sub,
        dotColor: '#0f766e',
      };
    case 'csm_evaluation_submitted': {
      const docCode = jsonDetails?.csm_doc_code || '';
      const label = [docCode, ticketRef].filter(Boolean).join(' · ');
      return {
        text: label ? `CSM feedback submitted: ${label}` : 'Client satisfaction feedback submitted',
        sub,
        dotColor: '#059669',
      };
    }
    case 'preventive.scheduled':
      return {
        text: plainDetails ? `Preventive task scheduled: ${plainDetails}` : 'Preventive maintenance scheduled',
        sub,
        dotColor: '#0891b2',
      };
    case 'preventive.completed':
      return {
        text: plainDetails ? `Preventive task completed: ${plainDetails}` : 'Preventive maintenance completed',
        sub,
        dotColor: '#059669',
      };
    case 'preventive.updated':
      return {
        text: plainDetails ? `Preventive task updated: ${plainDetails}` : 'Preventive maintenance updated',
        sub,
        dotColor: '#0891b2',
      };
    case 'preventive.removed':
      return {
        text: plainDetails ? `Preventive task removed: ${plainDetails}` : 'Preventive maintenance removed',
        sub,
        dotColor: '#64748b',
      };
    case 'user.created':
      return { text: 'New user account created', sub, dotColor: '#6d28d9' };
    case 'user.updated':
      return { text: 'User account updated', sub, dotColor: '#6d28d9' };
    case 'user.activated':
      return { text: 'User account reactivated', sub, dotColor: '#059669' };
    case 'user.deactivated':
      return { text: 'User account deactivated', sub, dotColor: '#dc2626' };
    case 'registration.approved':
      return { text: 'Account registration approved', sub, dotColor: '#059669' };
    case 'registration.rejected':
      return { text: 'Account registration rejected', sub, dotColor: '#dc2626' };
    case 'org_unit.created':
      return {
        text: jsonDetails?.name ? `Office/Dept created: ${jsonDetails.name}` : 'Office/Department created',
        sub,
        dotColor: '#1d4ed8',
      };
    case 'org_unit.updated':
      return {
        text: jsonDetails?.name ? `Office/Dept updated: ${jsonDetails.name}` : 'Office/Department updated',
        sub,
        dotColor: '#1d4ed8',
      };
    default: {
      const cleanAction = action
        .replace(/^(request|user|org_unit|preventive|registration)\./i, '')
        .replace(/[._]+/g, ' ')
        .trim();
      const prettyAction = cleanAction
        ? cleanAction.charAt(0).toUpperCase() + cleanAction.slice(1)
        : 'Activity recorded';
      return {
        text: ticketRef ? `${prettyAction}: ${ticketRef}` : prettyAction,
        sub,
        dotColor: '#64748b',
      };
    }
  }
}

import pool from '../config/db.js';
import { notifyUsers } from './notificationService.js';

/**
 * Per-status idle thresholds (in hours) and notification templates for
 * automated "in case they forgot" follow-up reminders on active job requests.
 */
export const REQUEST_REMINDER_RULES = {
  'Pending Supervisor Approval': {
    minIdleHours: 24,
    title: 'Reminder: Supervisor Approval Pending',
    link: '/supervisor-dashboard',
    ctaLabel: 'Review Pending Approvals',
    buildMessage: (ref, hrs) =>
      `Follow-up reminder: Job request ${ref} has been awaiting your supervisor approval for ${hrs} hours.`,
  },
  Pending: {
    minIdleHours: 24,
    title: 'Reminder: Job Request Awaiting PDAS Review',
    link: '/job-requests',
    ctaLabel: 'Open Job Requests',
    buildMessage: (ref, hrs) =>
      `Follow-up reminder: Job request ${ref} has been pending PDAS review for ${hrs} hours.`,
  },
  'Under Review': {
    minIdleHours: 24,
    title: 'Reminder: Job Request Awaiting PDAS Review',
    link: '/job-requests',
    ctaLabel: 'Open Job Requests',
    buildMessage: (ref, hrs) =>
      `Follow-up reminder: Job request ${ref} has remained under PDAS review for ${hrs} hours without action.`,
  },
  'For Verification': {
    minIdleHours: 24,
    title: 'Reminder: Site Verification Pending',
    link: '/tech-tasks',
    ctaLabel: 'Open Work Queue',
    buildMessage: (ref, hrs) =>
      `Follow-up reminder: Job request ${ref} has been awaiting on-site verification for ${hrs} hours.`,
  },
  'Pending Final Approval': {
    minIdleHours: 24,
    title: 'Reminder: Final Approval Pending',
    link: '/campus-admin-dashboard',
    ctaLabel: 'Review Final Approvals',
    buildMessage: (ref, hrs) =>
      `Follow-up reminder: Job request ${ref} has been awaiting Campus Administrator final approval for ${hrs} hours.`,
  },
  'Awaiting Signatures': {
    minIdleHours: 48,
    title: 'Reminder: Signed Form Submission Pending',
    link: '/faculty-staff-portal',
    ctaLabel: 'View My Requests',
    buildMessage: (ref, hrs) =>
      `Follow-up reminder: Job request ${ref} has been awaiting signed form submission for ${hrs} hours.`,
  },
  Approved: {
    minIdleHours: 24,
    title: 'Reminder: Approved Work Order Waiting to Start',
    link: '/tech-tasks',
    ctaLabel: 'Open Work Queue',
    buildMessage: (ref, hrs) =>
      `Follow-up reminder: Approved work order ${ref} has been waiting to start for ${hrs} hours.`,
  },
  Ongoing: {
    minIdleHours: 72,
    title: 'Reminder: Ongoing Work Order Follow-Up',
    link: '/tech-tasks',
    ctaLabel: 'Update Work Order',
    buildMessage: (ref, hrs) =>
      `Follow-up reminder: Ongoing work order ${ref} has had no status update for ${hrs} hours. Please update progress or mark it completed if finished.`,
  },
};

const ACTIONABLE_STATUSES = Object.keys(REQUEST_REMINDER_RULES);

/**
 * Resolve target user IDs for a given idle job request row.
 */
function resolveRecipientsForRequest(row, rolePools) {
  const { status } = row;
  if (status === 'Pending Supervisor Approval') {
    return row.supervisor_id ? [row.supervisor_id] : [];
  }
  if (status === 'Pending' || status === 'Under Review') {
    return rolePools.admins;
  }
  if (status === 'For Verification') {
    if (row.verifier_id) return [row.verifier_id];
    if (row.assigned_to) return [row.assigned_to];
    return rolePools.maintenance;
  }
  if (status === 'Pending Final Approval') {
    return rolePools.campusAdmins;
  }
  if (status === 'Awaiting Signatures') {
    return row.requester_id ? [row.requester_id] : [];
  }
  if (status === 'Approved' || status === 'Ongoing') {
    return row.assigned_to ? [row.assigned_to] : [];
  }
  return [];
}

/**
 * Scan active, non-archived job requests that have sat idle past their
 * stage threshold and send cooldown-protected (24h) follow-up reminders
 * in-app and via Gmail (through notifyUsers).
 */
export async function runAutomatedRequestReminders(connOrPool = pool) {
  try {
    const placeholders = ACTIONABLE_STATUSES.map(() => '?').join(', ');
    const [idleRows] = await connOrPool.query(
      `SELECT jr.id,
              jr.ticket_no,
              jr.official_tracking_no,
              jr.status,
              jr.requester_id,
              jr.supervisor_id,
              jr.verifier_id,
              jr.assigned_to,
              TIMESTAMPDIFF(HOUR, COALESCE(jr.updated_at, jr.created_at), NOW()) AS idle_hours
       FROM job_requests jr
       WHERE jr.is_archived = FALSE
         AND jr.status IN (${placeholders})
         AND TIMESTAMPDIFF(HOUR, COALESCE(jr.updated_at, jr.created_at), NOW()) >= 24`,
      ACTIONABLE_STATUSES
    );

    if (!idleRows || idleRows.length === 0) return;

    const candidates = idleRows.filter((row) => {
      const rule = REQUEST_REMINDER_RULES[row.status];
      return rule && Number(row.idle_hours) >= rule.minIdleHours;
    });
    if (candidates.length === 0) return;

    const [roleRows] = await connOrPool.query(
      "SELECT id, role FROM users WHERE status = 'active' AND role IN ('admin', 'campus_admin', 'maintenance', 'technician')"
    );
    const rolePools = {
      admins: roleRows.filter((u) => u.role === 'admin').map((u) => u.id),
      campusAdmins: roleRows.filter((u) => u.role === 'campus_admin').map((u) => u.id),
      maintenance: roleRows.filter((u) => u.role === 'maintenance' || u.role === 'technician').map((u) => u.id),
    };

    const allTargetIds = [
      ...new Set(candidates.flatMap((row) => resolveRecipientsForRequest(row, rolePools)).filter(Boolean)),
    ];
    if (allTargetIds.length === 0) return;

    // Fetch follow-up reminders sent in the last 24 hours to enforce 1 reminder/24h per ticket+stage
    const [recentReminders] = await connOrPool.query(
      `SELECT user_id, title, message
       FROM notifications
       WHERE user_id IN (?)
         AND title LIKE 'Reminder:%'
         AND created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
      [allTargetIds]
    );

    const remindedKeys = new Set();
    for (const notif of recentReminders || []) {
      for (const row of candidates) {
        const ref = row.official_tracking_no || row.ticket_no;
        if (ref && String(notif.message || '').includes(ref)) {
          remindedKeys.add(`${notif.user_id}:${ref}:${notif.title}`);
        }
      }
    }

    for (const row of candidates) {
      const rule = REQUEST_REMINDER_RULES[row.status];
      const ref = row.official_tracking_no || row.ticket_no || `#${row.id}`;
      const targetIds = [...new Set(resolveRecipientsForRequest(row, rolePools).filter(Boolean))];
      const recipients = targetIds.filter(
        (uid) => !remindedKeys.has(`${uid}:${ref}:${rule.title}`)
      );
      if (recipients.length === 0) continue;

      const message = rule.buildMessage(ref, Math.floor(Number(row.idle_hours)));
      await notifyUsers(
        connOrPool,
        recipients,
        rule.title,
        message,
        rule.link,
        { ctaLabel: rule.ctaLabel }
      );
      for (const uid of recipients) {
        remindedKeys.add(`${uid}:${ref}:${rule.title}`);
      }
      console.log(`[reminder] Sent idle request follow-up (${row.status}) for ${ref} to ${recipients.length} recipient(s)`);
    }
  } catch (err) {
    console.warn('[reminder] Error running idle job request reminder scan:', err.message);
  }
}

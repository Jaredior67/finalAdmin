/**
 * Pull a ticket reference out of any notification shape: explicit fields first,
 * then tracking numbers embedded in title/text, then backend links like
 * "/job-requests/123".
 */
export const extractTicketRef = (n) => {
  if (!n) return null;
  if (n.ticketRef || n.controlNo || n.ticket_no || n.reqId) {
    return String(n.ticketRef || n.controlNo || n.ticket_no || n.reqId).trim();
  }
  const haystack = `${n.title || ''} ${n.text || ''} ${n.message || ''}`;
  const tracked = haystack.match(/([A-Z]{2,4}-\d{4}-\d+|REQ-[A-Z0-9-]+|JR-[A-Z0-9-]+|TKT-[A-Z0-9-]+|TRK-[A-Z0-9-]+)/i);
  if (tracked) return tracked[0].replace(/[.,:;)]+$/, '').trim();
  const linkMatch = String(n.link || '').match(/(?:job-requests|job_requests|requests)\/([^/?#]+)/);
  if (linkMatch) return decodeURIComponent(linkMatch[1]).replace(/[.,:;)]+$/, '').trim();
  return null;
};

/**
 * Resolve the target tab and optional ticket reference for a notification click
 * based on the current user's role flags.
 */
export const resolveNotificationTarget = (
  n,
  { isSuperAdmin = false, isCampusAdmin = false, isMaintenance = false, isFacultyOrStaff = false, isSupervisor = false } = {}
) => {
  const link = String(n?.link || '').toLowerCase();
  const title = String(n?.title || '').toLowerCase();
  const text = String(n?.text || n?.message || '').toLowerCase();

  const defaultDashboardTab = isSuperAdmin
    ? 'superadmin-dashboard'
    : isCampusAdmin
      ? 'campus-admin-dashboard'
      : isMaintenance
        ? 'tech-dashboard'
        : isFacultyOrStaff
          ? 'faculty-dashboard'
          : 'executive-dashboard';

  const defaultTicketsTab = isSuperAdmin
    ? 'superadmin-dashboard'
    : isCampusAdmin
      ? 'campus-admin-dashboard'
      : isMaintenance
        ? 'tech-tasks'
        : isFacultyOrStaff
          ? 'faculty-history'
          : 'job-requests';

  // 1. Messages / Chat (checked before extractTicketRef so a DM subject
  // containing a ticket code still opens Messages rather than Job Requests)
  if (
    link.includes('/messages') ||
    link.includes('/communication-box') ||
    title.startsWith('new message') ||
    title.startsWith('reply:') ||
    title.startsWith('new contact inquiry') ||
    text.includes('sent a direct message')
  ) {
    const tab = isFacultyOrStaff
      ? 'faculty-messages'
      : isMaintenance
        ? 'tech-messages'
        : 'communication-box';
    return { tab, ticketRef: null };
  }

  // 2. Replacement requests (checked before generic ticketRef so flagged-asset
  // notifications with a ticket code still open Asset Replacement directly)
  if (link.includes('replacement') || title.includes('replacement')) {
    const tab = isCampusAdmin || isSuperAdmin ? defaultDashboardTab : 'replacement-requests';
    return { tab, ticketRef: extractTicketRef(n) };
  }

  // 3. Job request tickets
  const ref = extractTicketRef(n);
  if (ref) {
    let tab = defaultTicketsTab;
    if (
      isSupervisor &&
      (title.includes('supervisor') ||
        title.includes('endorse') ||
        text.includes('endorse') ||
        text.includes('supervisee') ||
        text.includes('team member'))
    ) {
      tab = 'supervisor-queue';
    }
    return { tab, ticketRef: ref };
  }

  // 4. Supervisor assignment
  if (
    title.includes('supervisor assigned') ||
    title.includes('team member assigned') ||
    title.includes('supervision assigned') ||
    (title.includes('supervisor') && (text.includes('assigned as your') || text.includes('assigned under your')))
  ) {
    return { tab: isSupervisor ? 'supervisor-queue' : 'settings', ticketRef: null };
  }

  // 5. User registration / account approval (user-management is SuperAdmin-only)
  if (link.includes('/users') || link.includes('registration') || title.includes('registration')) {
    return { tab: isSuperAdmin ? 'user-management' : defaultDashboardTab, ticketRef: null };
  }

  // 6. Preventive maintenance schedule
  if (link.includes('preventive') || title.includes('preventive') || title.includes('schedule')) {
    const tab = isMaintenance ? 'tech-calendar' : (isCampusAdmin || isSuperAdmin || isFacultyOrStaff) ? defaultDashboardTab : 'preventive-calendar';
    return { tab, ticketRef: null };
  }

  // 7. Admin/SuperAdmin management sections
  if (link.includes('archive') && (isSuperAdmin || !isFacultyOrStaff && !isMaintenance && !isCampusAdmin)) {
    return { tab: 'archived-requests', ticketRef: null };
  }
  if (link.includes('office') && isSuperAdmin) {
    return { tab: 'manage-offices', ticketRef: null };
  }
  if (link.includes('audit') && (isSuperAdmin || (!isFacultyOrStaff && !isMaintenance && !isCampusAdmin))) {
    return { tab: 'audit-log', ticketRef: null };
  }
  if (link.includes('official-documents') && (isCampusAdmin || (!isSuperAdmin && !isFacultyOrStaff && !isMaintenance))) {
    return { tab: 'official-documents', ticketRef: null };
  }

  // 8. Welcome / generic dashboard link
  if (link.includes('/dashboard') || title.includes('welcome to fixit')) {
    return { tab: defaultDashboardTab, ticketRef: null };
  }

  // 9. Fallback: default role view
  return { tab: defaultTicketsTab, ticketRef: null };
};

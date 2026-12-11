/**
 * Shared schedule time parsing and overlap detection for maintenance personnel
 * across both Job Requests and Preventive Maintenance Calendar schedules.
 */

export function parseTimeToMinutes(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;

  // 12-hour format: "08:00 AM", "1:30 PM", "12:00 PM"
  const m12 = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (m12) {
    let h = Number(m12[1]);
    const min = Number(m12[2]);
    const meridiem = m12[3].toUpperCase();
    if (h < 1 || h > 12 || min < 0 || min > 59) return null;
    if (meridiem === 'AM' && h === 12) h = 0;
    if (meridiem === 'PM' && h !== 12) h += 12;
    return h * 60 + min;
  }

  // 24-hour format: "09:00", "14:30", "14:30:00"
  const m24 = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (m24) {
    const h = Number(m24[1]);
    const min = Number(m24[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  }

  return null;
}

export function minutesToTimeSql(totalMinutes) {
  if (!Number.isFinite(totalMinutes)) return null;
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

export function formatTime12h(value) {
  const mins = typeof value === 'number' ? value : parseTimeToMinutes(value);
  if (mins === null) return '';
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const meridiem = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${meridiem}`;
}

export function parseTimeWindow(windowStr) {
  if (!windowStr) return null;
  const parts = String(windowStr).split(/\s*[-–—]\s*/);
  if (parts.length < 2) return null;
  const startMin = parseTimeToMinutes(parts[0]);
  const endMin = parseTimeToMinutes(parts[1]);
  if (startMin === null || endMin === null || endMin <= startMin) return null;
  return { startMin, endMin };
}

export function rangesOverlap(startA, endA, startB, endB) {
  if (startA === null || endA === null || startB === null || endB === null) return false;
  return startA < endB && startB < endA;
}

export function normalizeDateKey(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(value).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

/**
 * Find any active Job Request or Preventive Maintenance schedule assigned to
 * `technicianId` on `scheduledDate` whose time range overlaps [startTime, endTime].
 */
export async function findTechnicianConflicts(
  connOrPool,
  {
    technicianId,
    scheduledDate,
    startTime,
    endTime,
    excludeJobRequestId = null,
    excludePreventiveId = null,
  }
) {
  const dateKey = normalizeDateKey(scheduledDate);
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  if (!technicianId || !dateKey || startMin === null || endMin === null || endMin <= startMin) {
    return [];
  }

  const conflicts = [];

  // 1. Active Job Requests assigned to this technician on the same date
  const [jrRows] = await connOrPool.query(
    `SELECT id, ticket_no, official_tracking_no, scheduled_start_time, scheduled_end_time, assignment_status
     FROM job_requests
     WHERE assigned_to = ?
       AND DATE(scheduled_date) = ?
       AND status IN ('Approved', 'Ongoing')
       AND (assignment_status IS NULL OR assignment_status != 'declined')
       AND is_archived = FALSE
       AND scheduled_start_time IS NOT NULL`,
    [technicianId, dateKey]
  );

  for (const row of jrRows) {
    if (excludeJobRequestId && Number(row.id) === Number(excludeJobRequestId)) continue;
    const rowStart = parseTimeToMinutes(row.scheduled_start_time);
    const rowEnd = parseTimeToMinutes(row.scheduled_end_time) ?? (rowStart !== null ? Math.min(rowStart + 60, 23 * 60 + 59) : null);
    if (rangesOverlap(startMin, endMin, rowStart, rowEnd)) {
      conflicts.push({
        type: 'job_request',
        id: row.id,
        ref: row.official_tracking_no || row.ticket_no,
        timeLabel: `${formatTime12h(rowStart)} – ${formatTime12h(rowEnd)}`,
      });
    }
  }

  // 2. Active Preventive Calendar schedules assigned to this technician on the same date
  const [pmRows] = await connOrPool.query(
    `SELECT id, title, time_window
     FROM preventive_maintenance_schedules
     WHERE assigned_to = ?
       AND DATE(scheduled_date) = ?
       AND status = 'Scheduled'`,
    [technicianId, dateKey]
  );

  for (const row of pmRows) {
    if (excludePreventiveId && Number(row.id) === Number(excludePreventiveId)) continue;
    const win = parseTimeWindow(row.time_window) || { startMin: 8 * 60, endMin: 12 * 60 };
    if (rangesOverlap(startMin, endMin, win.startMin, win.endMin)) {
      conflicts.push({
        type: 'preventive',
        id: row.id,
        ref: row.title,
        timeLabel: row.time_window || `${formatTime12h(win.startMin)} – ${formatTime12h(win.endMin)}`,
      });
    }
  }

  return conflicts;
}

/**
 * Strict availability guard for maintenance personnel:
 *   1. Checks whether the technician is marked `off_duty` / on leave.
 *   2. Checks for any overlapping active Job Request or Preventive Calendar task
 *      on the same date and time window.
 * Returns `{ available, reason, message, conflicts }`.
 */
export async function checkTechnicianAvailability(
  connOrPool,
  {
    technicianId,
    technicianName = '',
    scheduledDate,
    startTime,
    endTime,
    excludeJobRequestId = null,
    excludePreventiveId = null,
  }
) {
  if (!technicianId) {
    return { available: false, reason: 'missing_technician', message: 'Maintenance personnel is required.', conflicts: [] };
  }

  const [userRows] = await connOrPool.query(
    'SELECT id, first_name, last_name, availability_status, status FROM users WHERE id = ? LIMIT 1',
    [technicianId]
  );
  const tech = userRows[0];
  const displayName =
    technicianName ||
    [tech?.first_name, tech?.last_name].filter(Boolean).join(' ').trim() ||
    'Selected maintenance personnel';

  if (!tech || String(tech.status || '').toLowerCase() !== 'active') {
    return {
      available: false,
      reason: 'inactive',
      message: `Personnel Unavailable: ${displayName} is not an active maintenance account.`,
      conflicts: [],
    };
  }

  if (String(tech.availability_status || '').toLowerCase() === 'off_duty') {
    return {
      available: false,
      reason: 'off_duty',
      message: `Personnel Unavailable: ${displayName} is currently Off Duty / On Leave.`,
      conflicts: [],
    };
  }

  const dateKey = normalizeDateKey(scheduledDate);
  const conflicts = await findTechnicianConflicts(connOrPool, {
    technicianId,
    scheduledDate: dateKey,
    startTime,
    endTime,
    excludeJobRequestId,
    excludePreventiveId,
  });

  if (conflicts.length > 0) {
    const c = conflicts[0];
    return {
      available: false,
      reason: 'schedule_conflict',
      message: `Personnel Unavailable: ${displayName} is already scheduled for ${c.ref} (${c.timeLabel}) on ${dateKey}. Please choose a different time or another available personnel.`,
      conflicts,
    };
  }

  return { available: true, reason: null, message: null, conflicts: [] };
}

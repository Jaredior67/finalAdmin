import { Router } from 'express';
import pool from '../config/db.js';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { auditLog } from '../utils/auditLog.js';
import { lengthErrors, VARCHAR_LIMITS } from '../utils/wordLimit.js';
import { notifyUser, notifyUsers } from '../utils/notificationService.js';
import { checkTechnicianAvailability, parseTimeWindow, minutesToTimeSql } from '../utils/scheduleConflict.js';

const router = Router();
router.use(verifyToken);

export function formatLocalISODate(input = new Date()) {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input.trim())) {
    return input.trim().slice(0, 10);
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function advanceRecurrenceDate(dateStr, recurrence) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const next = new Date(y, (m || 1) - 1, d || 1);
  if (recurrence === 'Weekly') next.setDate(next.getDate() + 7);
  else if (recurrence === 'Monthly') next.setMonth(next.getMonth() + 1);
  else if (recurrence === 'Quarterly') next.setMonth(next.getMonth() + 3);
  else if (recurrence === 'Semi-Annual') next.setMonth(next.getMonth() + 6);
  else if (recurrence === 'Annual' || recurrence === 'Yearly') next.setFullYear(next.getFullYear() + 1);
  else next.setMonth(next.getMonth() + 3);
  return formatLocalISODate(next);
}

// GET /api/preventive-schedules
router.get('/', requireRole('superadmin', 'admin', 'campus_admin', 'maintenance', 'technician'), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT pms.*,
              DATE_FORMAT(pms.scheduled_date, '%Y-%m-%d') AS scheduled_date,
              CONCAT(u.first_name, ' ', u.last_name) AS assigned_tech_name,
              CONCAT(u2.first_name, ' ', u2.last_name) AS completed_by_name
       FROM preventive_maintenance_schedules pms
       LEFT JOIN users u ON u.id = pms.assigned_to
       LEFT JOIN users u2 ON u2.id = pms.completed_by
       ORDER BY pms.scheduled_date ASC`
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /preventive-schedules error:', err);
    res.status(500).json({ message: 'Failed to fetch preventive maintenance schedules.' });
  }
});

// POST /api/preventive-schedules - schedule preventive maintenance (PDAS Director / Superadmin only)
router.post('/', requireRole('superadmin', 'admin'), async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const {
      title,
      category,
      scheduledDate: rawScheduledDate,
      scheduled_date,
      timeWindow: rawTimeWindow,
      time_window,
      location,
      assignedTo: rawAssignedTo,
      assigned_to,
      inChargeName: rawInChargeName,
      in_charge_name,
      description,
      recurrence,
      reminderLead: rawReminderLead,
      reminder_lead
    } = req.body;
    const scheduledDate = rawScheduledDate ?? scheduled_date;
    const timeWindow = rawTimeWindow ?? time_window;
    const assignedTo = rawAssignedTo ?? assigned_to;
    const inChargeName = rawInChargeName ?? in_charge_name;
    const reminderLead = rawReminderLead ?? reminder_lead;
    if (!title || !category || !scheduledDate || !location) {
      return res.status(400).json({ message: 'Title, category, scheduled date, and location are required.' });
    }
    const normalizedScheduledDate = formatLocalISODate(scheduledDate);
    const todayISO = formatLocalISODate(new Date());
    if (!normalizedScheduledDate) {
      return res.status(400).json({ message: 'Please provide a valid scheduled date (YYYY-MM-DD).' });
    }
    if (normalizedScheduledDate < todayISO) {
      return res.status(400).json({ message: 'Cannot schedule a maintenance task in the past. Please choose today or an upcoming date.' });
    }
    const tooLong = lengthErrors([
      ['Title', title, VARCHAR_LIMITS.scheduleTitle],
      ['Location', location, VARCHAR_LIMITS.scheduleLocation],
      ['Time window', timeWindow, VARCHAR_LIMITS.scheduleTimeWindow],
      ['Category', category, VARCHAR_LIMITS.scheduleCategory],
      ['In-charge name', inChargeName, VARCHAR_LIMITS.inChargeName]
    ]);
    if (tooLong) {
      return res.status(400).json(tooLong);
    }

    await conn.beginTransaction();

    if (assignedTo) {
      const win = parseTimeWindow(timeWindow || '08:00 AM - 12:00 PM') || { startMin: 8 * 60, endMin: 12 * 60 };
      const availability = await checkTechnicianAvailability(conn, {
        technicianId: assignedTo,
        scheduledDate,
        startTime: minutesToTimeSql(win.startMin),
        endTime: minutesToTimeSql(win.endMin),
      });
      if (!availability.available) {
        await conn.rollback();
        return res.status(409).json({
          message: availability.message,
          code: 'PERSONNEL_UNAVAILABLE',
          reason: availability.reason,
          conflicts: availability.conflicts,
        });
      }
    }

    const [result] = await conn.query(
      `INSERT INTO preventive_maintenance_schedules
        (title, category, scheduled_date, time_window, location, assigned_to, in_charge_name, status, description, recurrence, reminder_lead)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Scheduled', ?, ?, ?)`,
      [
        title, 
        category, 
        scheduledDate, 
        timeWindow || '08:00 AM - 12:00 PM', 
        location, 
        assignedTo || null, 
        inChargeName || null,
        description || null,
        recurrence || 'Quarterly',
        reminderLead || '1 day before'
      ]
    );

    if (assignedTo) {
      await notifyUser(
        conn,
        assignedTo,
        'Work scheduled',
        `"${title}" is scheduled for ${scheduledDate}, ${timeWindow || '08:00 AM - 12:00 PM'}, at ${location}.`,
        '/calendar'
      );
    }

    await auditLog(conn, {
      actorId: req.user.id,
      action: 'preventive.scheduled',
      entity: 'preventive_schedule',
      entityId: result.insertId,
      details: `Scheduled "${title}" on ${scheduledDate} at ${location}`
    });

    await conn.commit();
    res.status(201).json({ message: 'Scheduled.', id: result.insertId });
  } catch (err) {
    if (conn) await conn.rollback();
    console.error('POST /preventive-schedules error:', err);
    res.status(500).json({ message: 'Failed to schedule preventive maintenance.' });
  } finally {
    if (conn) conn.release();
  }
});

// POST /api/preventive-schedules/:id/complete - Mark preventive task as done with real-time rules
router.post('/:id/complete', requireRole('superadmin', 'admin', 'maintenance', 'technician'), async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    const { remarks, photoUrl, photoName } = req.body;
    const scheduleId = req.params.id;
    const trimmedRemarks = String(remarks || '').trim();

    if (photoUrl && typeof photoUrl === 'string' && photoUrl.length > 5 * 1024 * 1024) {
      return res.status(413).json({ message: 'The attached photo is too large. Please attach one under 5MB.' });
    }

    await conn.beginTransaction();

    const [existing] = await conn.query(
      `SELECT pms.*, DATE_FORMAT(pms.scheduled_date, '%Y-%m-%d') AS scheduled_date_str
       FROM preventive_maintenance_schedules pms
       WHERE pms.id = ? FOR UPDATE`,
      [scheduleId]
    );

    if (existing.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Schedule not found.' });
    }

    const current = existing[0];
    if (current.status === 'Completed') {
      await conn.rollback();
      return res.status(409).json({ message: 'This preventive maintenance task is already completed.' });
    }
    if (current.status === 'Cancelled') {
      await conn.rollback();
      return res.status(409).json({ message: 'Cancelled maintenance tasks cannot be marked as completed.' });
    }

    const todayISO = formatLocalISODate(new Date());
    const taskDateStr = current.scheduled_date_str || formatLocalISODate(current.scheduled_date);
    const isOverdue = Boolean(taskDateStr && taskDateStr < todayISO);
    const isFuture = Boolean(taskDateStr && taskDateStr > todayISO);
    const isTechUser = ['maintenance', 'technician'].includes(req.user.role);
    const isDirectorOrSuper = ['admin', 'superadmin'].includes(req.user.role);

    if (isFuture) {
      await conn.rollback();
      return res.status(400).json({
        message: 'This task is scheduled for a future date and can only be marked done on its scheduled day.'
      });
    }

    if (isTechUser) {
      if (isOverdue) {
        await conn.rollback();
        return res.status(403).json({
          message: 'This task is overdue. Only the PDAS Director can mark overdue tasks as done or reschedule them.'
        });
      }
      if (current.assigned_to && Number(current.assigned_to) !== Number(req.user.id)) {
        const callerName = String(req.user.name || `${req.user.first_name || ''} ${req.user.last_name || ''}`).trim().toLowerCase();
        const inCharge = String(current.in_charge_name || '').trim().toLowerCase();
        if (!inCharge || !callerName || !inCharge.includes(callerName)) {
          await conn.rollback();
          return res.status(403).json({ message: 'Only the assigned technician may mark this preventive task as completed.' });
        }
      }
    } else if (isDirectorOrSuper) {
      if (!isOverdue) {
        await conn.rollback();
        return res.status(403).json({
          message: 'On-time tasks must be marked done by the assigned maintenance personnel. The PDAS Director override applies only to overdue tasks.'
        });
      }
      if (!trimmedRemarks) {
        await conn.rollback();
        return res.status(400).json({
          message: 'Please enter remarks explaining the late completion of this overdue task.'
        });
      }
    }

    await conn.query(
      `UPDATE preventive_maintenance_schedules SET
         status = 'Completed',
         completed_at = NOW(),
         completed_by = ?,
         completion_notes = ?,
         completion_photo = ?,
         completion_photo_name = ?
       WHERE id = ?`,
      [req.user.id, trimmedRemarks || null, photoUrl || null, photoName || null, scheduleId]
    );

    await auditLog(conn, {
      actorId: req.user.id,
      action: isOverdue && isDirectorOrSuper ? 'preventive.completed_overdue_override' : 'preventive.completed',
      entity: 'preventive_schedule',
      entityId: scheduleId,
      details: isOverdue && isDirectorOrSuper
        ? `PDAS Director override: marked overdue task "${current.title}" (${taskDateStr}) as completed. Remarks: ${trimmedRemarks}`
        : `Marked preventive task "${current.title}" as completed`
    });

    // Generate the next schedule row when completing a recurring preventive schedule
    const rec = String(current.recurrence || '').trim();
    if (rec && !['None', 'One-time', 'Once'].includes(rec) && taskDateStr) {
      let nextDateStr = advanceRecurrenceDate(taskDateStr, rec);
      let guard = 0;
      while (nextDateStr && nextDateStr <= todayISO && guard < 24) {
        nextDateStr = advanceRecurrenceDate(nextDateStr, rec);
        guard += 1;
      }

      if (nextDateStr) {
        const [dupNext] = await conn.query(
          `SELECT id FROM preventive_maintenance_schedules
           WHERE title = ? AND location = ? AND scheduled_date = ? AND status = 'Scheduled' LIMIT 1`,
          [current.title, current.location, nextDateStr]
        );
        if (dupNext.length === 0) {
          const [nextIns] = await conn.query(
            `INSERT INTO preventive_maintenance_schedules
              (title, category, scheduled_date, time_window, location, assigned_to, in_charge_name, status, description, recurrence, reminder_lead)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'Scheduled', ?, ?, ?)`,
            [
              current.title,
              current.category,
              nextDateStr,
              current.time_window || '08:00 AM - 12:00 PM',
              current.location,
              current.assigned_to || null,
              current.in_charge_name || null,
              current.description || null,
              current.recurrence,
              current.reminder_lead || '1 day before',
            ]
          );
          await auditLog(conn, {
            actorId: req.user.id,
            action: 'preventive.recurrence_generated',
            entity: 'preventive_schedule',
            entityId: nextIns.insertId,
            details: `Auto-generated next ${rec} occurrence of "${current.title}" on ${nextDateStr}`,
          });
        }
      }
    }

    // Notify admins (and assigned tech if PDAS Director recorded an overdue override)
    const [admins] = await conn.query(
      "SELECT id FROM users WHERE role IN ('superadmin', 'admin', 'campus_admin') AND status = 'active'"
    );
    const recipientIds = [...new Set([
      ...admins.map((a) => a.id),
      ...(isOverdue && isDirectorOrSuper && current.assigned_to ? [current.assigned_to] : [])
    ])].filter((uid) => Number(uid) !== Number(req.user.id));

    if (recipientIds.length > 0) {
      await notifyUsers(
        conn,
        recipientIds,
        isOverdue && isDirectorOrSuper ? 'Overdue preventive task marked done' : 'Preventive task completed',
        isOverdue && isDirectorOrSuper
          ? `Overdue task "${current.title}" (${taskDateStr}) at ${current.location} was marked done by the PDAS Director. Remarks: ${trimmedRemarks}`
          : `"${current.title}" scheduled for ${taskDateStr} at ${current.location} was marked done.`,
        '/calendar'
      );
    }

    await conn.commit();
    res.json({ message: 'Task marked as completed.', id: scheduleId });
  } catch (err) {
    if (conn) await conn.rollback();
    console.error('POST /preventive-schedules/:id/complete error:', err);
    res.status(500).json({ message: 'Failed to complete preventive maintenance task.' });
  } finally {
    if (conn) conn.release();
  }
});

// PUT /api/preventive-schedules/:id - Update status or assignment (PDAS Director / Superadmin only)
router.put('/:id', requireRole('superadmin', 'admin'), async (req, res) => {
  try {
    const { 
      title, 
      category, 
      scheduledDate, 
      timeWindow, 
      location, 
      assignedTo, 
      inChargeName, 
      status,
      description,
      recurrence,
      reminderLead 
    } = req.body;

    const tooLong = lengthErrors([
      ['Title', title, VARCHAR_LIMITS.scheduleTitle],
      ['Location', location, VARCHAR_LIMITS.scheduleLocation],
      ['Time window', timeWindow, VARCHAR_LIMITS.scheduleTimeWindow],
      ['Category', category, VARCHAR_LIMITS.scheduleCategory],
      ['In-charge name', inChargeName, VARCHAR_LIMITS.inChargeName]
    ]);
    if (tooLong) return res.status(400).json(tooLong);
    const allowedStatuses = ['Scheduled', 'In Progress', 'Completed', 'Cancelled'];
    if (status && !allowedStatuses.includes(status)) {
      return res.status(400).json({ message: `status must be one of: ${allowedStatuses.join(', ')}.` });
    }
    const todayISO = formatLocalISODate(new Date());
    if (scheduledDate) {
      const normalizedNewDate = formatLocalISODate(scheduledDate);
      if (!normalizedNewDate) {
        return res.status(400).json({ message: 'Please provide a valid scheduled date (YYYY-MM-DD).' });
      }
      if (normalizedNewDate < todayISO && status !== 'Completed' && status !== 'Cancelled') {
        return res.status(400).json({ message: 'Cannot reschedule a maintenance task to a past date.' });
      }
    }

    const [[existingRow]] = await pool.query(
      'SELECT id, scheduled_date, time_window, assigned_to, status FROM preventive_maintenance_schedules WHERE id = ?',
      [req.params.id]
    );
    if (!existingRow) {
      return res.status(404).json({ message: 'Schedule not found.' });
    }
    const nextStatus = status || existingRow.status;
    const nextAssignedTo = assignedTo !== undefined ? assignedTo : existingRow.assigned_to;
    const nextDate = scheduledDate || existingRow.scheduled_date;
    const nextWindow = timeWindow || existingRow.time_window || '08:00 AM - 12:00 PM';
    if (nextAssignedTo && nextStatus === 'Scheduled') {
      const win = parseTimeWindow(nextWindow) || { startMin: 8 * 60, endMin: 12 * 60 };
      const availability = await checkTechnicianAvailability(pool, {
        technicianId: nextAssignedTo,
        scheduledDate: nextDate,
        startTime: minutesToTimeSql(win.startMin),
        endTime: minutesToTimeSql(win.endMin),
        excludePreventiveId: existingRow.id,
      });
      if (!availability.available) {
        return res.status(409).json({
          message: availability.message,
          code: 'PERSONNEL_UNAVAILABLE',
          reason: availability.reason,
          conflicts: availability.conflicts,
        });
      }
    }

    const [result] = await pool.query(
      `UPDATE preventive_maintenance_schedules SET
         title = COALESCE(?, title),
         category = COALESCE(?, category),
         scheduled_date = COALESCE(?, scheduled_date),
         time_window = COALESCE(?, time_window),
         location = COALESCE(?, location),
         assigned_to = COALESCE(?, assigned_to),
         in_charge_name = COALESCE(?, in_charge_name),
         status = COALESCE(?, status),
         description = COALESCE(?, description),
         recurrence = COALESCE(?, recurrence),
         reminder_lead = COALESCE(?, reminder_lead)
       WHERE id = ?`,
      [title, category, scheduledDate, timeWindow, location, assignedTo, inChargeName, status, description, recurrence, reminderLead, req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Schedule not found.' });
    }

    await auditLog(pool, {
      actorId: req.user.id,
      action: 'preventive.updated',
      entity: 'preventive_schedule',
      entityId: req.params.id,
      details: `Updated schedule ID ${req.params.id} (Status: ${status || 'unchanged'})`
    });

    res.json({ message: 'Schedule updated.' });
  } catch (err) {
    console.error('PUT /preventive-schedules/:id error:', err);
    res.status(500).json({ message: 'Failed to update schedule.' });
  }
});

// DELETE /api/preventive-schedules/:id - withdraw a schedule (PDAS Director / Superadmin only)
// The calendar is add-only without this: a mistyped date had no way back out.
// The row is read first so the audit entry names what was withdrawn, and the
// read, the delete and the audit share one transaction so a failed audit cannot
// leave a schedule removed with no record of who removed it.
router.delete('/:id', requireRole('superadmin', 'admin'), async (req, res) => {
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [existing] = await conn.query(
      'SELECT title, scheduled_date FROM preventive_maintenance_schedules WHERE id = ?',
      [req.params.id]
    );
    if (existing.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Schedule not found.' });
    }

    await conn.query('DELETE FROM preventive_maintenance_schedules WHERE id = ?', [req.params.id]);

    await auditLog(conn, {
      actorId: req.user.id,
      action: 'preventive.removed',
      entity: 'preventive_schedule',
      entityId: req.params.id,
      details: `Removed "${existing[0].title}" scheduled for ${existing[0].scheduled_date}`
    });

    await conn.commit();
    res.json({ message: 'Schedule removed.' });
  } catch (err) {
    if (conn) await conn.rollback();
    console.error('DELETE /preventive-schedules/:id error:', err);
    res.status(500).json({ message: 'Failed to remove schedule.' });
  } finally {
    if (conn) conn.release();
  }
});

/* One reminder per schedule per day.
   This used to run one "has this user already been reminded today?" query per
   row, keyed on the USER rather than the schedule. Two consequences: it was an
   N+1 over the whole window, and a technician with three schedules in the
   two-day window was notified about only the first — the other two were
   silently dropped. The set of users already reminded today is now fetched
   once, and every schedule is judged on its own. */
export async function runAutomatedPreventiveReminders(connOrPool = pool) {
  try {
    const [rows] = await connOrPool.query(
      `SELECT pms.*, u.id AS tech_id, u.email AS tech_email,
              DATE_FORMAT(pms.scheduled_date, '%Y-%m-%d') AS scheduled_date_str,
              DATEDIFF(pms.scheduled_date, CURDATE()) AS days_until
       FROM preventive_maintenance_schedules pms
       INNER JOIN users u ON u.id = pms.assigned_to
       WHERE pms.status IN ('Scheduled', 'In Progress')
         AND pms.scheduled_date <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)`
    );
    if (rows.length === 0) return;

    const leadDaysFor = (leadStr) => {
      const s = String(leadStr || '').toLowerCase();
      if (s.includes('same')) return 0;
      if (s.includes('week') || s.includes('7')) return 7;
      if (s.includes('3')) return 3;
      if (s.includes('2')) return 2;
      return 1;
    };

    const dueRows = rows.filter((r) => Number(r.days_until) <= leadDaysFor(r.reminder_lead));
    if (dueRows.length === 0) return;

    const [adminRows] = await connOrPool.query(
      "SELECT id FROM users WHERE role = 'admin' AND status = 'active'"
    );
    const adminIds = adminRows.map((a) => a.id);
    const allRecipientIds = [...new Set([...dueRows.map((r) => r.tech_id), ...adminIds])];
    if (allRecipientIds.length === 0) return;

    const [already] = await connOrPool.query(
      `SELECT user_id, title, message, created_at FROM notifications
        WHERE user_id IN (?)
          AND (title LIKE '%Preventive Maintenance%' OR title LIKE '%Preventive Task%')
          AND created_at >= CURDATE()
        ORDER BY created_at DESC`,
      [allRecipientIds]
    );
    const reminderStats = new Map();
    for (const notif of already) {
      const sentMs = notif.created_at ? new Date(notif.created_at).getTime() : 0;
      for (const s of dueRows) {
        if (String(notif.message || '').includes(`"${s.title}"`)) {
          const key = `${notif.user_id}:${s.id}`;
          const prev = reminderStats.get(key) || { count: 0, lastSentMs: 0 };
          reminderStats.set(key, {
            count: prev.count + 1,
            lastSentMs: Math.max(prev.lastSentMs, Number.isFinite(sentMs) ? sentMs : 0),
          });
        }
      }
    }

    const FOLLOW_UP_COOLDOWN_MS = 4 * 60 * 60 * 1000;
    const nowMs = Date.now();

    for (const schedule of dueRows) {
      const daysUntil = Number(schedule.days_until);
      const isOverdue = daysUntil < 0;
      const isDueToday = daysUntil === 0;
      const dateStr = schedule.scheduled_date_str || String(schedule.scheduled_date || '').slice(0, 10);
      const timeStr = schedule.time_window ? ` (${schedule.time_window})` : '';
      const locStr = schedule.location ? ` at ${schedule.location}` : '';
      const allTargets = [...new Set([schedule.tech_id, ...adminIds])];

      if (isDueToday) {
        const firstRecipients = allTargets.filter((uid) => {
          const stat = reminderStats.get(`${uid}:${schedule.id}`);
          return !stat || stat.count === 0;
        });
        if (firstRecipients.length > 0) {
          await notifyUsers(
            connOrPool,
            firstRecipients,
            'Preventive Maintenance Due Today',
            `"${schedule.title}" is due on ${dateStr}${timeStr}${locStr}.`,
            '/preventive-calendar',
            { ctaLabel: 'Open Preventive Calendar' }
          );
          for (const uid of firstRecipients) {
            reminderStats.set(`${uid}:${schedule.id}`, { count: 1, lastSentMs: nowMs });
          }
          console.log(`[reminder] Sent preventive due alert for "${schedule.title}" to ${firstRecipients.length} recipient(s)`);
        }

        // Follow-up reminder after 4+ hours if the task is still not completed today
        const followUpRecipients = allTargets.filter((uid) => {
          const stat = reminderStats.get(`${uid}:${schedule.id}`);
          return stat && stat.count === 1 && stat.lastSentMs > 0 && (nowMs - stat.lastSentMs) >= FOLLOW_UP_COOLDOWN_MS;
        });
        if (followUpRecipients.length > 0) {
          const statusWord = schedule.status === 'In Progress' ? 'still in progress' : 'still pending completion';
          await notifyUsers(
            connOrPool,
            followUpRecipients,
            'Reminder: Preventive Maintenance Still Due Today',
            `Follow-up reminder: "${schedule.title}" is ${statusWord} today (${dateStr}${timeStr}${locStr}).`,
            '/preventive-calendar',
            { ctaLabel: 'Open Preventive Calendar' }
          );
          for (const uid of followUpRecipients) {
            reminderStats.set(`${uid}:${schedule.id}`, { count: 2, lastSentMs: nowMs });
          }
          console.log(`[reminder] Sent same-day follow-up alert for "${schedule.title}" to ${followUpRecipients.length} recipient(s)`);
        }
        continue;
      }

      const recipients = allTargets.filter((uid) => {
        const stat = reminderStats.get(`${uid}:${schedule.id}`);
        return !stat || stat.count === 0;
      });
      if (recipients.length === 0) continue;

      const daysOverdue = Math.abs(daysUntil);
      const title = isOverdue
        ? 'Overdue Preventive Maintenance Task'
        : 'Upcoming Preventive Maintenance Due';
      const message = isOverdue
        ? `"${schedule.title}" was scheduled for ${dateStr}${timeStr}${locStr} (${daysOverdue} day${daysOverdue === 1 ? '' : 's'} overdue) and is still not completed.`
        : `"${schedule.title}" is due on ${dateStr}${timeStr}${locStr}.`;

      await notifyUsers(
        connOrPool,
        recipients,
        title,
        message,
        '/preventive-calendar',
        { ctaLabel: 'Open Preventive Calendar' }
      );
      for (const uid of recipients) {
        reminderStats.set(`${uid}:${schedule.id}`, { count: 1, lastSentMs: nowMs });
      }
      console.log(`[reminder] Sent preventive due alert for "${schedule.title}" to ${recipients.length} recipient(s)`);
    }
  } catch (err) {
    console.warn('[reminder] Error running preventive maintenance reminder scan:', err.message);
  }
}

export default router;

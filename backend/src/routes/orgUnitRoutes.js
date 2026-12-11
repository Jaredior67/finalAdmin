import { Router } from 'express';
import pool from '../config/db.js';
import { verifyToken, requireRole, invalidateUserCache } from '../middleware/auth.js';
import { auditLog } from '../utils/auditLog.js';

const router = Router();
router.use(verifyToken);

/**
 * Determine the current Academic Year start year.
 * Philippine academic year typically runs August -> July (e.g., Aug 2025 -> Jul 2026 is AY 2025-2026).
 */
export function getCurrentAcademicYearStart(now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // 1-12
  return month >= 8 ? year : year - 1;
}

/** Validate optional Academic Year term pair (startYear, endYear). */
export function validateAcademicTerm(startYear, endYear, label = 'Academic Year term') {
  const hasStart = startYear !== undefined && startYear !== null && String(startYear).trim() !== '';
  const hasEnd = endYear !== undefined && endYear !== null && String(endYear).trim() !== '';
  if (!hasStart && !hasEnd) return { start: null, end: null, error: null };
  if (!hasStart || !hasEnd) {
    return { start: null, end: null, error: `Both start and end years are required for ${label}.` };
  }
  const s = Number(startYear);
  const e = Number(endYear);
  if (!Number.isInteger(s) || !Number.isInteger(e) || s < 2000 || s > 2100 || e < 2000 || e > 2100) {
    return { start: null, end: null, error: `${label} years must be valid 4-digit years (2000–2100).` };
  }
  if (e < s) {
    return { start: null, end: null, error: `${label} end year cannot be earlier than start year.` };
  }
  return { start: s, end: e, error: null };
}

/**
 * Strictly synchronize a single user's Immediate Supervisor from their assigned
 * Department (faculty) or Office (staff / campus_admin) in organizational_units.
 * A head never self-supervises.
 */
export async function syncUserSupervisorFromOrgUnit(conn, userId) {
  const [userRows] = await conn.query(
    'SELECT id, role, department, office FROM users WHERE id = ? LIMIT 1',
    [userId]
  );
  const u = userRows[0];
  if (!u) return null;

  const role = String(u.role || '').toLowerCase();
  let unitType = null;
  let unitName = null;

  // Only faculty (by department) and staff (by office) report to an Immediate Supervisor.
  // Executive/system/maintenance roles (superadmin, admin, campus_admin, maintenance, technician)
  // are never auto-assigned an Immediate Supervisor.
  if (role === 'faculty' && u.department) {
    unitType = 'department';
    unitName = u.department;
  } else if (role === 'staff' && u.office) {
    unitType = 'office';
    unitName = u.office;
  }

  let resolvedSupervisorId = null;
  if (unitType && unitName) {
    const [unitRows] = await conn.query(
      `SELECT ou.supervisor_id
         FROM organizational_units ou
         JOIN users s ON s.id = ou.supervisor_id AND s.status = 'active'
        WHERE ou.type = ? AND LOWER(ou.name) = LOWER(?)
        LIMIT 1`,
      [unitType, unitName]
    );
    const candidateId = unitRows[0]?.supervisor_id ? Number(unitRows[0].supervisor_id) : null;
    if (candidateId && candidateId !== Number(u.id)) {
      resolvedSupervisorId = candidateId;
      // Guarantee the unit head retains is_supervisor=1 so supervisor queues and filters match
      await conn.query('UPDATE users SET is_supervisor = 1 WHERE id = ? AND is_supervisor = 0', [candidateId]);
    }
  }

  await conn.query('UPDATE users SET supervisor_id = ? WHERE id = ?', [resolvedSupervisorId, u.id]);
  await conn.query('DELETE FROM user_supervisors WHERE user_id = ?', [u.id]);
  if (resolvedSupervisorId) {
    await conn.query(
      'INSERT IGNORE INTO user_supervisors (user_id, supervisor_id) VALUES (?, ?)',
      [u.id, resolvedSupervisorId]
    );
  }
  return resolvedSupervisorId;
}

/**
 * Strictly synchronize all members of an organizational unit to its assigned head,
 * and recalculate `users.is_supervisor` based on current unit leadership.
 */
export async function syncOrgUnitMembersAndFlags(conn, unit) {
  const col = unit.type === 'department' ? 'department' : 'office';
  const supId = unit.supervisor_id ? Number(unit.supervisor_id) : null;

  // Find all members belonging to this office or department
  const [members] = await conn.query(
    `SELECT id FROM users WHERE LOWER(${col}) = LOWER(?)`,
    [unit.name]
  );

  for (const m of members) {
    const targetSup = supId && Number(m.id) !== supId ? supId : null;
    await conn.query('UPDATE users SET supervisor_id = ? WHERE id = ?', [targetSup, m.id]);
    await conn.query('DELETE FROM user_supervisors WHERE user_id = ?', [m.id]);
    if (targetSup) {
      await conn.query(
        'INSERT IGNORE INTO user_supervisors (user_id, supervisor_id) VALUES (?, ?)',
        [m.id, targetSup]
      );
    }
    invalidateUserCache(Number(m.id));
  }

  // Recalculate is_supervisor strictly from active (non-archived) organizational_units leadership
  const [headRows] = await conn.query(
    'SELECT DISTINCT supervisor_id FROM organizational_units WHERE supervisor_id IS NOT NULL AND is_archived = FALSE'
  );
  const headIds = headRows.map((r) => Number(r.supervisor_id)).filter(Boolean);

  if (headIds.length > 0) {
    await conn.query(
      `UPDATE users SET is_supervisor = 1 WHERE id IN (${headIds.map(() => '?').join(',')})`,
      headIds
    );
    await conn.query(
      `UPDATE users SET is_supervisor = 0 WHERE is_supervisor = 1 AND id NOT IN (${headIds.map(() => '?').join(',')})`,
      headIds
    );
  } else {
    await conn.query('UPDATE users SET is_supervisor = 0 WHERE is_supervisor = 1');
  }

  return members.length;
}

function formatOrgUnitRow(row, currentAyStart) {
  const termEnd = row.supervisor_term_end_year != null ? Number(row.supervisor_term_end_year) : null;
  const termStart = row.supervisor_term_start_year != null ? Number(row.supervisor_term_start_year) : null;
  const isTermExpired = Boolean(row.supervisor_id && termEnd !== null && termEnd < currentAyStart);

  return {
    id: row.id,
    type: row.type,
    name: row.name,
    supervisorId: row.supervisor_id || null,
    supervisorName: row.supervisor_name ? row.supervisor_name.trim() : null,
    supervisorEmail: row.supervisor_email || null,
    supervisorRole: row.supervisor_role || null,
    supervisorTermStartYear: termStart,
    supervisorTermEndYear: termEnd,
    isTermExpired,
    isArchived: Boolean(row.is_archived),
    archivedAt: row.archived_at || null,
    memberCount: Number(row.member_count || 0),
  };
}

// GET /api/org-units — readable by any authenticated user
// Default: active only. Pass ?archived=true for archived only, or ?includeArchived=true for all.
router.get('/', async (req, res) => {
  try {
    const includeArchived = String(req.query.includeArchived || '').toLowerCase() === 'true';
    const archivedOnly = String(req.query.archived || '').toLowerCase() === 'true';
    const whereClause = includeArchived
      ? ''
      : archivedOnly
        ? 'WHERE ou.is_archived = TRUE'
        : 'WHERE ou.is_archived = FALSE';

    const [rows] = await pool.query(
      `SELECT ou.id, ou.type, ou.name, ou.supervisor_id,
              ou.supervisor_term_start_year, ou.supervisor_term_end_year,
              ou.is_archived, ou.archived_at,
              TRIM(CONCAT(
                COALESCE(s.first_name, ''), ' ',
                COALESCE(s.last_name, ''),
                IF(s.ext_name IS NOT NULL AND s.ext_name != '', CONCAT(' ', s.ext_name), '')
              )) AS supervisor_name,
              s.email AS supervisor_email,
              s.role AS supervisor_role,
              (
                SELECT COUNT(*) FROM users m
                 WHERE m.status = 'active'
                   AND (
                     (ou.type = 'department' AND LOWER(m.department) = LOWER(ou.name))
                     OR (ou.type = 'office' AND LOWER(m.office) = LOWER(ou.name))
                   )
              ) AS member_count
         FROM organizational_units ou
         LEFT JOIN users s ON s.id = ou.supervisor_id AND s.status = 'active'
        ${whereClause}
        ORDER BY ou.is_archived ASC, ou.archived_at DESC, ou.type ASC, ou.name ASC`
    );
    const currentAyStart = getCurrentAcademicYearStart();
    res.json(rows.map((r) => formatOrgUnitRow(r, currentAyStart)));
  } catch (err) {
    console.error('GET /org-units error:', err);
    res.status(500).json({ message: 'Failed to load offices and departments.' });
  }
});

// POST /api/org-units — superadmin only
router.post('/', requireRole('superadmin'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const {
      type,
      name,
      supervisorId = null,
      supervisorTermStartYear = null,
      supervisorTermEndYear = null,
    } = req.body || {};

    if (!['office', 'department'].includes(type)) {
      return res.status(400).json({ message: "type must be 'office' or 'department'." });
    }
    const cleanName = String(name || '').trim();
    if (!cleanName || cleanName.length > 150) {
      return res.status(400).json({ message: 'Name is required (1–150 characters).' });
    }

    const termCheck = validateAcademicTerm(supervisorTermStartYear, supervisorTermEndYear, 'Supervisor term');
    if (termCheck.error) {
      return res.status(400).json({ message: termCheck.error });
    }

    const supId = supervisorId ? Number(supervisorId) : null;
    if (supId) {
      const [supRows] = await conn.query(
        "SELECT id FROM users WHERE id = ? AND status = 'active' LIMIT 1",
        [supId]
      );
      if (!supRows.length) {
        return res.status(400).json({ message: 'Selected Immediate Supervisor must be an active registered user account.' });
      }
    }

    // Duplicate check (case-insensitive within type)
    const [dup] = await conn.query(
      'SELECT id FROM organizational_units WHERE type = ? AND LOWER(name) = LOWER(?) LIMIT 1',
      [type, cleanName]
    );
    if (dup.length) {
      return res.status(409).json({ message: `A ${type} named "${cleanName}" already exists.` });
    }

    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO organizational_units (type, name, supervisor_id, supervisor_term_start_year, supervisor_term_end_year)
       VALUES (?, ?, ?, ?, ?)`,
      [type, cleanName, supId, termCheck.start, termCheck.end]
    );

    const affectedMembers = await syncOrgUnitMembersAndFlags(conn, {
      id: result.insertId,
      type,
      name: cleanName,
      supervisor_id: supId,
    });

    if (supId) invalidateUserCache(supId);

    await auditLog(conn, {
      actorId: req.user.id,
      action: 'org_unit.created',
      entity: 'organizational_unit',
      entityId: String(result.insertId),
      details: JSON.stringify({ type, name: cleanName, supervisorId: supId, termStart: termCheck.start, termEnd: termCheck.end, affectedMembers }),
    });

    await conn.commit();
    res.status(201).json({ id: result.insertId, message: `${type === 'department' ? 'Department' : 'Office'} created.`, affectedMembers });
  } catch (err) {
    await conn.rollback();
    console.error('POST /org-units error:', err);
    res.status(500).json({ message: 'Failed to create office/department.' });
  } finally {
    conn.release();
  }
});

// PUT /api/org-units/:id — superadmin only (rename, assign/change head, update AY term, strict sync)
router.put('/:id', requireRole('superadmin'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const unitId = Number(req.params.id);
    const [existingRows] = await conn.query('SELECT * FROM organizational_units WHERE id = ? LIMIT 1', [unitId]);
    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ message: 'Office or department not found.' });
    }

    const {
      name = existing.name,
      supervisorId = existing.supervisor_id,
      supervisorTermStartYear = existing.supervisor_term_start_year,
      supervisorTermEndYear = existing.supervisor_term_end_year,
    } = req.body || {};

    const cleanName = String(name || '').trim();
    if (!cleanName || cleanName.length > 150) {
      return res.status(400).json({ message: 'Name is required (1–150 characters).' });
    }

    const termCheck = validateAcademicTerm(supervisorTermStartYear, supervisorTermEndYear, 'Supervisor term');
    if (termCheck.error) {
      return res.status(400).json({ message: termCheck.error });
    }

    const supId = supervisorId === '' || supervisorId === null || supervisorId === undefined ? null : Number(supervisorId);
    if (supId) {
      const [supRows] = await conn.query(
        "SELECT id FROM users WHERE id = ? AND status = 'active' LIMIT 1",
        [supId]
      );
      if (!supRows.length) {
        return res.status(400).json({ message: 'Selected Immediate Supervisor must be an active registered user account.' });
      }
    }

    // Check case-insensitive duplicate if renamed
    const [dup] = await conn.query(
      'SELECT id FROM organizational_units WHERE type = ? AND LOWER(name) = LOWER(?) AND id != ? LIMIT 1',
      [existing.type, cleanName, unitId]
    );
    if (dup.length) {
      return res.status(409).json({ message: `Another ${existing.type} named "${cleanName}" already exists.` });
    }

    await conn.beginTransaction();

    // If renamed, propagate rename to users so members stay attached
    if (cleanName.toLowerCase() !== String(existing.name).toLowerCase() || cleanName !== existing.name) {
      const col = existing.type === 'department' ? 'department' : 'office';
      await conn.query(`UPDATE users SET ${col} = ? WHERE LOWER(${col}) = LOWER(?)`, [cleanName, existing.name]);
    }

    await conn.query(
      `UPDATE organizational_units
          SET name = ?,
              supervisor_id = ?,
              supervisor_term_start_year = ?,
              supervisor_term_end_year = ?
        WHERE id = ?`,
      [cleanName, supId, termCheck.start, termCheck.end, unitId]
    );

    const affectedMembers = await syncOrgUnitMembersAndFlags(conn, {
      id: unitId,
      type: existing.type,
      name: cleanName,
      supervisor_id: supId,
    });

    if (existing.supervisor_id) invalidateUserCache(Number(existing.supervisor_id));
    if (supId) invalidateUserCache(supId);

    await auditLog(conn, {
      actorId: req.user.id,
      action: 'org_unit.updated',
      entity: 'organizational_unit',
      entityId: String(unitId),
      details: JSON.stringify({
        type: existing.type,
        oldName: existing.name,
        name: cleanName,
        previousSupervisorId: existing.supervisor_id,
        supervisorId: supId,
        termStart: termCheck.start,
        termEnd: termCheck.end,
        affectedMembers,
      }),
    });

    await conn.commit();
    res.json({
      message: `${existing.type === 'department' ? 'Department' : 'Office'} updated and ${affectedMembers} member(s) synced.`,
      affectedMembers,
    });
  } catch (err) {
    await conn.rollback();
    console.error('PUT /org-units/:id error:', err);
    res.status(500).json({ message: 'Failed to update office/department.' });
  } finally {
    conn.release();
  }
});

// PUT /api/org-units/:id/archive — logical archive (superadmin only, never hard-deletes)
router.put('/:id/archive', requireRole('superadmin'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const unitId = Number(req.params.id);
    const [existingRows] = await conn.query('SELECT * FROM organizational_units WHERE id = ? LIMIT 1', [unitId]);
    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ message: 'Office or department not found.' });
    }
    if (existing.is_archived) {
      return res.json({ message: `"${existing.name}" is already archived.` });
    }

    await conn.beginTransaction();
    await conn.query(
      'UPDATE organizational_units SET is_archived = TRUE, archived_at = NOW() WHERE id = ?',
      [unitId]
    );

    // Recalculate is_supervisor if this unit had a head
    await syncOrgUnitMembersAndFlags(conn, {
      id: unitId,
      type: existing.type,
      name: existing.name,
      supervisor_id: null,
    });
    if (existing.supervisor_id) invalidateUserCache(Number(existing.supervisor_id));

    await auditLog(conn, {
      actorId: req.user.id,
      action: 'org_unit.archived',
      entity: 'organizational_unit',
      entityId: String(unitId),
      details: JSON.stringify({ type: existing.type, name: existing.name }),
    });

    await conn.commit();
    res.json({ message: `"${existing.name}" archived.` });
  } catch (err) {
    await conn.rollback();
    console.error('PUT /org-units/:id/archive error:', err);
    res.status(500).json({ message: 'Failed to archive office/department.' });
  } finally {
    conn.release();
  }
});

// PUT /api/org-units/:id/unarchive — restore an archived office/department (superadmin only)
router.put('/:id/unarchive', requireRole('superadmin'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const unitId = Number(req.params.id);
    const [existingRows] = await conn.query('SELECT * FROM organizational_units WHERE id = ? LIMIT 1', [unitId]);
    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ message: 'Office or department not found.' });
    }
    if (!existing.is_archived) {
      return res.json({ message: `"${existing.name}" is already active.` });
    }

    await conn.beginTransaction();
    await conn.query(
      'UPDATE organizational_units SET is_archived = FALSE, archived_at = NULL WHERE id = ?',
      [unitId]
    );

    // Re-sync members & supervisor flag if this unit has an assigned head
    await syncOrgUnitMembersAndFlags(conn, {
      id: unitId,
      type: existing.type,
      name: existing.name,
      supervisor_id: existing.supervisor_id,
    });
    if (existing.supervisor_id) invalidateUserCache(Number(existing.supervisor_id));

    await auditLog(conn, {
      actorId: req.user.id,
      action: 'org_unit.restored',
      entity: 'organizational_unit',
      entityId: String(unitId),
      details: JSON.stringify({ type: existing.type, name: existing.name }),
    });

    await conn.commit();
    res.json({ message: `"${existing.name}" restored.` });
  } catch (err) {
    await conn.rollback();
    console.error('PUT /org-units/:id/unarchive error:', err);
    res.status(500).json({ message: 'Failed to restore office/department.' });
  } finally {
    conn.release();
  }
});

export default router;

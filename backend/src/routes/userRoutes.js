import { Router } from 'express';
import bcrypt from 'bcryptjs';
import pool from '../config/db.js';
import { verifyToken, requireRole, invalidateUserCache } from '../middleware/auth.js';
import { auditLog } from '../utils/auditLog.js';
import {
  emailRegistrationRejected,
  formatRoleLabel,
} from '../utils/emailService.js';
import { notifyUser, notifyUsers } from '../utils/notificationService.js';
import {
  validatePhone12,
  validatePersonName,
  validateEmail,
  validateGender,
  validateIdNumber,
  validateAge,
  normalizeGender,
  validatePassword,
} from '../utils/inputValidation.js';
import {
  syncUserSupervisorFromOrgUnit,
  validateAcademicTerm,
} from './orgUnitRoutes.js';

const router = Router();

// ── Public (any authenticated user) routes ──────────────────────────────────
// Must be registered BEFORE the admin middleware below.

// GET /api/users/supervisors/list — any logged-in user can call this.
// Faculty/Staff need it to populate the Immediate Supervisor dropdown on the
// job request form. The admin-scoped GET /supervisors route exists further
// below but is unreachable to non-admin roles.
router.get('/supervisors/list', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, first_name, middle_name, last_name, ext_name, email, department, office
       FROM users WHERE (is_supervisor = 1 OR role = 'supervisor') AND status = 'active'
       ORDER BY last_name ASC, first_name ASC`
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /users/supervisors/list error:', err);
    res.status(500).json({ message: 'Failed to fetch supervisors.' });
  }
});

// GET /api/users/my-supervisors — returns ONLY the active Immediate Supervisor(s)
// explicitly assigned to the logged-in user by the Super Administrator.
router.get('/my-supervisors', verifyToken, async (req, res) => {
  try {
    const [[me]] = await pool.query('SELECT id, supervisor_id FROM users WHERE id = ?', [req.user.id]);
    const [rows] = await pool.query(
      `SELECT DISTINCT s.id, s.first_name, s.middle_name, s.last_name, s.ext_name, s.email, s.department, s.office
       FROM users s
       WHERE s.status = 'active'
         AND s.is_supervisor = 1
         AND s.id <> ?
         AND (
           s.id IN (SELECT supervisor_id FROM user_supervisors WHERE user_id = ?)
           OR s.id = ?
         )
       ORDER BY s.last_name ASC, s.first_name ASC`,
      [req.user.id, req.user.id, me?.supervisor_id || 0]
    );
    const supervisors = rows.map((s) => ({
      id: s.id,
      name: [s.first_name, s.middle_name, s.last_name, s.ext_name].filter(Boolean).join(' ').trim(),
      email: s.email || '',
      department: s.department || '',
      office: s.office || '',
    }));
    res.json({ supervisors });
  } catch (err) {
    console.error('GET /users/my-supervisors error:', err);
    res.status(500).json({ message: 'Failed to fetch assigned supervisors.' });
  }
});

// All routes below require authentication.
router.use(verifyToken);

async function findActivePdasAdmin(connOrPool, excludeUserId = null) {
  const sql = excludeUserId
    ? "SELECT id, first_name, last_name, email FROM users WHERE role = 'admin' AND status = 'active' AND id <> ? LIMIT 1"
    : "SELECT id, first_name, last_name, email FROM users WHERE role = 'admin' AND status = 'active' LIMIT 1";
  const [rows] = await connOrPool.query(sql, excludeUserId ? [excludeUserId] : []);
  return rows[0] || null;
}

function activeAdminConflictMessage(existingAdmin) {
  const name = [existingAdmin?.first_name, existingAdmin?.last_name].filter(Boolean).join(' ').trim() || existingAdmin?.email || 'the current administrator';
  return `Cannot assign a new PDAS Director while ${name} (${existingAdmin?.email || 'active account'}) is still active. Please deactivate or archive the current PDAS Director first.`;
}

// GET /api/users - all active accounts (accessible by superadmin and admin for technician assignment)
router.get('/', requireRole('superadmin', 'admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.first_name, u.middle_name, u.last_name, u.ext_name, u.id_number, u.email, u.role, u.is_supervisor,
              u.supervisor_id,
              TRIM(CONCAT(
                COALESCE(s.first_name, ''), ' ',
                COALESCE(s.last_name, ''),
                IF(s.ext_name IS NOT NULL AND s.ext_name != '', CONCAT(' ', s.ext_name), '')
              )) AS supervisor_name,
              u.department, u.office, u.academic_rank, u.contact_number,
              u.role_title, u.alt_email, u.bio, u.avatar_color,
              u.gender, u.address, u.birthday, u.age, u.id_photo_url, u.status, u.availability_status, u.specialization,
              u.term_start_year, u.term_end_year, u.created_at, u.updated_at
         FROM users u
         LEFT JOIN users s ON s.id = u.supervisor_id AND s.status = 'active'
        ORDER BY u.created_at DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /users error:', err);
    res.status(500).json({ message: 'Failed to fetch users.' });
  }
});

// GET /api/users/registrations?status=pending|approved|rejected
router.get('/registrations', requireRole('superadmin'), async (req, res) => {
  try {
    const status = req.query.status || 'pending';
    const [rows] = await pool.query(
      `SELECT id, first_name, middle_name, last_name, ext_name, id_number, email, role, department, office, contact_number,
              gender, address, birthday, age, id_photo_url, status, rejection_reason, created_at, reviewed_at
       FROM registration_requests WHERE status = ? ORDER BY created_at DESC`,
      [status]
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /users/registrations error:', err);
    res.status(500).json({ message: 'Failed to fetch registration requests.' });
  }
});

// PUT /api/users/registrations/:id/approve
router.put('/registrations/:id/approve', requireRole('superadmin'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      "SELECT * FROM registration_requests WHERE id = ? AND status = 'pending' FOR UPDATE",
      [req.params.id]
    );
    const reg = rows[0];
    if (!reg) {
      await conn.rollback();
      return res.status(404).json({ message: 'Pending registration request not found.' });
    }

    const resolvedRegRole = reg.role === 'supervisor' ? 'faculty' : reg.role;
    if (String(resolvedRegRole || '').toLowerCase() === 'admin') {
      const activeAdmin = await findActivePdasAdmin(conn);
      if (activeAdmin) {
        await conn.rollback();
        return res.status(409).json({ message: activeAdminConflictMessage(activeAdmin) });
      }
    }

    const [result] = await conn.query(
      `INSERT INTO users
        (first_name, middle_name, last_name, ext_name, id_number, email, password_hash, role, department, office, contact_number, gender, address, birthday, age, id_photo_url, consent_at, is_supervisor)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        reg.first_name,
        reg.middle_name,
        reg.last_name,
        reg.ext_name ?? null,
        reg.id_number ?? null,
        reg.email,
        reg.password_hash,
        resolvedRegRole,
        reg.department,
        reg.office,
        reg.contact_number,
        reg.gender,
        reg.address,
        reg.birthday,
        reg.age,
        reg.id_photo_url,
        // Carried across so the account keeps the RA 10173 consent timestamp
        // the registrant gave. NULL stays NULL: consent cannot be invented.
        reg.consent_at ?? null,
        (reg.is_supervisor || reg.role === 'supervisor') ? 1 : 0,
      ]
    );

    await conn.query(
      "UPDATE registration_requests SET status = 'approved', reviewed_by = ?, reviewed_at = NOW() WHERE id = ?",
      [req.user.id, reg.id]
    );

    // Sync Immediate Supervisor from the approved account's Department/Office head
    await syncUserSupervisorFromOrgUnit(conn, result.insertId);

    // Create confirmation notification for the newly approved user (in-app + Gmail)
    await notifyUser(
      conn,
      result.insertId,
      'Account Approved by PDAS Director',
      'Your institutional registration has been verified and activated. You can now access the FixIT portal.',
      '/dashboard'
    );

    // ch1: "every action across the system, including approvals, rejections,
    // role designations … is timestamped and logged in the centralized database."
    await auditLog(conn, {
      actorId: req.user.id,
      action: 'registration.approved',
      entity: 'registration_request',
      entityId: reg.id,
      details: `${reg.email} → ${reg.role}`,
    });

    await conn.commit();
    res.json({ message: 'Registration approved.', userId: result.insertId });
  } catch (err) {
    await conn.rollback();
    console.error('PUT /users/registrations/:id/approve error:', err);
    res.status(500).json({ message: 'Failed to approve registration.' });
  } finally {
    conn.release();
  }
});

// PUT /api/users/registrations/:id/reject
router.put('/registrations/:id/reject', requireRole('superadmin'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const { reason } = req.body;
    const [rows] = await conn.query(
      "SELECT id, email, role FROM registration_requests WHERE id = ? AND status = 'pending' FOR UPDATE",
      [req.params.id]
    );
    const reg = rows[0];
    if (!reg) {
      await conn.rollback();
      return res.status(404).json({ message: 'Pending registration not found.' });
    }

    await conn.query(
      `UPDATE registration_requests
       SET status = 'rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = NOW()
       WHERE id = ? AND status = 'pending'`,
      [reason || 'Application rejected by administrator.', req.user.id, reg.id]
    );

    /* The applicant has no `users` row yet, so there is nowhere to put a
       `notifications` entry (user_id is a foreign key) and no account to log in
       with. Their outcome reaches them through the registration-status screen,
       which reads `rejection_reason`. What was missing entirely — and what the
       manuscript requires — is the timestamped audit entry for the decision. */
    await auditLog(conn, {
      actorId: req.user.id,
      action: 'registration.rejected',
      entity: 'registration_request',
      entityId: reg.id,
      details: `${reg.email} → ${reason || 'Application rejected by administrator.'}`,
    });

    await conn.commit();
    emailRegistrationRejected(reg.email, {
      reason: reason || 'Application rejected by administrator.',
    }).catch(() => {});
    res.json({ message: 'Registration rejected.' });
  } catch (err) {
    await conn.rollback();
    console.error('PUT /users/registrations/:id/reject error:', err);
    res.status(500).json({ message: 'Failed to reject registration.' });
  } finally {
    conn.release();
  }
});

// POST /api/users - Super Administrator directly creates a user.
// Account creation is Super Administrator-only. The PDAS Director reviews and
// assigns requests, but does not register campus users.
router.post('/', requireRole('superadmin'), async (req, res) => {
  let conn;
  try {
    const {
      firstName,
      middleName,
      lastName,
      extName,
      ext_name,
      idNumber,
      id_number,
      email,
      password,
      role,
      department,
      office,
      academicRank,
      academic_rank,
      contactNumber,
      gender,
      address,
      birthday,
      age,
      idPhotoUrl,
      specialization,
      availabilityStatus,
      availability_status,
      termStartYear,
      term_start_year,
      termEndYear,
      term_end_year,
    } = req.body;

    if (!firstName || !lastName || !email || !password || !role) {
      return res.status(400).json({ message: 'firstName, lastName, email, password, and role are required.' });
    }

    const termCheck = validateAcademicTerm(
      termStartYear !== undefined ? termStartYear : term_start_year,
      termEndYear !== undefined ? termEndYear : term_end_year,
      'Personnel term'
    );
    if (termCheck.error) {
      return res.status(400).json({ message: termCheck.error });
    }

    const fieldErr =
      validatePersonName(firstName, 'First name', { required: true }) ||
      validatePersonName(middleName, 'Middle name', { required: false }) ||
      validatePersonName(lastName, 'Last name', { required: true }) ||
      validateGender(gender, { required: true }) ||
      validateEmail(email, { required: true }) ||
      validatePhone12(contactNumber, { required: false, label: 'Contact number' }) ||
      validateIdNumber(idNumber || id_number, { required: false }) ||
      validateAge(age);
    if (fieldErr) {
      return res.status(400).json({ message: fieldErr });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const cleanGender = normalizeGender(gender);
    const cleanContact = String(contactNumber ?? '').trim() || null;

    // Role allow-list — prevents privilege escalation via crafted API body.
    // 'supervisor' is NOT a role; it is a designation flag (is_supervisor) on faculty/staff.
    const normalizedRole = String(role).trim().toLowerCase();
    const allowedRoles = ['superadmin', 'admin', 'campus_admin', 'faculty', 'staff', 'maintenance', 'technician'];
    if (!allowedRoles.includes(normalizedRole)) {
      return res.status(400).json({ message: `role must be one of: ${allowedRoles.join(', ')}.` });
    }

    // Standard institutional password policy (shared with authRoutes).
    const pwErr = validatePassword(password, {
      firstName,
      lastName,
      email: cleanEmail,
      idNumber: idNumber || id_number,
    });
    if (pwErr) {
      return res.status(400).json({ message: pwErr });
    }

    conn = await pool.getConnection();
    await conn.beginTransaction();

    // Single active PDAS Director guard (checked inside transaction)
    if (normalizedRole === 'admin') {
      const activeAdmin = await findActivePdasAdmin(conn);
      if (activeAdmin) {
        await conn.rollback();
        return res.status(409).json({ message: activeAdminConflictMessage(activeAdmin) });
      }
    }

    const [existing] = await conn.query('SELECT id FROM users WHERE email = ? FOR UPDATE', [cleanEmail]);
    if (existing.length > 0) {
      await conn.rollback();
      return res.status(409).json({ message: 'A user with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const isSupervisorVal = Boolean(
      req.body.isSupervisor ||
      req.body.is_supervisor
    );

    const isMaintenanceRole = ['maintenance', 'technician'].includes(normalizedRole);
    const resolvedOffice = normalizedRole === 'admin'
      ? 'Planning Development and Auxiliary Services Office'
      : isMaintenanceRole
        ? (office ? String(office).trim() : 'Planning Development and Auxiliary Services Office')
        : (office ? String(office).trim() : null);
    const resolvedDepartment = isMaintenanceRole
      ? (department ? String(department).trim() : 'Planning Development and Auxiliary Services Office')
      : (department ? String(department).trim() : null);
    const resolvedRank = ['faculty', 'staff'].includes(normalizedRole) && (academicRank || academic_rank)
      ? String(academicRank || academic_rank).trim()
      : null;
    const resolvedSpecialization = isMaintenanceRole
      ? (specialization ? String(specialization).trim() : 'General Campus Facility')
      : null;
    const rawAvailability = String(availabilityStatus || availability_status || 'available').trim().toLowerCase();
    const resolvedAvailability = ['available', 'busy', 'off_duty'].includes(rawAvailability)
      ? rawAvailability
      : 'available';

    const [result] = await conn.query(
      `INSERT INTO users
        (first_name, middle_name, last_name, ext_name, id_number, email, password_hash, role, department, office, academic_rank, contact_number, gender, address, birthday, age, id_photo_url, is_supervisor, specialization, availability_status, term_start_year, term_end_year, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
      [
        String(firstName).trim(),
        middleName ? String(middleName).trim() : null,
        String(lastName).trim(),
        extName || ext_name ? String(extName || ext_name).trim() : null,
        idNumber || id_number ? String(idNumber || id_number).trim() : null,
        cleanEmail,
        passwordHash,
        normalizedRole,
        resolvedDepartment,
        resolvedOffice,
        resolvedRank,
        cleanContact,
        cleanGender,
        address || null,
        birthday || null,
        age ? Number(age) : null,
        idPhotoUrl || null,
        isSupervisorVal ? 1 : 0,
        resolvedSpecialization,
        resolvedAvailability,
        termCheck.start,
        termCheck.end,
      ]
    );

    // Automatically assign Immediate Supervisor for Faculty/Staff based on Department/Office head
    const assignedSupervisorId = await syncUserSupervisorFromOrgUnit(conn, result.insertId);
    let supervisorName = null;
    if (assignedSupervisorId) {
      const [[supRow]] = await conn.query(
        'SELECT first_name, middle_name, last_name, ext_name FROM users WHERE id = ? LIMIT 1',
        [assignedSupervisorId]
      );
      if (supRow) {
        supervisorName = [supRow.first_name, supRow.middle_name, supRow.last_name, supRow.ext_name]
          .filter(Boolean)
          .join(' ')
          .trim() || null;
      }
    }

    await auditLog(conn, {
      actorId: req.user.id,
      action: 'user.created',
      entity: 'user',
      entityId: String(result.insertId),
      details: `${cleanEmail} (${normalizedRole})`,
    });

    await notifyUser(
      conn,
      result.insertId,
      'Welcome to FixIT PDAS – Your Account Is Ready',
      `An administrator has created your FixIT PDAS account (${cleanEmail}) with the role of ${formatRoleLabel(normalizedRole)}.`,
      '/dashboard'
    );

    await conn.commit();
    res.status(201).json({
      message: 'User created.',
      id: result.insertId,
      supervisorId: assignedSupervisorId,
      supervisorName,
    });
  } catch (err) {
    if (conn) await conn.rollback();
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'A user with this email already exists.' });
    }
    console.error('POST /users error:', err);
    res.status(500).json({ message: 'Failed to create user.' });
  } finally {
    if (conn) conn.release();
  }
});

// Route order note: every literal path above is registered before PUT /:id on
// purpose. Express matches in registration order, and a single-segment path
// such as "bulk-assign-supervisor" would otherwise be swallowed by PUT /:id
// (req.params.id === 'bulk-assign-supervisor'), leaving the route unreachable.

// GET /api/users/supervisors — list all Faculty/Staff users with is_supervisor=1
router.get('/supervisors', requireRole('superadmin', 'admin'), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, first_name, middle_name, last_name, email, department, office, status
       FROM users WHERE (is_supervisor = 1 OR role = 'supervisor') AND status = 'active'
       ORDER BY last_name ASC, first_name ASC`
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /users/supervisors error:', err);
    res.status(500).json({ message: 'Failed to fetch supervisors.' });
  }
});

// GET /api/users/supervisor-assignments — supervisors with their assigned employees, plus unassigned warning list
router.get('/supervisor-assignments', requireRole('superadmin'), async (req, res) => {
  try {
    const [supervisors] = await pool.query(
      `SELECT id, TRIM(CONCAT(first_name, ' ', last_name, ' ', COALESCE(ext_name, ''))) AS name, email, department, office
       FROM users WHERE is_supervisor = 1 AND status = 'active' ORDER BY last_name ASC`
    );
    const [employeesRaw] = await pool.query(
      `SELECT u.id, TRIM(CONCAT(u.first_name, ' ', u.last_name, ' ', COALESCE(u.ext_name, ''))) AS name, u.email,
              u.role, u.department, u.office, u.supervisor_id,
              TRIM(CONCAT(s.first_name, ' ', s.last_name, ' ', COALESCE(s.ext_name, ''))) AS supervisor_name
       FROM users u
       LEFT JOIN users s ON s.id = u.supervisor_id
       WHERE u.status = 'active'
       ORDER BY u.last_name ASC`
    );
    const [pairRows] = await pool.query(
      `SELECT us.user_id, us.supervisor_id,
              TRIM(CONCAT(s.first_name, ' ', s.last_name, ' ', COALESCE(s.ext_name, ''))) AS supervisor_name
       FROM user_supervisors us
       JOIN users s ON s.id = us.supervisor_id
       WHERE s.status = 'active' AND s.is_supervisor = 1
       ORDER BY s.last_name ASC, s.first_name ASC`
    );
    const byUser = new Map();
    for (const pair of pairRows) {
      if (!byUser.has(pair.user_id)) byUser.set(pair.user_id, []);
      byUser.get(pair.user_id).push({ id: pair.supervisor_id, name: pair.supervisor_name });
    }
    const employees = employeesRaw.map((emp) => {
      const assignedList = byUser.get(emp.id) || (emp.supervisor_id && emp.supervisor_name
        ? [{ id: emp.supervisor_id, name: emp.supervisor_name }]
        : []);
      const supervisorIds = assignedList.map((s) => s.id);
      const supervisorNames = assignedList.map((s) => s.name).filter(Boolean);
      return {
        ...emp,
        supervisor_ids: supervisorIds,
        supervisors: assignedList,
        supervisor_id: supervisorIds[0] || null,
        supervisor_name: supervisorNames.join(', ') || null,
      };
    });
    const unassigned = employees.filter(
      (e) => ['faculty', 'staff'].includes(e.role) && e.supervisor_ids.length === 0
    );
    res.json({ supervisors, employees, unassigned });
  } catch (err) {
    console.error('GET /users/supervisor-assignments error:', err);
    res.status(500).json({ message: 'Failed to fetch supervisor assignments.' });
  }
});

async function notify(conn, userId, title, message, link = null) {
  await notifyUser(conn, userId, title, message, link);
}

async function notifyMany(conn, userIds, title, message, link = null) {
  await notifyUsers(conn, userIds, title, message, link);
}

// PUT /api/users/bulk-assign-supervisor — assign one supervisor to a whole department/office
router.put('/bulk-assign-supervisor', requireRole('superadmin'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { supervisorId, department, office } = req.body;
    if (!supervisorId) {
      await conn.rollback();
      return res.status(400).json({ message: 'supervisorId is required.' });
    }
    if (!department && !office) {
      await conn.rollback();
      return res.status(400).json({ message: 'department or office is required for bulk assignment.' });
    }

    // Verify supervisor designation
    const [supRows] = await conn.query(
      "SELECT id, first_name, last_name, is_supervisor FROM users WHERE id = ? AND status = 'active'",
      [supervisorId]
    );
    if (!supRows[0] || !supRows[0].is_supervisor) {
      await conn.rollback();
      return res.status(400).json({ message: 'The selected user does not have the Supervisor designation.' });
    }
    const supName = [supRows[0].first_name, supRows[0].last_name].filter(Boolean).join(' ') || 'Assigned Supervisor';

    let whereClause = "role IN ('faculty', 'staff') AND id != ? AND status = 'active'";
    const params = [supervisorId];
    if (department) { whereClause += ' AND department = ?'; params.push(department); }
    if (office)      { whereClause += ' AND office = ?';     params.push(office); }

    const [targetUsers] = await conn.query(
      `SELECT id, first_name, last_name FROM users WHERE ${whereClause}`,
      params
    );

    const [result] = await conn.query(
      `UPDATE users SET supervisor_id = ? WHERE ${whereClause}`,
      [supervisorId, ...params]
    );

    const targetGroup = department ? `Department of ${department}` : `Office of ${office}`;

    if (targetUsers.length > 0) {
      const userIds = targetUsers.map(u => u.id);
      await notifyMany(
        conn,
        userIds,
        'Immediate Supervisor Assigned',
        `${supName} has been assigned as your Immediate Supervisor for ${targetGroup}.`,
        '/settings'
      );
      await notify(
        conn,
        supervisorId,
        `Supervision Assigned: ${targetGroup}`,
        `You have been assigned as Immediate Supervisor for ${targetUsers.length} account(s) in ${targetGroup}.`,
        '/supervisor-queue'
      );
    }

    await auditLog(conn, {
      actorId: req.user.id,
      action: 'user.bulk_supervisor_assigned',
      entity: 'user',
      entityId: 'bulk',
      details: JSON.stringify({ supervisorId, department, office, affectedRows: result.affectedRows })
    });

    await conn.commit();
    res.json({ message: `Supervisor assigned to ${result.affectedRows} account(s).`, affectedRows: result.affectedRows });
  } catch (err) {
    await conn.rollback();
    console.error('PUT /users/bulk-assign-supervisor error:', err);
    res.status(500).json({ message: 'Failed to bulk-assign supervisor.' });
  } finally {
    conn.release();
  }
});

// PUT /api/users/:id - update profile fields
// Superadmin can update any field. The account owner can update their own
// non-privileged fields (name, contact, photo, academicRank, etc.) but cannot
// change their own role, status, or is_supervisor flag.
router.put('/:id', verifyToken, async (req, res) => {
  const targetId = Number(req.params.id);
  const isSelf = req.user.id === targetId;
  const isSuperAdmin = req.user.role === 'superadmin';

  // Only superadmin OR the account owner may update this profile.
  if (!isSuperAdmin && !isSelf) {
    return res.status(403).json({ message: 'Forbidden.' });
  }

  try {
    const {
      firstName,
      middleName,
      lastName,
      extName,
      ext_name,
      idNumber,
      id_number,
      department,
      office,
      academicRank,
      academic_rank,
      contactNumber,
      role,
      isSupervisor,
      is_supervisor,
      gender,
      address,
      birthday,
      age,
      idPhotoUrl,
      id_photo_url,
      specialization,
      availabilityStatus,
      availability_status,
      roleTitle,
      role_title,
      altEmail,
      alt_email,
      bio,
      avatarColor,
      avatar_color,
      termStartYear,
      term_start_year,
      termEndYear,
      term_end_year,
    } = req.body;

    const cleanFirstName = firstName !== undefined && firstName !== null ? String(firstName).trim() : null;
    const cleanLastName = lastName !== undefined && lastName !== null ? String(lastName).trim() : null;
    const finalIdNumber = idNumber !== undefined ? idNumber : id_number;
    const finalPhotoUrl = idPhotoUrl !== undefined ? idPhotoUrl : id_photo_url;
    const finalAcademicRank = academicRank !== undefined ? academicRank : academic_rank;
    const hasExtUpdate = extName !== undefined || ext_name !== undefined;
    const rawExt = extName !== undefined ? extName : ext_name;
    const finalExtName = hasExtUpdate ? (String(rawExt || '').trim() || null) : undefined;
    const hasMiddleUpdate = middleName !== undefined && middleName !== null;
    const finalMiddleName = hasMiddleUpdate ? (String(middleName).trim() || null) : null;
    const hasRoleTitleUpdate = roleTitle !== undefined || role_title !== undefined;
    const rawRoleTitle = roleTitle !== undefined ? roleTitle : role_title;
    const finalRoleTitle = hasRoleTitleUpdate ? (String(rawRoleTitle || '').trim() || null) : null;
    const hasAltEmailUpdate = altEmail !== undefined || alt_email !== undefined;
    const rawAltEmail = altEmail !== undefined ? altEmail : alt_email;
    const finalAltEmail = hasAltEmailUpdate ? (String(rawAltEmail || '').trim() || null) : null;
    const hasBioUpdate = bio !== undefined;
    const finalBio = hasBioUpdate ? (String(bio || '').trim() || null) : null;
    const hasAvatarColorUpdate = avatarColor !== undefined || avatar_color !== undefined;
    const rawAvatarColor = avatarColor !== undefined ? avatarColor : avatar_color;
    const finalAvatarColor = hasAvatarColorUpdate ? (String(rawAvatarColor || '').trim() || null) : null;
    const hasTermUpdate = isSuperAdmin && (
      termStartYear !== undefined || term_start_year !== undefined ||
      termEndYear !== undefined || term_end_year !== undefined
    );
    const termCheck = hasTermUpdate
      ? validateAcademicTerm(
          termStartYear !== undefined ? termStartYear : term_start_year,
          termEndYear !== undefined ? termEndYear : term_end_year,
          'Personnel term'
        )
      : { start: null, end: null, error: null };
    if (termCheck.error) {
      return res.status(400).json({ message: termCheck.error });
    }

    const updateErr =
      (firstName !== undefined && firstName !== null ? validatePersonName(cleanFirstName, 'First name', { required: true }) : null) ||
      (middleName !== undefined && middleName !== null ? validatePersonName(middleName, 'Middle name', { required: false }) : null) ||
      (lastName !== undefined && lastName !== null ? validatePersonName(cleanLastName, 'Last name', { required: true }) : null) ||
      (hasAltEmailUpdate && finalAltEmail ? validateEmail(finalAltEmail, { required: false, label: 'Alternate email' }) : null) ||
      (gender !== undefined && gender !== null && String(gender).trim() !== '' ? validateGender(gender, { required: false }) : null) ||
      (contactNumber !== undefined && contactNumber !== null && String(contactNumber).trim() !== '' ? validatePhone12(contactNumber, { required: false, label: 'Contact number' }) : null) ||
      (finalIdNumber !== undefined && finalIdNumber !== null && String(finalIdNumber).trim() !== '' ? validateIdNumber(finalIdNumber, { required: false }) : null) ||
      validateAge(age);
    if (updateErr) {
      return res.status(400).json({ message: updateErr });
    }

    // Self-update: block privileged fields
    const effectiveRole = isSelf && !isSuperAdmin ? undefined : role;
    const effectiveIsSupVal = isSelf && !isSuperAdmin
      ? undefined
      : (isSupervisor !== undefined ? (isSupervisor ? 1 : 0) : (is_supervisor !== undefined ? (is_supervisor ? 1 : 0) : undefined));

    const rawAvail = availabilityStatus || availability_status;
    const finalAvail = rawAvail !== undefined && rawAvail !== null ? (['available', 'busy', 'off_duty'].includes(String(rawAvail).toLowerCase()) ? String(rawAvail).toLowerCase() : null) : null;

    // Role allow-list guard — prevents privilege escalation via crafted API body.
    // 'supervisor' is NOT a role; designation is controlled via PUT /:id/supervisor-designation.
    if (effectiveRole !== undefined && effectiveRole !== null) {
      const allowedRoles = ['superadmin', 'admin', 'campus_admin', 'faculty', 'staff', 'maintenance', 'technician'];
      if (!allowedRoles.includes(String(effectiveRole).toLowerCase())) {
        return res.status(400).json({ message: `role must be one of: ${allowedRoles.join(', ')}.` });
      }
      if (String(effectiveRole).toLowerCase() === 'admin') {
        const [targetRows] = await pool.query('SELECT status FROM users WHERE id = ? LIMIT 1', [targetId]);
        if (targetRows.length > 0 && targetRows[0].status === 'active') {
          const activeAdmin = await findActivePdasAdmin(pool, targetId);
          if (activeAdmin) {
            return res.status(409).json({ message: activeAdminConflictMessage(activeAdmin) });
          }
        }
      }
    }
    const [result] = await pool.query(
      `UPDATE users SET
         first_name = COALESCE(?, first_name),
         middle_name = IF(? = 1, ?, middle_name),
         last_name = COALESCE(?, last_name),
         ext_name = IF(? = 1, ?, ext_name),
         id_number = COALESCE(?, id_number),
         department = COALESCE(?, department),
         office = COALESCE(?, office),
         academic_rank = COALESCE(?, academic_rank),
         contact_number = COALESCE(?, contact_number),
         role = COALESCE(?, role),
         is_supervisor = COALESCE(?, is_supervisor),
         gender = COALESCE(?, gender),
         address = COALESCE(?, address),
         birthday = COALESCE(?, birthday),
         age = COALESCE(?, age),
         id_photo_url = COALESCE(?, id_photo_url),
         specialization = COALESCE(?, specialization),
         availability_status = COALESCE(?, availability_status),
         role_title = IF(? = 1, ?, role_title),
         alt_email = IF(? = 1, ?, alt_email),
         bio = IF(? = 1, ?, bio),
         avatar_color = IF(? = 1, ?, avatar_color),
         term_start_year = IF(? = 1, ?, term_start_year),
         term_end_year = IF(? = 1, ?, term_end_year)
       WHERE id = ?`,
      [cleanFirstName, hasMiddleUpdate ? 1 : 0, finalMiddleName, cleanLastName, hasExtUpdate ? 1 : 0, finalExtName ?? null, finalIdNumber, department, office, finalAcademicRank, contactNumber, effectiveRole, effectiveIsSupVal, gender, address, birthday, age, finalPhotoUrl, specialization, finalAvail, hasRoleTitleUpdate ? 1 : 0, finalRoleTitle, hasAltEmailUpdate ? 1 : 0, finalAltEmail, hasBioUpdate ? 1 : 0, finalBio, hasAvatarColorUpdate ? 1 : 0, finalAvatarColor, hasTermUpdate ? 1 : 0, termCheck.start, hasTermUpdate ? 1 : 0, termCheck.end, targetId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }
    // Re-sync Immediate Supervisor whenever office, department, or role changes
    if (department !== undefined || office !== undefined || effectiveRole !== undefined) {
      await syncUserSupervisorFromOrgUnit(pool, targetId);
    }
    // A role or name change must take effect immediately on the next request.
    invalidateUserCache(targetId);
    await auditLog(pool, {
      actorId: req.user.id,
      action: 'user.updated',
      entity: 'user',
      entityId: String(targetId),
      details: `Updated user profile #${targetId}`,
    });
    const [freshRows] = await pool.query(
      `SELECT id, first_name, middle_name, last_name, ext_name, id_number, email, role,
              is_supervisor, supervisor_id, department, office, academic_rank, contact_number,
              role_title, alt_email, bio, avatar_color,
              gender, address, birthday, age, id_photo_url, specialization,
              availability_status, term_start_year, term_end_year, status
         FROM users WHERE id = ? LIMIT 1`,
      [targetId]
    );
    const updatedRow = freshRows[0] || null;
    if (updatedRow) {
      updatedRow.name = [updatedRow.first_name, updatedRow.middle_name, updatedRow.last_name, updatedRow.ext_name]
        .filter(Boolean)
        .join(' ')
        .trim() || updatedRow.email;
    }
    res.json({ message: 'User updated.', user: updatedRow });
  } catch (err) {
    console.error('PUT /users/:id error:', err);
    res.status(500).json({ message: 'Failed to update user.' });
  }
});

// PUT /api/users/:id/status - activate/deactivate
router.put('/:id/status', requireRole('superadmin'), async (req, res) => {
  try {
    const { status } = req.body;
    if (!['active', 'inactive'].includes(status)) {
      return res.status(400).json({ message: "status must be 'active' or 'inactive'." });
    }
    if (status === 'active') {
      const [targetRows] = await pool.query('SELECT role FROM users WHERE id = ? LIMIT 1', [req.params.id]);
      if (targetRows.length > 0 && String(targetRows[0].role || '').toLowerCase() === 'admin') {
        const activeAdmin = await findActivePdasAdmin(pool, Number(req.params.id));
        if (activeAdmin) {
          return res.status(409).json({ message: activeAdminConflictMessage(activeAdmin) });
        }
      }
    }
    const [result] = await pool.query('UPDATE users SET status = ? WHERE id = ?', [status, req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }
    // Deactivation takes effect on the user's very next request rather than
    // when their token happens to expire.
    invalidateUserCache(Number(req.params.id));
    await auditLog(pool, {
      actorId: req.user.id,
      action: status === 'active' ? 'user.activated' : 'user.deactivated',
      entity: 'user',
      entityId: String(req.params.id),
      details: `User status set to ${status}`,
    });
    res.json({ message: `User marked ${status}.` });
  } catch (err) {
    console.error('PUT /users/:id/status error:', err);
    res.status(500).json({ message: 'Failed to update user status.' });
  }
});

// PUT /api/users/:id/availability - update technician availability (available, busy, off_duty)
router.put('/:id/availability', requireRole('superadmin', 'admin', 'maintenance', 'technician'), async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    const isAdminOrSuper = req.user.role === 'superadmin' || req.user.role === 'admin';
    if (!isAdminOrSuper && Number(req.user.id) !== targetId) {
      return res.status(403).json({ message: 'You can only update your own availability status.' });
    }
    const { availabilityStatus } = req.body;
    if (!['available', 'busy', 'off_duty'].includes(availabilityStatus)) {
      return res.status(400).json({ message: "availabilityStatus must be 'available', 'busy', or 'off_duty'." });
    }
    const [result] = await pool.query('UPDATE users SET availability_status = ? WHERE id = ?', [availabilityStatus, targetId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }
    invalidateUserCache(targetId);
    await auditLog(pool, {
      actorId: req.user.id,
      action: 'user.availability_updated',
      entity: 'user',
      entityId: String(targetId),
      details: `Availability status set to ${availabilityStatus}`,
    });
    res.json({ message: `Availability status updated to ${availabilityStatus}.`, availabilityStatus });
  } catch (err) {
    console.error('PUT /users/:id/availability error:', err);
    res.status(500).json({ message: 'Failed to update user availability.' });
  }
});

// DELETE /api/users/:id — Phase 2: soft delete (deactivate) instead of hard
// delete so history, tickets, and audit trails stay intact. Reactivate via
// PUT /:id/status. The users table has no deleted flag; 'inactive' is it.
router.delete('/:id', requireRole('superadmin'), async (req, res) => {
  let conn;
  try {
    if (Number(req.params.id) === req.user.id) {
      return res.status(400).json({ message: 'You cannot deactivate your own account.' });
    }
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [result] = await conn.query(
      "UPDATE users SET status = 'inactive' WHERE id = ? AND status <> 'inactive'",
      [req.params.id]
    );
    if (result.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'User not found or already inactive.' });
    }

    // Clear stale supervisor references so supervisees are not left linked to an inactive supervisor.
    const deactivatedId = Number(req.params.id);
    await conn.query('UPDATE users SET supervisor_id = NULL WHERE supervisor_id = ?', [deactivatedId]);
    await conn.query('DELETE FROM user_supervisors WHERE supervisor_id = ?', [deactivatedId]);
    await conn.query('UPDATE organizational_units SET supervisor_id = NULL WHERE supervisor_id = ?', [deactivatedId]);

    // The audit row goes in the same transaction. It used to be written through
    // the pool afterwards, so a failure there left a deactivated account with no
    // record of who did it.
    await auditLog(conn, {
      actorId: req.user.id,
      action: 'user.deactivated',
      entity: 'user',
      entityId: req.params.id
    });
    await conn.commit();
    invalidateUserCache(Number(req.params.id));

    res.json({ message: 'User deactivated.' });
  } catch (err) {
    if (conn) await conn.rollback();
    console.error('DELETE /users/:id error:', err);
    res.status(500).json({ message: 'Failed to remove user.' });
  } finally {
    if (conn) conn.release();
  }
});

// PUT /api/users/:id/supervisor-designation — toggle is_supervisor flag (admin only)
router.put('/:id/supervisor-designation', requireRole('superadmin'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const userId = Number(req.params.id);
    const { isSupervisor } = req.body;
    if (typeof isSupervisor !== 'boolean' && isSupervisor !== 0 && isSupervisor !== 1) {
      await conn.rollback();
      return res.status(400).json({ message: 'isSupervisor must be true or false.' });
    }
    const newVal = isSupervisor ? 1 : 0;

    // Cannot self-designate
    if (userId === req.user.id) {
      await conn.rollback();
      return res.status(400).json({ message: 'You cannot change your own supervisor designation.' });
    }

    // Fetch current state for audit
    const [rows] = await conn.query(
      'SELECT id, first_name, last_name, role, is_supervisor FROM users WHERE id = ?',
      [userId]
    );
    if (!rows[0]) {
      await conn.rollback();
      return res.status(404).json({ message: 'User not found.' });
    }
    const target = rows[0];
    if (!['faculty', 'staff'].includes(target.role)) {
      await conn.rollback();
      return res.status(400).json({ message: 'Supervisor designation can only be set on Faculty or Staff accounts.' });
    }

    // If removing designation, clear all supervisor references for their supervisees and org units
    if (!newVal && target.is_supervisor) {
      await conn.query('UPDATE users SET supervisor_id = NULL WHERE supervisor_id = ?', [userId]);
      await conn.query('DELETE FROM user_supervisors WHERE supervisor_id = ?', [userId]);
      await conn.query('UPDATE organizational_units SET supervisor_id = NULL WHERE supervisor_id = ?', [userId]);
      console.log(`[supervisor] Cleared supervisees and org-unit head links of user ${userId} (designation removed).`);
    }

    await conn.query('UPDATE users SET is_supervisor = ? WHERE id = ?', [newVal, userId]);
    invalidateUserCache(userId);

    await auditLog(conn, {
      actorId: req.user.id,
      action: newVal ? 'user.supervisor_designated' : 'user.supervisor_designation_removed',
      entity: 'user',
      entityId: String(userId),
      details: JSON.stringify({
        targetName: `${target.first_name} ${target.last_name}`,
        oldValue: target.is_supervisor ? true : false,
        newValue: Boolean(newVal),
        changedBy: req.user.name || req.user.email
      })
    });

    await conn.commit();
    res.json({ message: newVal ? 'Supervisor designation granted.' : 'Supervisor designation removed. Team members have been reassigned.' });
  } catch (err) {
    await conn.rollback();
    console.error('PUT /users/:id/supervisor-designation error:', err);
    res.status(500).json({ message: 'Failed to update supervisor designation.' });
  } finally {
    conn.release();
  }
});

// PUT /api/users/:id/assign-supervisor — assign/reassign one or multiple Immediate Supervisors to a user
router.put('/:id/assign-supervisor', requireRole('superadmin'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const userId = Number(req.params.id);
    const { supervisorId, supervisorIds } = req.body;

    // Normalize input: supports new `supervisorIds: number[]` OR legacy `supervisorId: number | null`
    const rawIds = Array.isArray(supervisorIds)
      ? supervisorIds
      : (supervisorId !== null && supervisorId !== undefined && supervisorId !== '' ? [supervisorId] : []);
    const targetSupIds = [...new Set(rawIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];

    if (targetSupIds.includes(userId)) {
      await conn.rollback();
      return res.status(400).json({ message: 'A user cannot be their own supervisor.' });
    }

    const [uRows] = await conn.query(
      'SELECT id, first_name, last_name, role, department, office, supervisor_id FROM users WHERE id = ?',
      [userId]
    );
    if (!uRows[0]) {
      await conn.rollback();
      return res.status(404).json({ message: 'User not found.' });
    }

    const validSupervisors = [];
    if (targetSupIds.length > 0) {
      const ph = targetSupIds.map(() => '?').join(', ');
      const [supRows] = await conn.query(
        `SELECT id, first_name, middle_name, last_name, ext_name, is_supervisor
         FROM users WHERE id IN (${ph}) AND status = 'active'`,
        targetSupIds
      );
      if (supRows.length !== targetSupIds.length || supRows.some((s) => !s.is_supervisor)) {
        await conn.rollback();
        return res.status(400).json({ message: 'One or more selected users do not have the active Supervisor designation.' });
      }
      for (const s of supRows) {
        validSupervisors.push({
          id: s.id,
          name: [s.first_name, s.middle_name, s.last_name, s.ext_name].filter(Boolean).join(' ').trim() || 'Assigned Supervisor',
        });
      }
    }

    const [oldPairs] = await conn.query('SELECT supervisor_id FROM user_supervisors WHERE user_id = ?', [userId]);
    const oldSupervisorIds = oldPairs.map((r) => r.supervisor_id);
    const primarySupId = targetSupIds[0] || null;

    await conn.query('DELETE FROM user_supervisors WHERE user_id = ?', [userId]);
    if (targetSupIds.length > 0) {
      const ph = targetSupIds.map(() => '(?, ?)').join(', ');
      await conn.query(
        `INSERT INTO user_supervisors (user_id, supervisor_id) VALUES ${ph}`,
        targetSupIds.flatMap((sid) => [userId, sid])
      );
    }
    await conn.query('UPDATE users SET supervisor_id = ? WHERE id = ?', [primarySupId, userId]);
    invalidateUserCache(userId);

    const userName = [uRows[0].first_name, uRows[0].last_name].filter(Boolean).join(' ') || 'Employee';
    const userUnit = uRows[0].department || uRows[0].office || 'Faculty/Staff';
    const supNamesJoined = validSupervisors.map((s) => s.name).join(', ');

    if (validSupervisors.length > 0) {
      const label = validSupervisors.length > 1 ? 'Immediate Supervisors' : 'Immediate Supervisor';
      await notify(
        conn,
        userId,
        `${label} Assigned`,
        `${supNamesJoined} ${validSupervisors.length > 1 ? 'have' : 'has'} been assigned as your ${label}.`,
        '/settings'
      );
      await notifyMany(
        conn,
        targetSupIds,
        'New Team Member Assigned',
        `${userName} (${userUnit}) has been assigned under your supervision.`,
        '/supervisor-queue'
      );
    } else {
      await notify(
        conn,
        userId,
        'Supervisor Assignment Updated',
        'Your Immediate Supervisor assignment has been cleared by the Administrator.',
        '/settings'
      );
    }

    await auditLog(conn, {
      actorId: req.user.id,
      action: 'user.supervisor_assigned',
      entity: 'user',
      entityId: String(userId),
      details: JSON.stringify({
        oldSupervisorIds,
        newSupervisorIds: targetSupIds,
        changedBy: req.user.name || req.user.email
      })
    });

    await conn.commit();
    res.json({
      message: validSupervisors.length > 0
        ? `Assigned ${validSupervisors.length} immediate supervisor${validSupervisors.length > 1 ? 's' : ''}.`
        : 'Supervisor assignment cleared.',
      supervisorIds: targetSupIds,
    });
  } catch (err) {
    await conn.rollback();
    console.error('PUT /users/:id/assign-supervisor error:', err);
    res.status(500).json({ message: 'Failed to assign supervisor.' });
  } finally {
    conn.release();
  }
});

export default router;

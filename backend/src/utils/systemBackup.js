const SAFE_USER_COLUMNS = [
  'id',
  'first_name',
  'middle_name',
  'last_name',
  'ext_name',
  'id_number',
  'email',
  'role',
  'department',
  'office',
  'academic_rank',
  'contact_number',
  'gender',
  'status',
  'is_supervisor',
  'supervisor_id',
  'availability_status',
  'specialization',
  'term_start_year',
  'term_end_year',
  'consent_at',
  'created_at',
  'updated_at',
].join(', ');

/**
 * Query live database health metrics, latency, and institutional record counts.
 */
export async function collectSystemStatus(pool) {
  const startedAt = Date.now();
  await pool.query('SELECT 1');
  const dbLatencyMs = Date.now() - startedAt;

  const tables = [
    ['users', 'users'],
    ['organizational_units', 'organizationalUnits'],
    ['campus_locations', 'campusLocations'],
    ['job_requests', 'jobRequests'],
    ['preventive_maintenance_schedules', 'preventiveSchedules'],
    ['evaluations', 'evaluations'],
    ['audit_log', 'auditLogs'],
  ];

  const countEntries = await Promise.all(
    tables.map(async ([tableName, key]) => {
      try {
        const [rows] = await pool.query(`SELECT COUNT(*) AS total FROM \`${tableName}\``);
        return [key, Number(rows?.[0]?.total || 0)];
      } catch {
        return [key, 0];
      }
    })
  );

  const mem = process.memoryUsage();
  return {
    status: 'ok',
    service: 'fixit-pdas-backend',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    nodeVersion: process.version,
    memoryMb: {
      rss: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      heapUsed: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
    },
    dbLatencyMs,
    dbPoolLimit: Math.max(5, Math.min(100, Number(process.env.DB_POOL_LIMIT) || 20)),
    officeHoursEnforced: String(process.env.OFFICE_HOURS_ENFORCED || 'true').trim().toLowerCase() !== 'false',
    emailEnabled: String(process.env.ENABLE_EMAIL_NOTIFICATIONS || 'false').trim().toLowerCase() === 'true',
    counts: Object.fromEntries(countEntries),
  };
}

/**
 * Build a portable JSON snapshot of institutional tables while explicitly
 * excluding password hashes, OTP tokens, and revoked session hashes.
 */
export async function buildSafeBackupSnapshot(pool) {
  const [
    [users],
    [organizationalUnits],
    [campusLocations],
    [jobRequests],
    [preventiveSchedules],
    [evaluations],
    [auditLogs],
  ] = await Promise.all([
    pool.query(`SELECT ${SAFE_USER_COLUMNS} FROM users ORDER BY id ASC`),
    pool.query('SELECT * FROM organizational_units ORDER BY id ASC'),
    pool.query('SELECT * FROM campus_locations ORDER BY id ASC'),
    pool.query('SELECT * FROM job_requests ORDER BY id ASC'),
    pool.query('SELECT * FROM preventive_maintenance_schedules ORDER BY id ASC'),
    pool.query('SELECT * FROM evaluations ORDER BY id ASC'),
    pool.query('SELECT * FROM audit_log ORDER BY id DESC LIMIT 5000'),
  ]);

  return {
    schema: 'fixit-pdas-backup-v1',
    exportedAt: new Date().toISOString(),
    excludedSensitiveTables: ['revoked_tokens', 'password_hash', 'reset_otp'],
    counts: {
      users: users.length,
      organizationalUnits: organizationalUnits.length,
      campusLocations: campusLocations.length,
      jobRequests: jobRequests.length,
      preventiveSchedules: preventiveSchedules.length,
      evaluations: evaluations.length,
      auditLogs: auditLogs.length,
    },
    data: {
      users,
      organizationalUnits,
      campusLocations,
      jobRequests,
      preventiveSchedules,
      evaluations,
      auditLogs,
    },
  };
}

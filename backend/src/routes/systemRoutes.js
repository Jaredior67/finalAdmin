import { Router } from 'express';
import pool from '../config/db.js';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { auditLog } from '../utils/auditLog.js';
import { collectSystemStatus, buildSafeBackupSnapshot } from '../utils/systemBackup.js';

const router = Router();

// GET /api/system/status — live database & runtime diagnostics (superadmin only)
router.get('/status', verifyToken, requireRole('superadmin'), async (_req, res) => {
  try {
    const status = await collectSystemStatus(pool);
    return res.json(status);
  } catch (err) {
    console.error('GET /api/system/status error:', err);
    return res.status(503).json({
      status: 'degraded',
      message: 'Failed to collect live system diagnostics.',
    });
  }
});

// GET /api/system/backup — export sanitized institutional JSON backup (superadmin only, disabled over HTTP by default)
router.get('/backup', verifyToken, requireRole('superadmin'), async (req, res) => {
  if (String(process.env.ENABLE_WEB_BACKUP_EXPORT || 'false').trim().toLowerCase() !== 'true') {
    return res.status(403).json({
      message: 'Web backup export is disabled. Use the server CLI backup tool instead.',
    });
  }
  try {
    const snapshot = await buildSafeBackupSnapshot(pool);
    await auditLog(pool, {
      actorId: req.user.id,
      action: 'SYSTEM_BACKUP_EXPORTED',
      entity: 'system',
      entityId: null,
      details: JSON.stringify({ counts: snapshot.counts }),
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="fixit-pdas-backup-${dateStamp}.json"`);
    return res.send(JSON.stringify(snapshot, null, 2));
  } catch (err) {
    console.error('GET /api/system/backup error:', err);
    return res.status(500).json({ message: 'Failed to generate system backup snapshot.' });
  }
});

export default router;

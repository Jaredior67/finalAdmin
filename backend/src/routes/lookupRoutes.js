import { Router } from 'express';
import pool from '../config/db.js';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { REQUEST_CATEGORIES } from '../scripts/autoSetup.js';

const router = Router();

// GET /api/lookups/campus-locations - any authenticated user
router.get('/campus-locations', verifyToken, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM campus_locations ORDER BY building, floor, room');
    res.json(rows);
  } catch (err) {
    console.error('GET /lookups/campus-locations error:', err);
    res.status(500).json({ message: 'Failed to fetch campus locations.' });
  }
});

// POST /api/lookups/campus-locations - superadmin or admin
router.post('/campus-locations', verifyToken, requireRole('superadmin', 'admin'), async (req, res) => {
  try {
    const { building, floor, room, description, qrCode } = req.body;
    if (!building) {
      return res.status(400).json({ message: 'building is required.' });
    }
    /* The tag is what the scanner matches on, and the database enforces
       uniqueness on it — so a duplicate is rejected here with a readable
       message instead of surfacing as an opaque ER_DUP_ENTRY 500. */
    const tag = typeof qrCode === 'string' ? qrCode.trim().slice(0, 64) : null;
    if (tag) {
      const [dupe] = await pool.query('SELECT id FROM campus_locations WHERE qr_code = ?', [tag]);
      if (dupe.length > 0) {
        return res.status(409).json({ message: `QR tag ${tag} is already registered to another location.` });
      }
    }
    const [result] = await pool.query(
      'INSERT INTO campus_locations (building, floor, room, description, qr_code) VALUES (?, ?, ?, ?, ?)',
      [building, floor || null, room || null, description || null, tag]
    );
    res.status(201).json({ message: 'Location added.', id: result.insertId });
  } catch (err) {
    console.error('POST /lookups/campus-locations error:', err);
    res.status(500).json({ message: 'Failed to add location.' });
  }
});

// PUT /api/lookups/campus-locations/:id - superadmin or admin
router.put('/campus-locations/:id', verifyToken, requireRole('superadmin', 'admin'), async (req, res) => {
  try {
    const { building, floor, room, description, qrCode } = req.body;
    const tag = qrCode === undefined || qrCode === null ? null : String(qrCode).trim().slice(0, 64);
    if (tag) {
      const [dupe] = await pool.query(
        'SELECT id FROM campus_locations WHERE qr_code = ? AND id <> ?',
        [tag, req.params.id]
      );
      if (dupe.length > 0) {
        return res.status(409).json({ message: `QR tag ${tag} is already registered to another location.` });
      }
    }
    const [result] = await pool.query(
      `UPDATE campus_locations SET
         building = COALESCE(?, building),
         floor = COALESCE(?, floor),
         room = COALESCE(?, room),
         description = COALESCE(?, description),
         qr_code = COALESCE(?, qr_code)
       WHERE id = ?`,
      [building, floor, room, description, tag, req.params.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Location not found.' });
    }
    res.json({ message: 'Location updated.' });
  } catch (err) {
    console.error('PUT /lookups/campus-locations/:id error:', err);
    res.status(500).json({ message: 'Failed to update location.' });
  }
});

// DELETE /api/lookups/campus-locations/:id - superadmin or admin
router.delete('/campus-locations/:id', verifyToken, requireRole('superadmin', 'admin'), async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM campus_locations WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Location not found.' });
    }
    res.json({ message: 'Location removed.' });
  } catch (err) {
    console.error('DELETE /lookups/campus-locations/:id error:', err);
    res.status(500).json({ message: 'Failed to remove location.' });
  }
});

// GET /api/lookups/categories - static reference data used by the frontend
router.get('/categories', verifyToken, (req, res) => {
  res.json(REQUEST_CATEGORIES);
});

// GET /api/lookups/priorities
router.get('/priorities', verifyToken, (req, res) => {
  res.json(['low', 'medium', 'high', 'urgent']);
});

// GET /api/lookups/qr/:code — public read-only resolver for scanned QR tags.
// Returns non-sensitive room location metadata only so scanning a room QR
// displays the room name before sign-in and resolves newly created rooms on scan.
router.get('/qr/:code', async (req, res) => {
  try {
    const raw = String(req.params.code || '').trim();
    if (!raw || raw.length > 120) {
      return res.status(400).json({ message: 'Invalid QR tag parameter.' });
    }

    let [rows] = await pool.query(
      `SELECT id, building, floor, room, description, qr_code
       FROM campus_locations
       WHERE LOWER(qr_code) = LOWER(?)
       LIMIT 1`,
      [raw]
    );

    if (rows.length === 0 && /^\d+$/.test(raw)) {
      [rows] = await pool.query(
        `SELECT id, building, floor, room, description, qr_code
         FROM campus_locations
         WHERE id = ?
         LIMIT 1`,
        [Number(raw)]
      );
    }

    if (rows.length === 0) {
      [rows] = await pool.query(
        `SELECT id, building, floor, room, description, qr_code
         FROM campus_locations
         WHERE LOWER(room) = LOWER(?)
         LIMIT 1`,
        [raw]
      );
    }

    if (rows.length === 0) {
      return res.status(404).json({ message: 'QR location not found.' });
    }

    const row = rows[0];
    return res.json({
      id: row.id,
      locationId: row.id,
      building: row.building || '',
      floor: row.floor || 'Ground Floor',
      room: row.room || '',
      description: row.description || '',
      qrCodeRef: row.qr_code || '',
    });
  } catch (err) {
    console.error('GET /lookups/qr/:code error:', err);
    return res.status(500).json({ message: 'Failed to resolve QR location.' });
  }
});

export default router;

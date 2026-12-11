import { Router } from 'express';
import pool from '../config/db.js';
import { verifyToken } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { notifyUser, notifyUsers } from '../utils/notificationService.js';

const router = Router();
const contactLimiter = rateLimit({ windowMs: 60 * 1000, max: 10 });

const isAdminOrSuperAdmin = (user) =>
  user?.role === 'admin' || user?.role === 'superadmin';

const formatSenderName = (user) =>
  [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.email || 'A user';

// POST /api/messages/contact - public intake from landing page Contact Us form
router.post('/contact', contactLimiter, async (req, res) => {
  try {
    const { name, email, message, subject } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: 'Name is required.' });
    }
    if (!email || !/^\S+@\S+\.\S+$/.test(String(email).trim())) {
      return res.status(400).json({ message: 'A valid email address is required.' });
    }
    if (!message || !String(message).trim()) {
      return res.status(400).json({ message: 'Message content is required.' });
    }
    if (String(name).trim().length > 150) {
      return res.status(400).json({ message: 'Name must be 150 characters or fewer.' });
    }
    if (String(email).trim().length > 150) {
      return res.status(400).json({ message: 'Email must be 150 characters or fewer.' });
    }
    if (String(message).trim().length > 5000) {
      return res.status(400).json({ message: 'Message must be 5000 characters or fewer.' });
    }

    const cleanName = String(name).trim();
    const cleanEmail = String(email).trim();
    const cleanMessage = String(message).trim();
    const cleanSubject = (subject && String(subject).trim()) || `Public Inquiry: ${cleanName}`;

    // Find system administrator accounts
    const [admins] = await pool.query(
      `SELECT id, first_name, last_name, email FROM users WHERE role IN ('admin', 'superadmin') AND status = 'active' ORDER BY id ASC`
    );

    const targetAdminId = admins.length > 0 ? admins[0].id : null;

    // Store in messages table with NULL sender_id and contact details
    const [result] = await pool.query(
      `INSERT INTO messages (sender_id, recipient_id, contact_name, contact_email, control_no, subject, body, is_read, last_sender_id)
       VALUES (NULL, ?, ?, ?, 'PUBLIC-CONTACT', ?, ?, FALSE, NULL)`,
      [targetAdminId, cleanName, cleanEmail, cleanSubject, cleanMessage]
    );

    // Notify all system administrators (in-app + Gmail)
    const preview = cleanMessage.length > 100 ? `${cleanMessage.slice(0, 97)}...` : cleanMessage;
    if (admins.length > 0) {
      await notifyUsers(
        pool,
        admins.map((a) => a.id),
        `New Contact Inquiry from ${cleanName}`,
        `Visitor ${cleanName} (${cleanEmail}) wrote: "${preview}"`,
        '/communication-box'
      );
    }

    res.status(201).json({
      success: true,
      message: 'Message delivered to the PDAS Director.',
      id: result.insertId
    });
  } catch (err) {
    console.error('POST /messages/contact error:', err);
    res.status(500).json({ message: 'Failed to deliver message to PDAS Director.' });
  }
});

router.use(verifyToken);

// GET /api/messages/participants - active users eligible for direct messaging
router.get('/participants', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, first_name, last_name, email, role, department, status
       FROM users
       WHERE status = 'active'
         AND role IN ('superadmin', 'admin', 'campus_admin', 'supervisor', 'faculty', 'staff', 'maintenance', 'technician')
       ORDER BY first_name ASC, last_name ASC`
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /messages/participants error:', err);
    res.status(500).json({ message: 'Failed to fetch message participants.' });
  }
});

// GET /api/messages - inbox + sent, ordered by latest activity, for the logged-in user
router.get('/', async (req, res) => {
  try {
    const isAdmin = isAdminOrSuperAdmin(req.user);
    const [rows] = await pool.query(
      `SELECT m.*,
              COALESCE(CONCAT(s.first_name, ' ', s.last_name), m.contact_name, 'Visitor') AS sender_name,
              COALESCE(s.email, m.contact_email) AS sender_email,
              CONCAT(r.first_name, ' ', r.last_name) AS recipient_name,
              r.email AS recipient_email,
              r.role AS recipient_role,
              s.role AS sender_role
       FROM messages m
       LEFT JOIN users s ON s.id = m.sender_id
       LEFT JOIN users r ON r.id = m.recipient_id
       WHERE m.sender_id = ? OR m.recipient_id = ? OR (? = TRUE AND m.sender_id IS NULL)
       ORDER BY COALESCE(m.updated_at, m.created_at) DESC, m.id DESC
       LIMIT 200`,
      [req.user.id, req.user.id, isAdmin]
    );

    if (rows.length > 0) {
      const msgIds = rows.map(r => r.id);
      const [replies] = await pool.query(
        `SELECT mr.*, CONCAT(u.first_name, ' ', u.last_name) AS sender_name, u.role AS sender_role
         FROM message_replies mr
         LEFT JOIN users u ON u.id = mr.sender_id
         WHERE mr.message_id IN (?)
         ORDER BY mr.created_at ASC, mr.id ASC`,
        [msgIds]
      );
      const replyMap = {};
      for (const rep of replies) {
        if (!replyMap[rep.message_id]) replyMap[rep.message_id] = [];
        replyMap[rep.message_id].push(rep);
      }
      for (const row of rows) {
        row.replies = replyMap[row.id] || [];
        const effectiveLastSender = row.last_sender_id ?? row.sender_id;
        row.is_unread_for_me = !row.is_read && Number(effectiveLastSender) !== Number(req.user.id);
      }
    }

    res.json(rows);
  } catch (err) {
    console.error('GET /messages error:', err);
    res.status(500).json({ message: 'Failed to fetch messages.' });
  }
});

// GET /api/messages/:id - a single thread (message + replies)
router.get('/:id', async (req, res) => {
  try {
    const isAdmin = isAdminOrSuperAdmin(req.user);
    const [msgRows] = await pool.query(
      `SELECT m.*,
              COALESCE(CONCAT(s.first_name, ' ', s.last_name), m.contact_name, 'Visitor') AS sender_name,
              COALESCE(s.email, m.contact_email) AS sender_email,
              CONCAT(r.first_name, ' ', r.last_name) AS recipient_name,
              r.email AS recipient_email
       FROM messages m
       LEFT JOIN users s ON s.id = m.sender_id
       LEFT JOIN users r ON r.id = m.recipient_id
       WHERE m.id = ?`,
      [req.params.id]
    );
    if (msgRows.length === 0) {
      return res.status(404).json({ message: 'Message not found.' });
    }
    const msg = msgRows[0];
    const isParticipant =
      Number(msg.sender_id) === Number(req.user.id) ||
      Number(msg.recipient_id) === Number(req.user.id) ||
      (isAdmin && msg.sender_id === null);

    if (!isParticipant) {
      return res.status(403).json({ message: 'You do not have permission to view this message.' });
    }

    const [replies] = await pool.query(
      `SELECT mr.*, CONCAT(u.first_name, ' ', u.last_name) AS sender_name, u.role AS sender_role
       FROM message_replies mr
       LEFT JOIN users u ON u.id = mr.sender_id
       WHERE mr.message_id = ? ORDER BY mr.created_at ASC, mr.id ASC`,
      [req.params.id]
    );

    const effectiveLastSender = msg.last_sender_id ?? msg.sender_id;
    if (!msg.is_read && Number(effectiveLastSender) !== Number(req.user.id)) {
      await pool.query('UPDATE messages SET is_read = TRUE WHERE id = ?', [req.params.id]);
      msg.is_read = 1;
    }
    msg.is_unread_for_me = false;

    res.json({ ...msg, replies });
  } catch (err) {
    console.error('GET /messages/:id error:', err);
    res.status(500).json({ message: 'Failed to fetch message.' });
  }
});

// PUT /api/messages/:id/read - mark thread as read for any participant
router.put('/:id/read', async (req, res) => {
  try {
    const isAdmin = isAdminOrSuperAdmin(req.user);
    const [rows] = await pool.query('SELECT sender_id, recipient_id, last_sender_id FROM messages WHERE id = ?', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Message not found.' });
    }
    const row = rows[0];
    const isParticipant =
      Number(row.sender_id) === Number(req.user.id) ||
      Number(row.recipient_id) === Number(req.user.id) ||
      (isAdmin && row.sender_id === null);

    if (!isParticipant) {
      return res.status(403).json({ message: 'You do not have permission to update this message.' });
    }

    const effectiveLastSender = row.last_sender_id ?? row.sender_id;
    if (Number(effectiveLastSender) !== Number(req.user.id)) {
      await pool.query('UPDATE messages SET is_read = TRUE WHERE id = ?', [req.params.id]);
    }
    res.json({ message: 'Message marked as read.' });
  } catch (err) {
    console.error('PUT /messages/:id/read error:', err);
    res.status(500).json({ message: 'Failed to mark message as read.' });
  }
});

// POST /api/messages - start a new direct message thread
router.post('/', async (req, res) => {
  try {
    const { recipientId, subject, body, controlNo } = req.body;
    const cleanSubject = String(subject || '').trim();
    const cleanBody = String(body || '').trim();
    const cleanControlNo = controlNo ? String(controlNo).trim().slice(0, 60) : null;

    if (!cleanSubject || !cleanBody) {
      return res.status(400).json({ message: 'Subject and message body are required.' });
    }
    if (cleanSubject.length > 200 || cleanBody.length > 5000) {
      return res.status(400).json({ message: 'Subject must be 200 characters or fewer and body 5000 or fewer.' });
    }

    const numericRecipientId = Number(recipientId);
    if (!Number.isInteger(numericRecipientId) || numericRecipientId <= 0) {
      return res.status(400).json({ message: 'Please select a valid recipient.' });
    }
    if (numericRecipientId === Number(req.user.id)) {
      return res.status(400).json({ message: 'You cannot send a direct message to yourself.' });
    }

    const [recipRows] = await pool.query(
      "SELECT id, first_name, last_name, email, role FROM users WHERE id = ? AND status = 'active' LIMIT 1",
      [numericRecipientId]
    );
    if (recipRows.length === 0) {
      return res.status(404).json({ message: 'Selected recipient was not found or is inactive.' });
    }
    const recip = recipRows[0];

    const [result] = await pool.query(
      `INSERT INTO messages (sender_id, recipient_id, control_no, subject, body, is_read, last_sender_id)
       VALUES (?, ?, ?, ?, ?, FALSE, ?)`,
      [req.user.id, numericRecipientId, cleanControlNo, cleanSubject, cleanBody, req.user.id]
    );

    try {
      const senderName = formatSenderName(req.user);
      await notifyUser(
        pool,
        numericRecipientId,
        `New Message: ${cleanSubject.slice(0, 50)}`,
        `${senderName}: ${cleanBody.slice(0, 100)}`,
        '/messages',
        { ctaLabel: 'Open Messages' }
      );
    } catch (notifErr) {
      console.warn('Failed to create message notification:', notifErr.message);
    }

    res.status(201).json({
      message: 'Message sent.',
      id: result.insertId,
      sender_id: req.user.id,
      recipient_id: numericRecipientId,
      recipient_name: `${recip.first_name || ''} ${recip.last_name || ''}`.trim() || recip.email,
      control_no: cleanControlNo,
      subject: cleanSubject,
      body: cleanBody,
      created_at: new Date().toISOString()
    });
  } catch (err) {
    console.error('POST /messages error:', err);
    res.status(500).json({ message: 'Failed to send message.' });
  }
});

// PUT /api/messages/:id - edit the root message (sender only)
router.put('/:id', async (req, res) => {
  try {
    const cleanBody = String(req.body?.body || '').trim();
    if (!cleanBody) {
      return res.status(400).json({ message: 'Message body is required.' });
    }
    if (cleanBody.length > 5000) {
      return res.status(400).json({ message: 'Message must be 5000 characters or fewer.' });
    }
    const [rows] = await pool.query('SELECT sender_id FROM messages WHERE id = ?', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Message not found.' });
    }
    if (Number(rows[0].sender_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: 'You can only edit your own messages.' });
    }
    await pool.query(
      'UPDATE messages SET body = ?, edited_at = NOW(), updated_at = NOW() WHERE id = ?',
      [cleanBody, req.params.id]
    );
    res.json({ message: 'Message updated.', body: cleanBody, edited_at: new Date().toISOString() });
  } catch (err) {
    console.error('PUT /messages/:id error:', err);
    res.status(500).json({ message: 'Failed to update message.' });
  }
});

// DELETE /api/messages/:id - delete a conversation thread (sender, or admin/superadmin for public inquiry)
router.delete('/:id', async (req, res) => {
  try {
    const isAdmin = isAdminOrSuperAdmin(req.user);
    const [rows] = await pool.query('SELECT sender_id FROM messages WHERE id = ?', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Message not found.' });
    }
    const canDelete =
      Number(rows[0].sender_id) === Number(req.user.id) ||
      (isAdmin && rows[0].sender_id === null);
    if (!canDelete) {
      return res.status(403).json({ message: 'You can only delete conversations you started.' });
    }
    await pool.query('DELETE FROM messages WHERE id = ?', [req.params.id]);
    res.json({ message: 'Conversation deleted.' });
  } catch (err) {
    console.error('DELETE /messages/:id error:', err);
    res.status(500).json({ message: 'Failed to delete conversation.' });
  }
});

// POST /api/messages/:id/replies - send a reply and mark thread unread for the other participant
router.post('/:id/replies', async (req, res) => {
  try {
    const cleanBody = String(req.body?.body || '').trim();
    if (!cleanBody) {
      return res.status(400).json({ message: 'Reply body is required.' });
    }
    if (cleanBody.length > 5000) {
      return res.status(400).json({ message: 'Reply must be 5000 characters or fewer.' });
    }
    const [parent] = await pool.query('SELECT sender_id, recipient_id, subject FROM messages WHERE id = ?', [req.params.id]);
    if (parent.length === 0) {
      return res.status(404).json({ message: 'Message not found.' });
    }
    const isAdmin = isAdminOrSuperAdmin(req.user);
    const isParticipant =
      Number(parent[0].sender_id) === Number(req.user.id) ||
      Number(parent[0].recipient_id) === Number(req.user.id) ||
      (isAdmin && parent[0].sender_id === null);

    if (!isParticipant) {
      return res.status(403).json({ message: 'You do not have permission to reply to this message.' });
    }

    const [result] = await pool.query(
      'INSERT INTO message_replies (message_id, sender_id, body) VALUES (?, ?, ?)',
      [req.params.id, req.user.id, cleanBody]
    );

    // Mark parent thread unread for the other participant and bump activity timestamp
    await pool.query(
      'UPDATE messages SET is_read = FALSE, last_sender_id = ?, updated_at = NOW() WHERE id = ?',
      [req.user.id, req.params.id]
    );

    const notifyUserId = Number(parent[0].sender_id) === Number(req.user.id)
      ? parent[0].recipient_id
      : parent[0].sender_id;
    const senderName = formatSenderName(req.user);

    if (notifyUserId) {
      try {
        await notifyUser(
          pool,
          notifyUserId,
          `Reply: ${String(parent[0].subject || 'Direct Message').slice(0, 45)}`,
          `${senderName}: ${cleanBody.slice(0, 100)}`,
          '/messages',
          { ctaLabel: 'View Reply' }
        );
      } catch (notifErr) {
        console.warn('Failed to create reply notification:', notifErr.message);
      }
    }

    res.status(201).json({
      message: 'Reply sent.',
      id: result.insertId,
      sender_id: req.user.id,
      sender_name: senderName,
      body: cleanBody,
      created_at: new Date().toISOString()
    });
  } catch (err) {
    console.error('POST /messages/:id/replies error:', err);
    res.status(500).json({ message: 'Failed to send reply.' });
  }
});

// PUT /api/messages/:id/replies/:replyId - edit a reply (sender only)
router.put('/:id/replies/:replyId', async (req, res) => {
  try {
    const cleanBody = String(req.body?.body || '').trim();
    if (!cleanBody) {
      return res.status(400).json({ message: 'Reply body is required.' });
    }
    if (cleanBody.length > 5000) {
      return res.status(400).json({ message: 'Reply must be 5000 characters or fewer.' });
    }
    const [rows] = await pool.query(
      'SELECT sender_id FROM message_replies WHERE id = ? AND message_id = ?',
      [req.params.replyId, req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Reply not found.' });
    }
    if (Number(rows[0].sender_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: 'You can only edit your own replies.' });
    }
    await pool.query(
      'UPDATE message_replies SET body = ?, edited_at = NOW() WHERE id = ?',
      [cleanBody, req.params.replyId]
    );
    res.json({ message: 'Reply updated.', body: cleanBody, edited_at: new Date().toISOString() });
  } catch (err) {
    console.error('PUT /messages/:id/replies/:replyId error:', err);
    res.status(500).json({ message: 'Failed to update reply.' });
  }
});

// DELETE /api/messages/:id/replies/:replyId - delete a reply (sender only)
router.delete('/:id/replies/:replyId', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT sender_id FROM message_replies WHERE id = ? AND message_id = ?',
      [req.params.replyId, req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Reply not found.' });
    }
    if (Number(rows[0].sender_id) !== Number(req.user.id)) {
      return res.status(403).json({ message: 'You can only delete your own replies.' });
    }
    await pool.query('DELETE FROM message_replies WHERE id = ?', [req.params.replyId]);
    res.json({ message: 'Reply deleted.' });
  } catch (err) {
    console.error('DELETE /messages/:id/replies/:replyId error:', err);
    res.status(500).json({ message: 'Failed to delete reply.' });
  }
});

export default router;

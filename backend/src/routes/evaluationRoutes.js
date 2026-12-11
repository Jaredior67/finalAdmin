import { Router } from 'express';
import pool from '../config/db.js';
import { verifyToken } from '../middleware/auth.js';
import { canViewTicket, isPrivileged } from '../utils/ticketPolicy.js';
import { notifyUser, notifyUsers } from '../utils/notificationService.js';
import { allocateNextCsmDocCode } from '../utils/csmDocCode.js';

const router = Router();
router.use(verifyToken);

// POST /api/evaluations - requester rates a completed job request based on ISO/IEC 25010 (4 criteria)
router.post('/', async (req, res) => {
  try {
    const {
      jobRequestId,
      functionalSuitability,
      usability,
      reliability,
      performanceEfficiency,
      security,
      rating, // fallback single rating if passed
      comments,
      // CSM Fields (Client Satisfaction Measurement QF-HRM-15)
      consent,
      clientType,
      region,
      serviceAvailed,
      cc1,
      cc2,
      cc3,
      sqd0,
      sqd1,
      sqd2,
      sqd3,
      sqd4,
      sqd5,
      sqd6,
      sqd7,
      sqd8,
      suggestions,
      csmData
    } = req.body;

    if (!jobRequestId) {
      return res.status(400).json({ message: 'jobRequestId is required.' });
    }

    // Calculate fallback score from SQDs if ISO criteria not directly provided (0 = N/A, excluded from mean)
    const validSqd = [sqd0, sqd1, sqd2, sqd3, sqd4, sqd5, sqd6, sqd7, sqd8]
      .map(v => (v === undefined || v === null || v === '' ? NaN : Number(v)))
      .filter(v => !isNaN(v) && v >= 1 && v <= 5);
    const avgSqd = validSqd.length > 0 ? Math.round(validSqd.reduce((a, b) => a + b, 0) / validSqd.length) : 5;

    const pickScore = (primary, ratingVal, sqdVal, fallbackAvg) => {
      for (const candidate of [primary, ratingVal, sqdVal]) {
        if (candidate !== undefined && candidate !== null && candidate !== '') {
          const n = Number(candidate);
          if (!isNaN(n) && n >= 1 && n <= 5) return Math.round(n);
        }
      }
      return fallbackAvg;
    };

    const fs = Math.max(1, Math.min(5, pickScore(functionalSuitability, rating, sqd2, avgSqd)));
    const us = Math.max(1, Math.min(5, pickScore(usability, rating, sqd3, avgSqd)));
    const rel = Math.max(1, Math.min(5, pickScore(reliability, rating, sqd1, avgSqd)));
    const pe = Math.max(1, Math.min(5, pickScore(performanceEfficiency, rating, sqd4, avgSqd)));
    const sec = Math.max(1, Math.min(5, pickScore(security, rating, sqd6, avgSqd)));

    const [jobRows] = await pool.query(
      'SELECT * FROM job_requests WHERE id = ? OR ticket_no = ? OR official_tracking_no = ?',
      [jobRequestId, jobRequestId, jobRequestId]
    );
    const jobRequest = jobRows[0];
    if (!jobRequest) {
      return res.status(404).json({ message: 'Job request not found.' });
    }
    if (jobRequest.status !== 'Completed' && jobRequest.status !== 'completed') {
      return res.status(400).json({ message: 'Only completed job requests can be evaluated.' });
    }
    // Ownership: strictly restrict to the original requester who filed the ticket.
    const isOriginalRequester = Boolean(
      (jobRequest.requester_id && Number(jobRequest.requester_id) === Number(req.user.id)) ||
      (jobRequest.requester_email && req.user.email && jobRequest.requester_email.toLowerCase() === req.user.email.toLowerCase()) ||
      (jobRequest.requester_name && req.user.name && jobRequest.requester_name.toLowerCase() === req.user.name.toLowerCase())
    );
    if (!isOriginalRequester) {
      return res.status(403).json({ message: 'Only the original requester who filed this job request can submit Client Satisfaction (CSM) feedback.' });
    }

    const overallRating = Math.max(1, Math.min(5, Number(rating || Math.round((fs + us + rel + pe + sec) / 5))));

    /* One evaluation per user per ticket, with atomic per-program CSM Doc. Code generation. */
    let result;
    let csmDocCode = null;
    let csmUnitCode = null;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Check for duplicate before allocating a sequence number so duplicates never skip numbers.
      const [existingEval] = await conn.query(
        'SELECT id FROM evaluations WHERE job_request_id = ? AND evaluated_by = ? LIMIT 1 FOR UPDATE',
        [jobRequest.id, req.user.id]
      );
      if (existingEval.length > 0) {
        await conn.rollback();
        return res.status(409).json({ message: 'You have already submitted an evaluation for this job request.' });
      }

      // Resolve the requester's academic program or campus office (e.g., BSIT -> QF-BSIT-01, HRM -> QF-HRM-01)
      let rawUnit = '';
      if (jobRequest.requester_id) {
        const [[reqUser]] = await conn.query(
          'SELECT department, office FROM users WHERE id = ? LIMIT 1',
          [jobRequest.requester_id]
        );
        rawUnit = (reqUser?.department || '').trim() || (reqUser?.office || '').trim();
      }
      if (!rawUnit) {
        rawUnit = (req.user?.department || '').trim() || (req.user?.office || '').trim();
      }
      if (!rawUnit && jobRequest.request_details) {
        try {
          const parsedDetails = typeof jobRequest.request_details === 'string'
            ? JSON.parse(jobRequest.request_details)
            : jobRequest.request_details;
          rawUnit = String(parsedDetails?.department || parsedDetails?.office || parsedDetails?.officeOfClient || '').trim();
        } catch { /* ignore malformed request_details */ }
      }

      const allocated = await allocateNextCsmDocCode(conn, rawUnit);
      csmUnitCode = allocated.unitCode;
      csmDocCode = allocated.docCode;

      let parsedCsmObj = null;
      if (csmData) {
        if (typeof csmData === 'string') {
          try {
            parsedCsmObj = JSON.parse(csmData);
          } catch {
            parsedCsmObj = null;
          }
        } else if (typeof csmData === 'object') {
          parsedCsmObj = { ...csmData };
        }
      }

      const normalizedCc1 = cc1 ? String(cc1).trim() : null;
      const normalizedCc2 = normalizedCc1 === '4' ? '5' : (cc2 ? String(cc2).trim() : null);
      const normalizedCc3 = normalizedCc1 === '4' ? '4' : (cc3 ? String(cc3).trim() : null);

      const csmPayloadObj = parsedCsmObj
        ? { ...parsedCsmObj, cc1: normalizedCc1 ?? parsedCsmObj.cc1, cc2: normalizedCc2 ?? parsedCsmObj.cc2, cc3: normalizedCc3 ?? parsedCsmObj.cc3, docCode: csmDocCode, departmentCode: csmUnitCode }
        : {
            docCode: csmDocCode,
            departmentCode: csmUnitCode,
            consent: consent ?? 1,
            clientType: clientType || 'Government',
            region: region || 'Region VI - Western Visayas',
            serviceAvailed: serviceAvailed || jobRequest.official_tracking_no || jobRequest.ticket_no,
            cc1: normalizedCc1, cc2: normalizedCc2, cc3: normalizedCc3,
            sqd: { sqd0, sqd1, sqd2, sqd3, sqd4, sqd5, sqd6, sqd7, sqd8 },
            suggestions: suggestions || comments || null
          };
      const csmPayload = JSON.stringify(csmPayloadObj);

      [result] = await conn.query(
        `INSERT INTO evaluations
          (job_request_id, evaluated_by, rating, functional_suitability, usability, reliability, performance_efficiency, security, comments,
           consent, client_type, region, service_availed, cc1, cc2, cc3, sqd0, sqd1, sqd2, sqd3, sqd4, sqd5, sqd6, sqd7, sqd8, suggestions, csm_data, csm_doc_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          jobRequest.id, req.user.id, overallRating, fs, us, rel, pe, sec, comments || suggestions || null,
          consent ?? 1, clientType || 'Government', region || 'Region VI - Western Visayas', serviceAvailed || jobRequest.ticket_no,
          normalizedCc1, normalizedCc2, normalizedCc3,
          sqd0 !== undefined ? Number(sqd0) : null,
          sqd1 !== undefined ? Number(sqd1) : null,
          sqd2 !== undefined ? Number(sqd2) : null,
          sqd3 !== undefined ? Number(sqd3) : null,
          sqd4 !== undefined ? Number(sqd4) : null,
          sqd5 !== undefined ? Number(sqd5) : null,
          sqd6 !== undefined ? Number(sqd6) : null,
          sqd7 !== undefined ? Number(sqd7) : null,
          sqd8 !== undefined ? Number(sqd8) : null,
          suggestions || comments || null,
          csmPayload,
          csmDocCode
        ]
      );

      await conn.query(
        `INSERT INTO audit_log (actor_id, action, entity, entity_id, details)
         VALUES (?, 'csm_evaluation_submitted', 'evaluation', ?, ?)`,
        [
          req.user.id,
          String(result.insertId),
          JSON.stringify({
            job_request_id: jobRequest.id,
            ticket_no: jobRequest.ticket_no,
            official_tracking_no: jobRequest.official_tracking_no || null,
            csm_doc_code: csmDocCode,
            rating: overallRating
          })
        ]
      );

      await conn.commit();
    } catch (err) {
      await conn.rollback().catch(() => {});
      if (err?.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ message: 'You have already submitted an evaluation for this job request.' });
      }
      throw err;
    } finally {
      conn.release();
    }

    const avgRating = ((fs + us + rel + pe + sec) / 5).toFixed(1);
    const ticketRef = jobRequest.official_tracking_no || jobRequest.ticket_no;

    // Notify PDAS Admins (in-app + Gmail) that evaluation was submitted
    const [admins] = await pool.query("SELECT id FROM users WHERE role = 'admin' AND status = 'active'");
    if (admins.length > 0) {
      await notifyUsers(
        pool,
        admins.map((a) => a.id),
        'Evaluation submitted',
        `CSM ${csmDocCode} for ${ticketRef} submitted with an average rating of ${avgRating} out of 5.`,
        `/job-requests/${jobRequest.id}`
      );
    }

    // Notify assigned technician of the client rating (in-app + Gmail)
    if (jobRequest.assigned_to) {
      await notifyUser(
        pool,
        jobRequest.assigned_to,
        `Client Feedback: ${ticketRef}`,
        `The client submitted feedback (${csmDocCode}) for ${ticketRef} (Rating: ${avgRating}/5).`,
        `/job-requests/${jobRequest.id}`
      );
    }

    res.status(201).json({
      message: 'Evaluation submitted.',
      id: result.insertId,
      docCode: csmDocCode,
      csm_doc_code: csmDocCode,
      departmentCode: csmUnitCode
    });
  } catch (err) {
    console.error('POST /evaluations error:', err);
    res.status(500).json({ message: 'Failed to submit evaluation.' });
  }
});

// GET /api/evaluations/job-request/:jobRequestId
router.get('/job-request/:jobRequestId', async (req, res) => {
  try {
    const [jrRows] = await pool.query(
      'SELECT id, requester_id, assigned_to, supervisor_id, status FROM job_requests WHERE id = ? OR ticket_no = ? OR official_tracking_no = ?',
      [req.params.jobRequestId, req.params.jobRequestId, req.params.jobRequestId]
    );
    if (jrRows.length === 0) {
      return res.status(404).json({ message: 'Job request not found.' });
    }
    const realJobRequestId = jrRows[0].id;
    if (!canViewTicket(req.user, jrRows[0]) && !isPrivileged(req.user.role)) {
      return res.status(403).json({ message: 'You do not have access to this request.' });
    }

    const [rows] = await pool.query(
      `SELECT e.*, CONCAT(u.first_name, ' ', u.last_name) AS evaluated_by_name,
              COALESCE(NULLIF(TRIM(req_u.department), ''), NULLIF(TRIM(u.department), ''), NULLIF(TRIM(req_u.office), ''), NULLIF(TRIM(u.office), '')) AS requester_department
       FROM evaluations e
       LEFT JOIN job_requests jr ON jr.id = e.job_request_id
       LEFT JOIN users u ON u.id = e.evaluated_by
       LEFT JOIN users req_u ON req_u.id = jr.requester_id
       WHERE e.job_request_id = ? ORDER BY e.created_at DESC`,
      [realJobRequestId]
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /evaluations/job-request/:id error:', err);
    res.status(500).json({ message: 'Failed to fetch evaluations.' });
  }
});

// GET /api/evaluations - all evaluations for analytics (or user's own / department's evaluations)
router.get('/', async (req, res) => {
  try {
    const isAdminLevel = ['superadmin', 'admin', 'campus_admin'].includes(req.user.role);
    const isSupervisorUser = req.user.role === 'supervisor' || Boolean(req.user.is_supervisor);
    let query = `SELECT e.*, 
              jr.ticket_no, jr.official_tracking_no, jr.category, jr.urgency_level, jr.status AS resolution_status,
              cl.building, cl.floor, cl.room,
              CONCAT(u.first_name, ' ', u.last_name) AS evaluated_by_name,
              COALESCE(NULLIF(TRIM(req_u.department), ''), NULLIF(TRIM(u.department), ''), NULLIF(TRIM(req_u.office), ''), NULLIF(TRIM(u.office), '')) AS requester_department
       FROM evaluations e
       LEFT JOIN job_requests jr ON jr.id = e.job_request_id
       LEFT JOIN campus_locations cl ON cl.id = jr.location_id
       LEFT JOIN users u ON u.id = e.evaluated_by
       LEFT JOIN users req_u ON req_u.id = jr.requester_id`;
    const params = [];
    if (isAdminLevel) {
      // Full campus visibility
    } else if (isSupervisorUser) {
      // Scope supervisor to their department or tickets they supervise
      query += ' WHERE e.evaluated_by = ? OR jr.requester_id = ? OR jr.supervisor_id = ? OR (req_u.department IS NOT NULL AND req_u.department = ?)';
      params.push(req.user.id, req.user.id, req.user.id, req.user.department || '');
    } else {
      query += ' WHERE e.evaluated_by = ? OR jr.requester_id = ?';
      params.push(req.user.id, req.user.id);
    }
    query += ' ORDER BY e.created_at DESC';

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error('GET /evaluations error:', err);
    res.status(500).json({ message: 'Failed to fetch all evaluations.' });
  }
});

export default router;

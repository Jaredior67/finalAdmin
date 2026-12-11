import nodemailer from 'nodemailer';

let cachedTransporter = null;
let cachedCredentialsKey = null;

export function isEmailNotificationsEnabled() {
  return String(process.env.ENABLE_EMAIL_NOTIFICATIONS || '').trim().toLowerCase() === 'true';
}

function getFrontendUrl() {
  return (process.env.FRONTEND_ORIGIN || 'http://localhost:5173').split(',')[0].trim().replace(/\/+$/, '');
}

/**
 * Only render clickable CTA links when the configured portal URL is a real
 * public address. Embedding http://localhost links inside styled buttons
 * triggers Gmail's phishing/spam filters.
 */
export function isPublicPortalUrl(url = getFrontendUrl()) {
  const raw = String(url || '').trim();
  if (!/^https?:\/\//i.test(raw)) return false;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function formatRoleLabel(role) {
  const normalized = String(role || '').trim().toLowerCase();
  const map = {
    superadmin: 'Super Administrator',
    super_admin: 'Super Administrator',
    admin: 'PDAS Director',
    campus_admin: 'Campus Administrator',
    campus_administrator: 'Campus Administrator',
    faculty: 'Faculty',
    staff: 'Staff',
    maintenance: 'Maintenance Personnel',
    technician: 'Maintenance Personnel',
    supervisor: 'Immediate Supervisor',
  };
  if (map[normalized]) return map[normalized];
  if (!normalized) return 'Campus Personnel';
  return normalized.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function getTransporter() {
  const user = (process.env.GMAIL_USER || '').trim();
  const rawPass = process.env.GMAIL_APP_PASSWORD || '';
  const pass = rawPass.replace(/\s/g, '');
  if (!user || !pass) return null;

  const key = `${user}:${pass}`;
  if (cachedTransporter && cachedCredentialsKey === key) {
    return cachedTransporter;
  }

  cachedTransporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });
  cachedCredentialsKey = key;
  return cachedTransporter;
}

export async function verifyEmailConnection() {
  const mailer = getTransporter();
  if (!mailer) {
    return { ok: false, reason: 'unconfigured', message: 'GMAIL_USER or GMAIL_APP_PASSWORD is not set.' };
  }
  try {
    await mailer.verify();
    return { ok: true, user: (process.env.GMAIL_USER || '').trim() };
  } catch (err) {
    return { ok: false, reason: 'auth_or_network_error', message: err.message };
  }
}

const BLOCKED_TEST_DOMAINS = new Set(['fixit.com', 'example.com', 'example.org', 'example.net', 'test.local']);

export function isDeliverableEmail(email) {
  const cleaned = String(email || '').trim().toLowerCase();
  if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) return false;
  const domain = cleaned.split('@')[1];
  return !BLOCKED_TEST_DOMAINS.has(domain);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderKeyValueTable(rows) {
  const valid = (rows || []).filter((r) => r && r.label && r.value !== undefined && r.value !== null && r.value !== '');
  if (valid.length === 0) return '';
  const body = valid
    .map(
      ({ label, value }) =>
        `<tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;width:36%;vertical-align:top">${escapeHtml(label)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;vertical-align:top">${escapeHtml(value)}</td>
        </tr>`
    )
    .join('');
  return `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-top:1px solid #e2e8f0;margin:16px 0">${body}</table>`;
}

/**
 * Clean, standard institutional email wrapper (white background, crisp typography,
 * subtle top border rule, no heavy banners, gradients, or spam-triggering localhost buttons).
 */
export function renderEmailHtml(title, bodyHtml, ctaLabel = null, ctaUrl = null) {
  const showCta = Boolean(ctaLabel && ctaUrl && isPublicPortalUrl(ctaUrl));
  const ctaBlock = showCta
    ? `<p style="margin:22px 0 8px">
         <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#001f9c;color:#ffffff;text-decoration:none;padding:9px 18px;border-radius:6px;font-weight:600;font-size:13.5px">${escapeHtml(ctaLabel)}</a>
       </p>`
    : `<p style="margin:18px 0 4px;font-size:13px;color:#475569">Sign in to the FixIT PDAS portal to view full details.</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;line-height:1.55">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff">
    <tr>
      <td align="center" style="padding:24px 16px">
        <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;border-collapse:collapse">
          <tr>
            <td style="padding:0 0 14px;border-bottom:2px solid #001f9c">
              <div style="font-size:15px;font-weight:700;color:#071746;letter-spacing:-0.01em">ISAT U Dumangas Campus · FixIT PDAS</div>
              <div style="font-size:12px;color:#64748b;margin-top:2px">Planning, Development &amp; Auxiliary Services</div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 0 18px">
              <h2 style="margin:0 0 14px;font-size:17px;font-weight:700;color:#0f172a;line-height:1.35">${escapeHtml(title)}</h2>
              ${bodyHtml}
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="padding:14px 0 0;border-top:1px solid #e2e8f0;font-size:11.5px;color:#64748b;line-height:1.5">
              ISAT U Dumangas Campus — Physical Development &amp; Auxiliary Services<br>
              This is an automated system notice from FixIT PDAS.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Low-level send. Never throws — email is best-effort; workflow must not fail. */
export async function sendNotification({ to, subject, text, html }) {
  if (!isEmailNotificationsEnabled()) {
    return { sent: false, reason: 'disabled' };
  }
  const mailer = getTransporter();
  if (!mailer) {
    console.warn('[Email] Skipped — GMAIL_USER / GMAIL_APP_PASSWORD not set in .env');
    return { sent: false, reason: 'unconfigured' };
  }
  if (!to) return { sent: false, reason: 'missing_recipient' };
  if (!isDeliverableEmail(to)) {
    return { sent: false, reason: 'placeholder_domain' };
  }
  const senderUser = (process.env.GMAIL_USER || '').trim();
  try {
    const info = await mailer.sendMail({
      from: `"ISAT U FixIT PDAS" <${senderUser}>`,
      replyTo: senderUser,
      to,
      subject,
      text: text || subject,
      html: html || `<p>${escapeHtml(text || subject)}</p>`,
    });
    console.log(`[Email] Sent "${subject}" to ${to} (${info.messageId})`);
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    console.warn(`[Email] Failed to send "${subject}" to ${to}:`, err.message);
    return { sent: false, reason: 'error', error: err.message };
  }
}

export function buildPasswordResetOtpHtml({ recipientName = 'User', otpCode, subject = 'Password Reset Verification Code' }) {
  const safeName = escapeHtml(recipientName || 'User');
  const safeCode = escapeHtml(otpCode);
  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello ${safeName},</p>
    <p style="margin:0 0 16px;font-size:14px;color:#334155">
      We received a request to reset the password for your FixIT PDAS account. Use the verification code below to continue:
    </p>
    <div style="margin:18px 0;padding:16px 20px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;text-align:center">
      <div style="font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px">Verification Code</div>
      <div style="font-family:Consolas,Monaco,'Courier New',monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:#0f172a">${safeCode}</div>
    </div>
    <p style="margin:0 0 10px;font-size:13px;color:#475569">
      This code expires in <strong>15 minutes</strong> and can only be used once.
    </p>
    <p style="margin:0;font-size:12.5px;color:#64748b">
      If you did not request a password reset, you can safely ignore this email. Never share this code with anyone.
    </p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;line-height:1.55">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff">
    <tr>
      <td align="center" style="padding:24px 16px">
        <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;border-collapse:collapse">
          <tr>
            <td style="padding:0 0 14px;border-bottom:2px solid #001f9c">
              <div style="font-size:15px;font-weight:700;color:#071746">ISAT U Dumangas Campus · FixIT PDAS</div>
              <div style="font-size:12px;color:#64748b;margin-top:2px">Account Security</div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 0 18px">
              <h2 style="margin:0 0 14px;font-size:17px;font-weight:700;color:#0f172a">Password Reset Verification Code</h2>
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:14px 0 0;border-top:1px solid #e2e8f0;font-size:11.5px;color:#64748b;line-height:1.5">
              ISAT U Dumangas Campus — Physical Development &amp; Auxiliary Services<br>
              Automated security notice. Please do not share verification codes.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Send Password Reset OTP Email via Gmail.
 * Authentication security service — operates independently of optional notification toggles.
 */
export async function sendPasswordResetOtpEmail({ to, recipientName = 'User', otpCode }) {
  const mailer = getTransporter();
  const subject = `FixIT PDAS verification code: ${otpCode}`;
  const senderUser = (process.env.GMAIL_USER || '').trim();
  const html = buildPasswordResetOtpHtml({ recipientName, otpCode, subject });
  const text = `Hello ${recipientName || 'User'},\n\nYour FixIT PDAS password reset verification code is: ${otpCode}\n\nThis code expires in 15 minutes and can only be used once. If you did not request this, you can safely ignore this email.\n\nISAT U Dumangas Campus — FixIT PDAS`;

  if (!mailer) {
    console.log(`[AUTH GMAIL OTP] Dispatched verification code to ${to} (dev fallback): ${otpCode}`);
    console.warn('[AUTH GMAIL OTP] Gmail transporter not configured — logged to console above.');
    return { success: true, delivered: false, simulated: true };
  }

  console.log(`[AUTH GMAIL OTP] Dispatched verification code to ${to} [REDACTED]`);

  try {
    const info = await mailer.sendMail({
      from: `"ISAT U FixIT PDAS" <${senderUser}>`,
      replyTo: senderUser,
      to,
      subject,
      text,
      html,
    });
    return { success: true, delivered: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[AUTH GMAIL OTP] Error sending to ${to}:`, err.message);
    return { success: true, delivered: false, error: err.message };
  }
}

/**
 * Send Password Reset Success Alert via Gmail.
 */
export async function sendPasswordResetSuccessEmail({ to, recipientName = 'User' }) {
  const mailer = getTransporter();
  const subject = 'FixIT PDAS: Your password was updated';
  const senderUser = (process.env.GMAIL_USER || '').trim();
  const safeName = escapeHtml(recipientName || 'User');

  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello ${safeName},</p>
    <p style="margin:0 0 12px;font-size:14px;color:#334155">
      The password for your FixIT PDAS account has been updated. You can now sign in using your new password.
    </p>
    <p style="margin:0;font-size:13px;color:#475569">
      If you did not make this change, please contact the PDAS Office immediately so we can secure your account.
    </p>`;

  const html = renderEmailHtml('Password Updated', bodyHtml);
  const text = `Hello ${recipientName || 'User'},\n\nThe password for your FixIT PDAS account has been updated. If you did not make this change, please contact the PDAS Office immediately.\n\nISAT U Dumangas Campus — FixIT PDAS`;

  if (!mailer) return { success: true, delivered: false };

  try {
    const info = await mailer.sendMail({
      from: `"ISAT U FixIT PDAS" <${senderUser}>`,
      replyTo: senderUser,
      to,
      subject,
      text,
      html,
    });
    return { success: true, delivered: true, messageId: info.messageId };
  } catch (err) {
    console.warn(`[AUTH GMAIL] Failed to send password reset confirmation to ${to}:`, err.message);
    return { success: false, error: err.message };
  }
}

/** Send the same notification to multiple addresses (deduped). */
export async function sendBulk(recipients, { subject, text, html }) {
  const unique = [...new Set((recipients || []).filter(Boolean))];
  await Promise.allSettled(unique.map((to) => sendNotification({ to, subject, text, html })));
}

// ─── Workflow event helpers ───────────────────────────────────────────────────

export async function emailNewRequest(adminEmails, { ticketNo, category, urgency, requesterName, isUrgent }) {
  const subject = isUrgent
    ? `Urgent Job Request Filed – ${ticketNo}`
    : `New Job Request Filed – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0 0 12px;font-size:14px;color:#334155">
      ${isUrgent ? 'An urgent facility request has been filed and requires immediate attention.' : 'A new job request has been submitted and is awaiting review.'}
    </p>
    ${renderKeyValueTable([
      { label: 'Ticket No.', value: ticketNo },
      { label: 'Requester', value: requesterName },
      { label: 'Category', value: category },
      { label: 'Urgency', value: urgency },
    ])}`;
  await sendBulk(adminEmails, {
    subject,
    text: `${subject}\nTicket: ${ticketNo}\nRequester: ${requesterName}\nCategory: ${category}\nUrgency: ${urgency}`,
    html: renderEmailHtml(subject, body, 'View in FixIT PDAS', getFrontendUrl()),
  });
}

export async function emailSupervisorEndorsed(requesterEmail, { ticketNo, supervisorName }) {
  const subject = `Supervisor Endorsed – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0;font-size:14px;color:#334155">
      Your job request <strong>${escapeHtml(ticketNo)}</strong> was endorsed by <strong>${escapeHtml(supervisorName)}</strong> and has been forwarded to the PDAS Office for review.
    </p>`;
  await sendNotification({
    to: requesterEmail,
    subject,
    text: `Your job request ${ticketNo} was endorsed by ${supervisorName} and forwarded to the PDAS Office.`,
    html: renderEmailHtml(subject, body, 'Track Your Request', getFrontendUrl()),
  });
}

export async function emailSupervisorReturned(requesterEmail, { ticketNo, remarks }) {
  const subject = `Request Returned for Revision – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0 0 10px;font-size:14px;color:#334155">Your job request <strong>${escapeHtml(ticketNo)}</strong> was returned by your Immediate Supervisor:</p>
    <blockquote style="border-left:3px solid #cbd5e1;margin:12px 0;padding:8px 14px;color:#475569;font-size:13.5px">${escapeHtml(remarks)}</blockquote>
    <p style="margin:0;font-size:14px;color:#334155">Please review the remarks, revise your request, and resubmit.</p>`;
  await sendNotification({
    to: requesterEmail,
    subject,
    text: `Job request ${ticketNo} was returned by your Immediate Supervisor.\nRemarks: ${remarks}`,
    html: renderEmailHtml(subject, body, 'Revise Request', getFrontendUrl()),
  });
}

export async function emailAdminApproved(approverEmails, requesterEmail, { ticketNo }) {
  const approverSubject = `Pending Final Approval – ${ticketNo}`;
  const approverBody = `<p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p><p style="margin:0;font-size:14px;color:#334155">Job request <strong>${escapeHtml(ticketNo)}</strong> has been reviewed by PDAS and is awaiting your final approval.</p>`;
  const requesterSubject = `PDAS Review Complete – ${ticketNo}`;
  const requesterBody = `<p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p><p style="margin:0;font-size:14px;color:#334155">Your job request <strong>${escapeHtml(ticketNo)}</strong> was endorsed by PDAS and forwarded to the Campus Administrator for final approval.</p>`;
  await sendBulk(approverEmails, {
    subject: approverSubject,
    text: `Job request ${ticketNo} is pending your final approval.`,
    html: renderEmailHtml(approverSubject, approverBody, 'Review in FixIT PDAS', getFrontendUrl()),
  });
  await sendNotification({
    to: requesterEmail,
    subject: requesterSubject,
    text: `Your job request ${ticketNo} was endorsed by PDAS and forwarded to the Campus Administrator.`,
    html: renderEmailHtml(requesterSubject, requesterBody, 'Track Your Request', getFrontendUrl()),
  });
}

export async function emailFinalApproved(requesterEmail, adminEmails, { ticketNo }) {
  const subject = `Final Approval Granted – ${ticketNo}`;
  const requesterBody = `<p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p><p style="margin:0;font-size:14px;color:#334155">Your job request <strong>${escapeHtml(ticketNo)}</strong> received final approval from the Campus Administrator. Maintenance scheduling will follow shortly.</p>`;
  const adminBody = `<p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p><p style="margin:0;font-size:14px;color:#334155">Job request <strong>${escapeHtml(ticketNo)}</strong> received final approval. Please assign maintenance personnel and schedule the work order.</p>`;
  await sendNotification({
    to: requesterEmail,
    subject,
    text: `Your job request ${ticketNo} received final approval. Maintenance will be assigned shortly.`,
    html: renderEmailHtml(subject, requesterBody, 'Track Your Request', getFrontendUrl()),
  });
  await sendBulk(adminEmails, {
    subject,
    text: `Job request ${ticketNo} was approved. Please assign maintenance personnel.`,
    html: renderEmailHtml(subject, adminBody, 'Assign Personnel', getFrontendUrl()),
  });
}

export async function emailFinalRejected(adminEmails, requesterEmail, { ticketNo, remarks }) {
  const subject = `Request Not Approved – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0 0 10px;font-size:14px;color:#334155">Job request <strong>${escapeHtml(ticketNo)}</strong> was not approved by the Campus Administrator:</p>
    <blockquote style="border-left:3px solid #cbd5e1;margin:12px 0;padding:8px 14px;color:#475569;font-size:13.5px">${escapeHtml(remarks)}</blockquote>
    <p style="margin:0;font-size:14px;color:#334155">It has been returned to the PDAS Office for follow-up.</p>`;
  await sendBulk(adminEmails, {
    subject,
    text: `Job request ${ticketNo} was not approved. Remarks: ${remarks}`,
    html: renderEmailHtml(subject, body, 'View in FixIT PDAS', getFrontendUrl()),
  });
  await sendNotification({
    to: requesterEmail,
    subject,
    text: `Job request ${ticketNo} was not approved. Remarks: ${remarks}`,
    html: renderEmailHtml(subject, body, 'Track Your Request', getFrontendUrl()),
  });
}

export async function emailAssigned(technicianEmail, requesterEmail, { ticketNo, officialTracking, technicianName }) {
  const techSubject = `Work Order Assigned – ${ticketNo}`;
  const techBody = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello ${escapeHtml(technicianName)},</p>
    <p style="margin:0 0 12px;font-size:14px;color:#334155">A maintenance work order has been assigned to you.</p>
    ${renderKeyValueTable([
      { label: 'Ticket No.', value: ticketNo },
      { label: 'Control No.', value: officialTracking },
    ])}`;
  const reqSubject = `Maintenance Dispatched – ${ticketNo}`;
  const reqBody = `<p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p><p style="margin:0;font-size:14px;color:#334155">Maintenance for <strong>${escapeHtml(ticketNo)}</strong> (Control No. <strong>${escapeHtml(officialTracking)}</strong>) has been assigned to <strong>${escapeHtml(technicianName)}</strong>.</p>`;
  await sendNotification({
    to: technicianEmail,
    subject: techSubject,
    text: `Hello ${technicianName},\n\nWork order ${ticketNo} (Control No. ${officialTracking}) has been assigned to you.`,
    html: renderEmailHtml(techSubject, techBody, 'View Work Order', getFrontendUrl()),
  });
  await sendNotification({
    to: requesterEmail,
    subject: reqSubject,
    text: `Maintenance for ${ticketNo} (${officialTracking}) has been assigned to ${technicianName}.`,
    html: renderEmailHtml(reqSubject, reqBody, 'Track Your Request', getFrontendUrl()),
  });
}

export async function emailCompleted(requesterEmail, { ticketNo }) {
  const subject = `Work Completed – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Job request <strong>${escapeHtml(ticketNo)}</strong> has been marked as <strong>Completed</strong>.</p>
    <p style="margin:0;font-size:14px;color:#334155">Please complete the Client Satisfaction Measurement (CSM) form in FixIT PDAS when convenient.</p>`;
  await sendNotification({
    to: requesterEmail,
    subject,
    text: `Job request ${ticketNo} is complete. Please submit your Client Satisfaction Measurement (CSM) feedback in FixIT PDAS.`,
    html: renderEmailHtml(subject, body, 'Submit Feedback', getFrontendUrl()),
  });
}

export async function emailUrgentFollowUpRequired(requesterEmail, { ticketNo }) {
  const subject = `Action Required: Submit Follow-Up Form – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0;font-size:14px;color:#334155">Urgent request <strong>${escapeHtml(ticketNo)}</strong> has been resolved. Please submit the official <strong>QF-PDAS-DC-01</strong> follow-up form within <strong>24 hours</strong>.</p>`;
  await sendNotification({
    to: requesterEmail,
    subject,
    text: `Urgent request ${ticketNo} resolved. Please submit QF-PDAS-DC-01 within 24 hours.`,
    html: renderEmailHtml(subject, body, 'Submit Follow-Up Form', getFrontendUrl()),
  });
}

export async function emailUrgentAssignedReminder(requesterEmail, { ticketNo, officialTracking }) {
  const subject = `Action Required: Submit Standard Form (24h Deadline) – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0 0 10px;font-size:14px;color:#334155">Maintenance personnel have been dispatched for urgent request <strong>${escapeHtml(ticketNo)}</strong> (Tracking No. <strong>${escapeHtml(officialTracking)}</strong>).</p>
    <p style="margin:0;font-size:13.5px;color:#b91c1c;font-weight:600">Please submit the official standard form (QF-PDAS-DC-01) within 24 hours.</p>`;
  await sendNotification({
    to: requesterEmail,
    subject,
    text: `Urgent request ${ticketNo} (${officialTracking}) assigned. Please submit QF-PDAS-DC-01 within 24 hours.`,
    html: renderEmailHtml(subject, body, 'Submit Standard Form', getFrontendUrl()),
  });
}

export async function emailUrgentOverdueRequester(requesterEmail, { ticketNo, officialTracking }) {
  const subject = `Overdue Notice: Standard Form Required – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0 0 10px;font-size:14px;color:#334155">The 24-hour window to submit the official standard form (QF-PDAS-DC-01) for urgent request <strong>${escapeHtml(ticketNo)}</strong> (Tracking No. <strong>${escapeHtml(officialTracking)}</strong>) has elapsed.</p>
    <p style="margin:0;font-size:14px;color:#334155">Please submit the form as soon as possible. Your Immediate Supervisor has also been notified.</p>`;
  await sendNotification({
    to: requesterEmail,
    subject,
    text: `Overdue: Please submit QF-PDAS-DC-01 for ${ticketNo} (${officialTracking}). Your Immediate Supervisor has been notified.`,
    html: renderEmailHtml(subject, body, 'Submit Form', getFrontendUrl()),
  });
}

export async function emailUrgentOverdueSupervisor(supervisorEmail, { requesterName, ticketNo, officialTracking }) {
  const subject = `Supervisor Notice: Urgent Request Form Overdue – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0 0 10px;font-size:14px;color:#334155"><strong>${escapeHtml(requesterName)}</strong> has not yet submitted the official standard form (QF-PDAS-DC-01) within the 24-hour window for urgent request <strong>${escapeHtml(ticketNo)}</strong> (Tracking No. <strong>${escapeHtml(officialTracking)}</strong>).</p>
    <p style="margin:0;font-size:14px;color:#334155">Please follow up with the requester to complete the filing.</p>`;
  await sendNotification({
    to: supervisorEmail,
    subject,
    text: `${requesterName} has not submitted QF-PDAS-DC-01 for urgent request ${ticketNo} (${officialTracking}) within 24 hours.`,
    html: renderEmailHtml(subject, body, 'Open FixIT PDAS', getFrontendUrl()),
  });
}

export function extractTicketBadge(title = '', message = '') {
  const combined = `${title || ''} ${message || ''}`;
  const match = combined.match(/\b((?:JR|TRK)-\d{4}-\d+)\b/i);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Send personalized notification emails to pre-resolved recipient rows
 * (`{ email, first_name }`). Used both by emailUsersByIds and transaction-safe
 * notifyUser/notifyUsers calls.
 */
export async function sendNotificationEmailsToRecipients(
  recipientRows,
  { subject, title, message, ctaLabel = 'Open FixIT PDAS' } = {}
) {
  if (!isEmailNotificationsEnabled()) return;
  const deduped = [];
  const seen = new Set();
  for (const r of recipientRows || []) {
    const email = String(r?.email || '').trim().toLowerCase();
    if (!email || seen.has(email) || !isDeliverableEmail(email)) continue;
    seen.add(email);
    deduped.push({ email, firstName: String(r?.first_name || r?.firstName || '').trim() });
  }
  if (deduped.length === 0) return;

  const heading = title || subject || 'FixIT PDAS Notification';
  const ticketBadge = extractTicketBadge(heading, message);
  const baseSubject = subject || heading;
  const emailSubject = ticketBadge && !baseSubject.toUpperCase().includes(ticketBadge)
    ? `[FixIT PDAS · ${ticketBadge}] ${baseSubject}`
    : `[FixIT PDAS] ${baseSubject}`;

  const timestamp = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  const portalUrl = getFrontendUrl();
  const textLinkLine = isPublicPortalUrl(portalUrl)
    ? `\n\nOpen FixIT PDAS: ${portalUrl}`
    : '\n\nSign in to the FixIT PDAS portal to view full details.';

  await Promise.allSettled(
    deduped.map(({ email, firstName }) => {
      const greeting = firstName ? `Hello ${firstName},` : 'Hello,';
      const refLine = ticketBadge
        ? `<p style="margin:0 0 10px;font-size:13px;color:#475569">Reference: <strong style="color:#0f172a;font-family:Consolas,Monaco,'Courier New',monospace">${escapeHtml(ticketBadge)}</strong></p>`
        : '';
      const bodyHtml = `
        <p style="margin:0 0 12px;font-size:14px;color:#334155">${escapeHtml(greeting)}</p>
        ${refLine}
        <p style="margin:0 0 12px;font-size:14px;color:#334155;line-height:1.6">${escapeHtml(message || heading)}</p>
        <p style="margin:0;font-size:12px;color:#64748b">Date recorded: ${escapeHtml(timestamp)}</p>`;

      const text = `${greeting}\n\n${ticketBadge ? `Reference: ${ticketBadge}\n` : ''}${message || heading}\n\nDate recorded: ${timestamp}${textLinkLine}\n\nISAT U Dumangas Campus — FixIT PDAS`;

      return sendNotification({
        to: email,
        subject: emailSubject,
        text,
        html: renderEmailHtml(heading, bodyHtml, ctaLabel, portalUrl),
      });
    })
  );
}

/**
 * Mirror an in-app notification to Gmail for one or more user IDs.
 * Non-blocking and best-effort: skips inactive accounts and placeholder domains.
 */
export async function emailUsersByIds(connOrPool, userIds, { subject, title, message, ctaLabel = 'Open FixIT PDAS' }) {
  if (!isEmailNotificationsEnabled()) return;
  const uniqueIds = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean))];
  if (uniqueIds.length === 0) return;

  try {
    const placeholders = uniqueIds.map(() => '?').join(', ');
    const [rows] = await connOrPool.query(
      `SELECT email, first_name FROM users WHERE id IN (${placeholders}) AND status = 'active'`,
      uniqueIds
    );
    await sendNotificationEmailsToRecipients(rows, { subject, title, message, ctaLabel });
  } catch (err) {
    console.warn('[Email] emailUsersByIds error:', err.message);
  }
}

export async function emailSupervisorNewRequest(supervisorEmails, { ticketNo, category, urgency, requesterName }) {
  const subject = `Awaiting Your Endorsement – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Job request <strong>${escapeHtml(ticketNo)}</strong> was filed by <strong>${escapeHtml(requesterName)}</strong> and is awaiting your endorsement.</p>
    ${renderKeyValueTable([
      { label: 'Ticket No.', value: ticketNo },
      { label: 'Category', value: category },
      { label: 'Urgency', value: urgency },
    ])}`;
  await sendBulk(supervisorEmails, {
    subject,
    text: `Job request ${ticketNo} filed by ${requesterName} (${category}, ${urgency}) is awaiting your endorsement.`,
    html: renderEmailHtml(subject, body, 'Review in FixIT PDAS', getFrontendUrl()),
  });
}

export async function emailAdminsSupervisorEndorsed(adminEmails, { ticketNo, supervisorName }) {
  const subject = `Supervisor Endorsed – Ready for PDAS Review – ${ticketNo}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0;font-size:14px;color:#334155">Job request <strong>${escapeHtml(ticketNo)}</strong> was endorsed by Immediate Supervisor <strong>${escapeHtml(supervisorName)}</strong> and is ready for PDAS review.</p>`;
  await sendBulk(adminEmails, {
    subject,
    text: `Job request ${ticketNo} was endorsed by ${supervisorName} and is ready for PDAS review.`,
    html: renderEmailHtml(subject, body, 'Review in FixIT PDAS', getFrontendUrl()),
  });
}

export async function emailRegistrationReceived(applicantEmail, { fullName, role }) {
  const roleLabel = formatRoleLabel(role);
  const subject = 'FixIT PDAS – Registration Received';
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello ${escapeHtml(fullName || 'Applicant')},</p>
    <p style="margin:0 0 12px;font-size:14px;color:#334155">We have received your FixIT PDAS account registration for the role of <strong>${escapeHtml(roleLabel)}</strong>.</p>
    <p style="margin:0;font-size:14px;color:#334155">Your registration is pending review. You will receive another email once your account is approved.</p>`;
  await sendNotification({
    to: applicantEmail,
    subject,
    text: `Hello ${fullName || 'Applicant'}, we received your FixIT PDAS registration (${roleLabel}). You will be notified once it is reviewed.`,
    html: renderEmailHtml(subject, body, 'Check Registration Status', getFrontendUrl()),
  });
}

export async function emailAdminsNewRegistration(adminEmails, { fullName, applicantEmail, role }) {
  const roleLabel = formatRoleLabel(role);
  const subject = `New Account Registration Pending – ${fullName || applicantEmail}`;
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0 0 12px;font-size:14px;color:#334155">A new user has registered for FixIT PDAS and is awaiting approval:</p>
    ${renderKeyValueTable([
      { label: 'Applicant', value: fullName || '—' },
      { label: 'Email', value: applicantEmail },
      { label: 'Requested Role', value: roleLabel },
    ])}`;
  await sendBulk(adminEmails, {
    subject,
    text: `New registration pending approval: ${fullName} (${applicantEmail}) as ${roleLabel}.`,
    html: renderEmailHtml(subject, body, 'Review Registration', getFrontendUrl()),
  });
}

export async function emailAccountApproved(userEmail, { fullName, role }) {
  const roleLabel = formatRoleLabel(role);
  const subject = 'FixIT PDAS – Your Account Has Been Approved';
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello ${escapeHtml(fullName || 'User')},</p>
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Your institutional registration has been verified and activated for the role of <strong>${escapeHtml(roleLabel)}</strong>.</p>
    <p style="margin:0;font-size:14px;color:#334155">You can now sign in to the FixIT PDAS portal using your registered email address.</p>`;
  await sendNotification({
    to: userEmail,
    subject,
    text: `Hello ${fullName || 'User'}, your FixIT PDAS account (${roleLabel}) has been approved. You can now sign in.`,
    html: renderEmailHtml(subject, body, 'Sign In to FixIT PDAS', getFrontendUrl()),
  });
}

export async function emailRegistrationRejected(applicantEmail, { reason }) {
  const subject = 'FixIT PDAS – Registration Update';
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello,</p>
    <p style="margin:0 0 10px;font-size:14px;color:#334155">Your FixIT PDAS account registration was not approved at this time.</p>
    <blockquote style="border-left:3px solid #cbd5e1;margin:12px 0;padding:8px 14px;color:#475569;font-size:13.5px">${escapeHtml(reason || 'Application rejected by administrator.')}</blockquote>
    <p style="margin:0;font-size:14px;color:#334155">Please contact the PDAS Office if you need assistance or wish to reapply.</p>`;
  await sendNotification({
    to: applicantEmail,
    subject,
    text: `Your FixIT PDAS registration was not approved. Reason: ${reason || 'Application rejected by administrator.'}`,
    html: renderEmailHtml(subject, body, 'Open FixIT PDAS', getFrontendUrl()),
  });
}

export async function emailAccountCreated(userEmail, { fullName, role }) {
  const roleLabel = formatRoleLabel(role);
  const subject = 'Welcome to FixIT PDAS – Your Account Is Ready';
  const body = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155">Hello ${escapeHtml(fullName || 'User')},</p>
    <p style="margin:0 0 12px;font-size:14px;color:#334155">An administrator has created your FixIT PDAS account. Your account is active and ready to use.</p>
    ${renderKeyValueTable([
      { label: 'Account Email', value: userEmail },
      { label: 'Assigned Role', value: roleLabel },
    ])}
    <p style="margin:0;font-size:13.5px;color:#475569">Sign in using your email address and the initial password provided by your administrator.</p>`;
  await sendNotification({
    to: userEmail,
    subject,
    text: `Hello ${fullName || 'User'},\n\nYour FixIT PDAS account has been created.\nAccount Email: ${userEmail}\nAssigned Role: ${roleLabel}\n\nSign in using your email address and the initial password provided by your administrator.\n\nISAT U Dumangas Campus — FixIT PDAS`,
    html: renderEmailHtml(subject, body, 'Sign In to FixIT PDAS', getFrontendUrl()),
  });
}

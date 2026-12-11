import pool from '../config/db.js';
import {
  emailUsersByIds,
  isEmailNotificationsEnabled,
  sendNotificationEmailsToRecipients,
} from './emailService.js';

async function resolveActiveRecipients(connOrPool, userIds) {
  if (!isEmailNotificationsEnabled() || !connOrPool || connOrPool === pool) return null;
  const unique = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean))];
  if (unique.length === 0) return [];
  try {
    const placeholders = unique.map(() => '?').join(', ');
    const [rows] = await connOrPool.query(
      `SELECT email, first_name FROM users WHERE id IN (${placeholders}) AND status = 'active'`,
      unique
    );
    return rows || [];
  } catch (err) {
    console.warn('[Email] Failed to resolve notification recipients:', err.message);
    return null;
  }
}

/**
 * Insert a single in-app notification into MySQL and mirror it to the user's
 * Gmail asynchronously (immediate fire-and-forget, never throws).
 * When called inside a transaction (`connOrPool !== pool`), resolves recipient
 * email/name on `connOrPool` so newly inserted users are never missed.
 */
export async function notifyUser(connOrPool, userId, title, message, link = null, options = {}) {
  if (!userId) return;
  await connOrPool.query(
    'INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)',
    [userId, title, message, link]
  );
  const recipients = await resolveActiveRecipients(connOrPool, [userId]);
  if (recipients && recipients.length > 0) {
    void sendNotificationEmailsToRecipients(recipients, {
      title,
      message,
      ctaLabel: options?.ctaLabel,
    }).catch(() => {});
  } else {
    void emailUsersByIds(pool, [userId], { title, message, ctaLabel: options?.ctaLabel }).catch(() => {});
  }
}

/**
 * Fan out one in-app notification to multiple users in a single SQL statement
 * and mirror it to every active recipient's Gmail asynchronously.
 */
export async function notifyUsers(connOrPool, userIds, title, message, link = null, options = {}) {
  const unique = [...new Set((userIds || []).filter(Boolean))];
  if (unique.length === 0) return;
  const placeholders = unique.map(() => '(?, ?, ?, ?)').join(', ');
  const values = unique.flatMap((id) => [id, title, message, link]);
  await connOrPool.query(
    `INSERT INTO notifications (user_id, title, message, link) VALUES ${placeholders}`,
    values
  );
  const recipients = await resolveActiveRecipients(connOrPool, unique);
  if (recipients && recipients.length > 0) {
    void sendNotificationEmailsToRecipients(recipients, {
      title,
      message,
      ctaLabel: options?.ctaLabel,
    }).catch(() => {});
  } else {
    void emailUsersByIds(pool, unique, { title, message, ctaLabel: options?.ctaLabel }).catch(() => {});
  }
}

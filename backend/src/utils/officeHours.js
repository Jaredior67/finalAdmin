/**
 * PDAS Office Hours policy for Job Request submissions.
 * Default: 8:00 AM – 5:00 PM (Asia/Manila).
 * Configurable via backend/.env:
 *   OFFICE_HOURS_START=08:00
 *   OFFICE_HOURS_END=17:00
 *   OFFICE_HOURS_TZ=Asia/Manila
 *   OFFICE_HOURS_WEEKDAYS_ONLY=false
 *   OFFICE_HOURS_ENFORCED=true
 */

function parseHm(value, fallbackMinutes) {
  const m = String(value || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallbackMinutes;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallbackMinutes;
  return h * 60 + min;
}

function formatMinutes12h(totalMinutes) {
  const h24 = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const mer = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${mer}`;
}

export function getOfficeHoursConfig() {
  const startMinutes = parseHm(process.env.OFFICE_HOURS_START, 8 * 60);
  const endMinutes = parseHm(process.env.OFFICE_HOURS_END, 17 * 60);
  const timeZone = (process.env.OFFICE_HOURS_TZ || 'Asia/Manila').trim() || 'Asia/Manila';
  const weekdaysOnly = String(process.env.OFFICE_HOURS_WEEKDAYS_ONLY || 'false').trim().toLowerCase() === 'true';
  const enforced = String(process.env.OFFICE_HOURS_ENFORCED ?? 'true').trim().toLowerCase() !== 'false';
  return {
    startMinutes,
    endMinutes,
    timeZone,
    weekdaysOnly,
    enforced,
    windowLabel: `${formatMinutes12h(startMinutes)} – ${formatMinutes12h(endMinutes)}`,
  };
}

export function checkOfficeHours(now = new Date(), overrideConfig = null) {
  const cfg = overrideConfig || getOfficeHoursConfig();
  if (!cfg.enforced) {
    return { allowed: true, reason: null, windowLabel: cfg.windowLabel, currentTimeLabel: '' };
  }

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: cfg.timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const getPart = (type) => parts.find((p) => p.type === type)?.value || '';
  const weekday = getPart('weekday');
  const rawHour = Number(getPart('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(getPart('minute'));
  const currentMinutes = hour * 60 + minute;
  const currentTimeLabel = formatMinutes12h(currentMinutes);

  if (cfg.weekdaysOnly && (weekday === 'Sat' || weekday === 'Sun')) {
    return {
      allowed: false,
      reason: `Job request submission is only allowed during PDAS office hours (Monday–Friday, ${cfg.windowLabel}). Please save your request as a draft and submit it during office hours.`,
      windowLabel: cfg.windowLabel,
      currentTimeLabel,
    };
  }

  const withinHours = currentMinutes >= cfg.startMinutes && currentMinutes < cfg.endMinutes;
  if (!withinHours) {
    return {
      allowed: false,
      reason: `Job request submission is closed outside PDAS office hours (${cfg.windowLabel}). Current time is ${currentTimeLabel}. Please save your request as a draft and submit it during office hours.`,
      windowLabel: cfg.windowLabel,
      currentTimeLabel,
    };
  }

  return {
    allowed: true,
    reason: null,
    windowLabel: cfg.windowLabel,
    currentTimeLabel,
  };
}

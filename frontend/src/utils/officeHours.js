/**
 * Client-side PDAS Office Hours check (mirrors backend/src/utils/officeHours.js).
 * Official PDAS office hours: 8:00 AM – 5:00 PM (Asia/Manila).
 */

const START_MINUTES = 8 * 60;  // 08:00 AM
const END_MINUTES = 17 * 60;   // 05:00 PM
const OFFICE_TZ = 'Asia/Manila';
const WINDOW_LABEL = '8:00 AM – 5:00 PM';

function formatMinutes12h(totalMinutes) {
  const h24 = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const mer = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${mer}`;
}

export function checkOfficeHours(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: OFFICE_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? now.getHours());
    const hour = rawHour === 24 ? 0 : rawHour;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? now.getMinutes());
    const currentMinutes = hour * 60 + minute;
    const currentTimeLabel = formatMinutes12h(currentMinutes);

    const allowed = currentMinutes >= START_MINUTES && currentMinutes < END_MINUTES;
    return {
      allowed,
      windowLabel: WINDOW_LABEL,
      currentTimeLabel,
      reason: allowed
        ? null
        : `Submitting job requests is only allowed during PDAS office hours (${WINDOW_LABEL}). Current time is ${currentTimeLabel}. You may save your request as a draft and submit it during office hours.`,
    };
  } catch {
    return { allowed: true, windowLabel: WINDOW_LABEL, currentTimeLabel: '', reason: null };
  }
}

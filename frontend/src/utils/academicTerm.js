/* ==========================================================================
   Academic Year Term helpers (shared across Manage Offices, User Accounts,
   and User Registration).
   Philippine Academic Year typically starts in August (Aug YYYY -> Jul YYYY+1).
   ========================================================================== */

export function getCurrentAcademicYearStart(now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  return month >= 8 ? year : year - 1;
}

/** Generate dropdown options for Academic Year terms (e.g., 2022 -> 2032). */
export function getAcademicYearOptions(now = new Date()) {
  const current = getCurrentAcademicYearStart(now);
  const start = Math.min(2022, current - 4);
  const end = Math.max(2032, current + 6);
  const options = [];
  for (let y = start; y <= end; y += 1) {
    options.push({ value: y, label: `AY ${y}–${y + 1}` });
  }
  return options;
}

/** Format a start/end academic year pair cleanly. */
export function formatAcademicTerm(startYear, endYear) {
  const s = startYear != null && startYear !== '' ? Number(startYear) : null;
  const e = endYear != null && endYear !== '' ? Number(endYear) : null;
  if (!s && !e) return 'Not set';
  if (s && e) {
    if (s === e) return `AY ${s}–${s + 1}`;
    return `AY ${s}–${s + 1} to AY ${e}–${e + 1}`;
  }
  const yr = s || e;
  return `AY ${yr}–${yr + 1}`;
}

/** Non-blocking expiry check: true when the assigned End Academic Year is before the current AY. */
export function isAcademicTermExpired(endYear, now = new Date()) {
  if (endYear == null || endYear === '') return false;
  const e = Number(endYear);
  if (!Number.isFinite(e)) return false;
  return e < getCurrentAcademicYearStart(now);
}

/**
 * Pure data formatting & identity helpers shared across DataContext and UI views.
 */

/* A campus location with a purely numeric id came from `campus_locations` in
   the database; the seeded campus list and anything registered offline use
   string ids such as "loc-adm-15". Only the string rows belong in the
   localStorage cache — otherwise a row the admin deleted would be re-created
   from a stale copy on the next reload. */
export const isServerBackedLocation = (loc) => /^\d+$/.test(String(loc?.id ?? ''));

/* The campus calendar stores its dates as local YYYY-MM-DD strings, so every
   "today" comparison has to be built the same way. toISOString() converts to
   UTC first, which is a different calendar day for the eight hours after
   midnight at UTC+8 — the time zone this system actually runs in. */
export const toLocalISODate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

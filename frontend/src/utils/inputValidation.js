/* ==========================================================================
   Shared client-side input validation & sanitization helpers.
   Mirrors backend/src/utils/inputValidation.js so forms and API routes
   enforce the exact same data integrity rules.
   ========================================================================== */

export const ALLOWED_GENDERS = ['Male', 'Female', 'Prefer not to say'];

export const PHONE_DIGIT_LENGTH = 11;

/** Strip non-digits, convert leading 639... to 09..., and clamp to 11 digits. */
export function sanitizePhoneInput(value) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('639') && digits.length >= 10) {
    digits = `0${digits.slice(2)}`;
  }
  return digits.slice(0, PHONE_DIGIT_LENGTH);
}

/** Capitalize the first alphabetic character without altering subsequent characters. */
export function capitalizeFirstLetter(value) {
  const str = String(value ?? '');
  return str.replace(/^(\s*)(\p{L})/u, (_, ws, ch) => `${ws}${ch.toUpperCase()}`);
}

/** Capitalize the first letter of each word without lowercasing acronyms (e.g., BSIT, McDonald). */
export function capitalizeWords(value) {
  const str = String(value ?? '');
  return str.replace(/(^|[\s\-(/])(\p{L})/gu, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);
}

/** Validate an 11-digit Philippine mobile number starting with 09 (no letters, spaces, or symbols). */
export function validatePhone11(value, { required = false, label = 'Phone number' } = {}) {
  const raw = String(value ?? '').trim();
  if (!raw) {
    return required ? `${label} is required.` : null;
  }
  if (!/^09\d{9}$/.test(raw)) {
    return `${label} should be an 11-digit number starting with 09 (example: 09123456789).`;
  }
  return null;
}

export const validatePhone12 = validatePhone11;

/** Validate a person's name part (letters, spaces, periods, hyphens, apostrophes only). */
export function validatePersonName(value, label = 'Name', { required = false } = {}) {
  const clean = String(value ?? '').trim();
  if (!clean) {
    return required ? `${label} is required.` : null;
  }
  if (clean.length > 100) {
    return `${label} must be 100 characters or fewer.`;
  }
  if (!/^[\p{L}\s.'-]+$/u.test(clean)) {
    return `${label} must contain letters only (no numbers or special characters).`;
  }
  return null;
}

/** Validate an email address. */
export function validateEmail(value, { required = true, label = 'Email address' } = {}) {
  const clean = String(value ?? '').trim();
  if (!clean) {
    return required ? `A valid ${label.toLowerCase()} is required.` : null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return `Please enter a valid ${label.toLowerCase()} (e.g., name@gmail.com).`;
  }
  return null;
}

/** Validate gender selection against institutional allow-list. */
export function validateGender(value, { required = true } = {}) {
  const clean = String(value ?? '').trim();
  if (!clean) {
    return required ? 'Gender is required.' : null;
  }
  const match = ALLOWED_GENDERS.find((g) => g.toLowerCase() === clean.toLowerCase());
  if (!match) {
    return `Gender must be one of: ${ALLOWED_GENDERS.join(', ')}.`;
  }
  return null;
}

/** Validate institutional ID number (3-50 chars: letters, digits, hyphens, slashes). */
export function validateIdNumber(value, { required = false } = {}) {
  const clean = String(value ?? '').trim();
  if (!clean) {
    return required ? 'ID number is required.' : null;
  }
  if (!/^[A-Za-z0-9\-/]{3,50}$/.test(clean)) {
    return 'ID number must be 3–50 characters (letters, numbers, hyphens, or slashes only).';
  }
  return null;
}

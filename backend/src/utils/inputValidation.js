/* ==========================================================================
   Shared server-side input validation helpers.
   Mirrors frontend/src/utils/inputValidation.js so direct API requests
   enforce the same strict data integrity rules as the UI.
   ========================================================================== */

export const ALLOWED_GENDERS = ['Male', 'Female', 'Prefer not to say'];

export const PHONE_DIGIT_LENGTH = 11;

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

export function validateEmail(value, { required = true, label = 'Email address' } = {}) {
  const clean = String(value ?? '').trim();
  if (!clean) {
    return required ? `A valid ${label.toLowerCase()} is required.` : null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return `Please enter a valid ${label.toLowerCase()}.`;
  }
  return null;
}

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

export function normalizeGender(value) {
  const clean = String(value ?? '').trim();
  if (!clean) return null;
  return ALLOWED_GENDERS.find((g) => g.toLowerCase() === clean.toLowerCase()) || null;
}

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

export function validateAge(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const num = Number(value);
  if (!Number.isInteger(num) || num < 15 || num > 120) {
    return 'Age must be a valid whole number between 15 and 120.';
  }
  return null;
}

const COMMON_WEAK_PASSWORD_WORDS = [
  'password',
  'passw0rd',
  'p@ssword',
  'p@ssw0rd',
  'qwerty',
  'asdfgh',
  'zxcvbn',
  '123456',
  '12345678',
  '000000',
  '111111',
  'admin123',
  'welcome',
  'letmein',
  'iloveyou',
  'fixit',
  'isatu',
  'dumangas',
  'pdas',
];

const SEQUENTIAL_PASSWORD_PATTERNS = [
  '0123', '1234', '2345', '3456', '4567', '5678', '6789',
  'abcd', 'bcde', 'cdef', 'defg', 'efgh', 'fghi',
  'qwer', 'wert', 'erty', 'asdf', 'sdfg', 'zxcv',
];

/**
 * Standard institutional password policy:
 * - At least 8 characters, no spaces
 * - At least one uppercase letter, lowercase letter, number, and special character
 * - Rejects common weak words, simple sequences, 4+ repeated chars, or user's own name/email/ID
 */
export function validatePassword(password, context = {}) {
  if (typeof password !== 'string' || !password) {
    return 'Password is required.';
  }
  if (/\s/.test(password)) {
    return 'Password cannot contain spaces.';
  }
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter (A-Z).';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter (a-z).';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number (0-9).';
  }
  if (!/[^A-Za-z0-9\s]/.test(password)) {
    return 'Password must include at least one special character (e.g. !@#$%).';
  }
  if (/(.)\1{3,}/.test(password)) {
    return 'Password is too weak — avoid repeating the same character 4 or more times.';
  }

  const lower = password.toLowerCase();
  for (const word of COMMON_WEAK_PASSWORD_WORDS) {
    if (lower.includes(word)) {
      return 'Password is too weak — avoid common words or campus/system names.';
    }
  }
  for (const seq of SEQUENTIAL_PASSWORD_PATTERNS) {
    if (lower.includes(seq)) {
      return 'Password is too weak — avoid simple sequences like 1234 or abcd.';
    }
  }

  const emailLocal = String(context.email || '').trim().toLowerCase().split('@')[0] || '';
  const personalTokens = [
    String(context.firstName || '').trim().toLowerCase(),
    String(context.lastName || '').trim().toLowerCase(),
    emailLocal,
    String(context.idNumber || '').trim().toLowerCase(),
  ].filter((t) => t.length >= 3);

  for (const token of personalTokens) {
    if (lower.includes(token)) {
      return 'Password is too weak — do not include your name, email, or ID number.';
    }
  }

  return null;
}

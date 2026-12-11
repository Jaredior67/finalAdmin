const COMMON_WEAK_SUBSTRINGS = [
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

const SEQUENTIAL_PATTERNS = [
  '0123', '1234', '2345', '3456', '4567', '5678', '6789',
  'abcd', 'bcde', 'cdef', 'defg', 'efgh', 'fghi',
  'qwer', 'wert', 'erty', 'asdf', 'sdfg', 'zxcv',
];

const hasRepeatedRun = (value) => /(.)\1{3,}/.test(value);

const findWeakPatternReason = (password, context = {}) => {
  const raw = String(password || '');
  const lower = raw.toLowerCase();

  if (/\s/.test(raw)) {
    return 'Password cannot contain spaces.';
  }

  if (hasRepeatedRun(raw)) {
    return 'Avoid repeating the same character 4 or more times.';
  }

  for (const word of COMMON_WEAK_SUBSTRINGS) {
    if (lower.includes(word)) {
      return 'Weak password — avoid common words or campus/system names.';
    }
  }

  for (const seq of SEQUENTIAL_PATTERNS) {
    if (lower.includes(seq)) {
      return 'Weak password — avoid simple sequences like 1234 or abcd.';
    }
  }

  const emailLocal = String(context.email || '').trim().toLowerCase().split('@')[0] || '';
  const personalTokens = [
    String(context.firstName || '').trim().toLowerCase(),
    String(context.lastName || '').trim().toLowerCase(),
    emailLocal,
    String(context.idNumber || '').trim().toLowerCase(),
  ].filter((token) => token.length >= 3);

  for (const token of personalTokens) {
    if (lower.includes(token)) {
      return 'Weak password — do not include your name, email, or ID number.';
    }
  }

  return null;
};

export const PASSWORD_RULES = [
  { id: 'minLength', label: 'At least 8 characters' },
  { id: 'hasUpper', label: 'Uppercase letter (A–Z)' },
  { id: 'hasLower', label: 'Lowercase letter (a–z)' },
  { id: 'hasNumber', label: 'Number (0–9)' },
  { id: 'hasSymbol', label: 'Special character (!@#$...)' },
];

export const evaluatePassword = (password, context = {}) => {
  const raw = String(password || '');
  const checks = {
    minLength: raw.length >= 8,
    hasUpper: /[A-Z]/.test(raw),
    hasLower: /[a-z]/.test(raw),
    hasNumber: /[0-9]/.test(raw),
    hasSymbol: /[^A-Za-z0-9\s]/.test(raw),
  };

  const rules = PASSWORD_RULES.map((rule) => ({
    ...rule,
    met: Boolean(checks[rule.id]),
  }));

  const passedCount = rules.filter((r) => r.met).length;
  const allRulesMet = passedCount === rules.length;
  const weakReason = raw.length > 0 ? findWeakPatternReason(raw, context) : null;

  let score = 0;
  let label = '';
  let tone = 'neutral';
  let color = '#94a3b8';

  if (raw.length > 0) {
    if (weakReason || !checks.minLength || passedCount <= 2) {
      score = 1;
      label = 'Weak password';
      tone = 'weak';
      color = '#dc2626';
    } else if (!allRulesMet) {
      score = 2;
      label = 'Fair';
      tone = 'fair';
      color = '#d97706';
    } else if (raw.length < 12) {
      score = 3;
      label = 'Good';
      tone = 'good';
      color = '#2563eb';
    } else {
      score = 4;
      label = 'Strong';
      tone = 'strong';
      color = '#059669';
    }
  }

  return {
    checks,
    rules,
    passedCount,
    allRulesMet,
    weakReason,
    isValid: allRulesMet && !weakReason,
    score,
    label,
    tone,
    color,
  };
};

export const getPasswordValidationError = (password, context = {}) => {
  const raw = String(password || '');
  if (!raw) return 'Password is required.';
  if (/\s/.test(raw)) return 'Password cannot contain spaces.';
  if (raw.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(raw)) return 'Password must include at least one uppercase letter (A–Z).';
  if (!/[a-z]/.test(raw)) return 'Password must include at least one lowercase letter (a–z).';
  if (!/[0-9]/.test(raw)) return 'Password must include at least one number (0–9).';
  if (!/[^A-Za-z0-9\s]/.test(raw)) return 'Password must include at least one special character (e.g. !@#$%).';

  const weakReason = findWeakPatternReason(raw, context);
  if (weakReason) return weakReason;

  return null;
};

export const generateStrongPassword = (length = 12) => {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?';
  const all = upper + lower + digits + symbols;

  const pick = (chars) => {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return chars[arr[0] % chars.length];
    }
    return chars[Math.floor(Math.random() * chars.length)];
  };

  const result = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  const targetLen = Math.max(12, length);
  while (result.length < targetLen) {
    result.push(pick(all));
  }

  // Fisher-Yates shuffle
  for (let i = result.length - 1; i > 0; i -= 1) {
    let j = Math.floor(Math.random() * (i + 1));
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      j = arr[0] % (i + 1);
    }
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result.join('');
};

/**
 * Frontend mirror of backend/src/utils/csmDocCode.js for previewing and
 * displaying program/office-based CSM Document Codes (QF-<CODE>-01).
 */

export const DEFAULT_CSM_UNIT_CODE = 'PDAS';

const UNIT_ALIAS_RULES = [
  [/\bbachelor of science in information technology\b|\bbsit\b/i, 'BSIT'],
  [/\bhotel and restaurant management\b|\bhrm\b/i, 'HRM'],
  [/\bhospitality management\b|\bbshm\b/i, 'BSHM'],
  [/\bbindtech\b|\bbachelor of industrial technology\b/i, 'BINDTECH'],
  [/\bbtvted\b|\btechnical[- ]vocational teacher\b/i, 'BTVTED'],
  [/\bbachelor of secondary education\b|\bbse\b/i, 'BSE'],
  [/\bbachelor of elementary education\b|\bbeed\b/i, 'BEED'],
  [/\bcollege of industrial technology\b|\bcit\b/i, 'CIT'],
  [/\bcollege of education\b|\bcoed\b/i, 'COED'],
  [/\bcollege of engineering\b|\bcea\b/i, 'CEA'],
  [/\bhuman resource management\b|\bhrmo\b/i, 'HRMO'],
  [/\bplanning.*auxiliary\b|\bphysical development\b|\bpdas\b/i, 'PDAS'],
  [/\bmanagement information system\b|\bmis\b/i, 'MIS'],
  [/\bstudent affairs\b|\bosas\b/i, 'OSAS'],
  [/\bcampus administrator\b|\boca\b/i, 'OCA'],
  [/\baccounting\b/i, 'ACCT'],
  [/\bregistrar\b/i, 'REG'],
  [/\bcashier\b/i, 'CASH'],
  [/\bsupply\b|\bprocurement\b/i, 'SUP'],
  [/\blibrar/i, 'LIB'],
  [/\bguidance\b/i, 'GUID'],
  [/\bclinic\b|\bmedical\b|\bhealth services\b/i, 'CLINIC'],
  [/\bresearch\b/i, 'RES'],
  [/\bextension\b/i, 'EXT'],
  [/\boffice of instruction\b/i, 'OI'],
  [/\boffice of institutional systems\b/i, 'OIS'],
  [/\badministrative services\b/i, 'ADMIN'],
];

const STOP_WORDS = new Set(['of', 'the', 'and', 'for', 'in', 'on', 'to', 'at', 'a', 'an', 'unit', 'office']);

export function resolveCsmUnitCode(rawInput) {
  const raw = String(rawInput || '').trim();
  if (!raw) return DEFAULT_CSM_UNIT_CODE;

  const compactToken = raw.replace(/[^A-Za-z0-9]/g, '');
  if (!/\s/.test(raw) && compactToken.length >= 2 && compactToken.length <= 12) {
    return compactToken.toUpperCase();
  }

  const parenMatch = raw.match(/\(([A-Za-z0-9]{2,12})\)/);
  if (parenMatch) {
    return parenMatch[1].toUpperCase();
  }

  for (const [pattern, code] of UNIT_ALIAS_RULES) {
    if (pattern.test(raw)) return code;
  }

  const words = raw
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const significant = words.filter((w) => !STOP_WORDS.has(w.toLowerCase()));
  const source = significant.length > 0 ? significant : words;
  if (source.length === 1) {
    const single = source[0].toUpperCase().slice(0, 10);
    return single.length >= 2 ? single : DEFAULT_CSM_UNIT_CODE;
  }
  const acronym = source.map((w) => w[0]).join('').toUpperCase().slice(0, 10);
  return acronym.length >= 2 ? acronym : DEFAULT_CSM_UNIT_CODE;
}

export function parseCsmUnitCodeFromDocCode(docCode) {
  if (!docCode || typeof docCode !== 'string') return '';
  const match = docCode.trim().match(/^QF-([A-Z0-9]{2,16})-\d+$/i);
  return match ? match[1].toUpperCase() : '';
}

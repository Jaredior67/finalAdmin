/**
 * Auto-generated Program- & Office-Based Feedback / Client Satisfaction Measurement (CSM) Document Codes.
 * Format: QF-<UNIT_CODE>-<NN> (e.g. QF-BSIT-01, QF-HRM-01, QF-BSHM-01, QF-PDAS-01).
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

/**
 * Resolves any academic program, college, or campus office string into a short
 * uppercase alphanumeric document unit code (e.g., "BSIT", "HRM", "HRMO", "PDAS").
 */
export function resolveCsmUnitCode(rawInput) {
  const raw = String(rawInput || '').trim();
  if (!raw) return DEFAULT_CSM_UNIT_CODE;

  // 1. Direct short code token (e.g., "BSIT", "HRM", "BSHM", "BIndTech", "MIS")
  const compactToken = raw.replace(/[^A-Za-z0-9]/g, '');
  if (!/\s/.test(raw) && compactToken.length >= 2 && compactToken.length <= 12) {
    return compactToken.toUpperCase();
  }

  // 2. Explicit parenthetical acronym (e.g., "Human Resource Management Office (HRMO)")
  const parenMatch = raw.match(/\(([A-Za-z0-9]{2,12})\)/);
  if (parenMatch) {
    return parenMatch[1].toUpperCase();
  }

  // 3. Curated campus program & office rules
  for (const [pattern, code] of UNIT_ALIAS_RULES) {
    if (pattern.test(raw)) return code;
  }

  // 4. Generic acronym from significant words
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

export function formatCsmDocCode(unitCodeOrRaw, seqNo) {
  const unitCode = resolveCsmUnitCode(unitCodeOrRaw);
  const safeSeq = Math.max(1, Math.trunc(Number(seqNo) || 1));
  return `QF-${unitCode}-${String(safeSeq).padStart(2, '0')}`;
}

export function parseCsmDocCode(code) {
  if (!code || typeof code !== 'string') return null;
  const match = code.trim().match(/^QF-([A-Z0-9]{2,16})-(\d+)$/i);
  if (!match) return null;
  return {
    unitCode: match[1].toUpperCase(),
    seq: Number(match[2]) || 0,
  };
}

export function parseCsmDocCodeSeq(code, expectedUnitCode) {
  const parsed = parseCsmDocCode(code);
  if (!parsed) return 0;
  if (expectedUnitCode !== undefined && parsed.unitCode !== resolveCsmUnitCode(expectedUnitCode)) {
    return 0;
  }
  return parsed.seq;
}

/**
 * Atomically allocates the next sequential CSM Doc. Code for the requester's
 * program/office inside an active MySQL connection/transaction using `csm_doc_sequences`.
 */
export async function allocateNextCsmDocCode(conn, unitCodeOrRaw = DEFAULT_CSM_UNIT_CODE) {
  const unitCode = resolveCsmUnitCode(unitCodeOrRaw);

  await conn.query(
    'INSERT INTO `csm_doc_sequences` (`unit_code`, `last_no`) VALUES (?, 1) ON DUPLICATE KEY UPDATE `last_no` = `last_no` + 1',
    [unitCode]
  );
  const [[row]] = await conn.query(
    'SELECT `last_no` FROM `csm_doc_sequences` WHERE `unit_code` = ?',
    [unitCode]
  );
  const docCode = formatCsmDocCode(unitCode, row?.last_no || 1);
  return { unitCode, docCode };
}

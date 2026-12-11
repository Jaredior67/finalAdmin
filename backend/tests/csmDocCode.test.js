import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CSM_UNIT_CODE,
  resolveCsmUnitCode,
  formatCsmDocCode,
  parseCsmDocCode,
  parseCsmDocCodeSeq,
  allocateNextCsmDocCode
} from '../src/utils/csmDocCode.js';

const root = path.resolve(import.meta.dirname, '..', '..');

test('resolveCsmUnitCode resolves academic programs, campus offices, and fallbacks', () => {
  assert.equal(DEFAULT_CSM_UNIT_CODE, 'PDAS');
  assert.equal(resolveCsmUnitCode('BSIT'), 'BSIT');
  assert.equal(resolveCsmUnitCode('HRM'), 'HRM');
  assert.equal(resolveCsmUnitCode('BSHM'), 'BSHM');
  assert.equal(resolveCsmUnitCode('BIndTech'), 'BINDTECH');
  assert.equal(resolveCsmUnitCode('BTVTED'), 'BTVTED');
  assert.equal(resolveCsmUnitCode('BSE'), 'BSE');
  assert.equal(resolveCsmUnitCode('Human Resource Management Office (HRMO)'), 'HRMO');
  assert.equal(resolveCsmUnitCode('Office of the Management Information System (MIS)'), 'MIS');
  assert.equal(resolveCsmUnitCode('College of Engineering & Architecture (CEA)'), 'CEA');
  assert.equal(resolveCsmUnitCode('Planning, Development, and Auxiliary Services Office'), 'PDAS');
  assert.equal(resolveCsmUnitCode('College of Education'), 'COED');
  assert.equal(resolveCsmUnitCode('College of Industrial Technology'), 'CIT');
  assert.equal(resolveCsmUnitCode(''), 'PDAS');
  assert.equal(resolveCsmUnitCode(null), 'PDAS');
});

test('formatCsmDocCode and parseCsmDocCode format and parse QF-<UNIT>-<NN> codes', () => {
  assert.equal(formatCsmDocCode('BSIT', 1), 'QF-BSIT-01');
  assert.equal(formatCsmDocCode('BSIT', 15), 'QF-BSIT-15');
  assert.equal(formatCsmDocCode('BSIT', 102), 'QF-BSIT-102');
  assert.equal(formatCsmDocCode('HRM', 1), 'QF-HRM-01');
  assert.equal(formatCsmDocCode('BSHM', 3), 'QF-BSHM-03');
  assert.equal(formatCsmDocCode('', 1), 'QF-PDAS-01');

  assert.deepEqual(parseCsmDocCode('QF-BSIT-01'), { unitCode: 'BSIT', seq: 1 });
  assert.deepEqual(parseCsmDocCode('QF-HRM-15'), { unitCode: 'HRM', seq: 15 });
  assert.equal(parseCsmDocCode('QF-HRM-15-2026-0001'), null);
  assert.equal(parseCsmDocCode(null), null);

  assert.equal(parseCsmDocCodeSeq('QF-BSIT-07', 'BSIT'), 7);
  assert.equal(parseCsmDocCodeSeq('QF-BSIT-07', 'HRM'), 0);
});

test('allocateNextCsmDocCode increments csm_doc_sequences independently per program/office', async () => {
  const seqByUnit = new Map();
  const mockConn = {
    async query(sql, params = []) {
      const unitCode = String(params[0]);
      if (/INSERT INTO `csm_doc_sequences`/i.test(sql)) {
        seqByUnit.set(unitCode, (seqByUnit.get(unitCode) || 0) + 1);
        return [{ affectedRows: 1 }];
      }
      if (/SELECT `last_no` FROM `csm_doc_sequences`/i.test(sql)) {
        return [[{ last_no: seqByUnit.get(unitCode) || 0 }]];
      }
      throw new Error(`Unexpected query: ${sql}`);
    }
  };

  assert.deepEqual(await allocateNextCsmDocCode(mockConn, 'BSIT'), { unitCode: 'BSIT', docCode: 'QF-BSIT-01' });
  assert.deepEqual(await allocateNextCsmDocCode(mockConn, 'BSIT'), { unitCode: 'BSIT', docCode: 'QF-BSIT-02' });
  assert.deepEqual(await allocateNextCsmDocCode(mockConn, 'HRM'), { unitCode: 'HRM', docCode: 'QF-HRM-01' });
  assert.deepEqual(await allocateNextCsmDocCode(mockConn, 'BSHM'), { unitCode: 'BSHM', docCode: 'QF-BSHM-01' });
  assert.deepEqual(await allocateNextCsmDocCode(mockConn, ''), { unitCode: 'PDAS', docCode: 'QF-PDAS-01' });
});

test('schema.sql and autoSetup.js declare unit-keyed csm_doc_sequences, evaluations.csm_doc_code, and backfill', () => {
  const schema = fs.readFileSync(path.join(root, 'backend/database/schema.sql'), 'utf8');
  const autoSetup = fs.readFileSync(path.join(root, 'backend/src/scripts/autoSetup.js'), 'utf8');

  assert.match(schema, /`csm_doc_code`\s+VARCHAR\(40\)/, 'schema.sql must declare evaluations.csm_doc_code');
  assert.match(schema, /UNIQUE KEY `uq_eval_csm_doc_code` \(`csm_doc_code`\)/, 'schema.sql must enforce unique csm_doc_code');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS `csm_doc_sequences`[\s\S]*`unit_code`\s+VARCHAR\(24\)\s+NOT NULL PRIMARY KEY/, 'schema.sql must key csm_doc_sequences by unit_code');

  assert.match(autoSetup, /ensureColumn\(rootConn,\s*dbName,\s*'evaluations',\s*'csm_doc_code'/, 'autoSetup.js must migrate evaluations.csm_doc_code');
  assert.match(autoSetup, /CREATE TABLE IF NOT EXISTS \\`csm_doc_sequences\\`[\s\S]*\\`unit_code\\`\s+VARCHAR\(24\)\s+NOT NULL PRIMARY KEY/, 'autoSetup.js must create unit-keyed csm_doc_sequences');
  assert.match(autoSetup, /uq_eval_csm_doc_code/, 'autoSetup.js must create unique index on csm_doc_code');
  assert.match(autoSetup, /resolveCsmUnitCode/, 'autoSetup.js must backfill csm_doc_code using requester program/office');
});

test('evaluationRoutes allocates program-based csm_doc_code transactionally after duplicate check and returns docCode', () => {
  const src = fs.readFileSync(path.join(root, 'backend/src/routes/evaluationRoutes.js'), 'utf8');
  assert.match(src, /allocateNextCsmDocCode\(conn,\s*rawUnit\)/, 'evaluationRoutes must allocate csm_doc_code from requester rawUnit');
  assert.match(src, /beginTransaction/, 'evaluationRoutes must wrap CSM creation in a transaction');
  assert.match(src, /csm_evaluation_submitted/, 'evaluationRoutes must write an audit_log entry');
  assert.match(src, /docCode:\s*csmDocCode/, 'evaluationRoutes must return docCode in response');
  assert.match(src, /departmentCode:\s*csmUnitCode/, 'evaluationRoutes must return departmentCode in response');

  const dupIdx = src.indexOf('SELECT id FROM evaluations WHERE job_request_id = ? AND evaluated_by = ?');
  const allocIdx = src.indexOf('allocateNextCsmDocCode(conn, rawUnit)');
  assert.ok(dupIdx > 0 && allocIdx > dupIdx, 'duplicate check must run before allocating next CSM sequence number');
});

test('frontend CSM views display dynamic program docCode + department and lock manual editing in Manage Forms', () => {
  const printSheet = fs.readFileSync(
    path.join(root, 'frontend/src/components/common/ClientSatisfactionPrintSheet.jsx'),
    'utf8'
  );
  const officialDocs = fs.readFileSync(
    path.join(root, 'frontend/src/views/OfficialDocuments.jsx'),
    'utf8'
  );
  const canvasEditor = fs.readFileSync(
    path.join(root, 'frontend/src/components/common/LiveDocumentCanvasEditor.jsx'),
    'utf8'
  );
  const evalForm = fs.readFileSync(
    path.join(root, 'frontend/src/views/EvaluationForm.jsx'),
    'utf8'
  );

  assert.match(printSheet, /cfg\.documentCode\s*\|\|\s*'QF-HRM-15'/, 'ClientSatisfactionPrintSheet header must display the template Doc. Code');
  assert.match(printSheet, /cfg\.department\s*\|\|\s*'HRMO'/, 'ClientSatisfactionPrintSheet header must display HRMO department');
  assert.match(printSheet, /CsmRatingFace/, 'ClientSatisfactionPrintSheet must use monochrome SVG rating faces');
  assert.doesNotMatch(printSheet, /😃|🙂|😐|🙁|😫/, 'ClientSatisfactionPrintSheet must not use color emojis in SQD headers');
  assert.match(officialDocs, /ev\.docCode/, 'OfficialDocuments Feedback Registry must render ev.docCode');
  assert.doesNotMatch(
    officialDocs,
    /setCsmFormDraft\(\{\s*\.\.\.csmFormDraft,\s*documentCode:/,
    'OfficialDocuments Manage Forms must not allow manual editing of CSM documentCode'
  );
  assert.doesNotMatch(
    canvasEditor,
    /&lt;PROGRAM&gt;|QF-BSIT-01/,
    'LiveDocumentCanvasEditor must show HRMO and QF-HRM-15 instead of auto-generated placeholders'
  );
  assert.match(canvasEditor, /'HRMO'/);
  assert.match(canvasEditor, /'QF-HRM-15'/);
  assert.match(evalForm, /Auto-generated upon submission/, 'EvaluationForm header must indicate Doc. Code is auto-generated');
  assert.match(evalForm, /resolveCsmUnitCode/, 'EvaluationForm must preview requester program code');
});

test('CSM form enforces strictly one check mark per question (CC1-CC3, demographics, and SQD0-8)', () => {
  const printSheet = fs.readFileSync(
    path.join(root, 'frontend/src/components/common/ClientSatisfactionPrintSheet.jsx'),
    'utf8'
  );
  const evalForm = fs.readFileSync(
    path.join(root, 'frontend/src/views/EvaluationForm.jsx'),
    'utf8'
  );
  const evalRoute = fs.readFileSync(
    path.join(root, 'backend/src/routes/evaluationRoutes.js'),
    'utf8'
  );

  assert.match(printSheet, /if \(selectedCc1 === '4'\) return '5';/, 'CC2 must resolve exclusively to N/A (5) when CC1 is 4');
  assert.match(printSheet, /if \(selectedCc1 === '4'\) return '4';/, 'CC3 must resolve exclusively to N/A (4) when CC1 is 4');
  assert.doesNotMatch(printSheet, /cc2 === '5' \|\| cc2 === '0' \|\| cc1 === '4'/, 'CC2 N/A must not dual-check alongside option 1');
  assert.doesNotMatch(printSheet, /cc3 === '4' \|\| cc3 === '0' \|\| cc1 === '4'/, 'CC3 N/A must not dual-check alongside option 1');
  assert.match(evalForm, /if \(val === '4'\)/, 'EvaluationForm must sync CC2/CC3 to N/A when CC1=4 is chosen');
  assert.match(evalRoute, /normalizedCc1 === '4' \? '5'/, 'Backend evaluation route must normalize CC2 to 5 when CC1 is 4');
  assert.match(evalRoute, /normalizedCc1 === '4' \? '4'/, 'Backend evaluation route must normalize CC3 to 4 when CC1 is 4');
});

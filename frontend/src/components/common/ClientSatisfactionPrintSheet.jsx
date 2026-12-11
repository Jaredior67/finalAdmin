import React from 'react';
import isatuLogo from '../../assets/isatu-logo.png';
import { useData } from '../../context/DataContext';
import { CsmRatingFace } from './CsmRatingFace';

/**
 * Official Client Satisfaction Measurement (CSM) Print Sheet
 * Document Code: QF-HRM-15 Rev. 07
 * Renders the official paper form standard of ISAT U
 */
export const ClientSatisfactionPrintSheet = ({ evaluation = {}, request = {}, customConfig = null }) => {
  const { csmTemplateConfig } = useData() || {};
  const cfg = customConfig || csmTemplateConfig || {};

  const req = request || {};
  const ev = evaluation || {};

  // Computed values with fallbacks
  const office = cfg.officeTransactedWith || 'Planning, Development, and Auxiliary Services (PDAS)';
  const evalDate = ev.submittedAt ? ev.submittedAt.split(',')[0] : new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const age = ev.age || '';
  const region = ev.region || cfg.defaultRegion || 'Region VI - Western Visayas';
  const service = ev.serviceAvailed || req.title || req.category || (req.controlNo ? `Facility Maintenance (${req.controlNo})` : 'Physical Plant & Facility Service');

  // Strictly single-selection normalized values (1 check per question only)
  const hasConsent = ev.consent !== false && ev.consent !== 0 && String(ev.consent ?? '').toLowerCase() !== 'false' && String(ev.consent ?? '') !== '0';

  const selectedClientType = (() => {
    const raw = String(ev.clientType || ev.csmData?.clientType || 'Government').trim().toLowerCase();
    if (raw.includes('citizen')) return 'citizen';
    if (raw.includes('business')) return 'business';
    if (raw.includes('gov')) return 'government';
    return '';
  })();

  const selectedSex = (() => {
    const raw = String(ev.sex || ev.csmData?.sex || '').trim().toLowerCase();
    if (raw === 'male' || raw === 'm') return 'male';
    if (raw === 'female' || raw === 'f') return 'female';
    return '';
  })();

  const selectedCc1 = (() => {
    const raw = String(ev.cc1 ?? ev.csmData?.cc1 ?? '1').trim();
    return ['1', '2', '3', '4'].includes(raw) ? raw : '';
  })();

  const selectedCc2 = (() => {
    if (selectedCc1 === '4') return '5';
    const raw = String(ev.cc2 ?? ev.csmData?.cc2 ?? '1').trim();
    if (raw === '0' || raw === '5') return '5';
    return ['1', '2', '3', '4'].includes(raw) ? raw : '';
  })();

  const selectedCc3 = (() => {
    if (selectedCc1 === '4') return '4';
    const raw = String(ev.cc3 ?? ev.csmData?.cc3 ?? '1').trim();
    if (raw === '0' || raw === '4') return '4';
    return ['1', '2', '3'].includes(raw) ? raw : '';
  })();

  const sqds = [
    { id: 'sqd0', text: cfg.sqd0 || 'I am satisfied with the service that I availed.' },
    { id: 'sqd1', text: cfg.sqd1 || 'I spent a reasonable amount of time for my transaction.' },
    { id: 'sqd2', text: cfg.sqd2 || "The office followed the transaction's requirements and steps based on the information provided." },
    { id: 'sqd3', text: cfg.sqd3 || 'The steps (including payment) I needed to do for my transaction were easy and simple.' },
    { id: 'sqd4', text: cfg.sqd4 || 'I easily found information about my transaction from the office or its website.' },
    { id: 'sqd5', text: cfg.sqd5 || 'I paid a reasonable amount of fees for my transaction.' },
    { id: 'sqd6', text: cfg.sqd6 || 'I feel the office was fair to everyone, or "walang palakasan", during my transaction.' },
    { id: 'sqd7', text: cfg.sqd7 || 'I was treated courteously by the staff, and (if asked for help) the staff was helpful.' },
    { id: 'sqd8', text: cfg.sqd8 || 'I got what I needed from the government office, or (if denied) denial of request was sufficiently explained to me.' }
  ];

  const getScore = (key) => {
    const raw = (ev[key] !== undefined && ev[key] !== null && ev[key] !== '')
      ? ev[key]
      : ev.csmData?.sqd?.[key];
    if (raw === undefined || raw === null || raw === '') return null;
    const num = Number(raw);
    return Number.isInteger(num) && num >= 0 && num <= 5 ? num : null;
  };

  return (
    <div className="csm-print-document" style={{
      fontFamily: 'Arial, Helvetica, sans-serif',
      color: '#000000',
      background: '#ffffff',
      padding: '22px 28px',
      fontSize: '10.5px',
      lineHeight: '1.25',
      width: '100%',
      maxWidth: '820px',
      margin: '0 auto',
      boxSizing: 'border-box',
      overflowWrap: 'anywhere',
      wordBreak: 'break-word'
    }}>
      {/* 1. Header Box matching official QF-HRM-15 */}
      <table style={{ width: '100%', borderCollapse: 'collapse', border: '1.5px solid #000000', tableLayout: 'fixed', marginBottom: '8px' }}>
        <tbody>
          <tr>
            <td style={{ width: '74px', padding: '5px', textAlign: 'center', borderRight: '1px solid #000000', verticalAlign: 'middle' }}>
              <img
                src={cfg.customLogoUrl || isatuLogo}
                alt="ISAT U Seal"
                style={{
                  width: `${cfg.logoWidth || 56}px`,
                  height: `${cfg.logoWidth || 56}px`,
                  objectFit: 'contain',
                  transform: cfg.logoOffsetX || cfg.logoOffsetY ? `translate(${cfg.logoOffsetX || 0}px, ${cfg.logoOffsetY || 0}px)` : 'none'
                }}
              />
            </td>
            <td style={{ padding: 0, textAlign: 'center', borderRight: '1.5px solid #000000', verticalAlign: 'middle' }}>
              <div style={{ padding: '4px 10px 4px 10px' }}>
                <div style={{ fontSize: '9.5px' }}>{cfg.republicLine || 'Republic of the Philippines'}</div>
                <div style={{ fontSize: '12px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                  {cfg.institutionName || 'ILOILO SCIENCE AND TECHNOLOGY UNIVERSITY'}
                </div>
                <div style={{ fontSize: '9.5px' }}>{cfg.campusAddress || 'La Paz, Iloilo City'}</div>
              </div>
              <div style={{ borderTop: '1px solid #000000', padding: '4px 8px', fontSize: '11.5px', fontWeight: 'bold', letterSpacing: '0.03em' }}>
                {cfg.documentTitle || 'CLIENT SATISFACTION MEASUREMENT'}
              </div>
            </td>
            <td style={{ width: '215px', padding: 0, fontSize: '9px', verticalAlign: 'top' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                <tbody>
                  <tr style={{ borderBottom: '1px solid #000000' }}>
                    <td style={{ width: '76px', padding: '3px 6px', borderRight: '1px solid #000000' }}>Department:</td>
                    <td style={{ padding: '3px 6px', fontWeight: 'bold', textTransform: 'uppercase' }}>{cfg.department || 'HRMO'}</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #000000' }}>
                    <td style={{ padding: '3px 6px', borderRight: '1px solid #000000' }}>Doc. Code:</td>
                    <td style={{ padding: '3px 6px', fontWeight: 'bold', whiteSpace: 'nowrap' }}>{cfg.documentCode || 'QF-HRM-15'}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '3px 6px', borderRight: '1px solid #000000', lineHeight: 1.25 }}>
                      <div>Rev. No.:</div>
                      <div>Effective Date:</div>
                    </td>
                    <td style={{ padding: '3px 6px', fontWeight: 'bold', lineHeight: 1.25 }}>
                      <div>{cfg.revisionNo || '07'}</div>
                      <div>{cfg.effectiveDate || 'April 15, 2026'}</div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>

      {/* 2. Intro Note */}
      <p style={{ margin: '0 0 6px', fontSize: '9.5px', textAlign: 'justify', lineHeight: '1.25' }}>
        {cfg.introText || 'This Client Satisfaction Measurement (CSM) tracks the customer experience of government offices. Your feedback on your recently concluded transaction will help this office provide a better service. Personal information shared will be kept confidential and you always have the option to not answer this form.'}
      </p>

      {/* 3. Data Privacy Commitment */}
      <div style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '9.5px', margin: '4px 0 2px' }}>
        {cfg.dataPrivacyTitle || 'Data Privacy Commitment'}
      </div>
      <p style={{ margin: '0 0 6px', fontSize: '9px', textAlign: 'justify', lineHeight: '1.22' }}>
        {cfg.dataPrivacyText || 'Pursuant to Republic Act No. 10173, also known as the Data Privacy Act of 2012, Iloilo Science and Technology University affirms its commitment to protect and respect the privacy of its clients and stakeholders. All information collected through the Client Satisfaction Measurement (CSM) Form shall be processed and safeguarded in accordance with the principles of transparency, legitimate purpose, and proportionality, as mandated under the Data Privacy Act of 2012.'}
      </p>

      {/* 4. Consent of Data Subject (plain white matching official paper form) */}
      <div style={{ padding: '2px 0', marginBottom: '8px', fontSize: '9px' }}>
        <div style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '9.5px', marginBottom: '3px' }}>
          {cfg.consentTitle || 'Consent of Data Subject'}
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
          <div style={{ whiteSpace: 'nowrap', display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '42px' }}>
            <span>{hasConsent ? '☒' : '☐'} Yes</span>
            <span>{!hasConsent ? '☒' : '☐'} No</span>
          </div>
          <div style={{ textAlign: 'justify', lineHeight: '1.2' }}>
            {cfg.consentText || 'I hereby give my consent and authorize Iloilo Science and Technology University to collect, process, share, disclose, or transfer my personal data to authorized third parties when necessary for journalistic, artistic, literary, research, or other lawful purposes, in accordance with the provisions of Republic Act No. 10173, also known as the Data Privacy Act of 2012.'}
          </div>
        </div>
      </div>

      {/* 5. Demographics */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', rowGap: '4px', fontSize: '9.5px', marginBottom: '8px' }}>
        <div>
          <span>Office transacted with: </span>
          <span style={{ borderBottom: '1px solid #000', padding: '0 8px', display: 'inline-block', minWidth: '240px', fontWeight: 'bold' }}>{office}</span>
        </div>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span>Client type:</span>
          <span>{selectedClientType === 'citizen' ? '☒' : '☐'} Citizen</span>
          <span>{selectedClientType === 'business' ? '☒' : '☐'} Business</span>
          <span>{selectedClientType === 'government' ? '☒' : '☐'} Government (Employee or another agency)</span>
        </div>
        <div style={{ display: 'flex', gap: '24px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div>
            <span>Date: </span>
            <span style={{ borderBottom: '1px solid #000', padding: '0 8px', display: 'inline-block', minWidth: '120px', fontWeight: 'bold' }}>{evalDate}</span>
          </div>
          <div>
            <span>Sex: </span>
            <span>{selectedSex === 'male' ? '☒' : '☐'} Male </span>
            <span style={{ marginLeft: '6px' }}>{selectedSex === 'female' ? '☒' : '☐'} Female</span>
          </div>
          <div>
            <span>Age: </span>
            <span style={{ borderBottom: '1px solid #000', padding: '0 10px', display: 'inline-block', minWidth: '38px', fontWeight: 'bold' }}>{age || ''}</span>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div>
            <span>Region of residence: </span>
            <span style={{ borderBottom: '1px solid #000', padding: '0 6px', fontWeight: 'bold' }}>{region}</span>
          </div>
          <div>
            <span>Service Availed: </span>
            <span style={{ borderBottom: '1px solid #000', padding: '0 6px', fontWeight: 'bold' }}>{service}</span>
          </div>
        </div>
      </div>

      {/* 6. Citizen's Charter Section */}
      <div style={{ borderTop: '1px solid #000', paddingTop: '4px', marginBottom: '6px' }}>
        <div style={{ fontSize: '9.5px', lineHeight: '1.25', marginBottom: '4px' }}>
          INSTRUCTIONS: <strong>Check mark (✓)</strong> your answer to the Citizen&apos;s Charter (CC) questions. The Citizen&apos;s Charter is an official document that reflects the services of a government agency/office including its requirements, fees, and processing times among others.
        </div>

        {/* CC1 */}
        <div style={{ display: 'grid', gridTemplateColumns: '40px 1fr', gap: '6px', fontSize: '9.5px', marginBottom: '4px' }}>
          <span>CC1</span>
          <div>
            <div>{cfg.cc1Prompt || 'Which of the following best describes your awareness of a CC?'}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', rowGap: '1px', marginTop: '1px' }}>
              <span>{selectedCc1 === '1' ? '☒' : '☐'} 1. I know what a CC is and I saw this office&apos;s CC.</span>
              <span>{selectedCc1 === '2' ? '☒' : '☐'} 2. I know what a CC is but I did NOT see this office&apos;s CC.</span>
              <span>{selectedCc1 === '3' ? '☒' : '☐'} 3. I learned of the CC only when I saw this office&apos;s CC.</span>
              <span>{selectedCc1 === '4' ? '☒' : '☐'} 4. I do not know what a CC is and I did not see one in this office. (Answer &apos;N/A&apos; on CC2 and CC3)</span>
            </div>
          </div>
        </div>

        {/* CC2 */}
        <div style={{ display: 'grid', gridTemplateColumns: '40px 1fr', gap: '6px', fontSize: '9.5px', marginBottom: '4px' }}>
          <span>CC2</span>
          <div>
            <div>{cfg.cc2Prompt || 'If aware of CC (answered 1-3 in CC1), would you say that the CC of this office was ...?'}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: '1px', marginTop: '1px' }}>
              <span>{selectedCc2 === '1' ? '☒' : '☐'} 1. Easy to see</span>
              <span>{selectedCc2 === '4' ? '☒' : '☐'} 4. Not visible at all</span>
              <span>{selectedCc2 === '2' ? '☒' : '☐'} 2. Somewhat easy to see</span>
              <span>{selectedCc2 === '5' ? '☒' : '☐'} 5. N/A</span>
              <span>{selectedCc2 === '3' ? '☒' : '☐'} 3. Difficult to see</span>
            </div>
          </div>
        </div>

        {/* CC3 */}
        <div style={{ display: 'grid', gridTemplateColumns: '40px 1fr', gap: '6px', fontSize: '9.5px', marginBottom: '6px' }}>
          <span>CC3</span>
          <div>
            <div>{cfg.cc3Prompt || 'If aware of CC (answered codes 1-3 in CC1), how much did the CC help you in your transaction?'}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: '1px', marginTop: '1px' }}>
              <span>{selectedCc3 === '1' ? '☒' : '☐'} 1. Helped very much</span>
              <span>{selectedCc3 === '3' ? '☒' : '☐'} 3. Did not help</span>
              <span>{selectedCc3 === '2' ? '☒' : '☐'} 2. Somewhat helped</span>
              <span>{selectedCc3 === '4' ? '☒' : '☐'} 4. N/A</span>
            </div>
          </div>
        </div>
      </div>

      {/* 7. SQD Table Section */}
      <div style={{ marginBottom: '10px' }}>
        <div style={{ fontSize: '9.5px', lineHeight: '1.25', marginBottom: '4px' }}>
          <div>INSTRUCTIONS:</div>
          <div>For SQD 0-8, please put a <strong>check mark (✓)</strong> on the column that best corresponds to your answer.</div>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #000000', textAlign: 'center', fontSize: '9px' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #000000', background: '#ffffff' }}>
              <th style={{ width: '44%', borderRight: '1px solid #000000', padding: '4px', textAlign: 'left' }}></th>
              <th style={{ width: '9.3%', borderRight: '1px solid #000000', padding: '6px 2px', verticalAlign: 'bottom' }}>
                <CsmRatingFace level={5} />
                <div style={{ fontWeight: 'normal', lineHeight: '1.15' }}>Strongly<br />Agree</div>
                <div style={{ fontWeight: 'bold', marginTop: '2px' }}>5</div>
              </th>
              <th style={{ width: '9.3%', borderRight: '1px solid #000000', padding: '6px 2px', verticalAlign: 'bottom' }}>
                <CsmRatingFace level={4} />
                <div style={{ fontWeight: 'normal', lineHeight: '1.15' }}>Agree</div>
                <div style={{ fontWeight: 'bold', marginTop: '2px' }}>4</div>
              </th>
              <th style={{ width: '9.5%', borderRight: '1px solid #000000', padding: '6px 2px', verticalAlign: 'bottom' }}>
                <CsmRatingFace level={3} />
                <div style={{ fontWeight: 'normal', lineHeight: '1.15' }}>Neither Agree<br />nor Disagree</div>
                <div style={{ fontWeight: 'bold', marginTop: '2px' }}>3</div>
              </th>
              <th style={{ width: '9.3%', borderRight: '1px solid #000000', padding: '6px 2px', verticalAlign: 'bottom' }}>
                <CsmRatingFace level={2} />
                <div style={{ fontWeight: 'normal', lineHeight: '1.15' }}>Disagree</div>
                <div style={{ fontWeight: 'bold', marginTop: '2px' }}>2</div>
              </th>
              <th style={{ width: '9.3%', borderRight: '1px solid #000000', padding: '6px 2px', verticalAlign: 'bottom' }}>
                <CsmRatingFace level={1} />
                <div style={{ fontWeight: 'normal', lineHeight: '1.15' }}>Strongly<br />Disagree</div>
                <div style={{ fontWeight: 'bold', marginTop: '2px' }}>1</div>
              </th>
              <th style={{ width: '9.3%', padding: '6px 2px', verticalAlign: 'bottom' }}>
                <div style={{ fontWeight: 'normal', lineHeight: '1.2' }}>N/A<br />Not<br />Applicable</div>
                <div style={{ fontWeight: 'bold', marginTop: '2px' }}>0</div>
              </th>
            </tr>
          </thead>
          <tbody>
            {sqds.map((q) => {
              const score = getScore(q.id);
              return (
                <tr key={q.id} style={{ borderBottom: '1px solid #000000' }}>
                  <td style={{ borderRight: '1px solid #000000', padding: '3.5px 6px', textAlign: 'left', lineHeight: '1.2' }}>
                    <strong>{q.id.toUpperCase()}.</strong> {q.text}
                  </td>
                  <td style={{ borderRight: '1px solid #000000', padding: '2px', fontWeight: 'bold', fontSize: '12px' }}>
                    {score === 5 ? '✓' : ''}
                  </td>
                  <td style={{ borderRight: '1px solid #000000', padding: '2px', fontWeight: 'bold', fontSize: '12px' }}>
                    {score === 4 ? '✓' : ''}
                  </td>
                  <td style={{ borderRight: '1px solid #000000', padding: '2px', fontWeight: 'bold', fontSize: '12px' }}>
                    {score === 3 ? '✓' : ''}
                  </td>
                  <td style={{ borderRight: '1px solid #000000', padding: '2px', fontWeight: 'bold', fontSize: '12px' }}>
                    {score === 2 ? '✓' : ''}
                  </td>
                  <td style={{ borderRight: '1px solid #000000', padding: '2px', fontWeight: 'bold', fontSize: '12px' }}>
                    {score === 1 ? '✓' : ''}
                  </td>
                  <td style={{ padding: '2px', fontWeight: 'bold', fontSize: '12px' }}>
                    {score === 0 ? '✓' : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 8. Suggestions & Contact (two full-width lines matching official paper form) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', rowGap: '6px', fontSize: '9.5px', marginBottom: '10px' }}>
        <div>
          <div>{cfg.suggestionsPrompt || 'Suggestions on how we can further improve our services (optional):'}</div>
          <div style={{ borderBottom: '1px solid #000', minHeight: '16px', padding: '2px 4px', marginTop: '2px' }}>
            {ev.suggestions || ev.comments || ''}
          </div>
          <div style={{ borderBottom: '1px solid #000', minHeight: '14px', marginTop: '4px' }} />
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>Email address (optional):</span>
          <span style={{ borderBottom: '1px solid #000', flex: 1, minHeight: '14px', padding: '0 6px', fontWeight: 'bold' }}>
            {ev.email || req.requesterEmail || ''}
          </span>
        </div>
      </div>

      {/* 9. Closing */}
      <div style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '10.5px', letterSpacing: '0.06em', marginTop: '8px' }}>
        {cfg.footerClosing || 'THANK YOU!'}
      </div>
    </div>
  );
};

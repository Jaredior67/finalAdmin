import React from 'react';

import isatuLogo from '../../assets/isatu-logo.png';
import { PDAS_HEAD_NAME, CAMPUS_ADMIN_NAME, APPROVER_TITLE, approvalStamp, formatGovTimestamp, formatDateMDY } from '../../utils/approvalSignatures';
import { useData, DEFAULT_FORM_TEMPLATE_CONFIG } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';

const SquareCheck = ({ checked = false }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '9.5px',
      height: '9.5px',
      border: '1px solid #000',
      fontSize: '8px',
      fontWeight: 'bold',
      lineHeight: 1,
      flexShrink: 0,
      background: '#fff',
      color: '#000',
      marginTop: '1px'
    }}
  >
    {checked ? '✓' : '\u00A0'}
  </span>
);

const BracketCheck = ({ checked = false }) => (
  <span style={{ fontFamily: 'inherit', whiteSpace: 'pre' }}>
    [{checked ? '✓' : ' '}]
  </span>
);

const TRADE_ROWS = [
  [
    {
      key: 'drawingDesign',
      label: '1.   DRAWING/DESIGN',
      options: ['Floor Plans', 'Detailed Drawings', 'Perspective', 'Specifications', 'List of Materials', 'Other Services']
    },
    {
      key: 'physicalStructures',
      label: '2.   PHYSICAL STRUCTURES',
      options: ['New Structure', 'Rehabilitation/Repair', 'Renovation', 'Other Services'],
      hasRenovationSub: true
    }
  ],
  [
    {
      key: 'electrical',
      label: '3.   ELECTRICAL',
      options: ['New Installation', 'Repair', 'Rehabilitation', 'Other Services']
    },
    {
      key: 'mechanical',
      label: '4.   MECHANICAL',
      options: ['New Installation', 'Repair', 'Rehabilitation', 'Other Services']
    }
  ],
  [
    {
      key: 'waterSanitary',
      label: '5.   WATER/SANITARY',
      options: ['New Installation', 'Repair', 'Rehabilitation', 'Other Services']
    },
    {
      key: 'airConditioning',
      label: '6.   AIR CONDITIONING',
      options: ['New Installation', 'Repair', 'Rehabilitation', 'Other Services']
    }
  ]
];

// Official Print-safe QF-PDAS-DC-01 sheet.
// Matches the official university paper form (ISAT U Dumangas Campus).
export const JobRequestPrintSheet = ({ req, customConfig = null }) => {
  const { formTemplateConfig, users } = useData() || {};
  const { currentUser } = useAuth() || {};
  const isPersistedRequest = Boolean(req?.id || req?.id_raw || req?.ticket_no || req?.controlNo);
  const tpl = customConfig || req?.formTemplateSnapshot || (isPersistedRequest ? DEFAULT_FORM_TEMPLATE_CONFIG : formTemplateConfig) || DEFAULT_FORM_TEMPLATE_CONFIG;
  const activePdasAdmin = (Array.isArray(users) ? users : []).find(
    (u) => String(u?.role || '').toLowerCase() === 'admin' && String(u?.status || 'active').toLowerCase() === 'active'
  );
  const livePdasHeadName =
    (String(currentUser?.role || '').toLowerCase() === 'admin' && currentUser?.name && !/^system\s+administrator$/i.test(currentUser.name.trim()) ? currentUser.name.trim() : '') ||
    (activePdasAdmin?.name && !/^system\s+administrator$/i.test(activePdasAdmin.name.trim()) ? activePdasAdmin.name.trim() : '') ||
    PDAS_HEAD_NAME;
  const tracking = req?.controlNo || req?.ticket_no || req?.id || '';

  if (!req) return null;
  const scope = req.scopeOfWorks || {};
  const actionTaken = req.actionTaken || {};
  const finalAction = req.finalAction || {};

  /* Approval stamps — only rendered when the database recorded an actual approval. */
  const pdasStamp = approvalStamp(actionTaken.pdasHeadName, req.pdasHeadName);
  const pdasApproved = Boolean(req.adminApproved);
  const approverStamp = approvalStamp(finalAction.approverName, req.approverName);
  const approverApproved = Boolean(req.campusAdminApproved);

  // Immediate supervisor display name & electronic approval resolution
  const resolveSupervisorName = (sup, fallback) => {
    if (!sup) return '';
    const clean = String(sup).trim();
    if (clean.includes('@')) {
      if (/campusadmin|admin/i.test(clean)) {
        return fallback || 'Dr. Ramil G. Lumauag';
      }
      return fallback || clean.split('@')[0];
    }
    return clean;
  };
  const supervisorDisplay = resolveSupervisorName(req.immediateSupervisor, req.requestedBy);
  const isSupervisorElectronicallyApproved = Boolean(
    req.supervisorApproved ||
    (req.campusAdminApproved && ['Approved', 'Ongoing', 'Completed', 'On Hold'].includes(req.status) &&
      (req.immediateSupervisor === req.requestedBy || /campusadmin|lumauag/i.test(req.immediateSupervisor || '') || /campusadmin|lumauag/i.test(req.requestedBy || '')))
  );
  const supervisorApprovalDate = req.supervisorApprovedAt || req.campusAdminApprovedAt || req.requesterApprovedAt;

  const hasOpt = (key, opt) => {
    const sec = scope[key];
    if (sec?.options && Array.isArray(sec.options) && sec.options.length > 0) {
      if (sec.options.some(o => String(o).trim().toLowerCase() === String(opt).trim().toLowerCase())) {
        return true;
      }
    }

    const cat = String(req.category || '').toLowerCase();
    const titleDesc = `${String(req.title || '')} ${String(req.description || '')} ${String(req.notes || '')}`.toLowerCase();

    const isKeyTrade =
      (key === 'electrical' && (cat.includes('elect') || titleDesc.includes('elect') || titleDesc.includes('wire') || titleDesc.includes('wiring') || titleDesc.includes('outlet') || titleDesc.includes('light') || titleDesc.includes('breaker') || titleDesc.includes('spark') || titleDesc.includes('switch') || titleDesc.includes('power') || titleDesc.includes('circuit'))) ||
      (key === 'airConditioning' && (cat.includes('air') || cat.includes('ac') || cat.includes('cooling') || titleDesc.includes('aircon') || titleDesc.includes('ac ') || titleDesc.includes('inverter') || titleDesc.includes('cooling') || titleDesc.includes('hvac'))) ||
      (key === 'mechanical' && (cat.includes('mech') || titleDesc.includes('engine') || titleDesc.includes('machine') || titleDesc.includes('pump') || titleDesc.includes('motor') || titleDesc.includes('generator'))) ||
      (key === 'waterSanitary' && (cat.includes('water') || cat.includes('plumb') || cat.includes('sanitary') || titleDesc.includes('pipe') || titleDesc.includes('faucet') || titleDesc.includes('leak') || titleDesc.includes('drain') || titleDesc.includes('toilet') || titleDesc.includes('sink') || titleDesc.includes('clog'))) ||
      (key === 'physicalStructures' && (cat.includes('phys') || cat.includes('struct') || cat.includes('carpentr') || titleDesc.includes('door') || titleDesc.includes('window') || titleDesc.includes('roof') || titleDesc.includes('ceiling') || titleDesc.includes('wall') || titleDesc.includes('tile') || titleDesc.includes('desk') || titleDesc.includes('chair') || titleDesc.includes('floor') || titleDesc.includes('masonry'))) ||
      (key === 'drawingDesign' && (cat.includes('draw') || cat.includes('design') || cat.includes('plan') || titleDesc.includes('blueprint') || titleDesc.includes('cad') || titleDesc.includes('drawing')));

    if (isKeyTrade) {
      if (sec?.options && Array.isArray(sec.options) && sec.options.length > 0) {
        return sec.options.some(o => String(o).trim().toLowerCase() === String(opt).trim().toLowerCase());
      }
      const isInstallation = /install|new /i.test(titleDesc);
      const isRehab = /rehab|renovat/i.test(titleDesc);

      if (opt === 'Repair' || opt === 'Rehabilitation/Repair') {
        return !isInstallation || /repair|fix|broken|defective|damaged|troubleshoot|spark|leak|burnt|replace/i.test(titleDesc);
      }
      if (opt === 'New Installation' || opt === 'New Structure') {
        return isInstallation;
      }
      if (opt === 'Rehabilitation' || opt === 'Renovation') {
        return isRehab;
      }
      if (opt === 'Floor Plans' || opt === 'Perspective') {
        return key === 'drawingDesign';
      }
    }
    return false;
  };

  const descOf = (key) => {
    if (scope[key]?.description) return scope[key].description;
    const cat = String(req.category || '').toLowerCase();
    const titleDesc = `${String(req.title || '')} ${String(req.description || '')}`.toLowerCase();
    const matchesTrade =
      (key === 'electrical' && (cat.includes('elect') || titleDesc.includes('elect') || titleDesc.includes('wire') || titleDesc.includes('outlet') || titleDesc.includes('light') || titleDesc.includes('spark'))) ||
      (key === 'airConditioning' && (cat.includes('air') || cat.includes('ac') || titleDesc.includes('aircon') || titleDesc.includes('cooling'))) ||
      (key === 'mechanical' && (cat.includes('mech') || titleDesc.includes('engine') || titleDesc.includes('machine') || titleDesc.includes('pump') || titleDesc.includes('motor'))) ||
      (key === 'waterSanitary' && (cat.includes('water') || cat.includes('plumb') || titleDesc.includes('pipe') || titleDesc.includes('faucet') || titleDesc.includes('leak'))) ||
      (key === 'physicalStructures' && (cat.includes('phys') || cat.includes('struct') || titleDesc.includes('door') || titleDesc.includes('roof') || titleDesc.includes('wall') || titleDesc.includes('window'))) ||
      (key === 'drawingDesign' && (cat.includes('draw') || cat.includes('design')));
    return matchesTrade ? (req.description || '') : '';
  };

  const compliedOf = (key) => {
    if (scope[key]?.dateComplied) return scope[key].dateComplied;
    if (req.status === 'Completed' && descOf(key)) {
      return (req.completed_at || req.completedAt || req.date || '').slice(0, 10);
    }
    return '';
  };

  const fontFamily = tpl.fontFamily === 'serif'
    ? '"Times New Roman", Times, serif'
    : 'Arial, Helvetica, sans-serif';

  const departmentValue = String(tpl.department || 'PDAS').replace(/^Department:\s*/i, '').trim() || 'PDAS';
  const trackingLabel = tpl.trackingLabel || 'Tracking Number:';
  const clientNameLabel = tpl.clientNameLabel || 'Name of Client:';
  const clientOfficeLabel = tpl.clientOfficeLabel || 'Office of Client:';
  const supervisorLabel = tpl.supervisorLabel || 'Immediate Supervisor:';
  const dateLabel = tpl.dateLabel || 'Date of Request:';

  const actionRemarksText = (req.materialsUsed || req.materials_used)
    ? `Materials Used: ${req.materialsUsed || req.materials_used}${(actionTaken.returnedToClient?.remarks || req.notes || req.technicianNotes) ? ` | Work Notes: ${req.technicianNotes || actionTaken.returnedToClient?.remarks || req.notes}` : ''}`
    : (actionTaken.returnedToClient?.remarks || req.notes || req.technicianNotes || '');

  const returnedReason = String(actionTaken.returnedToClient?.reason || '').toLowerCase();
  const isReturnCannotDo = Boolean(returnedReason.includes('cannot') || returnedReason.includes('can not'));
  const isReturnPr = Boolean(returnedReason.includes('purchase') || returnedReason.includes('pr') || req.replacementFlag?.isFlagged);
  const isReturnJr = Boolean(returnedReason.includes('job request') || returnedReason.includes('jr'));

  const gsmChecked = Boolean(
    actionTaken.endorsedGSMHead?.checked ||
    req.assignedTo ||
    req.assignedToId ||
    req.assigned_to ||
    ['Ongoing', 'Completed'].includes(req.status)
  );
  const returnedChecked = Boolean(actionTaken.returnedToClient?.checked || req.status === 'Returned');

  const lineSpanStyle = {
    flex: 1,
    borderBottom: '1px solid #000',
    minHeight: '13px',
    padding: '0 4px',
    fontSize: '9.5px',
    lineHeight: 1.25
  };

  const renderTradeCell = (sec) => {
    const desc = descOf(sec.key);
    const otherText = scope[sec.key]?.otherServicesText || '';
    const partialChecked = hasOpt(sec.key, 'Partial');
    const fullChecked = hasOpt(sec.key, 'Full');

    return (
      <td
        key={sec.key}
        style={{
          width: '50%',
          borderRight: sec.key === 'drawingDesign' || sec.key === 'electrical' || sec.key === 'waterSanitary' ? '1px solid #000' : 'none',
          padding: '3px 7px 4px',
          verticalAlign: 'top',
          fontSize: '9.5px',
          lineHeight: 1.25
        }}
      >
        <div style={{ fontWeight: 'bold', marginBottom: '2px', textTransform: 'uppercase' }}>{sec.label}</div>
        <div style={{ paddingLeft: '32px' }}>
          {sec.options.map((opt) => {
            const checked = hasOpt(sec.key, opt);
            const isOther = opt === 'Other Services';
            const isRenovation = sec.hasRenovationSub && opt === 'Renovation';
            return (
              <div key={opt} style={{ marginBottom: '1px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <SquareCheck checked={checked} />
                  <span>{opt}</span>
                  {isOther && (
                    <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '11px', maxWidth: '140px', padding: '0 3px', fontSize: '9px' }}>
                      {otherText}
                    </span>
                  )}
                </div>
                {isRenovation && (
                  <div style={{ paddingLeft: '18px', marginTop: '1px' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px', marginBottom: '1px' }}>
                      <span style={{ minWidth: '34px' }}>Partial</span>
                      <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '11px', maxWidth: '135px', padding: '0 3px', fontSize: '9px' }}>
                        {partialChecked ? '✓' : ''}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                      <span style={{ minWidth: '34px' }}>Full</span>
                      <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '11px', maxWidth: '135px', padding: '0 3px', fontSize: '9px' }}>
                        {fullChecked ? '✓' : ''}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div style={{ marginTop: '3px' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
            <span style={{ whiteSpace: 'nowrap' }}>Description of Work:</span>
            <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '12px', padding: '0 3px', fontSize: '9px' }}>
              {desc}
            </span>
          </div>
          {!desc && (
            <>
              <div style={{ borderBottom: '1px solid #000', height: '12px' }} />
              <div style={{ borderBottom: '1px solid #000', height: '12px' }} />
            </>
          )}
        </div>
      </td>
    );
  };

  return (
    <div
      className="jr-print-sheet"
      style={{
        background: '#ffffff',
        color: '#000000',
        fontFamily,
        width: '100%',
        maxWidth: '780px',
        margin: '0 auto',
        border: 'none',
        padding: '10px 14px',
        boxSizing: 'border-box',
        fontSize: '9.5px',
        lineHeight: 1.25,
        overflowWrap: 'anywhere',
        wordBreak: 'break-word'
      }}
    >
      {/* 1. Header Box */}
      <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #000', tableLayout: 'fixed', marginBottom: '7px' }}>
        <tbody>
          <tr>
            <td style={{ width: '74px', borderRight: '1px solid #000', padding: '4px', textAlign: 'center', verticalAlign: 'middle' }}>
              <img
                src={tpl.customLogoUrl || isatuLogo}
                alt="ISAT U Logo"
                style={{
                  width: `${tpl.logoWidth || 52}px`,
                  height: `${tpl.logoWidth || 52}px`,
                  objectFit: 'contain',
                  transform: tpl.logoOffsetX || tpl.logoOffsetY ? `translate(${tpl.logoOffsetX || 0}px, ${tpl.logoOffsetY || 0}px)` : 'none'
                }}
                onError={(e) => { e.target.style.display = 'none'; }}
              />
            </td>
            <td style={{ borderRight: '1px solid #000', padding: 0, textAlign: 'center', verticalAlign: 'middle' }}>
              <div style={{ padding: '4px 8px' }}>
                <div style={{ fontSize: '8.5px' }}>{tpl.republicLine || 'Republic of the Philippines'}</div>
                <div style={{ fontSize: '10.5px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.01em' }}>
                  {tpl.institutionName || 'ILOILO SCIENCE AND TECHNOLOGY UNIVERSITY'}
                </div>
                <div style={{ fontSize: '9.5px', fontWeight: 'bold', textTransform: 'uppercase' }}>
                  {tpl.campusName || 'DUMANGAS CAMPUS'}
                </div>
                <div style={{ fontSize: '8.5px' }}>{tpl.campusAddress || 'P.D. Monfort South, Dumangas, Iloilo'}</div>
              </div>
              <div style={{ borderTop: '1px solid #000', padding: '4px 8px', fontSize: '10.5px', fontWeight: 'bold', textTransform: 'uppercase' }}>
                {tpl.documentTitle || 'JOB REQUEST FOR REPAIR, MAINTENANCE AND CONSTRUCTION'}
              </div>
            </td>
            <td style={{ width: '210px', padding: 0, verticalAlign: 'top' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8.5px', tableLayout: 'fixed' }}>
                <tbody>
                  <tr style={{ borderBottom: '1px solid #000' }}>
                    <td style={{ width: '92px', padding: '4px 6px', borderRight: '1px solid #000' }}>Department</td>
                    <td style={{ padding: '4px 6px', fontWeight: 'bold' }}>{departmentValue}</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #000' }}>
                    <td style={{ padding: '4px 6px', borderRight: '1px solid #000' }}>Document Code</td>
                    <td style={{ padding: '4px 6px', fontWeight: 'bold' }}>{tpl.documentCode || 'QF-PDAS-DC-01'}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '4px 6px', borderRight: '1px solid #000', lineHeight: 1.3 }}>
                      <div>Revision Number</div>
                      <div>Effective Date</div>
                    </td>
                    <td style={{ padding: '4px 6px', lineHeight: 1.3 }}>
                      <div>{tpl.revisionNo || '00'}</div>
                      <div>{tpl.effectiveDate || 'February 3, 2025'}</div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>

      {/* 2. Meta Requester & Signature Fields */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', columnGap: '26px', rowGap: '3px', marginBottom: '7px', fontSize: '9.5px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>{trackingLabel}</span>
          <span style={{ ...lineSpanStyle, fontWeight: tracking ? 'bold' : 'normal' }}>{tracking}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>{dateLabel}</span>
          <span style={lineSpanStyle}>{req.date ? formatDateMDY(req.date) : ''}</span>
        </div>

        <div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
            <span style={{ whiteSpace: 'nowrap' }}>{clientNameLabel}</span>
            <span style={lineSpanStyle}>{req.requestedBy || ''}</span>
          </div>
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
            <span style={{ whiteSpace: 'nowrap' }}>Signature:</span>
            <span style={lineSpanStyle}>
              {req.requesterApproved ? (
                <span style={{ color: '#1e40af', fontWeight: '600', fontSize: '8.5px' }}>
                  ✓ Electronically signed{req.requesterApprovedAt ? ` (${formatGovTimestamp(req.requesterApprovedAt)})` : ''}
                </span>
              ) : ''}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
          <span style={{ whiteSpace: 'nowrap' }}>{clientOfficeLabel}</span>
          <span style={lineSpanStyle}>{req.location || req.department || req.office || ''}</span>
        </div>
        <div />

        <div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
            <span style={{ whiteSpace: 'nowrap' }}>{supervisorLabel}</span>
            <span style={lineSpanStyle}>{supervisorDisplay}</span>
          </div>
        </div>
        <div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
            <span style={{ whiteSpace: 'nowrap' }}>Signature:</span>
            <span style={lineSpanStyle}>
              {isSupervisorElectronicallyApproved ? (
                <span style={{ color: '#1e40af', fontWeight: '600', fontSize: '8.5px' }}>
                  ✓ Electronically signed{supervisorApprovalDate ? ` (${formatGovTimestamp(supervisorApprovalDate)})` : ''}
                </span>
              ) : ''}
            </span>
          </div>
        </div>
      </div>

      {/* 3. AREAS/SCOPE OF WORKS Header */}
      <div style={{
        border: '1px solid #000',
        borderBottom: 'none',
        background: '#ffffff',
        textAlign: 'center',
        fontWeight: 'bold',
        fontSize: '10px',
        padding: '2px 0',
        letterSpacing: '0.02em'
      }}>
        AREAS/SCOPE OF WORKS
      </div>

      {/* 4. 2-Column Scope of Works Table */}
      <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #000', marginBottom: '7px', tableLayout: 'fixed' }}>
        <tbody>
          {TRADE_ROWS.map(([leftSec, rightSec], idx) => (
            <React.Fragment key={leftSec.key}>
              <tr style={{ borderTop: idx > 0 ? '1px solid #000' : 'none' }}>
                {renderTradeCell(leftSec)}
                {renderTradeCell(rightSec)}
              </tr>
              <tr style={{ borderTop: '1px solid #000' }}>
                <td style={{ borderRight: '1px solid #000', padding: '2px 7px', fontSize: '9.5px' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                    <span style={{ whiteSpace: 'nowrap' }}>Date Complied:</span>
                    <span style={{ flex: 1, fontSize: '9px' }}>{compliedOf(leftSec.key)}</span>
                  </div>
                </td>
                <td style={{ padding: '2px 7px', fontSize: '9.5px' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                    <span style={{ whiteSpace: 'nowrap' }}>Date Complied:</span>
                    <span style={{ flex: 1, fontSize: '9px' }}>{compliedOf(rightSec.key)}</span>
                  </div>
                </td>
              </tr>
            </React.Fragment>
          ))}
        </tbody>
      </table>

      {/* 5. ACTION TAKEN Section (no outer border box, matching paper form) */}
      <div style={{ fontSize: '9.5px', marginBottom: '8px' }}>
        <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>ACTION TAKEN:</div>

        {/* Row 1: Endorsed to Design Team */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 185px 78px', columnGap: '10px', alignItems: 'start', marginBottom: '4px' }}>
          <div style={{ paddingLeft: '24px' }}>
            <div>
              <BracketCheck checked={Boolean(actionTaken.endorsedDesignTeam?.checked)} /> Endorsed to Design Team for preparations of:
            </div>
            <div style={{ paddingLeft: '26px', marginTop: '1px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SquareCheck checked={Boolean(actionTaken.endorsedDesignTeam?.detailedPlan)} />
                <span>Detailed Plan</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SquareCheck checked={Boolean(actionTaken.endorsedDesignTeam?.powBoq)} />
                <span>Program of Works and Bill of Quantities</span>
              </div>
            </div>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
              <span style={{ whiteSpace: 'nowrap' }}>Received by:</span>
              <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '12px', fontSize: '9px', padding: '0 2px' }}>
                {actionTaken.endorsedDesignTeam?.receivedBy || ''}
              </span>
            </div>
            <div style={{ textAlign: 'center', fontSize: '8.5px', paddingLeft: '54px', marginTop: '1px' }}>Name and Signature</div>
          </div>
          <div>
            <div style={{ borderBottom: '1px solid #000', minHeight: '12px', textAlign: 'center', fontSize: '9px' }}>
              {actionTaken.endorsedDesignTeam?.date ? formatDateMDY(actionTaken.endorsedDesignTeam.date) : ''}
            </div>
            <div style={{ textAlign: 'center', fontSize: '8.5px', marginTop: '1px' }}>Date</div>
          </div>
        </div>

        {/* Row 2: Endorsed to GSM Head */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 185px 78px', columnGap: '10px', alignItems: 'start', marginBottom: '4px' }}>
          <div style={{ paddingLeft: '24px' }}>
            <BracketCheck checked={gsmChecked} /> Endorsed to GSM Head for issuance of
            <div style={{ paddingLeft: '18px' }}>Work Order</div>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
              <span style={{ whiteSpace: 'nowrap' }}>Received by:</span>
              <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '12px', fontSize: '9px', padding: '0 2px' }}>
                {actionTaken.endorsedGSMHead?.receivedBy || req.assignedTo || ''}
              </span>
            </div>
            <div style={{ textAlign: 'center', fontSize: '8.5px', paddingLeft: '54px', marginTop: '1px' }}>Name and Signature</div>
          </div>
          <div>
            <div style={{ borderBottom: '1px solid #000', minHeight: '12px', textAlign: 'center', fontSize: '9px' }}>
              {actionTaken.endorsedGSMHead?.date ? formatDateMDY(actionTaken.endorsedGSMHead.date) : (gsmChecked && req.date ? formatDateMDY(req.date) : '')}
            </div>
            <div style={{ textAlign: 'center', fontSize: '8.5px', marginTop: '1px' }}>Date</div>
          </div>
        </div>

        {/* Row 3: Returned to Client */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 185px 78px', columnGap: '10px', alignItems: 'start', marginBottom: '4px' }}>
          <div style={{ paddingLeft: '24px' }}>
            <div>
              <BracketCheck checked={returnedChecked} /> Returned to Client &nbsp;for:
            </div>
            <div style={{ paddingLeft: '26px', marginTop: '1px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SquareCheck checked={isReturnCannotDo} />
                <span>Request can not be done as per remarks</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SquareCheck checked={isReturnPr} />
                <span>Preparation of Purchase Request (PR) for materials needed</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <SquareCheck checked={isReturnJr} />
                <span>Preparation of Job Request (JR) for procurement</span>
              </div>
            </div>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
              <span style={{ whiteSpace: 'nowrap' }}>Received by:</span>
              <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '12px', fontSize: '9px', padding: '0 2px' }}>
                {actionTaken.returnedToClient?.receivedBy || ''}
              </span>
            </div>
            <div style={{ textAlign: 'center', fontSize: '8.5px', paddingLeft: '54px', marginTop: '1px' }}>Name and Signature</div>
          </div>
          <div>
            <div style={{ borderBottom: '1px solid #000', minHeight: '12px', textAlign: 'center', fontSize: '9px' }}>
              {actionTaken.returnedToClient?.date ? formatDateMDY(actionTaken.returnedToClient.date) : ''}
            </div>
            <div style={{ textAlign: 'center', fontSize: '8.5px', marginTop: '1px' }}>Date</div>
          </div>
        </div>

        {/* Remarks */}
        <div style={{ marginTop: '4px', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
            <span style={{ whiteSpace: 'nowrap' }}>Remarks:</span>
            <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '12px', fontSize: '9px', padding: '0 3px' }}>
              {actionRemarksText}
            </span>
          </div>
          <div style={{ borderBottom: '1px solid #000', height: '13px' }} />
        </div>

        {/* Centered PDAS Head Signature */}
        <div style={{ textAlign: 'center', marginTop: '10px' }}>
          {pdasApproved && pdasStamp && (
            <div style={{ color: '#1e40af', fontWeight: '600', fontSize: '8.5px', marginBottom: '2px' }}>
              ✓ Electronically signed{req.adminApprovedAt ? ` on ${formatGovTimestamp(req.adminApprovedAt)}` : ''}
            </div>
          )}
          <div style={{ fontWeight: 'bold', fontSize: '10px', letterSpacing: '0.01em', textTransform: 'uppercase' }}>{livePdasHeadName}</div>
          <div style={{ borderTop: '1px solid #000', width: '270px', margin: '1px auto 2px' }} />
          <div style={{ fontSize: '9px' }}>Head, PDAS</div>
          <div style={{ fontSize: '9px' }}>Director, Planning Development and Auxiliary Services</div>
        </div>
      </div>

      {/* 6. FINAL ACTION Section (no outer border box, left-aligned Campus Administrator) */}
      <div style={{ fontSize: '9.5px', marginTop: '10px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '0.95fr 1.05fr', columnGap: '18px', alignItems: 'start' }}>
          <div>
            <div style={{ fontWeight: 'bold' }}>FINAL ACTION:</div>
            <div style={{ paddingLeft: '28px', marginTop: '2px', display: 'flex', gap: '28px' }}>
              <span>
                <BracketCheck checked={finalAction.status === 'Approved' || ['Approved', 'Ongoing', 'Completed'].includes(req.status)} /> Approved
              </span>
              <span>
                <BracketCheck checked={finalAction.status === 'Disapproved' || req.status === 'Rejected' || req.status === 'Returned'} /> Disapproved
              </span>
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
              <span style={{ whiteSpace: 'nowrap' }}>Remarks:</span>
              <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '12px', fontSize: '9px', padding: '0 3px' }}>
                {finalAction.remarks || ''}
              </span>
            </div>
            <div style={{ borderBottom: '1px solid #000', height: '13px' }} />
          </div>
        </div>

        {/* Left-aligned Campus Administrator */}
        <div style={{ textAlign: 'left', marginTop: '14px' }}>
          {approverApproved && approverStamp && (
            <div style={{ color: '#1e40af', fontWeight: '600', fontSize: '8.5px', marginBottom: '2px' }}>
              ✓ Electronically approved{req.campusAdminApprovedAt ? ` on ${formatGovTimestamp(req.campusAdminApprovedAt)}` : ''}
            </div>
          )}
          <div style={{ display: 'inline-block', fontWeight: 'bold', fontSize: '10px', borderBottom: '1px solid #000', paddingBottom: '1px', paddingRight: '6px' }}>
            {CAMPUS_ADMIN_NAME}
          </div>
          <div style={{ fontSize: '9px', marginTop: '1px' }}>{tpl.approverTitle || APPROVER_TITLE}</div>
        </div>

        <div style={{ fontSize: '8.5px', textAlign: 'left', marginTop: '10px' }}>
          {tpl.copyDistribution || 'Copy distribution: 1 – PDAS, 1 – GSM, 1 – Client'}
        </div>
      </div>
    </div>
  );
};

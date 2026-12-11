import React, { useState, useRef, useEffect, useContext, createContext } from 'react';
import { printElement } from '../../utils/print';
import { PrintActionControls } from './PrintActionControls';
import { CsmRatingFace } from './CsmRatingFace';
import {
  FileText,
  Save,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
  Image as ImageIcon,
  Check,
  SlidersHorizontal,
  Eye
} from 'lucide-react';
import { useData } from '../../context/DataContext';
import { ConfirmDialog } from './ConfirmDialog';
import isatuLogo from '../../assets/isatu-logo.png';
import { PDAS_HEAD_NAME, CAMPUS_ADMIN_NAME, PDAS_HEAD_TITLE, APPROVER_TITLE } from '../../utils/approvalSignatures';

const CanvasEditContext = createContext({ currentDraft: {}, updateField: () => {} });

const SQD_ITEMS = [
  ['sqd0', 'SQD0', 'I am satisfied with the service that I availed.'],
  ['sqd1', 'SQD1', 'I spent a reasonable amount of time for my transaction.'],
  ['sqd2', 'SQD2', "The office followed the transaction's requirements and steps based on the information provided."],
  ['sqd3', 'SQD3', 'The steps (including payment) I needed to do for my transaction were easy and simple.'],
  ['sqd4', 'SQD4', 'I easily found information about my transaction from the office or its website.'],
  ['sqd5', 'SQD5', 'I paid a reasonable amount of fees for my transaction.'],
  ['sqd6', 'SQD6', 'I feel the office was fair to everyone, or "walang palakasan", during my transaction.'],
  ['sqd7', 'SQD7', 'I was treated courteously by the staff, and (if asked for help) the staff was helpful.'],
  ['sqd8', 'SQD8', 'I got what I needed from the government office, or (if denied) denial of request was sufficiently explained to me.']
];

// Inline editable cell/text helper extracted to module scope so inputs never remount on render
const EditableText = ({ tag = 'span', fieldKey, fallback = '', style = {}, className = '' }) => {
  const { currentDraft, updateField } = useContext(CanvasEditContext);
  const Tag = tag;
  const content = currentDraft[fieldKey] !== undefined ? currentDraft[fieldKey] : fallback;

  return (
    <Tag
      contentEditable
      suppressContentEditableWarning
      className={`live-editable-word ${className}`}
      style={{
        outline: 'none',
        cursor: 'text',
        minWidth: '20px',
        display: style.display || 'inline-block',
        transition: 'background-color 0.15s ease, outline-color 0.15s ease',
        ...style
      }}
      onBlur={(e) => {
        const text = e.currentTarget.innerText.trim();
        updateField(fieldKey, text);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && tag !== 'div' && tag !== 'p') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      title="Click to edit text"
    >
      {content}
    </Tag>
  );
};

/**
 * Form Template Editor
 * Allows in-place visual editing and structured form-field editing for both the
 * Job Request Form (QF-PDAS-DC-01) and Client Satisfaction Measurement (QF-HRM-15).
 */
export const LiveDocumentCanvasEditor = ({ isOpen, onClose, initialForm = 'job-request' }) => {
  const {
    formTemplateConfig,
    updateFormTemplateConfig,
    resetFormTemplateConfig,
    csmTemplateConfig,
    updateCsmTemplateConfig,
    resetCsmTemplateConfig
  } = useData();

  const [activeForm, setActiveForm] = useState(initialForm); // 'job-request' | 'csm'
  const [viewMode, setViewMode] = useState(() => (
    typeof window !== 'undefined' && window.innerWidth <= 768 ? 'fields' : 'sheet'
  )); // 'sheet' | 'fields'
  const [zoom, setZoom] = useState(100);
  const [saveToast, setSaveToast] = useState('');
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [isCloseConfirmOpen, setIsCloseConfirmOpen] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isDraggingLogo, setIsDraggingLogo] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, initialX: 0, initialY: 0 });
  const sheetRef = useRef(null);

  // Job Request live draft state
  const [jobDraft, setJobDraft] = useState({ ...formTemplateConfig });

  // CSM live draft state
  const [csmDraft, setCsmDraft] = useState({ ...csmTemplateConfig });

  // Sync draft when opened or config updates
  useEffect(() => {
    if (isOpen) {
      setJobDraft({
        ...formTemplateConfig,
        logoWidth: formTemplateConfig.logoWidth || 54,
        logoOffsetX: formTemplateConfig.logoOffsetX || 0,
        logoOffsetY: formTemplateConfig.logoOffsetY || 0,
        logoAlign: formTemplateConfig.logoAlign || 'left'
      });
      setCsmDraft({
        ...csmTemplateConfig,
        logoWidth: csmTemplateConfig.logoWidth || 54,
        logoOffsetX: csmTemplateConfig.logoOffsetX || 0,
        logoOffsetY: csmTemplateConfig.logoOffsetY || 0,
        logoAlign: csmTemplateConfig.logoAlign || 'left'
      });
      setHasUnsavedChanges(false);
      setIsCloseConfirmOpen(false);
    }
  }, [isOpen, formTemplateConfig, csmTemplateConfig]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (isResetConfirmOpen) {
        setIsResetConfirmOpen(false);
        return;
      }
      if (isCloseConfirmOpen) {
        setIsCloseConfirmOpen(false);
        return;
      }
      if (hasUnsavedChanges) {
        setIsCloseConfirmOpen(true);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, hasUnsavedChanges, isResetConfirmOpen, isCloseConfirmOpen, onClose]);

  if (!isOpen) return null;

  const handleRequestClose = () => {
    if (hasUnsavedChanges) {
      setIsCloseConfirmOpen(true);
    } else {
      onClose();
    }
  };

  const currentDraft = activeForm === 'job-request' ? jobDraft : csmDraft;
  const setCurrentDraft = (updater) => {
    if (activeForm === 'job-request') {
      setJobDraft(updater);
    } else {
      setCsmDraft(updater);
    }
  };

  const updateField = (key, value) => {
    setHasUnsavedChanges(true);
    setCurrentDraft(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    if (activeForm === 'job-request') {
      updateFormTemplateConfig(jobDraft);
      setSaveToast('Job Request template saved.');
    } else {
      updateCsmTemplateConfig(csmDraft);
      setSaveToast('Client Satisfaction template saved.');
    }
    setHasUnsavedChanges(false);
    setTimeout(() => setSaveToast(''), 3500);
  };

  const handleReset = () => {
    setIsResetConfirmOpen(true);
  };

  const confirmResetLayout = () => {
    if (activeForm === 'job-request') {
      const def = resetFormTemplateConfig();
      setJobDraft({ ...def, logoWidth: 54, logoOffsetX: 0, logoOffsetY: 0, logoAlign: 'left' });
      setSaveToast('Job Request template reset to defaults.');
    } else {
      const def = resetCsmTemplateConfig();
      setCsmDraft({ ...def, logoWidth: 54, logoOffsetX: 0, logoOffsetY: 0, logoAlign: 'left' });
      setSaveToast('Client Satisfaction template reset to defaults.');
    }
    setHasUnsavedChanges(false);
    setIsResetConfirmOpen(false);
    setTimeout(() => setSaveToast(''), 3500);
  };

  const handleFitZoom = () => {
    if (typeof window === 'undefined') return;
    const available = Math.max(320, window.innerWidth - 48);
    const fitPct = Math.min(100, Math.max(45, Math.floor((available / 816) * 100)));
    setZoom(fitPct);
  };

  // Logo dragging handlers (desktop visual sheet)
  const handleLogoMouseDown = (e) => {
    e.preventDefault();
    setIsDraggingLogo(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      initialX: currentDraft.logoOffsetX || 0,
      initialY: currentDraft.logoOffsetY || 0
    };
  };

  const handleMouseMove = (e) => {
    if (!isDraggingLogo) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    const newX = Math.round(dragStartRef.current.initialX + dx);
    const newY = Math.round(dragStartRef.current.initialY + dy);
    updateField('logoOffsetX', newX);
    updateField('logoOffsetY', newY);
    updateField('logoAlign', 'free');
  };

  const handleMouseUp = () => {
    if (isDraggingLogo) {
      setIsDraggingLogo(false);
    }
  };

  const hasCustomLogoPos = (currentDraft.logoOffsetX || 0) !== 0 || (currentDraft.logoOffsetY || 0) !== 0 || (currentDraft.logoWidth || 54) !== 54;

  const renderFieldInput = (label, fieldKey, fallback, { multiline = false, readOnly = false } = {}) => {
    const value = currentDraft[fieldKey] !== undefined ? currentDraft[fieldKey] : fallback;
    return (
      <div className="form-editor-field">
        <label className="form-label">{label}</label>
        {multiline ? (
          <textarea
            className="form-input"
            rows={3}
            value={value}
            readOnly={readOnly}
            disabled={readOnly}
            onChange={(e) => updateField(fieldKey, e.target.value)}
            style={{ resize: 'vertical', lineHeight: 1.45 }}
          />
        ) : (
          <input
            type="text"
            className="form-input"
            value={value}
            readOnly={readOnly}
            disabled={readOnly}
            onChange={(e) => updateField(fieldKey, e.target.value)}
          />
        )}
      </div>
    );
  };

  return (
    <CanvasEditContext.Provider value={{ currentDraft, updateField }}>
      <div
        className="form-editor-shell"
        style={{ userSelect: isDraggingLogo ? 'none' : 'auto' }}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
      >
        {/* 1. Standard Institutional Header */}
        <header className="form-editor-header">
          <div className="form-editor-title-group">
            <h2 className="form-editor-title">Form Template Editor</h2>
            <span className="form-editor-code">
              {activeForm === 'job-request' ? 'QF-PDAS-DC-01' : 'QF-HRM-15'}
            </span>
            {hasUnsavedChanges && (
              <span style={{ fontSize: '11.5px', fontWeight: '600', color: '#b45309', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '4px', padding: '1px 7px' }}>
                Unsaved changes
              </span>
            )}
          </div>

          <div className="form-editor-header-actions">
            {saveToast && (
              <span className="form-editor-toast" role="status">
                <Check size={14} /> {saveToast}
              </span>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleReset}
              title="Reset template to institutional defaults"
            >
              <RotateCcw size={14} /> Reset
            </button>
            {viewMode === 'sheet' && (
              <PrintActionControls
                onPrint={(opts) => printElement(sheetRef.current, opts)}
                title={activeForm === 'csm' ? 'QF-HRM-15 — Template Preview' : 'QF-PDAS-DC-01 — Template Preview'}
                filename={activeForm === 'csm' ? 'QF-HRM-15_Template.pdf' : 'QF-PDAS-DC-01_Template.pdf'}
                label="Print"
              />
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleSave}
            >
              <Save size={14} /> Save Changes
            </button>
            <button
              type="button"
              className="form-editor-close-btn"
              onClick={handleRequestClose}
              aria-label="Close Form Template Editor"
              title="Close (Esc)"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* 2. Flat Underline Form Tabs & Clean Controls */}
        <div className="form-editor-subbar">
          <div className="form-editor-tabs" role="tablist" aria-label="Form Templates">
            <button
              type="button"
              role="tab"
              aria-selected={activeForm === 'job-request'}
              className={`form-editor-tab${activeForm === 'job-request' ? ' is-active' : ''}`}
              onClick={() => setActiveForm('job-request')}
            >
              <FileText size={14} />
              <span>Job Request (QF-PDAS-DC-01)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeForm === 'csm'}
              className={`form-editor-tab${activeForm === 'csm' ? ' is-active' : ''}`}
              onClick={() => setActiveForm('csm')}
            >
              <FileText size={14} />
              <span>Client Satisfaction (QF-HRM-15)</span>
            </button>
          </div>

          <div className="form-editor-controls">
            {/* Edit Mode Switch: Visual Sheet vs Form Fields */}
            <div className="form-editor-mode-switch" role="group" aria-label="Editor View Mode">
              <button
                type="button"
                className={`form-editor-mode-btn${viewMode === 'sheet' ? ' is-active' : ''}`}
                onClick={() => setViewMode('sheet')}
              >
                <Eye size={14} /> Visual Sheet
              </button>
              <button
                type="button"
                className={`form-editor-mode-btn${viewMode === 'fields' ? ' is-active' : ''}`}
                onClick={() => setViewMode('fields')}
              >
                <SlidersHorizontal size={14} /> Form Fields
              </button>
            </div>

            {viewMode === 'sheet' && (
              <>
                <div className="form-editor-control-group">
                  <ImageIcon size={14} className="form-editor-muted-icon" />
                  <span className="form-editor-control-label">Logo</span>
                  <input
                    type="range"
                    min="36"
                    max="96"
                    value={currentDraft.logoWidth || 54}
                    onChange={(e) => updateField('logoWidth', Number(e.target.value))}
                    className="form-editor-range"
                    aria-label="Logo size in pixels"
                  />
                  <span className="form-editor-control-value">{currentDraft.logoWidth || 54}px</span>
                  {hasCustomLogoPos && (
                    <button
                      type="button"
                      className="form-editor-link-btn"
                      onClick={() => {
                        updateField('logoWidth', 54);
                        updateField('logoOffsetX', 0);
                        updateField('logoOffsetY', 0);
                        updateField('logoAlign', 'left');
                      }}
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div className="form-editor-control-group">
                  <button
                    type="button"
                    className="form-editor-icon-btn"
                    onClick={() => setZoom(prev => Math.max(45, prev - 10))}
                    aria-label="Zoom out"
                    title="Zoom out"
                  >
                    <ZoomOut size={14} />
                  </button>
                  <span className="form-editor-control-value">{zoom}%</span>
                  <button
                    type="button"
                    className="form-editor-icon-btn"
                    onClick={() => setZoom(prev => Math.min(150, prev + 10))}
                    aria-label="Zoom in"
                    title="Zoom in"
                  >
                    <ZoomIn size={14} />
                  </button>
                  <button
                    type="button"
                    className="form-editor-link-btn"
                    onClick={handleFitZoom}
                    title="Fit page width"
                  >
                    Fit
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* 3. Workspace Body */}
        {viewMode === 'fields' ? (
          <div className="form-editor-fields-scroll">
            <div className="form-editor-fields-card">
              {activeForm === 'job-request' ? (
                <>
                  <section className="form-editor-section">
                    <h3 className="form-editor-section-title">Institutional Header</h3>
                    <div className="form-editor-grid">
                      {renderFieldInput('Republic Line', 'republicLine', 'Republic of the Philippines')}
                      {renderFieldInput('Institution Name', 'institutionName', 'ILOILO SCIENCE AND TECHNOLOGY UNIVERSITY')}
                      {renderFieldInput('Campus Name', 'campusName', 'DUMANGAS CAMPUS')}
                      {renderFieldInput('Campus Address', 'campusAddress', 'P.D. Monfort South, Dumangas, Iloilo')}
                      <div className="form-editor-field-full">
                        {renderFieldInput('Document Title', 'documentTitle', 'JOB REQUEST FOR REPAIR, MAINTENANCE AND CONSTRUCTION')}
                      </div>
                    </div>
                  </section>

                  <section className="form-editor-section">
                    <h3 className="form-editor-section-title">Document Control</h3>
                    <div className="form-editor-grid">
                      {renderFieldInput('Department', 'department', 'Department: PDAS')}
                      {renderFieldInput('Document Code', 'documentCode', 'QF-PDAS-DC-01')}
                      {renderFieldInput('Revision Number', 'revisionNo', '00')}
                      {renderFieldInput('Effective Date', 'effectiveDate', 'February 3, 2025')}
                    </div>
                  </section>

                  <section className="form-editor-section">
                    <h3 className="form-editor-section-title">Default Signatories</h3>
                    <div className="form-editor-grid">
                      {renderFieldInput('PDAS Head Name', 'pdasHeadName', PDAS_HEAD_NAME)}
                      {renderFieldInput('PDAS Head Title', 'pdasHeadTitle', PDAS_HEAD_TITLE)}
                      {renderFieldInput('Approving Official Name', 'approverName', CAMPUS_ADMIN_NAME)}
                      {renderFieldInput('Approving Official Title', 'approverTitle', APPROVER_TITLE)}
                    </div>
                  </section>

                  <section className="form-editor-section">
                    <h3 className="form-editor-section-title">Footer Notices & Logo</h3>
                    <div className="form-editor-grid">
                      <div className="form-editor-field-full">
                        {renderFieldInput('Copy Distribution', 'copyDistribution', 'Copy distribution: 1 – PDAS, 1 – GSM, 1 – Client')}
                      </div>
                      <div className="form-editor-field-full">
                        {renderFieldInput('Electronic Approval Notice', 'disclaimerNotice', 'The electronic approvals recorded on this form are internal, timestamped administrative confirmations.', { multiline: true })}
                      </div>
                      <div className="form-editor-field">
                        <label className="form-label">Logo Size ({currentDraft.logoWidth || 54}px)</label>
                        <input
                          type="range"
                          min="36"
                          max="96"
                          value={currentDraft.logoWidth || 54}
                          onChange={(e) => updateField('logoWidth', Number(e.target.value))}
                          style={{ width: '100%' }}
                        />
                      </div>
                    </div>
                  </section>
                </>
              ) : (
                <>
                  <section className="form-editor-section">
                    <h3 className="form-editor-section-title">Header & Document Control</h3>
                    <div className="form-editor-grid">
                      {renderFieldInput('Republic Line', 'republicLine', 'Republic of the Philippines')}
                      {renderFieldInput('Institution Name', 'institutionName', 'ILOILO SCIENCE AND TECHNOLOGY UNIVERSITY')}
                      {renderFieldInput('Campus Address', 'campusAddress', 'La Paz, Iloilo City')}
                      {renderFieldInput('Document Title', 'documentTitle', 'CLIENT SATISFACTION MEASUREMENT')}
                      {renderFieldInput('Department (Locked)', 'department', currentDraft.department || 'HRMO', { readOnly: true })}
                      {renderFieldInput('Document Code (Locked)', 'documentCode', currentDraft.documentCode || 'QF-HRM-15', { readOnly: true })}
                      {renderFieldInput('Revision Number', 'revisionNo', '07')}
                      {renderFieldInput('Effective Date', 'effectiveDate', 'April 15, 2026')}
                      {renderFieldInput('Office Transacted With', 'officeTransactedWith', 'Physical Development and Auxiliary Services (PDAS)')}
                      {renderFieldInput('Default Region', 'defaultRegion', 'Region VI - Western Visayas')}
                    </div>
                  </section>

                  <section className="form-editor-section">
                    <h3 className="form-editor-section-title">Introduction & Data Privacy</h3>
                    <div className="form-editor-grid">
                      <div className="form-editor-field-full">
                        {renderFieldInput('Introductory Note', 'introText', 'This Client Satisfaction Measurement (CSM) tracks the customer experience of government offices. Your feedback on your recently concluded transaction will help this office provide a better service. Personal information shared will be kept confidential and you always have the option to not answer this form.', { multiline: true })}
                      </div>
                      {renderFieldInput('Privacy Heading', 'dataPrivacyTitle', 'Data Privacy Commitment')}
                      {renderFieldInput('Consent Heading', 'consentTitle', 'Consent of Data Subject')}
                      <div className="form-editor-field-full">
                        {renderFieldInput('Data Privacy Statement', 'dataPrivacyText', 'Pursuant to Republic Act No. 10173, also known as the Data Privacy Act of 2012, Iloilo Science and Technology University affirms its commitment to protect and respect the privacy of its clients and stakeholders. All information collected through the Client Satisfaction Measurement (CSM) Form shall be processed and safeguarded in accordance with the principles of transparency, legitimate purpose, and proportionality, as mandated under the Data Privacy Act of 2012.', { multiline: true })}
                      </div>
                      <div className="form-editor-field-full">
                        {renderFieldInput('Consent Statement', 'consentText', 'I hereby give my consent and authorize Iloilo Science and Technology University to collect, process, share, disclose, or transfer my personal data to authorized third parties when necessary for journalistic, artistic, literary, research, or other lawful purposes, in accordance with the provisions of Republic Act No. 10173, also known as the Data Privacy Act of 2012.', { multiline: true })}
                      </div>
                    </div>
                  </section>

                  <section className="form-editor-section">
                    <h3 className="form-editor-section-title">Citizen&apos;s Charter & SQD Questions</h3>
                    <div className="form-editor-grid">
                      <div className="form-editor-field-full">
                        {renderFieldInput('CC Instructions', 'ccInstructions', "Check mark (✓) your answer to the Citizen's Charter (CC) questions. The Citizen's Charter is an official document that reflects the services of a government agency/office.", { multiline: true })}
                      </div>
                      <div className="form-editor-field-full">
                        {renderFieldInput('CC1 Prompt', 'cc1Prompt', 'Which of the following best describes your awareness of a CC?')}
                      </div>
                      <div className="form-editor-field-full">
                        {renderFieldInput('CC2 Prompt', 'cc2Prompt', 'If aware of CC (answered 1-3 in CC1), would you say that the CC of this office was...?')}
                      </div>
                      <div className="form-editor-field-full">
                        {renderFieldInput('CC3 Prompt', 'cc3Prompt', 'If aware of CC (answered codes 1-3 in CC1), how much did the CC help you in your transaction?')}
                      </div>
                      <div className="form-editor-field-full">
                        {renderFieldInput('SQD Table Instructions', 'sqdInstructions', 'For SQD 0-8, please put a check mark (✓) on the column that best corresponds to your answer.')}
                      </div>
                      {SQD_ITEMS.map(([k, code, defText]) => (
                        <div key={k} className="form-editor-field-full">
                          {renderFieldInput(`${code} Statement`, k, defText)}
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="form-editor-section">
                    <h3 className="form-editor-section-title">Closing & Logo</h3>
                    <div className="form-editor-grid">
                      <div className="form-editor-field-full">
                        {renderFieldInput('Suggestions Prompt', 'suggestionsPrompt', 'Suggestions on how we can further improve our services (optional):')}
                      </div>
                      {renderFieldInput('Footer Closing', 'footerClosing', 'THANK YOU!')}
                      <div className="form-editor-field">
                        <label className="form-label">Logo Size ({currentDraft.logoWidth || 54}px)</label>
                        <input
                          type="range"
                          min="36"
                          max="96"
                          value={currentDraft.logoWidth || 54}
                          onChange={(e) => updateField('logoWidth', Number(e.target.value))}
                          style={{ width: '100%' }}
                        />
                      </div>
                    </div>
                  </section>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="form-editor-canvas">
            <div className="form-editor-canvas-hint">
              <span>Click any text on the form to edit inline, or switch to Form Fields for structured editing.</span>
              {isDraggingLogo && (
                <span className="form-editor-drag-readout">
                  Logo offset: {currentDraft.logoOffsetX || 0}px, {currentDraft.logoOffsetY || 0}px
                </span>
              )}
            </div>

            <div className="form-editor-sheet-stage">
              {/* Printable Letter Paper Sheet */}
              <div
                ref={sheetRef}
                className="form-editor-sheet"
                style={{
                  transform: `scale(${zoom / 100})`,
                  transformOrigin: 'top center'
                }}
              >
                {/* ======================================================== */}
                {/* FORM 1: JOB REQUEST FOR REPAIR (QF-PDAS-DC-01)          */}
                {/* ======================================================== */}
                {activeForm === 'job-request' && (
                  <div style={{ position: 'relative' }}>
                    {/* Header Box Table */}
                    <table style={{ width: '100%', borderCollapse: 'collapse', border: '1.5px solid #000000', marginBottom: '10px', tableLayout: 'fixed' }}>
                      <tbody>
                        <tr>
                          {/* Logo Box */}
                          <td style={{ width: '80px', borderRight: '1.5px solid #000000', padding: '6px', textAlign: 'center', verticalAlign: 'middle', position: 'relative' }}>
                            <div
                              onMouseDown={handleLogoMouseDown}
                              className="form-editor-logo-handle"
                              style={{
                                display: 'inline-block',
                                cursor: isDraggingLogo ? 'grabbing' : 'grab',
                                position: 'relative',
                                transform: `translate(${jobDraft.logoOffsetX || 0}px, ${jobDraft.logoOffsetY || 0}px)`,
                                padding: '2px',
                                border: isDraggingLogo ? '1.5px dashed #001f9c' : '1px dashed transparent',
                                borderRadius: '4px',
                                transition: isDraggingLogo ? 'none' : 'transform 0.1s ease',
                                zIndex: isDraggingLogo ? 1000 : 10
                              }}
                              title="Drag to adjust logo position"
                            >
                              <img
                                src={jobDraft.customLogoUrl || isatuLogo}
                                alt="ISAT U Logo"
                                style={{
                                  width: `${jobDraft.logoWidth || 54}px`,
                                  height: `${jobDraft.logoWidth || 54}px`,
                                  objectFit: 'contain',
                                  pointerEvents: 'none'
                                }}
                              />
                            </div>
                          </td>

                          {/* University & Title Column */}
                          <td style={{ borderRight: '1.5px solid #000000', padding: '6px 10px', textAlign: 'center', verticalAlign: 'middle' }}>
                            <div style={{ fontSize: '9.5px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              <EditableText fieldKey="republicLine" fallback="Republic of the Philippines" />
                            </div>
                            <div style={{ fontSize: '13px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.02em', margin: '2px 0' }}>
                              <EditableText fieldKey="institutionName" fallback="ILOILO SCIENCE AND TECHNOLOGY UNIVERSITY" />
                            </div>
                            <div style={{ fontSize: '11px', fontWeight: 'bold', textTransform: 'uppercase' }}>
                              <EditableText fieldKey="campusName" fallback="DUMANGAS CAMPUS" />
                            </div>
                            <div style={{ fontSize: '9.5px' }}>
                              <EditableText fieldKey="campusAddress" fallback="P.D. Monfort South, Dumangas, Iloilo" />
                            </div>
                            <div style={{ fontSize: '12px', fontWeight: 'bold', marginTop: '6px', textTransform: 'uppercase', letterSpacing: '0.02em', borderTop: '1px solid #000000', paddingTop: '4px' }}>
                              <EditableText fieldKey="documentTitle" fallback="JOB REQUEST FOR REPAIR, MAINTENANCE AND CONSTRUCTION" />
                            </div>
                          </td>

                          {/* Metadata Column */}
                          <td style={{ width: '190px', padding: 0, verticalAlign: 'top', fontSize: '9.5px' }}>
                            <div style={{ borderBottom: '1px solid #000000', padding: '3px 6px', fontWeight: 'bold' }}>
                              <EditableText fieldKey="department" fallback="Department: PDAS" />
                            </div>
                            <div style={{ borderBottom: '1px solid #000000', padding: '3px 6px' }}>
                              Document Code: <strong><EditableText fieldKey="documentCode" fallback="QF-PDAS-DC-01" /></strong>
                            </div>
                            <div style={{ borderBottom: '1px solid #000000', padding: '3px 6px' }}>
                              Revision Number: <strong><EditableText fieldKey="revisionNo" fallback="00" /></strong>
                            </div>
                            <div style={{ padding: '3px 6px' }}>
                              Effective Date: <strong><EditableText fieldKey="effectiveDate" fallback="February 3, 2025" /></strong>
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    {/* Meta Requester Info */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '11px', marginBottom: '8px' }}>
                      <div>
                        <strong>Tracking Number: </strong>
                        <span style={{ borderBottom: '1px solid #000', padding: '0 4px', fontWeight: 'bold' }}>REQ-2026-001 (Sample)</span>
                      </div>
                      <div>
                        <strong>Date of Request: </strong>
                        <span style={{ borderBottom: '1px solid #000', padding: '0 4px' }}>October 24, 2026</span>
                      </div>
                      <div style={{ gridColumn: 'span 2' }}>
                        <strong>Name of Client: </strong>
                        <span style={{ borderBottom: '1px solid #000', padding: '0 4px', width: '70%', display: 'inline-block' }}>Prof. Juan Dela Cruz (Sample Requester)</span>
                      </div>
                      <div style={{ gridColumn: 'span 2' }}>
                        <strong>Office of Client: </strong>
                        <span style={{ borderBottom: '1px solid #000', padding: '0 4px', width: '70%', display: 'inline-block' }}>Administration Building, Room 102</span>
                      </div>
                      <div style={{ gridColumn: 'span 2' }}>
                        <strong>Immediate Supervisor: </strong>
                        <span style={{ borderBottom: '1px solid #000', padding: '0 4px', width: '70%', display: 'inline-block' }}>Dr. Maria Santos</span>
                      </div>
                    </div>

                    {/* Scope of Works Section Header */}
                    <div style={{ border: '1.5px solid #000', padding: '4px 8px', background: 'var(--bg-surface)', fontWeight: 'bold', fontSize: '11px', textAlign: 'center', marginBottom: '4px' }}>
                      SCOPE OF WORKS (Sample Trade Categories)
                    </div>

                    {/* Scope Table */}
                    <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #000', fontSize: '10px', marginBottom: '8px' }}>
                      <tbody>
                        <tr style={{ borderBottom: '1px solid #000' }}>
                          <td style={{ width: '25%', padding: '4px', borderRight: '1px solid #000', fontWeight: 'bold' }}>1. Physical Structures</td>
                          <td style={{ padding: '4px' }}>[✓] Repair [ ] New Structure [ ] Rehabilitation [ ] Others</td>
                        </tr>
                        <tr style={{ borderBottom: '1px solid #000' }}>
                          <td style={{ padding: '4px', borderRight: '1px solid #000', fontWeight: 'bold' }}>2. Electrical Works</td>
                          <td style={{ padding: '4px' }}>[✓] Repair [ ] New Installation [ ] Renovation</td>
                        </tr>
                        <tr style={{ borderBottom: '1px solid #000' }}>
                          <td style={{ padding: '4px', borderRight: '1px solid #000', fontWeight: 'bold' }}>3. Air Conditioning</td>
                          <td style={{ padding: '4px' }}>[✓] Repair [ ] Cleaning &amp; Maintenance [ ] Relocation</td>
                        </tr>
                      </tbody>
                    </table>

                    {/* Action Taken & Approvals */}
                    <div style={{ border: '1.5px solid #000', padding: '6px', fontSize: '10.5px', marginBottom: '8px' }}>
                      <div style={{ fontWeight: 'bold', borderBottom: '1px solid #000', paddingBottom: '3px', marginBottom: '4px' }}>
                        ACTION TAKEN (PDAS Head Evaluation &amp; Assignment)
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '6px' }}>
                        <div>
                          <div>Status: <strong>Approved for Dispatch</strong></div>
                          <div>Assigned To: <strong>Lead Maintenance Specialist</strong></div>
                        </div>
                        <div style={{ textAlign: 'center', borderLeft: '1px solid #000', paddingLeft: '8px' }}>
                          <div style={{ fontSize: '9px', color: '#1e40af', fontWeight: 'bold' }}>✓ Electronically signed</div>
                          <div style={{ fontWeight: 'bold', fontSize: '11px', borderBottom: '1px solid #000', margin: '4px 10px' }}>
                            <EditableText fieldKey="pdasHeadName" fallback={PDAS_HEAD_NAME} />
                          </div>
                          <div style={{ fontSize: '9.5px' }}>
                            <EditableText fieldKey="pdasHeadTitle" fallback={PDAS_HEAD_TITLE} />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Final Action (Campus Administrator) */}
                    <div style={{ border: '1.5px solid #000', padding: '6px', fontSize: '10.5px', marginBottom: '8px' }}>
                      <div style={{ fontWeight: 'bold', borderBottom: '1px solid #000', paddingBottom: '3px', marginBottom: '4px' }}>
                        FINAL ACTION (Campus Administrator Confirmation)
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '6px' }}>
                        <div>
                          <div>Final Decision: <strong>Approved</strong></div>
                          <div>Institutional Log: <strong>Recorded in PDAS Registry</strong></div>
                        </div>
                        <div style={{ textAlign: 'center', borderLeft: '1px solid #000', paddingLeft: '8px' }}>
                          <div style={{ fontSize: '9px', color: '#1e40af', fontWeight: 'bold' }}>✓ Electronically approved</div>
                          <div style={{ fontWeight: 'bold', fontSize: '11px', borderBottom: '1px solid #000', margin: '4px 10px' }}>
                            <EditableText fieldKey="approverName" fallback={CAMPUS_ADMIN_NAME} />
                          </div>
                          <div style={{ fontSize: '9.5px' }}>
                            <EditableText fieldKey="approverTitle" fallback={APPROVER_TITLE} />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Footer Disclaimers */}
                    <div style={{ fontSize: '9px', color: '#475569', textAlign: 'center', borderTop: '1px solid #cbd5e1', paddingTop: '4px', lineHeight: 1.3 }}>
                      <EditableText fieldKey="copyDistribution" fallback="Copy distribution: 1 – PDAS, 1 – GSM, 1 – Client" />
                      <br />
                      <EditableText fieldKey="disclaimerNotice" fallback="The electronic approvals recorded on this form are internal, timestamped administrative confirmations." />
                    </div>
                  </div>
                )}

                {/* ======================================================== */}
                {/* FORM 2: CLIENT SATISFACTION MEASUREMENT (QF-HRM-15)     */}
                {/* ======================================================== */}
                {activeForm === 'csm' && (
                  <div style={{ position: 'relative' }}>
                    {/* Header Box Table */}
                    <table style={{ width: '100%', borderCollapse: 'collapse', border: '1.5px solid #000000', marginBottom: '8px' }}>
                      <tbody>
                        <tr>
                          {/* Logo Cell */}
                          <td style={{ width: '80px', padding: '6px', textAlign: 'center', borderRight: '1px solid #000000', verticalAlign: 'middle', position: 'relative' }}>
                            <div
                              onMouseDown={handleLogoMouseDown}
                              className="form-editor-logo-handle"
                              style={{
                                display: 'inline-block',
                                cursor: isDraggingLogo ? 'grabbing' : 'grab',
                                position: 'relative',
                                transform: `translate(${csmDraft.logoOffsetX || 0}px, ${csmDraft.logoOffsetY || 0}px)`,
                                padding: '2px',
                                border: isDraggingLogo ? '1.5px dashed #001f9c' : '1px dashed transparent',
                                borderRadius: '4px',
                                transition: isDraggingLogo ? 'none' : 'transform 0.1s ease',
                                zIndex: isDraggingLogo ? 1000 : 10
                              }}
                              title="Drag to adjust logo position"
                            >
                              <img
                                src={csmDraft.customLogoUrl || isatuLogo}
                                alt="ISAT U Seal"
                                style={{
                                  width: `${csmDraft.logoWidth || 54}px`,
                                  height: `${csmDraft.logoWidth || 54}px`,
                                  objectFit: 'contain',
                                  pointerEvents: 'none'
                                }}
                              />
                            </div>
                          </td>

                          {/* University & Title */}
                          <td style={{ padding: 0, textAlign: 'center', borderRight: '1.5px solid #000000', verticalAlign: 'middle' }}>
                            <div style={{ padding: '4px 10px' }}>
                              <div style={{ fontSize: '9.5px' }}>
                                <EditableText fieldKey="republicLine" fallback="Republic of the Philippines" />
                              </div>
                              <div style={{ fontSize: '12px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.02em', margin: '1px 0' }}>
                                <EditableText fieldKey="institutionName" fallback="ILOILO SCIENCE AND TECHNOLOGY UNIVERSITY" />
                              </div>
                              <div style={{ fontSize: '9.5px' }}>
                                <EditableText fieldKey="campusAddress" fallback="La Paz, Iloilo City" />
                              </div>
                            </div>
                            <div style={{ borderTop: '1px solid #000000', padding: '4px 8px', fontSize: '11.5px', fontWeight: 'bold', letterSpacing: '0.03em' }}>
                              <EditableText fieldKey="documentTitle" fallback="CLIENT SATISFACTION MEASUREMENT" />
                            </div>
                          </td>

                          {/* Metadata Right Box */}
                          <td style={{ width: '215px', padding: 0, fontSize: '9px', verticalAlign: 'top' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                              <tbody>
                                <tr style={{ borderBottom: '1px solid #000000' }}>
                                  <td style={{ width: '76px', padding: '3px 6px', borderRight: '1px solid #000000' }}>Department:</td>
                                  <td style={{ padding: '3px 6px', fontWeight: 'bold' }}>{currentDraft.department || 'HRMO'}</td>
                                </tr>
                                <tr style={{ borderBottom: '1px solid #000000' }}>
                                  <td style={{ padding: '3px 6px', borderRight: '1px solid #000000' }}>Doc. Code:</td>
                                  <td style={{ padding: '3px 6px', fontWeight: 'bold', whiteSpace: 'nowrap' }}>{currentDraft.documentCode || 'QF-HRM-15'}</td>
                                </tr>
                                <tr>
                                  <td style={{ padding: '3px 6px', borderRight: '1px solid #000000', lineHeight: 1.25 }}>
                                    <div>Rev. No.:</div>
                                    <div>Effective Date:</div>
                                  </td>
                                  <td style={{ padding: '3px 6px', fontWeight: 'bold', lineHeight: 1.25 }}>
                                    <div><EditableText fieldKey="revisionNo" fallback="07" /></div>
                                    <div><EditableText fieldKey="effectiveDate" fallback="April 15, 2026" /></div>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    {/* Intro Note */}
                    <p style={{ margin: '0 0 6px', fontSize: '9.5px', textAlign: 'justify', lineHeight: '1.2' }}>
                      <EditableText fieldKey="introText" tag="span" fallback="This Client Satisfaction Measurement (CSM) tracks the customer experience of government offices. Your feedback on your recently concluded transaction will help this office provide a better service. Personal information shared will be kept confidential and you always have the option to not answer this form." />
                    </p>

                    {/* Data Privacy Commitment */}
                    <div style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '10px', margin: '4px 0 2px' }}>
                      <EditableText fieldKey="dataPrivacyTitle" fallback="Data Privacy Commitment" />
                    </div>
                    <p style={{ margin: '0 0 5px', fontSize: '9px', textAlign: 'justify', lineHeight: '1.2' }}>
                      <EditableText fieldKey="dataPrivacyText" tag="span" fallback="Pursuant to Republic Act No. 10173, also known as the Data Privacy Act of 2012, Iloilo Science and Technology University affirms its commitment to protect and respect the privacy of its clients and stakeholders. All information collected through the Client Satisfaction Measurement (CSM) Form shall be processed and safeguarded in accordance with the principles of transparency, legitimate purpose, and proportionality, as mandated under the Data Privacy Act of 2012." />
                    </p>

                    {/* Consent of Data Subject */}
                    <div style={{ padding: '2px 0', marginBottom: '8px', fontSize: '9px' }}>
                      <div style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '9.5px', marginBottom: '3px' }}>
                        <EditableText fieldKey="consentTitle" fallback="Consent of Data Subject" />
                      </div>
                      <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                        <div style={{ whiteSpace: 'nowrap', display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '42px' }}>
                          <span>☒ Yes</span>
                          <span>☐ No</span>
                        </div>
                        <div style={{ textAlign: 'justify', lineHeight: '1.2' }}>
                          <EditableText fieldKey="consentText" tag="span" fallback="I hereby give my consent and authorize Iloilo Science and Technology University to collect, process, share, disclose, or transfer my personal data to authorized third parties when necessary for journalistic, artistic, literary, research, or other lawful purposes, in accordance with the provisions of Republic Act No. 10173, also known as the Data Privacy Act of 2012." />
                        </div>
                      </div>
                    </div>

                    {/* Demographics */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr', rowGap: '4px', fontSize: '10px', marginBottom: '8px' }}>
                      <div>
                        <span>Office transacted with: </span>
                        <span style={{ borderBottom: '1px solid #000', padding: '0 6px', fontWeight: 'bold' }}>
                          <EditableText fieldKey="officeTransactedWith" fallback="Physical Development and Auxiliary Services (PDAS)" />
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                        <span>Client type:</span>
                        <span>☐ Citizen</span>
                        <span>☐ Business</span>
                        <span>☒ Government (Employee or another agency)</span>
                      </div>
                      <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
                        <div>Date: <span style={{ borderBottom: '1px solid #000', padding: '0 6px' }}>October 24, 2026</span></div>
                        <div>Sex: <span>☒ Male</span> <span>☐ Female</span></div>
                        <div>Age: <span style={{ borderBottom: '1px solid #000', padding: '0 10px' }}>28</span></div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div>
                          Region of residence: <span style={{ borderBottom: '1px solid #000', padding: '0 4px', fontWeight: 'bold' }}>
                            <EditableText fieldKey="defaultRegion" fallback="Region VI - Western Visayas" />
                          </span>
                        </div>
                        <div>
                          Service Availed: <span style={{ borderBottom: '1px solid #000', padding: '0 4px', fontWeight: 'bold' }}>Aircon Maintenance (REQ-2026-001)</span>
                        </div>
                      </div>
                    </div>

                    {/* Citizen's Charter Section */}
                    <div style={{ borderTop: '1px solid #000', paddingTop: '4px', marginBottom: '6px' }}>
                      <div style={{ fontSize: '9px', fontWeight: 'bold', marginBottom: '3px' }}>
                        INSTRUCTIONS: <EditableText fieldKey="ccInstructions" fallback="Check mark (✓) your answer to the Citizen's Charter (CC) questions. The Citizen's Charter is an official document that reflects the services of a government agency/office." />
                      </div>
                      <div style={{ fontSize: '9.5px', marginBottom: '4px' }}>
                        <strong>CC1. </strong>
                        <EditableText fieldKey="cc1Prompt" fallback="Which of the following best describes your awareness of a CC?" />
                      </div>
                      <div style={{ fontSize: '9.5px', marginBottom: '4px' }}>
                        <strong>CC2. </strong>
                        <EditableText fieldKey="cc2Prompt" fallback="If aware of CC (answered 1-3 in CC1), would you say that the CC of this office was...?" />
                      </div>
                      <div style={{ fontSize: '9.5px', marginBottom: '6px' }}>
                        <strong>CC3. </strong>
                        <EditableText fieldKey="cc3Prompt" fallback="If aware of CC (answered codes 1-3 in CC1), how much did the CC help you in your transaction?" />
                      </div>
                    </div>

                    {/* SQD Table with In-Place Editable Questions */}
                    <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #000000', textAlign: 'center', fontSize: '9px', marginBottom: '8px' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid #000000', background: '#ffffff' }}>
                          <th style={{ width: '44%', borderRight: '1px solid #000000', padding: '4px', textAlign: 'left', fontWeight: 'normal' }}>
                            <EditableText fieldKey="sqdInstructions" fallback="For SQD 0-8, please put a check mark (✓) on the column that best corresponds to your answer." />
                          </th>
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
                        {SQD_ITEMS.map(([k, code, defText]) => (
                          <tr key={k} style={{ borderBottom: '1px solid #000000' }}>
                            <td style={{ borderRight: '1px solid #000000', padding: '3px 6px', textAlign: 'left', lineHeight: '1.2' }}>
                              <strong>{code}. </strong>
                              <EditableText fieldKey={k} fallback={defText} />
                            </td>
                            <td style={{ borderRight: '1px solid #000000', fontWeight: 'bold' }}>✓</td>
                            <td style={{ borderRight: '1px solid #000000' }}></td>
                            <td style={{ borderRight: '1px solid #000000' }}></td>
                            <td style={{ borderRight: '1px solid #000000' }}></td>
                            <td style={{ borderRight: '1px solid #000000' }}></td>
                            <td></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {/* Suggestions & Closing */}
                    <div style={{ fontSize: '9.5px', margin: '6px 0' }}>
                      <div>
                        <EditableText fieldKey="suggestionsPrompt" fallback="Suggestions on how we can further improve our services (optional):" />
                      </div>
                      <div style={{ borderBottom: '1px solid #000', minHeight: '16px', marginTop: '4px' }} />
                      <div style={{ borderBottom: '1px solid #000', minHeight: '14px', marginTop: '4px' }} />
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginTop: '6px' }}>
                        <span style={{ whiteSpace: 'nowrap' }}>Email address (optional):</span>
                        <span style={{ borderBottom: '1px solid #000', flex: 1, minHeight: '14px' }} />
                      </div>
                    </div>
                    <div style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '10.5px', letterSpacing: '0.06em', marginTop: '8px' }}>
                      <EditableText fieldKey="footerClosing" fallback="THANK YOU!" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <ConfirmDialog
          isOpen={isResetConfirmOpen}
          onClose={() => setIsResetConfirmOpen(false)}
          onConfirm={confirmResetLayout}
          title={`Reset ${activeForm === 'job-request' ? 'Job Request' : 'Client Satisfaction'} Template?`}
          message="This will restore the form template layout and text back to institutional defaults."
          confirmText="Reset Template"
          isDanger
        />

        <ConfirmDialog
          isOpen={isCloseConfirmOpen}
          onClose={() => setIsCloseConfirmOpen(false)}
          onConfirm={() => {
            setIsCloseConfirmOpen(false);
            setHasUnsavedChanges(false);
            onClose();
          }}
          title="Discard unsaved template changes?"
          message="You have unsaved edits in the Form Template Editor. Closing now will discard them."
          confirmText="Discard & Close"
          isDanger
        />
      </div>
    </CanvasEditContext.Provider>
  );
};

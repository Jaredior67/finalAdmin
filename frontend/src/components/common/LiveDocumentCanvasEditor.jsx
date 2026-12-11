import React, { useState, useRef, useEffect, useContext, createContext } from 'react';
import { printElement } from '../../utils/print';
import { PrintActionControls } from './PrintActionControls';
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
 * Allows in-place visual editing and structured form-field editing for the
 * Job Request Form (QF-PDAS-DC-01).
 */
export const LiveDocumentCanvasEditor = ({ isOpen, onClose }) => {
  const {
    formTemplateConfig,
    updateFormTemplateConfig,
    resetFormTemplateConfig
  } = useData();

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
      setHasUnsavedChanges(false);
      setIsCloseConfirmOpen(false);
    }
  }, [isOpen, formTemplateConfig]);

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

  const currentDraft = jobDraft;
  const setCurrentDraft = setJobDraft;

  const updateField = (key, value) => {
    setHasUnsavedChanges(true);
    setCurrentDraft(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = () => {
    updateFormTemplateConfig(jobDraft);
    setSaveToast('Template updated. New requests will use this version; previous forms remain unchanged.');
    setHasUnsavedChanges(false);
    setTimeout(() => setSaveToast(''), 4500);
  };

  const handleReset = () => {
    setIsResetConfirmOpen(true);
  };

  const confirmResetLayout = () => {
    const def = resetFormTemplateConfig();
    setJobDraft({ ...def, logoWidth: 54, logoOffsetX: 0, logoOffsetY: 0, logoAlign: 'left' });
    setSaveToast('Job Request template reset to defaults.');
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
            <span className="form-editor-code">QF-PDAS-DC-01</span>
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
                title="QF-PDAS-DC-01 — Template Preview"
                filename="QF-PDAS-DC-01_Template.pdf"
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
            <div
              role="tab"
              aria-selected="true"
              className="form-editor-tab is-active"
            >
              <FileText size={14} />
              <span>Job Request (QF-PDAS-DC-01)</span>
            </div>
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
                  <div style={{ position: 'relative', fontFamily: jobDraft.fontFamily === 'serif' ? '"Times New Roman", Times, serif' : 'Arial, Helvetica, sans-serif', fontSize: '9.5px', lineHeight: 1.25, color: '#000000' }}>
                    {/* 1. Header Box Table */}
                    <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #000000', marginBottom: '7px', tableLayout: 'fixed' }}>
                      <tbody>
                        <tr>
                          {/* Logo Box */}
                          <td style={{ width: '74px', borderRight: '1px solid #000000', padding: '4px', textAlign: 'center', verticalAlign: 'middle', position: 'relative' }}>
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
                                  width: `${jobDraft.logoWidth || 52}px`,
                                  height: `${jobDraft.logoWidth || 52}px`,
                                  objectFit: 'contain',
                                  pointerEvents: 'none'
                                }}
                              />
                            </div>
                          </td>

                          {/* University & Title Column */}
                          <td style={{ borderRight: '1px solid #000000', padding: 0, textAlign: 'center', verticalAlign: 'middle' }}>
                            <div style={{ padding: '4px 8px' }}>
                              <div style={{ fontSize: '8.5px' }}>
                                <EditableText fieldKey="republicLine" fallback="Republic of the Philippines" />
                              </div>
                              <div style={{ fontSize: '10.5px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.01em' }}>
                                <EditableText fieldKey="institutionName" fallback="ILOILO SCIENCE AND TECHNOLOGY UNIVERSITY" />
                              </div>
                              <div style={{ fontSize: '9.5px', fontWeight: 'bold', textTransform: 'uppercase' }}>
                                <EditableText fieldKey="campusName" fallback="DUMANGAS CAMPUS" />
                              </div>
                              <div style={{ fontSize: '8.5px' }}>
                                <EditableText fieldKey="campusAddress" fallback="P.D. Monfort South, Dumangas, Iloilo" />
                              </div>
                            </div>
                            <div style={{ borderTop: '1px solid #000000', padding: '4px 8px', fontSize: '10.5px', fontWeight: 'bold', textTransform: 'uppercase' }}>
                              <EditableText fieldKey="documentTitle" fallback="JOB REQUEST FOR REPAIR, MAINTENANCE AND CONSTRUCTION" />
                            </div>
                          </td>

                          {/* Metadata Column (2-column grid matching QF-PDAS-DC-01) */}
                          <td style={{ width: '210px', padding: 0, verticalAlign: 'top', fontSize: '8.5px' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                              <tbody>
                                <tr style={{ borderBottom: '1px solid #000000' }}>
                                  <td style={{ width: '92px', padding: '4px 6px', borderRight: '1px solid #000000' }}>Department</td>
                                  <td style={{ padding: '4px 6px', fontWeight: 'bold' }}>
                                    <EditableText fieldKey="department" fallback="PDAS" />
                                  </td>
                                </tr>
                                <tr style={{ borderBottom: '1px solid #000000' }}>
                                  <td style={{ padding: '4px 6px', borderRight: '1px solid #000000' }}>Document Code</td>
                                  <td style={{ padding: '4px 6px', fontWeight: 'bold' }}>
                                    <EditableText fieldKey="documentCode" fallback="QF-PDAS-DC-01" />
                                  </td>
                                </tr>
                                <tr>
                                  <td style={{ padding: '4px 6px', borderRight: '1px solid #000000', lineHeight: 1.3 }}>
                                    <div>Revision Number</div>
                                    <div>Effective Date</div>
                                  </td>
                                  <td style={{ padding: '4px 6px', lineHeight: 1.3 }}>
                                    <div><EditableText fieldKey="revisionNo" fallback="00" /></div>
                                    <div><EditableText fieldKey="effectiveDate" fallback="February 3, 2025" /></div>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    {/* 2. Meta Requester & Signature Info */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', columnGap: '26px', rowGap: '3px', fontSize: '9.5px', marginBottom: '7px' }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                        <span style={{ whiteSpace: 'nowrap' }}>Tracking Number:</span>
                        <span style={{ flex: 1, borderBottom: '1px solid #000', padding: '0 4px', fontWeight: 'bold' }}>REQ-2026-001</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                        <span style={{ whiteSpace: 'nowrap' }}>Date of Request:</span>
                        <span style={{ flex: 1, borderBottom: '1px solid #000', padding: '0 4px' }}>October 24, 2026</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                        <span style={{ whiteSpace: 'nowrap' }}>Name of Client:</span>
                        <span style={{ flex: 1, borderBottom: '1px solid #000', padding: '0 4px' }}>Prof. Juan Dela Cruz</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                        <span style={{ whiteSpace: 'nowrap' }}>Signature:</span>
                        <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '12px' }} />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                        <span style={{ whiteSpace: 'nowrap' }}>Office of Client:</span>
                        <span style={{ flex: 1, borderBottom: '1px solid #000', padding: '0 4px' }}>Administration Building, Room 102</span>
                      </div>
                      <div />
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                        <span style={{ whiteSpace: 'nowrap' }}>Immediate Supervisor:</span>
                        <span style={{ flex: 1, borderBottom: '1px solid #000', padding: '0 4px' }}>Dr. Maria Santos</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                        <span style={{ whiteSpace: 'nowrap' }}>Signature:</span>
                        <span style={{ flex: 1, borderBottom: '1px solid #000', minHeight: '12px' }} />
                      </div>
                    </div>

                    {/* 3. AREAS/SCOPE OF WORKS */}
                    <div style={{ border: '1px solid #000', borderBottom: 'none', padding: '2px 0', background: '#ffffff', fontWeight: 'bold', fontSize: '10px', textAlign: 'center', letterSpacing: '0.02em' }}>
                      AREAS/SCOPE OF WORKS
                    </div>

                    <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #000', fontSize: '9.5px', marginBottom: '7px', tableLayout: 'fixed' }}>
                      <tbody>
                        {[
                          [
                            { title: '1.   DRAWING/DESIGN', opts: ['Floor Plans', 'Detailed Drawings', 'Perspective', 'Specifications', 'List of Materials', 'Other Services'] },
                            { title: '2.   PHYSICAL STRUCTURES', opts: ['New Structure', 'Rehabilitation/Repair', 'Renovation', 'Other Services'], hasRenovation: true }
                          ],
                          [
                            { title: '3.   ELECTRICAL', opts: ['New Installation', 'Repair', 'Rehabilitation', 'Other Services'] },
                            { title: '4.   MECHANICAL', opts: ['New Installation', 'Repair', 'Rehabilitation', 'Other Services'] }
                          ],
                          [
                            { title: '5.   WATER/SANITARY', opts: ['New Installation', 'Repair', 'Rehabilitation', 'Other Services'] },
                            { title: '6.   AIR CONDITIONING', opts: ['New Installation', 'Repair', 'Rehabilitation', 'Other Services'] }
                          ]
                        ].map(([left, right], rIdx) => (
                          <React.Fragment key={left.title}>
                            <tr style={{ borderTop: rIdx > 0 ? '1px solid #000' : 'none' }}>
                              {[left, right].map((sec, cIdx) => (
                                <td key={sec.title} style={{ width: '50%', borderRight: cIdx === 0 ? '1px solid #000' : 'none', padding: '3px 7px 4px', verticalAlign: 'top' }}>
                                  <div style={{ fontWeight: 'bold', marginBottom: '2px' }}>{sec.title}</div>
                                  <div style={{ paddingLeft: '28px' }}>
                                    {sec.opts.map(opt => (
                                      <div key={opt} style={{ marginBottom: '1px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                          <span style={{ display: 'inline-block', width: '9px', height: '9px', border: '1px solid #000', flexShrink: 0 }} />
                                          <span>{opt}</span>
                                          {opt === 'Other Services' && <span style={{ flex: 1, borderBottom: '1px solid #000', maxWidth: '130px', height: '10px' }} />}
                                        </div>
                                        {sec.hasRenovation && opt === 'Renovation' && (
                                          <div style={{ paddingLeft: '16px', marginTop: '1px' }}>
                                            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                                              <span style={{ minWidth: '32px' }}>Partial</span>
                                              <span style={{ flex: 1, borderBottom: '1px solid #000', maxWidth: '125px', height: '10px' }} />
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                                              <span style={{ minWidth: '32px' }}>Full</span>
                                              <span style={{ flex: 1, borderBottom: '1px solid #000', maxWidth: '125px', height: '10px' }} />
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                  <div style={{ marginTop: '3px' }}>
                                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                                      <span style={{ whiteSpace: 'nowrap' }}>Description of Work:</span>
                                      <span style={{ flex: 1, borderBottom: '1px solid #000', height: '11px' }} />
                                    </div>
                                    <div style={{ borderBottom: '1px solid #000', height: '11px' }} />
                                    <div style={{ borderBottom: '1px solid #000', height: '11px' }} />
                                  </div>
                                </td>
                              ))}
                            </tr>
                            <tr style={{ borderTop: '1px solid #000' }}>
                              <td style={{ borderRight: '1px solid #000', padding: '2px 7px' }}>Date Complied:</td>
                              <td style={{ padding: '2px 7px' }}>Date Complied:</td>
                            </tr>
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>

                    {/* 4. ACTION TAKEN (no outer border box) */}
                    <div style={{ fontSize: '9.5px', marginBottom: '8px' }}>
                      <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>ACTION TAKEN:</div>
                      {[
                        { label: '[ ] Endorsed to Design Team for preparations of:', subs: ['Detailed Plan', 'Program of Works and Bill of Quantities'] },
                        { label: '[ ] Endorsed to GSM Head for issuance of Work Order', subs: [] },
                        { label: '[ ] Returned to Client  for:', subs: ['Request can not be done as per remarks', 'Preparation of Purchase Request (PR) for materials needed', 'Preparation of Job Request (JR) for procurement'] }
                      ].map((row) => (
                        <div key={row.label} style={{ display: 'grid', gridTemplateColumns: '1fr 185px 78px', columnGap: '10px', alignItems: 'start', marginBottom: '4px' }}>
                          <div style={{ paddingLeft: '24px' }}>
                            <div>{row.label}</div>
                            {row.subs.length > 0 && (
                              <div style={{ paddingLeft: '24px', marginTop: '1px' }}>
                                {row.subs.map(s => (
                                  <div key={s} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                    <span style={{ display: 'inline-block', width: '9px', height: '9px', border: '1px solid #000', flexShrink: 0 }} />
                                    <span>{s}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                              <span style={{ whiteSpace: 'nowrap' }}>Received by:</span>
                              <span style={{ flex: 1, borderBottom: '1px solid #000', height: '11px' }} />
                            </div>
                            <div style={{ textAlign: 'center', fontSize: '8.5px', paddingLeft: '54px' }}>Name and Signature</div>
                          </div>
                          <div>
                            <div style={{ borderBottom: '1px solid #000', height: '11px' }} />
                            <div style={{ textAlign: 'center', fontSize: '8.5px' }}>Date</div>
                          </div>
                        </div>
                      ))}

                      <div style={{ marginTop: '4px', marginBottom: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                          <span style={{ whiteSpace: 'nowrap' }}>Remarks:</span>
                          <span style={{ flex: 1, borderBottom: '1px solid #000', height: '11px' }} />
                        </div>
                        <div style={{ borderBottom: '1px solid #000', height: '12px' }} />
                      </div>

                      <div style={{ textAlign: 'center', marginTop: '10px' }}>
                        <div style={{ fontWeight: 'bold', fontSize: '10px', textTransform: 'uppercase' }}>
                          <EditableText fieldKey="pdasHeadName" fallback={PDAS_HEAD_NAME} />
                        </div>
                        <div style={{ borderTop: '1px solid #000', width: '270px', margin: '1px auto 2px' }} />
                        <div style={{ fontSize: '9px' }}>Head, PDAS</div>
                        <div style={{ fontSize: '9px' }}>
                          <EditableText fieldKey="pdasHeadTitle" fallback={PDAS_HEAD_TITLE} />
                        </div>
                      </div>
                    </div>

                    {/* 5. FINAL ACTION (no outer border box, left-aligned Campus Administrator) */}
                    <div style={{ fontSize: '9.5px', marginTop: '10px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '0.95fr 1.05fr', columnGap: '18px', alignItems: 'start' }}>
                        <div>
                          <div style={{ fontWeight: 'bold' }}>FINAL ACTION:</div>
                          <div style={{ paddingLeft: '28px', marginTop: '2px', display: 'flex', gap: '28px' }}>
                            <span>[ ] Approved</span>
                            <span>[ ] Disapproved</span>
                          </div>
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
                            <span style={{ whiteSpace: 'nowrap' }}>Remarks:</span>
                            <span style={{ flex: 1, borderBottom: '1px solid #000', height: '11px' }} />
                          </div>
                          <div style={{ borderBottom: '1px solid #000', height: '12px' }} />
                        </div>
                      </div>

                      <div style={{ textAlign: 'left', marginTop: '14px' }}>
                        <div style={{ display: 'inline-block', fontWeight: 'bold', fontSize: '10px', borderBottom: '1px solid #000', paddingBottom: '1px', paddingRight: '6px' }}>
                          <EditableText fieldKey="approverName" fallback={CAMPUS_ADMIN_NAME} />
                        </div>
                        <div style={{ fontSize: '9px', marginTop: '1px' }}>
                          <EditableText fieldKey="approverTitle" fallback={APPROVER_TITLE} />
                        </div>
                      </div>

                      <div style={{ fontSize: '8.5px', textAlign: 'left', marginTop: '10px' }}>
                        <EditableText fieldKey="copyDistribution" fallback="Copy distribution: 1 – PDAS, 1 – GSM, 1 – Client" />
                      </div>
                    </div>
                  </div>
              </div>
            </div>
          </div>
        )}

        <ConfirmDialog
          isOpen={isResetConfirmOpen}
          onClose={() => setIsResetConfirmOpen(false)}
          onConfirm={confirmResetLayout}
          title="Reset Job Request Template?"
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

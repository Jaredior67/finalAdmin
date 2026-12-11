import React, { useEffect, useState } from 'react';
import { Printer, Loader2 } from 'lucide-react';
import {
  PAPER_SIZE_OPTIONS,
  getPreferredPaperSize,
  setPreferredPaperSize,
  subscribePaperSize,
  printDocument,
} from '../../utils/print';

/**
 * Compact, responsive Print controls for official form preview modals:
 * - Paper Size picker (A4 default / Short Letter / Long Folio), persisted for the session
 * - Single 'Print' button that opens a real PDF in a new browser tab so all
 *   native OS/Edge/Chrome printer preferences work like printing any normal file.
 */
export const PrintActionControls = ({
  onPrint,
  title,
  filename,
  label = 'Print',
  buttonClassName = 'btn btn-primary btn-sm',
  showPaperSelect = true,
  disabled = false,
}) => {
  const [paperSize, setPaperSize] = useState(() => getPreferredPaperSize());
  const [printing, setPrinting] = useState(false);

  useEffect(() => subscribePaperSize(setPaperSize), []);

  const handlePaperChange = (e) => {
    setPreferredPaperSize(e.target.value);
  };

  const handleClick = async () => {
    if (printing || disabled) return;
    setPrinting(true);
    try {
      if (typeof onPrint === 'function') {
        await onPrint({ paperSize, title, filename });
      } else {
        await printDocument({ paperSize, title, filename });
      }
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="print-action-controls">
      {showPaperSelect && (
        <label className="print-paper-select-wrap" title="Choose paper size">
          <span className="print-paper-select-label">Paper:</span>
          <select
            className="form-select print-paper-select"
            aria-label="Paper size"
            value={paperSize}
            onChange={handlePaperChange}
            disabled={printing || disabled}
          >
            {PAPER_SIZE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.shortLabel}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        className={buttonClassName}
        onClick={handleClick}
        disabled={printing || disabled}
      >
        {printing ? <Loader2 size={14} className="spin" /> : <Printer size={14} />}
        {printing ? 'Printing…' : label}
      </button>
    </div>
  );
};

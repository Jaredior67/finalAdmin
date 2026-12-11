import React, { useEffect } from 'react';
import { Archive, RotateCcw, X } from 'lucide-react';

/**
 * Standard-system bulk selection bar shown when selection mode is active.
 * Supports Select All (visible items), selected count, contextual action
 * (Archive or Restore), and Cancel (plus Escape key to exit selection mode).
 */
export const SelectionActionBar = ({
  selectedCount = 0,
  totalVisible = 0,
  allVisibleSelected = false,
  onToggleSelectAll,
  onAction,
  onCancel,
  actionLabel = 'Archive',
  actionVariant = 'archive', // 'archive' | 'restore'
  isBusy = false,
}) => {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !isBusy) {
        onCancel?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel, isBusy]);

  const Icon = actionVariant === 'restore' ? RotateCcw : Archive;
  const actionBtnClass = actionVariant === 'restore' ? 'btn btn-primary btn-sm' : 'btn btn-archive btn-sm';

  return (
    <div className="selection-bar" role="region" aria-label="Selection actions">
      <div className="selection-bar-left">
        <label className="selection-select-all">
          <input
            type="checkbox"
            className="selection-checkbox"
            checked={totalVisible > 0 && allVisibleSelected}
            disabled={totalVisible === 0 || isBusy}
            onChange={onToggleSelectAll}
          />
          <span>Select all ({totalVisible})</span>
        </label>
        <span className="selection-bar-count">
          {selectedCount} selected
        </span>
      </div>

      <div className="selection-bar-actions">
        <button
          type="button"
          className={actionBtnClass}
          disabled={selectedCount === 0 || isBusy}
          onClick={onAction}
        >
          <Icon size={14} />
          <span>{isBusy ? 'Processing…' : `${actionLabel}${selectedCount > 0 ? ` (${selectedCount})` : ''}`}</span>
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={isBusy}
          onClick={onCancel}
        >
          <X size={14} />
          <span>Cancel</span>
        </button>
      </div>
    </div>
  );
};

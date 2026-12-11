import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Modal } from './Modal';

/**
 * System-style confirmation popup: no header band, an icon with the question,
 * the explanation, a divider and right-aligned actions — the layout other
 * systems use for sign-out / archive / delete confirms.
 *
 * The card is opened without a Modal title band on purpose (a titled band would
 * leave an empty strip above the icon), so `label` keeps the dialog announced
 * to screen readers.
 */
export const ConfirmDialog = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Are you sure?',
  message = 'This action cannot be undone. Please confirm if you wish to proceed.',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDanger = false,
  isLoading = false,
  className = ''
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      label={title}
      maxWidth="380px"
      className={`confirm-modal${className ? ` ${className}` : ''}`}
    >
      <div className="confirm-dialog-content">
        <button
          type="button"
          className="confirm-dialog-close"
          onClick={onClose}
          aria-label="Close dialog"
          disabled={isLoading}
        >
          <X size={16} />
        </button>

        <div className={`confirm-dialog-icon${isDanger ? ' confirm-dialog-icon--danger' : ''}`} aria-hidden="true">
          <AlertTriangle size={22} />
        </div>

        <h3 className="confirm-dialog-title">{title}</h3>
        <p className="confirm-dialog-message">{message}</p>

        <div className="confirm-dialog-actions">
          <button
            type="button"
            className="btn btn-outline-primary"
            onClick={onClose}
            disabled={isLoading}
          >
            {cancelText}
          </button>

          <button
            type="button"
            className={isDanger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={onConfirm}
            disabled={isLoading}
          >
            {isLoading ? 'Processing…' : confirmText}
          </button>
        </div>
      </div>
    </Modal>
  );
};

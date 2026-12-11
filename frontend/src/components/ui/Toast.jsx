import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, AlertCircle, Info, X, RotateCcw } from 'lucide-react';

const ToastContext = createContext(null);

const TONE = {
  success: { Icon: CheckCircle2, iconColor: '#34d399' },
  error: { Icon: AlertCircle, iconColor: '#f87171' },
  info: { Icon: Info, iconColor: '#60a5fa' },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);
  const timerRef = useRef(null);

  const dismiss = useCallback((id) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const toast = useCallback((message, tone = 'success', opts = {}) => {
    const id = ++idRef.current;
    const normalizedTone = TONE[tone] ? tone : 'info';
    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) return id;

    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    // Standard single-snackbar behavior: latest message replaces any previous toast
    setToasts([
      {
        id,
        message: cleanMsg,
        tone: normalizedTone,
        actionLabel: opts.actionLabel || null,
        onAction: typeof opts.onAction === 'function' ? opts.onAction : null,
      },
    ]);

    if (opts.duration !== 0) {
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setToasts(prev => prev.filter(t => t.id !== id));
      }, opts.duration || (opts.onAction ? 8000 : 3500));
    }
    return id;
  }, []);

  const toastNode = toasts.length > 0 ? (
    <div
      className="toast-container"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map(t => {
        const tone = TONE[t.tone];
        return (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className="toast-snackbar"
          >
            <tone.Icon size={17} color={tone.iconColor} style={{ flexShrink: 0 }} />
            <span className="toast-snackbar-msg">{t.message}</span>
            {t.actionLabel && t.onAction && (
              <button
                type="button"
                className="toast-snackbar-action"
                onClick={() => {
                  const fn = t.onAction;
                  dismiss(t.id);
                  fn();
                }}
              >
                {/^undo$/i.test(t.actionLabel) && <RotateCcw size={12} aria-hidden="true" />}
                <span>{t.actionLabel}</span>
              </button>
            )}
            <button
              type="button"
              className="toast-snackbar-close"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  ) : null;

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      {typeof document !== 'undefined' && toastNode
        ? createPortal(toastNode, document.body)
        : toastNode}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
}

/* Same context read, but resolves to null instead of throwing when no provider
   is mounted. Components that only *optionally* toast use this so they can call
   it unconditionally at the top of the component: wrapping useToast() in a
   try/catch is a rules-of-hooks violation, because the linter cannot prove the
   call runs on every render — and a conditional hook is a real crash risk if
   the branch ever changes between renders. */
export function useOptionalToast() {
  return useContext(ToastContext);
}

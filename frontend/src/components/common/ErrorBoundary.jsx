import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

/**
 * ErrorBoundary — reliability fallback (R2). A render crash in any view
 * shows a recovery card instead of blanking the whole portal.
 */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  componentDidCatch(error, info) {
    console.error('[FixIT] Unhandled render error:', error, info?.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const isDev = typeof import.meta !== 'undefined' && import.meta.env?.DEV;
    const errText = String(this.state.error?.message || this.state.error || '');
    const isDynamicImportError =
      /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Outdated Optimize Dep/i.test(
        errText
      );
    return (
      <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '32px 16px' }}>
        <div style={{ maxWidth: '520px', width: '100%', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '32px', textAlign: 'center', boxShadow: 'var(--shadow-card)' }}>
          <div style={{ width: '56px', height: '56px', borderRadius: '16px', background: '#fef2f2', color: '#dc2626', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
            <AlertTriangle size={28} />
          </div>
          <h2 style={{ fontSize: '20px', fontWeight: '700', color: '#0f172a', margin: '0 0 8px 0' }}>Something went wrong</h2>
          <p style={{ fontSize: '14px', color: '#64748b', lineHeight: 1.5, margin: '0 0 20px 0' }}>
            This section failed to load. Your filed requests and drafts are safe — try reloading the view.
          </p>
          {isDev && this.state.error && (
            <pre style={{ textAlign: 'left', fontSize: '11px', color: '#dc2626', background: '#fef2f2', borderRadius: '6px', padding: '10px', overflowX: 'auto', marginBottom: '16px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {errText}
            </pre>
          )}
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => window.location.reload()}
            >
              <RotateCcw size={15} /> Reload Page
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (isDynamicImportError) {
                  window.location.reload();
                } else {
                  this.setState({ hasError: false, error: null });
                }
              }}
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    );
  }
}

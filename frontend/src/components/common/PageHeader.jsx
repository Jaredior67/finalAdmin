import React from 'react';
import { ChevronRight, ArrowLeft } from 'lucide-react';

export const PageHeader = ({ breadcrumbs = [], title, description, action, onBack, showBackButton, backLabel = 'Back', style, titleStyle }) => {
  const handleBack = () => {
    if (typeof onBack === 'function') {
      onBack();
    } else if (window.history && window.history.length > 1) {
      window.history.back();
    }
  };

  const shouldShowBack = Boolean(onBack || showBackButton);
  const lastCrumb = breadcrumbs && breadcrumbs.length > 0
    ? String(breadcrumbs[breadcrumbs.length - 1] || '').trim().toLowerCase()
    : '';
  const normalizedTitle = String(title || '').trim().toLowerCase();
  const isDuplicateOfBreadcrumb = Boolean(lastCrumb && normalizedTitle && lastCrumb === normalizedTitle);
  const showTitle = Boolean(title) && !isDuplicateOfBreadcrumb;
  const hasMainRow = Boolean(shouldShowBack || showTitle || description || action);

  return (
    <div className="page-header page-header--component" style={{ marginBottom: showTitle ? '24px' : '14px', display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '8px', ...style }}>
      {/* Breadcrumbs */}
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px', fontSize: '14px', color: '#64748b', fontWeight: '500' }}>
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <ChevronRight size={14} color="#94a3b8" />}
              <span style={{ color: idx === breadcrumbs.length - 1 ? '#001f9c' : '#64748b', fontWeight: idx === breadcrumbs.length - 1 ? '600' : '500' }}>
                {crumb}
              </span>
            </React.Fragment>
          ))}
        </nav>
      )}

      {/* Main Title Row */}
      {hasMainRow && (
      <div className="page-header-main" style={{ width: '100%', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
        <div className="page-header-title-group" style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: '1 1 auto', flexWrap: 'wrap' }}>
          {shouldShowBack && (
            <button
              type="button"
              className="page-header-back-btn"
              onClick={handleBack}
              aria-label={backLabel || 'Go back'}
              title={backLabel || 'Go back to previous page'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                background: 'var(--bg-card)',
                color: '#334155',
                fontSize: '13.5px',
                fontWeight: '600',
                cursor: 'pointer',
                boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                transition: 'all 0.15s ease',
                flexShrink: 0
              }}
            >
              <ArrowLeft size={17} />
              <span>{backLabel}</span>
            </button>
          )}
          <div style={{ minWidth: 0, flex: '1 1 200px' }}>
            {showTitle && (
              <h1 className="page-title" style={{ ...titleStyle }}>
                {title}
              </h1>
            )}
            {description && (
              <p className="page-subtitle" style={{ fontSize: '13.5px', color: '#64748b', margin: 0, fontWeight: '400', lineHeight: 1.4 }}>
                {description}
              </p>
            )}
          </div>
        </div>

        {action && (
          <div className="page-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {action}
          </div>
        )}
      </div>
      )}
    </div>
  );
};

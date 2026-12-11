import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Pagination — clean, understated pager bar matching the FixIT PDAS system:
 *   [Showing X–Y of Z label]   [< Prev  1  2  3  Next >]   [Rows 5 ▾]
 *
 * Page numbers use a crisp bottom indicator bar for the active page and
 * subtle hover states, keeping institutional tables uncluttered.
 */
export function Pagination({
  page,
  totalPages,
  onPageChange,
  pageSize,
  onPageSizeChange,
  total,
  itemLabel = 'records',
}) {
  if (!total || totalPages < 1) return null;

  const safePage = Math.min(Math.max(page, 1), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, total);

  /* Build page-number list: show all pages up to 7, and never replace a single page with an ellipsis */
  const numbers = [];
  if (totalPages <= 7) {
    for (let p = 1; p <= totalPages; p++) {
      numbers.push(p);
    }
  } else {
    const kept = new Set([1, totalPages]);
    for (let p = Math.max(1, safePage - 1); p <= Math.min(totalPages, safePage + 1); p++) {
      kept.add(p);
    }
    const sorted = Array.from(kept).sort((a, b) => a - b);
    for (const p of sorted) {
      const prev = numbers[numbers.length - 1];
      if (typeof prev === 'number') {
        if (p - prev === 2) {
          numbers.push(prev + 1);
        } else if (p - prev > 2) {
          numbers.push('…');
        }
      }
      numbers.push(p);
    }
  }

  const pageBtnStyle = (active) => ({
    position: 'relative',
    minWidth: '30px',
    height: '32px',
    padding: '0 8px',
    border: 'none',
    borderRadius: '6px',
    background: 'transparent',
    color: active ? '#071746' : 'var(--text-secondary, #475569)',
    fontSize: '13px',
    fontWeight: active ? '700' : '500',
    cursor: active ? 'default' : 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'color 0.15s ease, background 0.15s ease',
  });

  const navBtnStyle = (disabled) => ({
    height: '32px',
    padding: '0 8px',
    border: 'none',
    borderRadius: '6px',
    background: 'transparent',
    color: disabled ? 'var(--text-muted, #94a3b8)' : '#071746',
    fontSize: '12.5px',
    fontWeight: '600',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.45 : 1,
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    transition: 'color 0.15s ease, background 0.15s ease',
  });

  return (
    <div
      className="pagination-bar"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        flexWrap: 'wrap',
        width: '100%',
      }}
    >
      {/* Left: range summary */}
      <div className="pagination-summary" style={{ fontSize: '12.5px', fontWeight: '500', color: 'var(--text-muted, #64748b)', flexShrink: 0 }}>
        Showing{' '}
        <span style={{ fontWeight: '700', color: 'var(--text-primary, #0f172a)' }}>{start}</span>
        {'\u2013'}
        <span style={{ fontWeight: '700', color: 'var(--text-primary, #0f172a)' }}>{end}</span>
        {' of '}
        <span style={{ fontWeight: '700', color: 'var(--text-primary, #0f172a)' }}>{total}</span>
        {' '}{itemLabel}
      </div>

      {/* Centre + Right: underlined page numbers + Prev/Next + optional Rows selector */}
      <div className="pagination-controls" style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
        <nav aria-label="Table pagination" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            className="pagination-nav-btn"
            style={navBtnStyle(safePage <= 1)}
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            aria-label="Previous page"
            title="Previous page"
          >
            <ChevronLeft size={14} />
            <span>Prev</span>
          </button>

          {numbers.map((p, i) =>
            p === '…' ? (
              <span
                key={`gap-${i}`}
                style={{ color: 'var(--text-muted, #94a3b8)', padding: '0 4px', fontSize: '13px', userSelect: 'none' }}
              >
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                className={`pagination-page-btn${p === safePage ? ' is-active' : ''}`}
                style={pageBtnStyle(p === safePage)}
                onClick={() => onPageChange(p)}
                aria-label={`Page ${p}`}
                aria-current={p === safePage ? 'page' : undefined}
              >
                <span>{p}</span>
                {p === safePage && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: '6px',
                      right: '6px',
                      bottom: '2px',
                      height: '2.5px',
                      borderRadius: '999px',
                      background: '#071746',
                    }}
                  />
                )}
              </button>
            )
          )}

          <button
            type="button"
            className="pagination-nav-btn"
            style={navBtnStyle(safePage >= totalPages)}
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            aria-label="Next page"
            title="Next page"
          >
            <span>Next</span>
            <ChevronRight size={14} />
          </button>
        </nav>

        {onPageSizeChange && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              fontSize: '12.5px',
              fontWeight: '500',
              color: 'var(--text-muted, #64748b)',
              flexShrink: 0,
            }}
          >
            <span>Rows</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              aria-label="Rows per page"
              style={{
                height: '30px',
                padding: '0 8px',
                fontSize: '12.5px',
                fontWeight: '600',
                color: 'var(--text-primary, #1e293b)',
                background: 'var(--bg-card, #ffffff)',
                border: '1px solid var(--border-subtle, #cbd5e1)',
                borderRadius: '6px',
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              {[5, 10, 20, 50].map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );
}

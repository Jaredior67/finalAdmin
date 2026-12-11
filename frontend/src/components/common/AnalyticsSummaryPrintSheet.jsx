import React from 'react';
import isatuLogo from '../../assets/isatu-logo.png';

/**
 * Printable institutional A4 summary report for PDAS & Campus Administrator Analytics.
 * Rendered off-screen or inside a hidden print wrapper and passed to printElement().
 */
export const AnalyticsSummaryPrintSheet = React.forwardRef(function AnalyticsSummaryPrintSheet(
  {
    title = 'PDAS Facility Maintenance Summary Report',
    subtitle = 'ISAT U Dumangas Campus — Planning, Development & Auxiliary Services',
    scopeLabel = 'All Records',
    generatedDate = '',
    kpis = [],
    primaryBreakdownTitle = 'Requests by Trade Category',
    primaryBreakdown = [],
    secondaryBreakdownTitle = 'Requests by Status',
    secondaryBreakdown = [],
    preparedBy = 'PDAS Administration',
  },
  ref
) {
  return (
    <div
      ref={ref}
      style={{
        background: '#ffffff',
        color: '#0f172a',
        width: '794px',
        padding: '32px 40px',
        boxSizing: 'border-box',
        fontFamily: '"Segoe UI", Arial, sans-serif',
        fontSize: '12px',
        lineHeight: 1.45,
      }}
    >
      {/* Institutional Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          borderBottom: '2px solid #001f9c',
          paddingBottom: '12px',
          marginBottom: '18px',
        }}
      >
        <img
          src={isatuLogo}
          alt="ISAT U Seal"
          style={{ width: '54px', height: '54px', objectFit: 'contain', flexShrink: 0 }}
        />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#475569' }}>
            Republic of the Philippines · Iloilo Science and Technology University
          </div>
          <div style={{ fontSize: '16px', fontWeight: '800', color: '#071746', marginTop: '2px' }}>
            {title}
          </div>
          <div style={{ fontSize: '11.5px', color: '#475569' }}>{subtitle}</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: '11px', color: '#475569' }}>
          <div><strong>Generated:</strong> {generatedDate || new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
          <div><strong>Scope:</strong> {scopeLabel}</div>
        </div>
      </div>

      {/* KPI Summary Grid */}
      {kpis.length > 0 && (
        <div style={{ marginBottom: '20px' }}>
          <div style={{ fontSize: '12px', fontWeight: '700', color: '#071746', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '8px' }}>
            Key Performance Summary
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #cbd5e1' }}>
            <tbody>
              <tr>
                {kpis.map((item) => (
                  <td
                    key={item.label}
                    style={{
                      border: '1px solid #cbd5e1',
                      padding: '10px 12px',
                      textAlign: 'center',
                      verticalAlign: 'top',
                    }}
                  >
                    <div style={{ fontSize: '10px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
                      {item.label}
                    </div>
                    <div style={{ fontSize: '20px', fontWeight: '800', color: '#0f172a', marginTop: '4px' }}>
                      {item.value}
                    </div>
                    {item.sub && (
                      <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>{item.sub}</div>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Breakdown Tables */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '18px', marginBottom: '24px' }}>
        <div>
          <div style={{ fontSize: '12px', fontWeight: '700', color: '#071746', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '8px' }}>
            {primaryBreakdownTitle}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #cbd5e1', fontSize: '11.5px' }}>
            <thead>
              <tr style={{ background: '#e2e8f0' }}>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'left' }}>Label</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right', width: '64px' }}>Count</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right', width: '64px' }}>Share</th>
              </tr>
            </thead>
            <tbody>
              {primaryBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={3} style={{ padding: '10px', textAlign: 'center', color: '#64748b' }}>No records in scope</td>
                </tr>
              ) : (
                primaryBreakdown.map((row) => (
                  <tr key={row.name}>
                    <td style={{ border: '1px solid #cbd5e1', padding: '5px 8px' }}>{row.name}</td>
                    <td style={{ border: '1px solid #cbd5e1', padding: '5px 8px', textAlign: 'right', fontWeight: '600' }}>{row.count}</td>
                    <td style={{ border: '1px solid #cbd5e1', padding: '5px 8px', textAlign: 'right', color: '#475569' }}>{row.pct}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div>
          <div style={{ fontSize: '12px', fontWeight: '700', color: '#071746', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '8px' }}>
            {secondaryBreakdownTitle}
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid #cbd5e1', fontSize: '11.5px' }}>
            <thead>
              <tr style={{ background: '#e2e8f0' }}>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'left' }}>Status / Metric</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right', width: '80px' }}>Value</th>
              </tr>
            </thead>
            <tbody>
              {secondaryBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={2} style={{ padding: '10px', textAlign: 'center', color: '#64748b' }}>No records in scope</td>
                </tr>
              ) : (
                secondaryBreakdown.map((row) => (
                  <tr key={row.name}>
                    <td style={{ border: '1px solid #cbd5e1', padding: '5px 8px' }}>{row.name}</td>
                    <td style={{ border: '1px solid #cbd5e1', padding: '5px 8px', textAlign: 'right', fontWeight: '600' }}>{row.value}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer */}
      <div
        style={{
          borderTop: '1px solid #cbd5e1',
          paddingTop: '12px',
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '10.5px',
          color: '#64748b',
        }}
      >
        <span>Prepared via FixIT PDAS Facility Management System</span>
        <span>Prepared by: <strong>{preparedBy}</strong></span>
      </div>
    </div>
  );
});

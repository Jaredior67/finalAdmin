import React, { useState, useEffect, useCallback, useRef } from 'react';
import { BarChart3, CheckCircle2, Clock, Download, Filter, RotateCcw, WifiOff, Calendar } from 'lucide-react';
import { useData, toLocalISODate } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { apiGetJobRequests } from '../../backend/api';
import { TableSkeleton } from '../../components/common/Skeleton';
import { EmptyState } from '../../components/common/EmptyState';
import { FormField, TextInput, SelectInput } from '../../components/ui/FormField';
import { PageHeader } from '../../components/common/PageHeader';
import { PrintActionControls } from '../../components/common/PrintActionControls';
import { AnalyticsSummaryPrintSheet } from '../../components/common/AnalyticsSummaryPrintSheet';
import { printElement } from '../../utils/print';

// Backend (MySQL) rows use snake_case — normalize to the report shape.
const mapJobRow = (r) => ({
  controlNo: r.ticket_no || r.controlNo,
  date: String(r.created_at || r.date || '').slice(0, 10),
  location: [r.building, r.room].filter(Boolean).join(' - ') || r.location || '—',
  category: r.category || 'General',
  urgency: r.urgency_level || r.urgency || 'Medium Risk',
  status: r.status,
  requestType: r.request_type || r.requestType || 'Standard Request',
  requestedBy: r.requester_name || r.requestedBy || '—',
});

const fmtMonth = (ym) => {
  const d = new Date(`${ym}-01T00:00:00`);
  return Number.isNaN(d.getTime()) ? ym : d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
};

/* ── Shared card style — matches ExecutiveDashboard stat cards ── */
const statCardStyle = (borderColor) => ({
  background: '#ffffff',
  borderRadius: '10px',
  padding: '14px 16px',
  border: '1px solid #e2e8f0',
  borderLeft: `3px solid ${borderColor}`,
  boxShadow: 'var(--shadow-subtle)',
  transition: 'box-shadow 0.15s, border-color 0.15s',
});

/* ── Consistent section card — matches dashboard content cards ── */
const sectionCardStyle = {
  background: '#ffffff',
  borderRadius: '14px',
  border: '1px solid #e2e8f0',
  padding: '20px',
  boxShadow: 'var(--shadow-subtle)',
};

export const AnalyticsReports = ({ onBack, backLabel }) => {
  const { requisitions: localRequisitions } = useData();
  const { currentUser } = useAuth();
  const printReportRef = useRef(null);

  // Live backend data with on-device fallback (works offline).
  const [liveRequests, setLiveRequests] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [usingLive, setUsingLive] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const jr = await apiGetJobRequests();
      setLiveRequests((Array.isArray(jr) ? jr : (jr?.rows || [])).map(mapJobRow));
      setUsingLive(true);
    } catch (err) {
      setLoadError(err.message || 'Could not reach the server.');
      setUsingLive(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadReports(); }, [loadReports]);

  const requisitions = liveRequests || localRequisitions;

  // Monthly totals derived from whichever source is active.
  const monthlyRequestTotals = {};
  requisitions.forEach(r => {
    const m = String(r.date || '').slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(m)) monthlyRequestTotals[m] = (monthlyRequestTotals[m] || 0) + 1;
  });

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');

  const uniqueStatuses = [...new Set(requisitions.map(r => r.status).filter(Boolean))];
  const uniqueLocations = [...new Set(requisitions.map(r => r.location).filter(Boolean))].sort();

  const filteredRequisitions = requisitions.filter(r => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (locationFilter !== 'all' && r.location !== locationFilter) return false;
    if (dateFrom && String(r.date || '') < dateFrom) return false;
    if (dateTo && String(r.date || '') > dateTo) return false;
    return true;
  });

  const isFiltered = dateFrom !== '' || dateTo !== '' || statusFilter !== 'all' || locationFilter !== 'all';

  const resetFilters = () => {
    setDateFrom('');
    setDateTo('');
    setStatusFilter('all');
    setLocationFilter('all');
  };

  const categoryCounts = {};
  filteredRequisitions.forEach(r => {
    const name = r.category || 'General';
    categoryCounts[name] = (categoryCounts[name] || 0) + 1;
  });
  const categories = Object.entries(categoryCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count }));

  const totalCatCount = Math.max(filteredRequisitions.length, 1);
  const filteredCompleted = filteredRequisitions.filter(r => r.status === 'Completed').length;
  const filteredActive = filteredRequisitions.filter(r => r.status !== 'Completed' && r.status !== 'Rejected').length;
  const filteredOngoing = filteredRequisitions.filter(r => r.status === 'Ongoing').length;
  const completionRate = filteredRequisitions.length > 0 ? Math.round((filteredCompleted / filteredRequisitions.length) * 100) : 0;

  const buildingVolume = uniqueLocations.map(loc => {
    const count = filteredRequisitions.filter(r => r.location === loc).length;
    return { bldg: loc, count, pct: Math.round((count / totalCatCount) * 100) };
  });
  const exportRequests = () => {
    const headers = ['Tracking Number', 'Date', 'Location', 'Category', 'Request Type', 'Urgency', 'Status', 'Requested By'];
    const rows = filteredRequisitions.map(request => [
      request.controlNo,
      request.date,
      request.location,
      request.category,
      request.requestType || 'Standard Request',
      request.urgency,
      request.status,
      request.requestedBy
    ]);
    const csv = [headers, ...rows]
      .map(row => row.map(value => `"${String(value || '').replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    link.download = `pdas-requests-${toLocalISODate(new Date())}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingTop: '16px' }}>

      {/* Page Header — same component the dashboard uses */}
      <PageHeader
        breadcrumbs={['Management', 'Reports & Summary']}
        title="Reports & Summary"
        description="Request volumes, completion rates, and location breakdowns"
        onBack={onBack}
        backLabel={backLabel}
        action={
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <PrintActionControls
              onPrint={(opts) => printElement(printReportRef.current, opts)}
              title="PDAS Facility Maintenance Summary Report"
              filename={`PDAS_Summary_Report_${toLocalISODate(new Date())}.pdf`}
              label="Print Summary"
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={exportRequests}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Download size={15} />
              Export CSV
            </button>
          </div>
        }
      />

      {/* Loading state */}
      {loading && (
        <div style={sectionCardStyle}>
          <TableSkeleton rows={4} cols={3} />
        </div>
      )}

      {/* Offline fallback banner */}
      {!loading && !usingLive && (
        <div role="status" style={{
          display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap',
          background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '14px',
          padding: '14px 20px'
        }}>
          <WifiOff size={16} color="#b45309" />
          <span style={{ fontSize: '13px', fontWeight: '500', color: '#92400e', flex: '1 1 auto', minWidth: '200px' }}>
            Could not connect to the system{loadError ? ` (${loadError})` : ''}. Showing saved records.
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadReports}>
            Retry
          </button>
        </div>
      )}

      {/* Empty state */}
      {!loading && usingLive && requisitions.length === 0 && (
        <EmptyState
          title="No requests recorded yet"
          description="Filed requests will appear here with live totals and breakdowns."
        />
      )}

      {/* ── Filter Report — at top so all KPIs & charts below respond to filters ── */}
      {!loading && (requisitions.length > 0 || !usingLive) && (
        <div style={{ ...sectionCardStyle, padding: '16px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <Filter size={15} color="#001f9c" />
            <span style={{ fontSize: '14px', fontWeight: '700', color: '#0f172a' }}>Filter Report</span>
            <span style={{ fontSize: '12px', fontWeight: '400', color: '#64748b' }}>
              Showing {filteredRequisitions.length} of {requisitions.length} requests
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
            <FormField label="Date from" htmlFor="report-date-from" style={{ marginBottom: 0 }}>
              <TextInput
                id="report-date-from"
                type="date"
                value={dateFrom}
                max={dateTo || undefined}
                onChange={(e) => setDateFrom(e.target.value)}
                style={{ height: '38px' }}
              />
            </FormField>
            <FormField label="Date to" htmlFor="report-date-to" style={{ marginBottom: 0 }}>
              <TextInput
                id="report-date-to"
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                onChange={(e) => setDateTo(e.target.value)}
                style={{ height: '38px' }}
              />
            </FormField>
            <FormField label="Status" htmlFor="report-status" style={{ marginBottom: 0 }}>
              <SelectInput
                id="report-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{ height: '38px', minWidth: '170px' }}
              >
                <option value="all">All statuses</option>
                {uniqueStatuses.map(s => <option key={s} value={s}>{s}</option>)}
              </SelectInput>
            </FormField>
            <FormField label="Location" htmlFor="report-location" style={{ marginBottom: 0 }}>
              <SelectInput
                id="report-location"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                style={{ height: '38px', minWidth: '200px' }}
              >
                <option value="all">All locations</option>
                {uniqueLocations.map(l => <option key={l} value={l}>{l}</option>)}
              </SelectInput>
            </FormField>
            {isFiltered && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters} style={{ height: '38px' }}>
                <RotateCcw size={14} /> Reset
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Stat Cards — 4 distinct KPIs ── */}
      {!loading && (requisitions.length > 0 || !usingLive) && (
        <div className="admin-stats-grid role-kpi-grid" style={{ display: 'grid', gap: '10px' }}>
          {/* Total Requests */}
          <div
            style={statCardStyle('#001f9c')}
            onMouseEnter={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-hover)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-subtle)'; }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Total Requests</span>
              <Filter size={18} color="#001f9c" />
            </div>
            <div style={{ fontSize: '28px', fontWeight: '700', color: '#0f172a', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{filteredRequisitions.length}</div>
            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>of {requisitions.length} total requests</div>
          </div>

          {/* Completion Rate */}
          <div
            style={statCardStyle('#10b981')}
            onMouseEnter={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-hover)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-subtle)'; }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Completion Rate</span>
              <CheckCircle2 size={18} color="#059669" />
            </div>
            <div style={{ fontSize: '28px', fontWeight: '700', color: completionRate > 0 ? '#047857' : '#0f172a', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{completionRate}%</div>
            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>{filteredCompleted} of {filteredRequisitions.length} completed</div>
          </div>

          {/* Categories */}
          <div
            style={statCardStyle('#f59e0b')}
            onMouseEnter={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-hover)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-subtle)'; }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Categories</span>
              <BarChart3 size={18} color="#d97706" />
            </div>
            <div style={{ fontSize: '28px', fontWeight: '700', color: '#0f172a', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{categories.length}</div>
            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>service types tracked</div>
          </div>

          {/* Active Requests */}
          <div
            style={statCardStyle('#2563eb')}
            onMouseEnter={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-hover)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-subtle)'; }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Active Requests</span>
              <Clock size={18} color="#2563eb" />
            </div>
            <div style={{ fontSize: '28px', fontWeight: '700', color: '#0f172a', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{filteredActive}</div>
            <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>{filteredOngoing} ongoing work orders</div>
          </div>
        </div>
      )}

      {/* ── Monthly Volume Strip — same card treatment as dashboard ── */}
      {!loading && (requisitions.length > 0 || !usingLive) && Object.keys(monthlyRequestTotals).length > 0 && (
        <div style={sectionCardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Calendar size={18} color="#001f9c" />
              <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a', margin: 0 }}>Requests per Month</h3>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {Object.entries(monthlyRequestTotals).sort(([a], [b]) => b.localeCompare(a)).map(([month, count]) => {
              const maxCount = Math.max(...Object.values(monthlyRequestTotals), 1);
              const pct = Math.round((count / maxCount) * 100);
              return (
                <div key={month} style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                  <span style={{ fontSize: '13px', fontWeight: '600', color: '#334155', minWidth: '90px' }}>{fmtMonth(month)}</span>
                  <div style={{ flex: 1, height: '8px', background: 'var(--bg-muted)', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.max(pct, 4)}%`, height: '100%', background: '#001f9c', borderRadius: '4px', transition: 'width 0.3s ease' }}></div>
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: '700', color: '#0f172a', minWidth: '80px', textAlign: 'right' }}>{count} requests</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Breakdown Charts — two-column grid matching dashboard layout ── */}
      {!loading && (requisitions.length > 0 || !usingLive) && (
      <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '20px' }}>
        {/* Category Breakdown */}
        <div style={sectionCardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <BarChart3 size={18} color="#001f9c" />
            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a', margin: 0 }}>Requests by Category</h3>
          </div>
          {categories.length === 0 && (
            <p style={{ color: '#64748b', fontSize: '13px', margin: 0 }}>No requests match the current filters.</p>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {categories.map(cat => {
              const pct = Math.round((cat.count / totalCatCount) * 100);
              return (
                <div key={cat.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: '500', marginBottom: '6px' }}>
                    <span style={{ color: '#0f172a' }}>{cat.name}</span>
                    <span style={{ color: '#64748b' }}>{cat.count} requests ({pct}%)</span>
                  </div>
                  <div style={{ width: '100%', height: '8px', background: 'var(--bg-muted)', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.max(pct, 4)}%`, height: '100%', background: '#001f9c', borderRadius: '4px', transition: 'width 0.3s ease' }}></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Building Request Volume */}
        <div style={sectionCardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <BarChart3 size={18} color="#6366f1" />
            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a', margin: 0 }}>Requests by Campus Building</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {buildingVolume.length === 0 && (
              <p style={{ color: '#64748b', fontSize: '13px', margin: 0 }}>No requests match the current filters.</p>
            )}
            {buildingVolume.map(b => (
              <div key={b.bldg}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: '600', marginBottom: '6px' }}>
                  <span style={{ color: '#0f172a' }}>{b.bldg}</span>
                  <span style={{ color: '#64748b' }}>{b.count} requests</span>
                </div>
                <div style={{ width: '100%', height: '8px', background: 'var(--bg-muted)', borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.max(b.pct, 4)}%`, height: '100%', background: '#6366f1', borderRadius: '4px', transition: 'width 0.3s ease' }}></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      </>
      )}

      {/* Off-screen Printable Institutional Summary Sheet */}
      <div style={{ position: 'fixed', left: '-10000px', top: 0, pointerEvents: 'none' }} aria-hidden="true">
        <AnalyticsSummaryPrintSheet
          ref={printReportRef}
          title="PDAS Facility Maintenance Summary Report"
          scopeLabel={isFiltered ? `${dateFrom || 'Start'} to ${dateTo || 'Present'}${statusFilter !== 'all' ? ` · ${statusFilter}` : ''}${locationFilter !== 'all' ? ` · ${locationFilter}` : ''}` : 'All Active Records'}
          kpis={[
            { label: 'Requests in View', value: filteredRequisitions.length, sub: `of ${requisitions.length} total` },
            { label: 'Completed', value: filteredCompleted, sub: `${completionRate}% completion rate` },
            { label: 'Ongoing', value: filteredOngoing },
            { label: 'Categories', value: categories.length, sub: 'service types' },
          ]}
          primaryBreakdownTitle="Requests by Trade Category"
          primaryBreakdown={categories.map(c => ({
            name: c.name,
            count: c.count,
            pct: Math.round((c.count / totalCatCount) * 100),
          }))}
          secondaryBreakdownTitle="Requests by Status"
          secondaryBreakdown={uniqueStatuses.map(st => ({
            name: st,
            value: filteredRequisitions.filter(r => r.status === st).length,
          }))}
          preparedBy={currentUser?.name || 'PDAS Director'}
        />
      </div>
    </div>
  );
};

import React, { useState, useMemo, useRef } from 'react';
import {
    Landmark,
    CheckCircle2,
    AlertTriangle,
    Download,
    Filter,
    Building,
    Calendar,
    Layers
} from 'lucide-react';
import { useData, toLocalISODate } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { PageHeader } from '../../components/common/PageHeader';
import { PrintActionControls } from '../../components/common/PrintActionControls';
import { AnalyticsSummaryPrintSheet } from '../../components/common/AnalyticsSummaryPrintSheet';
import { printElement } from '../../utils/print';

const statCardStyle = (accentColor) => ({
    background: '#ffffff',
    borderRadius: '12px',
    padding: '16px 18px',
    border: '1px solid #e2e8f0',
    borderLeft: `4px solid ${accentColor}`,
    boxShadow: 'var(--shadow-subtle, 0 1px 3px rgba(0,0,0,0.05))',
    transition: 'transform 0.2s ease, box-shadow 0.2s ease',
    cursor: 'default',
});

const sectionCardStyle = {
    background: '#ffffff',
    borderRadius: '14px',
    border: '1px solid #e2e8f0',
    padding: '22px',
    boxShadow: 'var(--shadow-subtle, 0 1px 3px rgba(0,0,0,0.05))',
};

export const CampusAdminAnalytics = ({ onBack, backLabel }) => {
    const { requisitions = [] } = useData();
    const { currentUser } = useAuth();
    const printReportRef = useRef(null);

    const [dateRange, setDateRange] = useState('all'); // 'all' | '30' | '90' | 'year'
    const [departmentFilter, setDepartmentFilter] = useState('all');

    // Filter requests according to time window
    const filteredRequisitions = useMemo(() => {
        let list = requisitions.filter(r => !r.isArchived);

        if (dateRange !== 'all') {
            const now = new Date();
            const cutoffDays = dateRange === '30' ? 30 : dateRange === '90' ? 90 : 365;
            const cutoff = new Date(now.getTime() - cutoffDays * 24 * 60 * 60 * 1000);
            list = list.filter(r => {
                if (!r.date) return true;
                const d = new Date(r.date);
                return isNaN(d.getTime()) || d >= cutoff;
            });
        }

        if (departmentFilter !== 'all') {
            list = list.filter(r => (r.department || r.office || 'Unknown') === departmentFilter);
        }

        return list;
    }, [requisitions, dateRange, departmentFilter]);

    // Governance & Approvals Metrics
    const totalRequisitions = filteredRequisitions.length;

    // Requisitions that reached campus administrator level
    const campusAdminPool = useMemo(() => {
        return filteredRequisitions.filter(r =>
            r.campus_admin_approved ||
            r.campusAdminApproved ||
            r.status === 'Approved' ||
            r.status === 'Pending Final Approval' ||
            r.status === 'Awaiting Signatures' ||
            r.finalAction?.status === 'Approved' ||
            r.rejectionStage === 'approver' ||
            (r.status === 'Completed' || r.status === 'Ongoing')
        );
    }, [filteredRequisitions]);

    const approvedCount = campusAdminPool.filter(r =>
        r.campus_admin_approved || r.campusAdminApproved || r.status === 'Approved' || r.status === 'Ongoing' || r.status === 'Completed' || r.finalAction?.status === 'Approved'
    ).length;

    const pendingApprovalsCount = filteredRequisitions.filter(r =>
        r.status === 'Pending Final Approval' || r.status === 'Awaiting Signatures'
    ).length;

    const returnedByApproverCount = filteredRequisitions.filter(r =>
        r.rejectionStage === 'approver' || r.status === 'Returned'
    ).length;

    const approvalRate = campusAdminPool.length > 0
        ? Math.round((approvedCount / campusAdminPool.length) * 100)
        : 100;

    // Department Breakdown
    const departmentStats = useMemo(() => {
        const counts = {};
        filteredRequisitions.forEach(r => {
            const dept = r.department || r.office || 'General Campus';
            counts[dept] = (counts[dept] || 0) + 1;
        });
        return Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .map(([name, count]) => ({
                name,
                count,
                percentage: totalRequisitions > 0 ? Math.round((count / totalRequisitions) * 100) : 0
            }));
    }, [filteredRequisitions, totalRequisitions]);

    // Unique departments for filter
    const departmentsList = useMemo(() => {
        const set = new Set(requisitions.map(r => r.department || r.office || 'General Campus').filter(Boolean));
        return Array.from(set).sort();
    }, [requisitions]);

    const completedCount = filteredRequisitions.filter(r => r.status === 'Completed').length;
    const ongoingCount = filteredRequisitions.filter(r => r.status === 'Ongoing').length;

    // Export Executive Summary
    const handleExportCSV = () => {
        const headers = ['Tracking No', 'Department', 'Category', 'Urgency', 'Date Filed', 'Current Status', 'Approval Status'];
        const rows = filteredRequisitions.map(r => [
            `"${r.controlNo || r.id || '—'}"`,
            `"${r.department || r.office || 'General Campus'}"`,
            `"${r.category || 'General'}"`,
            `"${r.urgency || 'Normal'}"`,
            `"${r.date || '—'}"`,
            `"${r.status || '—'}"`,
            `"${r.campusAdminApproved ? 'Approved by Campus Administrator' : r.status === 'Pending Final Approval' ? 'Awaiting Campus Administrator' : 'In Review Chain'}"`
        ]);

        const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement('a');
        link.setAttribute('href', encodedUri);
        link.setAttribute('download', `CampusAdmin_Analytics_${toLocalISODate()}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '22px', paddingTop: '16px', fontFamily: "'Inter', sans-serif" }}>
            {/* Page Header */}
            <PageHeader
                breadcrumbs={['Management', 'Reports & Summary']}
                title="Reports & Summary"
                description="Overview of campus facility requests, final approvals, and department volume."
                onBack={onBack}
                backLabel={backLabel}
                action={
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <PrintActionControls
                            onPrint={(opts) => printElement(printReportRef.current, opts)}
                            title="Campus Executive Maintenance Summary Report"
                            filename={`Campus_Executive_Summary_${toLocalISODate(new Date())}.pdf`}
                            label="Print Summary"
                        />
                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={handleExportCSV}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: '600' }}
                        >
                            <Download size={15} /> Export CSV
                        </button>
                    </div>
                }
            />

            {/* Filter Toolbar */}
            <div style={{
                ...sectionCardStyle,
                padding: '14px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '14px'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Filter size={16} color="#001f9c" />
                    <span style={{ fontSize: '13.5px', fontWeight: '700', color: '#0f172a' }}>Scope &amp; Period Filter:</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Calendar size={14} color="#64748b" />
                        <select
                            value={dateRange}
                            onChange={(e) => setDateRange(e.target.value)}
                            className="form-select"
                            style={{ fontSize: '12.5px', padding: '5px 10px', borderRadius: '6px' }}
                        >
                            <option value="all">All Time Records</option>
                            <option value="30">Last 30 Days</option>
                            <option value="90">Last Quarter (90 Days)</option>
                            <option value="year">Past 12 Months</option>
                        </select>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Building size={14} color="#64748b" />
                        <select
                            value={departmentFilter}
                            onChange={(e) => setDepartmentFilter(e.target.value)}
                            className="form-select"
                            style={{ fontSize: '12.5px', padding: '5px 10px', borderRadius: '6px' }}
                        >
                            <option value="all">All Departments / Offices</option>
                            {departmentsList.map(dept => (
                                <option key={dept} value={dept}>{dept}</option>
                            ))}
                        </select>
                    </div>
                </div>
            </div>

            {/* Top Executive KPI Grid */}
            <div className="role-kpi-grid" style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: '14px'
            }}>
                {/* Total Campus Requisitions */}
                <div style={statCardStyle('#001f9c')}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                            Total Campus Requests
                        </span>
                        <Layers size={18} color="#001f9c" />
                    </div>
                    <div style={{ fontSize: '30px', fontWeight: '800', color: '#0f172a', lineHeight: 1 }}>
                        {totalRequisitions}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '6px' }}>
                        Facilities &amp; maintenance tickets
                    </div>
                </div>

                {/* Executive Approvals Rate */}
                <div style={statCardStyle('#059669')}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                            Final Approval Rate
                        </span>
                        <CheckCircle2 size={18} color="#059669" />
                    </div>
                    <div style={{ fontSize: '30px', fontWeight: '800', color: '#059669', lineHeight: 1 }}>
                        {approvalRate}%
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '6px' }}>
                        {approvedCount} approved of {campusAdminPool.length} endorsed
                    </div>
                </div>

                {/* Pending Executive Action */}
                <div style={statCardStyle(pendingApprovalsCount > 0 ? '#d97706' : '#10b981')}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                            Awaiting Campus Administrator
                        </span>
                        <Landmark size={18} color={pendingApprovalsCount > 0 ? '#d97706' : '#10b981'} />
                    </div>
                    <div style={{ fontSize: '30px', fontWeight: '800', color: pendingApprovalsCount > 0 ? '#b45309' : '#047857', lineHeight: 1 }}>
                        {pendingApprovalsCount}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '6px' }}>
                        {pendingApprovalsCount > 0 ? 'Action required in final approval queue' : 'All endorsed tickets resolved'}
                    </div>
                </div>

                {/* Returned for Revision */}
                <div style={statCardStyle('#dc2626')}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <span style={{ fontSize: '11px', fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                            Returned for Revision
                        </span>
                        <AlertTriangle size={18} color="#dc2626" />
                    </div>
                    <div style={{ fontSize: '30px', fontWeight: '800', color: returnedByApproverCount > 0 ? '#b91c1c' : '#0f172a', lineHeight: 1 }}>
                        {returnedByApproverCount}
                    </div>
                    <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '6px' }}>
                        Sent back to PDAS or requester
                    </div>
                </div>
            </div>

            {/* Department Distribution Panel */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '20px' }}>
                {/* Department / College Request Distribution */}
                <div style={sectionCardStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Building size={18} color="#001f9c" />
                            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#0f172a', margin: 0 }}>
                                Requisitions by College / Department
                            </h3>
                        </div>
                        <span style={{ fontSize: '12px', color: '#64748b', fontWeight: '600' }}>
                            {departmentStats.length} Academic &amp; Admin Units
                        </span>
                    </div>

                    {departmentStats.length === 0 ? (
                        <div style={{ padding: '30px 0', textAlign: 'center', color: '#94a3b8' }}>
                            No department records match current scope.
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            {departmentStats.slice(0, 7).map((dept) => (
                                <div key={dept.name} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                                        <span style={{ fontWeight: '600', color: '#1e293b' }}>{dept.name}</span>
                                        <span style={{ fontWeight: '700', color: '#001f9c' }}>
                                            {dept.count} <span style={{ fontWeight: '400', color: '#64748b' }}>({dept.percentage}%)</span>
                                        </span>
                                    </div>
                                    <div style={{ width: '100%', height: '8px', background: 'var(--bg-sunken)', borderRadius: '4px', overflow: 'hidden' }}>
                                        <div
                                            style={{
                                                width: `${Math.max(dept.percentage, 3)}%`,
                                                height: '100%',
                                                background: '#001f9c',
                                                borderRadius: '4px',
                                                transition: 'width 0.4s ease'
                                            }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Off-screen Printable Executive Summary Sheet */}
            <div style={{ position: 'fixed', left: '-10000px', top: 0, pointerEvents: 'none' }} aria-hidden="true">
                <AnalyticsSummaryPrintSheet
                    ref={printReportRef}
                    title="Campus Executive Maintenance Summary Report"
                    subtitle="Office of the Campus Administrator — ISAT U Dumangas Campus"
                    scopeLabel={`${dateRange === 'all' ? 'All Time' : dateRange === '30' ? 'Last 30 Days' : dateRange === '90' ? 'Last 90 Days' : 'Past 12 Months'}${departmentFilter !== 'all' ? ` · ${departmentFilter}` : ''}`}
                    kpis={[
                        { label: 'Total Requests', value: totalRequisitions },
                        { label: 'Approved', value: approvedCount, sub: `${approvalRate}% approval rate` },
                        { label: 'Pending Approval', value: pendingApprovalsCount },
                        { label: 'Completed', value: completedCount, sub: `${ongoingCount} ongoing` },
                    ]}
                    primaryBreakdownTitle="Requests by Department / Office"
                    primaryBreakdown={departmentStats.slice(0, 12).map(d => ({
                        name: d.name,
                        count: d.count,
                        pct: d.percentage,
                    }))}
                    secondaryBreakdownTitle="Governance & Completion Summary"
                    secondaryBreakdown={[
                        { name: 'Reached Campus Admin', value: campusAdminPool.length },
                        { name: 'Approved / Dispatched', value: approvedCount },
                        { name: 'Pending Final Approval', value: pendingApprovalsCount },
                        { name: 'Returned for Revision', value: returnedByApproverCount },
                        { name: 'Ongoing Work Orders', value: ongoingCount },
                        { name: 'Completed Requests', value: completedCount },
                    ]}
                    preparedBy={currentUser?.name || 'Campus Administrator'}
                />
            </div>
        </div>
    );
};

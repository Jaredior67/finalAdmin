import React, { useMemo } from 'react';
import {
  Users,
  ArrowRight,
  Wrench,
  Building,
  Building2,
  AlertTriangle
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { PageHeader } from '../../components/common/PageHeader';
import { DashboardSkeleton, useDelayedLoading } from '../../components/common/Skeleton';
import { formatHeaderDate } from '../../components/common/TimeGreeting';
import { getFirstName } from '../../utils/greeting';

export const SuperAdminDashboard = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const {
    users = [],
    isLoadingUsers = false,
    campusLocations = [],
    orgUnits = []
  } = useData();
  const showSkeleton = useDelayedLoading(Boolean(isLoadingUsers) && users.length === 0);

  // Active users count
  const activeUsersCount = useMemo(() => {
    return users.filter(u => String(u.status || '').toLowerCase() !== 'inactive').length;
  }, [users]);

  // Maintenance & Tech count
  const techCount = useMemo(() => {
    return users.filter(u => {
      const r = String(u.role || u.userType || '').toLowerCase();
      return r === 'maintenance' || r === 'technician';
    }).length;
  }, [users]);

  // Role Distribution
  const roleStats = useMemo(() => {
    const counts = {
      superadmin: 0,
      admin: 0,
      campus_admin: 0,
      faculty: 0,
      staff: 0,
      maintenance: 0
    };
    users.forEach(u => {
      const r = String(u.role || u.userType || '').toLowerCase();
      if (r === 'superadmin' || r === 'super_admin') counts.superadmin++;
      else if (r === 'admin') counts.admin++;
      else if (r === 'campus_admin' || r === 'campus_administrator' || r === 'approver') counts.campus_admin++;
      else if (r === 'faculty') counts.faculty++;
      else if (r === 'staff') counts.staff++;
      else if (r === 'maintenance' || r === 'technician') counts.maintenance++;
      else counts.faculty++;
    });
    return counts;
  }, [users]);

  // Unique Buildings
  const uniqueBuildingsCount = useMemo(() => {
    const set = new Set();
    campusLocations.forEach(loc => {
      if (loc.building) set.add(loc.building.trim().toLowerCase());
    });
    return set.size;
  }, [campusLocations]);

  // QR tagged locations count
  const qrTaggedCount = useMemo(() => {
    return campusLocations.filter(loc => Boolean(loc.qrCodeRef || loc.qr_code || loc.qrCode)).length;
  }, [campusLocations]);

  // Active organizational units (departments & offices) and expired supervisor terms
  const activeOrgUnits = useMemo(() => {
    return orgUnits.filter(u => !u.isArchived);
  }, [orgUnits]);

  const expiredHeadCount = useMemo(() => {
    return activeOrgUnits.filter(u => Boolean(u.isTermExpired)).length;
  }, [activeOrgUnits]);

  const unassignedHeadCount = useMemo(() => {
    return activeOrgUnits.filter(u => !u.supervisorId).length;
  }, [activeOrgUnits]);

  const navigateToUsersWithFilter = (personnelView = 'active', typeFilter = 'all') => {
    try {
      sessionStorage.setItem(
        'fixit_user_management_preset',
        JSON.stringify({ personnelView, typeFilter })
      );
    } catch { /* ignore storage errors */ }
    if (onNavigate) onNavigate('user-management');
  };

  const navigateToOfficesWithFilter = (activeType = 'department', statusFilter = 'all') => {
    try {
      sessionStorage.setItem(
        'fixit_manage_offices_preset',
        JSON.stringify({ activeType, statusFilter })
      );
    } catch { /* ignore storage errors */ }
    if (onNavigate) onNavigate('manage-offices');
  };

  if (showSkeleton) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="sa-dashboard-shell" style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingTop: '16px' }}>
        
        {/* Page Header */}
        <PageHeader
          breadcrumbs={['System Administration', 'Overview']}
          title={`Welcome, ${getFirstName(currentUser, 'Super Administrator')}`}
          description={`User Accounts, Offices, Buildings & System Overview · ${formatHeaderDate(new Date())}`}
        />

        {/* Non-blocking Expired Supervisor Term Alert */}
        {expiredHeadCount > 0 && (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
              padding: '12px 16px',
              borderRadius: '10px',
              background: '#fffbeb',
              border: '1px solid #fde68a',
              color: '#92400e',
              fontSize: '13px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <AlertTriangle size={18} style={{ flexShrink: 0, color: '#d97706' }} />
              <span>
                <strong>Academic Year Term Renewal Needed:</strong>{' '}
                {expiredHeadCount} Immediate Supervisor term{expiredHeadCount === 1 ? '' : 's'} expired. Accounts remain active until renewed.
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => navigateToOfficesWithFilter('all', 'expired')}
              style={{
                background: '#fef3c7',
                color: '#92400e',
                border: '1px solid #fcd34d',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              Review in Manage Offices
            </button>
          </div>
        )}

        {/* KPI Cards Grid */}
        <div className="sa-kpi-grid" style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px'
        }}>
          {/* Card 1: Total Users */}
          <button
            type="button"
            className="sa-kpi-card"
            onClick={() => navigateToUsersWithFilter('active', 'all')}
            style={{
              background: 'var(--bg-card)',
              borderRadius: '14px',
              padding: '20px',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              cursor: 'pointer',
              textAlign: 'left',
              width: '100%',
              transition: 'transform 0.15s ease, box-shadow 0.15s ease',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', width: '100%' }}>
              <span style={{ fontSize: '13px', fontWeight: '600', color: '#64748b' }}>Active Accounts</span>
              <div className="sa-kpi-icon" style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#eff6ff', color: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Users size={20} />
              </div>
            </div>
            <div>
              <div className="sa-kpi-value" style={{ fontSize: '28px', fontWeight: '800', color: '#0f172a', lineHeight: 1.1 }}>
                {activeUsersCount}
              </div>
            </div>
            <div className="sa-kpi-link" style={{ fontSize: '12px', color: '#2563eb', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span>View user directory</span>
              <ArrowRight size={14} />
            </div>
          </button>

          {/* Card 2: Offices & Departments */}
          <button
            type="button"
            className="sa-kpi-card"
            onClick={() => navigateToOfficesWithFilter('all', unassignedHeadCount > 0 ? 'unassigned' : 'all')}
            style={{
              background: 'var(--bg-card)',
              borderRadius: '14px',
              padding: '20px',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              cursor: 'pointer',
              textAlign: 'left',
              width: '100%',
              transition: 'transform 0.15s ease, box-shadow 0.15s ease',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', width: '100%' }}>
              <span style={{ fontSize: '13px', fontWeight: '600', color: '#64748b' }}>Offices &amp; Departments</span>
              <div className="sa-kpi-icon" style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#f5f3ff', color: '#6d28d9', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Building2 size={20} />
              </div>
            </div>
            <div>
              <div className="sa-kpi-value" style={{ fontSize: '28px', fontWeight: '800', color: '#0f172a', lineHeight: 1.1 }}>
                {activeOrgUnits.length}
              </div>
            </div>
            <div className="sa-kpi-link" style={{ fontSize: '12px', color: '#6d28d9', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span>{unassignedHeadCount > 0 ? `${unassignedHeadCount} without head` : 'Manage offices & heads'}</span>
              <ArrowRight size={14} />
            </div>
          </button>

          {/* Card 3: Campus Locations */}
          <button
            type="button"
            className="sa-kpi-card"
            onClick={() => onNavigate && onNavigate('print-labels')}
            style={{
              background: 'var(--bg-card)',
              borderRadius: '14px',
              padding: '20px',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              cursor: 'pointer',
              textAlign: 'left',
              width: '100%',
              transition: 'transform 0.15s ease, box-shadow 0.15s ease',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', width: '100%' }}>
              <span style={{ fontSize: '13px', fontWeight: '600', color: '#64748b' }}>Campus Locations</span>
              <div className="sa-kpi-icon" style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#eff6ff', color: '#001f9c', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Building size={20} />
              </div>
            </div>
            <div>
              <div className="sa-kpi-value" style={{ fontSize: '28px', fontWeight: '800', color: '#0f172a', lineHeight: 1.1 }}>
                {campusLocations.length}
              </div>
            </div>
            <div className="sa-kpi-link" style={{ fontSize: '12px', color: '#001f9c', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span>Manage QR &amp; locations</span>
              <ArrowRight size={14} />
            </div>
          </button>

          {/* Card 4: Maintenance Personnel */}
          <button
            type="button"
            className="sa-kpi-card"
            onClick={() => navigateToUsersWithFilter('maintenance', 'all')}
            style={{
              background: 'var(--bg-card)',
              borderRadius: '14px',
              padding: '20px',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              cursor: 'pointer',
              textAlign: 'left',
              width: '100%',
              transition: 'transform 0.15s ease, box-shadow 0.15s ease',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', width: '100%' }}>
              <span style={{ fontSize: '13px', fontWeight: '600', color: '#64748b' }}>Maintenance Personnel</span>
              <div className="sa-kpi-icon" style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#ecfdf5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Wrench size={20} />
              </div>
            </div>
            <div>
              <div className="sa-kpi-value" style={{ fontSize: '28px', fontWeight: '800', color: '#0f172a', lineHeight: 1.1 }}>
                {techCount}
              </div>
            </div>
            <div className="sa-kpi-link" style={{ fontSize: '12px', color: '#059669', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span>View personnel</span>
              <ArrowRight size={14} />
            </div>
          </button>
        </div>

        {/* Institutional Identity Breakdown & Campus Summary */}
        <div className="sa-summary-grid" style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))',
          gap: '20px'
        }}>
          {/* Role Breakdown Card */}
          <div style={{
            background: '#ffffff',
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px'
          }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: '#0f172a' }}>
                Accounts by Role
              </h3>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {[
                { label: 'Super Administrator', count: roleStats.superadmin, view: 'all', type: 'Super Administrator' },
                { label: 'PDAS Director', count: roleStats.admin, view: 'all', type: 'PDAS Director' },
                { label: 'Campus Administrator', count: roleStats.campus_admin, view: 'all', type: 'Campus Administrator' },
                { label: 'Faculty', count: roleStats.faculty, view: 'faculty', type: 'all' },
                { label: 'Staff', count: roleStats.staff, view: 'staff', type: 'all' },
                { label: 'Maintenance', count: roleStats.maintenance, view: 'maintenance', type: 'all' },
              ].map((tile) => (
                <button
                  key={tile.label}
                  type="button"
                  onClick={() => navigateToUsersWithFilter(tile.view, tile.type)}
                  title={`View ${tile.label} accounts`}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'var(--bg-sunken)',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    textAlign: 'left',
                    cursor: 'pointer',
                    width: '100%',
                  }}
                >
                  <span style={{ fontSize: '13px', fontWeight: '600', color: '#334155' }}>{tile.label}</span>
                  <span style={{ fontSize: '15px', fontWeight: '700', color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>{tile.count}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Infrastructure Quick Stats */}
          <div style={{
            background: '#ffffff',
            borderRadius: '14px',
            border: '1px solid #e2e8f0',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: '#0f172a' }}>
                QR Registry Summary
              </h3>
              <button
                type="button"
                onClick={() => onNavigate && onNavigate('print-labels')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#001f9c',
                  fontSize: '12.5px',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
              >
                View QR Labels →
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {[
                { label: 'QR-Tagged Rooms', count: qrTaggedCount, action: () => onNavigate && onNavigate('print-labels') },
                { label: 'Campus Buildings', count: uniqueBuildingsCount, action: () => onNavigate && onNavigate('print-labels') },
                { label: 'Offices Without Head', count: unassignedHeadCount, action: () => onNavigate && onNavigate('manage-offices') },
              ].map((row) => (
                <button
                  key={row.label}
                  type="button"
                  onClick={row.action}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'var(--bg-sunken)',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    textAlign: 'left',
                    cursor: 'pointer',
                    width: '100%',
                  }}
                >
                  <span style={{ fontSize: '13px', fontWeight: '600', color: '#334155' }}>{row.label}</span>
                  <span style={{ fontSize: '15px', fontWeight: '700', color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>{row.count}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

      </div>
  );
};

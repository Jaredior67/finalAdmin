import React, { useState, useMemo } from 'react';
import {
  Wrench,
  PlayCircle,
  CheckCircle2,
  Calendar
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData, toLocalISODate } from '../../context/DataContext';
import { apiUpdateMyAvailability } from '../../backend/api';
import { PageHeader } from '../../components/common/PageHeader';
import { DashboardSkeleton, useDelayedLoading } from '../../components/common/Skeleton';
import { ChartsRow, DonutCard, BarCard, ColumnCard } from '../../components/common/DashboardCharts';
import { formatHeaderDate } from '../../components/common/TimeGreeting';
import { getFirstName } from '../../utils/greeting';
import { buildMyQueue } from '../../components/maintenance/queueConfig';
import { SafetyHazardBanner } from '../../components/common/SafetyHazardBanner';
import { useOptionalToast } from '../../components/ui/Toast';

export const MaintenanceDashboard = ({ onTabChange }) => {
  const { currentUser, updateCurrentUser } = useAuth();
  const toastCtx = useOptionalToast();
  const toast = toastCtx?.toast;
  const {
    requisitions,
    isLoadingRequisitions,
    calendarEvents
  } = useData();
  const showSkeleton = useDelayedLoading(Boolean(isLoadingRequisitions) && requisitions.length === 0);

  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [actionNotice, setActionNotice] = useState('');

  const dutyStatus = currentUser?.availabilityStatus || 'available';
  const formattedDate = formatHeaderDate(new Date());

  // Handle live duty availability toggle
  const handleDutyStatusChange = async (nextStatus) => {
    setIsUpdatingStatus(true);
    try {
      await apiUpdateMyAvailability(nextStatus);
      if (updateCurrentUser) {
        updateCurrentUser({ availabilityStatus: nextStatus });
      }
      const statusLabel = nextStatus === 'available' ? 'Available' : nextStatus === 'busy' ? 'Busy (On Job)' : 'Off Duty';
      setActionNotice(`Duty status updated to ${statusLabel}.`);
      toast?.(`Duty status updated to ${statusLabel}.`, 'success');
      setTimeout(() => setActionNotice(''), 4000);
    } catch (err) {
      console.error('Failed to update duty status:', err);
      toast?.(err?.message || 'Could not update duty status. Please try again.', 'error');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Build the technician's relevant work orders
  const myQueue = useMemo(() => {
    return buildMyQueue(requisitions, currentUser);
  }, [requisitions, currentUser]);

  // Metric counts
  const ongoingTasks = useMemo(() => {
    return myQueue.filter(t => t.status === 'Ongoing' || t.status === 'In Progress');
  }, [myQueue]);

  const completedTasks = useMemo(() => {
    return myQueue.filter(t => t.status === 'Completed');
  }, [myQueue]);

  const upcomingPreventiveCount = useMemo(() => {
    const today = toLocalISODate(new Date());
    const isPrivileged = currentUser?.role === 'admin' || currentUser?.role === 'campus_admin';
    const myId = currentUser?.id != null ? String(currentUser.id) : '';
    const myName = String(currentUser?.name || `${currentUser?.firstName || currentUser?.first_name || ''} ${currentUser?.lastName || currentUser?.last_name || ''}`).trim().toLowerCase();

    return (calendarEvents || []).filter(e => {
      const d = String(e.scheduledDate || e.date || e.scheduled_date || '').slice(0, 10);
      if (d < today || e.status === 'Completed' || e.status === 'Cancelled') return false;
      if (isPrivileged) return true;
      const assignedId = e.assignedTo != null ? String(e.assignedTo) : '';
      const inCharge = String(e.inCharge || e.assignedTechName || '').trim().toLowerCase();
      return (myId && assignedId === myId) || (myName && inCharge.includes(myName));
    }).length;
  }, [calendarEvents, currentUser]);

  if (showSkeleton) {
    return <DashboardSkeleton />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingTop: '16px' }}>

        {/* ── Page Header ────────────────────────────────────────────── */}
        <PageHeader
          breadcrumbs={['Facility Maintenance', 'Overview']}
          title={`Welcome, ${getFirstName(currentUser, 'Maintenance Specialist')}`}
          description={`Maintenance Tasks & Schedule · ${formattedDate}`}
          action={
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: '600', color: '#64748b' }}>Duty Status:</span>
              <select
                value={dutyStatus}
                onChange={(e) => handleDutyStatusChange(e.target.value)}
                disabled={isUpdatingStatus}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  fontWeight: '700',
                  cursor: 'pointer',
                  border: dutyStatus === 'available' ? '1px solid #a7f3d0' : dutyStatus === 'busy' ? '1px solid #fde68a' : '1px solid #cbd5e1',
                  background: dutyStatus === 'available' ? '#ecfdf5' : dutyStatus === 'busy' ? '#fffbeb' : 'var(--bg-sunken)',
                  color: dutyStatus === 'available' ? '#047857' : dutyStatus === 'busy' ? '#b45309' : '#475569',
                  outline: 'none',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                }}
              >
                <option value="available">Available</option>
                <option value="busy">Busy (On Job)</option>
                <option value="off_duty">Off Duty</option>
              </select>
            </div>
          }
        />

        <SafetyHazardBanner
          requisitions={myQueue}
          calendarEvents={calendarEvents}
          onViewUrgent={() => onTabChange?.('tech-emergency')}
          onViewPreventive={() => onTabChange?.('tech-calendar')}
        />

        {/* ── Toast notice if status or action updated ──────────────── */}
        {actionNotice && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 16px',
            borderRadius: '8px',
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: '13px',
            fontWeight: '600'
          }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={16} /> {actionNotice}
            </span>
            <button
              type="button"
              onClick={() => setActionNotice('')}
              style={{ background: 'none', border: 'none', color: '#065f46', cursor: 'pointer', fontSize: '12px' }}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ── KPI Metric Cards: 1 Horizontal Line, 4 Placeholders ──── */}
        <div className="queue-views" role="region" aria-label="Maintenance overview metrics">
          {/* 1. ASSIGNED */}
          <button
            type="button"
            className="queue-view"
            style={{ '--queue-accent': '#0f172a' }}
            onClick={() => onTabChange?.('tech-tasks')}
            title="View all assigned work orders"
          >
            <span className="queue-view__head">
              <span className="queue-view__icon">
                <Wrench size={15} aria-hidden="true" />
              </span>
              <span className="queue-view__label">ASSIGNED</span>
            </span>
            <span className="queue-view__count">{myQueue.length}</span>
          </button>

          {/* 2. IN PROGRESS */}
          <button
            type="button"
            className="queue-view"
            style={{ '--queue-accent': '#4f46e5' }}
            onClick={() => onTabChange?.('tech-tasks')}
            title="View in progress work orders"
          >
            <span className="queue-view__head">
              <span className="queue-view__icon">
                <PlayCircle size={15} aria-hidden="true" />
              </span>
              <span className="queue-view__label">IN PROGRESS</span>
            </span>
            <span className="queue-view__count">{ongoingTasks.length}</span>
          </button>

          {/* 4. COMPLETED */}
          <button
            type="button"
            className="queue-view"
            style={{ '--queue-accent': '#059669' }}
            onClick={() => onTabChange?.('tech-history')}
            title="View completed work orders"
          >
            <span className="queue-view__head">
              <span className="queue-view__icon">
                <CheckCircle2 size={15} aria-hidden="true" />
              </span>
              <span className="queue-view__label">COMPLETED</span>
            </span>
            <span className="queue-view__count">{completedTasks.length}</span>
          </button>

          {/* 5. PREVENTIVE */}
          <button
            type="button"
            className="queue-view"
            style={{ '--queue-accent': '#0284c7' }}
            onClick={() => onTabChange?.('tech-calendar')}
            title="View scheduled preventive tasks"
          >
            <span className="queue-view__head">
              <span className="queue-view__icon">
                <Calendar size={15} aria-hidden="true" />
              </span>
              <span className="queue-view__label">PREVENTIVE</span>
            </span>
            <span className="queue-view__count">{upcomingPreventiveCount}</span>
          </button>
        </div>

        {/* ── Statistics Charts Section (Brought back to Dashboard) ──── */}
        <ChartsRow
          isEmpty={myQueue.length === 0}
          emptyTitle="Work order statistics"
          emptyCopy="No work orders in your queue yet."
        >
          {/* Chart 1: Donut breakdown with interactive operational pipeline */}
          <DonutCard
            title="Work Order Status"
            icon="status"
            list={myQueue}
            pick={(r) => r.status}
            palette="status"
            unit="ORDERS"
            showLegend={true}
            onCardClick={() => {
              try { sessionStorage.removeItem('fixit_work_queue_category'); } catch { }
              onTabChange?.('tech-tasks');
            }}
            onSegmentClick={(label) => {
              try { sessionStorage.removeItem('fixit_work_queue_category'); } catch { }
              onTabChange?.(label === 'Completed' ? 'tech-history' : 'tech-tasks');
            }}
          />

          {/* Chart 2: Column volume over time */}
          <ColumnCard
            title="Monthly Volume"
            icon="time"
            list={myQueue}
            dateKey="date"
            months={6}
            pick={(r) => r.status}
            palette="status"
            totalLabel="orders in this window"
            onCardClick={() => {
              try { sessionStorage.removeItem('fixit_work_queue_category'); } catch { }
              onTabChange?.('tech-tasks');
            }}
            onColumnClick={() => {
              try { sessionStorage.removeItem('fixit_work_queue_category'); } catch { }
              onTabChange?.('tech-tasks');
            }}
            footer={
              <div style={{
                marginTop: '10px',
                paddingTop: '10px',
                borderTop: '1px solid var(--border-subtle, #e2e8f0)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '11.5px',
                color: '#64748b'
              }}>
                <span>Monthly Average:</span>
                <span style={{ fontWeight: '700', color: '#0f172a' }}>
                  {(myQueue.length / 6).toFixed(1)} orders / mo
                </span>
              </div>
            }
          />

          {/* Chart 3: Work Orders by Technical Category */}
          <BarCard
            title="Work Orders by Category"
            icon="category"
            list={myQueue}
            pick={(r) => r.category}
            colorPick={(r) => r.status}
            colorPalette="status"
            totalLabel="work orders"
            onCardClick={() => {
              try { sessionStorage.removeItem('fixit_work_queue_category'); } catch { }
              onTabChange?.('tech-tasks');
            }}
            onBarClick={(cat) => {
              try {
                if (cat) sessionStorage.setItem('fixit_work_queue_category', cat);
                else sessionStorage.removeItem('fixit_work_queue_category');
              } catch { }
              onTabChange?.('tech-tasks');
            }}
            footer={
              <div style={{
                marginTop: '10px',
                paddingTop: '10px',
                borderTop: '1px solid var(--border-subtle, #e2e8f0)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '11.5px',
                color: '#64748b'
              }}>
                <span>Categories:</span>
                <span style={{ fontWeight: '700', color: '#0f172a' }}>
                  {new Set(myQueue.map(r => r.category || 'General')).size}
                </span>
              </div>
            }
          />
        </ChartsRow>

      </div>
  );
};

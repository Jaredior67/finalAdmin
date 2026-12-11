import React, { useMemo, useState } from 'react';
import { ShieldAlert, AlertTriangle, ArrowRight, X, Calendar } from 'lucide-react';
import { toLocalISODate } from '../../context/dataMappers';

const SAFETY_SENSITIVE_CATEGORIES = new Set([
  'Electrical',
  'Plumbing',
  'Structural',
  'Equipment',
  'Safety & Compliance',
  'Urgent Hazard',
]);

/**
 * Surfaces active urgent safety hazards and overdue preventive maintenance
 * items on operational dashboards so teams can react early. Renders nothing
 * when there are zero active risks.
 */
export function SafetyHazardBanner({
  requisitions = [],
  calendarEvents = [],
  onViewUrgent,
  onViewPreventive,
}) {
  const [dismissed, setDismissed] = useState(false);

  const summary = useMemo(() => {
    const today = toLocalISODate(new Date());

    const activeUrgent = (Array.isArray(requisitions) ? requisitions : []).filter((req) => {
      if (!req || req.isArchived) return false;
      const status = String(req.status || '').toLowerCase();
      if (status === 'completed' || status === 'rejected') return false;
      const urgency = String(req.urgency || req.urgencyLevel || req.priority || '').toLowerCase();
      return /high|urgent|emergency|critical/.test(urgency);
    });

    const safetyCriticalCount = activeUrgent.filter((req) =>
      SAFETY_SENSITIVE_CATEGORIES.has(String(req.category || '').trim())
    ).length;

    const overduePreventive = (Array.isArray(calendarEvents) ? calendarEvents : []).filter((ev) => {
      if (!ev) return false;
      const status = String(ev.status || '').toLowerCase();
      if (status === 'completed' || status === 'done' || status === 'cancelled') return false;
      const dateStr = String(ev.nextDueDate || ev.scheduledDate || ev.date || '').slice(0, 10);
      return Boolean(dateStr && dateStr < today);
    });

    return {
      urgentCount: activeUrgent.length,
      safetyCriticalCount,
      overdueCount: overduePreventive.length,
    };
  }, [requisitions, calendarEvents]);

  if (dismissed || (summary.urgentCount === 0 && summary.overdueCount === 0)) {
    return null;
  }

  const hasUrgent = summary.urgentCount > 0;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '14px',
        flexWrap: 'wrap',
        padding: '12px 16px',
        borderRadius: '12px',
        background: hasUrgent ? '#fff1f2' : '#fffbeb',
        border: `1.5px solid ${hasUrgent ? '#fecdd3' : '#fde68a'}`,
        color: hasUrgent ? '#881337' : '#78350f',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', flex: '1 1 280px', minWidth: 0 }}>
        <div
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            background: hasUrgent ? '#fee2e2' : '#fef3c7',
            color: hasUrgent ? '#dc2626' : '#d97706',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {hasUrgent ? <ShieldAlert size={18} /> : <AlertTriangle size={18} />}
        </div>

        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '13.5px', fontWeight: '800' }}>
            {hasUrgent
              ? `Safety & Priority Alert: ${summary.urgentCount} active high-priority / urgent request${summary.urgentCount === 1 ? '' : 's'}`
              : `Preventive Safety Notice: ${summary.overdueCount} overdue maintenance check${summary.overdueCount === 1 ? '' : 's'}`}
          </div>
          <div style={{ fontSize: '12px', marginTop: '2px', lineHeight: 1.4 }}>
            {hasUrgent && summary.safetyCriticalCount > 0
              ? `${summary.safetyCriticalCount} involve electrical, plumbing, structural, or equipment hazards — isolate affected areas and prioritize inspection.`
              : 'Prioritize on-site hazard verification and preventive inspections to keep campus facilities safe.'}
            {hasUrgent && summary.overdueCount > 0
              ? ` Plus ${summary.overdueCount} overdue preventive schedule${summary.overdueCount === 1 ? '' : 's'}.`
              : ''}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        {hasUrgent && onViewUrgent && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={onViewUrgent}
            style={{
              background: '#991b1b',
              color: '#ffffff',
              border: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontWeight: '700',
            }}
          >
            <span>Inspect Urgent Queue</span>
            <ArrowRight size={13} />
          </button>
        )}
        {summary.overdueCount > 0 && onViewPreventive && (
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={onViewPreventive}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
          >
            <Calendar size={13} />
            <span>Overdue Checks ({summary.overdueCount})</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss safety alert"
          title="Dismiss alert"
          style={{
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            color: 'inherit',
            padding: '4px',
            display: 'flex',
            opacity: 0.7,
          }}
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

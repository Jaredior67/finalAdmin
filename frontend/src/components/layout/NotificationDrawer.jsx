import React from 'react';
import { Bell, BellOff, AlertTriangle, ShieldCheck, Calendar, X, Archive } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { resolveNotificationTarget } from '../../utils/notificationNavigation';

// Clean relative timestamp formatter
const formatNotificationDate = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return String(dateVal);

  const now = new Date();
  const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);

  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 172800) return 'Yesterday';

  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric'
  });
};

export const NotificationDrawer = ({ isOpen, onClose, onNavigateTab }) => {
  const {
    notifications,
    markAllNotificationsRead,
    markNotificationRead,
    archiveNotification,
    setFocusedTicketRef,
  } = useData();
  const { isSuperAdmin, isCampusAdmin, isMaintenance, isFacultyOrStaff, isSupervisor } = useAuth();

  if (!isOpen) return null;

  // Crash-proofing: ignore corrupt cache entries (nulls / non-objects /
  // title-less rows) so one bad record can never blank the whole portal.
  const safeNotifications = (Array.isArray(notifications) ? notifications : [])
    .filter(n => n && typeof n === 'object');
  const getTitle = (n) => String(n.title || 'Notification');
  const getBody = (n) => String(n.text ?? n.message ?? '');
  const isUrgent = (n) => getTitle(n).toLowerCase().includes('urgent') || getTitle(n).toLowerCase().includes('overdue');
  const isPreventive = (n) => getTitle(n).toLowerCase().includes('preventive') || String(n.link || '').toLowerCase().includes('preventive');

  const unreadCount = safeNotifications.filter(n => n.unread).length;

  // Clicking a notification jumps straight to its target view/ticket: store
  // the reference for the destination view to open, then switch tabs.
  const handleOpenNotification = (n) => {
    if (n.unread) markNotificationRead(n.id);
    const { tab, ticketRef } = resolveNotificationTarget(n, {
      isSuperAdmin,
      isCampusAdmin,
      isMaintenance,
      isFacultyOrStaff,
      isSupervisor,
    });
    if (ticketRef) {
      setFocusedTicketRef(ticketRef);
    }
    if (onNavigateTab) onNavigateTab(tab);
    if (onClose) onClose();
  };

  return (
    <>
      {/* Invisible backdrop to dismiss drawer on outside click smoothly */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 49,
          background: 'transparent'
        }}
        aria-hidden="true"
      />

      <div
        className="notification-drawer-card"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          boxShadow: '0 20px 35px -10px rgba(15, 23, 42, 0.18)',
          zIndex: 50,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          animation: 'slideDown 0.18s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      >
        <div
          className="notification-drawer-header"
          style={{
            padding: '14px 16px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px 12px',
            background: 'var(--bg-sunken)',
            flexShrink: 0
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flexWrap: 'wrap' }}>
            <Bell size={18} color="#001f9c" />
            <span style={{ fontWeight: '700', fontSize: '14px', color: '#0f172a' }}>Notifications</span>
            {unreadCount > 0 && (
              <span style={{ fontSize: '11px', fontWeight: '700', color: '#ffffff', background: '#dc2626', borderRadius: '9999px', padding: '1px 8px' }}>
                {unreadCount} new
              </span>
            )}
          </div>
          <div
            className="notification-drawer-header-actions"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginLeft: 'auto' }}
          >
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '11.5px', fontWeight: '600', cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: '32px', minHeight: '32px' }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div style={{ flex: '1 1 auto', minHeight: 0, maxHeight: 'min(360px, calc(100dvh - 240px))', overflowY: 'auto' }}>
          {safeNotifications.length === 0 ? (
            <div style={{ padding: '36px 24px', textAlign: 'center' }}>
              <BellOff size={32} color="#cbd5e1" style={{ margin: '0 auto 10px auto' }} />
              <div style={{ fontSize: '13.5px', fontWeight: '700', color: '#334155' }}>You're all caught up</div>
              <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>New request updates will appear here.</div>
            </div>
          ) : (
            safeNotifications.map(n => (
              <div
                key={n.id}
                role="button"
                tabIndex={0}
                onClick={() => handleOpenNotification(n)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenNotification(n);
                  }
                }}
                className={`notification-drawer-item ${n.unread ? 'is-unread' : 'is-read'}`}
                title="Click to view request details"
              >
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '8px',
                  background: isUrgent(n) ? '#fee2e2' : isPreventive(n) ? '#fef3c7' : '#e0e7ff',
                  color: isUrgent(n) ? '#dc2626' : isPreventive(n) ? '#b45309' : '#1d4ed8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  {isUrgent(n) ? <AlertTriangle size={16} /> : isPreventive(n) ? <Calendar size={16} /> : <ShieldCheck size={16} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
                    <span style={{ fontSize: '13px', fontWeight: n.unread ? '700' : '600', color: n.unread ? '#0f172a' : '#475569', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      {n.unread && <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#2563eb', flexShrink: 0 }} />}
                      {getTitle(n)}
                    </span>
                    <span style={{ fontSize: '11px', color: '#94a3b8', flexShrink: 0 }}>{formatNotificationDate(n.time || n.created_at)}</span>
                  </div>
                  <p style={{ fontSize: '12px', color: n.unread ? '#334155' : '#64748b', lineHeight: 1.4, margin: 0 }}>
                    {getBody(n)}
                  </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '2px', alignSelf: 'flex-start', flexShrink: 0 }}>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); archiveNotification(n.id); }}
                    title="Archive this notification"
                    aria-label={`Archive notification: ${getTitle(n)}`}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#94a3b8',
                      cursor: 'pointer',
                      padding: '4px',
                      display: 'flex',
                      borderRadius: '6px'
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.color = '#001f9c'; e.currentTarget.style.background = '#eff4ff'; }}
                    onMouseLeave={(e) => { e.currentTarget.style.color = '#94a3b8'; e.currentTarget.style.background = 'none'; }}
                  >
                    <Archive size={15} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="notification-drawer-footer">
          <button
            type="button"
            className="notification-drawer-view-all-btn"
            onClick={() => {
              if (onNavigateTab) onNavigateTab('notifications');
              if (onClose) onClose();
            }}
          >
            View all notifications
          </button>
        </div>
      </div>
    </>
  );
};

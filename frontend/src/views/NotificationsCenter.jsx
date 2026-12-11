import React, { useState, useMemo, useEffect } from 'react';
import {
  Bell,
  CheckCheck,
  CheckSquare,
  Archive,
  RotateCcw,
  AlertTriangle,
  Clock,
  ArrowRight,
  CheckCircle2,
  Wrench,
  Calendar
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useOptionalToast } from '../components/ui/Toast';
import { PageHeader } from '../components/common/PageHeader';
import { Modal } from '../components/common/Modal';
import { SelectionActionBar } from '../components/common/SelectionActionBar';
import { extractTicketRef, resolveNotificationTarget } from '../utils/notificationNavigation';
import { ListSearchField } from '../components/common/ListSearchField';
import { Pagination } from '../components/ui/Pagination';

// Format timestamp cleanly
const formatNotificationDate = (dateVal) => {
  if (!dateVal) return 'Recently';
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
    day: 'numeric',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    hour: 'numeric',
    minute: '2-digit'
  });
};

// Identify automated follow-up / due / overdue reminder notifications
const isReminderNotification = (n) => {
  const title = String(n.title || '').toLowerCase();
  const body = String(n.text || n.message || '').toLowerCase();
  return (
    title.startsWith('reminder:') ||
    title.includes('overdue') ||
    title.includes('due today') ||
    title.includes('upcoming preventive') ||
    body.includes('follow-up reminder')
  );
};

// Categorize notification into organized buckets
const getNotificationCategory = (n) => {
  const text = `${n.title || ''} ${n.text || ''} ${n.message || ''} ${n.link || ''}`.toLowerCase();
  if (text.includes('preventive') || text.includes('/preventive-calendar')) {
    return 'preventive';
  }
  if (text.includes('urgent') || text.includes('emergency') || text.includes('hazard') || text.includes('high risk')) {
    return 'urgent';
  }
  if (text.includes('endorse') || text.includes('approval') || text.includes('approved') || text.includes('rejected') || text.includes('returned') || text.includes('signed')) {
    return 'approvals';
  }
  if (text.includes('assigned') || text.includes('work order') || text.includes('dispatch') || text.includes('completed') || text.includes('repair') || text.includes('maintenance')) {
    return 'requests';
  }
  return 'system';
};

export const NotificationsCenter = ({ onNavigateTab, onBack, backLabel }) => {
  const {
    notifications,
    archivedNotifications,
    markAllNotificationsRead,
    markNotificationRead,
    archiveNotification,
    restoreNotification,
    setFocusedTicketRef,
    ticketSearch: globalSearch = '',
  } = useData();

  const { isSuperAdmin, isCampusAdmin, isMaintenance, isFacultyOrStaff, isSupervisor } = useAuth();
  const toastCtx = useOptionalToast();
  const toast = toastCtx?.toast;

  // In-section search (the top Navbar no longer owns a global search bar).
  const [localSearch, setLocalSearch] = useState('');
  const searchTerm = localSearch || globalSearch || '';

  const [activeFilter, setActiveFilter] = useState('all');
  const [viewMode, setViewMode] = useState('inbox');
  const [selectedNotif, setSelectedNotif] = useState(null);
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const toggleSelectId = (id) => {
    const key = String(id);
    setSelectedIds((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const exitSelection = () => {
    setIsSelecting(false);
    setSelectedIds([]);
  };

  const handleBulkAction = async () => {
    if (selectedIds.length === 0) return;
    setIsBulkProcessing(true);
    let processed = 0;
    try {
      const ids = [...selectedIds];
      for (const id of ids) {
        const ok = viewMode === 'archived'
          ? await restoreNotification(id, { skipUndo: true, silent: true })
          : await archiveNotification(id, { skipUndo: true, silent: true });
        if (ok) processed += 1;
      }
      if (processed > 0) {
        toast?.(
          viewMode === 'archived'
            ? (processed === 1 ? '1 notification restored.' : `${processed} notifications restored.`)
            : (processed === 1 ? '1 notification moved to archive.' : `${processed} notifications moved to archive.`),
          'success'
        );
      }
    } finally {
      setIsBulkProcessing(false);
      exitSelection();
    }
  };

  const safeNotifications = useMemo(() => {
    return (Array.isArray(notifications) ? notifications : [])
      .filter(n => n && typeof n === 'object');
  }, [notifications]);

  const safeArchivedNotifications = useMemo(() => {
    return (Array.isArray(archivedNotifications) ? archivedNotifications : [])
      .filter(n => n && typeof n === 'object');
  }, [archivedNotifications]);

  const counts = useMemo(() => {
    const total = safeNotifications.length;
    const unread = safeNotifications.filter(n => n.unread).length;
    const urgent = safeNotifications.filter(n => getNotificationCategory(n) === 'urgent').length;
    const requests = safeNotifications.filter(n => getNotificationCategory(n) === 'requests').length;
    const approvals = safeNotifications.filter(n => getNotificationCategory(n) === 'approvals').length;
    const preventive = safeNotifications.filter(n => getNotificationCategory(n) === 'preventive').length;
    const reminders = safeNotifications.filter(n => isReminderNotification(n)).length;
    const archived = safeArchivedNotifications.length;
    return { total, unread, urgent, requests, approvals, preventive, reminders, archived };
  }, [safeNotifications, safeArchivedNotifications]);

  const visibleNotifications = viewMode === 'archived' ? safeArchivedNotifications : safeNotifications;

  const filteredNotifications = useMemo(() => {
    return visibleNotifications.filter(n => {
      // Category filter
      if (activeFilter === 'unread' && !n.unread) return false;
      if (activeFilter === 'urgent' && getNotificationCategory(n) !== 'urgent') return false;
      if (activeFilter === 'requests' && getNotificationCategory(n) !== 'requests') return false;
      if (activeFilter === 'approvals' && getNotificationCategory(n) !== 'approvals') return false;
      if (activeFilter === 'preventive' && getNotificationCategory(n) !== 'preventive') return false;
      if (activeFilter === 'reminders' && !isReminderNotification(n)) return false;

      // Search query
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const hay = `${n.title || ''} ${n.text || ''} ${n.message || ''} ${n.created_at || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [visibleNotifications, activeFilter, searchTerm]);

  useEffect(() => {
    setPage(1);
  }, [activeFilter, viewMode, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredNotifications.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedNotifications = useMemo(() => {
    const startIdx = (safePage - 1) * pageSize;
    return filteredNotifications.slice(startIdx, startIdx + pageSize);
  }, [filteredNotifications, safePage, pageSize]);

  // Navigate to ticket or relevant section
  const handleOpenTicket = (n) => {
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
  };

  const getCategoryStyles = (category, isUrgent) => {
    if (isUrgent || category === 'urgent') {
      return {
        bg: '#fff1f2',
        border: '#fecdd3',
        text: '#b91c1c',
        badgeBg: '#ffe4e6',
        badgeColor: '#9f1239',
        icon: AlertTriangle,
        iconBg: '#991b1b',
        iconColor: '#ffffff'
      };
    }
    if (category === 'requests') {
      return {
        bg: '#f0f9ff',
        border: '#bae6fd',
        text: '#0369a1',
        badgeBg: '#e0f2fe',
        badgeColor: '#0284c7',
        icon: Wrench,
        iconBg: '#0284c7',
        iconColor: '#ffffff'
      };
    }
    if (category === 'approvals') {
      return {
        bg: '#f0fdf4',
        border: '#bbf7d0',
        text: '#15803d',
        badgeBg: '#dcfce7',
        badgeColor: '#16a34a',
        icon: CheckCircle2,
        iconBg: '#16a34a',
        iconColor: '#ffffff'
      };
    }
    if (category === 'preventive') {
      return {
        bg: '#fffbeb',
        border: '#fde68a',
        text: '#b45309',
        badgeBg: '#fef3c7',
        badgeColor: '#92400e',
        icon: Calendar,
        iconBg: '#d97706',
        iconColor: '#ffffff'
      };
    }
    return {
      bg: 'var(--bg-sunken)',
      border: '#e2e8f0',
      text: '#475569',
      badgeBg: 'var(--bg-sunken)',
      badgeColor: '#475569',
      icon: Bell,
      iconBg: '#64748b',
      iconColor: '#ffffff'
    };
  };

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', paddingBottom: '40px' }}>
      {/* Top Page Header */}
      <PageHeader
        breadcrumbs={['Communications', 'Notifications']}
        title="Notifications"
        description="Request updates, assignments, and schedule alerts."
        onBack={onBack}
        backLabel={backLabel}
      />

      {/* Filter Tabs & Search Bar Card */}
      <div className="content-card" style={{ padding: '16px 20px', marginBottom: '20px' }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
          marginBottom: viewMode === 'inbox' ? '14px' : 0,
          paddingBottom: viewMode === 'inbox' ? '14px' : 0,
          borderBottom: viewMode === 'inbox' ? '1px solid var(--border-subtle, #e2e8f0)' : 'none'
        }}>
          <button
            type="button"
            onClick={() => { setViewMode('inbox'); setActiveFilter('all'); exitSelection(); }}
            style={{
              padding: '7px 14px',
              borderRadius: '8px',
              border: viewMode === 'inbox' ? '1px solid #001f9c' : '1px solid transparent',
              background: viewMode === 'inbox' ? '#001f9c' : 'transparent',
              color: viewMode === 'inbox' ? '#ffffff' : '#475569',
              fontSize: '12.5px',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Bell size={14} />
            Inbox
            <span style={{ fontSize: '11px', padding: '1px 7px', borderRadius: '999px', background: viewMode === 'inbox' ? 'rgba(255,255,255,0.22)' : 'var(--bg-sunken)', color: viewMode === 'inbox' ? '#ffffff' : '#64748b' }}>
              {counts.total}
            </span>
          </button>
          <button
            type="button"
            onClick={() => { setViewMode('archived'); setActiveFilter('all'); exitSelection(); }}
            style={{
              padding: '7px 14px',
              borderRadius: '8px',
              border: viewMode === 'archived' ? '1px solid #001f9c' : '1px solid transparent',
              background: viewMode === 'archived' ? '#001f9c' : 'transparent',
              color: viewMode === 'archived' ? '#ffffff' : '#475569',
              fontSize: '12.5px',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Archive size={14} />
            Archived
            <span style={{ fontSize: '11px', padding: '1px 7px', borderRadius: '999px', background: viewMode === 'archived' ? 'rgba(255,255,255,0.22)' : 'var(--bg-sunken)', color: viewMode === 'archived' ? '#ffffff' : '#64748b' }}>
              {counts.archived}
            </span>
          </button>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: '1 1 320px', justifyContent: 'flex-end' }}>
            <ListSearchField
              value={localSearch}
              onChange={setLocalSearch}
              placeholder="Search notifications…"
              ariaLabel="Search notifications"
              style={{ flex: '1 1 200px', maxWidth: '260px', minWidth: '180px' }}
            />
            {viewMode === 'inbox' && counts.unread > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={markAllNotificationsRead}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: '700', whiteSpace: 'nowrap' }}
              >
                <CheckCheck size={15} color="currentColor" />
                Mark all read
              </button>
            )}
            {!isSelecting && filteredNotifications.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => { setIsSelecting(true); setSelectedIds([]); }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: '700', whiteSpace: 'nowrap' }}
              >
                <CheckSquare size={14} />
                Select
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Pills */}
        {viewMode === 'inbox' && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '14px'
          }}>
            <div style={{ display: 'inline-flex', background: 'var(--bg-sunken)', padding: '4px', borderRadius: '10px', gap: '4px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '7px',
                  border: 'none',
                  fontSize: '12.5px',
                  fontWeight: activeFilter === 'all' ? '700' : '500',
                  background: activeFilter === 'all' ? '#001f9c' : 'transparent',
                  color: activeFilter === 'all' ? '#ffffff' : '#475569',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                All Notifications
                <span style={{
                  fontSize: '11px',
                  padding: '1px 6px',
                  borderRadius: '8px',
                  background: activeFilter === 'all' ? 'rgba(255,255,255,0.25)' : '#e2e8f0',
                  color: activeFilter === 'all' ? '#ffffff' : '#64748b',
                  fontWeight: '700'
                }}>
                  {counts.total}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('unread')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '7px',
                  border: 'none',
                  fontSize: '12.5px',
                  fontWeight: activeFilter === 'unread' ? '700' : '500',
                  background: activeFilter === 'unread' ? '#001f9c' : 'transparent',
                  color: activeFilter === 'unread' ? '#ffffff' : '#475569',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                Unread
                {counts.unread > 0 && (
                  <span style={{
                    fontSize: '11px',
                    padding: '1px 6px',
                    borderRadius: '8px',
                    background: activeFilter === 'unread' ? '#ef4444' : '#fee2e2',
                    color: activeFilter === 'unread' ? '#ffffff' : '#dc2626',
                    fontWeight: '700'
                  }}>
                    {counts.unread}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('requests')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '7px',
                  border: 'none',
                  fontSize: '12.5px',
                  fontWeight: activeFilter === 'requests' ? '700' : '500',
                  background: activeFilter === 'requests' ? '#001f9c' : 'transparent',
                  color: activeFilter === 'requests' ? '#ffffff' : '#475569',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                Requests &amp; Repairs
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('approvals')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '7px',
                  border: 'none',
                  fontSize: '12.5px',
                  fontWeight: activeFilter === 'approvals' ? '700' : '500',
                  background: activeFilter === 'approvals' ? '#001f9c' : 'transparent',
                  color: activeFilter === 'approvals' ? '#ffffff' : '#475569',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                Approvals &amp; Reviews
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('preventive')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '7px',
                  border: 'none',
                  fontSize: '12.5px',
                  fontWeight: activeFilter === 'preventive' ? '700' : '500',
                  background: activeFilter === 'preventive' ? '#d97706' : 'transparent',
                  color: activeFilter === 'preventive' ? '#ffffff' : '#b45309',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                Preventive Due {counts.preventive > 0 && `(${counts.preventive})`}
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('reminders')}
                style={{
                  padding: '6px 14px',
                  borderRadius: '7px',
                  border: 'none',
                  fontSize: '12.5px',
                  fontWeight: activeFilter === 'reminders' ? '700' : '500',
                  background: activeFilter === 'reminders' ? '#0f766e' : 'transparent',
                  color: activeFilter === 'reminders' ? '#ffffff' : '#0f766e',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                Reminders {counts.reminders > 0 && `(${counts.reminders})`}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Notifications List Card */}
      <div className="content-card" style={{ padding: '0', overflow: 'hidden' }}>
        {filteredNotifications.length === 0 ? (
          <div style={{ padding: '60px 20px', textAlign: 'center', color: '#64748b' }}>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '16px',
              background: 'var(--bg-sunken)',
              color: '#94a3b8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px auto'
            }}>
              <Bell size={26} />
            </div>
            <div style={{ fontSize: '15px', fontWeight: '700', color: '#334155' }}>
              {viewMode === 'archived' ? 'No archived notifications found' : 'No notifications found'}
            </div>
            <div style={{ fontSize: '13px', color: '#94a3b8', marginTop: '4px', maxWidth: '320px', margin: '4px auto 0 auto' }}>
              {searchTerm
                ? `No notifications matched "${searchTerm}". Try a different keyword.`
                : viewMode === 'archived'
                  ? 'Notifications you archive from the inbox will appear here.'
                  : activeFilter === 'unread'
                    ? "You're all caught up! No unread notifications at this time."
                    : 'Your notification inbox is currently clear.'}
            </div>
          </div>
        ) : (
          <>
          {isSelecting && (() => {
            const visibleKeys = filteredNotifications.map((n) => String(n.id));
            const allVisibleSelected = visibleKeys.length > 0 && visibleKeys.every((k) => selectedIds.includes(k));
            return (
              <div style={{ padding: '12px 16px 0 16px' }}>
                <SelectionActionBar
                  selectedCount={selectedIds.length}
                  totalVisible={visibleKeys.length}
                  allVisibleSelected={allVisibleSelected}
                  onToggleSelectAll={() => {
                    if (allVisibleSelected) {
                      setSelectedIds((prev) => prev.filter((k) => !visibleKeys.includes(k)));
                    } else {
                      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleKeys])));
                    }
                  }}
                  onAction={handleBulkAction}
                  onCancel={exitSelection}
                  actionLabel={viewMode === 'archived' ? 'Restore' : 'Archive'}
                  actionVariant={viewMode === 'archived' ? 'restore' : 'archive'}
                  isBusy={isBulkProcessing}
                />
              </div>
            );
          })()}
          <div className="notif-center-list">
            {pagedNotifications.map((n, idx) => {
              const category = getNotificationCategory(n);
              const title = String(n.title || 'Notification');
              const body = String(n.text ?? n.message ?? '');
              const isUrgent = title.toLowerCase().includes('urgent') || body.toLowerCase().includes('urgent');
              const ref = extractTicketRef(n);
              const styles = getCategoryStyles(category, isUrgent);
              const CategoryIcon = styles.icon;
              const rowKey = String(n.id);
              const isChecked = selectedIds.includes(rowKey);

              return (
                <div
                  key={n.id || `notif-${idx}`}
                  className={`notif-center-row ${n.unread ? 'is-unread' : 'is-read'}${isChecked ? ' selection-row-selected' : ''}`}
                  onClick={() => {
                    if (isSelecting) {
                      toggleSelectId(rowKey);
                      return;
                    }
                    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
                      if (viewMode === 'inbox' && n.unread) markNotificationRead(n.id);
                      setSelectedNotif(n);
                    } else if (viewMode === 'inbox') {
                      handleOpenTicket(n);
                    }
                  }}
                  style={{
                    cursor: 'pointer'
                  }}
                >
                  {/* Left Checkbox (when selecting) + Icon & Body */}
                  <div className="notif-center-main" style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', flex: 1, minWidth: 0 }}>
                    {isSelecting && (
                      <input
                        type="checkbox"
                        className="selection-checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelectId(rowKey)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select notification ${title}`}
                        style={{ marginTop: '10px' }}
                      />
                    )}
                    <div style={{
                      width: '38px',
                      height: '38px',
                      borderRadius: '10px',
                      background: styles.iconBg,
                      color: styles.iconColor,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: '2px',
                      boxShadow: isUrgent ? '0 2px 8px rgba(153, 27, 27, 0.25)' : 'none'
                    }}>
                      <CategoryIcon size={18} />
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '3px' }}>
                        {n.unread && (
                          <span style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            background: '#2563eb',
                            display: 'inline-block',
                            flexShrink: 0
                          }} />
                        )}
                        <span style={{
                          fontSize: '14px',
                          fontWeight: n.unread ? '800' : '600',
                          color: n.unread ? '#0f172a' : '#475569'
                        }}>
                          {title}
                        </span>

                        {ref && (
                          <span style={{
                            fontSize: '11px',
                            fontWeight: '700',
                            padding: '1px 7px',
                            borderRadius: '6px',
                            background: '#eff6ff',
                            color: '#1d4ed8',
                            border: '1px solid #dbeafe',
                            fontFamily: 'monospace'
                          }}>
                            {ref}
                          </span>
                        )}
                      </div>

                      <div style={{
                        fontSize: '13px',
                        color: n.unread ? '#334155' : '#64748b',
                        lineHeight: 1.45,
                        wordBreak: 'break-word',
                        marginBottom: '6px'
                      }}>
                        {body}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '11.5px', color: '#94a3b8' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Clock size={12} />
                          {formatNotificationDate(n.created_at || n.time || n.date)}
                        </span>
                        {(n.created_at || n.time) && (
                          <span style={{ color: '#cbd5e1' }}>•</span>
                        )}
                        {(n.created_at || n.time) && (
                          <span>{String(n.created_at || n.time).slice(0, 19).replace('T', ' ')}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Action Buttons */}
                  {viewMode === 'inbox' && (
                    <div
                      className="notif-center-actions"
                      onClick={(e) => e.stopPropagation()}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, marginTop: '2px' }}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenTicket(n)}
                        className={`btn btn-sm notif-view-btn ${ref ? 'btn-primary' : 'btn-outline-primary'}`}
                        style={{
                          fontSize: '12px',
                          padding: '5px 12px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontWeight: '600',
                          background: ref ? (isUrgent ? '#991b1b' : '#001f9c') : undefined,
                          borderColor: ref ? (isUrgent ? '#7f1d1d' : '#001f9c') : undefined
                        }}
                      >
                        <span>{ref ? 'View Request' : 'Open Details'}</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <Pagination
            page={safePage}
            pageSize={pageSize}
            totalItems={filteredNotifications.length}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
          </>
        )}
      </div>

      {/* Mobile Notification Reader Overlay */}
      {selectedNotif && (() => {
        const title = String(selectedNotif.title || 'Notification');
        const body = String(selectedNotif.text ?? selectedNotif.message ?? '');
        const ref = extractTicketRef(selectedNotif);
        return (
          <Modal
            isOpen
            onClose={() => setSelectedNotif(null)}
            title={title}
            subtitle={formatNotificationDate(selectedNotif.created_at || selectedNotif.time || selectedNotif.date)}
            maxWidth="480px"
            footer={
              <>
                {viewMode === 'inbox' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      const target = selectedNotif;
                      setSelectedNotif(null);
                      handleOpenTicket(target);
                    }}
                  >
                    <span>{ref ? 'View Request' : 'Open Details'}</span>
                    <ArrowRight size={13} />
                  </button>
                )}
                {viewMode === 'archived' ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      restoreNotification(selectedNotif.id);
                      setSelectedNotif(null);
                    }}
                  >
                    <RotateCcw size={13} /> Restore
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-archive btn-sm"
                    onClick={() => {
                      archiveNotification(selectedNotif.id);
                      setSelectedNotif(null);
                    }}
                  >
                    <Archive size={13} /> Archive
                  </button>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedNotif(null)}>
                  Close
                </button>
              </>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {ref && (
                <div>
                  <span style={{ fontSize: '11.5px', fontWeight: '700', padding: '2px 8px', borderRadius: '6px', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #dbeafe', fontFamily: 'monospace' }}>
                    {ref}
                  </span>
                </div>
              )}
              <div style={{ fontSize: '13.5px', color: '#1e293b', lineHeight: 1.55, wordBreak: 'break-word', padding: '12px', borderRadius: '10px', background: 'var(--bg-sunken)', border: '1px solid var(--border-subtle, #e2e8f0)' }}>
                {body || 'No additional message body.'}
              </div>
              {(selectedNotif.created_at || selectedNotif.time) && (
                <div style={{ fontSize: '11.5px', color: '#64748b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Clock size={12} />
                  <span>{String(selectedNotif.created_at || selectedNotif.time).slice(0, 19).replace('T', ' ')}</span>
                </div>
              )}
            </div>
          </Modal>
        );
      })()}
    </div>
  );
};

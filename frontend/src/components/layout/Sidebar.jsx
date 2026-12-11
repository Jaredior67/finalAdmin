import React, { useState, useEffect } from 'react';
import {
  Menu,
  LogOut,
  X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { superAdminNavigation } from '../../navigation/superAdminNavigation';
import { adminNavigation } from '../../navigation/adminNavigation';
import { facultyNavigation } from '../../navigation/facultyNavigation';
import { maintenanceNavigation } from '../../navigation/maintenanceNavigation';
import { campusAdminNavigation } from '../../navigation/campusAdminNavigation';
import { supervisorNavigation } from '../../navigation/supervisorNavigation';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { buildMyQueue } from '../maintenance/queueConfig';
import { filterMyRequests } from '../../utils/myRequests';


export const Sidebar = ({ activeTab, onTabChange, collapsed = false, onToggleCollapse, mobileOpen = false, onCloseMobile = null }) => {
  const { currentUser, logout, isSuperAdmin, isAdmin, isCampusAdmin, isSupervisor, isMaintenance, isFacultyOrStaff } = useAuth();
  const { unreadMessagesCount, pendingApprovals, pendingRegistrationsCount, requisitions, notifications } = useData();

  // Collapse control can live in the navbar or the sidebar header
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const setCollapsed = onToggleCollapse || setInternalCollapsed;
  const isCollapsed = onToggleCollapse ? collapsed : internalCollapsed;
  const effectiveCollapsed = isCollapsed && !mobileOpen;
  const [isSignOutConfirmOpen, setIsSignOutConfirmOpen] = useState(false);

  // Auto-collapse only on desktop/tablet widths (strictly above 768px and below 1100px)
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 768 && window.innerWidth < 1100) {
        setCollapsed(true);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [setCollapsed]);

  // Close the mobile drawer if the viewport widens past 768px while open
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleResize = () => {
      if (window.innerWidth > 768) {
        onCloseMobile?.();
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [mobileOpen, onCloseMobile]);

  const workspaceName = isSuperAdmin
    ? 'System Administration'
    : isCampusAdmin
      ? 'Campus Administration'
      : isMaintenance
        ? 'Facility Maintenance'
        : isFacultyOrStaff
          ? (isSupervisor ? 'Immediate Supervisor' : 'Faculty & Staff Portal')
          : 'PDAS Facility Management';

  // Role label shown under the name in the sidebar identity card
  const rawRoleLabel = currentUser?.roleTitle || currentUser?.role || 'User';
  const profileRoleLabel =
    rawRoleLabel.trim().toLowerCase() === String(currentUser?.name || '').trim().toLowerCase()
      ? ''
      : rawRoleLabel;

  // Counts for Dynamic Badges
  const pendingCampusAdminApprovalsCount = (requisitions || []).filter(r =>
    !r.isArchived &&
    (!r.finalAction?.status || r.finalAction?.status === 'Pending') &&
    (r.status === 'Pending Final Approval' || r.status === 'Awaiting Signatures' || (!['Draft', 'Pending Supervisor Approval', 'Pending', 'Under Review', 'Completed', 'Rejected'].includes(r.status)))
  ).length;
  const pendingSupervisorApprovalsCount = (requisitions || []).filter(r =>
    !r.isArchived && (r.status === 'Pending Supervisor Approval' || (!r.supervisorApproved && r.status === 'Pending' && r.immediateSupervisor))
  ).length;

  /* Same predicate as the Dashboard tiles and the ticket lists, so this badge
     never reports a number those pages would not show. */
  const facultyActiveTicketsCount = filterMyRequests(requisitions, currentUser)
    .filter(r => r.status !== 'Completed' && r.status !== 'Rejected').length;

  // The maintenance queue badge must agree with the Work Queue page, so both
  // derive the ticket set from the same shared helper.
  const techQueue = buildMyQueue(requisitions, currentUser);
  const techActiveCount = techQueue.filter(r => r.status !== 'Completed').length;
  const techReplacementCount = techQueue.filter(r => r.replacementFlag?.isFlagged || r.maintenanceFlag?.type === 'Disposal').length;
  const adminReplacementCount = (requisitions || []).filter(r => !r.isArchived && (r.replacementFlag?.isFlagged || r.maintenanceFlag?.type === 'Disposal')).length;
  const facultyReplacementCount = filterMyRequests(requisitions, currentUser)
    .filter(r => !r.isArchived && (r.replacementFlag?.isFlagged || r.maintenanceFlag?.type === 'Disposal')).length;

  const unreadNotificationsCount = (Array.isArray(notifications) ? notifications : [])
    .filter(n => n && typeof n === 'object' && n.unread).length;

  // badgeKey -> count, so nav items stay declarative instead of nested ternaries
  const maintenanceBadges = {
    techActiveCount: techActiveCount || null,
    replacementCount: techReplacementCount || null,
    unreadMessagesCount: unreadMessagesCount || null,
    unreadNotificationsCount: unreadNotificationsCount || null,
    unreadNotifications: unreadNotificationsCount || null
  };
  const badgeFor = (item) => (item.badgeKey ? maintenanceBadges[item.badgeKey] ?? null : null);

  const renderNavList = (items) => (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
      {items.map((item) => {
        const isActive = activeTab === item.id;
        const Icon = item.icon;
        return (
          <li
            key={item.id}
            role="button"
            tabIndex={0}
            title={item.label}
            className={`sidebar-nav-item ${isActive ? 'is-active' : ''}`}
            onClick={() => {
              onTabChange(item.id, { source: 'sidebar' });
              if (onCloseMobile) onCloseMobile();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onTabChange(item.id, { source: 'sidebar' });
                if (onCloseMobile) onCloseMobile();
              }
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: effectiveCollapsed ? 'center' : 'space-between',
              padding: effectiveCollapsed ? '9px 0' : '8px 12px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontWeight: isActive ? '600' : '500',
              fontSize: '13px',
              lineHeight: 1.25,
              position: 'relative',
              border: 'none'
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <span className="nav-icon" style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                <Icon size={16} strokeWidth={isActive ? 2.2 : 2} />
              </span>
              {!effectiveCollapsed && (
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</span>
              )}
            </span>
            {!effectiveCollapsed && item.badge ? (
              <span
                className="sidebar-nav-badge"
                style={{
                  backgroundColor: '#f59e0b',
                  color: '#071746',
                  fontSize: '11px',
                  fontWeight: '800',
                  padding: '1px 7px',
                  borderRadius: '999px',
                  lineHeight: '1.4',
                  flexShrink: 0,
                }}
              >
                {item.badge}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );

  const renderSection = (label, content, marginTop = false) => (
    <>
      {marginTop && (
        <div
          className="sidebar-section-divider"
          aria-hidden="true"
        />
      )}
      {!effectiveCollapsed && (
        <div
          className="sidebar-section-label"
          style={{ marginTop: marginTop ? '2px' : '0', marginBottom: '6px' }}
        >
          {label}
        </div>
      )}
      {content}
    </>
  );

  const renderProfileCard = () => (
    currentUser ? (
      <div
        className={`sidebar-profile-card${effectiveCollapsed ? ' is-collapsed' : ''}`}
        title={`${currentUser.name} — ${currentUser.roleTitle || currentUser.role || 'User'}`}
      >
        <div
          className="sidebar-profile-avatar"
          style={{ backgroundColor: currentUser.avatarColor || '#0f2766' }}
          aria-hidden="true"
        >
          {currentUser.avatarUrl ? (
            <img src={currentUser.avatarUrl} alt="" />
          ) : (
            currentUser.initial || (currentUser.name && currentUser.name.charAt(0)) || 'U'
          )}
        </div>
        {!effectiveCollapsed && (
          <div className="sidebar-profile-details">
            <span className="sidebar-profile-name">{currentUser.name}</span>
            {profileRoleLabel && (
              <span className="sidebar-profile-role">{profileRoleLabel}</span>
            )}
          </div>
        )}
      </div>
    ) : null
  );

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="sidebar-backdrop is-visible"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside className={`app-sidebar ${effectiveCollapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        {/* Sidebar top header bar with workspace info (mobile) or identity (desktop) & collapse/close controls */}
        <div className="sidebar-header">
          {mobileOpen ? (
            <div className="sidebar-mobile-header-info">
              <span className="sidebar-mobile-workspace">{workspaceName}</span>
            </div>
          ) : (
            renderProfileCard()
          )}

          {/* Collapse/expand toggle (desktop/tablet only) */}
          {!mobileOpen && (
            <button
              type="button"
              className="sidebar-collapse-toggle"
              onClick={() => setCollapsed(!isCollapsed)}
              aria-label={effectiveCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={effectiveCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              <Menu size={14} />
            </button>
          )}

          {/* Mobile close button */}
          {mobileOpen && (
            <button
              type="button"
              className="sidebar-mobile-close-btn"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              title="Close menu"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Mobile drawer keeps the workspace title in the header and renders the account card below it. */}
        {mobileOpen && renderProfileCard()}

        {/* Scrollable Navigation Body */}
        <div
          className="sidebar-scroll-body hide-scrollbar"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: effectiveCollapsed ? '8px 6px 16px 6px' : '10px 8px 16px 8px',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
        {/* Role-Based Navigation Sections */}
        {isSuperAdmin && (
          <>
            {renderSection('Overview', renderNavList(superAdminNavigation.overview))}
            {renderSection('Administration', renderNavList(superAdminNavigation.administration.map(item => ({
              ...item,
              badge: item.badgeKey === 'pendingRegistrationsCount' ? (pendingRegistrationsCount || null) : null
            }))), true)}
            {renderSection('Management', renderNavList(superAdminNavigation.system.map(item => ({
              ...item,
              badge: item.badgeKey === 'unreadMessagesCount'
                ? (unreadMessagesCount || null)
                : item.badgeKey === 'unreadNotificationsCount'
                  ? (unreadNotificationsCount || null)
                  : null
            }))), true)}
          </>
        )}

        {isCampusAdmin && (
          <>
            {renderSection('Overview', renderNavList(campusAdminNavigation.approvals.map(item => ({
              ...item,
              badge: item.badgeKey === 'pendingCampusAdminApprovalsCount' ? (pendingCampusAdminApprovalsCount || null) : null
            }))))}
            {renderSection('Management', renderNavList(campusAdminNavigation.management.map(item => ({
              ...item,
              badge: item.badgeKey === 'unreadMessagesCount'
                ? (unreadMessagesCount || null)
                : item.badgeKey === 'unreadNotificationsCount'
                  ? (unreadNotificationsCount || null)
                  : null
            }))), true)}
          </>
        )}

        {isAdmin && !isCampusAdmin && !isSuperAdmin && (
          <>
            {renderSection('Overview', renderNavList(adminNavigation.operations.slice(0, 1)))}
            {renderSection('Operations', renderNavList(adminNavigation.operations.slice(1).map(item => ({
              ...item,
              badge: item.badgeKey === 'pendingApprovals' ? (pendingApprovals || null) : null
            }))), true)}
            {renderSection('Management', renderNavList(adminNavigation.management.map(item => ({
              ...item,
              badge: item.badgeKey === 'pendingRegistrationsCount'
                ? (pendingRegistrationsCount || null)
                : item.badgeKey === 'unreadMessagesCount'
                  ? (unreadMessagesCount || null)
                  : item.badgeKey === 'unreadNotificationsCount'
                    ? (unreadNotificationsCount || null)
                    : item.badgeKey === 'replacementCount'
                      ? (adminReplacementCount || null)
                      : null
            }))), true)}
          </>
        )}

        {isFacultyOrStaff && (
          <>
            {/* Supervisor queue — shown at the top only when designated as Immediate Supervisor */}
            {isSupervisor && (
              renderSection('Supervisor', renderNavList([
                {
                  ...supervisorNavigation[0],
                  badge: pendingSupervisorApprovalsCount || null,
                  badgeColor: '#d97706'
                }
              ]))
            )}
            {renderSection('Requests', renderNavList(facultyNavigation.requests.map(item => ({
              ...item,
              badge: item.badgeKey === 'facultyActiveTicketsCount'
                ? (facultyActiveTicketsCount || null)
                : item.badgeKey === 'replacementCount'
                  ? (facultyReplacementCount || null)
                  : null
            }))), isSupervisor)}
            {renderSection('Communication', renderNavList(facultyNavigation.communication.map(item => ({
              ...item,
              badge: item.badgeKey === 'unreadMessagesCount'
                ? (unreadMessagesCount || null)
                : item.badgeKey === 'unreadNotificationsCount'
                  ? (unreadNotificationsCount || null)
                  : null
            }))), true)}
            {renderSection('Account', renderNavList(facultyNavigation.account), true)}
          </>
        )}

        {isMaintenance && (
          <>
            {maintenanceNavigation.overview && (
              renderSection('Overview', renderNavList(maintenanceNavigation.overview.map(item => ({
                ...item,
                badge: badgeFor(item)
              }))))
            )}
            {renderSection('Operations', renderNavList(maintenanceNavigation.operations.map(item => ({
              ...item,
              badge: badgeFor(item)
            }))), !!maintenanceNavigation.overview)}
            {renderSection('Management', renderNavList(maintenanceNavigation.facility.map(item => ({
              ...item,
              badge: badgeFor(item)
            }))), true)}
          </>
        )}
      </div>

        {/* Sidebar Bottom Action Bar — pinned at bottom matching prototype */}
        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-signout-btn"
            onClick={() => setIsSignOutConfirmOpen(true)}
            title="Sign Out"
            style={{
              justifyContent: effectiveCollapsed ? 'center' : 'flex-start',
              padding: effectiveCollapsed ? '8px 0' : '8px 12px',
            }}
          >
            <LogOut size={16} />
            {!effectiveCollapsed && <span>Sign Out</span>}
          </button>
        </div>

        {/* Sign Out Confirmation Modal */}
        <ConfirmDialog
          isOpen={isSignOutConfirmOpen}
          onClose={() => setIsSignOutConfirmOpen(false)}
          onConfirm={() => {
            setIsSignOutConfirmOpen(false);
            logout();
          }}
          title="Sign Out of FixIT?"
          message="Sign out of FixIT? You'll need to sign in again to continue."
          confirmText="Sign Out"
          isDanger={true}
          className="logout-confirm-modal"
        />
      </aside>
    </>
  );
};

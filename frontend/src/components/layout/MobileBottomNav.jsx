import React from 'react';
import {
  LayoutGrid,
  LayoutDashboard,
  Users,
  Building2,
  QrCode,
  Mail,
  Calendar,
  MessageSquare,
  Landmark,
  Clock,
  BarChart3,
  History,
  Bell,
  UserCheck,
  Wrench,
  Menu
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { buildMyQueue } from '../maintenance/queueConfig';
import { filterMyRequests } from '../../utils/myRequests';

export const MobileBottomNav = ({
  activeTab,
  onNavigate,
  onOpenMenu,
  isMenuOpen = false
}) => {
  const {
    currentUser,
    isSuperAdmin,
    isAdmin,
    isCampusAdmin,
    isSupervisor,
    isMaintenance,
    isFacultyOrStaff
  } = useAuth();
  const {
    unreadMessagesCount,
    pendingApprovals,
    pendingRegistrationsCount,
    requisitions,
    notifications
  } = useData();

  if (!currentUser) return null;

  const unreadNotificationsCount = (Array.isArray(notifications) ? notifications : [])
    .filter(n => n && typeof n === 'object' && n.unread).length;

  const pendingCampusAdminApprovalsCount = (requisitions || []).filter(r =>
    !r.isArchived &&
    (!r.finalAction?.status || r.finalAction?.status === 'Pending') &&
    (r.status === 'Pending Final Approval' || r.status === 'Awaiting Signatures' || (!['Draft', 'Pending Supervisor Approval', 'Pending', 'Under Review', 'Completed', 'Rejected'].includes(r.status)))
  ).length;

  const pendingSupervisorApprovalsCount = (requisitions || []).filter(r =>
    !r.isArchived && (r.status === 'Pending Supervisor Approval' || (!r.supervisorApproved && r.status === 'Pending' && r.immediateSupervisor))
  ).length;

  const facultyActiveTicketsCount = filterMyRequests(requisitions, currentUser)
    .filter(r => r.status !== 'Completed' && r.status !== 'Rejected').length;

  const techQueue = buildMyQueue(requisitions, currentUser);
  const techActiveCount = techQueue.filter(r => r.status !== 'Completed').length;

  let items = [];
  let menuHasDot = unreadNotificationsCount > 0;

  if (isSuperAdmin) {
    items = [
      { id: 'superadmin-dashboard', label: 'Dashboard', icon: LayoutGrid },
      { id: 'user-management', label: 'Users', icon: Users, badge: pendingRegistrationsCount || 0, matchTabs: ['user-management', 'register-user'] },
      { id: 'manage-offices', label: 'Offices', icon: Building2 },
      { id: 'print-labels', label: 'QR Labels', icon: QrCode }
    ];
    menuHasDot = unreadNotificationsCount > 0 || unreadMessagesCount > 0;
  } else if (isCampusAdmin) {
    items = [
      {
        id: 'campus-admin-dashboard',
        label: 'Approvals',
        icon: Landmark,
        badge: pendingCampusAdminApprovalsCount || 0,
        matchTabs: ['campus-admin-dashboard', 'campus-approvals', 'executive-dashboard']
      },
      { id: 'approval-history', label: 'History', icon: Clock },
      { id: 'analytics-reports', label: 'Reports', icon: BarChart3 },
      { id: 'communication-box', label: 'Messages', icon: MessageSquare, badge: unreadMessagesCount || 0 }
    ];
  } else if (isMaintenance) {
    items = [
      { id: 'tech-dashboard', label: 'Dashboard', icon: LayoutDashboard },
      {
        id: 'tech-tasks',
        label: 'Tasks',
        icon: Wrench,
        badge: techActiveCount || 0,
        matchTabs: ['tech-tasks', 'tech-emergency', 'tech-history']
      },
      { id: 'tech-calendar', label: 'Schedule', icon: Calendar },
      { id: 'tech-messages', label: 'Messages', icon: MessageSquare, badge: unreadMessagesCount || 0 }
    ];
  } else if (isFacultyOrStaff && isSupervisor) {
    items = [
      { id: 'faculty-dashboard', label: 'Dashboard', icon: LayoutGrid },
      {
        id: 'supervisor-queue',
        label: 'Endorse',
        icon: UserCheck,
        badge: pendingSupervisorApprovalsCount || 0,
        matchTabs: ['supervisor-queue', 'supervisor-approvals', 'supervisor-dashboard']
      },
      {
        id: 'faculty-tickets',
        label: 'Requests',
        icon: History,
        badge: facultyActiveTicketsCount || 0,
        matchTabs: ['faculty-tickets', 'faculty-history']
      },
      {
        id: 'faculty-messages',
        label: 'Messages',
        icon: MessageSquare,
        badge: unreadMessagesCount || 0,
        matchTabs: ['faculty-messages', 'communication-box']
      }
    ];
  } else if (isFacultyOrStaff) {
    items = [
      { id: 'faculty-dashboard', label: 'Dashboard', icon: LayoutGrid },
      {
        id: 'faculty-tickets',
        label: 'Requests',
        icon: History,
        badge: facultyActiveTicketsCount || 0,
        matchTabs: ['faculty-tickets', 'faculty-history']
      },
      {
        id: 'notifications',
        label: 'Alerts',
        icon: Bell,
        badge: unreadNotificationsCount || 0
      },
      {
        id: 'faculty-messages',
        label: 'Messages',
        icon: MessageSquare,
        badge: unreadMessagesCount || 0,
        matchTabs: ['faculty-messages', 'communication-box']
      }
    ];
  } else if (isAdmin) {
    items = [
      { id: 'executive-dashboard', label: 'Dashboard', icon: LayoutGrid },
      { id: 'job-requests', label: 'Requests', icon: Mail, badge: pendingApprovals || 0 },
      { id: 'preventive-calendar', label: 'Schedule', icon: Calendar },
      { id: 'communication-box', label: 'Messages', icon: MessageSquare, badge: unreadMessagesCount || 0 }
    ];
  } else {
    return null;
  }

  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = item.matchTabs
          ? item.matchTabs.includes(activeTab)
          : activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`mobile-bottom-nav__item${isActive && !isMenuOpen ? ' is-active' : ''}`}
            onClick={() => onNavigate && onNavigate(item.id, { source: 'sidebar' })}
            aria-current={isActive && !isMenuOpen ? 'page' : undefined}
            aria-label={item.label}
          >
            <span className="mobile-bottom-nav__icon-wrap">
              <Icon size={20} strokeWidth={isActive && !isMenuOpen ? 2.3 : 1.9} />
              {item.badge > 0 && (
                <span className="mobile-bottom-nav__badge">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </span>
            <span className="mobile-bottom-nav__label">{item.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        className={`mobile-bottom-nav__item${isMenuOpen ? ' is-active' : ''}`}
        onClick={onOpenMenu}
        aria-expanded={isMenuOpen}
        aria-label="Open full navigation menu"
      >
        <span className="mobile-bottom-nav__icon-wrap">
          <Menu size={20} strokeWidth={isMenuOpen ? 2.3 : 1.9} />
          {menuHasDot && <span className="mobile-bottom-nav__dot" aria-hidden="true" />}
        </span>
        <span className="mobile-bottom-nav__label">Menu</span>
      </button>
    </nav>
  );
};

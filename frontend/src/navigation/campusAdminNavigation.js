import {
  Landmark,
  Clock,
  Folder,
  BarChart3,
  MessageSquare,
  Bell,
  Settings
} from 'lucide-react';

export const campusAdminNavigation = {
  approvals: [
    { id: 'campus-admin-dashboard', label: 'Final Approvals', icon: Landmark, badgeKey: 'pendingCampusAdminApprovalsCount', badgeColor: '#b45309' },
    { id: 'approval-history', label: 'Approval History', icon: Clock }
  ],
  management: [
    { id: 'official-documents', label: 'Official Documents', icon: Folder },
    { id: 'analytics-reports', label: 'Reports & Summary', icon: BarChart3 },
    { id: 'communication-box', label: 'Messages', icon: MessageSquare, badgeKey: 'unreadMessagesCount', badgeColor: '#f59e0b' },
    { id: 'notifications', label: 'Notifications', icon: Bell, badgeKey: 'unreadNotificationsCount', badgeColor: '#ef4444' },
    { id: 'settings', label: 'Settings', icon: Settings }
  ]
};

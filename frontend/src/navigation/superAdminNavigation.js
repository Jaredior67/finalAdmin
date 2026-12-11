import { LayoutGrid, Users, Building2, QrCode, ShieldCheck, MessageSquare, Bell, Settings, Archive } from 'lucide-react';

export const superAdminNavigation = {
  overview: [
    { id: 'superadmin-dashboard', label: 'Dashboard', icon: LayoutGrid }
  ],
  administration: [
    { id: 'user-management', label: 'User Accounts', icon: Users, badgeKey: 'pendingRegistrationsCount' },
    { id: 'manage-offices', label: 'Manage Offices', icon: Building2 },
    { id: 'print-labels', label: 'QR Labels', icon: QrCode }
  ],
  system: [
    { id: 'archived-requests', label: 'Archives', icon: Archive },
    { id: 'audit-log', label: 'Activity Log', icon: ShieldCheck },
    { id: 'communication-box', label: 'Messages', icon: MessageSquare, badgeKey: 'unreadMessagesCount', badgeColor: '#f59e0b' },
    { id: 'notifications', label: 'Notifications', icon: Bell, badgeKey: 'unreadNotificationsCount', badgeColor: '#ef4444' },
    { id: 'settings', label: 'Settings', icon: Settings }
  ]
};

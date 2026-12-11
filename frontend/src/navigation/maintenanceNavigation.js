import {
  LayoutGrid,
  Wrench,
  History,
  Calendar,
  MessageSquare,
  Bell,
  Tags,
  Settings
} from 'lucide-react';

/* Maintenance workspace navigation. */
export const maintenanceNavigation = {
  overview: [
    { id: 'tech-dashboard', label: 'Dashboard', icon: LayoutGrid }
  ],
  operations: [
    { id: 'tech-tasks', label: 'Assigned Tasks', icon: Wrench, badgeKey: 'techActiveCount', badgeColor: '#d97706' },
    { id: 'tech-history', label: 'Completed Work', icon: History }
  ],
  facility: [
    { id: 'tech-calendar', label: 'Maintenance Schedule', icon: Calendar },
    { id: 'tech-messages', label: 'Messages', icon: MessageSquare, badgeKey: 'unreadMessagesCount', badgeColor: '#f59e0b' },
    { id: 'notifications', label: 'Notifications', icon: Bell, badgeKey: 'unreadNotificationsCount', badgeColor: '#ef4444' },
    { id: 'replacement-requests', label: 'Asset Replacement', icon: Tags, badgeKey: 'replacementCount', badgeColor: '#dc2626' },
    { id: 'settings', label: 'Settings', icon: Settings }
  ]
};

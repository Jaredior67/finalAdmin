import React from 'react';
import { CampusAdminDashboard } from '../views/campusAdmin/CampusAdminDashboard';
import { OfficialDocuments } from '../views/OfficialDocuments';
import { ApprovalHistory } from '../views/admin/ApprovalHistory';
import { CommunicationBox } from '../views/CommunicationBox';
import { NotificationsCenter } from '../views/NotificationsCenter';
import { CampusAdminAnalytics } from '../views/campusAdmin/CampusAdminAnalytics';
import { SettingsPage } from '../views/SettingsPage';

export const CampusAdminRoutes = ({ activeTab, onTabChange, onBack, canGoBack, previousTab, backLabel }) => {
  const backProps = { onBack: canGoBack ? onBack : undefined, canGoBack, previousTab, backLabel };

  switch (activeTab) {
    case 'campus-admin-dashboard':
    case 'campus-approvals':
    case 'executive-dashboard':
      return <CampusAdminDashboard />;
    case 'official-documents':
      return <OfficialDocuments {...backProps} />;
    case 'approval-history':
      return <ApprovalHistory {...backProps} />;
    case 'communication-box':
      return <CommunicationBox {...backProps} />;
    case 'notifications':
      return <NotificationsCenter onNavigateTab={onTabChange} {...backProps} />;
    case 'analytics-reports':
      return <CampusAdminAnalytics {...backProps} />;
    case 'settings':
      return <SettingsPage onClose={canGoBack && onBack ? onBack : () => onTabChange('campus-admin-dashboard')} {...backProps} />;
    default:
      return <CampusAdminDashboard />;
  }
};

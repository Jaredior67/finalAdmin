import React from 'react';
import { SuperAdminDashboard } from '../views/superadmin/SuperAdminDashboard';
import { ManageOffices } from '../views/superadmin/ManageOffices';
import { UserManagement } from '../views/admin/UserManagement';
import { PrintLabels } from '../views/PrintLabels';
import { AuditTrail } from '../views/admin/AuditTrail';
import { ArchivedRequests } from '../views/admin/ArchivedRequests';
import { CommunicationBox } from '../views/CommunicationBox';
import { NotificationsCenter } from '../views/NotificationsCenter';
import { SettingsPage } from '../views/SettingsPage';

export const SuperAdminRoutes = ({ activeTab, onTabChange, onBack, canGoBack, previousTab, backLabel }) => {
  const backProps = { onBack: canGoBack ? onBack : undefined, canGoBack, previousTab, backLabel };

  switch (activeTab) {
    case 'register-user':
      return <UserManagement onNavigate={onTabChange} initialRegisterOpen {...backProps} />;
    case 'user-management':
      return <UserManagement onNavigate={onTabChange} {...backProps} />;
    case 'manage-offices':
      return <ManageOffices {...backProps} />;
    case 'print-labels':
      return <PrintLabels {...backProps} />;
    case 'archived-requests':
      return <ArchivedRequests {...backProps} />;
    case 'audit-log':
    case 'audit-trail':
      return <AuditTrail {...backProps} />;
    case 'communication-box':
      return <CommunicationBox {...backProps} />;
    case 'notifications':
      return <NotificationsCenter onNavigateTab={onTabChange} {...backProps} />;
    case 'settings':
      return <SettingsPage onClose={canGoBack && onBack ? onBack : () => onTabChange('superadmin-dashboard')} {...backProps} />;
    case 'superadmin-dashboard':
    default:
      return <SuperAdminDashboard onNavigate={onTabChange} />;
  }
};

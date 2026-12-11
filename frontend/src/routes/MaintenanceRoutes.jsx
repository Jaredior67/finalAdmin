import React from 'react';
import { MaintenanceDashboard } from '../views/maintenance/MaintenanceDashboard';
import { WorkQueue } from '../views/maintenance/WorkQueue';
import { PreventiveCalendar } from '../views/PreventiveCalendar';
import { CommunicationBox } from '../views/CommunicationBox';
import { NotificationsCenter } from '../views/NotificationsCenter';
import { ReplacementRequests } from '../views/ReplacementRequests';
import { SettingsPage } from '../views/SettingsPage';

export const MaintenanceRoutes = ({ activeTab, onTabChange, onBack, canGoBack, previousTab, backLabel }) => {
  const props = { activeTab, onTabChange };
  const backProps = { onBack: canGoBack ? onBack : undefined, canGoBack, previousTab, backLabel };

  switch (activeTab) {
    case 'tech-dashboard':
      return <MaintenanceDashboard onTabChange={onTabChange} />;

    case 'tech-emergency':
      return <WorkQueue {...props} {...backProps} initialView="urgent" />;

    case 'tech-history':
      return <WorkQueue {...props} {...backProps} initialView="completed" />;

    case 'tech-tasks':
      return <WorkQueue {...props} {...backProps} initialView="all" />;

    case 'tech-calendar':
      return <PreventiveCalendar {...backProps} />;

    case 'tech-messages':
      return <CommunicationBox {...backProps} />;

    case 'notifications':
      return <NotificationsCenter onNavigateTab={onTabChange} {...backProps} />;

    case 'replacement-requests':
      return <ReplacementRequests {...backProps} />;

    case 'settings':
      return <SettingsPage onClose={canGoBack && onBack ? onBack : () => onTabChange('tech-dashboard')} {...backProps} />;

    default:
      return <WorkQueue {...props} {...backProps} />;
  }
};

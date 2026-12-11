import React from 'react';
import { ExecutiveDashboard } from '../views/admin/ExecutiveDashboard';
import { JobRequests } from '../views/admin/JobRequests';
import { OfficialDocuments } from '../views/OfficialDocuments';
import { PreventiveCalendar } from '../views/PreventiveCalendar';
import { ArchivedRequests } from '../views/admin/ArchivedRequests';
import { AuditTrail } from '../views/admin/AuditTrail';
import { AnalyticsReports } from '../views/admin/AnalyticsReports';
import { CommunicationBox } from '../views/CommunicationBox';
import { NotificationsCenter } from '../views/NotificationsCenter';
import { ReplacementRequests } from '../views/ReplacementRequests';
import { SettingsPage } from '../views/SettingsPage';

export const AdminRoutes = ({ activeTab, onTabChange, jobRequestStatus, setJobRequestStatus, onBack, canGoBack, previousTab, backLabel }) => {
  const backProps = { onBack: canGoBack ? onBack : undefined, canGoBack, previousTab, backLabel };

  switch (activeTab) {
    case 'job-requests':
      return <JobRequests initialStatusTab={jobRequestStatus} {...backProps} />;
    case 'official-documents':
      return <OfficialDocuments {...backProps} />;
    case 'preventive-calendar':
      return <PreventiveCalendar {...backProps} />;
    case 'archived-requests':
      return <ArchivedRequests {...backProps} />;
    case 'audit-log':
    case 'audit-trail':
      return <AuditTrail {...backProps} />;
    case 'communication-box':
      return <CommunicationBox {...backProps} />;
    case 'notifications':
      return <NotificationsCenter onNavigateTab={onTabChange} {...backProps} />;
    case 'analytics-reports':
      return <AnalyticsReports {...backProps} />;
    case 'replacement-requests':
      return <ReplacementRequests {...backProps} />;
    case 'settings':
      return <SettingsPage onClose={canGoBack && onBack ? onBack : () => onTabChange('executive-dashboard')} {...backProps} />;
    case 'executive-dashboard':
    default:
      return <ExecutiveDashboard onNavigate={(tab, status) => {
        if (status) setJobRequestStatus(status);
        onTabChange(tab);
      }} />;
  }
};

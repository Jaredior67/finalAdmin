import React from 'react';
import { FacultyStaffDashboard } from '../views/faculty/FacultyStaffDashboard';
import { FacultyStaffPortal } from '../views/FacultyStaffPortal';
import { RequisitionHistory } from '../views/faculty/RequisitionHistory';
import { FacultyCommunication } from '../views/faculty/FacultyCommunication';
import { NotificationsCenter } from '../views/NotificationsCenter';
import { ReplacementRequests } from '../views/ReplacementRequests';
import { SettingsPage } from '../views/SettingsPage';
// SupervisorDashboard is embedded within the Faculty workspace for users with
// the Supervisor designation (is_supervisor=1). Supervisors log in through the
// Faculty/Staff tab and see the "Requests to Endorse" queue in the sidebar.
import { SupervisorDashboard } from '../views/supervisor/SupervisorDashboard';

export const FacultyRoutes = ({ activeTab, onTabChange, onBack, canGoBack, previousTab, backLabel }) => {
  const props = { activeTab, onTabChange };
  const backProps = { onBack: canGoBack ? onBack : undefined, canGoBack, previousTab, backLabel };

  switch (activeTab) {
    case 'faculty-dashboard':
      return <FacultyStaffDashboard onNavigate={onTabChange} />;
    case 'faculty-tickets':
      return <FacultyStaffPortal key="faculty-tickets" {...props} {...backProps} activeTab="faculty-tickets" />;
    case 'faculty-history':
      return <RequisitionHistory key="faculty-history" {...props} {...backProps} />;
    case 'faculty-messages':
    case 'communication-box':
      return <FacultyCommunication {...props} {...backProps} />;
    case 'notifications':
      return <NotificationsCenter onNavigateTab={onTabChange} {...backProps} />;
    case 'replacement-requests':
      return <ReplacementRequests {...backProps} />;
    case 'settings':
      return <SettingsPage onClose={canGoBack && onBack ? onBack : () => onTabChange(previousTab || 'faculty-dashboard')} {...backProps} />;
    // Supervisor queue — visible only when the user has the Supervisor designation.
    // Routing is gated in the Sidebar (supervisor nav items are only rendered
    // when isSupervisor=true), but we accept the tab here defensively.
    case 'supervisor-queue':
    case 'supervisor-approvals':
    case 'supervisor-dashboard':
      return <SupervisorDashboard {...backProps} />;
    default:
      return <FacultyStaffDashboard onNavigate={onTabChange} />;
  }
};

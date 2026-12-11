import React, { useState, useEffect } from 'react';
import { Bell, Menu, HelpCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { NotificationDrawer } from './NotificationDrawer';
import { HelpGuideModal } from '../common/HelpGuideModal';
import fixitLogo from '../../assets/fixit-logo.png';

/**
 * Top bar: brand + help + notifications only.
 *
 * The account block lives in the sidebar (Sidebar.jsx, `.sidebar-profile-card`)
 * as a plain identity card with no dropdown, and ticket search lives inside the
 * list views that need it (Job Requests, Archives, …) instead of one global box
 * here, so the header stays a single quiet row.
 */
export const Navbar = ({ onNavigateTab = null, sidebarCollapsed = false, onToggleMobileMenu = null }) => {
  const { currentUser, setIsLoginModalOpen } = useAuth();
  const { notifications } = useData();
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isNotifOpen) setIsNotifOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isNotifOpen]);

  const unreadNotifs = Array.isArray(notifications) ? notifications.filter(n => n && n.unread).length : 0;

  return (
    <header className={`top-navbar no-ticket-search${sidebarCollapsed ? ' is-sidebar-collapsed' : ''}`}>
      {/* Left Brand Section: Hamburger (on mobile) + FixIT logo + ISAT U Dumangas Campus */}
      <div className="navbar-brand-section">
        {onToggleMobileMenu && (
          <button
            type="button"
            className="mobile-menu-toggle-btn"
            onClick={onToggleMobileMenu}
            aria-label="Open navigation menu"
            title="Open navigation menu"
          >
            <Menu size={20} />
          </button>
        )}
        <img
          src={fixitLogo}
          alt="FixIT Logo"
          className="navbar-brand-mark"
          onError={(e) => { e.target.src = '/fixit-official-logo.png'; }}
        />
        <div className="navbar-brand-text">
          <span style={{ fontSize: '12.5px', fontWeight: '700', color: '#0f172a', letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block', width: '100%', lineHeight: 1.25 }}>
            ISAT U Dumangas Campus
          </span>
          <span style={{ fontSize: '11px', color: '#64748b', fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block', width: '100%', lineHeight: 1.2 }}>
            PDAS Facility Management
          </span>
        </div>
      </div>

      {/* Keeps the brand left and the actions right on desktop; hidden on mobile */}
      <div className="navbar-search-spacer" aria-hidden="true" />

      {/* Right Controls */}
      <div className="navbar-actions-section">
        {/* Notification Bell */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className="nav-icon-btn"
            onClick={() => setIsNotifOpen((prev) => !prev)}
            aria-label="View notifications"
            title="Notifications"
            style={{ display: 'flex', position: 'relative' }}
          >
            <Bell size={18} />
            {unreadNotifs > 0 && (
              <span style={{
                position: 'absolute',
                top: '6px',
                right: '6px',
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: '#dc2626'
              }} />
            )}
          </button>

          <NotificationDrawer
            isOpen={isNotifOpen}
            onClose={() => setIsNotifOpen(false)}
            onNavigateTab={onNavigateTab}
          />
        </div>

        {/* Help & User Guide (also reachable on mobile — the account menu is gone) */}
        <button
          type="button"
          className="nav-icon-btn navbar-help-btn"
          onClick={() => setIsHelpOpen(true)}
          aria-label="Help & User Guide"
          title="Help & User Guide"
          style={{ display: 'flex' }}
        >
          <HelpCircle size={18} />
        </button>

        {!currentUser && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setIsLoginModalOpen(true)}
          >
            Sign In
          </button>
        )}
      </div>

      <HelpGuideModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
    </header>
  );
};

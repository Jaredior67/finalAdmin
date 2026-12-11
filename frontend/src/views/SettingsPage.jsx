import React, { useState, useEffect, useMemo } from 'react';
import {
  User,
  Lock,
  Bell,
  Shield,
  Sliders,
  Camera,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Save,
  Mail,
  Building,
  IdCard,
  Key,
  Smartphone,
  Laptop,
  Clock,
  Check,
  Eye,
  EyeOff,
  LogOut,
  FileText,
  Wrench,
  Calendar,
  AlertTriangle,
  Layout,
  RefreshCw,
  Volume2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData, toLocalISODate } from '../context/DataContext';
import { apiUpdateUser, apiChangePassword } from '../backend/api';
import { JobRequestPrintSheet } from '../components/common/JobRequestPrintSheet';
import { Spinner } from '../components/ui/Spinner';
import { useOptionalToast } from '../components/ui/Toast';
import {
  sanitizePhoneInput,
  capitalizeWords,
  capitalizeFirstLetter,
  validatePhone12,
  validateEmail,
} from '../utils/inputValidation';
import { applyDisplayPreferences, loadDisplayPreferences } from '../utils/displayPreferences';
import { playSound, setSoundEnabled } from '../utils/soundEffects';
import { PageHeader } from '../components/common/PageHeader';
import { PasswordStrengthPanel, PasswordMatchHint } from '../components/common/PasswordStrengthPanel';
import { getPasswordValidationError } from '../utils/passwordPolicy';

const deriveProfileNameParts = (user) => {
  const fn = String(user?.firstName ?? user?.first_name ?? '').trim();
  const mn = String(user?.middleName ?? user?.middle_name ?? '').trim();
  const ln = String(user?.lastName ?? user?.last_name ?? '').trim();
  const ext = String(user?.extName ?? user?.ext_name ?? '').trim();
  if (fn || ln) {
    return { firstName: fn, middleName: mn, lastName: ln, extName: ext };
  }
  const parts = String(user?.name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', middleName: '', lastName: '', extName: ext };
  if (parts.length === 1) return { firstName: parts[0], middleName: '', lastName: '', extName: ext };
  if (parts.length === 2) return { firstName: parts[0], middleName: '', lastName: parts[1], extName: ext };
  return {
    firstName: parts[0],
    middleName: parts.slice(1, -1).join(' '),
    lastName: parts[parts.length - 1],
    extName: ext,
  };
};

export const SettingsPage = ({ onBack, backLabel }) => {
  const { currentUser, updateCurrentUser, logout, isMaintenance, isFacultyOrStaff, isAdmin } = useAuth();
  const toast = useOptionalToast();
  const {
    trackingConfig,
    updateTrackingConfig,
    peekNextTrackingNumber,
    formTemplateConfig,
    updateFormTemplateConfig,
    resetFormTemplateConfig,
    refreshUserData
  } = useData();

  // Active Tab State
  const [activeTab, setActiveTabState] = useState(() => {
    return (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('fixit_settings_tab')) || 'profile';
  });
  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    try { sessionStorage.setItem('fixit_settings_tab', tab); } catch { }
  };

  // Form State
  const initialNameParts = deriveProfileNameParts(currentUser);
  const [photo, setPhoto] = useState(currentUser?.avatarUrl || '');
  const [avatarColor, setAvatarColor] = useState(currentUser?.avatarColor || '#071746');
  const [firstName, setFirstName] = useState(initialNameParts.firstName);
  const [middleName, setMiddleName] = useState(initialNameParts.middleName);
  const [lastName, setLastName] = useState(initialNameParts.lastName);
  const [extName, setExtName] = useState(initialNameParts.extName);
  const name = [firstName, middleName, lastName, extName].map((s) => String(s || '').trim()).filter(Boolean).join(' ');
  const [title, setTitle] = useState(currentUser?.roleTitle || currentUser?.title || '');
  const [academicRank, setAcademicRank] = useState(currentUser?.academicRank || '');
  const [phone, setPhone] = useState(currentUser?.contactNumber || currentUser?.phone || '');
  const [department, setDepartment] = useState(currentUser?.department || '');
  const [officeRoom, setOfficeRoom] = useState(currentUser?.officeRoom || currentUser?.office || '');
  const [altEmail, setAltEmail] = useState(currentUser?.altEmail || '');
  const [emergencyContact, setEmergencyContact] = useState(currentUser?.emergencyContact || '');
  const [bio, setBio] = useState(currentUser?.bio || '');

  // Password / Security State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Notification Preferences
  const [notifPrefs, setNotifPrefs] = useState({
    statusUpdates: currentUser?.notifPrefs?.statusUpdates ?? true,
    urgentAlerts: currentUser?.notifPrefs?.urgentAlerts ?? true,
    signatureGate: currentUser?.notifPrefs?.signatureGate ?? true,
    evaluationReminders: currentUser?.notifPrefs?.evaluationReminders ?? true,
    preventiveCalendar: currentUser?.notifPrefs?.preventiveCalendar ?? true,
    systemAnnouncements: currentUser?.notifPrefs?.systemAnnouncements ?? true,
    soundEffects: currentUser?.notifPrefs?.soundEffects ?? true
  });

  // Display Preferences
  const [displayPrefs, setDisplayPrefs] = useState(() => loadDisplayPreferences(currentUser?.displayPrefs));

  // Tracking Numbers (admin)
  const [trackingDraft, setTrackingDraft] = useState(null);
  const [trackingMsg, setTrackingMsg] = useState('');
  useEffect(() => {
    if (activeTab === 'tracking' && trackingConfig && !trackingDraft) setTrackingDraft({ ...trackingConfig });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Form Template Customizer (admin)
  const [templateDraft, setTemplateDraft] = useState(null);
  const [templateMsg, setTemplateMsg] = useState('');
  const [templateMessageType, setTemplateMessageType] = useState('success');
  const [showLivePreview, setShowLivePreview] = useState(true);
  useEffect(() => {
    if (activeTab === 'form-template' && formTemplateConfig && !templateDraft) {
      setTemplateDraft({ ...formTemplateConfig });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Feedback Messages
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('');

  // Current browser/device summary (derived from real browser userAgent)
  const currentSessionInfo = useMemo(() => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isMobile = /Android|iPhone|iPad|Mobile/i.test(ua);
    const browser = /Edg\//i.test(ua)
      ? 'Microsoft Edge'
      : /Chrome\//i.test(ua)
        ? 'Google Chrome'
        : /Firefox\//i.test(ua)
          ? 'Mozilla Firefox'
          : /Safari\//i.test(ua)
            ? 'Safari'
            : 'Web Browser';
    const platform = /Windows/i.test(ua)
      ? 'Windows PC'
      : /Mac OS/i.test(ua)
        ? 'macOS'
        : /Android/i.test(ua)
          ? 'Android Device'
          : /iPhone|iPad/i.test(ua)
            ? 'iOS Device'
            : 'Desktop Browser';
    return { isMobile, browser, platform };
  }, []);

  // Sync with current user on load or when fresh MySQL profile data arrives
  useEffect(() => {
    if (currentUser) {
      const parts = deriveProfileNameParts(currentUser);
      setPhoto(currentUser.avatarUrl || '');
      setAvatarColor(currentUser.avatarColor || '#071746');
      setFirstName(parts.firstName);
      setMiddleName(parts.middleName);
      setLastName(parts.lastName);
      setExtName(parts.extName);
      setTitle(currentUser.roleTitle || currentUser.title || '');
      setAcademicRank(currentUser.academicRank || '');
      setPhone(currentUser.contactNumber || currentUser.phone || '');
      setDepartment(currentUser.department || '');
      setOfficeRoom(currentUser.officeRoom || currentUser.office || '');
      setAltEmail(currentUser.altEmail || '');
      setEmergencyContact(currentUser.emergencyContact || '');
      setBio(currentUser.bio || '');
      if (currentUser.notifPrefs) setNotifPrefs(currentUser.notifPrefs);
      if (currentUser.displayPrefs) setDisplayPrefs(loadDisplayPreferences(currentUser.displayPrefs));
    }
  }, [currentUser]);

  // Photo Uploader
  const handlePhotoUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPhoto(reader.result);
      showMessage('Profile photo uploaded. Click "Save" to persist.', 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    setPhoto('');
    showMessage('Profile photo removed. Initial avatar will be displayed.', 'success');
  };

  const showMessage = (msg, type = 'success') => {
    setMessage(msg);
    setMessageType(type);
    setTimeout(() => {
      setMessage('');
      setMessageType('');
    }, 4500);
  };

  // Password Strength Calculator
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingSecurity, setIsSavingSecurity] = useState(false);

  // Save Profile
  const handleSaveProfile = async (e) => {
    e?.preventDefault();
    if (isSavingProfile) return;
    const cleanFirst = firstName.trim();
    const cleanMiddle = middleName.trim();
    const cleanLast = lastName.trim();
    const cleanExt = extName.trim();
    if (!cleanFirst || !cleanLast) {
      showMessage('First Name and Last Name are required.', 'error');
      return;
    }
    const phoneErr = validatePhone12(phone, { required: false, label: 'Phone number' });
    if (phoneErr) {
      showMessage(phoneErr, 'error');
      return;
    }
    const altEmailErr = validateEmail(altEmail, { required: false, label: 'Alternate email' });
    if (altEmailErr) {
      showMessage(altEmailErr, 'error');
      return;
    }

    const composedName = [cleanFirst, cleanMiddle, cleanLast, cleanExt].filter(Boolean).join(' ');
    const profileUpdates = {
      firstName: cleanFirst,
      first_name: cleanFirst,
      middleName: cleanMiddle,
      middle_name: cleanMiddle,
      lastName: cleanLast,
      last_name: cleanLast,
      extName: cleanExt,
      ext_name: cleanExt,
      name: composedName,
      roleTitle: title.trim(),
      academicRank: academicRank.trim(),
      phone: phone.trim(),
      contactNumber: phone.trim(),
      department: department.trim(),
      office: officeRoom.trim(),
      officeRoom: officeRoom.trim(),
      altEmail: altEmail.trim(),
      emergencyContact: emergencyContact.trim(),
      bio: bio.trim(),
      avatarUrl: photo,
      idPhotoUrl: photo,
      avatarColor: avatarColor,
      initial: cleanFirst.charAt(0).toUpperCase()
    };

    // Persist to backend first so server validation errors surface clearly
    setIsSavingProfile(true);
    try {
      let persistedUser = null;
      if (currentUser?.id) {
        const res = await apiUpdateUser(currentUser.id, {
          firstName: cleanFirst,
          middleName: cleanMiddle,
          lastName: cleanLast,
          extName: cleanExt,
          roleTitle: title.trim(),
          academicRank: academicRank.trim(),
          contactNumber: phone.trim(),
          altEmail: altEmail.trim(),
          bio: bio.trim(),
          avatarColor: avatarColor,
          idPhotoUrl: photo,
          department: department.trim(),
          office: officeRoom.trim(),
        });
        persistedUser = res?.user || null;
      }
      const nextUser = persistedUser ? { ...profileUpdates, ...persistedUser } : profileUpdates;
      updateCurrentUser(nextUser);
      if (typeof refreshUserData === 'function') {
        refreshUserData().catch(() => { });
      }
      showMessage('Profile information updated and saved!', 'success');
      toast?.success?.('Profile information updated and saved!');
    } catch (err) {
      const errMsg = err?.message || 'Could not save profile changes.';
      showMessage(errMsg, 'error');
      toast?.error?.(errMsg);
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Save Security
  const handleSaveSecurity = async (e) => {
    e?.preventDefault();
    if (isSavingSecurity) return;
    if (!currentPassword && !newPassword) {
      showMessage('Please enter your current password and a new password to update credentials.', 'error');
      return;
    }

    if (!currentPassword) {
      showMessage('Please enter your current password.', 'error');
      return;
    }

    const pwErr = getPasswordValidationError(newPassword, {
      firstName,
      lastName,
      email: currentUser?.email,
      idNumber: currentUser?.idNumber,
    });
    if (pwErr) {
      showMessage(pwErr, 'error');
      return;
    }

    if (newPassword !== confirmPassword) {
      showMessage('New passwords do not match.', 'error');
      return;
    }

    setIsSavingSecurity(true);
    try {
      await apiChangePassword(currentPassword, newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setCurrentPassword('');
      showMessage('Password updated successfully! Please keep your new password safe.', 'success');
    } catch (err) {
      showMessage(err.message || 'Failed to update password. Please check your current password.', 'error');
    } finally {
      setIsSavingSecurity(false);
    }
  };

  // Save Notifications
  const handleSaveNotifications = () => {
    setSoundEnabled(notifPrefs.soundEffects);
    updateCurrentUser({ notifPrefs });
    showMessage('Notification preferences saved successfully.', 'success');
  };

  // Save Display Preferences
  const handleSaveDisplay = () => {
    const applied = applyDisplayPreferences(displayPrefs);
    updateCurrentUser({ displayPrefs: applied });
    showMessage('Display & interface settings saved successfully.', 'success');
  };

  useEffect(() => {
    applyDisplayPreferences(displayPrefs);
  }, [displayPrefs]);

  // Pre-set avatar colors
  const avatarColors = ['#071746', '#059669', '#d97706', '#7c3aed', '#dc2626', '#0284c7', '#475569'];

  // Unsaved Changes Tracking (drives inline Reset button beside Save)
  const isProfileDirty = useMemo(() => {
    const orig = deriveProfileNameParts(currentUser);
    return firstName !== orig.firstName ||
      middleName !== orig.middleName ||
      lastName !== orig.lastName ||
      extName !== orig.extName ||
      title !== (currentUser?.roleTitle || currentUser?.title || '') ||
      academicRank !== (currentUser?.academicRank || '') ||
      phone !== (currentUser?.contactNumber || currentUser?.phone || '') ||
      department !== (currentUser?.department || '') ||
      officeRoom !== (currentUser?.officeRoom || currentUser?.office || '') ||
      altEmail !== (currentUser?.altEmail || '') ||
      bio !== (currentUser?.bio || '') ||
      avatarColor !== (currentUser?.avatarColor || '#071746') ||
      photo !== (currentUser?.avatarUrl || '');
  }, [firstName, middleName, lastName, extName, title, academicRank, phone, department, officeRoom, altEmail, bio, avatarColor, photo, currentUser]);

  const isNotifDirty = useMemo(() => {
    const orig = currentUser?.notifPrefs || {};
    return Object.keys(notifPrefs).some(k => notifPrefs[k] !== (orig[k] ?? true));
  }, [notifPrefs, currentUser]);

  const isDisplayDirty = useMemo(() => {
    const orig = loadDisplayPreferences(currentUser?.displayPrefs);
    return displayPrefs.tableDensity !== orig.tableDensity ||
      displayPrefs.defaultView !== orig.defaultView ||
      displayPrefs.autoSaveDrafts !== orig.autoSaveDrafts ||
      displayPrefs.highContrastBadges !== orig.highContrastBadges ||
      displayPrefs.textScale !== orig.textScale ||
      displayPrefs.reducedMotion !== orig.reducedMotion;
  }, [displayPrefs, currentUser]);

  const handleResetActiveTab = () => {
    if (activeTab === 'profile') {
      const orig = deriveProfileNameParts(currentUser);
      setFirstName(orig.firstName);
      setMiddleName(orig.middleName);
      setLastName(orig.lastName);
      setExtName(orig.extName);
      setTitle(currentUser?.roleTitle || currentUser?.title || '');
      setAcademicRank(currentUser?.academicRank || '');
      setPhone(currentUser?.contactNumber || currentUser?.phone || '');
      setDepartment(currentUser?.department || '');
      setOfficeRoom(currentUser?.officeRoom || currentUser?.office || '');
      setAltEmail(currentUser?.altEmail || '');
      setBio(currentUser?.bio || '');
      setAvatarColor(currentUser?.avatarColor || '#071746');
      setPhoto(currentUser?.avatarUrl || '');
    } else if (activeTab === 'security') {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } else if (activeTab === 'notifications') {
      setNotifPrefs({
        statusUpdates: currentUser?.notifPrefs?.statusUpdates ?? true,
        urgentAlerts: currentUser?.notifPrefs?.urgentAlerts ?? true,
        signatureGate: currentUser?.notifPrefs?.signatureGate ?? true,
        evaluationReminders: currentUser?.notifPrefs?.evaluationReminders ?? true,
        preventiveCalendar: currentUser?.notifPrefs?.preventiveCalendar ?? true,
        systemAnnouncements: currentUser?.notifPrefs?.systemAnnouncements ?? true,
        soundEffects: currentUser?.notifPrefs?.soundEffects ?? true
      });
    } else if (activeTab === 'preferences') {
      const resetPrefs = loadDisplayPreferences(currentUser?.displayPrefs);
      setDisplayPrefs(resetPrefs);
      applyDisplayPreferences(resetPrefs);
    }
    showMessage('Changes reset to last saved state.', 'info');
  };

  const displayTitle = title || (isMaintenance ? 'Maintenance Specialist' : isFacultyOrStaff ? 'Faculty' : 'PDAS Administrator');
  const showRoleSubtitle = displayTitle && displayTitle.trim().toLowerCase() !== String(name || '').trim().toLowerCase();
  const resolvedEmail = currentUser?.email || currentUser?.gmail || '';
  const resolvedIdNumber = (currentUser?.idNumber || currentUser?.id_number || '').trim() || 'Not assigned';

  const accountTabs = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'security', label: 'Security', icon: Lock },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'permissions', label: 'Role & Permissions', icon: Shield },
    { id: 'preferences', label: 'Display', icon: Sliders },
  ];
  const adminTabs = isAdmin
    ? [
        { id: 'form-template', label: 'Form Template', icon: Layout },
        { id: 'tracking', label: 'Tracking Numbers', icon: FileText },
      ]
    : [];

  return (
    <div className="settings-page-root">
      <PageHeader
        breadcrumbs={['Account', 'Settings']}
        title="Settings"
        description="Manage your profile, password, notifications, and workspace preferences."
        onBack={onBack}
        backLabel={backLabel}
      />

      {/* Feedback Banner */}
      {message && (
        <div
          className={`settings-feedback-banner ${messageType === 'success' ? 'is-success' : messageType === 'info' ? 'is-info' : 'is-error'}`}
          role={messageType === 'error' ? 'alert' : 'status'}
        >
          {messageType === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{message}</span>
        </div>
      )}

      <div className="settings-shell">
        {/* Left Navigation Rail (Desktop) / Compact Identity + Scrollable Tab Bar (Mobile) */}
        <aside className="settings-rail" aria-label="Settings navigation">
          <div className="settings-hero-identity">
            <div className="settings-rail-avatar" style={{ backgroundColor: avatarColor || '#071746' }}>
              {photo ? (
                <img src={photo} alt="Avatar" className="settings-avatar-img" />
              ) : (
                currentUser?.initial || name?.charAt(0) || 'U'
              )}
            </div>
            <div className="settings-rail-identity-text">
              <div className="settings-rail-name">{name || 'FixIT User'}</div>
              <div className="settings-rail-sub">
                {showRoleSubtitle ? displayTitle : (resolvedEmail || 'Active Account')}
              </div>
              {showRoleSubtitle && resolvedEmail && (
                <div className="settings-rail-email">{resolvedEmail}</div>
              )}
            </div>
          </div>

          <nav className="settings-tabs-bar hide-scrollbar" aria-label="Settings sections">
            {accountTabs.map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`settings-tab-pill${isActive ? ' is-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <Icon size={16} />
                  <span>{tab.label}</span>
                </button>
              );
            })}

            {adminTabs.length > 0 && (
              <>
                <div className="settings-rail-divider" aria-hidden="true" />
                <div className="settings-rail-section-label">Administration</div>
                {adminTabs.map(tab => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={`settings-tab-pill${isActive ? ' is-active' : ''}`}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => setActiveTab(tab.id)}
                    >
                      <Icon size={16} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </>
            )}
          </nav>
        </aside>

        {/* Main Content Column */}
        <div className="settings-content">
      {/* TAB 1: PROFILE */}
      {activeTab === 'profile' && (
        <div className="settings-card settings-panel">
          <div className="settings-panel-header">
            <h2 className="settings-panel-title">Profile</h2>
            <p className="settings-panel-subtitle">
              Your name, photo, and office details shown on job requests and campus communications.
            </p>
          </div>

          <form onSubmit={handleSaveProfile}>
            {/* Photo & Avatar Subsection */}
            <div className="settings-section-block">
              <div className="settings-photo-row">
                <div className="settings-photo-preview">
                  <div className="settings-avatar-lg" style={{ backgroundColor: avatarColor || '#071746' }}>
                    {photo ? (
                      <img src={photo} alt="Profile" className="settings-avatar-img" />
                    ) : (
                      currentUser?.initial || name?.charAt(0) || 'U'
                    )}
                  </div>
                  <div className="settings-photo-meta">
                    <div className="settings-photo-title">Profile Photo</div>
                    <div className="settings-photo-hint">JPG or PNG. Shown in navigation, messages, and records.</div>
                    <div className="settings-avatar-swatches" aria-label="Avatar fallback color">
                      {avatarColors.map(color => (
                        <button
                          key={color}
                          type="button"
                          className={`settings-swatch${avatarColor === color ? ' is-selected' : ''}`}
                          style={{ backgroundColor: color }}
                          onClick={() => setAvatarColor(color)}
                          aria-label={`Select avatar color ${color}`}
                          title={color}
                        />
                      ))}
                    </div>
                  </div>
                </div>
                <div className="settings-photo-actions">
                  <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Camera size={14} /> Upload Photo
                    <input type="file" accept="image/*" onChange={handlePhotoUpload} hidden />
                  </label>
                  {photo && (
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      onClick={handleRemovePhoto}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Trash2 size={14} /> Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Personal Details Subsection */}
            <div className="settings-section-block">
              <div className="settings-subsection-heading">Personal Details</div>
              <div className="settings-field-grid settings-field-grid--4">
                <div className="form-group">
                  <label className="form-label">First Name <span className="label-required">*</span></label>
                  <input
                    type="text"
                    className="form-input"
                    value={firstName}
                    onChange={(e) => setFirstName(capitalizeWords(e.target.value))}
                    placeholder="e.g. Juan"
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Middle Name</label>
                  <input
                    type="text"
                    className="form-input"
                    value={middleName}
                    onChange={(e) => setMiddleName(capitalizeWords(e.target.value))}
                    placeholder="Optional"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Last Name <span className="label-required">*</span></label>
                  <input
                    type="text"
                    className="form-input"
                    value={lastName}
                    onChange={(e) => setLastName(capitalizeWords(e.target.value))}
                    placeholder="e.g. Dela Cruz"
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Extension</label>
                  <select
                    className="form-select"
                    value={
                      !extName
                        ? ''
                        : ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'].includes(extName)
                          ? extName
                          : '__other__'
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      setExtName(val === '__other__' ? ' ' : val);
                    }}
                  >
                    <option value="">None</option>
                    {['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'].map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                    <option value="__other__">Other…</option>
                  </select>
                  {extName && !['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'].includes(extName) && (
                    <input
                      type="text"
                      className="form-input"
                      maxLength={20}
                      value={extName.trimStart()}
                      onChange={(e) => setExtName(e.target.value || ' ')}
                      placeholder="e.g. VI, Ph.D."
                      style={{ marginTop: '6px' }}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Work & Contact Subsection */}
            <div className="settings-section-block">
              <div className="settings-subsection-heading">Work &amp; Contact</div>
              <div className="settings-field-grid settings-field-grid--2">
                <div className="form-group">
                  <label className="form-label">Designation / Title</label>
                  <input
                    type="text"
                    className="form-input"
                    value={title}
                    onChange={(e) => setTitle(capitalizeWords(e.target.value))}
                    placeholder="e.g. Associate Professor / Maintenance Specialist"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Academic Rank / Position</label>
                  <input
                    type="text"
                    className="form-input"
                    value={academicRank}
                    onChange={(e) => setAcademicRank(capitalizeWords(e.target.value))}
                    placeholder="e.g. Instructor I, Administrative Officer II"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Department / Academic Office</label>
                  <input
                    type="text"
                    className="form-input"
                    value={department}
                    onChange={(e) => setDepartment(capitalizeWords(e.target.value))}
                    placeholder="e.g. Technology Building"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Campus Office / Room</label>
                  <input
                    type="text"
                    className="form-input"
                    value={officeRoom}
                    onChange={(e) => setOfficeRoom(capitalizeWords(e.target.value))}
                    placeholder="e.g. CEA Building Room 204"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Mobile Number</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    className="form-input"
                    value={phone}
                    onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                    placeholder="09123456789"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Alternate Email</label>
                  <input
                    type="email"
                    className="form-input"
                    value={altEmail}
                    onChange={(e) => setAltEmail(e.target.value)}
                    placeholder="Optional backup email"
                  />
                </div>
              </div>
            </div>

            {/* Account Identity Metadata Strip */}
            <div className="settings-section-block">
              <div className="settings-subsection-heading">Account Identity</div>
              <div className="settings-readonly-strip">
                <div className="settings-readonly-item">
                  <span className="settings-readonly-label"><Mail size={13} /> Account Email</span>
                  <span className="settings-readonly-value">{resolvedEmail || 'Not set'}</span>
                </div>
                <div className="settings-readonly-item">
                  <span className="settings-readonly-label"><IdCard size={13} /> Employee / Faculty ID</span>
                  <span className="settings-readonly-value">{resolvedIdNumber}</span>
                </div>
                <div className="settings-readonly-item">
                  <span className="settings-readonly-label"><Building size={13} /> Primary Assignment</span>
                  <span className="settings-readonly-value">{department || officeRoom || 'ISAT U Dumangas Campus'}</span>
                </div>
              </div>
            </div>

            {/* Notes Subsection */}
            <div className="settings-section-block settings-section-block--last">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Notes</label>
                <textarea
                  className="form-textarea"
                  rows="3"
                  value={bio}
                  onChange={(e) => setBio(capitalizeFirstLetter(e.target.value))}
                  placeholder="Optional notes about your office location, shift coverage, or contact preferences…"
                />
              </div>
            </div>

            <div className="settings-panel-footer">
              <div className="settings-actions-group">
                {isProfileDirty && (
                  <button type="button" className="btn btn-secondary" onClick={handleResetActiveTab} disabled={isSavingProfile}>
                    Reset
                  </button>
                )}
                <button type="submit" className="btn btn-primary" disabled={isSavingProfile} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  {isSavingProfile ? <Spinner size={15} /> : <Save size={15} />}
                  <span>{isSavingProfile ? 'Saving…' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: SECURITY */}
      {activeTab === 'security' && (
        <div className="settings-stack">
          {/* Change Password Card */}
          <div className="settings-card settings-panel">
            <div className="settings-panel-header">
              <h2 className="settings-panel-title">Change Password</h2>
              <p className="settings-panel-subtitle">
                Update your password regularly to keep your account secure.
              </p>
            </div>

            <form onSubmit={handleSaveSecurity}>
              <div className="settings-section-block settings-section-block--last">
                <div className="form-group" style={{ maxWidth: '440px', marginBottom: '16px' }}>
                  <label className="form-label">Current Password</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showCurrentPassword ? 'text' : 'password'}
                      className="form-input"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      style={{ paddingRight: '40px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                      aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                      aria-pressed={showCurrentPassword}
                      style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', color: '#64748b', cursor: 'pointer' }}
                    >
                      {showCurrentPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div className="settings-field-grid settings-field-grid--2">
                  <div className="form-group">
                    <label className="form-label">New Password</label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        className="form-input"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Create a strong new password"
                        style={{ paddingRight: '40px' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                        aria-pressed={showNewPassword}
                        style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', color: '#64748b', cursor: 'pointer' }}
                      >
                        {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>

                    <PasswordStrengthPanel
                      password={newPassword}
                      context={{
                        firstName,
                        lastName,
                        email: currentUser?.email,
                        idNumber: currentUser?.idNumber,
                      }}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Confirm New Password</label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        className="form-input"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-type new password"
                        style={{ paddingRight: '40px' }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        aria-pressed={showConfirmPassword}
                        style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', color: '#64748b', cursor: 'pointer' }}
                      >
                        {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    <PasswordMatchHint password={newPassword} confirmPassword={confirmPassword} />
                  </div>
                </div>
              </div>

              <div className="settings-panel-footer">
                <div className="settings-actions-group">
                  {(currentPassword || newPassword || confirmPassword) && (
                    <button type="button" className="btn btn-secondary" onClick={handleResetActiveTab} disabled={isSavingSecurity}>
                      Clear
                    </button>
                  )}
                  <button type="submit" className="btn btn-primary" disabled={isSavingSecurity} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    {isSavingSecurity ? <Spinner size={15} /> : <Save size={15} />}
                    <span>{isSavingSecurity ? 'Updating…' : 'Update Password'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Active Session Card */}
          <div className="settings-card settings-panel">
            <div className="settings-panel-header settings-panel-header--row">
              <div>
                <h2 className="settings-panel-title">Active Session</h2>
                <p className="settings-panel-subtitle">
                  Sessions expire after 30 minutes of inactivity. Signing out revokes this device token immediately.
                </p>
              </div>
              {typeof logout === 'function' && (
                <button
                  type="button"
                  className="btn btn-danger-outline btn-sm"
                  onClick={() => logout()}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}
                >
                  <LogOut size={14} /> Sign Out
                </button>
              )}
            </div>

            <div className="settings-session-row">
              <div className="settings-session-info">
                <div className="settings-session-icon">
                  {currentSessionInfo.isMobile ? <Smartphone size={18} /> : <Laptop size={18} />}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="settings-session-title">
                    {currentSessionInfo.platform}
                    <span className="settings-status-pill is-active">This device</span>
                  </div>
                  <div className="settings-session-meta">
                    {currentSessionInfo.browser} · {currentUser?.email || 'Signed-in user'}
                  </div>
                </div>
              </div>
              <div className="settings-session-time">
                <Clock size={13} /> Active now
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <div className="settings-card settings-panel">
          <div className="settings-panel-header">
            <h2 className="settings-panel-title">Notifications</h2>
            <p className="settings-panel-subtitle">
              Choose which alerts and reminders you want to receive.
            </p>
          </div>

          <div className="settings-row-list">
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">Request Status Updates</div>
                <div className="settings-row-desc">
                  Alerts when a job request is reviewed, approved, assigned, or completed.
                </div>
              </div>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={notifPrefs.statusUpdates}
                  onChange={(e) => setNotifPrefs({ ...notifPrefs, statusUpdates: e.target.checked })}
                />
                <span className="toggle-slider"></span>
              </label>
            </div>

            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">Signature &amp; Form Reminders</div>
                <div className="settings-row-desc">
                  Reminders when an official QF-PDAS-DC-01 form is ready for signatures or verification.
                </div>
              </div>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={notifPrefs.signatureGate}
                  onChange={(e) => setNotifPrefs({ ...notifPrefs, signatureGate: e.target.checked })}
                />
                <span className="toggle-slider"></span>
              </label>
            </div>

            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">Preventive Maintenance Reminders</div>
                <div className="settings-row-desc">
                  Advance notices before scheduled HVAC, electrical, and facility inspections.
                </div>
              </div>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={notifPrefs.preventiveCalendar}
                  onChange={(e) => setNotifPrefs({ ...notifPrefs, preventiveCalendar: e.target.checked })}
                />
                <span className="toggle-slider"></span>
              </label>
            </div>

            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">Notification Sound</div>
                <div className="settings-row-desc">
                  Play a subtle chime when new notifications or direct messages arrive.
                </div>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => playSound('notification', { force: true })}
                  aria-label="Test notification sound"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '5px 10px', fontSize: '12px' }}
                >
                  <Volume2 size={13} />
                  <span>Test</span>
                </button>
                <label className="toggle-switch">
                  <input
                    type="checkbox"
                    checked={notifPrefs.soundEffects}
                    onChange={(e) => {
                      const nextVal = e.target.checked;
                      setNotifPrefs({ ...notifPrefs, soundEffects: nextVal });
                      setSoundEnabled(nextVal);
                    }}
                  />
                  <span className="toggle-slider"></span>
                </label>
              </div>
            </div>
          </div>

          <div className="settings-panel-footer">
            <div className="settings-actions-group">
              {isNotifDirty && (
                <button type="button" className="btn btn-secondary" onClick={handleResetActiveTab}>
                  Reset
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={handleSaveNotifications} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <Save size={15} /> Save Preferences
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ROLE & PERMISSIONS */}
      {activeTab === 'permissions' && (
        <div className="settings-card settings-panel">
          <div className="settings-panel-header">
            <h2 className="settings-panel-title">Role &amp; Permissions</h2>
            <p className="settings-panel-subtitle">
              Permissions assigned to your current role: <strong>{currentUser?.roleTitle || currentUser?.title || (isMaintenance ? 'Maintenance Personnel' : isFacultyOrStaff ? 'Faculty / Staff' : 'Administrator')}</strong>.
            </p>
          </div>

          <div className="settings-row-list">
            {[
              {
                icon: FileText,
                title: 'Job Request Submission',
                desc: 'Submit maintenance requests across all official PDAS categories with photos and room QR tags.',
                granted: true,
                note: 'Allowed',
              },
              {
                icon: Key,
                title: 'Approvals & Archive Verification',
                desc: 'Verify endorsements, approve requests, and archive completed records.',
                granted: !isFacultyOrStaff,
                note: isFacultyOrStaff ? 'Admin only' : 'Allowed',
              },
              {
                icon: Wrench,
                title: 'Maintenance Execution & Work Logs',
                desc: 'Accept assigned work orders, log repair progress, and mark jobs completed.',
                granted: isMaintenance || !isFacultyOrStaff,
                note: (!isMaintenance && isFacultyOrStaff) ? 'Maintenance & Admin' : 'Allowed',
              },
              {
                icon: AlertTriangle,
                title: 'Asset Replacement Flagging',
                desc: 'Flag irreparable items and route them for replacement review.',
                granted: isMaintenance || !isFacultyOrStaff,
                note: (!isMaintenance && isFacultyOrStaff) ? 'Maintenance & Admin' : 'Allowed',
              },
              {
                icon: Calendar,
                title: 'Preventive Maintenance Schedule',
                desc: 'View scheduled campus maintenance windows and inspection dates.',
                granted: true,
                note: 'Allowed',
              },
              {
                icon: Sliders,
                title: 'Account & Role Administration',
                desc: 'Create user accounts, manage offices, and oversee system access.',
                granted: !isFacultyOrStaff && !isMaintenance,
                note: (isFacultyOrStaff || isMaintenance) ? 'Admin only' : 'Allowed',
              },
            ].map((perm) => {
              const PermIcon = perm.icon;
              return (
                <div key={perm.title} className="settings-row">
                  <div className="settings-perm-left">
                    <div className={`settings-perm-icon ${perm.granted ? 'is-granted' : ''}`}>
                      <PermIcon size={16} />
                    </div>
                    <div className="settings-row-text">
                      <div className="settings-row-title">{perm.title}</div>
                      <div className="settings-row-desc">{perm.desc}</div>
                    </div>
                  </div>
                  <span className={`settings-status-pill ${perm.granted ? 'is-active' : 'is-muted'}`}>
                    {perm.granted && <Check size={12} />}
                    <span>{perm.note}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: DISPLAY & PREFERENCES */}
      {activeTab === 'preferences' && (
        <div className="settings-card settings-panel">
          <div className="settings-panel-header">
            <h2 className="settings-panel-title">Display &amp; Preferences</h2>
            <p className="settings-panel-subtitle">
              Adjust how tables, text, and local drafts behave on this device.
            </p>
          </div>

          <div className="settings-section-block">
            <div className="settings-field-grid settings-field-grid--3">
              <div className="form-group">
                <label className="form-label">Table Density</label>
                <select
                  className="form-select"
                  value={displayPrefs.tableDensity}
                  onChange={(e) => setDisplayPrefs({ ...displayPrefs, tableDensity: e.target.value })}
                >
                  <option value="comfortable">Comfortable (Standard)</option>
                  <option value="compact">Compact (More rows)</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Default Landing Page</label>
                <select
                  className="form-select"
                  value={displayPrefs.defaultView}
                  onChange={(e) => setDisplayPrefs({ ...displayPrefs, defaultView: e.target.value })}
                >
                  <option value="default">Role Dashboard</option>
                  <option value="job-requests">Job Requests</option>
                  <option value="calendar">Maintenance Schedule</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Text Size</label>
                <select
                  className="form-select"
                  value={displayPrefs.textScale || 'normal'}
                  onChange={(e) => setDisplayPrefs({ ...displayPrefs, textScale: e.target.value })}
                >
                  <option value="normal">Standard (100%)</option>
                  <option value="large">Large (112%)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="settings-row-list">
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">Auto-Save Request Drafts</div>
                <div className="settings-row-desc">
                  Save unsubmitted job request entries locally so you don't lose progress.
                </div>
              </div>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={displayPrefs.autoSaveDrafts}
                  onChange={(e) => setDisplayPrefs({ ...displayPrefs, autoSaveDrafts: e.target.checked })}
                />
                <span className="toggle-slider"></span>
              </label>
            </div>

            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">High-Contrast Status Badges</div>
                <div className="settings-row-desc">
                  Add stronger outlines on status badges for easier reading outdoors or on mobile.
                </div>
              </div>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={displayPrefs.highContrastBadges}
                  onChange={(e) => setDisplayPrefs({ ...displayPrefs, highContrastBadges: e.target.checked })}
                />
                <span className="toggle-slider"></span>
              </label>
            </div>

            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-title">Reduce Motion</div>
                <div className="settings-row-desc">
                  Minimize interface transitions and animations.
                </div>
              </div>
              <label className="toggle-switch">
                <input
                  type="checkbox"
                  checked={Boolean(displayPrefs.reducedMotion)}
                  onChange={(e) => setDisplayPrefs({ ...displayPrefs, reducedMotion: e.target.checked })}
                />
                <span className="toggle-slider"></span>
              </label>
            </div>
          </div>

          <div className="settings-panel-footer">
            <div className="settings-actions-group">
              {isDisplayDirty && (
                <button type="button" className="btn btn-secondary" onClick={handleResetActiveTab}>
                  Reset
                </button>
              )}
              <button type="button" className="btn btn-primary" onClick={handleSaveDisplay} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                <Save size={15} /> Save Preferences
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: FORM TEMPLATE & LAYOUT EDITOR (ADMIN ONLY) */}
      {activeTab === 'form-template' && isAdmin && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="settings-card">
            <div className="settings-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <div className="settings-card-title">
                  <Layout size={18} color="#001f9c" /> Form Template &amp; Layout Customization (QF-PDAS-DC-01)
                </div>
                <div className="settings-card-subtitle">
                  Configure the official university header, body metadata labels, layout typography, attached photo visibility, and footer signatories. Changes reflect on all printed slips and document previews.
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowLivePreview(!showLivePreview)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <Eye size={14} /> {showLivePreview ? 'Hide Live Preview' : 'Show Live Preview'}
                </button>
              </div>
            </div>

            {(() => {
              const d = templateDraft || formTemplateConfig || {};
              const setD = (patch) => setTemplateDraft(prev => ({ ...(prev || formTemplateConfig), ...patch }));

              const sampleTicket = {
                id: 'JR-2026-0001',
                controlNo: 'JR-2026-0001',
                title: 'Aircon Maintenance & Electrical Repair',
                category: 'Electrical',
                date: toLocalISODate(new Date()),
                requestedBy: currentUser?.name || 'Prof. Maria Santos',
                department: currentUser?.department || 'College of Engineering & Architecture',
                location: 'CEA Building - Room 204',
                immediateSupervisor: 'Dr. Carmelo V. Ramos',
                contactNumber: '09123456789',
                requesterApproved: true,
                requesterApprovedAt: new Date().toISOString(),
                supervisorApproved: true,
                supervisorApprovedAt: new Date().toISOString(),
                adminApproved: true,
                adminApprovedAt: new Date().toISOString(),
                campusAdminApproved: true,
                campusAdminApprovedAt: new Date().toISOString(),
                scopeOfWorks: {
                  electrical: {
                    checked: true,
                    options: ['Repair', 'Installation/Replacement'],
                    description: 'Inspect circuit breaker and clean air conditioning filter coils.',
                    dateComplied: toLocalISODate(new Date())
                  }
                },
                actionTaken: {
                  endorsedGSMHead: { checked: true, receivedBy: 'Engr. Maintenance Crew', date: toLocalISODate(new Date()) },
                  pdasHeadName: 'Engr. Alex Rivera'
                },
                finalAction: {
                  status: 'Approved',
                  remarks: 'Approved for repair and inspection.',
                  approverName: 'Dr. Carmelo V. Ramos'
                }
              };

              return (
                <div>
                  {/* Section 1: Official Header Configuration */}
                  <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '18px', marginBottom: '18px' }}>
                    <div style={{ fontSize: '13px', fontWeight: '800', color: '#001f9c', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '12px' }}>
                      1. Official Header &amp; Institutional Identity
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '14px' }}>
                      <div className="form-group">
                        <label className="form-label">Republic / State Header</label>
                        <input className="form-input" value={d.republicLine || ''} onChange={e => setD({ republicLine: e.target.value })} placeholder="Republic of the Philippines" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Institution / University Name *</label>
                        <input className="form-input" value={d.institutionName || ''} onChange={e => setD({ institutionName: e.target.value })} placeholder="ILOILO SCIENCE AND TECHNOLOGY UNIVERSITY" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Campus Name *</label>
                        <input className="form-input" value={d.campusName || ''} onChange={e => setD({ campusName: e.target.value })} placeholder="DUMANGAS CAMPUS" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Campus Address</label>
                        <input className="form-input" value={d.campusAddress || ''} onChange={e => setD({ campusAddress: e.target.value })} placeholder="P.D. Monfort South, Dumangas, Iloilo" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Document Title *</label>
                        <input className="form-input" value={d.documentTitle || ''} onChange={e => setD({ documentTitle: e.target.value })} placeholder="JOB REQUEST FOR REPAIR, MAINTENANCE AND CONSTRUCTION" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Department / Unit</label>
                        <input className="form-input" value={d.department || ''} onChange={e => setD({ department: e.target.value })} placeholder="Department: PDAS" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Document Code (ISO)</label>
                        <input className="form-input" value={d.documentCode || ''} onChange={e => setD({ documentCode: e.target.value })} placeholder="QF-PDAS-DC-01" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Revision Number</label>
                        <input className="form-input" value={d.revisionNo || ''} onChange={e => setD({ revisionNo: e.target.value })} placeholder="00" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Effective Date</label>
                        <input className="form-input" value={d.effectiveDate || ''} onChange={e => setD({ effectiveDate: e.target.value })} placeholder="February 3, 2025" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Custom Logo (Upload or URL)</label>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            className="form-input"
                            value={d.customLogoUrl || ''}
                            onChange={e => setD({ customLogoUrl: e.target.value })}
                            placeholder="Leave blank for official ISAT U logo"
                            style={{ flex: '1 1 160px', minWidth: 0 }}
                          />
                          <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}>
                            Upload
                            <input
                              type="file"
                              accept="image/*"
                              style={{ display: 'none' }}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const r = new FileReader();
                                r.onload = () => setD({ customLogoUrl: r.result });
                                r.readAsDataURL(f);
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Body Typography & Field Labels */}
                  <div style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '18px', marginBottom: '18px' }}>
                    <div style={{ fontSize: '13px', fontWeight: '800', color: '#001f9c', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '12px' }}>
                      2. Body Layout &amp; Field Labels
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: '14px', marginBottom: '14px' }}>
                      <div className="form-group">
                        <label className="form-label">Document Font Family</label>
                        <select
                          className="form-select"
                          value={d.fontFamily || 'serif'}
                          onChange={e => setD({ fontFamily: e.target.value })}
                        >
                          <option value="serif">Times New Roman (Standard Government / ISO Serif)</option>
                          <option value="sans">Inter / Arial (Modern Clean Sans-Serif)</option>
                        </select>
                      </div>
                      <div className="form-group">
                        <label className="form-label">Tracking Number Label</label>
                        <input className="form-input" value={d.trackingLabel || ''} onChange={e => setD({ trackingLabel: e.target.value })} placeholder="Tracking Number:" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Date of Request Label</label>
                        <input className="form-input" value={d.dateLabel || ''} onChange={e => setD({ dateLabel: e.target.value })} placeholder="Date of Request:" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Client Name Label</label>
                        <input className="form-input" value={d.clientNameLabel || ''} onChange={e => setD({ clientNameLabel: e.target.value })} placeholder="Name of Client:" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Client Office Label</label>
                        <input className="form-input" value={d.clientOfficeLabel || ''} onChange={e => setD({ clientOfficeLabel: e.target.value })} placeholder="Office of Client:" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Immediate Supervisor Label</label>
                        <input className="form-input" value={d.supervisorLabel || ''} onChange={e => setD({ supervisorLabel: e.target.value })} placeholder="Immediate Supervisor:" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Location Label</label>
                        <input className="form-input" value={d.locationLabel || ''} onChange={e => setD({ locationLabel: e.target.value })} placeholder="Location:" />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', marginTop: '6px' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: '600', color: '#1e293b' }}>
                        <input
                          type="checkbox"
                          checked={d.showDefectPhoto !== false}
                          onChange={e => setD({ showDefectPhoto: e.target.checked })}
                        />
                        Include attached photo on printed slip
                      </label>
                    </div>
                  </div>

                  {/* Section 3: Footer & Signatories */}
                  <div style={{ marginBottom: '18px' }}>
                    <div style={{ fontSize: '13px', fontWeight: '800', color: '#001f9c', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '12px' }}>
                      3. Footer, Signatories &amp; Compliance Notices
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))', gap: '14px', marginBottom: '14px' }}>
                      <div className="form-group">
                        <label className="form-label">PDAS Office Head Designation Title</label>
                        <input className="form-input" value={d.pdasHeadTitle || ''} onChange={e => setD({ pdasHeadTitle: e.target.value })} placeholder="Head, PDAS / Director, Planning Development..." />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Campus Administrator Designation Title</label>
                        <input className="form-input" value={d.approverTitle || ''} onChange={e => setD({ approverTitle: e.target.value })} placeholder="Campus Administrator" />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Copy Distribution Notice</label>
                        <input className="form-input" value={d.copyDistribution || ''} onChange={e => setD({ copyDistribution: e.target.value })} placeholder="Copy distribution: 1 – PDAS, 1 – GSM, 1 – Client" />
                      </div>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Legal &amp; ISO Compliance Disclaimer</label>
                      <textarea
                        className="form-input"
                        rows={2}
                        value={d.disclaimerNotice || ''}
                        onChange={e => setD({ disclaimerNotice: e.target.value })}
                        placeholder="The electronic approvals recorded on this form are internal..."
                      />
                    </div>
                  </div>

                  {templateMsg && (
                    <div style={{
                      padding: '10px 14px',
                      borderRadius: '8px',
                      background: templateMessageType === 'success' ? '#ecfdf5' : '#fef2f2',
                      border: `1px solid ${templateMessageType === 'success' ? '#a7f3d0' : '#fecaca'}`,
                      color: templateMessageType === 'success' ? '#047857' : '#b91c1c',
                      fontSize: '13px',
                      fontWeight: '600',
                      marginBottom: '14px'
                    }}>
                      {templateMsg}
                    </div>
                  )}

                  <div className="form-actions-bar" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        resetFormTemplateConfig();
                        setTemplateDraft(null);
                        setTemplateMsg('Form template reset to ISO/IEC defaults.');
                        setTemplateMessageType('success');
                      }}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <RefreshCw size={15} /> Reset to Defaults
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        updateFormTemplateConfig(templateDraft || {});
                        setTemplateMsg('Form template & layout configuration successfully saved.');
                        setTemplateMessageType('success');
                      }}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <Save size={15} /> Save
                    </button>
                  </div>

                  {/* Section 4: Real-time Live Document Preview */}
                  {showLivePreview && (
                    <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: '2px dashed #e2e8f0' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                        <div style={{ fontSize: '13px', fontWeight: '800', color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Live Preview of Form (QF-PDAS-DC-01)
                        </div>
                        <span style={{ fontSize: '11px', color: '#64748b' }}>
                          Updates in real-time as you type
                        </span>
                      </div>
                      <div className="jr-preview-sheet-wrap" style={{
                        background: 'var(--bg-sunken)',
                        padding: '20px',
                        borderRadius: '10px',
                        border: '1px solid #cbd5e1',
                        maxHeight: '650px',
                        overflow: 'auto'
                      }}>
                        <div style={{ maxWidth: '750px', margin: '0 auto', background: '#fff', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}>
                          <JobRequestPrintSheet req={sampleTicket} customConfig={d} />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 6: TRACKING NUMBERS (ADMIN ONLY) */}
      {activeTab === 'tracking' && isAdmin && (
        <div className="settings-card">
          <div className="settings-card-header">
            <div>
              <div className="settings-card-title"><FileText size={18} color="#001f9c" /> Tracking Number Sequence (QF-PDAS-DC-01)</div>
              <div className="settings-card-subtitle">Issued when the work order is assigned, after final approval. Set where numbering starts / ends. Example preview: <strong>{peekNextTrackingNumber?.() || '—'}</strong></div>
            </div>
          </div>
          {(() => {
            const d = trackingDraft || trackingConfig || {};
            const setD = (patch) => setTrackingDraft(prev => ({ ...(prev || trackingConfig), ...patch }));
            return (
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: '12px', marginBottom: '12px' }}>
                  <div className="form-group"><label className="form-label">Prefix</label><input className="form-input" value={d.prefix || ''} onChange={e => setD({ prefix: e.target.value })} placeholder="REQ-2026-" /></div>
                  <div className="form-group"><label className="form-label">Start (where to start)</label><input type="number" className="form-input" value={d.start ?? 1} onChange={e => setD({ start: Number(e.target.value) })} /></div>
                  <div className="form-group"><label className="form-label">Next number</label><input type="number" className="form-input" value={d.next ?? 1} onChange={e => setD({ next: Number(e.target.value) })} /></div>
                  <div className="form-group"><label className="form-label">End (where to end)</label><input type="number" className="form-input" value={d.end ?? 9999} onChange={e => setD({ end: Number(e.target.value) })} /></div>
                  <div className="form-group"><label className="form-label">Zero-pad digits</label><input type="number" min={1} max={6} className="form-input" value={d.pad ?? 3} onChange={e => setD({ pad: Number(e.target.value) })} /></div>
                </div>
                {trackingMsg && <div style={{ fontSize: '12.5px', marginBottom: '10px', color: '#047857' }}>{trackingMsg}</div>}
                <div className="form-actions-bar" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => { setTrackingDraft({ ...trackingConfig }); setTrackingMsg(''); }}>Reset</button>
                  <button type="button" className="btn btn-primary" onClick={() => { updateTrackingConfig(trackingDraft || {}); setTrackingMsg(`Saved. Next tracking: ${peekNextTrackingNumber?.() || '—'}`); }}><Save size={16} /> Save</button>
                </div>
              </div>
            );
          })()}
        </div>
      )}
        </div>
      </div>
    </div>
  );
};

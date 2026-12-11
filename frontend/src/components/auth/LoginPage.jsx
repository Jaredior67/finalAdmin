import React, { useState, useEffect, useRef } from 'react';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  X,
  MapPin,
  ArrowRight
} from 'lucide-react';
import { useAuth, TEST_PERSONAS } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { Modal } from '../common/Modal';
import { PasswordStrengthPanel, PasswordMatchHint } from '../common/PasswordStrengthPanel';
import { getPasswordValidationError } from '../../utils/passwordPolicy';
import { getPendingScannedQr, resolveLocationFromQr } from '../../utils/qrLocationResolver';
import { apiResolveCampusQr } from '../../backend/api';
import fixitLogo from '../../assets/fixit-logo-white.png';
import './FixitLogin.css';

export const LoginPage = () => {
  const { loginWithCredentials, requestPasswordReset, verifyResetCode, verifyAndResetPassword } = useAuth();
  const { sendContactInquiry } = useData();

  // Active view: 'home' | 'about' | 'services' | 'contact'
  const [currentView, setCurrentView] = useState('home');
  const [isNavOpen, setIsNavOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [scannedRoom, setScannedRoom] = useState(() => {
    const raw = getPendingScannedQr();
    return raw ? resolveLocationFromQr(raw) || null : null;
  });

  useEffect(() => {
    if (scannedRoom) return undefined;
    const raw = getPendingScannedQr();
    if (!raw) return undefined;
    let active = true;
    apiResolveCampusQr(raw).then((remote) => {
      if (active && remote) setScannedRoom(remote);
    });
    return () => { active = false; };
  }, [scannedRoom]);

  // Timer & focus refs
  const loginEmailRef = useRef(null);
  const toastTimerRef = useRef(null);
  const shakeTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    };
  }, []);

  // Always start with a clean sign-in form. Credentials are never pre-filled
  // from storage or a previous session; the user must type them every time.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [emailError, setEmailError] = useState(false);
  const [pwError, setPwError] = useState(false);

  // Forgot password security authentication state (Gmail OTP)
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState('email'); // 'email' | 'otp' | 'success'
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotPassword, setForgotPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotPass, setShowForgotPass] = useState(false);
  const [showForgotConfirmPass, setShowForgotConfirmPass] = useState(false);
  const [isForgotCapsLockOn, setIsForgotCapsLockOn] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotNotice, setForgotNotice] = useState('');
  const [isForgotSubmitting, setIsForgotSubmitting] = useState(false);
  const [forgotCooldown, setForgotCooldown] = useState(0);

  // Resend OTP countdown timer
  useEffect(() => {
    let timer = null;
    if (forgotCooldown > 0) {
      timer = setInterval(() => {
        setForgotCooldown(prev => Math.max(0, prev - 1));
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [forgotCooldown]);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSent, setContactSent] = useState(false);
  const [isContactSubmitting, setIsContactSubmitting] = useState(false);

  // Escape key: close mobile nav first, ignore while Forgot Password modal is open.
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (isForgotModalOpen) return;
      if (isNavOpen) {
        setIsNavOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isForgotModalOpen, isNavOpen]);

  const switchView = (v) => {
    const normalized = v === 'login' ? 'home' : v;
    setCurrentView(normalized);
    setIsNavOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (v === 'login') {
      requestAnimationFrame(() => loginEmailRef.current?.focus());
    }
  };

  const showToast = (msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg('');
      toastTimerRef.current = null;
    }, 2200);
  };

  const handleCopy = (text) => {
    try {
      navigator.clipboard.writeText(text);
    } catch {}
    showToast(`Copied ${text}`);
  };

  const handlePasswordKeyDown = (e) => {
    if (e.getModifierState) setIsCapsLockOn(e.getModifierState('CapsLock'));
  };

  const handleForgotKeyDown = (e) => {
    if (e.getModifierState) setIsForgotCapsLockOn(e.getModifierState('CapsLock'));
  };

  const triggerShake = () => {
    setIsShaking(true);
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = setTimeout(() => {
      setIsShaking(false);
      shakeTimerRef.current = null;
    }, 500);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isLoading) return;

    const cleanEmail = email.trim();
    const badEmail = !cleanEmail || !/^\S+@\S+\.\S+$/.test(cleanEmail);
    const emptyPw = password.length === 0;
    const shortPw = !emptyPw && password.length < 6;

    setEmailError(badEmail);
    setPwError(!badEmail && (emptyPw || shortPw));

    if (badEmail || emptyPw || shortPw) {
      let message = 'Password must be at least 6 characters.';
      if (badEmail) message = 'Enter your email address.';
      else if (emptyPw) message = 'Please enter your password.';
      setError(message);
      triggerShake();
      return;
    }

    setError('');
    setIsLoading(true);

    try {
      // Auto-detect role if known via persona mapping, otherwise send 'auto'
      let detectedRole = 'auto';
      const persona = TEST_PERSONAS.find(p => p.email.toLowerCase() === cleanEmail.toLowerCase());
      if (persona) {
        const keyMap = {
          superadmin: 'superadmin',
          admin: 'admin',
          campus_admin: 'campus_admin',
          faculty: 'faculty_staff',
          staff: 'faculty_staff',
          maintenance: 'maintenance',
        };
        detectedRole = keyMap[persona.key] || 'faculty_staff';
      }

      const res = await loginWithCredentials(cleanEmail, password, detectedRole, rememberMe);
      if (!res.success) {
        const msg = res.error || '';
        if (
          msg.toLowerCase().includes('cannot reach') ||
          msg.toLowerCase().includes('failed to fetch') ||
          msg.toLowerCase().includes('networkerror') ||
          msg.toLowerCase().includes('not reachable')
        ) {
          setError('The server is not running. Please check your backend connection.');
        } else {
          setError(msg || 'Invalid email or password.');
        }
        triggerShake();
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleRequestOtp = async (e) => {
    e?.preventDefault();
    setForgotError('');
    setForgotNotice('');
    const clean = forgotEmail.trim().toLowerCase();
    if (!clean || !/^\S+@\S+\.\S+$/.test(clean)) {
      setForgotError('Please enter a valid email address.');
      return;
    }

    setIsForgotSubmitting(true);
    const res = await requestPasswordReset(clean);
    setIsForgotSubmitting(false);

    if (!res.success) {
      setForgotError(res.error || 'Failed to dispatch verification code. Please try again.');
      return;
    }

    setForgotNotice(`Verification code sent to ${clean}. Please check your inbox.`);
    setForgotStep('otp');
    setForgotCooldown(60);
  };

  const handleResendOtp = async () => {
    if (forgotCooldown > 0 || isForgotSubmitting) return;
    setForgotError('');
    setForgotNotice('');
    setIsForgotSubmitting(true);
    const res = await requestPasswordReset(forgotEmail.trim().toLowerCase());
    setIsForgotSubmitting(false);

    if (!res.success) {
      setForgotError(res.error || 'Failed to resend code.');
      return;
    }

    setForgotNotice(`A new verification code has been sent to ${forgotEmail}.`);
    setForgotCooldown(60);
  };

  const handleVerifyOtpCode = async (e) => {
    e?.preventDefault();
    setForgotError('');
    setForgotNotice('');

    const cleanOtp = forgotOtp.trim();
    if (!cleanOtp || cleanOtp.length !== 6) {
      setForgotError('Please enter the 6-digit verification code.');
      return;
    }

    setIsForgotSubmitting(true);
    const res = await verifyResetCode(forgotEmail.trim().toLowerCase(), cleanOtp);
    setIsForgotSubmitting(false);

    if (!res.success) {
      setForgotError(res.error || 'Incorrect verification code. Please check your Gmail.');
      return;
    }

    // Code verified! Now advance to Step 3: create new password
    setForgotNotice('Verification code confirmed. Please create your new password.');
    setForgotStep('newPassword');
  };

  const handleSetNewPassword = async (e) => {
    e.preventDefault();
    setForgotError('');
    setForgotNotice('');

    const cleanOtp = forgotOtp.trim();
    if (!cleanOtp || cleanOtp.length !== 6) {
      setForgotError('Verification session invalid. Please re-enter your code.');
      setForgotStep('otp');
      return;
    }

    const pwErr = getPasswordValidationError(forgotPassword, { email: forgotEmail });
    if (pwErr) {
      setForgotError(pwErr);
      return;
    }

    if (forgotPassword !== forgotConfirmPassword) {
      setForgotError('Passwords do not match. Please verify both fields.');
      return;
    }

    setIsForgotSubmitting(true);
    const res = await verifyAndResetPassword(forgotEmail.trim().toLowerCase(), cleanOtp, forgotPassword);
    setIsForgotSubmitting(false);

    if (!res.success) {
      setForgotError(res.error || 'Failed to update password. Please try again.');
      return;
    }

    setForgotStep('success');
  };

  const handleContactSubmit = async (e) => {
    e.preventDefault();
    const ok = contactName.trim() && /^\S+@\S+\.\S+$/.test(contactEmail) && contactMessage.trim();
    if (!ok) {
      showToast('Fill in your name, a valid email and a message.');
      return;
    }
    setIsContactSubmitting(true);
    try {
      if (sendContactInquiry) {
        await sendContactInquiry({
          name: contactName.trim(),
          email: contactEmail.trim(),
          message: contactMessage.trim()
        });
      }
      setContactName('');
      setContactEmail('');
      setContactMessage('');
      setContactSent(true);
      showToast('Your message has been sent to the PDAS Director.');
    } catch (err) {
      console.error('Contact submission error:', err);
      showToast(err?.message || 'Failed to send message. Please try again.');
    } finally {
      setIsContactSubmitting(false);
    }
  };

  return (
    <div className="fixit-landing-page">
      {/* Static institutional backdrop */}
      <div className="par" aria-hidden="true">
        <div className="bg"></div>
      </div>
      <div className="veil" aria-hidden="true"></div>

      {/* Header */}
      <header className="landing-topbar">
        <button
          type="button"
          className="logo"
          onClick={() => switchView('home')}
          aria-label="FixIT PDAS Home"
        >
          <img src={fixitLogo} alt="FixIT Logo" />
          <div className="logo-meta">
            <strong>ISAT U Dumangas Campus</strong>
            <span>Planning, Development and Auxiliary Services</span>
          </div>
        </button>

        <div className="landing-header-right">
          <nav className={isNavOpen ? 'open' : ''} aria-label="Primary">
            <button
              type="button"
              className={currentView === 'home' || currentView === 'login' ? 'on' : ''}
              aria-current={currentView === 'home' || currentView === 'login' ? 'page' : undefined}
              onClick={() => switchView('home')}
            >
              Home
            </button>
            <button
              type="button"
              className={currentView === 'about' ? 'on' : ''}
              aria-current={currentView === 'about' ? 'page' : undefined}
              onClick={() => switchView('about')}
            >
              About
            </button>
            <button
              type="button"
              className={currentView === 'services' ? 'on' : ''}
              aria-current={currentView === 'services' ? 'page' : undefined}
              onClick={() => switchView('services')}
            >
              Services
            </button>
            <button
              type="button"
              className={currentView === 'contact' ? 'on' : ''}
              aria-current={currentView === 'contact' ? 'page' : undefined}
              onClick={() => switchView('contact')}
            >
              Contact
            </button>
          </nav>

          <button
            type="button"
            className="burger"
            aria-label="Toggle Navigation Menu"
            aria-expanded={isNavOpen}
            onClick={() => setIsNavOpen(prev => !prev)}
          >
            <svg viewBox="0 0 24 24">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        </div>
      </header>

      {/* Main Views Container */}
      <main data-v={currentView}>
        {/* View: About */}
        <section className="view glass" hidden={currentView !== 'about'}>
          <h2>About FixIT</h2>
          <p className="lead">FixIT replaces scattered messages and paper slips with one tracked request for every facility concern on campus. It is run with the Planning, Development, and Auxiliary Services office of ISAT U Dumangas Campus.</p>
          <h3>Who uses it</h3>
          <div className="grid grid--2">
            <div className="item"><b>Faculty and staff</b><span>File a request with the room location and a photo, and follow every approval and repair update until the job is closed. A designated Immediate Supervisor endorses requests filed by their team.</span></div>
            <div className="item"><b>PDAS Director</b><span>Reviews and evaluates each request, sends it for on-site verification, endorses it to the Campus Administrator, then assigns maintenance personnel and issues the tracking number.</span></div>
            <div className="item"><b>Campus Administrator</b><span>Gives final approval on endorsed requests before a work order is released to maintenance.</span></div>
            <div className="item"><b>Maintenance Personnel</b><span>Inspects and verifies the reported issue on site, records materials and work updates, and marks the job complete or flags it for replacement or disposal.</span></div>
            <div className="item"><b>Super Administrator</b><span>Creates and activates accounts, assigns roles and supervisor designations, and maintains the campus buildings, rooms and QR codes used when filing.</span></div>
          </div>
        </section>

        {/* View: Services */}
        <section className="view glass" hidden={currentView !== 'services'}>
          <h2>Services</h2>
          <p className="lead">Everything a facility request needs, from the first report to the final record.</p>
          <div className="grid">
            <div className="item"><b>Issue reporting</b><span>File a concern with location, details and a photo in a minute.</span></div>
            <div className="item"><b>Live status tracking</b><span>See whether a request is pending, approved, assigned or done.</span></div>
            <div className="item"><b>Approval workflow</b><span>Requests reach the right approver before work begins.</span></div>
            <div className="item"><b>Job assignment</b><span>Maintenance staff are assigned and can report progress.</span></div>
            <div className="item"><b>Notifications</b><span>Get alerts when your request changes status.</span></div>
            <div className="item"><b>Reports and history</b><span>Review past repairs by building, room or date.</span></div>
          </div>
        </section>

        {/* View: Contact */}
        <section className="view glass" hidden={currentView !== 'contact'}>
          <h2>Contact us</h2>
          <p className="lead">Questions about your account or a request? Reach the FixIT team through any channel below.</p>
          <div className="cols">
            <div className="chs">
              <a className="ch" href="https://facebook.com" target="_blank" rel="noopener noreferrer">
                <span className="ic"><svg viewBox="0 0 24 24"><path d="M14 8h3V4.5h-3A4.5 4.5 0 0 0 9.5 9v2H7v3.5h2.5V21H13v-6.5h3l.5-3.5H13V9a1 1 0 0 1 1-1Z"/></svg></span>
                <span><small>Facebook</small><b>FixIT ISAT U DC</b></span>
              </a>
              <a className="ch" href="https://instagram.com" target="_blank" rel="noopener noreferrer">
                <span className="ic"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6"/></svg></span>
                <span><small>Instagram</small><b>@fixitdc</b></span>
              </a>
              <button className="ch" type="button" onClick={() => handleCopy('fixit@isatu.edu.ph')}>
                <span className="ic"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></span>
                <span><small>Email (tap to copy)</small><b>fixit@isatu.edu.ph</b></span>
              </button>
              <div className="ch">
                <span className="ic"><svg viewBox="0 0 24 24"><path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/></svg></span>
                <span><small>Office</small><b>Planning, Development, and Auxiliary Services, ISAT U Dumangas Campus</b></span>
              </div>
              <div className="ch">
                <span className="ic"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>
                <span><small>Office hours</small><b>Monday to Friday, 8:00 AM to 5:00 PM</b></span>
              </div>
            </div>
            <div className={`cf ${contactSent ? 'sent' : ''}`}>
              <form onSubmit={handleContactSubmit} noValidate>
                <h3 style={{ marginTop: 0 }}>Send a message</h3>
                <input
                  aria-label="Your name"
                  placeholder="Your name"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  autoComplete="name"
                />
                <input
                  type="email"
                  aria-label="Email address"
                  placeholder="Email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  autoComplete="email"
                />
                <textarea
                  aria-label="How can we help?"
                  placeholder="How can we help?"
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                />
                <button className="go" type="submit" disabled={isContactSubmitting}>
                  {isContactSubmitting ? 'Sending...' : 'Send message'}
                </button>
              </form>
              <div className="ok">
                <b>Message sent</b>
                The FixIT team will reply to your email within two working days.
                <button
                  type="button"
                  className="go"
                  style={{ marginTop: '14px' }}
                  onClick={() => setContactSent(false)}
                >
                  Send another message
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* View: Unified Home & Sign In — locked institutional split portal */}
        <section
          className={`auth-shell ${currentView !== 'home' && currentView !== 'login' ? 'closed' : ''} ${isShaking ? 'shake' : ''}`}
          aria-labelledby="fixit-login-title"
          aria-hidden={currentView !== 'home' && currentView !== 'login'}
        >
          {/* Left Institutional Hero & 1-4 Workflow Steps */}
          <aside className="auth-brand" aria-hidden="true">
            <h2 className="auth-hero-title">
              Campus Facility Request &amp; Maintenance <span className="gold">Portal</span>
            </h2>

            <p className="auth-hero-desc">
              Submit facility concerns, track approvals, and monitor maintenance updates across campus.
            </p>

            <ol className="auth-steps">
              <li><span>1</span><div><b>Submit Request</b>File a concern with the room location and a photo.</div></li>
              <li><span>2</span><div><b>Review &amp; Approve</b>Supervisor, PDAS, and Campus Admin review.</div></li>
              <li><span>3</span><div><b>Assign &amp; Repair</b>Maintenance verifies on-site and completes the work.</div></li>
              <li><span>4</span><div><b>Close &amp; Record</b>Completion and history are logged for your office.</div></li>
            </ol>
          </aside>

          {/* Right White Sign-in Card */}
          <div className="auth-panel">
            <div className="auth-head">
              <h1 id="fixit-login-title">Sign in</h1>
              <p className="auth-subtitle">Enter your institutional account credentials</p>
            </div>
          
          {scannedRoom && (
            <div className="scanned-room-banner">
              <div className="scanned-room-icon">
                <MapPin size={18} />
              </div>
              <div className="scanned-room-meta">
                <div className="scanned-room-tag">
                  Scanned Room Detected
                </div>
                <div className="scanned-room-name">
                  {scannedRoom.building} — {scannedRoom.room}
                </div>
                <div className="scanned-room-hint">
                  Sign in to file your maintenance request for this location.
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate autoComplete="off" aria-busy={isLoading} style={{ display: 'contents' }}>
            {/* Email Field */}
            <div className={`f ${emailError ? 'err' : ''}`} style={{ '--i': 2 }}>
              <label htmlFor="login-em">Email address</label>
              <div className="f-box">
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="m3 7 9 6 9-6" />
                </svg>
                <input
                  ref={loginEmailRef}
                  id="login-em"
                  name="email"
                  type="email"
                  placeholder="Enter your registered email address"
                  autoComplete="off"
                  className={email ? 'has-toggle' : undefined}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError(false);
                    if (error) setError('');
                  }}
                  disabled={isLoading}
                  required
                />
                {email && (
                  <button
                    type="button"
                    className="eye"
                    onClick={() => {
                      setEmail('');
                      if (emailError) setEmailError(false);
                      if (error) setError('');
                    }}
                    aria-label="Clear email address"
                    title="Clear email address"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>

            {/* Password Field */}
            <div className={`f ${pwError ? 'err' : ''}`} style={{ '--i': 3 }}>
              <label htmlFor="login-pw">Password</label>
              <div className="f-box">
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="5" y="11" width="14" height="9" rx="2" />
                  <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                </svg>
                <input
                  id="login-pw"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  autoComplete="new-password"
                  className="has-toggle"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (pwError) setPwError(false);
                    if (error) setError('');
                  }}
                  onKeyDown={handlePasswordKeyDown}
                  onKeyUp={handlePasswordKeyDown}
                  disabled={isLoading}
                  required
                />
                <button
                  type="button"
                  className="eye"
                  onClick={() => setShowPassword(p => !p)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <svg viewBox="0 0 24 24">
                      <path d="M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 7.6A16.6 16.6 0 0 0 2 12s3.5 7 10 7a9.5 9.5 0 0 0 4-.9M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24">
                      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Caps lock warning if active */}
            {isCapsLockOn && (
              <div className="caps-warn" role="alert">
                <AlertCircle size={14} />
                <span>Caps Lock is on</span>
              </div>
            )}

            {/* Error Message banner */}
            {error && (
              <div className="msg show" role="alert" style={{ '--i': 4 }}>
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            {/* Remember Me & Forgot Password */}
            <div className="row" style={{ '--i': 4 }}>
              <label className="chk">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRememberMe(checked);
                    if (!checked) {
                      try {
                        localStorage.removeItem('fixit_pdas_remembered_session_v1');
                      } catch {}
                    }
                  }}
                />
                Remember me
              </label>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setForgotEmail(email || '');
                  setForgotStep('email');
                  setForgotOtp('');
                  setForgotPassword('');
                  setForgotConfirmPassword('');
                  setForgotError('');
                  setForgotNotice('');
                  setShowForgotPass(false);
                  setShowForgotConfirmPass(false);
                  setIsForgotCapsLockOn(false);
                  setIsForgotModalOpen(true);
                }}
              >
                Forgot password?
              </button>
            </div>

            {/* Submit Button with Loading Spinner */}
            <button
              className={`go ${isLoading ? 'load' : ''}`}
              type="submit"
              disabled={isLoading}
              style={{ '--i': 5 }}
            >
              <span className="sp" aria-hidden="true"></span>
              <span className="t">
                {isLoading ? 'Signing in…' : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight size={15} />
                  </>
                )}
              </span>
            </button>

            {/* Sign-in help */}
            <p className="support-hint" style={{ '--i': 6 }}>
              Trouble signing in?{' '}
              <button
                type="button"
                className="link-btn"
                onClick={() => switchView('contact')}
              >
                Contact the PDAS office.
              </button>
            </p>
            </form>
          </div>
        </section>
      </main>

      {/* Bottom Institutional Footer */}
      <footer className="landing-footer">
        <span>© {new Date().getFullYear()} ISAT U Dumangas Campus · Planning, Development and Auxiliary Services</span>
      </footer>

      {/* Landing Toast */}
      <div className={`landing-toast ${toastMsg ? 'show' : ''}`}>
        {toastMsg}
      </div>

      {/* ── Forgot Password Modal (Gmail Security Authentication) ── */}
      <Modal
        isOpen={isForgotModalOpen}
        onClose={() => setIsForgotModalOpen(false)}
        className="fixit-auth-modal"
        title={
          forgotStep === 'success'
            ? 'Password Reset Complete'
            : forgotStep === 'newPassword'
            ? 'Create New Password'
            : forgotStep === 'otp'
            ? 'Verify Security Code'
            : 'Reset Password'
        }
        maxWidth="480px"
      >
        {forgotStep === 'success' ? (
          <div style={{ textAlign: 'left', padding: '4px 0' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '14px' }}>
              <div style={{
                width: '32px', height: '32px', borderRadius: '8px',
                background: '#ecfdf5', color: '#059669', border: '1px solid #a7f3d0',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
              }}>
                <CheckCircle2 size={18} />
              </div>
              <div>
                <h3 style={{ margin: '0 0 3px', fontSize: '15.5px', fontWeight: '700', color: '#0f172a' }}>Password Updated</h3>
                <p className="auth-modal-copy" style={{ margin: 0, textAlign: 'left' }}>
                  Your password for <strong>{forgotEmail}</strong> has been updated. You can now sign in.
                </p>
              </div>
            </div>
            <button
              type="button"
              className="go"
              style={{ width: '100%', marginTop: '4px' }}
              onClick={() => {
                setIsForgotModalOpen(false);
                setEmail(forgotEmail);
                setPassword(forgotPassword);
              }}
            >
              Sign In
            </button>
          </div>
        ) : forgotStep === 'newPassword' ? (
          <form onSubmit={handleSetNewPassword}>
            <div className="auth-modal-notice">
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>Identity verified. Choose a new password for <strong>{forgotEmail}</strong>.</span>
            </div>

            {/* New Password */}
            <div className="auth-modal-field">
              <label className="auth-modal-label">New Password *</label>
              <div className="auth-modal-input-wrap">
                <Lock size={16} className="auth-modal-icon" />
                <input
                  type={showForgotPass ? 'text' : 'password'}
                  className="auth-modal-input"
                  value={forgotPassword}
                  onChange={(e) => setForgotPassword(e.target.value)}
                  onKeyDown={handleForgotKeyDown}
                  onKeyUp={handleForgotKeyDown}
                  placeholder="Create a strong password"
                  required
                  minLength={8}
                  autoFocus
                />
                <button
                  type="button"
                  className="auth-modal-eye"
                  onClick={() => setShowForgotPass(!showForgotPass)}
                  aria-label={showForgotPass ? 'Hide password' : 'Show password'}
                >
                  {showForgotPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <PasswordStrengthPanel
                password={forgotPassword}
                context={{ email: forgotEmail }}
              />
            </div>

            {/* Confirm New Password */}
            <div className="auth-modal-field">
              <label className="auth-modal-label">Confirm New Password *</label>
              <div className="auth-modal-input-wrap">
                <Lock size={16} className="auth-modal-icon" />
                <input
                  type={showForgotConfirmPass ? 'text' : 'password'}
                  className="auth-modal-input"
                  value={forgotConfirmPassword}
                  onChange={(e) => setForgotConfirmPassword(e.target.value)}
                  onKeyDown={handleForgotKeyDown}
                  onKeyUp={handleForgotKeyDown}
                  placeholder="Re-type new password"
                  required
                  minLength={8}
                />
                <button
                  type="button"
                  className="auth-modal-eye"
                  onClick={() => setShowForgotConfirmPass(!showForgotConfirmPass)}
                  aria-label={showForgotConfirmPass ? 'Hide password' : 'Show password'}
                >
                  {showForgotConfirmPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <PasswordMatchHint password={forgotPassword} confirmPassword={forgotConfirmPassword} />
            </div>

            {isForgotCapsLockOn && (
              <div className="auth-modal-caps" role="alert">
                <AlertCircle size={14} />
                <span>Caps Lock is on</span>
              </div>
            )}

            {forgotError && (
              <div className="auth-modal-error">
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{forgotError}</span>
              </div>
            )}

            <div className="form-actions-bar" style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '20px' }}>
              <button
                type="button"
                className="auth-modal-btn-ghost"
                onClick={() => setIsForgotModalOpen(false)}
                disabled={isForgotSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="go"
                style={{ height: '38px', padding: '0 20px', width: 'auto', fontSize: '14px' }}
                disabled={isForgotSubmitting}
              >
                {isForgotSubmitting ? 'Updating…' : 'Update Password'}
              </button>
            </div>
          </form>
        ) : forgotStep === 'otp' ? (
          <form onSubmit={handleVerifyOtpCode}>
            {forgotNotice && (
              <div className="auth-modal-notice">
                <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>{forgotNotice}</span>
              </div>
            )}

            <p className="auth-modal-copy">
              Enter the 6-digit verification code sent to <strong>{forgotEmail}</strong>.
            </p>

            {/* 6-Digit Verification Code */}
            <div className="auth-modal-field">
              <div className="auth-modal-label-row">
                <label className="auth-modal-label">6-Digit Verification Code *</label>
                <button
                  type="button"
                  className="auth-modal-resend"
                  onClick={handleResendOtp}
                  disabled={forgotCooldown > 0 || isForgotSubmitting}
                >
                  {forgotCooldown > 0 ? `Resend code in ${forgotCooldown}s` : 'Resend Code'}
                </button>
              </div>
              <div className="auth-modal-otp-wrap">
                <KeyRound size={18} color="#64748b" style={{ marginRight: '10px', flexShrink: 0 }} />
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  className="auth-modal-otp-input"
                  value={forgotOtp}
                  onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  required
                  autoFocus
                />
              </div>
            </div>

            {forgotError && (
              <div className="auth-modal-error">
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{forgotError}</span>
              </div>
            )}

            <div className="form-actions-bar" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px' }}>
              <button
                type="button"
                className="auth-modal-btn-ghost"
                onClick={() => {
                  setForgotStep('email');
                  setForgotError('');
                  setForgotNotice('');
                }}
                disabled={isForgotSubmitting}
              >
                ← Change Email
              </button>
              <div className="form-actions-bar" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="auth-modal-btn-ghost"
                  onClick={() => setIsForgotModalOpen(false)}
                  disabled={isForgotSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="go"
                  style={{ height: '38px', padding: '0 20px', width: 'auto', fontSize: '14px' }}
                  disabled={isForgotSubmitting || forgotOtp.trim().length !== 6}
                >
                  {isForgotSubmitting ? 'Verifying…' : 'Verify Code'}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRequestOtp}>
            <p className="auth-modal-copy">
              Enter your registered FixIT account email address. We will send a secure 6-digit verification code to authenticate your identity.
            </p>

            <div className="auth-modal-field">
              <label className="auth-modal-label">Registered Email Address *</label>
              <div className="auth-modal-input-wrap">
                <Mail size={16} className="auth-modal-icon" />
                <input
                  type="email"
                  className="auth-modal-input"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="Enter your registered email"
                  required
                  autoFocus
                />
              </div>
            </div>

            {forgotError && (
              <div className="auth-modal-error">
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{forgotError}</span>
              </div>
            )}

            <div className="form-actions-bar" style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '20px' }}>
              <button
                type="button"
                className="auth-modal-btn-ghost"
                onClick={() => setIsForgotModalOpen(false)}
                disabled={isForgotSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="go"
                style={{ height: '38px', padding: '0 20px', width: 'auto', fontSize: '14px' }}
                disabled={isForgotSubmitting}
              >
                {isForgotSubmitting ? 'Sending Code…' : 'Send Verification Code'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

export default LoginPage;

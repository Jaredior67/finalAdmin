import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  MessageSquare,
  Send,
  Search,
  SquarePen,
  Pencil,
  Trash2,
  X,
  Check,
  MoreHorizontal,
  ArrowLeft
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/common/Modal';
import { SearchableUserSelect } from '../components/common/SearchableUserSelect';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Spinner } from '../components/ui/Spinner';

const ROLE_LABELS = {
  superadmin: 'Super Admin',
  admin: 'PDAS Admin',
  campus_admin: 'Campus Admin',
  supervisor: 'Supervisor',
  maintenance: 'Maintenance',
  technician: 'Maintenance',
  faculty: 'Faculty',
  staff: 'Staff',
  'public visitor': 'Visitor'
};

const ROLE_COLORS = {
  superadmin: '#071746',
  admin: '#071746',
  campus_admin: '#1e3a8a',
  supervisor: '#334155',
  maintenance: '#0f766e',
  technician: '#0f766e',
  faculty: '#475569',
  staff: '#475569',
  'public visitor': '#0369a1'
};

const resolveRoleMeta = (roleStr = '', senderStr = '') => {
  const roleKey = String(roleStr || '').trim().toLowerCase();
  if (ROLE_LABELS[roleKey]) {
    return {
      label: ROLE_LABELS[roleKey],
      bg: ROLE_COLORS[roleKey] || '#475569'
    };
  }
  const s = String(senderStr || '').toLowerCase();
  if (s.includes('director') || s.includes('pdas')) return { label: 'PDAS Admin', bg: '#071746' };
  if (s.includes('visitor') || s.includes('@')) return { label: 'Visitor', bg: '#0369a1' };
  return { label: '', bg: '#475569' };
};

const cleanDisplayName = (name = '') => {
  const raw = String(name || '').split('(')[0].trim();
  return raw || 'User';
};

const getInitials = (name = '') => {
  const parts = String(name || '').replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return 'U';
};

const isRealTicketRef = (controlNo = '') => {
  const val = String(controlNo || '').trim();
  return Boolean(val) && !/^MSG-\d+$/i.test(val) && val !== 'GENERAL-INQ';
};

export const CommunicationBox = ({ onBack, backLabel }) => {
  const {
    messages = [],
    sendMessage,
    markThreadRead,
    editMessage,
    deleteMessage,
    createMessageThread,
    refreshMessages,
    requisitions = [],
    messageParticipants = []
  } = useData();
  const { currentUser, isAdmin } = useAuth();
  const commDraftStorageKey = `fixit_comm_state_${currentUser?.id || 'guest'}`;

  const savedCommState = useMemo(() => {
    try {
      if (typeof sessionStorage === 'undefined') return {};
      const raw = sessionStorage.getItem(commDraftStorageKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }, [commDraftStorageKey]);

  const [activeThreadId, setActiveThreadId] = useState(() => savedCommState.activeThreadId || messages[0]?.id || null);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [replyText, setReplyText] = useState(() => savedCommState.replyText || '');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [searchMsg, setSearchMsg] = useState('');
  const [filterTab, setFilterTab] = useState(() => savedCommState.filterTab || 'all');
  const [isComposeOpen, setIsComposeOpen] = useState(() => Boolean(savedCommState.isComposeOpen));
  const [deletingMsgTarget, setDeletingMsgTarget] = useState(null);
  const [newRecipientId, setNewRecipientId] = useState(() => savedCommState.newRecipientId || '');
  const [newSubject, setNewSubject] = useState(() => savedCommState.newSubject || '');
  const [newControlNo, setNewControlNo] = useState(() => savedCommState.newControlNo || '');
  const [newInitialMsg, setNewInitialMsg] = useState(() => savedCommState.newInitialMsg || '');

  useEffect(() => {
    try {
      if (typeof sessionStorage === 'undefined') return;
      sessionStorage.setItem(
        commDraftStorageKey,
        JSON.stringify({
          activeThreadId,
          filterTab,
          replyText,
          isComposeOpen,
          newRecipientId,
          newSubject,
          newControlNo,
          newInitialMsg
        })
      );
    } catch { /* ignore storage quota errors */ }
  }, [
    commDraftStorageKey,
    activeThreadId,
    filterTab,
    replyText,
    isComposeOpen,
    newRecipientId,
    newSubject,
    newControlNo,
    newInitialMsg
  ]);
  const [composeError, setComposeError] = useState('');
  const [isSendingCompose, setIsSendingCompose] = useState(false);

  const [msgMenuOpen, setMsgMenuOpen] = useState(null); // `${threadId}-${idx}`
  const [editingMsg, setEditingMsg] = useState(null);   // { threadId, idx }
  const [editText, setEditText] = useState('');

  const chatScrollRef = useRef(null);
  const lastScrollMetaRef = useRef({ threadId: null, count: 0 });
  const menuContainerRef = useRef(null);

  // Keep messages fresh while Messages is open (8s poll when tab is visible)
  useEffect(() => {
    if (typeof refreshMessages !== 'function') return undefined;
    refreshMessages();
    const id = setInterval(() => {
      if (!document.hidden) refreshMessages();
    }, 8000);
    return () => clearInterval(id);
  }, [refreshMessages]);

  // Close message action menu on outside click or Escape
  useEffect(() => {
    if (!msgMenuOpen) return undefined;
    const handlePointerDown = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setMsgMenuOpen(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setMsgMenuOpen(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [msgMenuOpen]);

  const safeMessages = useMemo(
    () => (Array.isArray(messages) ? messages.filter((m) => m && typeof m === 'object') : []),
    [messages]
  );

  const unreadCount = useMemo(
    () => safeMessages.filter((m) => Boolean(m.unread)).length,
    [safeMessages]
  );

  const filteredMessages = useMemo(() => {
    const term = searchMsg.trim().toLowerCase();
    return safeMessages.filter((m) => {
      const matchFilter = filterTab === 'all' || (filterTab === 'unread' && Boolean(m.unread));
      if (!matchFilter) return false;
      if (!term) return true;
      return (
        String(m.sender || '').toLowerCase().includes(term) ||
        String(m.subject || '').toLowerCase().includes(term) ||
        String(m.controlNo || '').toLowerCase().includes(term) ||
        String(m.preview || '').toLowerCase().includes(term)
      );
    });
  }, [safeMessages, filterTab, searchMsg]);

  const activeThread = useMemo(() => {
    if (filteredMessages.length === 0) return null;
    return filteredMessages.find((m) => m.id === activeThreadId) || filteredMessages[0];
  }, [filteredMessages, activeThreadId]);

  const activeItems = useMemo(
    () => (Array.isArray(activeThread?.thread) ? activeThread.thread : []),
    [activeThread]
  );

  // Scroll only the inner chat container when changing threads or receiving new messages
  useEffect(() => {
    const container = chatScrollRef.current;
    if (!container || !activeThread) return;
    const prev = lastScrollMetaRef.current;
    const nextCount = activeItems.length;
    const changedThread = prev.threadId !== activeThread.id;
    const addedMessage = prev.threadId === activeThread.id && nextCount > prev.count;
    lastScrollMetaRef.current = { threadId: activeThread.id, count: nextCount };
    if (changedThread || addedMessage) {
      container.scrollTop = container.scrollHeight;
    }
  }, [activeThread, activeItems.length]);

  const approvedParticipants = useMemo(
    () =>
      (Array.isArray(messageParticipants) ? messageParticipants : []).filter((user) => {
        const role = String(user.role || user.userType || '').toLowerCase();
        const status = String(user.status || '').toLowerCase();
        return (
          ['superadmin', 'admin', 'campus_admin', 'supervisor', 'faculty', 'staff', 'maintenance', 'technician'].includes(role) &&
          (!status || ['active', 'approved'].includes(status)) &&
          String(user.id) !== String(currentUser?.id)
        );
      }),
    [messageParticipants, currentUser?.id]
  );

  const getParticipantName = (u) =>
    u.name || `${u.firstName || u.first_name || ''} ${u.lastName || u.last_name || ''}`.trim() || u.email;

  const searchableParticipants = useMemo(
    () => approvedParticipants.map((u) => ({ ...u, name: getParticipantName(u) })),
    [approvedParticipants]
  );

  // Suggested contacts for quick-start when no conversation is selected yet
  const quickContacts = useMemo(() => {
    const priority = { admin: 0, supervisor: 1, maintenance: 2, technician: 2, campus_admin: 3, superadmin: 4, faculty: 5, staff: 6 };
    return [...searchableParticipants]
      .sort((a, b) => {
        const ra = priority[String(a.role || '').toLowerCase()] ?? 9;
        const rb = priority[String(b.role || '').toLowerCase()] ?? 9;
        if (ra !== rb) return ra - rb;
        return String(a.name || '').localeCompare(String(b.name || ''));
      })
      .slice(0, 4);
  }, [searchableParticipants]);

  const openComposeModal = (preselectedRecipientId = '') => {
    setComposeError('');
    setNewRecipientId(preselectedRecipientId ? String(preselectedRecipientId) : '');
    setIsComposeOpen(true);
  };

  const selectableRequisitions = useMemo(
    () => (Array.isArray(requisitions) ? requisitions : []).filter((r) => r && !r.isArchived && (r.controlNo || r.id)),
    [requisitions]
  );

  const senderName = currentUser?.name
    ? `${currentUser.name} (${currentUser.roleTitle || currentUser.title || (currentUser.role === 'admin' ? 'PDAS Director' : currentUser.role || 'PDAS')})`
    : 'PDAS Director';

  const handleSelectThread = (thread) => {
    setActiveThreadId(thread.id);
    setMsgMenuOpen(null);
    setEditingMsg(null);
    if (thread.unread && markThreadRead) {
      markThreadRead(thread.id);
    }
    setMobileChatOpen(true);
  };

  const handleSend = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (!replyText.trim() || !activeThread || isSendingReply) return;
    const textToSend = replyText.trim();
    setReplyText('');
    setIsSendingReply(true);
    try {
      const ok = await sendMessage(activeThread.id, textToSend, senderName);
      if (ok === false) {
        setReplyText(textToSend);
      } else if (activeThread.unread && markThreadRead) {
        markThreadRead(activeThread.id);
      }
    } finally {
      setIsSendingReply(false);
    }
  };

  const handleCreateThread = async (e) => {
    e.preventDefault();
    setComposeError('');
    if (!newRecipientId || !newSubject.trim() || !newInitialMsg.trim()) {
      setComposeError('Please choose a recipient and enter both a subject and a message.');
      return;
    }

    const matchedUser = approvedParticipants.find((u) => String(u.id) === String(newRecipientId));
    if (!matchedUser) {
      setComposeError('Please select an active recipient from the list.');
      return;
    }

    setIsSendingCompose(true);
    try {
      const thread = await createMessageThread({
        subject: newSubject.trim(),
        recipient: getParticipantName(matchedUser),
        recipientId: Number(matchedUser.id),
        role: matchedUser.role || 'Participant',
        controlNo: newControlNo.trim() || '',
        initialMessage: newInitialMsg.trim(),
        senderName
      });
      if (thread) {
        setFilterTab('all');
        setSearchMsg('');
        setActiveThreadId(thread.id);
        setMobileChatOpen(true);
      }
      setIsComposeOpen(false);
      setNewRecipientId('');
      setNewSubject('');
      setNewControlNo('');
      setNewInitialMsg('');
    } catch (err) {
      setComposeError(err?.message || 'Failed to send message. Please try again.');
    } finally {
      setIsSendingCompose(false);
    }
  };

  const activeThreadRole = activeThread ? resolveRoleMeta(activeThread.role, activeThread.sender) : { label: '', bg: '#475569' };

  return (
    <div className="comm-page-root">
      <div className="comm-shell">
        {/* Left: Conversation List */}
        <div className={`comm-thread-list-pane ${mobileChatOpen ? 'is-hidden-mobile' : ''}`}>
          {/* Integrated Inbox Header (single Compose action — never duplicated) */}
          <div className="comm-rail-header">
            <div className="comm-rail-title-group">
              {typeof onBack === 'function' && (
                <button
                  type="button"
                  className="comm-rail-back-btn"
                  onClick={onBack}
                  aria-label={backLabel || 'Back'}
                  title={backLabel || 'Back'}
                >
                  <ArrowLeft size={16} />
                </button>
              )}
              <h1 className="comm-rail-title">Messages</h1>
            </div>
            <button
              type="button"
              className="comm-compose-icon-btn"
              onClick={() => openComposeModal()}
              aria-label="New message"
              title="New message"
            >
              <SquarePen size={16} />
              <span>New</span>
            </button>
          </div>

          {/* Search & Clean Underline Filter Tabs */}
          <div className="comm-rail-controls">
            <div className="comm-search-wrap">
              <Search size={14} className="comm-search-icon" aria-hidden="true" />
              <input
                type="text"
                className="comm-search-input"
                placeholder="Search conversations…"
                aria-label="Search messages"
                value={searchMsg}
                onChange={(e) => setSearchMsg(e.target.value)}
              />
              {searchMsg && (
                <button
                  type="button"
                  onClick={() => setSearchMsg('')}
                  aria-label="Clear search"
                  className="comm-search-clear"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="comm-filter-tabs" role="tablist" aria-label="Filter conversations">
              <button
                type="button"
                role="tab"
                aria-selected={filterTab === 'all'}
                className={`comm-filter-tab${filterTab === 'all' ? ' is-active' : ''}`}
                onClick={() => setFilterTab('all')}
              >
                <span>All</span>
                {safeMessages.length > 0 && (
                  <span className="comm-filter-count">{safeMessages.length}</span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filterTab === 'unread'}
                className={`comm-filter-tab${filterTab === 'unread' ? ' is-active' : ''}`}
                onClick={() => setFilterTab('unread')}
              >
                <span>Unread</span>
                {unreadCount > 0 && (
                  <span className="comm-unread-badge">{unreadCount}</span>
                )}
              </button>
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
            {filteredMessages.length === 0 ? (
              <div className="comm-empty-rail">
                <div className="comm-empty-rail-title">
                  {searchMsg
                    ? 'No matching conversations'
                    : filterTab === 'unread'
                      ? 'All caught up'
                      : 'No conversations yet'}
                </div>
                <div className="comm-empty-rail-sub">
                  {searchMsg
                    ? 'Try a different name, subject, or ticket reference.'
                    : filterTab === 'unread'
                      ? 'You have no unread messages.'
                      : 'Use New above to message a colleague.'}
                </div>
              </div>
            ) : (
              filteredMessages.map((thread) => {
                const isActive = activeThread?.id === thread.id;
                const roleMeta = resolveRoleMeta(thread.role, thread.sender);
                const displaySender = cleanDisplayName(thread.sender);
                const showTicketRef = isRealTicketRef(thread.controlNo);

                return (
                  <button
                    key={thread.id}
                    type="button"
                    className={`comm-thread-item${isActive ? ' is-active' : ''}`}
                    onClick={() => handleSelectThread(thread)}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                      <div
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '50%',
                          background: roleMeta.bg,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '12px',
                          fontWeight: '700',
                          color: '#ffffff',
                          flexShrink: 0,
                          marginTop: '1px'
                        }}
                      >
                        {getInitials(thread.sender)}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                          <span
                            style={{
                              fontWeight: thread.unread ? '700' : '600',
                              fontSize: '13px',
                              color: '#0f172a',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {displaySender}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                            <span style={{ fontSize: '11px', color: thread.unread ? '#1d4ed8' : '#94a3b8', fontWeight: thread.unread ? '600' : '400' }}>
                              {thread.time || ''}
                            </span>
                            {thread.unread && (
                              <span
                                aria-label="Unread"
                                style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#1d4ed8', display: 'inline-block' }}
                              />
                            )}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: '12.5px',
                            fontWeight: thread.unread ? '600' : '500',
                            color: '#1e293b',
                            marginBottom: '2px',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                        >
                          {thread.subject || 'Direct Message'}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                          {showTicketRef && (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: '600',
                                color: '#475569',
                                background: 'var(--bg-sunken)',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: '4px',
                                padding: '0 4px',
                                flexShrink: 0
                              }}
                            >
                              {thread.controlNo}
                            </span>
                          )}
                          <span
                            style={{
                              fontSize: '12px',
                              color: '#64748b',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}
                          >
                            {thread.preview || ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Thread View */}
        <div className={`comm-chat-detail-pane ${!mobileChatOpen ? 'is-hidden-mobile' : ''}`}>
          {activeThread ? (
            <>
              {/* Thread header */}
              <div
                style={{
                  padding: '12px 18px',
                  borderBottom: '1px solid var(--border-subtle)',
                  background: 'var(--bg-card)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexShrink: 0
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                  <button
                    type="button"
                    className="comm-mobile-back-btn"
                    onClick={() => setMobileChatOpen(false)}
                    aria-label="Back to conversations list"
                    title="Back to conversations"
                  >
                    <ArrowLeft size={16} />
                    <span>Back</span>
                  </button>
                  <div
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '50%',
                      background: activeThreadRole.bg,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '12px',
                      fontWeight: '700',
                      color: '#ffffff',
                      flexShrink: 0
                    }}
                  >
                    {getInitials(activeThread.sender)}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: '14.5px',
                        fontWeight: '700',
                        color: '#0f172a',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                    >
                      {activeThread.subject || 'Direct Message'}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px', flexWrap: 'wrap', fontSize: '12px', color: '#64748b' }}>
                      <span style={{ fontWeight: '600', color: '#334155' }}>
                        {cleanDisplayName(activeThread.sender)}
                      </span>
                      {activeThreadRole.label && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{activeThreadRole.label}</span>
                        </>
                      )}
                      {isRealTicketRef(activeThread.controlNo) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: '600',
                              padding: '1px 6px',
                              borderRadius: '4px',
                              background: 'var(--bg-sunken)',
                              border: '1px solid var(--border-subtle)',
                              color: '#334155'
                            }}
                          >
                            {activeThread.controlNo}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Message list */}
              <div
                ref={chatScrollRef}
                style={{
                  flex: 1,
                  minHeight: 0,
                  padding: '18px 20px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  background: 'var(--bg-sunken)'
                }}
              >
                {activeItems.map((item, idx) => {
                  const isMine = item.senderId != null && currentUser?.id != null
                    ? Number(item.senderId) === Number(currentUser.id)
                    : ((isAdmin && String(item.sender || '').includes('Director')) ||
                      (currentUser?.name && String(item.sender || '').includes(currentUser.name)));

                  const prevItem = idx > 0 ? activeItems[idx - 1] : null;
                  const sameSenderAsPrev = Boolean(
                    prevItem &&
                    ((item.senderId != null && prevItem.senderId != null && Number(item.senderId) === Number(prevItem.senderId)) ||
                      (item.senderId == null && prevItem.senderId == null && String(item.sender || '') === String(prevItem.sender || '')))
                  );

                  const itemRole = resolveRoleMeta(item.senderRole || (!isMine ? activeThread.role : ''), item.sender);
                  const msgKey = `${activeThread.id}-${idx}`;
                  const isMenuOpen = msgMenuOpen === msgKey;
                  const isEditing = editingMsg?.threadId === activeThread.id && editingMsg?.idx === idx;
                  const openDownward = idx === 0;

                  return (
                    <div
                      key={item.replyId || item.messageId || idx}
                      className="comm-msg-row"
                      style={{
                        display: 'flex',
                        flexDirection: isMine ? 'row-reverse' : 'row',
                        alignItems: 'flex-end',
                        gap: '8px',
                        maxWidth: '78%',
                        alignSelf: isMine ? 'flex-end' : 'flex-start',
                        marginTop: sameSenderAsPrev ? '0px' : '6px'
                      }}
                    >
                      {/* Avatar only on incoming messages (first in group) */}
                      {!isMine && (
                        sameSenderAsPrev ? (
                          <div style={{ width: '28px', flexShrink: 0 }} aria-hidden="true" />
                        ) : (
                          <div
                            style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '50%',
                              background: itemRole.bg,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '10px',
                              fontWeight: '700',
                              color: '#ffffff',
                              flexShrink: 0
                            }}
                          >
                            {getInitials(item.sender)}
                          </div>
                        )
                      )}

                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: isMine ? 'flex-end' : 'flex-start',
                          gap: '3px',
                          minWidth: 0
                        }}
                      >
                        {!isMine && !sameSenderAsPrev && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', paddingLeft: '2px', fontSize: '11.5px', color: '#64748b' }}>
                            <span style={{ fontWeight: '600', color: '#334155' }}>
                              {cleanDisplayName(item.sender)}
                            </span>
                            {itemRole.label && (
                              <span>· {itemRole.label}</span>
                            )}
                          </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexDirection: isMine ? 'row-reverse' : 'row' }}>
                          {isMine && !isEditing && (
                            <div
                              ref={isMenuOpen ? menuContainerRef : undefined}
                              style={{ position: 'relative', flexShrink: 0 }}
                            >
                              <button
                                type="button"
                                className="comm-msg-menu-trigger"
                                aria-label="Message options"
                                aria-expanded={isMenuOpen}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMsgMenuOpen(isMenuOpen ? null : msgKey);
                                }}
                                style={{
                                  background: 'var(--bg-card)',
                                  border: '1px solid var(--border-subtle)',
                                  borderRadius: '50%',
                                  width: '26px',
                                  height: '26px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                  color: '#475569'
                                }}
                              >
                                <MoreHorizontal size={13} />
                              </button>

                              {isMenuOpen && (
                                <div
                                  style={{
                                    position: 'absolute',
                                    ...(openDownward ? { top: 'calc(100% + 4px)' } : { bottom: 'calc(100% + 4px)' }),
                                    right: 0,
                                    background: 'var(--bg-card)',
                                    border: '1px solid var(--border-subtle)',
                                    borderRadius: '8px',
                                    boxShadow: '0 8px 20px rgba(15, 23, 42, 0.14)',
                                    zIndex: 60,
                                    minWidth: '124px',
                                    overflow: 'hidden'
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMsg({ threadId: activeThread.id, idx });
                                      setEditText(item.text || '');
                                      setMsgMenuOpen(null);
                                    }}
                                    style={{
                                      width: '100%',
                                      padding: '8px 12px',
                                      border: 'none',
                                      background: 'transparent',
                                      cursor: 'pointer',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '8px',
                                      fontSize: '12.5px',
                                      fontWeight: '600',
                                      color: '#1e293b',
                                      textAlign: 'left'
                                    }}
                                  >
                                    <Pencil size={13} /> Edit
                                  </button>
                                  <div style={{ height: '1px', background: 'var(--border-subtle)' }} />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeletingMsgTarget({ threadId: activeThread.id, idx });
                                      setMsgMenuOpen(null);
                                    }}
                                    style={{
                                      width: '100%',
                                      padding: '8px 12px',
                                      border: 'none',
                                      background: 'transparent',
                                      cursor: 'pointer',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '8px',
                                      fontSize: '12.5px',
                                      fontWeight: '600',
                                      color: '#dc2626',
                                      textAlign: 'left'
                                    }}
                                  >
                                    <Trash2 size={13} /> Delete
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {isEditing ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '220px', maxWidth: '340px' }}>
                              <textarea
                                autoFocus
                                value={editText}
                                onChange={(e) => setEditText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    if (editText.trim()) {
                                      editMessage(activeThread.id, idx, editText.trim());
                                      setEditingMsg(null);
                                    }
                                  }
                                  if (e.key === 'Escape') setEditingMsg(null);
                                }}
                                style={{
                                  width: '100%',
                                  padding: '8px 10px',
                                  borderRadius: '8px',
                                  border: '1.5px solid #071746',
                                  outline: 'none',
                                  fontSize: '13px',
                                  lineHeight: 1.5,
                                  resize: 'vertical',
                                  background: 'var(--bg-card)',
                                  color: '#0f172a',
                                  boxSizing: 'border-box'
                                }}
                                rows={2}
                              />
                              <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  onClick={() => setEditingMsg(null)}
                                  style={{
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border-subtle)',
                                    background: 'var(--bg-card)',
                                    color: '#475569',
                                    fontSize: '12px',
                                    fontWeight: '600',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}
                                >
                                  <X size={12} /> Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editText.trim()) {
                                      editMessage(activeThread.id, idx, editText.trim());
                                      setEditingMsg(null);
                                    }
                                  }}
                                  style={{
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    border: 'none',
                                    background: '#071746',
                                    color: '#ffffff',
                                    fontSize: '12px',
                                    fontWeight: '600',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}
                                >
                                  <Check size={12} /> Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              style={{
                                padding: '9px 13px',
                                borderRadius: isMine ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                                background: isMine ? '#001f9c' : 'var(--bg-card)',
                                color: isMine ? '#ffffff' : '#0f172a',
                                fontSize: '13.5px',
                                lineHeight: 1.5,
                                border: isMine ? 'none' : '1px solid var(--border-subtle)',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word'
                              }}
                            >
                              {item.text || ''}
                            </div>
                          )}
                        </div>

                        {!isEditing && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '10.5px', color: '#94a3b8', paddingInline: '2px' }}>
                            <span>{item.time || ''}</span>
                            {item.edited && <span style={{ fontStyle: 'italic' }}>(edited)</span>}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Reply composer */}
              <form
                onSubmit={handleSend}
                style={{
                  padding: '12px 16px',
                  borderTop: '1px solid var(--border-subtle)',
                  background: 'var(--bg-card)',
                  display: 'flex',
                  gap: '10px',
                  alignItems: 'flex-end',
                  flexShrink: 0
                }}
              >
                <textarea
                  rows={1}
                  placeholder={`Reply to ${cleanDisplayName(activeThread.sender)}...`}
                  aria-label="Reply message"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend(e);
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: '9px 12px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-sunken)',
                    fontSize: '13.5px',
                    lineHeight: 1.4,
                    color: '#0f172a',
                    outline: 'none',
                    resize: 'none',
                    maxHeight: '110px',
                    fontFamily: 'inherit'
                  }}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!replyText.trim() || isSendingReply}
                  style={{
                    padding: '9px 16px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    flexShrink: 0,
                    opacity: !replyText.trim() || isSendingReply ? 0.55 : 1,
                    cursor: !replyText.trim() || isSendingReply ? 'not-allowed' : 'pointer'
                  }}
                >
                  {isSendingReply ? <Spinner size={14} /> : <Send size={14} />}
                  <span>{isSendingReply ? 'Sending...' : 'Send'}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="comm-empty-pane">
              <div className="comm-empty-pane-inner">
                <div className="comm-empty-icon-wrap" aria-hidden="true">
                  <MessageSquare size={22} />
                </div>
                <h2 className="comm-empty-title">
                  {filterTab === 'unread' ? 'No unread conversations' : 'Select a conversation'}
                </h2>
                <p className="comm-empty-subtitle">
                  {filterTab === 'unread'
                    ? 'All of your messages have been read.'
                    : 'Select a conversation or start a new message below.'}
                </p>

                {quickContacts.length > 0 && filterTab !== 'unread' && (
                  <div className="comm-quick-contacts">
                    <div className="comm-quick-contacts-label">Quick Contacts</div>
                    <div className="comm-quick-contacts-grid">
                      {quickContacts.map((person) => {
                        const meta = resolveRoleMeta(person.role, person.name);
                        return (
                          <button
                            key={person.id}
                            type="button"
                            className="comm-quick-contact-btn"
                            onClick={() => openComposeModal(person.id)}
                          >
                            <span
                              className="comm-quick-contact-avatar"
                              style={{ backgroundColor: meta.bg }}
                            >
                              {getInitials(person.name)}
                            </span>
                            <span className="comm-quick-contact-info">
                              <span className="comm-quick-contact-name">{cleanDisplayName(person.name)}</span>
                              <span className="comm-quick-contact-role">{meta.label}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compose Modal */}
      {isComposeOpen && (
        <Modal
          isOpen={isComposeOpen}
          onClose={() => !isSendingCompose && setIsComposeOpen(false)}
          title="New Message"
          maxWidth="520px"
        >
          <form onSubmit={handleCreateThread}>
            {composeError && (
              <div role="alert" style={{ marginBottom: '12px', padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12.5px', fontWeight: '600' }}>
                {composeError}
              </div>
            )}

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label" htmlFor="compose-message-recipient">
                To *
              </label>
              <SearchableUserSelect
                id="compose-message-recipient"
                value={newRecipientId}
                users={searchableParticipants}
                onChange={(nextId) => {
                  setNewRecipientId(nextId);
                  if (composeError) setComposeError('');
                }}
                placeholder="Search by name, email, role, or office..."
                unassignedLabel="Select recipient..."
                allowUnassigned={false}
              />
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label" htmlFor="compose-message-subject">
                Subject *
              </label>
              <input
                id="compose-message-subject"
                type="text"
                className="form-input"
                placeholder="Enter subject"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label" htmlFor="compose-message-ticket">
                Related Ticket <span style={{ color: '#94a3b8', fontWeight: '400' }}>(optional)</span>
              </label>
              <select
                id="compose-message-ticket"
                className="form-select"
                value={newControlNo}
                onChange={(e) => setNewControlNo(e.target.value)}
              >
                <option value="">None (General message)</option>
                {selectableRequisitions.map((r) => {
                  const refCode = r.controlNo || r.id;
                  return (
                    <option key={r.id} value={refCode}>
                      {refCode} — {r.title || r.category} ({r.location})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: '20px' }}>
              <label className="form-label" htmlFor="compose-message-body">
                Message *
              </label>
              <textarea
                id="compose-message-body"
                className="form-textarea"
                rows={4}
                placeholder="Write your message..."
                value={newInitialMsg}
                onChange={(e) => setNewInitialMsg(e.target.value)}
                required
                style={{ resize: 'vertical', minHeight: '96px' }}
              />
            </div>

            <div className="form-actions-bar" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIsComposeOpen(false)}
                disabled={isSendingCompose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSendingCompose}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                {isSendingCompose ? <Spinner size={14} /> : <Send size={14} />}
                <span>{isSendingCompose ? 'Sending...' : 'Send Message'}</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      <ConfirmDialog
        isOpen={Boolean(deletingMsgTarget)}
        onClose={() => setDeletingMsgTarget(null)}
        onConfirm={() => {
          if (deletingMsgTarget) {
            deleteMessage(deletingMsgTarget.threadId, deletingMsgTarget.idx);
          }
          setDeletingMsgTarget(null);
        }}
        title={deletingMsgTarget?.idx === 0 ? 'Delete Entire Conversation?' : 'Delete Reply?'}
        message={
          deletingMsgTarget?.idx === 0
            ? 'Deleting the opening message will permanently remove this entire conversation and all replies.'
            : 'This reply will be permanently removed from the conversation.'
        }
        confirmText={deletingMsgTarget?.idx === 0 ? 'Delete Conversation' : 'Delete Reply'}
        isDanger
      />
    </div>
  );
};

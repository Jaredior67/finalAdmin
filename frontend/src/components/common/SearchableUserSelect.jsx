import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, UserX, X } from 'lucide-react';

const ROLE_DISPLAY_LABELS = {
  superadmin: 'Super Administrator',
  admin: 'PDAS Director',
  campus_admin: 'Campus Administrator',
  supervisor: 'Immediate Supervisor',
  maintenance: 'Maintenance',
  technician: 'Maintenance',
  staff: 'Staff',
  faculty: 'Faculty',
};

const getRoleLabel = (user) => {
  const key = String(user?.role || '').trim().toLowerCase();
  return ROLE_DISPLAY_LABELS[key] || user?.roleTitle || user?.role || 'User';
};

const getInitials = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

/**
 * Standard searchable user combobox for long personnel lists inside modals and forms.
 * Renders a single-line trigger and a portaled, auto-positioned dropdown with
 * sticky live search input and full keyboard navigation (ArrowUp/ArrowDown/Enter/Escape).
 */
export const SearchableUserSelect = ({
  id,
  value = '',
  users = [],
  onChange,
  disabled = false,
  placeholder = 'Search or select a supervisor…',
  unassignedLabel = 'Unassigned (assign later)',
  allowUnassigned = true,
}) => {
  const listboxId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState({
    top: 0,
    left: 0,
    width: 320,
    maxHeight: 240,
    openUpward: false,
  });

  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const searchInputRef = useRef(null);
  const optionRefs = useRef([]);

  const selectedUser = useMemo(
    () => users.find((u) => String(u.id) === String(value)) || null,
    [users, value]
  );

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const roleLabel = getRoleLabel(u).toLowerCase();
      const haystack = [
        u.name,
        u.email,
        u.role,
        u.roleTitle,
        roleLabel,
        u.department,
        u.office,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [users, query]);

  const showUnassignedOption = useMemo(() => {
    if (!allowUnassigned) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return unassignedLabel.toLowerCase().includes(q) || 'unassigned none clear'.includes(q);
  }, [allowUnassigned, query, unassignedLabel]);

  const entries = useMemo(() => {
    const items = [];
    if (showUnassignedOption) {
      items.push({ kind: 'unassigned', key: '__unassigned__', idValue: '' });
    }
    for (const u of filteredUsers) {
      items.push({ kind: 'user', key: String(u.id), idValue: String(u.id), user: u });
    }
    return items;
  }, [showUnassignedOption, filteredUsers]);

  const updatePopoverPosition = () => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const viewportHeight = window.innerHeight || 800;
    const viewportWidth = window.innerWidth || 1200;
    const spaceBelow = viewportHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 280 && spaceAbove > spaceBelow;
    const availableSpace = Math.max(180, openUpward ? spaceAbove : spaceBelow);
    const listMaxHeight = Math.min(240, Math.max(120, availableSpace - 82));
    const width = Math.min(Math.max(rect.width, 280), viewportWidth - 24);
    const left = Math.max(12, Math.min(rect.left, viewportWidth - width - 12));

    setMenuPosition({
      top: openUpward ? rect.top - 6 : rect.bottom + 6,
      left,
      width,
      maxHeight: listMaxHeight,
      openUpward,
    });
  };

  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    updatePopoverPosition();

    const handleReposition = () => updatePopoverPosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const rafId = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutsideClick = (event) => {
      const inTrigger = containerRef.current?.contains(event.target);
      const inPopover = popoverRef.current?.contains(event.target);
      if (!inTrigger && !inPopover) {
        setIsOpen(false);
        setQuery('');
      }
    };
    const handleCaptureEscape = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        setQuery('');
        requestAnimationFrame(() => triggerRef.current?.focus());
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleCaptureEscape, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleCaptureEscape, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || activeIndex < 0 || activeIndex >= entries.length) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeIndex, entries.length]);

  const openMenu = () => {
    if (disabled) return;
    setQuery('');
    const currentIdx = value ? (showUnassignedOption ? 1 : 0) : 0;
    const matchedIdx = value
      ? users.findIndex((u) => String(u.id) === String(value)) + (allowUnassigned ? 1 : 0)
      : 0;
    setActiveIndex(matchedIdx >= 0 ? matchedIdx : currentIdx);
    setIsOpen(true);
  };

  const closeMenu = () => {
    setIsOpen(false);
    setQuery('');
  };

  const selectEntry = (entry) => {
    if (!entry) return;
    onChange?.(entry.idValue);
    closeMenu();
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (entries.length > 0) {
        setActiveIndex((prev) => (prev + 1) % entries.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (entries.length > 0) {
        setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (entries[activeIndex]) {
        selectEntry(entries[activeIndex]);
      } else if (entries.length === 1) {
        selectEntry(entries[0]);
      }
    } else if (e.key === 'Tab') {
      closeMenu();
    }
  };

  const countLabel = query.trim()
    ? `${filteredUsers.length} ${filteredUsers.length === 1 ? 'match' : 'matches'}`
    : `${users.length} ${users.length === 1 ? 'account' : 'accounts'}`;

  return (
    <div ref={containerRef} id={id} style={{ position: 'relative', width: '100%' }}>
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          width: '100%',
          minHeight: '42px',
          borderRadius: '8px',
          border: isOpen
            ? '1.5px solid #2563eb'
            : '1px solid var(--border-subtle, #cbd5e1)',
          boxShadow: isOpen ? '0 0 0 3px rgba(37, 99, 235, 0.12)' : 'none',
          background: disabled ? 'var(--bg-sunken)' : 'var(--bg-card, #ffffff)',
          opacity: disabled ? 0.7 : 1,
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
        }}
      >
        <button
          ref={triggerRef}
          type="button"
          role="combobox"
          aria-controls={listboxId}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          disabled={disabled}
          onClick={() => (isOpen ? closeMenu() : openMenu())}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: '40px',
            padding: '7px 12px',
            border: 'none',
            background: 'transparent',
            textAlign: 'left',
            cursor: disabled ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          {selectedUser ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
              <span
                style={{
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  background: '#dbeafe',
                  color: '#1d4ed8',
                  fontSize: '10.5px',
                  fontWeight: '700',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {getInitials(selectedUser.name)}
              </span>
              <span
                style={{
                  fontWeight: '600',
                  fontSize: '13px',
                  color: '#0f172a',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {selectedUser.name}
              </span>
              <span
                style={{
                  fontSize: '12px',
                  color: '#64748b',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                · {selectedUser.email}
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
              <Search size={14} style={{ color: '#94a3b8', flexShrink: 0 }} />
              <span
                style={{
                  fontSize: '13px',
                  color: '#64748b',
                  fontWeight: '500',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {value ? placeholder : unassignedLabel}
              </span>
            </div>
          )}

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            {selectedUser && (
              <span
                style={{
                  padding: '2px 7px',
                  borderRadius: '999px',
                  fontSize: '11px',
                  fontWeight: '600',
                  background: 'var(--bg-sunken)',
                  color: '#475569',
                  border: '1px solid var(--border-subtle, #e2e8f0)',
                  whiteSpace: 'nowrap',
                }}
              >
                {getRoleLabel(selectedUser)}
              </span>
            )}
            <ChevronDown
              size={15}
              style={{
                color: '#64748b',
                transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.15s ease',
              }}
            />
          </div>
        </button>

        {selectedUser && allowUnassigned && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange?.('');
              closeMenu();
              requestAnimationFrame(() => triggerRef.current?.focus());
            }}
            title="Clear assigned supervisor"
            aria-label="Clear assigned supervisor"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '28px',
              height: '28px',
              marginRight: '6px',
              border: 'none',
              borderRadius: '6px',
              background: 'transparent',
              color: '#64748b',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {isOpen && typeof document !== 'undefined' && createPortal(
        <div
          ref={popoverRef}
          style={{
            position: 'fixed',
            top: `${menuPosition.top}px`,
            left: `${menuPosition.left}px`,
            width: `${menuPosition.width}px`,
            transform: menuPosition.openUpward ? 'translateY(-100%)' : 'none',
            zIndex: 10050,
            background: 'var(--bg-card, #ffffff)',
            border: '1px solid var(--border-subtle, #cbd5e1)',
            borderRadius: '10px',
            boxShadow: '0 14px 32px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.08)',
            overflow: 'hidden',
          }}
        >
          {/* Sticky Search Input */}
          <div
            style={{
              padding: '8px 10px',
              borderBottom: '1px solid var(--border-subtle, #e2e8f0)',
              background: 'var(--bg-sunken)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Search size={14} style={{ color: '#64748b', flexShrink: 0 }} />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Type name, email, or role to search…"
              aria-label="Search supervisor accounts"
              style={{
                flex: 1,
                minWidth: 0,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                fontSize: '13px',
                color: '#0f172a',
              }}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveIndex(0);
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                title="Clear search"
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: '2px',
                  borderRadius: '4px',
                  color: '#64748b',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                <X size={13} />
              </button>
            )}
            <span
              style={{
                fontSize: '11px',
                fontWeight: '600',
                color: '#64748b',
                padding: '2px 7px',
                borderRadius: '999px',
                background: 'var(--bg-card, #ffffff)',
                border: '1px solid var(--border-subtle, #e2e8f0)',
                whiteSpace: 'nowrap',
              }}
            >
              {countLabel}
            </span>
          </div>

          {/* Scrollable Listbox */}
          <div
            id={listboxId}
            role="listbox"
            style={{
              maxHeight: `${menuPosition.maxHeight}px`,
              overflowY: 'auto',
              padding: '4px',
            }}
          >
            {entries.length === 0 ? (
              <div
                style={{
                  padding: '18px 12px',
                  textAlign: 'center',
                  fontSize: '12.5px',
                  color: '#64748b',
                }}
              >
                No active accounts match &ldquo;{query.trim()}&rdquo;.
              </div>
            ) : (
              entries.map((entry, idx) => {
                const isSelected = String(entry.idValue) === String(value || '');
                const isHighlighted = idx === activeIndex;

                if (entry.kind === 'unassigned') {
                  return (
                    <button
                      key={entry.key}
                      ref={(el) => { optionRefs.current[idx] = el; }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => selectEntry(entry)}
                      style={{
                        width: '100%',
                        border: 'none',
                        borderRadius: '7px',
                        padding: '8px 10px',
                        marginBottom: '2px',
                        textAlign: 'left',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        background: isHighlighted ? 'var(--bg-hover)' : 'transparent',
                        color: '#475569',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', fontWeight: '600' }}>
                        <UserX size={14} style={{ color: '#94a3b8' }} />
                        {unassignedLabel}
                      </span>
                      {isSelected && <Check size={14} style={{ color: '#059669', flexShrink: 0 }} />}
                    </button>
                  );
                }

                const u = entry.user;
                return (
                  <button
                    key={entry.key}
                    ref={(el) => { optionRefs.current[idx] = el; }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectEntry(entry)}
                    style={{
                      width: '100%',
                      border: 'none',
                      borderRadius: '7px',
                      padding: '8px 10px',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      background: isSelected
                        ? '#eff6ff'
                        : isHighlighted
                          ? 'var(--bg-hover)'
                          : 'transparent',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, flex: 1 }}>
                      <span
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '50%',
                          background: isSelected ? '#bfdbfe' : '#e0e7ff',
                          color: '#1e3a8a',
                          fontSize: '11px',
                          fontWeight: '700',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {getInitials(u.name)}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontSize: '13px',
                            fontWeight: '700',
                            color: '#0f172a',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {u.name}
                        </div>
                        <div
                          style={{
                            fontSize: '11.5px',
                            color: '#64748b',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {u.email}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: '999px',
                          fontSize: '10.5px',
                          fontWeight: '600',
                          background: 'var(--bg-sunken)',
                          color: '#475569',
                          border: '1px solid var(--border-subtle, #e2e8f0)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {getRoleLabel(u)}
                      </span>
                      {isSelected && <Check size={14} style={{ color: '#059669', flexShrink: 0 }} />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default SearchableUserSelect;

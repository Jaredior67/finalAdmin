import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

const getInitials = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

/**
 * Compact 1-line custom dropdown picker for Maintenance Personnel.
 * Trigger is a sleek single-line control; expanded menu renders slim
 * single-row items (initials avatar, name, specialization, status pill, check).
 */
export const TechnicianDropdownPicker = ({
  id,
  value = '',
  options = [],
  onChange,
  disabled = false,
  placeholder = 'Select maintenance personnel...',
  scheduleSummary = '',
  emptyMessage = 'No maintenance accounts available.',
  allowClear = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [hoveredValue, setHoveredValue] = useState(null);
  const containerRef = useRef(null);

  const selectedOption = options.find((opt) => String(opt.value) === String(value)) || null;

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelect = (opt) => {
    if (disabled || opt.disabled) return;
    const isSame = String(opt.value) === String(value);
    if (isSame && allowClear) {
      onChange?.('');
    } else {
      onChange?.(String(opt.value));
    }
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} id={id} style={{ position: 'relative', width: '100%' }}>
      {/* Compact 1-line trigger */}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        disabled={disabled}
        onClick={() => {
          if (!disabled) setIsOpen((prev) => !prev);
        }}
        style={{
          width: '100%',
          minHeight: '42px',
          textAlign: 'left',
          padding: '7px 12px',
          borderRadius: '8px',
          border: isOpen
            ? '1.5px solid #2563eb'
            : '1px solid var(--border-subtle, #cbd5e1)',
          boxShadow: isOpen ? '0 0 0 3px rgba(37, 99, 235, 0.12)' : 'none',
          background: disabled ? 'var(--bg-sunken)' : 'var(--bg-card, #ffffff)',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.7 : 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease'
        }}
      >
        {selectedOption ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
            <span style={{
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
              flexShrink: 0
            }}>
              {getInitials(selectedOption.name)}
            </span>
            <span style={{
              fontWeight: '600',
              fontSize: '13px',
              color: '#0f172a',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}>
              {selectedOption.name}
            </span>
            <span style={{
              fontSize: '12px',
              color: '#64748b',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}>
              · {selectedOption.spec}
            </span>
          </div>
        ) : (
          <span style={{ fontSize: '13px', color: '#64748b', fontWeight: '500' }}>
            {placeholder}
          </span>
        )}

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {selectedOption && (
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '2px 8px',
              borderRadius: '999px',
              fontSize: '11px',
              fontWeight: '600',
              color: selectedOption.badgeColor,
              background: selectedOption.badgeBg,
              whiteSpace: 'nowrap'
            }}>
              <span style={{
                width: '5px',
                height: '5px',
                borderRadius: '50%',
                background: selectedOption.badgeColor,
                display: 'inline-block'
              }} />
              {selectedOption.badgeText}
            </span>
          )}
          <ChevronDown
            size={15}
            style={{
              color: '#64748b',
              transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 0.15s ease'
            }}
          />
        </div>
      </button>

      {/* Sleek dropdown row list */}
      {isOpen && (
        <div
          role="listbox"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 80,
            maxHeight: '240px',
            overflowY: 'auto',
            background: 'var(--bg-card, #ffffff)',
            border: '1px solid var(--border-subtle, #e2e8f0)',
            borderRadius: '10px',
            boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.12), 0 4px 10px -2px rgba(15, 23, 42, 0.06)',
            padding: '4px'
          }}
        >
          {scheduleSummary && (
            <div style={{
              fontSize: '10.5px',
              fontWeight: '600',
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
              color: '#64748b',
              padding: '6px 10px 5px',
              borderBottom: '1px solid var(--border-subtle, #e2e8f0)',
              marginBottom: '4px'
            }}>
              Availability · {scheduleSummary}
            </div>
          )}

          {options.length === 0 ? (
            <div style={{ fontSize: '12.5px', color: '#b45309', fontWeight: '600', padding: '8px 10px' }}>
              {emptyMessage}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {options.map((opt) => {
                const isSelected = String(opt.value) === String(value);
                const isDisabled = disabled || Boolean(opt.disabled);
                const isHovered = hoveredValue === String(opt.value) && !isDisabled;

                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={isDisabled}
                    onMouseEnter={() => setHoveredValue(String(opt.value))}
                    onMouseLeave={() => setHoveredValue(null)}
                    onClick={() => handleSelect(opt)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: '7px',
                      border: 'none',
                      background: isSelected
                        ? '#eff6ff'
                        : isHovered
                          ? 'var(--bg-sunken)'
                          : 'transparent',
                      cursor: isDisabled ? 'not-allowed' : 'pointer',
                      opacity: opt.disabled ? 0.55 : 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      transition: 'background 0.12s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, flex: 1 }}>
                      <span style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '50%',
                        background: opt.disabled ? 'var(--bg-sunken)' : isSelected ? '#dbeafe' : 'var(--bg-sunken)',
                        color: opt.disabled ? '#94a3b8' : isSelected ? '#1d4ed8' : '#334155',
                        fontSize: '11px',
                        fontWeight: '700',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}>
                        {getInitials(opt.name)}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{
                          fontWeight: '600',
                          fontSize: '13px',
                          color: opt.disabled ? '#64748b' : isSelected ? '#1d4ed8' : '#0f172a',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}>
                          {opt.name}
                        </div>
                        <div style={{
                          fontSize: '11.5px',
                          color: opt.conflict ? '#dc2626' : '#64748b',
                          fontWeight: opt.conflict ? '600' : '400',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}>
                          {opt.conflict
                            ? `Booked: ${opt.conflict.ref} (${opt.conflict.timeLabel})`
                            : opt.spec}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: '600',
                        color: opt.badgeColor,
                        background: opt.badgeBg,
                        whiteSpace: 'nowrap'
                      }}>
                        <span style={{
                          width: '5px',
                          height: '5px',
                          borderRadius: '50%',
                          background: opt.badgeColor,
                          display: 'inline-block'
                        }} />
                        {opt.badgeText}
                      </span>
                      {isSelected && !opt.disabled && (
                        <Check size={14} style={{ color: '#2563eb', flexShrink: 0 }} />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React from 'react';
import { Search, X } from 'lucide-react';

/**
 * Compact in-section search field for list views.
 *
 * Search lives here rather than in the top Navbar so each screen owns its own
 * query: typing in Job Requests never silently filters Archives or Notifications.
 * Uses the shared `.search-input-*` styles so it matches Audit Trail /
 * Communications / Work Queue.
 */
export const ListSearchField = ({
  value,
  onChange,
  placeholder = 'Search…',
  ariaLabel = 'Search',
  className = '',
  style,
}) => (
  <div className={`search-input-wrapper ${className}`.trim()} style={style}>
    <Search size={15} className="search-input-icon" />
    <input
      type="text"
      className="search-input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
    />
    {value ? (
      <button
        type="button"
        className="search-input-clear"
        onClick={() => onChange('')}
        aria-label="Clear search"
        title="Clear search"
      >
        <X size={13} />
      </button>
    ) : null}
  </div>
);

export default ListSearchField;

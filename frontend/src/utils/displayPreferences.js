const DISPLAY_PREFS_STORAGE_KEY = 'fixit_display_prefs_v1';

export const DEFAULT_DISPLAY_PREFS = {
  tableDensity: 'comfortable',
  defaultView: 'default',
  autoSaveDrafts: true,
  highContrastBadges: false,
  textScale: 'normal',
  reducedMotion: false,
};

/**
 * Load display preferences by merging defaults, persisted localStorage
 * settings, and any user-profile preferences.
 */
export function loadDisplayPreferences(userPrefs = null) {
  let stored = null;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(DISPLAY_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') stored = parsed;
      }
    } catch {
      /* Ignore unreadable storage in restricted environments */
    }
  }
  return {
    ...DEFAULT_DISPLAY_PREFS,
    ...(stored || {}),
    ...(userPrefs && typeof userPrefs === 'object' ? userPrefs : {}),
  };
}

/**
 * Apply display & accessibility attributes onto <html> so CSS tokens respond
 * immediately across all views, and persist locally across reloads.
 */
export function applyDisplayPreferences(prefs = {}) {
  const merged = {
    ...DEFAULT_DISPLAY_PREFS,
    ...(prefs && typeof prefs === 'object' ? prefs : {}),
  };

  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    root.dataset.density = ['compact', 'comfortable', 'spacious'].includes(merged.tableDensity)
      ? merged.tableDensity
      : 'comfortable';
    root.dataset.textScale = merged.textScale === 'large' ? 'large' : 'normal';
    root.dataset.highContrast = merged.highContrastBadges ? 'true' : 'false';
    root.dataset.reducedMotion = merged.reducedMotion ? 'true' : 'false';
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DISPLAY_PREFS_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      /* Ignore storage quota errors */
    }
  }

  return merged;
}

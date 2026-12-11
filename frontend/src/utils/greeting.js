/* Greeting helpers.
   Dashboards greet people by first name, preserving an honorific prefix when
   paired with the first name (e.g., "Dr. Ramil") and dropping last names. */

const HONORIFIC_RE = /^(dr|engr|prof|atty|mr|ms|mrs|mx)\.?$/i;
const ROLE_TITLE_RE = /^(super\s+administrator|system\s+administrator|pdas\s+(director|admin(istrator)?)|campus\s+administrator|maintenance\s+(specialist|personnel))$/i;

export const getFirstName = (user, fallback = '') => {
  const explicit = String(user?.firstName || user?.first_name || '').trim();
  const full = String(user?.name || '').trim();

  if (explicit && ROLE_TITLE_RE.test(explicit)) {
    return explicit;
  }
  if (!explicit && full && ROLE_TITLE_RE.test(full)) {
    return full;
  }

  if (explicit) {
    const words = explicit.split(/\s+/).filter(Boolean);
    if (words.length >= 2 && HONORIFIC_RE.test(words[0])) {
      return `${words[0]} ${words[1]}`;
    }
    if (words.length === 1 && HONORIFIC_RE.test(words[0]) && full) {
      const fullWords = full.split(/\s+/).filter(Boolean);
      if (fullWords.length >= 2) return `${fullWords[0]} ${fullWords[1]}`;
    }
    return words[0];
  }

  if (!full) return fallback;
  const fullWords = full.split(/\s+/).filter(Boolean);
  if (fullWords.length >= 2 && HONORIFIC_RE.test(fullWords[0])) {
    return `${fullWords[0]} ${fullWords[1]}`;
  }
  return fullWords[0] || fallback;
};

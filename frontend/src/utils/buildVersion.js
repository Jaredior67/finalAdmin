/* global __BUILD_ID__ */

/* Build-freshness watcher.
 *
 * The portal is a single-page app: once index.html is loaded, navigating
 * between pages never asks the server for JavaScript again. A tab left open
 * for a day (or a week) therefore keeps running the bundle it was opened
 * with — even after `npm run build` deploys a fix. From the user's side that
 * looks like "the button does nothing", because the click handler they are
 * pressing is the old one.
 *
 * vite.config.js stamps every production build with an id, emits
 * dist/version.json, and injects `__BUILD_ID__` into the bundle. This module
 * polls version.json (cache disabled) and offers a Reload action when the
 * deployed id no longer matches the running one. */

const CURRENT_BUILD_ID =
  typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev';

const CHECK_INTERVAL_MS = 60 * 1000;
const BANNER_ID = 'fixit-update-banner';

function removeBanner() {
  const existing = document.getElementById(BANNER_ID);
  if (existing) existing.remove();
}

function showBanner() {
  if (document.getElementById(BANNER_ID)) return;

  const banner = document.createElement('div');
  banner.id = BANNER_ID;
  banner.setAttribute('role', 'status');
  banner.style.cssText = [
    'position:fixed',
    'right:16px',
    'bottom:16px',
    'z-index:2147483000',
    'display:flex',
    'align-items:center',
    'gap:12px',
    'max-width:min(380px, calc(100vw - 32px))',
    'padding:12px 14px',
    'border-radius:10px',
    'border:1px solid var(--border-subtle, #e2e8f0)',
    'background:var(--bg-card, #ffffff)',
    'box-shadow:0 18px 40px -18px rgba(15, 23, 42, 0.45)',
    'font:500 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif',
    'color:var(--text-strong, #0f172a)'
  ].join(';');

  const text = document.createElement('span');
  text.textContent = 'A newer version of FixIT was deployed. Reload to update.';
  text.style.cssText = 'flex:1 1 auto;min-width:0';

  const reload = document.createElement('button');
  reload.type = 'button';
  reload.textContent = 'Reload';
  reload.style.cssText = [
    'flex:0 0 auto',
    'padding:7px 12px',
    'border:none',
    'border-radius:7px',
    'background:var(--brand-primary, #001f9c)',
    'color:#ffffff',
    'font:700 12.5px/1 inherit',
    'cursor:pointer'
  ].join(';');
  reload.addEventListener('click', () => {
    removeBanner();
    window.location.reload();
  });

  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.setAttribute('aria-label', 'Dismiss update notice');
  dismiss.textContent = '\u00d7';
  dismiss.style.cssText = [
    'flex:0 0 auto',
    'width:24px',
    'height:24px',
    'border:none',
    'border-radius:50%',
    'background:transparent',
    'color:var(--text-muted, #64748b)',
    'font:700 16px/1 inherit',
    'cursor:pointer'
  ].join(';');
  dismiss.addEventListener('click', removeBanner);

  banner.append(text, reload, dismiss);
  document.body.appendChild(banner);
}

async function fetchDeployedBuildId() {
  /* Read the deployed shell instead of version.json: index.html is always
     served (Apache rewrites it through index.php, Express serves it from
     dist), whereas a static file at the deploy root is deployment-specific.
     The build id lives in a <meta> tag stamped by vite.config.js. */
  const url = new URL(`index.html?t=${Date.now()}`, document.baseURI);
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) return null;
  const html = await response.text();
  const match = html.match(/<meta\s+name="fixit-build"\s+content="([^"]+)"/i);
  return match ? match[1] : null;
}

/**
 * Starts polling for a newer deployment. No-op in dev (Vite serves the live
 * source) and when the build id is missing.
 */
export function startBuildVersionWatcher() {
  if (typeof window === 'undefined') return () => {};
  if (!import.meta.env.PROD) return () => {};
  if (!CURRENT_BUILD_ID || CURRENT_BUILD_ID === 'dev') return () => {};

  let stopped = false;

  const check = async () => {
    if (stopped || document.hidden) return;
    try {
      const deployedId = await fetchDeployedBuildId();
      if (!stopped && deployedId && deployedId !== CURRENT_BUILD_ID) {
        showBanner();
      }
    } catch {
      /* Offline or served without version.json — nothing to compare. */
    }
  };

  // First check after the app has settled, then periodically and whenever the
  // tab regains focus (the moment a stale tab is most likely to be used).
  const initialTimer = window.setTimeout(check, 8000);
  const interval = window.setInterval(check, CHECK_INTERVAL_MS);
  const onFocus = () => { check(); };
  window.addEventListener('focus', onFocus);

  const onVisibility = () => {
    if (!document.hidden) check();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    stopped = true;
    window.clearTimeout(initialTimer);
    window.clearInterval(interval);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

/* Headless smoke test for frontend error handling:
   - ErrorBoundary render-crash fallback recovery UI
   - api.js network-offline, HTTP JSON error, non-JSON error, and storage safety
   Run: node scripts/error-handling-smoke.mjs                                */
import { createServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const here = path.dirname(fileURLToPath(import.meta.url));
const mocks = path.resolve(here, '__mocks__');

const server = await createServer({
  configFile: path.resolve(here, '..', 'vite.config.js'),
  cacheDir: path.resolve(here, '..', 'node_modules', '.vite-smoke'),
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
  resolve: {
    alias: [
      { find: /^.*[\\/]context[\\/]AuthContext$/, replacement: path.join(mocks, 'authContext.jsx') },
      { find: /^.*[\\/]context[\\/]DataContext$/, replacement: path.join(mocks, 'dataContext.jsx') },
    ],
  },
});

const { ErrorBoundary } = await server.ssrLoadModule('/src/components/common/ErrorBoundary.jsx');
const api = await server.ssrLoadModule('/src/backend/api.js');
const { configureAuth } = await server.ssrLoadModule('/scripts/__mocks__/authContext.jsx');
const { configureData } = await server.ssrLoadModule('/scripts/__mocks__/dataContext.jsx');
const { ToastProvider } = await server.ssrLoadModule('/src/components/ui/Toast.jsx');
const { UserRegistrationForm } = await server.ssrLoadModule('/src/components/users/UserRegistrationForm.jsx');
const { UserManagement } = await server.ssrLoadModule('/src/views/admin/UserManagement.jsx');
const outbox = await server.ssrLoadModule('/src/utils/outbox.js');

let failures = 0;
const check = async (label, fn) => {
  try {
    await fn();
    console.log(`  ok   ${label}`);
  } catch (err) {
    failures += 1;
    console.log(`  FAIL ${label}\n       ${err.message}`);
  }
};

console.log('\nErrorBoundary resilience');
await check('getDerivedStateFromError captures thrown render errors', () => {
  const err = new Error('Simulated widget crash');
  const next = ErrorBoundary.getDerivedStateFromError(err);
  if (!next || next.hasError !== true || next.error !== err) {
    throw new Error(`unexpected derived state: ${JSON.stringify(next)}`);
  }
});

await check('renders recovery card with Reload Page and Try Again actions', () => {
  const instance = new ErrorBoundary({ children: React.createElement('div', null, 'Safe') });
  instance.state = { hasError: true, error: new Error('Boom') };
  const html = renderToStaticMarkup(instance.render());
  if (!html.includes('Something went wrong')) throw new Error('missing recovery heading');
  if (!html.includes('Reload Page')) throw new Error('missing Reload Page button');
  if (!html.includes('Try Again')) throw new Error('missing Try Again button');
});

await check('renders children normally when no error occurred', () => {
  const html = renderToStaticMarkup(
    React.createElement(ErrorBoundary, null, React.createElement('span', null, 'Healthy View'))
  );
  if (!html.includes('Healthy View')) throw new Error('children did not render');
});

console.log('\napi.js error normalization & storage safety');
const origFetch = globalThis.fetch;

await check('network failure sets err.status = 0 and err.isNetworkError = true', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch');
  };
  let caught = null;
  try {
    await api.apiLogin('user@example.com', 'password123', 'auto');
  } catch (err) {
    caught = err;
  } finally {
    globalThis.fetch = origFetch;
  }
  if (!caught) throw new Error('expected network error to throw');
  if (caught.status !== 0 || caught.isNetworkError !== true) {
    throw new Error(`expected status=0 & isNetworkError=true, got status=${caught.status} isNetworkError=${caught.isNetworkError}`);
  }
});

await check('HTTP 401 JSON error preserves status, message, and payload', async () => {
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ message: 'Invalid email or password.', code: 'AUTH_FAILED' }),
  });
  let caught = null;
  try {
    await api.apiLogin('user@example.com', 'wrongpass', 'auto');
  } catch (err) {
    caught = err;
  } finally {
    globalThis.fetch = origFetch;
  }
  if (!caught) throw new Error('expected HTTP 401 error to throw');
  if (caught.status !== 401 || caught.message !== 'Invalid email or password.' || caught.payload?.code !== 'AUTH_FAILED') {
    throw new Error(`unexpected error shape: status=${caught.status} msg=${caught.message}`);
  }
});

await check('non-JSON 502 error response degrades gracefully to "Request failed."', async () => {
  globalThis.fetch = async () => ({
    ok: false,
    status: 502,
    json: async () => {
      throw new SyntaxError('Unexpected token < in JSON');
    },
  });
  let caught = null;
  try {
    await api.apiLogin('user@example.com', 'password123', 'auto');
  } catch (err) {
    caught = err;
  } finally {
    globalThis.fetch = origFetch;
  }
  if (!caught) throw new Error('expected HTTP 502 error to throw');
  if (caught.status !== 502 || caught.message !== 'Request failed.') {
    throw new Error(`expected status=502 & message="Request failed.", got status=${caught.status} msg=${caught.message}`);
  }
});

await check('getToken and setToken do not throw when browser storage is unavailable', () => {
  const token = api.getToken();
  api.setToken('sample-token', { persist: true });
  api.setToken(null);
  if (token !== null && typeof token !== 'string') {
    throw new Error(`unexpected getToken result: ${typeof token}`);
  }
});

console.log('\nUserRegistrationForm & UserManagement TDZ regression');
configureAuth({
  currentUser: {
    id: 1,
    name: 'Super Administrator',
    email: 'superadmin@isatu.edu.ph',
    role: 'superadmin',
    status: 'active',
  },
  isSuperAdmin: true,
});
configureData({
  users: [
    { id: 1, name: 'Super Administrator', email: 'superadmin@isatu.edu.ph', role: 'superadmin', status: 'active' },
    { id: 2, name: 'PDAS Director', email: 'admin@isatu.edu.ph', role: 'admin', status: 'active' },
  ],
  departments: ['CEA', 'CIT'],
  offices: ['PDAS', 'Registrar'],
  orgUnits: [],
  ticketSearch: '',
  refreshUserData: async () => {},
  refreshOrgUnits: async () => {},
});

await check('UserRegistrationForm renders cleanly in modal and page variants', () => {
  const modalHtml = renderToStaticMarkup(
    React.createElement(ToastProvider, null, React.createElement(UserRegistrationForm, { variant: 'modal' }))
  );
  if (!modalHtml.includes('Create Account')) throw new Error('modal variant did not render Create Account');
  if (!modalHtml.includes('<select') || !modalHtml.includes('id="reg-personnel-role"')) {
    throw new Error('modal variant missing dropdown role selector');
  }
  if (!modalHtml.includes('Super Administrator')) throw new Error('modal variant missing Super Administrator role option');
  if (!modalHtml.includes('PDAS Director')) {
    throw new Error('modal variant missing PDAS Director role option');
  }
  const pageHtml = renderToStaticMarkup(
    React.createElement(ToastProvider, null, React.createElement(UserRegistrationForm, { variant: 'page' }))
  );
  if (!pageHtml.includes('User Registration')) throw new Error('page variant did not render User Registration');
});

await check('UserManagement renders cleanly with initialRegisterOpen=true', () => {
  const html = renderToStaticMarkup(
    React.createElement(ToastProvider, null, React.createElement(UserManagement, { initialRegisterOpen: true }))
  );
  if (!html.includes('User Accounts')) throw new Error('UserManagement did not render User Accounts');
});

await check('UserRegistrationForm.jsx has no undefined photo state setters', () => {
  const src = fs.readFileSync(path.resolve(here, '..', 'src', 'components', 'users', 'UserRegistrationForm.jsx'), 'utf8');
  if (/\bsetPhotoPreview\b|\bsetPhotoName\b/.test(src)) {
    throw new Error('UserRegistrationForm.jsx still references undefined setPhotoPreview or setPhotoName');
  }
});

console.log('\nPer-tab session isolation');
const makeMemStorage = (seed = {}) => {
  const store = new Map(Object.entries(seed));
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
};

await check('getToken and setToken isolate active tokens to sessionStorage without touching localStorage', () => {
  const origSession = globalThis.sessionStorage;
  const origLocal = globalThis.localStorage;
  const memSession = makeMemStorage();
  const memLocal = makeMemStorage({ fixit_pdas_token_v1: 'other-tab-legacy-token' });
  globalThis.sessionStorage = memSession;
  globalThis.localStorage = memLocal;
  try {
    if (api.getToken() !== null) {
      throw new Error('getToken should ignore localStorage and read only sessionStorage');
    }
    api.setToken('tab-1-jwt');
    if (api.getToken() !== 'tab-1-jwt') {
      throw new Error('getToken did not read token stored in sessionStorage');
    }
    if (memLocal.getItem('fixit_pdas_token_v1') !== 'other-tab-legacy-token') {
      throw new Error('setToken mutated localStorage');
    }
    api.setToken(null);
    if (api.getToken() !== null) {
      throw new Error('setToken(null) did not clear sessionStorage');
    }
    if (memLocal.getItem('fixit_pdas_token_v1') !== 'other-tab-legacy-token') {
      throw new Error('setToken(null) cleared localStorage');
    }
  } finally {
    globalThis.sessionStorage = origSession;
    globalThis.localStorage = origLocal;
  }
});

await check('AuthContext stores active user only in sessionStorage (no shared localStorage USER_STORAGE_KEY)', () => {
  const authSrc = fs.readFileSync(path.resolve(here, '..', 'src', 'context', 'AuthContext.jsx'), 'utf8');
  if (/localStorage\.(getItem|setItem|removeItem)\(\s*USER_STORAGE_KEY/.test(authSrc)) {
    throw new Error('AuthContext.jsx still reads/writes/clears USER_STORAGE_KEY in shared localStorage');
  }
});

await check('outbox scopes queued requests and clearOutbox by ownerUserId', () => {
  const origLocal = globalThis.localStorage;
  globalThis.localStorage = makeMemStorage();
  try {
    outbox.enqueue({ title: 'Admin Offline Request' }, { ownerUserId: 1 });
    outbox.enqueue({ title: 'Faculty Offline Request' }, { ownerUserId: 2 });
    if (outbox.outboxSize(1) !== 1 || outbox.outboxSize(2) !== 1) {
      throw new Error(`expected 1 entry per owner, got user1=${outbox.outboxSize(1)} user2=${outbox.outboxSize(2)}`);
    }
    outbox.clearOutbox(1);
    if (outbox.outboxSize(1) !== 0 || outbox.outboxSize(2) !== 1) {
      throw new Error('clearOutbox(1) failed to preserve user 2 queued entry');
    }
  } finally {
    globalThis.localStorage = origLocal;
  }
});

await check('isJwtUnexpired validates active vs expired JWT payloads cleanly', () => {
  const mkToken = (expSec) => {
    const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify({ id: 1, exp: expSec })).toString('base64url');
    return `${h}.${p}.sig`;
  };
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const pastExp = Math.floor(Date.now() / 1000) - 60;
  if (!api.isJwtUnexpired(mkToken(futureExp))) throw new Error('future token marked expired');
  if (api.isJwtUnexpired(mkToken(pastExp))) throw new Error('expired token marked valid');
  if (api.isJwtUnexpired('not-a-jwt')) throw new Error('malformed token marked valid');
  if (api.getJwtExpiryMs(mkToken(futureExp)) !== futureExp * 1000) throw new Error('getJwtExpiryMs mismatch');
  if (api.getJwtExpiryMs('not-a-jwt') !== null) throw new Error('malformed getJwtExpiryMs should be null');
});

await check('LoginPage starts clean and disables browser credential autofill', () => {
  const loginSrc = fs.readFileSync(path.resolve(here, '..', 'src', 'components', 'auth', 'LoginPage.jsx'), 'utf8');
  if (!/autoComplete="off"/.test(loginSrc) || !/autoComplete="new-password"/.test(loginSrc)) {
    throw new Error('LoginPage must use autoComplete="off" and autoComplete="new-password"');
  }
  if (/fixit_pdas_remembered_login_v1/.test(loginSrc)) {
    throw new Error('LoginPage must not read a remembered email into the sign-in form');
  }
  if (!/fixit_pdas_remembered_session_v1/.test(loginSrc)) {
    throw new Error('LoginPage must clear remembered session key when Remember me is unchecked');
  }
});

await server.close();
console.log(`\n${failures === 0 ? 'PASS' : `FAIL (${failures} failing check${failures === 1 ? '' : 's'})`}\n`);
process.exit(failures === 0 ? 0 : 1);

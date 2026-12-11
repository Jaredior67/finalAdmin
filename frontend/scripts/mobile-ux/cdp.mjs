import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { TOKEN_STORAGE_KEY, USER_STORAGE_KEY, handleApiRequest } from './fixtures.mjs';

export class BrowserNotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BrowserNotFoundError';
  }
}

export function discoverBrowserBinary() {
  const envCandidates = [
    process.env.EDGE_PATH,
    process.env.CHROME_PATH,
    process.env.BROWSER_PATH
  ].filter(Boolean);

  for (const candidate of envCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const localApp = process.env.LocalAppData || path.join(os.homedir(), 'AppData', 'Local');

  const standardPaths = [
    path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(localApp, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(localApp, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf, 'Chromium', 'Application', 'chrome.exe'),
    path.join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')
  ];

  for (const p of standardPaths) {
    if (fs.existsSync(p)) return p;
  }

  const lookupCmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const names = process.platform === 'win32'
    ? ['msedge.exe', 'chrome.exe', 'chromium.exe']
    : ['microsoft-edge', 'google-chrome', 'chromium', 'chromium-browser'];

  for (const name of names) {
    try {
      const out = execFileSync(lookupCmd, [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const first = out.split(/\r?\n/).map((s) => s.trim()).find((s) => s && fs.existsSync(s));
      if (first) return first;
    } catch {
      // continue probing
    }
  }

  throw new BrowserNotFoundError(
    'No Chromium/Edge binary found. Set EDGE_PATH or CHROME_PATH, or install Microsoft Edge / Google Chrome.'
  );
}

class Rfc6455Client {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.fragChunks = [];
    this.onmessage = null;
    this.onclose = null;
    this.onerror = null;
  }

  async connect() {
    const parsed = new URL(this.wsUrl);
    const host = parsed.hostname;
    const port = Number(parsed.port || 80);
    const reqPath = `${parsed.pathname}${parsed.search}`;
    const wsKey = crypto.randomBytes(16).toString('base64');

    await new Promise((resolve, reject) => {
      const sock = net.createConnection({ host, port });
      this.socket = sock;
      let handshakeBuf = Buffer.alloc(0);
      let done = false;

      const onError = (err) => {
        if (!done) {
          done = true;
          reject(err);
        } else if (this.onerror) {
          this.onerror(err);
        }
      };

      sock.on('error', onError);

      sock.on('connect', () => {
        const headers = [
          `GET ${reqPath} HTTP/1.1`,
          `Host: ${host}:${port}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${wsKey}`,
          'Sec-WebSocket-Version: 13',
          '',
          ''
        ].join('\r\n');
        sock.write(headers);
      });

      const onData = (chunk) => {
        if (!done) {
          handshakeBuf = Buffer.concat([handshakeBuf, chunk]);
          const idx = handshakeBuf.indexOf('\r\n\r\n');
          if (idx === -1) return;
          const headerText = handshakeBuf.subarray(0, idx).toString('utf8');
          const rest = handshakeBuf.subarray(idx + 4);
          if (!/^HTTP\/1\.1 101 /i.test(headerText)) {
            done = true;
            reject(new Error(`WebSocket upgrade failed: ${headerText.split('\r\n')[0]}`));
            return;
          }
          done = true;
          resolve();
          if (rest.length > 0) this.#handleData(rest);
        } else {
          this.#handleData(chunk);
        }
      };

      sock.on('data', onData);
      sock.on('close', () => {
        if (this.onclose) this.onclose();
      });
    });
  }

  #sendFrame(opcode, payloadBuf) {
    if (!this.socket || this.socket.destroyed) return;
    const len = payloadBuf.length;
    let header;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    const mask = crypto.randomBytes(4);
    const masked = Buffer.allocUnsafe(len);
    for (let i = 0; i < len; i++) {
      masked[i] = payloadBuf[i] ^ mask[i & 3];
    }
    this.socket.write(Buffer.concat([header, mask, masked]));
  }

  send(text) {
    this.#sendFrame(0x1, Buffer.from(String(text), 'utf8'));
  }

  close() {
    try {
      this.#sendFrame(0x8, Buffer.alloc(0));
    } catch {
      // ignore
    }
    try {
      this.socket?.destroy();
    } catch {
      // ignore
    }
  }

  #handleData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);

    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = Boolean(b0 & 0x80);
      const opcode = b0 & 0x0f;
      const masked = Boolean(b1 & 0x80);
      let len = b1 & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (this.buffer.length < 4) return;
        len = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buffer.length < 10) return;
        len = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskOffset = offset;
      if (masked) offset += 4;
      if (this.buffer.length < offset + len) return;

      let payload = this.buffer.subarray(offset, offset + len);
      if (masked) {
        const maskKey = this.buffer.subarray(maskOffset, maskOffset + 4);
        const unmasked = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) {
          unmasked[i] = payload[i] ^ maskKey[i & 3];
        }
        payload = unmasked;
      }

      this.buffer = this.buffer.subarray(offset + len);

      if (opcode === 0x8) {
        this.close();
        return;
      }
      if (opcode === 0x9) {
        this.#sendFrame(0xA, payload);
        continue;
      }
      if (opcode === 0xA) {
        continue;
      }

      if (opcode === 0x1 || opcode === 0x0) {
        this.fragChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(this.fragChunks).toString('utf8');
          this.fragChunks = [];
          if (this.onmessage) this.onmessage({ data: full });
        }
      }
    }
  }
}

async function openWebSocket(wsUrl) {
  if (typeof globalThis.WebSocket === 'function') {
    return new Promise((resolve, reject) => {
      const ws = new globalThis.WebSocket(wsUrl);
      const onOpen = () => {
        ws.removeEventListener('error', onErr);
        resolve({
          send: (msg) => ws.send(msg),
          close: () => ws.close(),
          set onmessage(fn) {
            ws.onmessage = fn;
          },
          set onclose(fn) {
            ws.onclose = fn;
          }
        });
      };
      const onErr = (ev) => {
        reject(new Error(`CDP WebSocket error: ${ev?.message || 'connection failed'}`));
      };
      ws.addEventListener('open', onOpen, { once: true });
      ws.addEventListener('error', onErr, { once: true });
    });
  }

  const client = new Rfc6455Client(wsUrl);
  await client.connect();
  return client;
}

function readDevToolsPortFromLogs(proc, userDataDir, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    let stderrText = '';

    const cleanup = () => {
      proc.stderr?.off('data', onStderr);
      proc.off('exit', onExit);
      clearInterval(pollTimer);
    };

    const tryMatch = () => {
      const m = stderrText.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)(\/[^\s]*)?/i);
      if (m) {
        cleanup();
        resolve({ port: Number(m[1]), browserWs: m[0].replace('DevTools listening on ', '').trim() });
        return true;
      }
      const activePortFile = path.join(userDataDir, 'DevToolsActivePort');
      if (fs.existsSync(activePortFile)) {
        const lines = fs.readFileSync(activePortFile, 'utf8').split(/\r?\n/).filter(Boolean);
        const portNum = Number(lines[0]);
        if (Number.isFinite(portNum) && portNum > 0) {
          cleanup();
          resolve({ port: portNum, browserWs: lines[1] ? `ws://127.0.0.1:${portNum}${lines[1]}` : null });
          return true;
        }
      }
      if (Date.now() - start > timeoutMs) {
        cleanup();
        reject(new Error(`Timed out waiting for browser DevTools port. stderr: ${stderrText.slice(0, 400)}`));
        return true;
      }
      return false;
    };

    const onStderr = (chunk) => {
      stderrText += chunk.toString('utf8');
      tryMatch();
    };

    const onExit = (code) => {
      cleanup();
      reject(new Error(`Browser exited early (code ${code}). stderr: ${stderrText.slice(0, 400)}`));
    };

    proc.stderr?.on('data', onStderr);
    proc.on('exit', onExit);
    const pollTimer = setInterval(tryMatch, 100);
  });
}

export class CdpSession {
  constructor({ binaryPath, distMode = false, getFixtureStore = null }) {
    this.binaryPath = binaryPath;
    this.distMode = distMode;
    this.getFixtureStore = getFixtureStore;
    this.proc = null;
    this.userDataDir = null;
    this.ws = null;
    this.seq = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.runtimeErrors = [];
    this.consoleErrors = [];
    this.ignoreErrorsDepth = 0;
    this.initScriptIds = [];
  }

  async launch() {
    this.userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fixit-cdp-'));
    const args = [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${this.userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--disable-background-networking',
      '--disable-sync',
      '--mute-audio',
      '--no-sandbox',
      '--window-size=1280,800',
      'about:blank'
    ];

    this.proc = spawn(this.binaryPath, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true
    });

    const { port } = await readDevToolsPortFromLogs(this.proc, this.userDataDir);
    const targetsRes = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await targetsRes.json();
    let pageTarget = Array.isArray(targets) ? targets.find((t) => t.type === 'page') : null;
    if (!pageTarget) {
      const created = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
      pageTarget = await created.json();
    }
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error('Could not obtain CDP page target WebSocket URL.');
    }

    this.ws = await openWebSocket(pageTarget.webSocketDebuggerUrl);
    this.ws.onmessage = (ev) => this.#onMessage(ev.data);
    this.ws.onclose = () => {
      for (const [, entry] of this.pending) {
        entry.reject(new Error('CDP WebSocket closed unexpectedly.'));
      }
      this.pending.clear();
    };

    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('DOM.enable');
    await this.send('Network.enable');

    const fetchPatterns = [
      { urlPattern: 'https://fonts.googleapis.com/*' },
      { urlPattern: 'https://fonts.gstatic.com/*' },
      { urlPattern: 'https://images.unsplash.com/*' },
      { urlPattern: 'https://*/*' }
    ];
    if (this.distMode) {
      fetchPatterns.push({ urlPattern: 'http://127.0.0.1:5000/api/*' });
      fetchPatterns.push({ urlPattern: 'http://localhost:5000/api/*' });
    }
    await this.send('Fetch.enable', { patterns: fetchPatterns });

    this.on('Fetch.requestPaused', (params) => this.#handlePausedRequest(params));
    this.on('Runtime.exceptionThrown', (params) => {
      if (this.ignoreErrorsDepth > 0) return;
      const details = params?.exceptionDetails;
      const text = details?.exception?.description || details?.text || 'Uncaught runtime exception';
      this.runtimeErrors.push(text);
    });
    this.on('Runtime.consoleAPICalled', (params) => {
      if (this.ignoreErrorsDepth > 0) return;
      if (params?.type === 'error') {
        const msg = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(msg || 'console.error called');
      }
    });
  }

  async #handlePausedRequest(params) {
    const { requestId, request } = params;
    const urlStr = request?.url || '';
    try {
      if (this.distMode && /^http:\/\/(127\.0\.0\.1|localhost):5000\/api\//i.test(urlStr)) {
        const u = new URL(urlStr);
        const store = typeof this.getFixtureStore === 'function' ? this.getFixtureStore() : null;
        const result = handleApiRequest(store, {
          method: request.method || 'GET',
          pathWithQuery: `${u.pathname}${u.search}`,
          body: request.postData || null,
          headers: request.headers || {}
        });
        const bodyB64 = Buffer.from(JSON.stringify(result.json), 'utf8').toString('base64');
        await this.send('Fetch.fulfillRequest', {
          requestId,
          responseCode: result.status,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json; charset=utf-8' },
            { name: 'Access-Control-Allow-Origin', value: '*' }
          ],
          body: bodyB64
        });
        return;
      }

      if (/fonts\.googleapis\.com/i.test(urlStr)) {
        await this.send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'text/css' }],
          body: Buffer.from('/* mocked font css */', 'utf8').toString('base64')
        });
        return;
      }

      await this.send('Fetch.failRequest', {
        requestId,
        errorReason: 'Aborted'
      });
    } catch {
      // Request may have been cancelled during navigation
    }
  }

  #onMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.id !== undefined) {
      const entry = this.pending.get(msg.id);
      if (entry) {
        this.pending.delete(msg.id);
        if (msg.error) {
          entry.reject(new Error(`CDP ${entry.method} error: ${msg.error.message}`));
        } else {
          entry.resolve(msg.result);
        }
      }
      return;
    }
    if (msg.method) {
      const set = this.listeners.get(msg.method);
      if (set) {
        for (const fn of set) {
          Promise.resolve(fn(msg.params)).catch(() => {});
        }
      }
    }
  }

  on(eventName, fn) {
    if (!this.listeners.has(eventName)) this.listeners.set(eventName, new Set());
    this.listeners.get(eventName).add(fn);
    return () => this.listeners.get(eventName)?.delete(fn);
  }

  send(method, params = {}) {
    if (!this.ws) return Promise.reject(new Error('CDP session not connected'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  resetErrors() {
    this.runtimeErrors = [];
    this.consoleErrors = [];
  }

  getErrors() {
    return {
      runtimeErrors: [...this.runtimeErrors],
      consoleErrors: [...this.consoleErrors]
    };
  }

  async withAllowedConsoleErrors(fn) {
    this.ignoreErrorsDepth += 1;
    try {
      return await fn();
    } finally {
      this.ignoreErrorsDepth = Math.max(0, this.ignoreErrorsDepth - 1);
    }
  }

  async setViewport(width, height, { isMobile = width <= 768 } = {}) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: isMobile ? 2 : 1,
      mobile: isMobile,
      screenWidth: width,
      screenHeight: height
    });
    await this.send('Emulation.setTouchEmulationEnabled', {
      enabled: isMobile,
      maxTouchPoints: isMobile ? 5 : 1
    });
  }

  async clearInitScripts() {
    while (this.initScriptIds.length > 0) {
      const identifier = this.initScriptIds.pop();
      try {
        await this.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
      } catch {
        // ignore
      }
    }
  }

  async addInitScript(source) {
    const res = await this.send('Page.addScriptToEvaluateOnNewDocument', { source });
    if (res?.identifier) this.initScriptIds.push(res.identifier);
    return res?.identifier;
  }

  async seedSession(user, { hash = '' } = {}) {
    await this.clearInitScripts();
    const tokenKey = JSON.stringify(TOKEN_STORAGE_KEY);
    const userKey = JSON.stringify(USER_STORAGE_KEY);
    const serializedUser = user ? JSON.stringify(JSON.stringify(user)) : 'null';
    const tokenVal = user?.token ? JSON.stringify(user.token) : 'null';
    const targetHash = JSON.stringify(hash || '');

    const script = `
      try {
        localStorage.clear();
        sessionStorage.clear();
        if (${tokenVal}) {
          sessionStorage.setItem(${tokenKey}, ${tokenVal});
        }
        if (${serializedUser} !== null) {
          sessionStorage.setItem(${userKey}, ${serializedUser});
        }
        if (${targetHash}) {
          window.location.hash = ${targetHash};
        }
      } catch {}
    `;
    await this.addInitScript(script);
  }

  async navigate(url, { waitSelector = '#root > *', timeoutMs = 15000 } = {}) {
    const loadPromise = new Promise((resolve) => {
      const off = this.on('Page.loadEventFired', () => {
        off();
        resolve();
      });
      setTimeout(() => {
        off();
        resolve();
      }, 6000);
    });

    await this.send('Page.navigate', { url });
    await loadPromise;

    if (waitSelector) {
      await this.waitFor(
        `Boolean(document.querySelector(${JSON.stringify(waitSelector)}))`,
        { timeoutMs, label: `mount selector ${waitSelector}` }
      );
    }
    await this.sleep(250);
  }

  async sleep(ms) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { ${expression} })()`,
      returnByValue: true,
      awaitPromise: true
    });
    if (res?.exceptionDetails) {
      const msg = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'JS evaluation error';
      throw new Error(msg);
    }
    return res?.result?.value;
  }

  async waitFor(predicateExpr, { timeoutMs = 8000, intervalMs = 60, label = 'condition' } = {}) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const ok = await this.evalJs(`return Boolean(${predicateExpr});`);
      if (ok) return true;
      await this.sleep(intervalMs);
    }
    throw new Error(`Timed out after ${timeoutMs}ms waiting for: ${label}`);
  }

  async clickSelector(selector) {
    const res = await this.evalJs(`
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok: false, reason: 'not_found' };
      el.scrollIntoView({ block: 'center', inline: 'center' });
      el.click();
      return { ok: true };
    `);
    if (!res?.ok) throw new Error(`clickSelector failed for "${selector}": ${res?.reason}`);
    await this.sleep(150);
  }

  async clickByText(text, { selector = 'button, a, [role="button"], li', exact = false, scopeSelector = null } = {}) {
    const res = await this.evalJs(`
      const root = ${scopeSelector ? `document.querySelector(${JSON.stringify(scopeSelector)})` : 'document'};
      if (!root) return { ok: false, reason: 'scope_not_found' };
      const target = ${JSON.stringify(text)}.trim().toLowerCase();
      const els = [...root.querySelectorAll(${JSON.stringify(selector)})];
      const visible = els.filter((el) => {
        const st = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      });
      const match = visible.find((el) => {
        const txt = (el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\\s+/g, ' ').trim().toLowerCase();
        return ${exact ? 'txt === target' : 'txt.includes(target)'};
      });
      if (!match) return { ok: false, reason: 'not_found', candidates: visible.slice(0, 12).map((e) => (e.innerText || e.getAttribute('aria-label') || '').trim()) };
      match.scrollIntoView({ block: 'center', inline: 'center' });
      match.click();
      return { ok: true, matchedText: (match.innerText || '').trim() };
    `);
    if (!res?.ok) {
      throw new Error(`clickByText("${text}") failed: ${res?.reason}; visible: ${JSON.stringify(res?.candidates || [])}`);
    }
    await this.sleep(180);
    return res;
  }

  async typeText(selector, value) {
    const res = await this.evalJs(`
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok: false, reason: 'not_found' };
      el.focus();
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      descriptor.set.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    `);
    if (!res?.ok) throw new Error(`typeText failed for "${selector}": ${res?.reason}`);
    await this.sleep(80);
  }

  async selectValue(selector, value) {
    const res = await this.evalJs(`
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { ok: false, reason: 'not_found' };
      const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      descriptor.set.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    `);
    if (!res?.ok) throw new Error(`selectValue failed for "${selector}": ${res?.reason}`);
    await this.sleep(80);
  }

  async getRect(selector) {
    return this.evalJs(`
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
        display: st.display,
        visibility: st.visibility,
        position: st.position,
        color: st.color,
        backgroundColor: st.backgroundColor
      };
    `);
  }

  async checkLayoutInvariants({ checkModal = true } = {}) {
    return this.evalJs(`
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const docScrollW = document.documentElement.scrollWidth;
      const bodyScrollW = document.body ? document.body.scrollWidth : docScrollW;

      const isInsideScrollableBox = (el) => {
        let cur = el.parentElement;
        while (cur && cur !== document.body) {
          if (cur.matches('.jr-preview-sheet-wrap, .table-responsive, .print-document-container, .queue-tab-filters, .queue-view-cards-row, .app-sidebar:not(.mobile-open)')) {
            return true;
          }
          const st = getComputedStyle(cur);
          if ((st.overflowX === 'auto' || st.overflowX === 'scroll') && cur.clientWidth < cur.scrollWidth) {
            return true;
          }
          cur = cur.parentElement;
        }
        return false;
      };

      const clippedControls = [];
      const controls = document.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea, [role="button"]');
      for (const el of controls) {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (el.closest('.app-sidebar:not(.mobile-open)') && vw <= 768) continue;
        if (isInsideScrollableBox(el)) continue;
        if (r.right > vw + 2 || r.left < -2) {
          clippedControls.push({
            tag: el.tagName,
            text: (el.innerText || el.getAttribute('aria-label') || el.name || '').trim().slice(0, 40),
            left: Math.round(r.left),
            right: Math.round(r.right),
            vw
          });
        }
      }

      const brand = document.querySelector('.navbar-brand-section');
      const actions = document.querySelector('.navbar-actions-section');
      let navbarOverlap = false;
      if (brand && actions) {
        const b = brand.getBoundingClientRect();
        const a = actions.getBoundingClientRect();
        const horizOverlap = b.left < a.right - 1 && b.right > a.left + 1;
        const vertOverlap = b.top < a.bottom - 1 && b.bottom > a.top + 1;
        if (horizOverlap && vertOverlap) navbarOverlap = true;
      }

      let modalOverflow = null;
      if (${checkModal}) {
        const modal = document.querySelector('.modal-card');
        if (modal) {
          const mr = modal.getBoundingClientRect();
          if (mr.width > vw + 2 || mr.right > vw + 2 || mr.left < -2 || mr.height > vh + 2) {
            modalOverflow = { left: mr.left, right: mr.right, width: mr.width, height: mr.height, vw, vh };
          }
        }
      }

      return {
        vw,
        vh,
        docScrollW,
        bodyScrollW,
        horizontalOverflow: docScrollW > vw + 1,
        clippedControls: clippedControls.slice(0, 8),
        navbarOverlap,
        modalOverflow
      };
    `);
  }

  async close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.kill('SIGKILL');
      } catch {
        // ignore
      }
    }
    if (this.userDataDir) {
      for (let i = 0; i < 4; i++) {
        try {
          fs.rmSync(this.userDataDir, { recursive: true, force: true });
          break;
        } catch {
          await this.sleep(150);
        }
      }
    }
  }
}

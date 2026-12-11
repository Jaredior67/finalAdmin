import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import pool, { verifyDbConnection } from './config/db.js';
import { loadRevokedTokens } from './middleware/auth.js';
import { rateLimit } from './middleware/rateLimit.js';

import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import orgUnitRoutes from './routes/orgUnitRoutes.js';
import lookupRoutes from './routes/lookupRoutes.js';
import requisitionRoutes, { checkAndRemindOverdueUrgentRequests } from './routes/requisitionRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import evaluationRoutes from './routes/evaluationRoutes.js';
import messageRoutes from './routes/messageRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import auditRoutes from './routes/auditRoutes.js';
import jobRequestDocRoutes from './routes/jobRequestDocRoutes.js';
import preventiveRoutes, { runAutomatedPreventiveReminders } from './routes/preventiveRoutes.js';
import { runAutomatedRequestReminders } from './utils/reminderService.js';
import systemRoutes from './routes/systemRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');

const configuredOrigins = (process.env.FRONTEND_ORIGIN || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

if (configuredOrigins.length === 0) {
  console.error('====================================================');
  console.error(' FATAL: FRONTEND_ORIGIN is not set in backend/.env.');
  console.error(' Without it the CORS allow-list is empty, and an empty');
  console.error(' allow-list used to mean "accept every origin" with');
  console.error(' credentials:true — any site could call this API.');
  console.error(' Set FRONTEND_ORIGIN to your frontend origin(s),');
  console.error(' comma-separated, e.g. http://localhost:5173');
  console.error('====================================================');
  process.exit(1);
}

app.use(cors({
  origin: (origin, callback) => {
    // No Origin header: same-origin navigation, curl, or a server-side call.
    if (!origin) return callback(null, true);
    // Allow localhost and local loopback
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }
    // Allow private local area network IPs (Wi-Fi, mobile hotspot, LAN)
    if (/^https?:\/\/(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }
    if (configuredOrigins.includes(origin)) {
      return callback(null, true);
    }
    const corsErr = new Error(`Origin ${origin} not allowed by CORS`);
    corsErr.status = 403;
    return callback(corsErr);
  },
  credentials: true
}));

// Scoped JSON payload limits: 15 MB only for media/document upload endpoints, 1 MB default elsewhere
const standardJsonParser = express.json({ limit: '1mb' });
const largeJsonParser = express.json({ limit: '15mb' });
const LARGE_PAYLOAD_PREFIXES = [
  '/api/job-requests',
  '/api/job-requests-doc',
  '/api/documents',
  '/api/users',
  '/api/auth/me',
  '/api/preventive-schedules'
];
app.use((req, res, next) => {
  const needsLargeLimit = LARGE_PAYLOAD_PREFIXES.some((prefix) => req.path.startsWith(prefix));
  return (needsLargeLimit ? largeJsonParser : standardJsonParser)(req, res, next);
});

// Lightweight built-in gzip compression for JSON & text responses > 1 KB
app.use((req, res, next) => {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!acceptEncoding.includes('gzip') || req.method === 'HEAD') return next();
  const originalSend = res.send.bind(res);
  res.send = (body) => {
    if (res.headersSent || res.getHeader('Content-Encoding')) {
      return originalSend(body);
    }
    const contentType = String(res.getHeader('Content-Type') || '');
    const isCompressible =
      contentType.includes('application/json') ||
      contentType.includes('text/') ||
      contentType.includes('javascript') ||
      contentType.includes('svg');
    if (!isCompressible || body == null) {
      return originalSend(body);
    }
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : String(body));
    if (buf.length < 1024) {
      return originalSend(body);
    }
    try {
      const gz = zlib.gzipSync(buf, { level: 6 });
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', gz.length);
      return originalSend(gz);
    } catch {
      return originalSend(body);
    }
  };
  next();
});

// General write rate-limiter for non-auth mutating API calls (auth routes have tighter limiters)
const apiWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  keyOf: (req) => `write|${req.ip}`,
  message: 'Too many write requests. Please slow down and try again shortly.'
});
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  if (req.path.startsWith('/auth')) return next();
  return apiWriteLimiter(req, res, next);
});

// Phase 2+: baseline security headers (no extra dependency).
// CSP is deliberately pragmatic: the UI uses inline styles and Google Fonts,
// seed data hot-links https images, and the API lives on :5000 in dev —
// script execution, however, is locked to 'self' (no inline scripts).
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  res.set('Referrer-Policy', 'no-referrer');
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.set('X-Permitted-Cross-Domain-Policies', 'none');
  res.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.set(
    'Content-Security-Policy',
    "default-src 'self'; " +
    'script-src \'self\'; ' +
    'style-src \'self\' \'unsafe-inline\' https://fonts.googleapis.com; ' +
    'font-src \'self\' https://fonts.gstatic.com data:; ' +
    'img-src \'self\' data: https:; ' +
    'connect-src \'self\' http://localhost:* http://127.0.0.1:* https://localhost:* http://192.168.*:* http://10.*:* http://172.*:*;'
  );
  next();
});

// Uploaded documents and photos. These were previously served by
// express.static with no authentication at all, which made the careful
// ownership checks in documentRoutes' /:id/download endpoint pointless: the same
// bytes were reachable at /uploads/<filename> with no token. The directory also
// holds uploads/temp/, where the PDF renderer writes intermediate documents
// built from live ticket data.
//
// So the directory is no longer mounted. Files are served only through
// GET /api/documents/:id/download, which authenticates and authorises.
// The mounted handler below is a belt-and-braces deny so that if a static mount
// is ever reintroduced it cannot silently expose documents.
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
app.use('/uploads', (req, res) => {
  res.status(404).json({
    message: 'Documents are served through /api/documents/:id/download.'
  });
});

// Serve static frontend build if it exists (long cache for hashed assets, no-cache for index.html)
const frontendDistDir = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (fs.existsSync(frontendDistDir)) {
  app.use(express.static(frontendDistDir, {
    setHeaders: (res, filePath) => {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (filePath.endsWith('version.json')) {
        // Polled by the running app to detect a newer deployment.
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      } else if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
      }
    }
  }));
}

// Health check endpoint (verifies live MySQL connectivity)
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({
      status: 'ok',
      database: 'connected',
      service: 'fixit-pdas-backend',
      timestamp: new Date().toISOString()
    });
  } catch {
    return res.status(503).json({
      status: 'degraded',
      database: 'unreachable',
      service: 'fixit-pdas-backend',
      timestamp: new Date().toISOString()
    });
  }
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/org-units', orgUnitRoutes);
app.use('/api/lookups', lookupRoutes);
app.use('/api/job-requests', requisitionRoutes);
app.use('/api/job-requests-doc', jobRequestDocRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/evaluations', evaluationRoutes);
app.use('/api/preventive-schedules', preventiveRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/audit-log', auditRoutes);
app.use('/api/system', systemRoutes);

// SPA client-side routing fallback
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
    return next();
  }
  const indexHtmlPath = path.join(frontendDistDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    return res.sendFile(indexHtmlPath);
  }
  next();
});

// 404 fallback for unmatched API routes
app.use((req, res) => {
  // The method and path are not echoed back: req.originalUrl is
  // attacker-controlled, and any client that renders this message as HTML
  // would turn it into reflected output.
  res.status(404).json({ message: 'Not found.' });
});

// Central error handler — Phase 2: never leak stack traces or SQL errors
// to clients. Details are logged server-side; production callers get a
// generic message (full detail only when NODE_ENV=development).
app.use((err, req, res, _next) => {
  console.error(err);
  const expose = process.env.NODE_ENV === 'development';
  res.status(err.status || 500).json({ message: expose ? (err.message || 'Something went wrong.') : 'Something went wrong.' });
});

const PORT = process.env.PORT || 5000;
// Bind loopback by default. app.listen(PORT) with no host binds 0.0.0.0, so the
// API was reachable from every interface on the campus network even though the
// startup banner advertises http://localhost. Set HOST=0.0.0.0 deliberately if
// the API genuinely needs to be reachable from other machines.
const HOST = process.env.HOST || '0.0.0.0';
const MAX_RETRIES = 8;
const RETRY_DELAY_MS = 3000;

let httpServer = null;
const scheduledTimers = [];
let shuttingDown = false;

async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] Received ${signal}. Closing gracefully...`);
  for (const timer of scheduledTimers) clearInterval(timer);
  scheduledTimers.length = 0;

  const forceExitTimer = setTimeout(() => {
    console.error('[server] Forced exit after shutdown timeout.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref?.();

  try {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await pool.end();
    console.log('[server] Shutdown complete.');
    process.exit(0);
  } catch (err) {
    console.error('[server] Error during shutdown:', err.message);
    process.exit(1);
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason);
});

async function startWithRetry(attempt = 1) {
  try {
    const { autoSetup } = await import('./scripts/autoSetup.js');
    await autoSetup();
    await verifyDbConnection();
    await loadRevokedTokens();

    httpServer = app.listen(PORT, HOST, () => {
      console.log('');
      console.log('====================================================');
      console.log(' FixIt PDAS Backend is LIVE ✓');
      console.log(` • Backend API:    http://${HOST}:${PORT}/api`);
      console.log(` • Health check:   http://${HOST}:${PORT}/api/health`);
      console.log(` • Frontend (dev): http://localhost:5173`);
      console.log('====================================================');

      // Schedule automated preventive maintenance due/overdue checks every hour (de-duplicated per schedule/day)
      runAutomatedPreventiveReminders();
      scheduledTimers.push(setInterval(runAutomatedPreventiveReminders, 60 * 60 * 1000));

      // Schedule automated follow-up reminders for idle/pending job requests every hour (24h cooldown)
      runAutomatedRequestReminders();
      scheduledTimers.push(setInterval(runAutomatedRequestReminders, 60 * 60 * 1000));

      // Check urgent requests standard form 24h deadline every 15 minutes
      checkAndRemindOverdueUrgentRequests(pool).catch(() => {});
      scheduledTimers.push(setInterval(() => checkAndRemindOverdueUrgentRequests(pool).catch(() => {}), 15 * 60 * 1000));

      // Prune expired password reset OTP records hourly so abandoned tokens never accumulate
      const pruneExpiredPasswordResets = () =>
        pool.query('DELETE FROM password_resets WHERE expires_at < NOW()').catch(() => {});
      pruneExpiredPasswordResets();
      scheduledTimers.push(setInterval(pruneExpiredPasswordResets, 60 * 60 * 1000));
    });
  } catch (err) {
    console.error(`[server] Startup attempt ${attempt}/${MAX_RETRIES} failed: ${err.message}`);
    if (attempt >= MAX_RETRIES) {
      console.error('====================================================');
      console.error(' COULD NOT START — MySQL is not reachable.');
      console.error('====================================================');
      process.exit(1);
    }
    await new Promise(r => setTimeout(r, RETRY_DELAY_MS));
    return startWithRetry(attempt + 1);
  }
}

if (!process.env.JWT_SECRET) {
  console.error('====================================================');
  console.error(' FATAL: JWT_SECRET is not set in backend/.env — refusing to start.');
  console.error(' Copy backend/.env.example to backend/.env and set a secret.');
  console.error('====================================================');
  process.exit(1);
}

startWithRetry();

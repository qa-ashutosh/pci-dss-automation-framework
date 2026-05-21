/**
 * Mock Payment Server — Entry Point
 * Serves both the Payment UI (at /) and the REST API (at /api)
 * Toggle SECURE_MODE env var to simulate compliant vs non-compliant behaviour
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import path from 'path';

import authRoutes from './routes/auth';
import paymentRoutes from './routes/payments';
import auditLogRoutes from './routes/audit-logs';
import { resetStore } from './data/store';

const app = express();
const PORT = process.env.PORT || 3000;
const SECURE_MODE = process.env.SECURE_MODE !== 'false';

console.log(`\n🔐 PCI-DSS Mock Server starting in ${SECURE_MODE ? '✅ SECURE' : '⚠️  INSECURE (demo)'} mode\n`);

// ─── Security Headers (PCI Req 6 / Req 2) ────────────────────────────────────
if (SECURE_MODE) {
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        frameSrc: ["'none'"]
      }
    },
    hsts: { maxAge: 31536000, includeSubDomains: true },
    frameguard: { action: 'deny' },
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  }));
} else {
  // Insecure mode — no security headers (test bait)
  app.use((req, res, next) => {
    res.setHeader('X-Powered-By', 'Express/4.19.2'); // PCI violation: leaks server info
    next();
  });
}

// ─── Rate Limiting (PCI Req 6 / Req 8) ───────────────────────────────────────
if (SECURE_MODE) {
  app.use('/api/auth/login', rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 500, // High limit — actual brute-force protection is handled by LOCKOUT_THRESHOLD in auth route
    message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many login attempts' } }
  }));
}

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors({ origin: 'http://localhost:3000' }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('combined'));

// ─── Serve Payment UI ─────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── API Routes ───────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/audit-logs', auditLogRoutes);

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    secureMode: SECURE_MODE,
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// ─── Test utility: reset store (test env only) ─────────────────────────────────
app.post('/api/test/reset', (req, res) => {
  if (process.env.NODE_ENV !== 'test' && process.env.ALLOW_RESET !== 'true') {
    return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not allowed in production' } });
  }
  resetStore();
  return res.json({ success: true, data: { message: 'Store reset' } });
});

// ─── 404 Handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` }
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`  🌐 Payment UI  → http://localhost:${PORT}`);
    console.log(`  🔌 API Base    → http://localhost:${PORT}/api`);
    console.log(`  ❤️  Health     → http://localhost:${PORT}/api/health\n`);
  });
}

export default app;
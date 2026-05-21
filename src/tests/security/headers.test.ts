/**
 * Security Headers & Configuration Tests
 * PCI-DSS Req 2 & 6 — Secure configurations and system hardening
 *
 * Covers:
 *  2.2.1 — System configuration standards / no server version leakage
 *  6.4.2 — Security headers must be present
 *
 * DEMO BEHAVIOUR:
 *  npm run demo:pass (SECURE_MODE=true)  → All tests PASS  ✅
 *  npm run demo:fail (SECURE_MODE=false) → Header tests FAIL ❌ — intentional, shows PCI violations
 */

import request from 'supertest';
import app from '../../../mock-server/index';
import { users } from '../../fixtures/users';

describe('🛡️ PCI-DSS Req 2 & 6 — Security Headers & Configuration', () => {

  // ─── Required security headers ────────────────────────────────────────────
  // PASS in secure mode, FAIL in insecure mode (intentional — demonstrates violation)
  describe('Required security headers — PCI Req 6.4.2', () => {

    it('[REQ-6.4.2] response must include Strict-Transport-Security (HSTS)', async () => {
      const res = await request(app).get('/api/health');
      expect(res.headers['strict-transport-security']).toBeDefined();
      expect(res.headers['strict-transport-security']).toContain('max-age');
    });

    it('[REQ-6.4.2] response must include X-Content-Type-Options: nosniff', async () => {
      const res = await request(app).get('/api/health');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    });

    it('[REQ-6.4.2] response must include X-Frame-Options to prevent clickjacking', async () => {
      const res = await request(app).get('/api/health');
      expect(res.headers['x-frame-options']).toBeDefined();
      expect(res.headers['x-frame-options'].toUpperCase()).toMatch(/DENY|SAMEORIGIN/);
    });

    it('[REQ-6.4.2] response must include Content-Security-Policy', async () => {
      const res = await request(app).get('/');
      expect(res.headers['content-security-policy']).toBeDefined();
    });

    it('[REQ-2.2.1] server must NOT leak version info in X-Powered-By header', async () => {
      const res = await request(app).get('/api/health');
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('[REQ-6.4.2] referrer policy must be set', async () => {
      const res = await request(app).get('/api/health');
      expect(res.headers['referrer-policy']).toBeDefined();
    });

    it('[REQ-6.4.2] X-DNS-Prefetch-Control must be present', async () => {
      const res = await request(app).get('/api/health');
      expect(res.headers['x-dns-prefetch-control']).toBeDefined();
    });
  });

  // ─── Error response hardening (passes in both modes) ──────────────────────
  describe('Error response hardening', () => {

    it('[REQ-6.2] 404 response must not expose stack traces or internal paths', async () => {
      const res = await request(app).get('/api/nonexistent-route');
      expect(res.status).toBe(404);
      const body = JSON.stringify(res.body);
      expect(body).not.toMatch(/at\s+\w+\s+\(/);
      expect(body).not.toMatch(/node_modules/);
      expect(body).not.toMatch(/\/home\//);
    });

    it('[REQ-6.2] 401 error must use generic message to prevent user enumeration', async () => {
      const res1 = await request(app)
        .post('/api/auth/login')
        .send({ username: 'nonexistent@test.com', password: 'wrong' });

      const res2 = await request(app)
        .post('/api/auth/login')
        .send({ username: users.merchant.username, password: 'wrong' });

      expect(res1.body.error.code).toBe(res2.body.error.code);
    });
  });

  // ─── CORS (passes in both modes) ──────────────────────────────────────────
  describe('CORS policy', () => {

    it('[REQ-6.4] CORS must not allow arbitrary external origins', async () => {
      const res = await request(app)
        .options('/api/payments')
        .set('Origin', 'https://evil-attacker.com')
        .set('Access-Control-Request-Method', 'POST');

      const allowOrigin = res.headers['access-control-allow-origin'];
      expect(allowOrigin).not.toBe('*');
      expect(allowOrigin).not.toBe('https://evil-attacker.com');
    });
  });

  // ─── Health endpoint (passes in both modes) ───────────────────────────────
  describe('Health endpoint safety', () => {

    it('[REQ-2.2.1] health check must not expose internal config or secrets', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      const body = JSON.stringify(res.body);
      expect(body).not.toContain('JWT_SECRET');
      expect(body).not.toContain('password');
      expect(body).not.toContain('secret');
    });
  });

});
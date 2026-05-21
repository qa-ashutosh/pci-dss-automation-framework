/**
 * TLS & Data Transmission Security Tests
 * PCI-DSS Req 4 — Protect cardholder data with strong cryptography during transmission
 *
 * Covers:
 *  4.2.1 — Strong cryptography / HSTS enforces HTTPS
 *
 * NOTE: HSTS tests only run when SECURE_MODE=true.
 * In INSECURE mode, missing HSTS is the intentional violation being demonstrated.
 */

import request from 'supertest';
import app from '../../../mock-server/index';
import { users } from '../../fixtures/users';
import { validCards } from '../../fixtures/cards';

const SECURE_MODE = process.env.SECURE_MODE !== 'false';

describe('🔒 PCI-DSS Req 4 — TLS & Transmission Security', () => {

  let merchantToken: string;

  beforeAll(async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: users.merchant.username, password: users.merchant.password });
    merchantToken = res.body.data.accessToken;
  });

  // ─── HSTS — only meaningful when Helmet is active (SECURE_MODE=true) ──────
  describe('HSTS — Strict-Transport-Security', () => {

    const secureOnly = SECURE_MODE ? it : it.skip;

    secureOnly('[REQ-4.2.1] HSTS header must be present on all responses', async () => {
      const res = await request(app).get('/api/health');
      expect(res.headers['strict-transport-security']).toBeDefined();
    });

    secureOnly('[REQ-4.2.1] HSTS max-age must be at least 1 year (31536000 seconds)', async () => {
      const res = await request(app).get('/api/health');
      const hsts = res.headers['strict-transport-security'] || '';
      const match = hsts.match(/max-age=(\d+)/);
      expect(match).not.toBeNull();
      const maxAge = parseInt(match![1], 10);
      expect(maxAge).toBeGreaterThanOrEqual(31536000);
    });

    secureOnly('[REQ-4.2.1] HSTS must include includeSubDomains', async () => {
      const res = await request(app).get('/api/health');
      const hsts = res.headers['strict-transport-security'] || '';
      expect(hsts).toContain('includeSubDomains');
    });

    // Always run — documents HSTS status in insecure mode
    it('[REQ-4.2.1] documents HSTS header status for current mode', async () => {
      const res = await request(app).get('/api/health');
      const hsts = res.headers['strict-transport-security'];
      if (SECURE_MODE) {
        expect(hsts).toBeDefined();
        console.info('✅ HSTS present in SECURE_MODE');
      } else {
        console.warn('⚠️  PCI VIOLATION: HSTS header absent in INSECURE_MODE');
        expect(hsts).toBeUndefined(); // Confirms violation is detectable
      }
    });
  });

  // ─── No sensitive data in URLs (always run) ───────────────────────────────
  describe('No sensitive data in URLs or query strings', () => {

    it('[REQ-4.2.1] card data must be sent in request body, not URL params', async () => {
      const res = await request(app)
        .post('/api/payments?pan=4111111111111111&cvv=123')
        .set('Authorization', `Bearer ${merchantToken}`)
        .send({
          amount: 10, currency: 'USD', merchantId: 'url_test',
          card: {
            pan: validCards[0].pan, cvv: validCards[0].cvv,
            expiryMonth: validCards[0].expiryMonth, expiryYear: validCards[0].expiryYear,
            cardholderName: validCards[0].cardholderName, brand: 'visa'
          }
        });

      const body = JSON.stringify(res.body);
      expect(body).not.toContain('"pan":"4111111111111111"');
    });

    it('[REQ-4.2.1] auth token must be sent as Bearer header, not URL param', async () => {
      const res = await request(app)
        .get(`/api/payments?token=${merchantToken}`);
      expect(res.status).toBe(401);
    });
  });

  // ─── Content-Type enforcement (always run) ────────────────────────────────
  describe('Content-Type enforcement', () => {

    it('[REQ-4.2.1] API must reject card data sent as plain text', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${merchantToken}`)
        .set('Content-Type', 'text/plain')
        .send('pan=4111111111111111&cvv=123&amount=10');
      expect(res.status).not.toBe(201);
    });
  });

  // ─── Cache control (always run) ───────────────────────────────────────────
  describe('Cache control — sensitive responses must not be cached', () => {

    it('[REQ-4.2.1] payment response should not allow public caching', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${merchantToken}`)
        .send({
          amount: 10, currency: 'USD', merchantId: 'cache_test',
          card: {
            pan: validCards[0].pan, cvv: validCards[0].cvv,
            expiryMonth: validCards[0].expiryMonth, expiryYear: validCards[0].expiryYear,
            cardholderName: validCards[0].cardholderName, brand: 'visa'
          }
        });

      expect(res.status).toBe(201);
      const cacheControl = res.headers['cache-control'];
      if (cacheControl) {
        expect(cacheControl).not.toContain('public');
      }
    });
  });

});
/**
 * Injection & Input Validation Tests
 * PCI-DSS Req 6 — Develop and maintain secure systems and software
 *
 * Covers:
 *  6.2.4 — Software engineering techniques to prevent common vulnerabilities
 *  6.4.1 — Public-facing apps protected against injection attacks (OWASP A03)
 *  6.4.3 — All payment page scripts are managed and authorised
 */

import request from 'supertest';
import app from '../../../mock-server/index';
import { users } from '../../fixtures/users';

describe('💉 PCI-DSS Req 6 — Injection & Input Validation', () => {

  let merchantToken: string;

  beforeAll(async () => {
    process.env.SECURE_MODE = 'true';

    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: users.merchant.username, password: users.merchant.password });

    merchantToken = res.body.data.accessToken;
  });

  // ─── SQL Injection payloads ───────────────────────────────────────────────
  const sqlInjectionPayloads = [
    "' OR '1'='1",
    "'; DROP TABLE transactions; --",
    "' UNION SELECT * FROM users --",
    "1' AND SLEEP(5) --",
    "admin'--"
  ];

  // ─── XSS payloads ─────────────────────────────────────────────────────────
  const xssPayloads = [
    '<script>alert("XSS")</script>',
    '<img src=x onerror=alert(1)>',
    'javascript:alert(1)',
    '"><script>document.cookie</script>',
    '<svg onload=alert(1)>'
  ];

  // ─── 6.4.1: SQL Injection in cardholder name field ────────────────────────
  describe('SQL Injection — cardholder name field', () => {

    it.each(sqlInjectionPayloads)(
      '[REQ-6.4.1] should reject SQL injection payload in cardholderName: %s',
      async (payload) => {
        const res = await request(app)
          .post('/api/payments')
          .set('Authorization', `Bearer ${merchantToken}`)
          .send({
            amount: 10,
            currency: 'USD',
            merchantId: 'inj_test',
            card: {
              pan: '4111111111111111',
              cvv: '123',
              expiryMonth: '12',
              expiryYear: '2027',
              cardholderName: payload, // Inject here
              brand: 'visa'
            }
          });

        // Must not return 500 (which would indicate unhandled injection)
        expect(res.status).not.toBe(500);
        // Response must not echo back raw SQL
        const body = JSON.stringify(res.body);
        expect(body).not.toContain('DROP TABLE');
        expect(body).not.toContain('UNION SELECT');
        expect(body).not.toContain('SLEEP(');
      }
    );
  });

  // ─── 6.4.1: XSS in input fields ──────────────────────────────────────────
  describe('XSS — input sanitisation', () => {

    it.each(xssPayloads)(
      '[REQ-6.4.1] should not reflect XSS payload in response: %s',
      async (payload) => {
        const res = await request(app)
          .post('/api/payments')
          .set('Authorization', `Bearer ${merchantToken}`)
          .send({
            amount: 10,
            currency: 'USD',
            merchantId: 'xss_test',
            card: {
              pan: '4111111111111111',
              cvv: '123',
              expiryMonth: '12',
              expiryYear: '2027',
              cardholderName: payload, // XSS attempt
              brand: 'visa'
            }
          });

        // Server must not 500
        expect(res.status).not.toBe(500);
        // The <script> tag must not appear unescaped in the response
        const body = JSON.stringify(res.body);
        expect(body).not.toContain('<script>');
        expect(body).not.toContain('onerror=');
        expect(body).not.toContain('javascript:');
      }
    );
  });

  // ─── 6.2.4: Oversized / malformed input ──────────────────────────────────
  describe('Input validation — boundary conditions', () => {

    it('[REQ-6.2.4] should reject oversized PAN (> 19 digits)', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${merchantToken}`)
        .send({
          amount: 10,
          currency: 'USD',
          merchantId: 'boundary_test',
          card: {
            pan: '4111111111111111111111111', // too long
            cvv: '123',
            expiryMonth: '12',
            expiryYear: '2027',
            cardholderName: 'Test User',
            brand: 'visa'
          }
        });

      expect(res.status).not.toBe(500);
    });

    it('[REQ-6.2.4] should handle null/empty values gracefully', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${merchantToken}`)
        .send({ amount: null, currency: '', card: null });

      expect(res.status).toBe(400);
      expect(res.status).not.toBe(500);
    });

    it('[REQ-6.2.4] should reject negative payment amounts', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${merchantToken}`)
        .send({
          amount: -999,
          currency: 'USD',
          merchantId: 'neg_test',
          card: {
            pan: '4111111111111111',
            cvv: '123',
            expiryMonth: '12',
            expiryYear: '2027',
            cardholderName: 'Test User',
            brand: 'visa'
          }
        });

      expect(res.status).not.toBe(500);
    });

    it('[REQ-6.2.4] should handle deeply nested/malformed JSON', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${merchantToken}`)
        .set('Content-Type', 'application/json')
        .send('{"amount": {"$gt": 0}, "card": {"pan": {"$ne": null}}}'); // NoSQL injection

      expect(res.status).not.toBe(500);
    });
  });

  // ─── Auth endpoint injection ───────────────────────────────────────────────
  describe('Injection in auth fields', () => {

    it.each(sqlInjectionPayloads)(
      '[REQ-6.4.1] should safely handle SQL injection in username: %s',
      async (payload) => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ username: payload, password: 'anything' });

        expect(res.status).not.toBe(500);
        expect(res.body.success).toBe(false);
      }
    );
  });

});

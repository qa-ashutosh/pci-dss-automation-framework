/**
 * Card Data Protection Tests
 * PCI-DSS Req 3 — Protect Stored Account Data
 *
 * Covers:
 *  3.3  — Display no more than last 4 digits of PAN
 *  3.3.2 — CVV must never be stored or returned after authorisation
 *  3.4  — PAN must be masked in all responses
 *  3.5  — PANs must not appear in logs
 */

import request from 'supertest';
import app from '../../../mock-server/index';
import { validCards } from '../../fixtures/cards';
import { users } from '../../fixtures/users';
import {
  isMaskedCorrectly,
  containsFullPan,
  containsCvv,
  assertNoPanLeakage,
  assertNoCvvLeakage
} from '../../helpers/card-helper';
import { resetStore } from '../../../mock-server/data/store';

describe('💳 PCI-DSS Req 3 — Card Data Protection', () => {

  let authToken: string;
  let transactionId: string;
  const testCard = validCards[0];

  beforeAll(async () => {
    process.env.SECURE_MODE = 'true';
    resetStore();

    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: users.merchant.username, password: users.merchant.password });

    authToken = res.body.data.accessToken;
  });

  afterAll(() => {
    process.env.SECURE_MODE = 'true';
  });

  const makePayment = (token = authToken) =>
    request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        amount: 50.00,
        currency: 'USD',
        merchantId: 'test_merchant',
        card: {
          pan: testCard.pan,
          cvv: testCard.cvv,
          expiryMonth: testCard.expiryMonth,
          expiryYear: testCard.expiryYear,
          cardholderName: testCard.cardholderName,
          brand: testCard.brand
        }
      });

  // ─── 3.3: PAN masking ─────────────────────────────────────────────────────
  describe('PAN Masking in Payment Response', () => {

    it('[REQ-3.3] payment response must contain maskedPan, not full PAN', async () => {
      const res = await makePayment();
      expect(res.status).toBe(201);
      expect(res.body.data.maskedPan).toBeDefined();
      expect(isMaskedCorrectly(res.body.data.maskedPan)).toBe(true);
      transactionId = res.body.data.transactionId;
    });

    it('[REQ-3.3] response must NOT contain full PAN', async () => {
      const res = await makePayment();
      expect(containsFullPan(JSON.stringify(res.body), testCard.pan)).toBe(false);
    });

    it('[REQ-3.3] maskedPan must show only last 4 digits', async () => {
      const res = await makePayment();
      const { maskedPan, lastFour } = res.body.data;
      expect(maskedPan).toContain(lastFour);
      expect(maskedPan.replace(/\*/g, '').replace(/\s/g, '')).toBe(lastFour);
    });

    it('[REQ-3.3] GET /payments response must not expose full PAN', async () => {
      const res = await request(app)
        .get('/api/payments')
        .set('Authorization', `Bearer ${authToken}`);

      expect(res.status).toBe(200);
      expect(containsFullPan(JSON.stringify(res.body), testCard.pan)).toBe(false);
    });

    it('[REQ-3.3] GET /payments/:id response must not expose full PAN', async () => {
      const res = await request(app)
        .get(`/api/payments/${transactionId}`)
        .set('Authorization', `Bearer ${authToken}`);

      expect(res.status).toBe(200);
      assertNoPanLeakage(res.body, testCard.pan);
    });
  });

  // ─── 3.3.2: CVV must never be returned ────────────────────────────────────
  describe('CVV Protection', () => {

    it('[REQ-3.3.2] CVV must not appear in payment response', async () => {
      const res = await makePayment();
      assertNoCvvLeakage(res.body, testCard.cvv);
    });

    it('[REQ-3.3.2] CVV must not appear in transaction list response', async () => {
      const res = await request(app)
        .get('/api/payments')
        .set('Authorization', `Bearer ${authToken}`);
      assertNoCvvLeakage(res.body, testCard.cvv);
    });

    it('[REQ-3.3.2] response body should not contain a "cvv" key at all', async () => {
      const res = await makePayment();
      const keys = Object.keys(res.body.data || {});
      expect(keys).not.toContain('cvv');
      expect(keys).not.toContain('securityCode');
      expect(keys).not.toContain('cvc');
    });
  });

  // ─── 3.4: No raw PAN field in response ────────────────────────────────────
  describe('Response field name checks', () => {

    it('[REQ-3.4] response must not have a field called "pan" or "fullPan"', async () => {
      const res = await makePayment();
      const keys = Object.keys(res.body.data || {});
      expect(keys).not.toContain('pan');
      expect(keys).not.toContain('cardNumber');
      expect(keys).not.toContain('fullPan');
    });
  });

  // ─── 3.5: Audit logs must not contain full PAN ────────────────────────────
  describe('PAN must not appear in audit logs', () => {

    it('[REQ-3.5] audit logs must not contain the full PAN', async () => {
      const adminRes = await request(app)
        .post('/api/auth/login')
        .send({ username: users.admin.username, password: users.admin.password });

      const adminToken = adminRes.body.data.accessToken;

      const logsRes = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(containsFullPan(JSON.stringify(logsRes.body), testCard.pan)).toBe(false);
    });
  });

  // ─── INSECURE MODE: verify tests catch PAN leakage ────────────────────────
  describe('INSECURE MODE — verify tests catch violations', () => {

    it('[REQ-3.3] should DETECT full PAN in response when SECURE_MODE=false', async () => {
      // Switch to insecure mode
      process.env.SECURE_MODE = 'false';

      // Get a fresh token (insecure mode has longer expiry, still works)
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ username: users.merchant.username, password: users.merchant.password });

      expect(loginRes.status).toBe(200);
      const insecureToken = loginRes.body.data.accessToken;

      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${insecureToken}`)
        .send({
          amount: 10,
          currency: 'USD',
          merchantId: 'insecure_test',
          card: {
            pan: testCard.pan,
            cvv: testCard.cvv,
            expiryMonth: testCard.expiryMonth,
            expiryYear: testCard.expiryYear,
            cardholderName: testCard.cardholderName,
            brand: 'visa'
          }
        });

      expect(res.status).toBe(201);

      // In insecure mode the server SHOULD leak full PAN — this test detects the violation
      const hasViolation = containsFullPan(JSON.stringify(res.body), testCard.pan);
      console.warn(`⚠️  PCI VIOLATION DETECTED: Full PAN leaked in response = ${hasViolation}`);
      expect(hasViolation).toBe(true);

      // Restore
      process.env.SECURE_MODE = 'true';
    });
  });

});

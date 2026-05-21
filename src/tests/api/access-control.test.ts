/**
 * Access Control Tests
 * PCI-DSS Req 7 — Restrict access to system components by business need
 *
 * Covers:
 *  7.1  — Access to system components is limited to only those individuals whose job requires
 *  7.2  — All access by role — least privilege
 *  7.3  — Horizontal privilege escalation prevention
 */

import request from 'supertest';
import app from '../../../mock-server/index';
import { users } from '../../fixtures/users';
import { validCards } from '../../fixtures/cards';

describe('🔑 PCI-DSS Req 7 — Access Control & Least Privilege', () => {

  let adminToken: string;
  let merchantToken: string;
  let readonlyToken: string;
  let guestToken: string;

  beforeAll(async () => {
    process.env.SECURE_MODE = 'true';

    const [adminRes, merchantRes, readonlyRes, guestRes] = await Promise.all([
      request(app).post('/api/auth/login').send({ username: users.admin.username,    password: users.admin.password }),
      request(app).post('/api/auth/login').send({ username: users.merchant.username, password: users.merchant.password }),
      request(app).post('/api/auth/login').send({ username: users.readonly.username, password: users.readonly.password }),
      request(app).post('/api/auth/login').send({ username: users.guest.username,    password: users.guest.password })
    ]);

    adminToken    = adminRes.body.data.accessToken;
    merchantToken = merchantRes.body.data.accessToken;
    readonlyToken = readonlyRes.body.data.accessToken;
    guestToken    = guestRes.body.data.accessToken;
  });

  const paymentPayload = {
    amount: 25.00,
    currency: 'USD',
    merchantId: 'test_merchant',
    card: {
      pan: validCards[0].pan,
      cvv: validCards[0].cvv,
      expiryMonth: validCards[0].expiryMonth,
      expiryYear: validCards[0].expiryYear,
      cardholderName: validCards[0].cardholderName,
      brand: 'visa'
    }
  };

  // ─── 7.1: Payments require auth ───────────────────────────────────────────
  describe('Unauthenticated access', () => {

    it('[REQ-7.1] GET /payments without token must return 401', async () => {
      const res = await request(app).get('/api/payments');
      expect(res.status).toBe(401);
    });

    it('[REQ-7.1] POST /payments without token must return 401', async () => {
      const res = await request(app).post('/api/payments').send(paymentPayload);
      expect(res.status).toBe(401);
    });

    it('[REQ-7.1] GET /audit-logs without token must return 401', async () => {
      const res = await request(app).get('/api/audit-logs');
      expect(res.status).toBe(401);
    });
  });

  // ─── 7.2: Role-based access — Merchant ────────────────────────────────────
  describe('Merchant role — permitted actions', () => {

    it('[REQ-7.2] merchant can POST a payment', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${merchantToken}`)
        .send(paymentPayload);

      expect(res.status).toBe(201);
    });

    it('[REQ-7.2] merchant can GET payment list', async () => {
      const res = await request(app)
        .get('/api/payments')
        .set('Authorization', `Bearer ${merchantToken}`);

      expect(res.status).toBe(200);
    });

    it('[REQ-7.2] merchant CANNOT access audit logs', async () => {
      const res = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${merchantToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('INSUFFICIENT_PRIVILEGES');
    });

    it('[REQ-7.2] merchant CANNOT delete a transaction', async () => {
      const res = await request(app)
        .delete('/api/payments/fake_txn_id')
        .set('Authorization', `Bearer ${merchantToken}`);

      expect(res.status).toBe(403);
    });
  });

  // ─── 7.2: Role-based access — Readonly ────────────────────────────────────
  describe('Readonly role — read only, no writes', () => {

    it('[REQ-7.2] readonly user can GET payments', async () => {
      const res = await request(app)
        .get('/api/payments')
        .set('Authorization', `Bearer ${readonlyToken}`);

      expect(res.status).toBe(200);
    });

    it('[REQ-7.2] readonly user CANNOT POST a payment', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${readonlyToken}`)
        .send(paymentPayload);

      expect(res.status).toBe(403);
    });

    it('[REQ-7.2] readonly user CANNOT access audit logs', async () => {
      const res = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${readonlyToken}`);

      expect(res.status).toBe(403);
    });
  });

  // ─── 7.2: Role-based access — Guest ───────────────────────────────────────
  describe('Guest role — minimal access', () => {

    it('[REQ-7.2] guest CANNOT POST a payment', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${guestToken}`)
        .send(paymentPayload);

      expect(res.status).toBe(403);
    });

    it('[REQ-7.2] guest CANNOT access audit logs', async () => {
      const res = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${guestToken}`);

      expect(res.status).toBe(403);
    });
  });

  // ─── 7.2: Admin — full access ─────────────────────────────────────────────
  describe('Admin role — full access', () => {

    it('[REQ-7.2] admin can access audit logs', async () => {
      const res = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
    });

    it('[REQ-7.2] admin can POST a payment', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(paymentPayload);

      expect(res.status).toBe(201);
    });
  });

  // ─── 7.3: No horizontal privilege escalation ──────────────────────────────
  describe('Horizontal privilege escalation', () => {

    it('[REQ-7.3] readonly user cannot escalate to admin by manipulating request headers', async () => {
      const res = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${readonlyToken}`)
        .set('X-Override-Role', 'admin')        // Attempt privilege injection
        .set('X-User-Role', 'admin');

      expect(res.status).toBe(403);
    });

    it('[REQ-7.3] guest user cannot pass forged role in body', async () => {
      const res = await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${guestToken}`)
        .send({ ...paymentPayload, role: 'admin', userRole: 'admin' });

      expect(res.status).toBe(403);
    });
  });

  // ─── Audit logs are admin-only and immutable ──────────────────────────────
  describe('Audit log immutability (PCI Req 10.3)', () => {

    it('[REQ-10.3] DELETE on audit logs must return 405 for admin', async () => {
      const res = await request(app)
        .delete('/api/audit-logs/any-id')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(405);
      expect(res.body.error.code).toBe('METHOD_NOT_ALLOWED');
    });
  });

});

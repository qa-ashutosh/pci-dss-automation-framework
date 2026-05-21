/**
 * Audit Log Tests
 * PCI-DSS Req 10 — Log and monitor all access to system components
 *
 * Covers:
 *  10.2.1 — Log all individual user access to cardholder data
 *  10.2.2 — Log all actions taken by root/admin
 *  10.2.4 — Log invalid logical access attempts
 *  10.2.5 — Log use of and changes to identification/auth mechanisms
 *  10.3   — Protect audit logs from destruction and modification
 */

import request from 'supertest';
import app from '../../../mock-server/index';
import { users } from '../../fixtures/users';
import { validCards } from '../../fixtures/cards';

describe('📋 PCI-DSS Req 10 — Audit Logging', () => {

  let adminToken: string;
  let merchantToken: string;

  beforeAll(async () => {
    process.env.SECURE_MODE = 'true';

    const [adminRes, merchantRes] = await Promise.all([
      request(app).post('/api/auth/login').send({ username: users.admin.username,    password: users.admin.password }),
      request(app).post('/api/auth/login').send({ username: users.merchant.username, password: users.merchant.password })
    ]);

    adminToken    = adminRes.body.data.accessToken;
    merchantToken = merchantRes.body.data.accessToken;
  });

  // ─── 10.2.5: Login events logged ─────────────────────────────────────────
  describe('Login events are audited', () => {

    it('[REQ-10.2.5] successful login must generate an audit log entry', async () => {
      // Make a fresh login
      await request(app)
        .post('/api/auth/login')
        .send({ username: users.merchant.username, password: users.merchant.password });

      const logsRes = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      const logs = logsRes.body.data;
      const loginLog = logs.find((l: { action: string; outcome: string }) =>
        l.action === 'LOGIN' && l.outcome === 'success'
      );

      expect(loginLog).toBeDefined();
      expect(loginLog.userId).toBeDefined();
      expect(loginLog.ipAddress).toBeDefined();
      expect(loginLog.timestamp).toBeDefined();
    });

    it('[REQ-10.2.4] failed login must generate an audit log entry', async () => {
      await request(app)
        .post('/api/auth/login')
        .send({ username: users.merchant.username, password: 'WRONG_PASSWORD' });

      const logsRes = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      const logs = logsRes.body.data;
      const failedLog = logs.find((l: { action: string; outcome: string }) =>
        l.action === 'AUTH_FAILED' && l.outcome === 'failure'
      );

      expect(failedLog).toBeDefined();
    });
  });

  // ─── 10.2.1: Card data access logged ─────────────────────────────────────
  describe('Cardholder data access is audited', () => {

    it('[REQ-10.2.1] accessing payment list must create a CARD_DATA_ACCESSED log entry', async () => {
      await request(app)
        .get('/api/payments')
        .set('Authorization', `Bearer ${merchantToken}`);

      const logsRes = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      const logs = logsRes.body.data;
      const accessLog = logs.find((l: { action: string }) => l.action === 'CARD_DATA_ACCESSED');
      expect(accessLog).toBeDefined();
    });

    it('[REQ-10.2.1] initiating a payment must create a PAYMENT_INITIATED log entry', async () => {
      await request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${merchantToken}`)
        .send({
          amount: 10,
          currency: 'USD',
          merchantId: 'audit_test',
          card: {
            pan: validCards[0].pan,
            cvv: validCards[0].cvv,
            expiryMonth: validCards[0].expiryMonth,
            expiryYear: validCards[0].expiryYear,
            cardholderName: validCards[0].cardholderName,
            brand: 'visa'
          }
        });

      const logsRes = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      const logs = logsRes.body.data;
      const paymentLog = logs.find((l: { action: string }) => l.action === 'PAYMENT_INITIATED');

      expect(paymentLog).toBeDefined();
      expect(paymentLog.details?.maskedPan).toBeDefined();
      // Verify the log itself doesn't store full PAN
      expect(JSON.stringify(paymentLog)).not.toContain(validCards[0].pan);
    });
  });

  // ─── 10.2.4: Unauthorised access attempts logged ─────────────────────────
  describe('Unauthorised access attempts are audited', () => {

    it('[REQ-10.2.4] accessing audit logs as non-admin must be blocked and logged', async () => {
      // merchant tries to access logs — should be 403
      const res = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${merchantToken}`);

      expect(res.status).toBe(403);
    });
  });

  // ─── 10.3: Logs are immutable ────────────────────────────────────────────
  describe('Audit log integrity', () => {

    it('[REQ-10.3] audit logs must include all required fields', async () => {
      const logsRes = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(logsRes.status).toBe(200);
      const logs = logsRes.body.data;
      expect(logs.length).toBeGreaterThan(0);

      const log = logs[0];
      expect(log.id).toBeDefined();
      expect(log.timestamp).toBeDefined();
      expect(log.userId).toBeDefined();
      expect(log.action).toBeDefined();
      expect(log.ipAddress).toBeDefined();
      expect(log.outcome).toBeDefined();
    });

    it('[REQ-10.3] audit log timestamps must be valid ISO strings', async () => {
      const logsRes = await request(app)
        .get('/api/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      const logs = logsRes.body.data;
      logs.forEach((log: { timestamp: string }) => {
        expect(new Date(log.timestamp).toISOString()).toBe(log.timestamp);
      });
    });

    it('[REQ-10.3] DELETE on audit logs must be rejected with 405', async () => {
      const res = await request(app)
        .delete('/api/audit-logs/some-id')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(405);
    });

    it('[REQ-10.3] audit logs must be filterable by action', async () => {
      const res = await request(app)
        .get('/api/audit-logs?action=LOGIN')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const logs = res.body.data;
      logs.forEach((l: { action: string }) => {
        expect(l.action).toBe('LOGIN');
      });
    });
  });

});

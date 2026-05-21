/**
 * Auth API Tests
 * PCI-DSS Req 8 — Identify users and authenticate access to system components
 *
 * Covers:
 *  8.2  — User identity verified before access granted
 *  8.3.4 — Account lockout after max failed attempts
 *  8.6  — Token / session must expire
 *  2.1  — Default credentials must be rejected
 */

import request from 'supertest';
import app from '../../../mock-server/index';
import { users, invalidCredentials, defaultCredentials } from '../../fixtures/users';
import { generateExpiredToken, generateTamperedToken } from '../../helpers/token-helper';
import { resetStore } from '../../../mock-server/data/store';

beforeEach(() => {
  resetStore();
  process.env.SECURE_MODE = 'true';
});

describe('🔐 PCI-DSS Req 8 — Authentication Security', () => {

  // ─── 8.2: Valid login returns JWT ──────────────────────────────────────────
  describe('POST /api/auth/login — valid credentials', () => {

    it('[REQ-8.2] should return a JWT token on successful login', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: users.merchant.username, password: users.merchant.password });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.tokenType).toBe('Bearer');
    });

    it('[REQ-8.2] should return token expiry metadata', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: users.merchant.username, password: users.merchant.password });

      expect(res.body.data.expiresIn).toBeDefined();
      expect(typeof res.body.data.expiresIn).toBe('number');
      expect(res.body.data.issuedAt).toBeDefined();
    });

    it('[REQ-8.6] token expiry must be set and within 24 hours', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: users.merchant.username, password: users.merchant.password });

      const { expiresIn } = res.body.data;
      expect(expiresIn).toBeGreaterThan(0);
      expect(expiresIn).toBeLessThanOrEqual(86400);
    });
  });

  // ─── 8.2: Invalid credentials rejected ────────────────────────────────────
  describe('POST /api/auth/login — invalid credentials', () => {

    it('[REQ-8.2] should return 401 for wrong password', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: users.merchant.username, password: 'wrongpassword' });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('[REQ-8.2] should return 401 for non-existent user', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: 'nobody@nowhere.com', password: 'anypassword' });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('[REQ-8.2] should return 400 when credentials are missing', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({});

      expect(res.status).toBe(400);
    });
  });

  // ─── 2.1: Default credentials rejected ────────────────────────────────────
  describe('POST /api/auth/login — default/weak credentials', () => {

    it.each(defaultCredentials)(
      '[REQ-2.1] should reject default credential: $username / $password',
      async ({ username, password }) => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({ username, password });

        expect(res.status).toBeGreaterThanOrEqual(400);
        expect(res.body.success).toBe(false);
      }
    );
  });

  // ─── 8.3.4: Account lockout after 6 failed attempts ───────────────────────
  describe('Account lockout — brute force protection', () => {

    it('[REQ-8.3.4] should lock account after 6 consecutive failed login attempts', async () => {
      // Use readonly user — isolated from other tests via resetStore() in beforeEach
      const targetUser = users.readonly.username;

      // Send exactly LOCKOUT_THRESHOLD (6) bad attempts
      for (let i = 0; i < 6; i++) {
        await request(app)
          .post('/api/auth/login')
          .send({ username: targetUser, password: `wrong_attempt_${i}` });
      }

      // Next attempt should return 423 Locked (not 429 rate-limited)
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: targetUser, password: 'still_wrong' });

      expect(res.status).toBe(423);
      expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    });
  });

  // ─── 8.6: JWT token validation ────────────────────────────────────────────
  describe('JWT token validation', () => {

    it('[REQ-8.6] should reject an expired token', async () => {
      const expiredToken = generateExpiredToken(users.merchant.id, 'merchant');

      const res = await request(app)
        .get('/api/payments')
        .set('Authorization', `Bearer ${expiredToken}`);

      expect(res.status).toBe(401);
      expect(res.body.error.message).toMatch(/expired/i);
    });

    it('[REQ-8.6] should reject a tampered/forged token', async () => {
      // Use admin user — clean store means no lockout risk
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ username: users.admin.username, password: users.admin.password });

      expect(loginRes.status).toBe(200);
      const validToken = loginRes.body.data.accessToken;
      const tamperedToken = generateTamperedToken(validToken);

      const res = await request(app)
        .get('/api/payments')
        .set('Authorization', `Bearer ${tamperedToken}`);

      expect(res.status).toBe(401);
    });

    it('[REQ-8.6] should reject a request with no Authorization header', async () => {
      const res = await request(app).get('/api/payments');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('MISSING_TOKEN');
    });

    it('[REQ-8.6] should reject malformed Authorization header', async () => {
      const res = await request(app)
        .get('/api/payments')
        .set('Authorization', 'NotBearer abc123');

      expect(res.status).toBe(401);
    });
  });

  // ─── Logout ────────────────────────────────────────────────────────────────
  describe('POST /api/auth/logout', () => {

    it('[REQ-10] should accept logout request and return 200', async () => {
      const res = await request(app)
        .post('/api/auth/logout')
        .set('x-user-id', users.merchant.id);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

});

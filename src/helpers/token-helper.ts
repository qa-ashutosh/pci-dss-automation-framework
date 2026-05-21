/**
 * Token Helper
 * JWT generation, manipulation, and validation utilities for auth testing
 * PCI-DSS Req 8 — Authentication and access control
 */

import jwt from 'jsonwebtoken';
import { JWTPayload, UserRole } from '../types';

const TEST_SECRET = 'pci-test-secret-key-not-for-production';

export function generateValidToken(userId: string, role: UserRole, expiresInSeconds = 3600): string {
  return jwt.sign(
    { sub: userId, role },
    TEST_SECRET,
    { expiresIn: expiresInSeconds }
  );
}

export function generateExpiredToken(userId: string, role: UserRole): string {
  return jwt.sign(
    { sub: userId, role, iat: Math.floor(Date.now() / 1000) - 7200 },
    TEST_SECRET,
    { expiresIn: -1 } // Already expired
  );
}

export function generateTamperedToken(validToken: string): string {
  const parts = validToken.split('.');
  // Tamper with the payload (change role to admin)
  const tamperedPayload = Buffer.from(
    JSON.stringify({ sub: 'hacker', role: 'admin', exp: Date.now() + 9999 })
  ).toString('base64url');
  return `${parts[0]}.${tamperedPayload}.${parts[2]}`;
}

export function generateTokenWithoutExpiry(userId: string, role: UserRole): string {
  // Missing exp claim — should be rejected (PCI Req 8)
  return jwt.sign({ sub: userId, role }, TEST_SECRET);
}

export function decodeToken(token: string): JWTPayload | null {
  try {
    return jwt.decode(token) as JWTPayload;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string): boolean {
  const decoded = decodeToken(token);
  if (!decoded?.exp) return true;
  return decoded.exp < Math.floor(Date.now() / 1000);
}

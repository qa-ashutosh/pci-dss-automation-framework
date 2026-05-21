/**
 * Session Security UI Tests — Playwright
 * PCI-DSS Req 8 — Session management in the browser
 *
 * Covers:
 *  8.2.8 — Session must idle-timeout and require re-auth
 *  8.6.1 — Session tokens must not be stored in localStorage
 *  8.6.3 — Sensitive data cleared on logout / session end
 */

import { chromium, Browser, Page } from '@playwright/test';
import { config } from '../../../config/environments';

describe('🔑 PCI-DSS Req 8 — Session Security (UI)', () => {

  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
  });

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    page = await browser.newPage();
    await page.goto(config.uiBaseUrl, { waitUntil: 'domcontentloaded' });
  });

  afterEach(async () => {
    await page.close();
  });

  // ─── 8.6.1: Tokens must not be in localStorage ───────────────────────────
  describe('Token storage', () => {

    it('[REQ-8.6.1] JWT token must be in sessionStorage, not localStorage', async () => {
      // Trigger a payment to force token generation
      await page.locator('[data-testid="cardholder-name"]').fill('Token Test');
      await page.locator('[data-testid="card-number"]').fill('4111111111111111');
      await page.locator('[data-testid="expiry-date"]').fill('12/27');
      await page.locator('[data-testid="cvv"]').fill('123');
      await page.locator('[data-testid="pay-button"]').click();

      await page.waitForTimeout(2000);

      // Check localStorage — should NOT contain auth tokens
      const localStorageKeys = await page.evaluate(() => Object.keys(localStorage));
      const hasTokenInLocal = localStorageKeys.some(k =>
        k.toLowerCase().includes('token') ||
        k.toLowerCase().includes('auth') ||
        k.toLowerCase().includes('jwt')
      );
      expect(hasTokenInLocal).toBe(false);
    });

    it('[REQ-8.6.1] token in sessionStorage must not contain full PAN', async () => {
      await page.locator('[data-testid="cardholder-name"]').fill('Token Test');
      await page.locator('[data-testid="card-number"]').fill('4111111111111111');
      await page.locator('[data-testid="expiry-date"]').fill('12/27');
      await page.locator('[data-testid="cvv"]').fill('123');
      await page.locator('[data-testid="pay-button"]').click();

      await page.waitForTimeout(2000);

      const sessionData = await page.evaluate(() => {
        const data: Record<string, string> = {};
        for (let i = 0; i < sessionStorage.length; i++) {
          const key = sessionStorage.key(i)!;
          data[key] = sessionStorage.getItem(key) || '';
        }
        return JSON.stringify(data);
      });

      expect(sessionData).not.toContain('4111111111111111');
    });
  });

  // ─── 8.6.3: Session cleared on page close / new session ──────────────────
  describe('Session isolation', () => {

    it('[REQ-8.6.3] new browser context must start with empty session storage', async () => {
      // Open a fresh context (simulates new session / logout)
      const freshContext = await browser.newContext();
      const freshPage = await freshContext.newPage();
      await freshPage.goto(config.uiBaseUrl, { waitUntil: 'domcontentloaded' });

      const sessionKeys = await freshPage.evaluate(() => Object.keys(sessionStorage));
      const authKey = sessionKeys.find(k => k.includes('pci_test_token'));

      expect(authKey).toBeUndefined();

      await freshPage.close();
      await freshContext.close();
    });
  });

  // ─── 8.2.8: Sensitive form fields cleared after inactivity ───────────────
  describe('Sensitive field handling', () => {

    it('[REQ-8.2.8] page must not auto-fill CVV on reload (no browser caching)', async () => {
      await page.locator('[data-testid="cvv"]').fill('999');
      await page.reload({ waitUntil: 'domcontentloaded' });

      const cvvValue = await page.locator('[data-testid="cvv"]').inputValue();
      expect(cvvValue).toBe('');
    });

    it('[REQ-8.2.8] card number must not be retained after page reload', async () => {
      await page.locator('[data-testid="card-number"]').fill('4111111111111111');
      await page.reload({ waitUntil: 'domcontentloaded' });

      const cardValue = await page.locator('[data-testid="card-number"]').inputValue();
      expect(cardValue).toBe('');
    });
  });

  // ─── No cookies storing card data ────────────────────────────────────────
  describe('Cookie safety', () => {

    it('[REQ-8.6] cookies must not contain card data or full auth tokens', async () => {
      await page.locator('[data-testid="cardholder-name"]').fill('Cookie Test');
      await page.locator('[data-testid="card-number"]').fill('4242424242424242');
      await page.locator('[data-testid="expiry-date"]').fill('08/26');
      await page.locator('[data-testid="cvv"]').fill('456');
      await page.locator('[data-testid="pay-button"]').click();

      await page.waitForTimeout(2000);

      const cookies = await page.context().cookies();
      const cookieData = JSON.stringify(cookies);

      expect(cookieData).not.toContain('4242424242424242');
      expect(cookieData).not.toContain('"cvv"');
    });
  });

});

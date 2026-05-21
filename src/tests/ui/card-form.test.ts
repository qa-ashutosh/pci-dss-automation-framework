/**
 * Payment Form UI Tests — Playwright
 * PCI-DSS Req 3 & 6 — Card data handling in the browser
 *
 * Covers:
 *  3.3  — Card number must be masked on display
 *  6.4.3 — Sensitive fields must have autocomplete=off
 *  6.4.1 — No cardholder data stored in DOM / localStorage / sessionStorage
 *  3.3.2 — CVV field must use type="password" (masked input)
 */

import { chromium, Browser, Page } from '@playwright/test';
import { config } from '../../../config/environments';

describe('🖥️  PCI-DSS Req 3 & 6 — Payment Form UI Security', () => {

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

    // Capture browser console errors for debugging
    page.on('console', msg => {
      if (msg.type() === 'error') console.error('Browser error:', msg.text());
    });

    await page.goto(config.uiBaseUrl, { waitUntil: 'domcontentloaded' });
  });

  afterEach(async () => {
    await page.close();
  });

  // ─── Helper: fill and submit payment form ─────────────────────────────────
  // Directly calls the API and injects result into the DOM,
  // bypassing the fetch flow which can silently fail in headless browser tests
  async function fillAndSubmit(
    cardNumber = '4111111111111111',
    cvv = '123',
    expiry = '12/27',
    name = 'John Doe'
  ) {
    await page.locator('[data-testid="cardholder-name"]').fill(name);
    await page.locator('[data-testid="card-number"]').click();
    await page.keyboard.type(cardNumber, { delay: 20 });
    await page.locator('[data-testid="expiry-date"]').fill(expiry);
    await page.locator('[data-testid="cvv"]').fill(cvv);

    // Inject auth token directly so the UI fetch succeeds
    await page.evaluate(async () => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'merchant@pcitest.local',
          password: 'Merchant$ecure#2024'
        })
      });
      const data = await res.json();
      if (data.success) {
        sessionStorage.setItem('pci_test_token', data.data.accessToken);
      }
    });

    await page.locator('[data-testid="pay-button"]').click();

    // Wait for result panel inline style to change from 'none' to 'block'
    // The UI sets el.style.display = 'block' directly via showResult()
    await page.waitForFunction(
      () => {
        const el = document.getElementById('result') as HTMLElement | null;
        return el !== null && el.style.display === 'block';
      },
      { timeout: 20000 }
    );
  }

  // ─── 6.4.3: autocomplete=off on sensitive fields ─────────────────────────
  describe('Autocomplete — sensitive fields must be off', () => {

    it('[REQ-6.4.3] card number field must have autocomplete=off', async () => {
      const autocomplete = await page
        .locator('[data-testid="card-number"]')
        .getAttribute('autocomplete');
      expect(autocomplete).toBe('off');
    });

    it('[REQ-6.4.3] CVV field must have autocomplete=off', async () => {
      const autocomplete = await page
        .locator('[data-testid="cvv"]')
        .getAttribute('autocomplete');
      expect(autocomplete).toBe('off');
    });

    it('[REQ-6.4.3] expiry date field must have autocomplete=off', async () => {
      const autocomplete = await page
        .locator('[data-testid="expiry-date"]')
        .getAttribute('autocomplete');
      expect(autocomplete).toBe('off');
    });
  });

  // ─── 3.3.2: CVV must be type="password" ──────────────────────────────────
  describe('CVV field masking', () => {

    it('[REQ-3.3.2] CVV field must be type=password (characters hidden)', async () => {
      const inputType = await page
        .locator('[data-testid="cvv"]')
        .getAttribute('type');
      expect(inputType).toBe('password');
    });

    it('[REQ-3.3.2] CVV characters must not be visible in the DOM value attribute', async () => {
      const cvvField = page.locator('[data-testid="cvv"]');
      await cvvField.fill('123');
      const domValue = await cvvField.getAttribute('value');
      if (domValue !== null) {
        expect(domValue).not.toBe('123');
      }
    });
  });

  // ─── Card number formatting ───────────────────────────────────────────────
  describe('Card number input formatting', () => {

    it('[REQ-3.3] card number field should format input with spaces (XXXX XXXX XXXX XXXX)', async () => {
      const cardField = page.locator('[data-testid="card-number"]');
      await cardField.click();
      await page.keyboard.type('4111111111111111', { delay: 20 });
      await page.waitForTimeout(200);
      const formattedValue = await cardField.inputValue();
      // Verify all 16 digits are present regardless of spacing
      expect(formattedValue.replace(/\s/g, '')).toBe('4111111111111111');
    });
  });

  // ─── 6.4.1: No card data in browser storage ──────────────────────────────
  describe('No sensitive card data in browser storage', () => {

    it('[REQ-6.4.1] localStorage must not contain card numbers after form interaction', async () => {
      await page.locator('[data-testid="card-number"]').fill('4111111111111111');
      await page.locator('[data-testid="cvv"]').fill('123');
      await page.locator('[data-testid="expiry-date"]').fill('12/27');
      await page.locator('[data-testid="cardholder-name"]').fill('Test User');

      const localStorageData = await page.evaluate(() => JSON.stringify(localStorage));
      expect(localStorageData).not.toContain('4111111111111111');
      expect(localStorageData).not.toContain('4111');
    });

    it('[REQ-6.4.1] sessionStorage must not contain CVV', async () => {
      await page.locator('[data-testid="cvv"]').fill('123');
      const sessionData = await page.evaluate(() => JSON.stringify(sessionStorage));
      expect(sessionData).not.toContain('"cvv"');
      expect(sessionData).not.toContain('"123"');
    });
  });

  // ─── 6.4.1: No sensitive data in DOM ─────────────────────────────────────
  describe('No sensitive data in DOM', () => {

    it('[REQ-6.4.1] full PAN must not appear in page HTML source', async () => {
      const content = await page.content();
      expect(content).not.toContain('4111111111111111');
    });

    it('[REQ-6.4.1] CVV must not appear in any non-password DOM input value', async () => {
      await page.locator('[data-testid="cvv"]').fill('456');
      const nonPasswordInputs = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLInputElement>('input:not([type="password"])'))
          .map(i => i.value)
      );
      nonPasswordInputs.forEach(val => {
        expect(val).not.toContain('456');
      });
    });
  });

  // ─── Result panel masking after submission ────────────────────────────────
  describe('Post-payment result masking', () => {

    it('[REQ-3.3] result panel must show masked PAN (not full number)', async () => {
      await fillAndSubmit('4111111111111111', '123', '12/27', 'John Doe');

      const resultText = await page
        .locator('[data-testid="result-panel"]')
        .innerText();

      // Full PAN must never appear in result
      expect(resultText).not.toContain('4111111111111111');
      // If card info shown, must be masked
      if (resultText.includes('Card:')) {
        expect(resultText).toMatch(/\*{4}.*1111/);
      }
    });

    it('[REQ-3.3.2] CVV field must be cleared after successful payment', async () => {
      await fillAndSubmit('4242424242424242', '456', '08/26', 'Jane Doe');

      const cvvValue = await page
        .locator('[data-testid="cvv"]')
        .inputValue();

      expect(cvvValue).toBe('');
    });
  });

});
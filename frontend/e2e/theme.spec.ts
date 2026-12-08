import { expect, test, Page } from '@playwright/test';
import path from 'path';
import { AUTH_DIR } from './global-setup';

const BLACK = 'rgb(0, 0, 0)';
const IVORY = 'rgb(250, 249, 245)';

const bodyBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const toggle = (page: Page, name: 'System' | 'Light' | 'Dark') =>
  page.getByRole('group', { name: 'Colour theme' }).getByRole('button', { name, exact: true });

test.describe('theme, signed out', () => {
  for (const [scheme, expected] of [['light', IVORY], ['dark', BLACK]] as const) {
    test(`first load follows the system when it is ${scheme}`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: scheme });
      const page = await context.newPage();
      await page.goto('/auth/login');
      expect(await bodyBackground(page)).toBe(expected);
      await expect(toggle(page, 'System')).toHaveAttribute('aria-pressed', 'true');
      await context.close();
    });
  }

  test('the toggle overrides the system, survives a reload, and System goes back to following it', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'light' });
    const page = await context.newPage();
    await page.goto('/auth/login');
    await toggle(page, 'Dark').click();
    expect(await bodyBackground(page)).toBe(BLACK);
    await page.reload();
    expect(await bodyBackground(page)).toBe(BLACK);
    await expect(toggle(page, 'Dark')).toHaveAttribute('aria-pressed', 'true');
    await toggle(page, 'System').click();
    expect(await bodyBackground(page)).toBe(IVORY);
    await context.close();
  });

  test('a saved choice is applied before first paint (no flash)', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'light' });
    await context.addInitScript(() => localStorage.setItem('konnect-theme', 'dark'));
    const page = await context.newPage();
    // Record the attribute at the first DOMContentLoaded, before React hydrates.
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        (window as any).__themeAtParse = document.documentElement.getAttribute('data-theme');
      });
    });
    await page.goto('/auth/login');
    expect(await page.evaluate(() => (window as any).__themeAtParse)).toBe('dark');
    expect(await bodyBackground(page)).toBe(BLACK);
    await context.close();
  });
});

test.describe('theme, signed in', () => {
  test.use({ storageState: path.join(AUTH_DIR, 'dop.json') });

  test('the choice is saved to the account and Ctrl+K can change it', async ({ page }) => {
    const api = process.env.NEXT_PUBLIC_API_URL!;
    const token = () => page.evaluate(() => localStorage.getItem('access_token'));
    const serverTheme = async () => {
      const res = await page.request.get(`${api}/api/v1/settings`, { headers: { Authorization: `Bearer ${await token()}` } });
      return (await res.json()).data.theme;
    };
    try {
      await page.goto('/feed');
      await page.locator('.user-menu button').first().waitFor();
      await page.keyboard.press('Control+k');
      await page.keyboard.type('theme');
      await page.keyboard.press('Enter');
      // system -> light
      await expect.poll(serverTheme).toBe('light');
      expect(await bodyBackground(page)).toBe(IVORY);
      await page.keyboard.press('Control+k');
      await page.keyboard.type('theme');
      await page.keyboard.press('Enter');
      await expect.poll(serverTheme).toBe('dark');
      expect(await bodyBackground(page)).toBe(BLACK);
    } finally {
      await page.request.put(`${api}/api/v1/settings`, {
        headers: { Authorization: `Bearer ${await token()}` },
        data: { theme: 'system' },
      });
    }
  });
});

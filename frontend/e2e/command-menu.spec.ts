import { expect, test } from '@playwright/test';
import path from 'path';
import { AUTH_DIR } from './global-setup';

test.use({ storageState: path.join(AUTH_DIR, 'director.json') });

test.describe('keyboard shortcuts', () => {
  test('Ctrl+K opens the command menu, filters it, and Enter navigates', async ({ page }) => {
    await page.goto('/feed');
    // The feed renders after the session loads; wait so key handlers are attached.
    await expect(page.getByRole('heading', { name: 'Feed', level: 1 })).toBeVisible();
    const menu = page.getByRole('dialog', { name: 'Command menu' });
    await expect(menu).toHaveCount(0);

    await page.keyboard.press('Control+k');
    await expect(menu).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Search commands' })).toBeFocused();

    await page.keyboard.type('crew');
    await expect(menu.getByRole('option', { name: /Crew calls/ })).toBeVisible();
    await expect(menu.getByRole('option', { name: /Post a crew call/ })).toBeVisible();
    await expect(menu.getByRole('option', { name: /Go to Feed/ })).toHaveCount(0);

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/crewcalls$/);
    await expect(page.getByRole('heading', { name: 'Crew calls' })).toBeVisible();
  });

  test('Esc closes the command menu', async ({ page }) => {
    await page.goto('/feed');
    // The feed renders after the session loads; wait so key handlers are attached.
    await expect(page.getByRole('heading', { name: 'Feed', level: 1 })).toBeVisible();
    await page.keyboard.press('Control+k');
    const menu = page.getByRole('dialog', { name: 'Command menu' });
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  });

  test('the g then t go-key opens Teams', async ({ page }) => {
    await page.goto('/feed');
    // The feed renders after the session loads; wait so key handlers are attached.
    await expect(page.getByRole('heading', { name: 'Feed', level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle'); // go-keys only work once the session has loaded
    await page.keyboard.press('g');
    await page.keyboard.press('t');
    await expect(page).toHaveURL(/\/teams$/);
  });

  test('n opens the notification drawer and Esc closes it', async ({ page }) => {
    await page.goto('/feed');
    // The feed renders after the session loads; wait so key handlers are attached.
    await expect(page.getByRole('heading', { name: 'Feed', level: 1 })).toBeVisible();
    const drawer = page.locator('aside.drawer');
    await expect(drawer).not.toHaveClass(/open/);
    await page.keyboard.press('n');
    await expect(drawer).toHaveClass(/open/);
    await page.keyboard.press('Escape');
    await expect(drawer).not.toHaveClass(/open/);
  });
});

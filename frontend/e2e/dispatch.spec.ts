import { expect, test } from '@playwright/test';
import path from 'path';
import { AUTH_DIR } from './global-setup';

const geo = { geolocation: { latitude: 19.076, longitude: 72.8777 }, permissions: ['geolocation'] as string[] };

// The DoP shares a live location and switches on Available Today. The director posts an urgent call pinned to their location
// and starts the emergency dispatch. The DoP is inside 25 km, so the alert count is at least one.
test('Available Today toggle and emergency dispatch on an urgent call', async ({ browser }) => {
  const dop = await browser.newContext({ storageState: path.join(AUTH_DIR, 'dop.json'), ...geo });
  const director = await browser.newContext({ storageState: path.join(AUTH_DIR, 'director.json'), ...geo });
  const dopPage = await dop.newPage();
  const dirPage = await director.newPage();

  await dopPage.goto('/discover');
  await dopPage.getByRole('button', { name: 'Near me' }).click();
  await dopPage.getByRole('button', { name: 'Find crew near me' }).click();
  await expect(dopPage.getByRole('button', { name: 'Find crew near me' })).toBeEnabled();

  await dopPage.goto('/profile/edit');
  const toggle = dopPage.getByTestId('available-today');
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute('aria-pressed')) === 'true') {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  }
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toContainText('Switch off');

  const title = `E2E urgent ${Date.now()}`;
  await dirPage.goto('/crewcalls/new');
  await dirPage.locator('#cc-title').fill(title);
  // The seeded DoP's primary craft
  await dirPage.locator('#cc-craft').selectOption({ label: 'Cinematographer' });
  await dirPage.getByRole('button', { name: 'Urgent', exact: true }).click();
  await dirPage.locator('#cc-start').fill(new Date().toISOString().slice(0, 10));
  await dirPage.locator('#cc-end').fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  await dirPage.locator('#cc-city').fill('Mumbai');
  await dirPage.locator('#cc-state').fill('Maharashtra');
  await dirPage.getByLabel('Pin to my current location').check();
  await dirPage.getByRole('button', { name: 'Post crew call' }).click();
  await expect(dirPage).toHaveURL(/\/crewcalls\/[0-9a-f-]{36}$/);

  await dirPage.getByTestId('emergency-dispatch').click();
  await expect(dirPage.getByText(/Alert sent to [1-9]\d* crew within 25 km\./)).toBeVisible();

  // Switch back off so the next run starts clean
  await dopPage.goto('/profile/edit');
  const again = dopPage.getByTestId('available-today');
  await expect(again).toHaveAttribute('aria-pressed', 'true');
  await again.click();
  await expect(again).toHaveAttribute('aria-pressed', 'false');
});

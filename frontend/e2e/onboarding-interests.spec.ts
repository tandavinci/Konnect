import { expect, test, Page } from '@playwright/test';

async function register(page: Page, name: string) {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto('/auth/register');
  await page.locator('#fullName').fill(name);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill('demo123456');
  await page.getByRole('button', { name: /create account|sign up|register/i }).click();
  await expect(page).toHaveURL(/\/onboarding/);
}

test.describe('first-login interest picker', () => {
  test('new user picks intent, craft and 3 interests, then lands in the app', async ({ page }) => {
    await register(page, 'Picker Person');
    await expect(page.getByRole('heading', { name: 'What brings you here' })).toBeVisible();
    await page.getByLabel(/Find crew/).check();
    await page.getByRole('button', { name: 'Next' }).click();

    await page.locator('#ob-primary').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Next' }).click();

    await expect(page.getByRole('heading', { name: 'Your interests' })).toBeVisible();
    const next = page.getByRole('button', { name: 'Next' });
    await expect(next).toBeDisabled();
    await page.getByRole('button', { name: 'Drama', exact: true }).click();
    await page.getByRole('button', { name: 'Lighting', exact: true }).click();
    await expect(next).toBeDisabled();
    await page.getByRole('button', { name: 'Gear', exact: true }).click();
    await expect(page.getByText('3 of 10 picked')).toBeVisible();
    await next.click();

    await page.locator('#ob-city').fill('Mumbai');
    await page.locator('#ob-state').fill('Maharashtra');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page).toHaveURL(/\/crewcalls/);

    // Saved, and editable from the profile editor
    await page.goto('/profile/edit');
    await expect(page.getByRole('heading', { name: 'Interests' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Drama', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Gear', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Save interests' })).toBeDisabled();
  });

  test('skipping leaves the picker alone and the feed asks again', async ({ page }) => {
    await register(page, 'Skipper Person');
    await page.getByRole('button', { name: 'Skip for now' }).last().click();
    await expect(page).toHaveURL(/\/crewcalls/);
    // Skipped users are not sent back to the picker on the next page
    await page.goto('/profile');
    await expect(page).not.toHaveURL(/\/onboarding/);
    await page.goto('/feed');
    await expect(page.getByText('Pick your interests so the feed fits you.')).toBeVisible();
    await page.getByRole('button', { name: 'Not now' }).click();
    await page.reload();
    await expect(page.getByText('Pick your interests so the feed fits you.')).toHaveCount(0);
  });
});

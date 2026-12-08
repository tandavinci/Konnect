import { expect, test } from '@playwright/test';
import { findCard } from './feed-helpers';
import fs from 'fs';
import path from 'path';
import { AUTH_DIR } from './global-setup';

const API = process.env.NEXT_PUBLIC_API_URL!;


// A brand-new member cannot comment or follow until they verify; test mode finishes the check without a real ID.
test('verification gate: unverified members see "Verify to comment", then verify and comment', async ({ page }) => {
  const state = JSON.parse(fs.readFileSync(path.join(AUTH_DIR, 'director.json'), 'utf8'));
  const directorToken = state.origins[0].localStorage.find((x: { name: string }) => x.name === 'access_token').value;
  const interests = (await (await fetch(`${API}/api/v1/interests`)).json()).data as { id: number; slug: string }[];
  const text = `E2E gate post ${Date.now()}`;
  const made = await fetch(`${API}/api/v1/posts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${directorToken}` },
    body: JSON.stringify({ body: text, interest_ids: [interests.find((i) => i.slug === 'topic-lighting')!.id] }),
  });
  expect(made.status).toBe(201);

  // New member, skips the picker.
  await page.goto('/auth/register');
  await page.locator('#fullName').fill('Gate Tester');
  await page.locator('#email').fill(`e2e-gate-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`);
  await page.locator('#password').fill('demo123456');
  await page.getByRole('button', { name: /create account/i }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByRole('button', { name: 'Skip for now' }).last().click();
  await expect(page).toHaveURL(/\/crewcalls/);

  await page.goto('/feed');
  const card = await findCard(page, text);
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: /^Comments/ }).click();
  await expect(card.getByRole('link', { name: 'Verify to comment' })).toBeVisible();
  await expect(card.getByLabel('Add a comment')).toHaveCount(0);

  // Verify in test mode.
  await page.goto('/verify');
  await expect(page.getByText('Test mode: no real ID check')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start verification' })).toBeDisabled();
  await page.getByLabel(/I agree to this check/).check();
  await page.getByRole('button', { name: 'Start verification' }).click();
  await page.getByRole('button', { name: 'Finish test verification' }).click();
  await expect(page.getByText('Verified', { exact: true }).first()).toBeVisible();

  await page.goto('/feed');
  const card2 = await findCard(page, text);
  await expect(card2).toBeVisible();
  await card2.getByRole('button', { name: /^Comments/ }).click();
  await card2.getByLabel('Add a comment').fill('Great setup, thanks for sharing.');
  await card2.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(card2.getByText('Great setup, thanks for sharing.')).toBeVisible();

  // Esc closes the withdraw confirmation, and withdrawing removes the badge.
  await page.goto('/verify');
  await page.getByRole('button', { name: 'Withdraw and delete my record' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your verification?' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Withdraw and delete my record' }).click();
  await page.getByRole('button', { name: 'Delete record' }).click();
  await expect(page.getByRole('button', { name: 'Start verification' })).toBeVisible();
});

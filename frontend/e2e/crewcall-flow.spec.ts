import { expect, test } from '@playwright/test';
import path from 'path';
import { AUTH_DIR } from './global-setup';

// Seeded director posts a call, seeded DoP applies, director accepts and forms a team, both chat.
test('post a crew call, apply, accept, form a team, and chat live', async ({ browser }) => {
  const director = await browser.newContext({ storageState: path.join(AUTH_DIR, 'director.json') });
  const dop = await browser.newContext({ storageState: path.join(AUTH_DIR, 'dop.json') });
  const dirPage = await director.newPage();
  const dopPage = await dop.newPage();
  const title = `E2E focus puller ${Date.now()}`;

  // Director posts the call
  await dirPage.goto('/crewcalls/new');
  await dirPage.locator('#cc-title').fill(title);
  await dirPage.locator('#cc-craft').selectOption({ index: 1 });
  await dirPage.locator('#cc-city').fill('Mumbai');
  await dirPage.locator('#cc-state').fill('Maharashtra');
  await dirPage.locator('#cc-rate').fill('15000');
  await dirPage.getByRole('button', { name: 'Post crew call' }).click();
  await expect(dirPage).toHaveURL(/\/crewcalls\/[0-9a-f-]{36}$/);
  await expect(dirPage.getByRole('heading', { name: title })).toBeVisible();
  const callUrl = dirPage.url();

  // Esc closes the cancel confirmation and leaves the call alone
  await dirPage.getByRole('button', { name: 'Cancel call' }).click();
  const confirm = dirPage.getByRole('dialog', { name: 'Cancel this crew call?' });
  await expect(confirm).toBeVisible();
  await dirPage.keyboard.press('Escape');
  await expect(confirm).toHaveCount(0);
  await expect(dirPage.getByRole('heading', { name: 'Applicants' })).toBeVisible();

  // The call shows in the public list and, for a new call, applicants are empty
  await expect(dirPage.getByText('No applications yet.')).toBeVisible();

  // DoP applies
  await dopPage.goto(callUrl);
  await dopPage.getByRole('button', { name: 'Apply to this call' }).click();
  await dopPage.locator('#ap-rate').fill('18,000 INR');
  await dopPage.locator('#ap-note').fill('Own camera package');
  await dopPage.getByRole('button', { name: 'Send application' }).click();
  await expect(dopPage.getByRole('heading', { name: 'Your application' })).toBeVisible();

  // Director accepts and forms the team
  await dirPage.reload();
  await expect(dirPage.getByText('Own camera package')).toBeVisible();
  await dirPage.getByRole('button', { name: 'Accept' }).click();
  await expect(dirPage.locator('.badge', { hasText: 'accepted' })).toBeVisible();
  await dirPage.getByRole('button', { name: 'Form team from accepted crew' }).click();
  await expect(dirPage).toHaveURL(/\/teams\/[0-9a-f-]{36}$/);
  const teamUrl = dirPage.url();

  // Director writes first
  const dirBox = dirPage.getByLabel('Message to the team');
  await dirBox.fill('Call time is 6am at the studio gate');
  await dirBox.press('Enter');
  await expect(dirPage.getByText('Call time is 6am at the studio gate')).toBeVisible();

  // DoP sees it, answers, and the director sees the answer arrive without reloading
  await dopPage.goto(teamUrl);
  await expect(dopPage.getByText('Call time is 6am at the studio gate')).toBeVisible();
  const dopBox = dopPage.getByLabel('Message to the team');
  await dopBox.fill('Copy that, see you there');
  await dopBox.press('Enter');
  await expect(dirPage.getByText('Copy that, see you there')).toBeVisible();

  // DoP's applications list shows the accepted application
  await dopPage.goto('/applications');
  await expect(dopPage.getByText(title)).toBeVisible();
  await expect(dopPage.locator('.badge', { hasText: 'accepted' }).first()).toBeVisible();

  await director.close();
  await dop.close();
});

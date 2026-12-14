import { expect, test } from '@playwright/test';
import path from 'path';
import { AUTH_DIR } from './global-setup';

// Smallest valid-looking PDF: the server checks the %PDF header.
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

// Director posts a call with a full brief and two screening questions, DoP must answer both to apply, director reads the answers.
test('post a rich brief, answer the screening questions on apply, and read the answers', async ({ browser }) => {
  const director = await browser.newContext({ storageState: path.join(AUTH_DIR, 'director.json') });
  const dop = await browser.newContext({ storageState: path.join(AUTH_DIR, 'dop.json') });
  const dirPage = await director.newPage();
  const dopPage = await dop.newPage();
  const title = `E2E brief ${Date.now()}`;

  await dirPage.goto('/crewcalls/new');
  await dirPage.locator('#cc-title').fill(title);
  await dirPage.locator('#cc-craft').selectOption({ index: 1 });
  await dirPage.locator('#cc-city').fill('Mumbai');
  await dirPage.locator('#cc-state').fill('Maharashtra');
  await dirPage.locator('#cc-project').selectOption('Music Video');
  await dirPage.getByRole('button', { name: '12 hours' }).click();
  await dirPage.locator('#cc-overtime').fill('1.5x after 12 hours');
  await dirPage.getByLabel('Travel covered').check();
  await dirPage.getByLabel('Food on set').check();
  await dirPage.locator('#cc-pgear').fill('Grip truck');
  await dirPage.locator('#cc-pgear').press('Enter');
  await dirPage.getByRole('button', { name: 'Add a question' }).click();
  await dirPage.locator('#cc-q-0').fill('Do you own a gimbal?');
  await dirPage.getByRole('button', { name: 'Add a question' }).click();
  await dirPage.locator('#cc-q-1').fill('Can you start at 6am?');
  // The form stops at three questions
  await dirPage.getByRole('button', { name: 'Add a question' }).click();
  await expect(dirPage.getByRole('button', { name: 'Add a question' })).toHaveCount(0);
  await dirPage.getByRole('button', { name: 'Remove question 3' }).click();
  await dirPage.locator('#cc-brief').setInputFiles({ name: 'lookbook.pdf', mimeType: 'application/pdf', buffer: PDF });
  await dirPage.getByRole('button', { name: 'Post crew call' }).click();
  await expect(dirPage).toHaveURL(/\/crewcalls\/[0-9a-f-]{36}$/);
  await expect(dirPage.getByRole('heading', { name: title })).toBeVisible();
  const callUrl = dirPage.url();

  // Detail shows the shift badge, terms, production gear and the attachment
  await expect(dirPage.locator('.badge', { hasText: '12h day' })).toBeVisible();
  await expect(dirPage.locator('.badge', { hasText: 'Music Video' })).toBeVisible();
  await expect(dirPage.getByText('1.5x after 12 hours')).toBeVisible();
  await expect(dirPage.getByText('Travel covered, Food on set')).toBeVisible();
  await expect(dirPage.getByRole('heading', { name: 'Production provides' })).toBeVisible();
  await expect(dirPage.getByRole('button', { name: 'Open brief file: lookbook.pdf' })).toBeVisible();

  // DoP cannot send until both questions are answered
  await dopPage.goto(callUrl);
  await dopPage.getByRole('button', { name: 'Apply to this call' }).click();
  await dopPage.getByLabel('Do you own a gimbal?').fill('Yes, a Ronin RS3 Pro');
  await dopPage.getByRole('button', { name: 'Send application' }).click();
  await expect(dopPage.locator('.field-error')).toHaveText('Answer every question before you send.');
  await dopPage.getByLabel('Can you start at 6am?').fill('Yes');
  await dopPage.getByRole('button', { name: 'Send application' }).click();
  await expect(dopPage.getByRole('heading', { name: 'Your application' })).toBeVisible();

  // Director reads the answers next to the application
  await dirPage.reload();
  await expect(dirPage.getByText('Do you own a gimbal?')).toBeVisible();
  await expect(dirPage.getByText('Yes, a Ronin RS3 Pro')).toBeVisible();
  await expect(dirPage.getByText('Can you start at 6am?')).toBeVisible();

  await director.close();
  await dop.close();
});

// A call without questions stays one tap: no question fields, apply goes straight through.
test('a call without questions applies with no extra fields', async ({ browser }) => {
  const director = await browser.newContext({ storageState: path.join(AUTH_DIR, 'director.json') });
  const dop = await browser.newContext({ storageState: path.join(AUTH_DIR, 'dop.json') });
  const dirPage = await director.newPage();
  const dopPage = await dop.newPage();
  const title = `E2E plain ${Date.now()}`;
  await dirPage.goto('/crewcalls/new');
  await dirPage.locator('#cc-title').fill(title);
  await dirPage.locator('#cc-craft').selectOption({ index: 1 });
  await dirPage.getByRole('button', { name: 'Post crew call' }).click();
  await expect(dirPage).toHaveURL(/\/crewcalls\/[0-9a-f-]{36}$/);
  await dopPage.goto(dirPage.url());
  await dopPage.getByRole('button', { name: 'Apply to this call' }).click();
  await expect(dopPage.getByText('The producer asks')).toHaveCount(0);
  await dopPage.getByRole('button', { name: 'Send application' }).click();
  await expect(dopPage.getByRole('heading', { name: 'Your application' })).toBeVisible();
  await director.close();
  await dop.close();
});


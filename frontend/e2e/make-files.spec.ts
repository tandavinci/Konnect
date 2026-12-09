import { expect, test } from '@playwright/test';
import { createTeam, directorState, MakeTeam } from './make-helpers';
import { api, tokenOf } from './media-helpers';

// Smallest valid-looking PDF: the server checks the %PDF header.
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

let team: MakeTeam;
test.beforeAll(async () => { team = await createTeam('files'); });
test.use({ storageState: directorState });

test('shares a PDF through the private bucket and opens it with a signed link', async ({ page }) => {
  await page.goto(`/make/${team.id}`);
  await page.getByRole('tab', { name: 'Files' }).click();
  await expect(page.getByText('No files shared yet.')).toBeVisible();
  const name = `lookbook-${Date.now()}.pdf`;
  await page.locator('#make-file-input').setInputFiles({ name, mimeType: 'application/pdf', buffer: PDF });
  const row = page.getByTestId('file-row').filter({ hasText: name });
  await expect(row).toBeVisible();
  const list = await api(tokenOf('director'), 'GET', `/make/teams/${team.id}/files`);
  const file = list.body.data.find((f: { name: string }) => f.name === name);
  const signed = await api(tokenOf('director'), 'GET', `/make/teams/${team.id}/files/${file.id}/url`);
  expect(signed.status).toBe(200);
  expect((await fetch(signed.body.data.url)).status).toBe(200);
  await row.getByRole('button', { name: `Delete ${name}` }).click();
  await expect(page.getByRole('dialog', { name: 'Delete this file?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await row.getByRole('button', { name: `Delete ${name}` }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('No files shared yet.')).toBeVisible();
});

test('schedules a call from a Zoom link, labels the provider, and downloads a .ics', async ({ page }) => {
  await page.goto(`/make/${team.id}`);
  await page.getByRole('tab', { name: 'Calls' }).click();
  await expect(page.getByText('No calls scheduled.')).toBeVisible();
  await page.getByRole('button', { name: 'Schedule a call' }).click();
  const dialog = page.getByRole('dialog', { name: 'Schedule a call' });
  await dialog.getByLabel('Title').fill('Grade review');
  const when = new Date(Date.now() + 2 * 86400000);
  const local = new Date(when.getTime() - when.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await dialog.getByLabel('Starts').fill(local);
  await dialog.getByLabel('Meeting link (https)').fill('http://zoom.us/j/123');
  await dialog.getByRole('button', { name: 'Schedule call' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByLabel('Meeting link (https)').fill('https://us02web.zoom.us/j/123456789');
  await dialog.getByRole('button', { name: 'Schedule call' }).click();
  const row = page.getByTestId('call-row');
  await expect(row.getByText('Zoom', { exact: true })).toBeVisible();
  await expect(row.getByRole('link', { name: 'Add to Google Calendar' })).toHaveAttribute('href', /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/);
  const [download] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: 'Download .ics' }).click()]);
  const text = await (await import('fs')).promises.readFile((await download.path())!, 'utf8');
  expect(text).toContain('BEGIN:VCALENDAR');
  expect(text).toContain('SUMMARY:Grade review');
});

test('Settings has a Calendar section with a clear state', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Calendar', level: 2 })).toBeVisible();
  await expect(page.getByRole('button', { name: /Connect Google Calendar|Disconnect Google Calendar/ }).or(page.getByText('Google Calendar is not set up on this server yet.'))).toBeVisible();
});

import { expect, test } from '@playwright/test';
import { createTeam, directorState, dopState, MakeTeam } from './make-helpers';
import { api, tokenOf } from './media-helpers';

let team: MakeTeam;
test.beforeAll(async () => { team = await createTeam('make'); });

test.describe('Make as the team owner', () => {
  test.use({ storageState: directorState });

  test('opens a team from the Make list and posts to #general', async ({ page }) => {
    await page.goto('/make');
    await page.getByRole('link', { name: new RegExp(team.name) }).click();
    await expect(page.getByRole('heading', { name: team.name, level: 1 })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Channels' }).getByRole('button', { name: /# general(?!-)/ })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Channels' }).getByRole('button', { name: /# general-announcements/ })).toBeVisible();
    const text = `Lens list is up ${Date.now()}`;
    await page.getByLabel('Message to #general').fill(text);
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText(text)).toBeVisible();
  });

  test('creates a task, moves it to Done, and Esc closes the dialog', async ({ page }) => {
    await page.goto(`/make/${team.id}`);
    await page.getByRole('tab', { name: 'Tasks' }).click();
    await expect(page.getByText('No tasks yet.')).toBeVisible();
    await page.getByRole('button', { name: 'Add task' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add task' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: 'Add task' }).click();
    const title = `Book the lens kit ${Date.now()}`;
    await page.getByLabel('What needs doing').fill(title);
    await page.getByLabel('Assign to').selectOption({ index: 1 });
    await dialog.getByRole('button', { name: 'Add task' }).click();
    await expect(page.getByRole('group', { name: /^To do/ }).getByText(title)).toBeVisible();
    await page.getByLabel(`Status of ${title}`).selectOption('done');
    await expect(page.getByRole('group', { name: /^Done/ }).getByText(title)).toBeVisible();
  });

  test('adds a shoot day, drafts a call sheet, publishes it, and republishing shows version 2', async ({ page }) => {
    await page.goto(`/make/${team.id}`);
    await page.getByRole('tab', { name: 'Schedule' }).click();
    await expect(page.getByText('No shoot days yet.')).toBeVisible();
    await page.getByRole('button', { name: 'Add shoot day' }).click();
    const date = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    await page.getByLabel('Date').fill(date);
    await page.getByLabel('Call time').fill('06:30');
    await page.getByLabel('Title').fill('Day 1: Rooftop');
    await page.getByLabel('Location').fill('Dadar rooftop');
    await page.getByRole('dialog', { name: 'Add shoot day' }).getByRole('button', { name: 'Save shoot day' }).click();
    const row = page.getByTestId('shoot-day');
    await expect(row.getByText('Day 1: Rooftop')).toBeVisible();
    await expect(row.getByText('Call 06:30')).toBeVisible();
    await row.getByRole('button', { name: 'Make call sheet' }).click();
    await expect(page.getByRole('tab', { name: 'Call sheets', selected: true })).toBeVisible();
    await page.getByRole('button', { name: 'Start call sheet' }).click();
    await page.getByLabel('Nearest hospital').fill('Lilavati');
    await page.getByRole('button', { name: 'Save and publish' }).click();
    const sheet = page.getByRole('article', { name: 'Call sheet' });
    await expect(sheet.getByText('Published, version 1')).toBeVisible();
    await expect(sheet.getByText('Lilavati')).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Print' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('button', { name: 'Save and republish' }).click();
    await expect(sheet.getByText('Published, version 2')).toBeVisible();
  });

  test('g then k opens Make and Ctrl+K lists it', async ({ page }) => {
    await page.goto('/feed');
    await expect(page.getByRole('heading', { name: 'Feed', level: 1 })).toBeVisible();
    await page.keyboard.press('g');
    await page.keyboard.press('k');
    await expect(page).toHaveURL(/\/make$/);
    await expect(page.getByRole('heading', { name: 'Make', level: 1 })).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.keyboard.type('make');
    await expect(page.getByRole('dialog', { name: 'Command menu' }).getByRole('option', { name: /Make/ })).toBeVisible();
  });
});

test.describe('Make as a member', () => {
  test.use({ storageState: dopState });

  test('sees the published sheet but not the owner controls, and a stranger gets a clear error', async ({ page }) => {
    await page.goto(`/make/${team.id}`);
    await page.getByRole('tab', { name: 'Schedule' }).click();
    await expect(page.getByTestId('shoot-day')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add shoot day' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Call sheets' }).click();
    await expect(page.getByRole('article', { name: 'Call sheet' }).getByText('Published, version 2')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);

    const stranger = await api(tokenOf('director'), 'POST', '/teams', { name: `E2E private ${Date.now()}` });
    await page.goto(`/make/${stranger.body.data.id}`);
    await expect(page.getByRole('alert').filter({ hasText: "You're not on this team." })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  });
});


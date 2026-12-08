import { expect, test, Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { AUTH_DIR } from './global-setup';
import { findCard } from './feed-helpers';

const API = process.env.NEXT_PUBLIC_API_URL!;

function tokenOf(name: 'director' | 'dop'): string {
  const state = JSON.parse(fs.readFileSync(path.join(AUTH_DIR, `${name}.json`), 'utf8'));
  return state.origins[0].localStorage.find((x: { name: string }) => x.name === 'access_token').value;
}

async function apiPost(token: string, route: string, body: object) {
  const res = await fetch(`${API}/api/v1${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

async function lightingId(): Promise<number> {
  const res = await fetch(`${API}/api/v1/interests`);
  const list = (await res.json()).data as { id: number; slug: string }[];
  return list.find((i) => i.slug === 'topic-lighting')!.id;
}

async function showAll(page: Page) {
  // Page through the snapshot until the end so assertions do not depend on how much data earlier runs left.
  for (let i = 0; i < 8; i++) {
    const more = page.getByRole('button', { name: 'Show more' });
    if (await more.isVisible().catch(() => false)) await more.click();
    else break;
    await page.waitForTimeout(300);
  }
}

test.describe('feed', () => {
  test.use({ storageState: path.join(AUTH_DIR, 'dop.json') });

  test('compose a post with tags, Esc closes the composer, and the new post shows', async ({ page }) => {
    const text = `E2E set report ${Date.now()}`;
    await page.goto('/feed');
    await expect(page.getByRole('heading', { name: 'Feed', level: 1 })).toBeVisible();

    await page.getByRole('button', { name: 'New post' }).first().click();
    const form = page.getByRole('form', { name: 'New post' });
    await expect(form).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(form).toHaveCount(0);

    await page.getByRole('button', { name: 'New post' }).first().click();
    await page.locator('#post-body').fill(text);
    await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Lighting', exact: true }).click();
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    await expect(page.getByText(text)).toBeVisible();
    await expect(page.getByText('Posted. It will show up for people who share its tags.')).toBeVisible();
  });

  test('Ctrl+K "New post" opens the composer', async ({ page }) => {
    await page.goto('/feed');
    await page.keyboard.press('Control+k');
    await page.getByRole('option', { name: /New post/ }).click();
    await expect(page.getByRole('form', { name: 'New post' })).toBeVisible();
  });

  test('shows an error with Retry, then the feed, and ends with "You\'re caught up"', async ({ page }) => {
    await page.route('**/api/v1/feed**', (route) => route.abort());
    await page.goto('/feed');
    await expect(page.getByRole('alert').filter({ hasText: /Can't reach the server|Couldn't load the feed/ })).toBeVisible();
    await page.unroute('**/api/v1/feed**');
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('feed')).toBeVisible();
    await showAll(page);
    await expect(page.getByRole('heading', { name: /You.re caught up/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible();
  });

  test('hide removes a post and it stays gone after a reload; j/k move between items', async ({ page }) => {
    const text = `E2E hide me ${Date.now()}`;
    const lighting = await lightingId();
    const created = await apiPost(tokenOf('director'), '/posts', { body: text, interest_ids: [lighting] });
    expect(created.status).toBe(201);

    await page.goto('/feed');
    const card = await findCard(page, text);
    await expect(card).toBeVisible();
    await expect(card.getByText(/Matches your interest: Lighting|New today|You follow|Getting reactions|From a|Near you|Picked for/)).toBeVisible();

    await page.keyboard.press('j');
    await expect(page.locator('[data-feed-item][data-selected="true"]')).toHaveCount(1);
    await page.keyboard.press('k');

    await card.getByRole('button', { name: 'Not interested' }).click();
    await expect(page.getByText(text)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('feed')).toBeVisible();
    await showAll(page);
    await expect(page.getByText(text)).toHaveCount(0);
  });

  test('empty state offers a next step', async ({ page }) => {
    await page.route('**/api/v1/feed**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { items: [], cursor: null, filter: 'for_you', caught_up: true } }) }));
    await page.goto('/feed');
    await expect(page.getByRole('heading', { name: 'Nothing here yet.' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Pick interests' })).toBeVisible();
  });
});

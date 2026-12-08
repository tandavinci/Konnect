import { expect, test } from '@playwright/test';
import { api, runMember, Member, seedPosts, signIn } from './media-helpers';

interface Captured { type: string }

/** Collect the event types the page sends to POST /events. */
function captureEvents(page: import('@playwright/test').Page): Captured[] {
  const seen: Captured[] = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST' || !req.url().includes('/api/v1/events')) return;
    const body = req.postDataJSON() as { events: Captured[] };
    seen.push(...body.events);
  });
  return seen;
}

test.describe('activity tracking', () => {
  let m: Member;
  test.beforeAll(async () => {
    await seedPosts();
    m = await runMember('activity');
  });
  test.beforeEach(async ({ page }) => {
    await api(m.token, 'PUT', '/settings', { tracking_consent: false });
    await signIn(page, m);
  });

  test('with tracking off the page sends only actions, never impressions or dwell', async ({ page }) => {
    const seen = captureEvents(page);
    await page.goto('/feed');
    const posts = page.locator('[data-item-type="post"]');
    await expect(posts.first()).toBeVisible();
    await posts.first().scrollIntoViewIfNeeded();
    // Give the observer a chance to (wrongly) record something, then act on purpose.
    await page.waitForTimeout(1500);
    // The member is shared by both colour-scheme runs, so pick a post it has not reacted to yet.
    await page.locator('[data-action="react"][aria-pressed="false"]').first().click();
    await page.waitForRequest((r) => r.url().includes('/api/v1/events'), { timeout: 20_000 });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.map((e) => e.type)).toContain('react');
    for (const e of seen) expect(['impression', 'dwell', 'skip']).not.toContain(e.type);
  });

  test('turn tracking on in Settings: no pre-ticked box, then impressions are sent', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Activity', exact: true })).toBeVisible();
    const box = page.getByRole('checkbox', { name: /learn from what I look at/ });
    await expect(box).not.toBeChecked();
    // Controlled box: it ticks once the server has saved the choice.
    await box.click();
    await expect(page.getByText('Activity tracking is on.')).toBeVisible();
    await expect(box).toBeChecked();
    const seen = captureEvents(page);
    await page.goto('/feed');
    const posts = page.locator('[data-item-type="post"]');
    await expect(posts.first()).toBeVisible();
    await posts.first().scrollIntoViewIfNeeded();
    await page.waitForRequest((r) => r.url().includes('/api/v1/events'), { timeout: 20_000 });
    expect(seen.map((e) => e.type)).toContain('impression');
  });

  test('reset and delete ask first, Esc closes the dialog, and each reports the result', async ({ page }) => {
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Reset recommendations' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Reset recommendations' }).click();
    await dialog.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.getByText('Recommendations reset. Your picked interests stay.')).toBeVisible();
    await page.getByRole('button', { name: 'Delete my activity data' }).click();
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText(/Deleted \d+ recorded actions?\./)).toBeVisible();
  });

  test('the settings page shows an error with Retry when the API is unreachable', async ({ page }) => {
    const fail = (route: import('@playwright/test').Route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.' } }) })
        : route.continue();
    await page.route(/\/api\/v1\/settings$/, fail);
    await page.goto('/settings');
    await expect(page.getByRole('alert').filter({ hasText: 'Something went wrong on our side.' })).toBeVisible();
    await page.unroute(/\/api\/v1\/settings$/, fail);
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('heading', { name: 'Activity', exact: true })).toBeVisible();
  });
  test('no page or API field shows who viewed a profile', async ({ page }) => {
    const mine = await api(m.token, 'GET', `/profiles/${m.id}`);
    expect(JSON.stringify(mine.body).toLowerCase()).not.toMatch(/viewer|visitor|viewed_by|view_count/);
    await page.goto('/profile');
    await expect(page.getByText(/who viewed|viewed your profile|profile views/i)).toHaveCount(0);
  });
});

import { expect, test } from '@playwright/test';
import { runMember, Member, seedPosts, signIn } from './media-helpers';

test.describe('feed ads', () => {
  let m: Member;
  test.beforeAll(async () => {
    await seedPosts();
    m = await runMember('ads');
  });
  test.beforeEach(async ({ page }) => { await signIn(page, m); });

  test('a Sponsored card shows, labelled, and never in the first 5 items', async ({ page }) => {
    await page.goto('/feed');
    await expect(page.getByRole('feed')).toBeVisible();
    const items = page.locator('[data-feed-item]');
    await expect(items.nth(6)).toBeVisible();
    const types = await items.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.itemType));
    const first = types.indexOf('ad');
    expect(first, `item types: ${types.join(',')}`).toBeGreaterThanOrEqual(5);
    const ad = items.nth(first);
    await expect(ad.getByText('Sponsored', { exact: true })).toBeVisible();
    const cta = ad.locator('a.sponsored-cta');
    await expect(cta).toHaveAttribute('href', /^https:\/\//);
    await expect(cta).toHaveAttribute('rel', /noopener/);
    // At most 3 ads, with 8 or more organic items between them.
    const positions = types.map((t, i) => (t === 'ad' ? i : -1)).filter((i) => i >= 0);
    expect(positions.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < positions.length; i++) expect(positions[i] - positions[i - 1] - 1).toBeGreaterThanOrEqual(8);
    // Following carries no ads. Checked on the same page load: each feed load uses one of a house ad's 2 daily showings.
    await page.getByRole('button', { name: 'Following' }).click();
    await expect(page.getByRole('button', { name: 'Following' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-item-type="ad"]')).toHaveCount(0);
  });
});
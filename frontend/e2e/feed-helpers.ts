import { expect, Page } from '@playwright/test';

/** Page through the feed until the article with this text shows, or the feed ends. Data from earlier runs can push it past page 1. */
export async function findCard(page: Page, text: string) {
  const card = page.getByRole('article').filter({ hasText: text });
  await expect(page.getByRole('feed')).toBeVisible();
  for (let i = 0; i < 8 && !(await card.isVisible().catch(() => false)); i++) {
    const more = page.getByRole('button', { name: 'Show more' });
    if (!(await more.isVisible().catch(() => false))) break;
    await more.click();
    await page.waitForTimeout(300);
  }
  return card;
}

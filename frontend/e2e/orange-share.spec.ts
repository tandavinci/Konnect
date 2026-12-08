import { expect, test } from '@playwright/test';
import path from 'path';
import { PNG } from 'pngjs';
import { AUTH_DIR } from './global-setup';

// 60-30-10: the primary orange (#FE5000) must stay under 10 percent of the screen.
// Runs once per colour scheme through the Playwright projects.
test.use({ storageState: path.join(AUTH_DIR, 'director.json'), viewport: { width: 1280, height: 800 } });

const PAGES = ['/feed', '/jobs', '/crewcalls', '/profile', '/teams'];
const LIMIT = 0.1;

function orangeShare(buffer: Buffer): number {
  const png = PNG.sync.read(buffer);
  let hits = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    const r = png.data[i], g = png.data[i + 1], b = png.data[i + 2];
    // Small tolerance for anti-aliased edges of orange fills.
    if (Math.abs(r - 0xfe) <= 8 && Math.abs(g - 0x50) <= 8 && Math.abs(b - 0x00) <= 8) hits += 1;
  }
  return hits / (png.width * png.height);
}

for (const url of PAGES) {
  test(`orange stays under 10 percent on ${url}`, async ({ page }, info) => {
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main')).toBeVisible();
    const share = orangeShare(await page.screenshot());
    console.log(`orange share ${info.project.name} ${url}: ${(share * 100).toFixed(2)}%`);
    expect(share).toBeLessThan(LIMIT);
  });
}

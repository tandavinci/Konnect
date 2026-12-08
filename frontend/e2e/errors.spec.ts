import { expect, test, Page, Route } from '@playwright/test';
import path from 'path';
import { AUTH_DIR } from './global-setup';

test.use({ storageState: path.join(AUTH_DIR, 'director.json') });

const isApiCall = (url: URL) => url.pathname.startsWith('/api/v1/');
const isSessionCheck = (url: URL) => url.pathname === '/api/v1/auth/me';

/**
 * Fail every API call except the session check. The web app signs the user out on
 * any failed /auth/me, which would hide the page error we want to look at.
 */
// unroute() matches on the same function reference, so keep both in constants.
const blocked = (url: URL) => isApiCall(url) && !isSessionCheck(url);
const refuse = (route: Route) => route.abort('connectionrefused');

async function blockApi(page: Page) {
  await page.route(blocked, refuse);
}

async function unblockApi(page: Page) {
  await page.unroute(blocked, refuse);
}

for (const { path: route, heading } of [
  { path: '/crewcalls', heading: 'Crew calls' },
  { path: '/teams', heading: 'Teams' },
  { path: '/applications', heading: 'My applications' },
]) {
  test(`${route}: shows a plain error with Retry when the API is down, then recovers`, async ({ page }) => {
    await blockApi(page);
    await page.goto(route);

    const retry = page.getByRole('button', { name: 'Retry' });
    await expect(retry).toBeVisible();
    // Plain English, not a raw network error
    await expect(page.getByText(/Failed to fetch|NetworkError|TypeError/)).toHaveCount(0);

    await unblockApi(page);
    await retry.click();
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(retry).toHaveCount(0);
  });
}

test('crew call detail: error state for a call that does not exist offers a way back', async ({ page }) => {
  await page.goto('/crewcalls/00000000-0000-4000-8000-000000000000');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to crew calls' })).toBeVisible();
});

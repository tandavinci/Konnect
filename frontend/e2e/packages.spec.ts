import { expect, test } from '@playwright/test';
import path from 'path';
import { AUTH_DIR } from './global-setup';

const geo = { geolocation: { latitude: 19.076, longitude: 72.8777 }, permissions: ['geolocation'] as string[] };

// The DoP publishes a Crew + Core Kit tier; the director filters nearby crew by tier and rate, then invites them from the profile.
test('publish a package, filter nearby crew by package tier, send an invite', async ({ browser }) => {
  const dop = await browser.newContext({ storageState: path.join(AUTH_DIR, 'dop.json'), ...geo });
  const director = await browser.newContext({ storageState: path.join(AUTH_DIR, 'director.json'), ...geo });
  const dopPage = await dop.newPage();
  const dirPage = await director.newPage();

  // Start clean: earlier runs (light and dark) leave a package behind
  await dopPage.goto('/profile/edit');
  const section = dopPage.getByTestId('packages-section');
  await expect(section.getByRole('heading', { name: 'Crew packages' })).toBeVisible();
  await expect(section.getByLabel('Package name')).toBeVisible();
  while ((await section.getByRole('button', { name: /^Remove / }).count()) > 0) {
    const before = await section.getByRole('button', { name: /^Remove / }).count();
    await section.getByRole('button', { name: /^Remove / }).first().click();
    await expect(section.getByRole('button', { name: /^Remove / })).toHaveCount(before - 1);
  }

  await section.getByRole('button', { name: 'Crew + Core Kit' }).click();
  await section.getByLabel('Package name').fill('E2E kit package');
  await section.getByLabel('Day rate').fill('30000');
  await section.getByLabel(/Gear included/).fill('Sony FX6, Cooke primes');
  await section.getByRole('button', { name: 'Add package' }).click();
  await expect(section.getByText('Crew + Core Kit: E2E kit package')).toBeVisible();
  // The tier is used up, so the form no longer offers it
  await expect(section.getByRole('button', { name: 'Crew + Core Kit', exact: true })).toHaveCount(0);

  // Put the DoP on the map: Near me stores live coordinates
  await dopPage.goto('/discover');
  await dopPage.getByRole('button', { name: 'Near me' }).click();
  await dopPage.getByRole('button', { name: 'Find crew near me' }).click();
  await expect(dopPage.getByRole('button', { name: 'Find crew near me' })).toBeEnabled();

  await dirPage.goto('/discover');
  await dirPage.getByRole('button', { name: 'Near me' }).click();
  await dirPage.getByRole('group', { name: 'Package' }).getByRole('button', { name: 'Crew + Core Kit' }).click();
  await dirPage.getByRole('button', { name: 'Find crew near me' }).click();
  const row = dirPage.getByRole('link', { name: /Priya Nair/ });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Crew + Core Kit 30000/day');

  // A tier the DoP has not published, and a rate below theirs, both drop them
  await dirPage.getByRole('group', { name: 'Package' }).getByRole('button', { name: 'Full Turnkey Unit' }).click();
  await dirPage.getByRole('button', { name: 'Find crew near me' }).click();
  await expect(dirPage.getByText('No crew within 25 km with that package.')).toBeVisible();
  await dirPage.getByRole('group', { name: 'Package' }).getByRole('button', { name: 'Crew + Core Kit' }).click();
  await dirPage.getByLabel('Max day rate').fill('1000');
  await dirPage.getByRole('button', { name: 'Find crew near me' }).click();
  await expect(dirPage.getByText('No crew within 25 km with that package.')).toBeVisible();
  await dirPage.getByLabel('Max day rate').fill('40000');
  await dirPage.getByRole('button', { name: 'Find crew near me' }).click();
  await expect(row).toBeVisible();

  // Invite from the profile
  await row.click();
  await expect(dirPage.getByRole('heading', { name: 'Crew packages' })).toBeVisible();
  await dirPage.getByTestId('profile-packages').getByRole('button', { name: 'Invite' }).click();
  await expect(dirPage.getByTestId('profile-packages').getByRole('button', { name: 'Invited' })).toBeVisible();

  // The DoP's own profile edit still lists it for cleanup next run
  await dop.close();
  await director.close();
});

import { expect, test } from '@playwright/test';
import { createTeam, directorState, dopState, MakeTeam } from './make-helpers';

let team: MakeTeam;
test.beforeAll(async () => { team = await createTeam('workspace'); });

test('owner pins a call sheet in a department channel, crew confirms, read-only channel blocks crew', async ({ browser }) => {
  const owner = await browser.newContext({ storageState: directorState });
  const crew = await browser.newContext({ storageState: dopState });
  try {
    const o = await owner.newPage();
    await o.goto(`/make/${team.id}`);
    const channels = o.getByRole('navigation', { name: 'Channels' });
    for (const name of ['general', 'general-announcements', 'call-sheets-and-locations', 'camera-and-lighting', 'sound-and-art', 'dailies-and-files']) {
      await expect(channels.getByRole('button', { name: new RegExp(`# ${name}(?![-a-z])`) })).toBeVisible();
    }
    await channels.getByRole('button', { name: /# call-sheets-and-locations/ }).click();
    await o.getByLabel('Message to #call-sheets-and-locations').fill('/callsheet 06:30 Film City Gate 2 @19.1663,72.8526');
    await o.getByRole('button', { name: 'Send' }).click();
    const ownerCard = o.getByRole('group', { name: 'Call sheet' });
    await expect(ownerCard).toBeVisible();
    await expect(ownerCard).toContainText('06:30');
    await expect(ownerCard).toContainText('Film City Gate 2');
    await expect(o.getByLabel('Pinned call sheet')).toBeVisible();
    await expect(ownerCard.getByTestId('ack-count')).toHaveText('0 of 2');

    const c = await crew.newPage();
    await c.goto(`/make/${team.id}`);
    await c.getByRole('navigation', { name: 'Channels' }).getByRole('button', { name: /# call-sheets-and-locations/ }).click();
    const crewCard = c.getByRole('group', { name: 'Call sheet' });
    await expect(crewCard).toBeVisible();
    await crewCard.getByRole('button', { name: 'Got it' }).click();
    await expect(crewCard.getByRole('button', { name: 'Confirmed' })).toBeDisabled();
    await expect(crewCard.getByTestId('ack-count')).toHaveText('1 of 2');
    // the owner's card updates over the socket without a reload
    await expect(ownerCard.getByTestId('ack-count')).toHaveText('1 of 2');

    // read-only channel: crew sees the notice, no composer
    await c.getByRole('navigation', { name: 'Channels' }).getByRole('button', { name: /# general-announcements/ }).click();
    await expect(c.getByText('Only the team owner can post in #general-announcements.')).toBeVisible();
    await expect(c.getByLabel('Message to #general-announcements')).toHaveCount(0);

    // /gear from crew shows a gear alert row
    await c.getByRole('navigation', { name: 'Channels' }).getByRole('button', { name: /# camera-and-lighting/ }).click();
    await c.getByLabel('Message to #camera-and-lighting').fill('/gear 2 C-stands');
    await c.getByRole('button', { name: 'Send' }).click();
    await expect(c.getByRole('group', { name: 'Gear alert' })).toContainText('2 C-stands');
  } finally {
    await owner.close();
    await crew.close();
  }
});


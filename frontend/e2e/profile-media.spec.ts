import { expect, test } from '@playwright/test';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { api, Member, runMember, signIn } from './media-helpers';

// 1x1 PNG. The server converts it to WebP at 1080 and 400 px wide.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

function ffmpeg(): string {
  // The backend installs ffmpeg-static; the specs reuse that binary rather than adding another dependency.
  return process.env.FFMPEG_PATH || require(path.join(__dirname, '../../backend/node_modules/ffmpeg-static'));
}

function makeClip(file: string, seconds: number) {
  execFileSync(ffmpeg(), ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=5', '-t', String(seconds), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
}

test.describe('profile media', () => {
  // A member created for this run (shared with activity.spec): video uploads are capped at 5 starts a day per member,
  // so a seeded account would run out after a couple of local runs.
  let m: Member;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'konnect-e2e-'));

  test.beforeAll(async () => {
    m = await runMember('activity');
    // Start from an empty profile so the counts below are exact.
    for (const slot of [1, 2, 3, 4]) await api(m.token, 'DELETE', `/profile-media/${slot}`);
    makeClip(path.join(dir, 'ok.mp4'), 3);
    makeClip(path.join(dir, 'long.mp4'), 61);
    fs.writeFileSync(path.join(dir, 'fake.mp4'), 'this is plain text renamed to mp4\n'.repeat(20));
    fs.writeFileSync(path.join(dir, 'still.png'), PNG);
  });

  test.afterAll(async () => {
    for (const slot of [1, 2, 3, 4]) await api(m.token, 'DELETE', `/profile-media/${slot}`);
  });

  test.beforeEach(async ({ page }) => { await signIn(page, m); });

  test('upload 3 photos and a video through MinIO, see them on the profile with a poster', async ({ page, request }) => {
    await page.goto('/profile/edit');
    await expect(page.getByRole('heading', { name: 'Photos and video' })).toBeVisible();
    await expect(page.getByText('0 of 4 filled')).toBeVisible();
    for (const slot of [1, 2, 3]) {
      await page.locator(`#still-${slot}`).setInputFiles(path.join(dir, 'still.png'));
      await expect(page.getByText(`Photo ${slot} saved.`)).toBeVisible();
    }
    await expect(page.getByText('3 of 4 filled')).toBeVisible();
    await page.locator('#video-file').setInputFiles(path.join(dir, 'ok.mp4'));
    await expect(page.getByText('Video saved.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('4 of 4 filled')).toBeVisible();

    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Photos and video' })).toBeVisible();
    await expect(page.getByRole('img', { name: /^Photo [123]$/ })).toHaveCount(3);
    const video = page.locator('video[aria-label="Profile video"]');
    await expect(video).toHaveAttribute('preload', 'none');
    await expect(video).toHaveAttribute('controls', '');
    const poster = await video.getAttribute('poster');
    expect(poster).toBeTruthy();
    const posterRes = await request.get(poster!);
    expect(posterRes.status()).toBe(200);
    expect(posterRes.headers()['content-type']).toContain('image/jpeg');
  });

  test('a video over 60 seconds and a fake video are refused with a plain message', async ({ page }) => {
    await page.goto('/profile/edit');
    await expect(page.getByText(/\d of 4 filled/)).toBeVisible();
    await page.locator('#video-file').setInputFiles(path.join(dir, 'long.mp4'));
    await expect(page.getByRole('alert').filter({ hasText: 'That video is 61 seconds. The limit is 60.' })).toBeVisible();
    await page.locator('#video-file').setInputFiles(path.join(dir, 'fake.mp4'));
    await expect(page.getByRole('alert').filter({ hasText: /not an MP4|could not read/i })).toBeVisible({ timeout: 30_000 });
  });

  test('removing a photo asks first and Esc cancels', async ({ page }) => {
    await page.goto('/profile/edit');
    await expect(page.getByText(/\d of 4 filled/)).toBeVisible();
    await page.getByRole('button', { name: 'Remove' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});

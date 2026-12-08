import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ffmpegPath } from '../src/media/ffmpeg';

/** Where globalSetup puts the generated test clips. Nothing here is committed. */
export const CLIP_DIR = path.join(os.tmpdir(), 'konnect-test-clips');

function make(name: string, args: string[]): void {
  const out = path.join(CLIP_DIR, name);
  if (fs.existsSync(out) && fs.statSync(out).size > 0) return;
  const r = spawnSync(ffmpegPath(), ['-y', '-v', 'error', ...args, out], { encoding: 'utf-8', timeout: 120_000 });
  if (r.status !== 0) throw new Error(`ffmpeg could not make ${name}: ${r.stderr}`);
}

const video = (seconds: number) => [
  '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=5', '-t', String(seconds),
];

/** Generate the small clips the profile-media tests upload. */
export function makeTestClips(): void {
  fs.mkdirSync(CLIP_DIR, { recursive: true });
  const h264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];
  make('h264-59s.mp4', [...video(59), ...h264]);
  make('h264-61s.mp4', [...video(61), ...h264]);
  make('h264-aac-3s.mp4', [...video(3), '-f', 'lavfi', '-i', 'sine=frequency=440', '-shortest', ...h264, '-c:a', 'aac']);
  make('hevc-3s.mp4', [...video(3), '-c:v', 'libx265', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1']);
  make('audio-only.mp4', ['-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '3', '-c:a', 'aac']);
  make('hd-4k-2s.mp4', ['-f', 'lavfi', '-i', 'testsrc=size=2560x1440:rate=2', '-t', '2', ...h264]);
  const fake = path.join(CLIP_DIR, 'not-a-video.mp4');
  if (!fs.existsSync(fake)) fs.writeFileSync(fake, 'This is a text file that has been renamed to .mp4\n'.repeat(50));
}

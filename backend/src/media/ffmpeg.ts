import { execFile } from 'child_process';

const TIMEOUT_MS = 20_000;

/** Bundled binaries by default (work on Windows without PATH changes); FFMPEG_PATH / FFPROBE_PATH override them. */
export function ffmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const bundled = require('ffmpeg-static') as string | null;
  if (!bundled) throw new Error('ffmpeg-static has no binary for this platform. Set FFMPEG_PATH.');
  return bundled;
}

export function ffprobePath(): string {
  if (process.env.FFPROBE_PATH) return process.env.FFPROBE_PATH;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('ffprobe-static').path as string;
}

function run(bin: string, args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024, encoding: 'buffer', windowsHide: true }, (err, stdout) => {
      if (err) return reject(err);
      resolve(stdout);
    });
  });
}

export interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  duration?: string;
}
export interface ProbeResult {
  streams: ProbeStream[];
  format: { duration?: string };
}

/** Run ffprobe against a (presigned) URL or a local path. Throws on timeout or unreadable input. */
export async function probe(input: string): Promise<ProbeResult> {
  const out = await run(ffprobePath(), [
    '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', input,
  ]);
  return JSON.parse(out.toString('utf8')) as ProbeResult;
}

/** One JPEG frame, 720 px wide, taken `atSeconds` into the video. */
export async function posterFrame(input: string, atSeconds: number): Promise<Buffer> {
  const out = await run(ffmpegPath(), [
    '-v', 'error', '-ss', String(atSeconds), '-i', input, '-frames:v', '1',
    '-vf', 'scale=720:-2', '-f', 'image2', '-c:v', 'mjpeg', '-q:v', '4', 'pipe:1',
  ]);
  if (out.length === 0) throw new Error('ffmpeg produced no frame');
  return out;
}

import { parseSafeHttpsUrl } from './url';

export type LinkPlatform = 'imdb' | 'youtube' | 'instagram' | 'vimeo' | 'website';

const PLATFORM_HOSTS: [LinkPlatform, string[]][] = [
  ['imdb', ['imdb.com']],
  ['youtube', ['youtube.com', 'youtu.be']],
  ['instagram', ['instagram.com']],
  ['vimeo', ['vimeo.com']],
];

/** Platform from the hostname only: the host must be the domain or a subdomain of it. */
export function detectPlatform(hostname: string): LinkPlatform {
  const host = hostname.toLowerCase();
  for (const [platform, domains] of PLATFORM_HOSTS) {
    if (domains.some((d) => host === d || host.endsWith(`.${d}`))) return platform;
  }
  return 'website';
}

export function classifyLink(url: string): { url: string; platform: LinkPlatform } | null {
  const safe = parseSafeHttpsUrl(url);
  return safe ? { url: safe.url, platform: detectPlatform(safe.hostname) } : null;
}

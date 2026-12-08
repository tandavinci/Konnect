import net from 'net';

export interface SafeUrl {
  url: string;
  hostname: string;
}

/**
 * Accept only plain https links to public hostnames: no credentials, no localhost,
 * no IP literals, no single-label hosts. Returns null when the value is not acceptable.
 */
export function parseSafeHttpsUrl(value: string, maxLength = 500): SafeUrl | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) return null;
  if (/[\s\u0000-\u001f]/.test(value)) return null;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host.includes('.') && !host.includes(':')) return null; // localhost, intranet names
  if (host === 'localhost' || host.endsWith('.localhost')) return null;
  if (net.isIP(host) !== 0) return null;
  return { url: u.toString(), hostname: host };
}

/** RFC 5545 helpers for one-event calendars. No dependencies. */

export interface IcsCall {
  uid: string;
  title: string;
  startsAt: Date;
  durationMin: number;
  joinUrl: string;
  notes?: string | null;
  sequence: number;
  cancelled?: boolean;
  stamp?: Date;
}

/** TEXT values: escape backslash, semicolon, comma and newlines. */
export function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
}

/** Fold a content line at 75 octets (not characters), continuing with CRLF + one space. */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const size = Buffer.byteLength(ch, 'utf8');
    if (bytes + size > limit) {
      parts.push(current);
      current = ' ';
      bytes = 1;
      limit = 75;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n');
}

/** UTC date-time, e.g. 20260131T093000Z. */
export function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function buildIcs(call: IcsCall): string {
  const end = new Date(call.startsAt.getTime() + call.durationMin * 60_000);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Konnect//Make//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${call.uid}`,
    `DTSTAMP:${icsDate(call.stamp || new Date())}`,
    `DTSTART:${icsDate(call.startsAt)}`,
    `DTEND:${icsDate(end)}`,
    `SEQUENCE:${call.sequence}`,
    `SUMMARY:${escapeText(call.title)}`,
    `DESCRIPTION:${escapeText([call.notes, `Join: ${call.joinUrl}`].filter(Boolean).join('\n'))}`,
    `LOCATION:${escapeText(call.joinUrl)}`,
    `URL:${call.joinUrl}`,
    `STATUS:${call.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** "Add to Google Calendar" template link. */
export function googleTemplateUrl(call: IcsCall): string {
  const end = new Date(call.startsAt.getTime() + call.durationMin * 60_000);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: call.title,
    dates: `${icsDate(call.startsAt)}/${icsDate(end)}`,
    details: [call.notes, `Join: ${call.joinUrl}`].filter(Boolean).join('\n'),
    location: call.joinUrl,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export type CallProvider = 'google_meet' | 'zoom' | 'external';

/** Provider from the host of a pasted https link. Returns null for anything that is not a valid https URL. */
export function providerForUrl(raw: string): CallProvider | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || !u.hostname || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (host === 'meet.google.com') return 'google_meet';
  if (host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com')) return 'zoom';
  return 'external';
}

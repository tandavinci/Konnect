// Date helpers for YYYY-MM-DD fields. Local time, since crews think in local days.
export function isoDate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

export function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00`);
  return !Number.isNaN(d.getTime()) && isoDate(d) === s;
}

// API dates arrive as ISO timestamps or plain dates. Show them as "12 Jan 2025".
export function shortDate(value: string): string {
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

// Value for a date input from an API date (plain date or ISO timestamp), in local time.
export function toInputDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value.slice(0, 10) : isoDate(d);
}

// "18,000 INR/day" -> 18000. Returns 0 when there is no number to read.
export function rateNumber(rate: string | null | undefined): number {
  const m = (rate || '').replace(/,/g, '').match(/\d+/);
  return m ? parseInt(m[0], 10) : 0;
}

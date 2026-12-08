import { Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { AUTH_DIR } from './global-setup';

const API = process.env.NEXT_PUBLIC_API_URL!;

export function tokenOf(name: 'director' | 'dop'): string {
  const state = JSON.parse(fs.readFileSync(path.join(AUTH_DIR, `${name}.json`), 'utf8'));
  return state.origins[0].localStorage.find((x: { name: string }) => x.name === 'access_token').value;
}

export async function api(token: string, method: string, route: string, body?: object) {
  const res = await fetch(`${API}/api/v1${route}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
}

export async function interestIds(slugs: string[]): Promise<number[]> {
  const list = (await (await fetch(`${API}/api/v1/interests`)).json()).data as { id: number; slug: string }[];
  return slugs.map((s) => list.find((i) => i.slug === s)!.id);
}

export interface Member { token: string; refresh: string; id: string }

/**
 * A brand new member who has picked three interests, so the feed has something to rank and no daily
 * counters (ad caps, seen posts) from earlier runs. Registration is rate limited, so create one per spec file.
 */
export async function createMember(label: string): Promise<Member> {
  const email = `e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const res = await fetch(`${API}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'demo123456', full_name: `E2E ${label}` }),
  });
  const body: any = await res.json();
  if (res.status !== 201 && res.status !== 200) throw new Error(`register failed: HTTP ${res.status} ${JSON.stringify(body)}`);
  const { access_token, refresh_token } = body.data;
  const picks = await interestIds(['topic-lighting', 'topic-gear', 'genre-drama']);
  const put = await api(access_token, 'PUT', '/interests/me', { interest_ids: picks });
  if (put.status !== 200) throw new Error(`interests failed: HTTP ${put.status}`);
  return { token: access_token, refresh: refresh_token, id: body.data.user.id };
}

const runId = () => JSON.parse(fs.readFileSync(path.join(AUTH_DIR, 'run.json'), 'utf8')).run as number;

/** One member per label per run, shared by both colour-scheme projects. Registration is limited to 10 per 15 minutes. */
export async function runMember(label: string): Promise<Member> {
  const file = path.join(AUTH_DIR, `member-${label}.json`);
  if (fs.existsSync(file)) {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.run === runId()) return saved.member as Member;
  }
  const member = await createMember(label);
  fs.writeFileSync(file, JSON.stringify({ run: runId(), member }));
  return member;
}

/** Sign the browser in as this member before the first page loads. */
export async function signIn(page: Page, m: Member): Promise<void> {
  await page.addInitScript(([a, r]) => {
    localStorage.setItem('access_token', a);
    localStorage.setItem('refresh_token', r);
  }, [m.token, m.refresh]);
}
/**
 * Enough tagged posts that a new member's first page has more than 5 organic items. Done once per run, by the
 * seeded director (dop if the director has hit the daily post cap).
 */
export async function seedPosts(count = 10): Promise<void> {
  const file = path.join(AUTH_DIR, 'posts.json');
  if (fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).run === runId()) return;
  const tags = await interestIds(['topic-lighting', 'topic-gear']);
  let author = tokenOf('director');
  for (let i = 0; i < count; i++) {
    const body = { body: `E2E lighting note ${Date.now()}-${i}`, interest_ids: tags };
    let r = await api(author, 'POST', '/posts', body);
    if (r.status === 429 && author === tokenOf('director')) {
      author = tokenOf('dop');
      r = await api(author, 'POST', '/posts', body);
    }
    if (r.status !== 201) throw new Error(`could not seed posts: HTTP ${r.status}. Clear the daily:post_create:* Redis keys.`);
  }
  fs.writeFileSync(file, JSON.stringify({ run: runId() }));
}
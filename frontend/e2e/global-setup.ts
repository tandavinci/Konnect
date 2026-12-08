import fs from 'fs';
import path from 'path';

export const AUTH_DIR = path.join(__dirname, '.auth');
export const PASSWORD = 'demo123456';
export const USERS = {
  director: 'director@demo.com',
  dop: 'dop@demo.com',
} as const;

/**
 * Sign in once per seeded user through the API and save the tokens as browser
 * storage state, so specs start logged in without spending the sign-in limit.
 */
export default async function globalSetup(): Promise<void> {
  const api = process.env.NEXT_PUBLIC_API_URL;
  if (!api) throw new Error('Set NEXT_PUBLIC_API_URL (frontend/.env.local) so the specs know where the API is.');
  const origin = `http://localhost:${Number(process.env.E2E_PORT || 3000)}`;

  fs.mkdirSync(AUTH_DIR, { recursive: true });
  // Marks this run so helpers create their own members and posts once per run (see media-helpers.ts).
  fs.writeFileSync(path.join(AUTH_DIR, 'run.json'), JSON.stringify({ run: Date.now() }));
  for (const [name, email] of Object.entries(USERS)) {
    const res = await fetch(`${api}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    const body: any = await res.json().catch(() => null);
    if (res.status !== 200) {
      throw new Error(
        `Login as ${email} failed with HTTP ${res.status}. Seed the database (npm run seed in backend) and clear the rl:auth:* Redis keys if you hit the limit. ${JSON.stringify(body)}`
      );
    }
    const state = {
      cookies: [],
      origins: [
        {
          origin,
          localStorage: [
            { name: 'access_token', value: body.data.access_token },
            { name: 'refresh_token', value: body.data.refresh_token },
          ],
        },
      ],
    };
    fs.writeFileSync(path.join(AUTH_DIR, `${name}.json`), JSON.stringify(state));
  }
}

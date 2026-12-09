import { createHash, randomBytes } from 'crypto';
import { query } from '../config/database';
import { redis, isRedisConnected } from '../config/redis';
import { AppError } from '../middleware/errorHandler';
import { decryptToken, encryptToken } from '../utils/tokenCrypto';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const STATE_TTL_S = 600;

function googleConfig() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_OAUTH_REDIRECT_URI;
  const key = process.env.CALENDAR_TOKEN_ENC_KEY;
  if (!clientId || !clientSecret || !redirectUri || !key || Buffer.from(key, 'base64').length !== 32) {
    throw new AppError(503, 'Google Calendar is not set up on this server yet. You can still download the .ics file.', 'CALENDAR_NOT_CONFIGURED');
  }
  return { clientId, clientSecret, redirectUri };
}

function isConfigured(): boolean {
  try {
    googleConfig();
    return true;
  } catch {
    return false;
  }
}

const b64url = (b: Buffer) => b.toString('base64url');

export class CalendarService {
  async status(userId: string) {
    const r = await query(`SELECT google_email, connected_at FROM calendar_connections WHERE user_id = $1`, [userId]);
    return {
      configured: isConfigured(),
      connected: r.rows.length > 0,
      provider: 'google',
      google_email: r.rows[0]?.google_email || null,
      connected_at: r.rows[0]?.connected_at || null,
    };
  }

  /** Start OAuth: authorization code + PKCE, state bound to this user in Redis for 10 minutes. */
  async connectUrl(userId: string, returnTo: 'web' | 'app' = 'web') {
    const cfg = googleConfig();
    if (!isRedisConnected()) {
      throw new AppError(503, 'Connecting is temporarily unavailable. Try again in a minute.', 'RATE_LIMIT_UNAVAILABLE');
    }
    const state = b64url(randomBytes(24));
    const verifier = b64url(randomBytes(48));
    const challenge = b64url(createHash('sha256').update(verifier).digest());
    try {
      await redis.set(`cal:state:${state}`, JSON.stringify({ userId, verifier, returnTo }), 'EX', STATE_TTL_S);
    } catch {
      throw new AppError(503, 'Connecting is temporarily unavailable. Try again in a minute.', 'RATE_LIMIT_UNAVAILABLE');
    }
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      response_type: 'code',
      scope: `${CALENDAR_SCOPE} openid email`,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
    });
    return { url: `${AUTH_URL}?${params.toString()}` };
  }

  /** Finish OAuth. Returns where to send the browser next. */
  async handleCallback(code: string, state: string): Promise<{ returnTo: 'web' | 'app'; ok: boolean }> {
    const cfg = googleConfig();
    if (!isRedisConnected()) throw new AppError(503, 'Connecting is temporarily unavailable.', 'RATE_LIMIT_UNAVAILABLE');
    const key = `cal:state:${state}`;
    const raw = await redis.get(key);
    if (!raw) throw new AppError(400, 'That connect link expired. Start again from Settings.', 'STATE_EXPIRED');
    await redis.del(key); // one use
    const saved = JSON.parse(raw) as { userId: string; verifier: string; returnTo: 'web' | 'app' };
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: cfg.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: saved.verifier,
      }).toString(),
    });
    if (!res.ok) return { returnTo: saved.returnTo, ok: false };
    const tok = (await res.json()) as { refresh_token?: string; scope?: string; id_token?: string };
    if (!tok.refresh_token || !(tok.scope || '').includes(CALENDAR_SCOPE)) return { returnTo: saved.returnTo, ok: false };
    let email: string | null = null;
    try {
      email = JSON.parse(Buffer.from((tok.id_token || '').split('.')[1] || '', 'base64url').toString('utf8')).email || null;
    } catch {
      email = null;
    }
    const enc = encryptToken(tok.refresh_token);
    await query(
      `INSERT INTO calendar_connections (user_id, refresh_token_enc, token_iv, token_tag, scope, google_email, connected_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (user_id) DO UPDATE SET refresh_token_enc = EXCLUDED.refresh_token_enc, token_iv = EXCLUDED.token_iv,
         token_tag = EXCLUDED.token_tag, scope = EXCLUDED.scope, google_email = EXCLUDED.google_email, connected_at = NOW()`,
      [saved.userId, enc.ciphertext, enc.iv, enc.tag, tok.scope || null, email]
    );
    return { returnTo: saved.returnTo, ok: true };
  }

  /** Revoke at Google (best effort) and delete the stored token. */
  async disconnect(userId: string) {
    const r = await query(`SELECT refresh_token_enc, token_iv, token_tag FROM calendar_connections WHERE user_id = $1`, [userId]);
    if (r.rows.length > 0) {
      try {
        const token = decryptToken({ ciphertext: r.rows[0].refresh_token_enc, iv: r.rows[0].token_iv, tag: r.rows[0].token_tag });
        await fetch(REVOKE_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token }).toString(),
        });
      } catch {
        // The row is deleted either way; revoking can also be done in the Google account.
      }
    }
    await query(`DELETE FROM calendar_connections WHERE user_id = $1`, [userId]);
    await query(`DELETE FROM make_call_calendar_events WHERE user_id = $1`, [userId]);
    return { disconnected: true };
  }

  private async accessToken(userId: string): Promise<string> {
    const cfg = googleConfig();
    const r = await query(`SELECT refresh_token_enc, token_iv, token_tag FROM calendar_connections WHERE user_id = $1`, [userId]);
    if (r.rows.length === 0) throw new Error('not connected');
    const refresh = decryptToken({ ciphertext: r.rows[0].refresh_token_enc, iv: r.rows[0].token_iv, tag: r.rows[0].token_tag });
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: refresh,
        grant_type: 'refresh_token',
      }).toString(),
    });
    if (!res.ok) throw new Error(`Google refused the saved connection (${res.status}). Reconnect in Settings.`);
    return ((await res.json()) as { access_token: string }).access_token;
  }

  private eventBody(call: any) {
    const start = new Date(call.starts_at);
    const end = new Date(start.getTime() + call.duration_min * 60_000);
    return {
      summary: call.title,
      description: [call.notes, `Join: ${call.join_url}`].filter(Boolean).join('\n'),
      location: call.join_url,
      start: { dateTime: start.toISOString(), timeZone: 'UTC' },
      end: { dateTime: end.toISOString(), timeZone: 'UTC' },
      source: { title: 'Konnect Make', url: call.join_url },
      extendedProperties: { private: { konnectCallId: call.id } },
    };
  }

  /**
   * Write the call into the primary calendar of every connected active team member.
   * Each member's result is stored in make_call_calendar_events; errors never throw.
   */
  async syncCall(callId: string): Promise<void> {
    if (!isConfigured()) return;
    const c = await query(`SELECT * FROM make_calls WHERE id = $1`, [callId]);
    const call = c.rows[0];
    if (!call) return;
    const members = await query(
      `SELECT cc.user_id FROM calendar_connections cc
       JOIN team_members tm ON tm.user_id = cc.user_id AND tm.team_id = $1 AND tm.status = 'active'`,
      [call.team_id]
    );
    for (const m of members.rows) {
      await this.syncOne(call, m.user_id).catch(() => {});
    }
  }

  private async record(callId: string, userId: string, status: string, eventId: string | null, error: string | null) {
    await query(
      `INSERT INTO make_call_calendar_events (call_id, user_id, google_event_id, status, last_error, synced_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (call_id, user_id) DO UPDATE SET google_event_id = COALESCE(EXCLUDED.google_event_id, make_call_calendar_events.google_event_id),
         status = EXCLUDED.status, last_error = EXCLUDED.last_error, synced_at = NOW()`,
      [callId, userId, eventId, status, error ? error.slice(0, 500) : null]
    );
  }

  private async syncOne(call: any, userId: string): Promise<void> {
    try {
      const token = await this.accessToken(userId);
      const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
      const prev = await query(`SELECT google_event_id FROM make_call_calendar_events WHERE call_id = $1 AND user_id = $2`, [call.id, userId]);
      let eventId: string | null = prev.rows[0]?.google_event_id || null;

      // Idempotence: look for an event we already wrote for this call.
      if (!eventId) {
        const found = await fetch(`${EVENTS_URL}?${new URLSearchParams({ privateExtendedProperty: `konnectCallId=${call.id}` })}`, { headers });
        if (found.ok) eventId = ((await found.json()) as { items?: Array<{ id: string }> }).items?.[0]?.id || null;
      }

      if (call.status === 'cancelled') {
        if (eventId) {
          const del = await fetch(`${EVENTS_URL}/${encodeURIComponent(eventId)}`, { method: 'DELETE', headers });
          if (!del.ok && del.status !== 404 && del.status !== 410) throw new Error(`Google answered ${del.status} when removing the event.`);
        }
        await this.record(call.id, userId, 'deleted', eventId, null);
        return;
      }

      const body = JSON.stringify(this.eventBody(call));
      let res: Response | null = null;
      if (eventId) {
        res = await fetch(`${EVENTS_URL}/${encodeURIComponent(eventId)}`, { method: 'PUT', headers, body });
        if (res.status === 404 || res.status === 410) { eventId = null; res = null; }
      }
      if (!res) res = await fetch(EVENTS_URL, { method: 'POST', headers, body });
      if (!res.ok) throw new Error(`Google answered ${res.status} when saving the event.`);
      const saved = (await res.json()) as { id: string };
      await this.record(call.id, userId, 'synced', saved.id, null);
    } catch (err: any) {
      await this.record(call.id, userId, 'error', null, err?.message || 'Sync failed').catch(() => {});
    }
  }
}

export const calendarService = new CalendarService();

import { query } from '../config/database';

export interface PushPayload {
  title: string;
  body?: string;
  /** Delivered to the app. Clients route taps on data.type. */
  data: Record<string, any>;
  notificationId?: string;
  /** Emergency dispatch: high priority on its own Android channel. */
  urgent?: boolean;
}

interface ExpoTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

const BATCH_SIZE = 100;
const EXPO_TIMEOUT_MS = 10000;

function pushUrl(): string {
  return process.env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push/send';
}

export class PushService {
  async registerToken(userId: string, token: string, platform: string) {
    // A device token belongs to one account at a time: drop it from anyone else first.
    await query(`DELETE FROM push_tokens WHERE token = $1 AND user_id <> $2`, [token, userId]);
    const result = await query(
      `INSERT INTO push_tokens (user_id, token, platform)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, token) DO UPDATE SET platform = $3, updated_at = NOW()
       RETURNING id, token, platform, updated_at`,
      [userId, token, platform]
    );
    return result.rows[0];
  }

  async removeToken(userId: string, token: string) {
    const result = await query(`DELETE FROM push_tokens WHERE user_id = $1 AND token = $2`, [userId, token]);
    return (result.rowCount ?? 0) > 0;
  }

  /**
   * Send a push to every device the user registered and persist one
   * push_deliveries row per token. Never throws: failures are recorded.
   */
  async sendToUser(userId: string, payload: PushPayload): Promise<void> {
    try {
      const tokens = (await query(`SELECT token FROM push_tokens WHERE user_id = $1`, [userId])).rows.map(
        (r: { token: string }) => r.token
      );
      for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
        await this.sendBatch(userId, tokens.slice(i, i + BATCH_SIZE), payload);
      }
    } catch (err: any) {
      console.error('Push dispatch failed:', err.message);
    }
  }

  private async sendBatch(userId: string, tokens: string[], payload: PushPayload) {
    const messages = tokens.map((to) => ({
      to,
      title: payload.title,
      body: payload.body,
      sound: 'default',
      priority: 'high',
      channelId: payload.urgent ? 'urgent' : 'default',
      data: { ...payload.data, notification_id: payload.notificationId },
    }));

    let tickets: ExpoTicket[] | null = null;
    let failure = '';
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (process.env.EXPO_ACCESS_TOKEN) {
        headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
      }
      const res = await fetch(pushUrl(), {
        method: 'POST',
        headers,
        body: JSON.stringify(messages),
        signal: AbortSignal.timeout(EXPO_TIMEOUT_MS),
      });
      if (!res.ok) {
        failure = `Expo push API returned HTTP ${res.status}`;
      } else {
        const json: any = await res.json();
        if (Array.isArray(json?.data)) tickets = json.data;
        else failure = 'Expo push API returned an unexpected response';
      }
    } catch (err: any) {
      failure = `Expo push API unreachable: ${err.message}`;
    }

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const ticket = tickets?.[i];
      const ok = ticket?.status === 'ok';
      const error = ok ? null : ticket?.details?.error || ticket?.message || failure || 'No ticket returned';
      await query(
        `INSERT INTO push_deliveries (notification_id, user_id, token, ticket_id, status, error)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [payload.notificationId || null, userId, token, ticket?.id || null, ok ? 'ok' : 'error', error]
      );
      if (ticket?.details?.error === 'DeviceNotRegistered') {
        await query(`DELETE FROM push_tokens WHERE user_id = $1 AND token = $2`, [userId, token]);
      }
    }
  }
}

export const pushService = new PushService();

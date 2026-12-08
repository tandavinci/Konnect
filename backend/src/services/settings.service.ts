import { query } from '../config/database';

export interface UserSettings {
  intent: 'crew' | 'recruiter' | 'both';
  theme: 'system' | 'light' | 'dark';
  interests_completed_at: string | null;
  interests_skipped_at: string | null;
  tracking_consent: boolean;
  tracking_consent_at: string | null;
  updated_at: string;
}

const COLUMNS = `intent, theme, interests_completed_at, interests_skipped_at,
                 tracking_consent, tracking_consent_at, updated_at`;

export class SettingsService {
  /** Read the live row. A user without one (created outside register) gets the defaults. */
  async get(userId: string): Promise<UserSettings> {
    await query(`INSERT INTO user_settings (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, [userId]);
    const result = await query(`SELECT ${COLUMNS} FROM user_settings WHERE user_id = $1`, [userId]);
    return result.rows[0];
  }

  async update(
    userId: string,
    patch: { intent?: UserSettings['intent']; theme?: UserSettings['theme']; tracking_consent?: boolean }
  ): Promise<UserSettings> {
    await this.get(userId);
    // Consent timestamp moves only when the consent value actually changes.
    const result = await query(
      `UPDATE user_settings SET
         intent = COALESCE($2, intent),
         theme = COALESCE($3, theme),
         tracking_consent_at = CASE
           WHEN $4::boolean IS NOT NULL AND $4::boolean IS DISTINCT FROM tracking_consent THEN NOW()
           ELSE tracking_consent_at END,
         tracking_consent = COALESCE($4::boolean, tracking_consent),
         updated_at = NOW()
       WHERE user_id = $1
       RETURNING ${COLUMNS}`,
      [userId, patch.intent ?? null, patch.theme ?? null, patch.tracking_consent ?? null]
    );
    return result.rows[0];
  }
}

export const settingsService = new SettingsService();

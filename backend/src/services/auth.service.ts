import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { query } from '../config/database';
import { config } from '../config';
import { AppError } from '../middleware/errorHandler';
import { AuthPayload } from '../middleware/auth';
import { settingsService } from './settings.service';

const SALT_ROUNDS = 10;

export class AuthService {
  /**
   * Register a new user account.
   */
  async register(data: { email: string; password: string; full_name: string }) {
    // Check if user already exists
    const existing = await query(`SELECT id FROM users WHERE email = $1`, [data.email]);
    if (existing.rows.length > 0) {
      throw new AppError(409, 'There\'s already an account with that email. Log in instead.', 'EMAIL_EXISTS');
    }

    // Hash password
    const passwordHash = await bcrypt.hash(data.password, SALT_ROUNDS);

    // Create user
    const result = await query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ($1, $2, $3)
       RETURNING id, email, full_name, account_tier, total_raves, created_at`,
      [data.email, passwordHash, data.full_name]
    );

    const user = result.rows[0];
    await query(`INSERT INTO user_settings (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, [user.id]);

    // Generate tokens
    const tokens = await this.generateTokenPair(user);

    return {
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        account_tier: user.account_tier,
        total_raves: user.total_raves,
        created_at: user.created_at,
      },
      ...tokens,
    };
  }

  /**
   * Authenticate a user with email/password.
   */
  async login(email: string, password: string) {
    const result = await query(
      `SELECT id, email, password_hash, full_name, account_tier, total_raves, created_at
       FROM users WHERE email = $1`,
      [email]
    );

    if (result.rows.length === 0) {
      throw new AppError(401, 'That email and password don\'t match. Check both and try again.', 'INVALID_CREDENTIALS');
    }

    const user = result.rows[0];

    // Verify password
    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      throw new AppError(401, 'That email and password don\'t match. Check both and try again.', 'INVALID_CREDENTIALS');
    }

    // Drop this user's expired refresh tokens, then start a new token family
    await query(`DELETE FROM refresh_tokens WHERE user_id = $1 AND expires_at < NOW()`, [user.id]);
    const tokens = await this.generateTokenPair(user);

    return {
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        account_tier: user.account_tier,
        total_raves: user.total_raves,
        created_at: user.created_at,
      },
      ...tokens,
    };
  }

  /**
   * Refresh access token using a valid refresh token.
   * Implements refresh token rotation for security.
   */
  async refreshToken(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);

    // Find the token. Used tokens are kept until they expire so a replay can be detected.
    const tokenResult = await query(
      `SELECT rt.id, rt.user_id, rt.family_id, rt.expires_at, rt.used_at, rt.revoked_at,
              u.email, u.full_name, u.account_tier, u.total_raves
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = $1`,
      [tokenHash]
    );

    if (tokenResult.rows.length === 0) {
      throw new AppError(401, 'Your session is no longer valid. Log in again.', 'INVALID_REFRESH_TOKEN');
    }

    const tokenRecord = tokenResult.rows[0];

    // Reuse: this token was already exchanged (or its family revoked). Someone may hold a
    // stolen copy, so revoke every token in the family and force a fresh login.
    if (tokenRecord.used_at || tokenRecord.revoked_at) {
      await this.revokeFamily(tokenRecord.family_id);
      throw new AppError(401, 'This session was already refreshed elsewhere, so we signed it out. Log in again.', 'REFRESH_TOKEN_REUSED');
    }

    // Check expiration
    if (new Date(tokenRecord.expires_at) < new Date()) {
      await query(`DELETE FROM refresh_tokens WHERE id = $1`, [tokenRecord.id]);
      throw new AppError(401, 'Your session has expired. Log in again.', 'REFRESH_TOKEN_EXPIRED');
    }

    // Rotation: mark as used. The WHERE clause makes this atomic, so of two parallel
    // requests with the same token only one wins; the other is treated as reuse.
    const marked = await query(
      `UPDATE refresh_tokens SET used_at = NOW()
       WHERE id = $1 AND used_at IS NULL AND revoked_at IS NULL
       RETURNING id`,
      [tokenRecord.id]
    );
    if (marked.rows.length === 0) {
      await this.revokeFamily(tokenRecord.family_id);
      throw new AppError(401, 'This session was already refreshed elsewhere, so we signed it out. Log in again.', 'REFRESH_TOKEN_REUSED');
    }
    // Generate new token pair
    const user = {
      id: tokenRecord.user_id,
      email: tokenRecord.email,
      full_name: tokenRecord.full_name,
      account_tier: tokenRecord.account_tier,
      total_raves: tokenRecord.total_raves,
    };

    const tokens = await this.generateTokenPair(user, tokenRecord.family_id);

    return {
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        account_tier: user.account_tier,
        total_raves: user.total_raves,
      },
      ...tokens,
    };
  }

  /**
   * Change user password.
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const result = await query(`SELECT password_hash FROM users WHERE id = $1`, [userId]);
    if (result.rows.length === 0) {
      throw new AppError(404, 'We couldn\'t find that account.', 'USER_NOT_FOUND');
    }

    const isValid = await bcrypt.compare(currentPassword, result.rows[0].password_hash);
    if (!isValid) {
      throw new AppError(401, 'Your current password is wrong. Check it and try again.', 'INVALID_PASSWORD');
    }

    const newHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await query(`UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`, [newHash, userId]);

    // Invalidate all refresh tokens for this user
    await query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId]);

    return { message: 'Password changed' };
  }

  /**
   * Logout - invalidate all refresh tokens for the user.
   */
  async logout(userId: string) {
    await query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId]);
    return { message: 'Logged out' };
  }

  /**
   * Get current user info from token.
   */
  async getMe(userId: string) {
    const result = await query(
      `SELECT u.id, u.email, u.full_name, u.account_tier, u.total_raves, u.created_at,
              up.bio, up.headshot_url, up.portfolio_urls,
              up.primary_craft_id, up.secondary_craft_id,
              ct.craft_name AS primary_craft, ct.department AS primary_department,
              ul.home_city, ul.home_state,
              EXISTS (SELECT 1 FROM identity_verifications iv WHERE iv.user_id = u.id AND iv.status = 'verified') AS verified
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       LEFT JOIN user_locations ul ON ul.user_id = u.id
       WHERE u.id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'We couldn\'t find that account.', 'USER_NOT_FOUND');
    }

    return { ...result.rows[0], settings: await settingsService.get(userId) };
  }

  // --- Private helpers ---

  private async revokeFamily(familyId: string) {
    await query(
      `UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL`,
      [familyId]
    );
  }

  private async generateTokenPair(
    user: { id: string; email: string; account_tier: number; total_raves: number },
    familyId?: string
  ) {
    const payload: AuthPayload = {
      userId: user.id,
      email: user.email,
      accountTier: user.account_tier,
      totalRaves: user.total_raves,
    };

    const accessToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn,
    } as jwt.SignOptions);

    // Generate refresh token
    const refreshToken = crypto.randomBytes(40).toString('hex');
    const refreshTokenHash = this.hashToken(refreshToken);

    // Calculate expiry (30 days)
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

    // Store hashed refresh token
    await query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, family_id)
       VALUES ($1, $2, $3, COALESCE($4::uuid, uuid_generate_v4()))`,
      [user.id, refreshTokenHash, expiresAt.toISOString(), familyId || null]
    );

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: config.jwt.expiresIn,
    };
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }
}

export const authService = new AuthService();

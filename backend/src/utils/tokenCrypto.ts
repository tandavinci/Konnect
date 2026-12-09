import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { AppError } from '../middleware/errorHandler';

/** 32-byte key from CALENDAR_TOKEN_ENC_KEY (base64). Missing or wrong size fails closed with 503. */
function encKey(): Buffer {
  const raw = process.env.CALENDAR_TOKEN_ENC_KEY;
  const key = raw ? Buffer.from(raw, 'base64') : Buffer.alloc(0);
  if (key.length !== 32) {
    throw new AppError(503, 'Calendar sync is not set up on this server yet.', 'CALENDAR_NOT_CONFIGURED');
  }
  return key;
}

export interface EncryptedToken {
  ciphertext: string;
  iv: string;
  tag: string;
}

/** AES-256-GCM. A fresh 12-byte IV per value. */
export function encryptToken(plain: string): EncryptedToken {
  const key = encKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
  };
}

export function decryptToken(enc: EncryptedToken): string {
  const key = encKey();
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(enc.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(enc.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(enc.ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

/** Signing secret for short-lived download links: derived from the JWT secret, scoped by purpose. */
function signKey(purpose: string): Buffer {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new AppError(503, 'Signing is not set up on this server.', 'NOT_CONFIGURED');
  return createHmac('sha256', secret).update(`konnect:${purpose}`).digest();
}

export function sign(purpose: string, payload: string): string {
  return createHmac('sha256', signKey(purpose)).update(payload).digest('base64url');
}

export function verifySignature(purpose: string, payload: string, signature: string): boolean {
  const expected = Buffer.from(sign(purpose, payload));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

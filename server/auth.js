import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(password, salt, 32), Buffer.from(hash, 'hex'));
}

const sign = (data, secret) => createHmac('sha256', secret).update(data).digest('base64url');

export function createToken(userId, secret) {
  const data = `${userId}.${Date.now() + SESSION_MS}`;
  return `${data}.${sign(data, secret)}`;
}

/** Returns the user id for a valid, unexpired token, else null. */
export function readToken(token, secret) {
  if (typeof token !== 'string') return null;
  const [userId, expires, signature] = token.split('.');
  if (!signature) return null;
  const expected = Buffer.from(sign(`${userId}.${expires}`, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return Number(expires) > Date.now() ? userId : null;
}

export const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: SESSION_MS,
};

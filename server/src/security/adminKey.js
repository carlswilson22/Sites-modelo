/**
 * server/src/security/adminKey.js
 * Validação em tempo constante da chave exclusiva da empresa fornecedora (ADMIN_API_KEY).
 */
import crypto from 'node:crypto';

export function adminKeyValid(req) {
  const expected = process.env.ADMIN_API_KEY || '';
  const given = String(req?.headers?.['x-admin-key'] || '');
  if (expected.length < 16 || given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

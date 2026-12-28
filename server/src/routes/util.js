/**
 * server/src/routes/util.js
 * Funções compartilhadas pelas rotas.
 */
import { logger } from '../logger.js';
import { getDb } from '../database/db.js';

export function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
  return true;
}

export function parseJson(value, fallback = null) {
  if (value == null || value === '') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

export function audit(user, action, entity, entityId, details, ip) {
  try {
    getDb().prepare(`
      INSERT INTO audit_logs (user_id, user_name, user_role, action, entity, entity_id, details, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(user?.id ?? null, user?.name || 'Sistema', user?.role || 'sistema', action, entity, String(entityId ?? ''),
      typeof details === 'object' ? JSON.stringify(details) : String(details || ''), ip || null);
  } catch (error) {
    logger.error('audit_write_failed', { message: String(error.message).slice(0, 300) });
  }
}


/** Senha: tamanho mínimo, sem espaços/controle, com letra e número (staff exige maiúscula e minúscula). */
export function validatePassword(password, min = 8) {
  if (typeof password !== 'string') return `A senha deve ter de ${min} a 128 caracteres.`;
  if (/[\u0000-\u001F\u007F]/.test(password) || /\s/.test(password)) {
    return 'A senha não pode conter espaços nem caracteres de controle.';
  }
  if (password.length < min || password.length > 128) return `A senha deve ter de ${min} a 128 caracteres.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'A senha deve ter letras e números.';
  if (min >= 10 && (!/[A-Z]/.test(password) || !/[a-z]/.test(password))) {
    return 'A senha deve incluir letras maiúsculas, minúsculas e números.';
  }
  return null;
}

export const isEmail = value => typeof value === 'string' && value.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

import { getDaysInStock } from '../../../packages/merchant-core/src/utils/vehicles.js';

/** Dias em estoque unificados pelo cálculo compartilhado no fuso America/Sao_Paulo. */
export const daysInStockSql = (alias = '') => {
  const prefix = alias ? `${alias}.` : '';
  return `COALESCE(CASE WHEN ${prefix}entry_date IS NOT NULL AND ${prefix}entry_date != '' THEN MAX(0, CAST(julianday('now', '-3 hours') - julianday(${prefix}entry_date) AS INTEGER)) END, ${prefix}days_in_stock + MAX(0, CAST(julianday('now') - julianday(${prefix}created_at) AS INTEGER)))`;
};
export function effectiveDaysInStock(row) {
  if (row?.entry_date) return getDaysInStock(row);
  if (row?.days_in_stock == null || !(Number(row.days_in_stock) > 0)) return null;
  const created = String(row.created_at || '');
  const since = Math.max(0, Math.floor((Date.now() - Date.parse(created.replace(' ', 'T') + (created.includes('Z') ? '' : 'Z'))) / 86400000));
  return Number(row.days_in_stock) + (Number.isFinite(since) ? since : 0);
}

export { slugify } from '../services/slug.js';

/**
 * server/src/services/accessLog.js
 * Registros de acesso à aplicação exigidos pelo Marco Civil da Internet (Lei 12.965/2014, art. 15) e prometidos no
 * contrato (item 10.3): data e hora, IP, rota e resultado, guardados por no mínimo 6 meses, em ambiente controlado.
 * Não guarda query string, corpo, cabeçalhos nem tokens. Consultas de saúde (/api/health) não são registradas.
 */
import { getDb } from '../database/db.js';
import { logger } from '../logger.js';

export const MIN_RETENTION_DAYS = 183; // 6 meses
export const retentionDays = (env = process.env) => Math.max(MIN_RETENTION_DAYS, parseInt(env.ACCESS_LOG_RETENTION_DAYS || '200', 10) || 200);

export function recordAccess({ ip, method, path, status, actor = 'public', userId = null, requestId = null, now = new Date() }) {
  if (path === '/api/health' || method === 'OPTIONS') return;
  try {
    getDb().prepare('INSERT INTO access_logs (ts, ip, method, path, status, actor, user_id, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(now.toISOString(), String(ip || 'desconhecido').slice(0, 64), method, String(path).slice(0, 300), status, actor, userId, requestId);
  } catch (error) {
    logger.error('access_log_write_failed', { message: String(error.message).slice(0, 300) });
  }
}

/** Elimina registros mais antigos que o prazo de retenção (nunca menos de 6 meses). */
export function purgeAccessLogs(now = new Date(), days = retentionDays()) {
  const limit = new Date(now.getTime() - Math.max(MIN_RETENTION_DAYS, days) * 86400000).toISOString();
  return getDb().prepare('DELETE FROM access_logs WHERE ts < ?').run(limit).changes;
}

export function startAccessLogRetention() {
  const run = () => { try { const removed = purgeAccessLogs(); if (removed) logger.info('access_logs_purged', { removed }); } catch (error) { logger.error('access_logs_purge_failed', { message: String(error.message).slice(0, 300) }); } };
  run();
  const timer = setInterval(run, 24 * 60 * 60 * 1000);
  timer.unref?.();
  return () => clearInterval(timer);
}

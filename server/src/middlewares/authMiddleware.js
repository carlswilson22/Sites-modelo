/**
 * server/src/middlewares/authMiddleware.js
 * Validação de sessão via cookie HttpOnly ou Bearer Token.
 * O banco guarda apenas o HASH do token; aplica expiração deslizante por inatividade (10 min).
 */
import { getDb } from '../database/db.js';
import { hashToken, clientIp } from '../security/http.js';
import { audit } from '../routes/util.js';
import { parseTimestampMs, resolveIdleTimeoutMs } from '../services/accessControlService.js';

function readCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

export function authenticate(req, { touch = true, nowMs = Date.now(), idleMs } = {}) {
  const db = getDb();

  let token = null;
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7);
  } else {
    token = readCookie(req.headers['cookie'], 'merchant_session');
  }

  if (!token) {
    return { authenticated: false, error: 'Sessão não fornecida ou expirada.', status: 401 };
  }

  const session = db.prepare(`
    SELECT s.id, s.user_id, s.expires_at, s.created_at, s.last_seen_at, s.revoked_at,
           u.name, u.email, u.role, u.tier, u.active, u.must_change_password, u.last_login_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(hashToken(token));

  if (!session || !session.active || session.revoked_at) {
    return { authenticated: false, error: 'Sessão inválida, inativa ou revogada.', status: 401, clearCookie: Boolean(session) };
  }

  const expiresMs = parseTimestampMs(session.expires_at);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return { authenticated: false, error: 'Sessão inválida, inativa ou revogada.', status: 401, clearCookie: true };
  }

  const effectiveIdleMs = idleMs ?? resolveIdleTimeoutMs(req);
  const lastSeenMs = parseTimestampMs(session.last_seen_at || session.created_at);
  if (!Number.isFinite(lastSeenMs) || (nowMs - lastSeenMs) > effectiveIdleMs) {
    const nowIso = new Date(nowMs).toISOString();
    const expiredUpdate = db.prepare(`
      UPDATE sessions SET revoked_at = ?, revoked_reason = 'inactivity_timeout'
      WHERE id = ? AND revoked_at IS NULL
    `).run(nowIso, session.id);
    if (expiredUpdate.changes > 0) {
      audit(
        { id: session.user_id, name: session.name, role: session.role },
        'SESSAO_EXPIRADA_INATIVIDADE',
        'sessions',
        session.id,
        { reason: 'inactivity_timeout', idleMinutes: Math.round(effectiveIdleMs / 60000) },
        clientIp(req, req.trustProxy)
      );
    }
    return {
      authenticated: false,
      error: 'Sessão encerrada por inatividade (10 minutos). Entre novamente.',
      status: 401,
      code: 'SESSION_IDLE_EXPIRED',
      clearCookie: true
    };
  }

  if (touch) {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(new Date(nowMs).toISOString(), session.id);
  }

  return {
    authenticated: true,
    user: {
      id: session.user_id,
      name: session.name,
      email: session.email,
      role: session.role,
      tier: session.tier,
      mustChangePassword: Boolean(session.must_change_password),
      lastLoginAt: session.last_login_at || null
    },
    sessionId: session.id
  };
}

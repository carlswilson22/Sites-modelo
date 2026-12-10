/**
 * server/src/routes/authRoutes.js
 * Endpoints de Autenticação Segura (E1) + bloqueio progressivo e auditoria de acessos.
 */
import crypto from 'node:crypto';
import { getDb } from '../database/db.js';
import { DUMMY_PASSWORD_HASH, verifyPassword, hashPassword } from '../security/crypto.js';
import { authenticate } from '../middlewares/authMiddleware.js';
import { checkRateLimit, resetRateLimit } from '../security/rateLimiter.js';
import { clientIp, hashToken, newToken } from '../security/http.js';
import { sendEmail } from '../services/emailAdapter.js';
import { audit, isEmail, sendJson, validatePassword } from './util.js';
import {
  maskEmailForAudit,
  parseTimestampMs,
  revokeUserSessions,
  sanitizeUserAgentText
} from '../services/accessControlService.js';

// Cookie de sessão: HttpOnly, SameSite=Lax (front e API no mesmo domínio raiz) e Secure em produção.
export function sessionCookie(value, maxAge, secure) {
  return `merchant_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

export async function handleAuthRoutes(req, res, pathname, body) {
  const db = getDb();

  // POST /api/auth/login
  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const ip = clientIp(req, req.trustProxy);
    const { email, password } = body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const failureRow = normalizedEmail
      ? db.prepare('SELECT * FROM login_failures WHERE email_normalized = ? AND ip_address = ?').get(normalizedEmail, ip)
      : null;

    if (failureRow?.locked_until) {
      const lockedUntilMs = parseTimestampMs(failureRow.locked_until);
      if (Number.isFinite(lockedUntilMs) && lockedUntilMs > nowMs) {
        const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000));
        audit(
          { id: null, name: 'Sistema', role: 'sistema' },
          'LOGIN_BLOQUEADO',
          'auth',
          maskEmailForAudit(normalizedEmail),
          { reason: 'temporary_lockout', retryAfterSeconds },
          ip
        );
        return sendJson(res, 429, {
          error: `Muitas tentativas de login consecutivas. Por segurança, tente novamente em ${retryAfterSeconds} segundos.`,
          retryAfterSeconds
        });
      }
    }

    // Rate Limiting em memória (Máx 5 tentativas por janela de 15 minutos)
    const rateCheck = checkRateLimit(`login_${ip}_${normalizedEmail}`, 5, 15 * 60 * 1000);
    if (!rateCheck.allowed) {
      audit(
        { id: null, name: 'Sistema', role: 'sistema' },
        'LOGIN_BLOQUEADO',
        'auth',
        maskEmailForAudit(normalizedEmail),
        { reason: 'rate_limit', retryAfterSeconds: rateCheck.retryAfterSeconds },
        ip
      );
      return sendJson(res, 429, {
        error: `Muitas tentativas de login consecutivas. Por segurança, tente novamente em ${rateCheck.retryAfterSeconds} segundos.`,
        retryAfterSeconds: rateCheck.retryAfterSeconds
      });
    }

    if (!normalizedEmail || !password) {
      return sendJson(res, 400, { error: 'E-mail e senha são obrigatórios.' });
    }

    const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(normalizedEmail);
    const isValid = await verifyPassword(
      String(password),
      user && user.active ? user.password_hash : DUMMY_PASSWORD_HASH
    );

    if (!user || !user.active || !isValid) {
      const prevAttempts = failureRow ? Number(failureRow.failed_attempts || 0) : 0;
      const nextAttempts = prevAttempts + 1;
      let lockMinutes = 0;
      if (nextAttempts >= 10) lockMinutes = 30;
      else if (nextAttempts >= 7) lockMinutes = 15;
      else if (nextAttempts >= 5) lockMinutes = 5;
      const lockedUntil = lockMinutes > 0 ? new Date(nowMs + lockMinutes * 60 * 1000).toISOString() : null;

      db.prepare(`
        INSERT INTO login_failures (email_normalized, ip_address, failed_attempts, first_failed_at, locked_until, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(email_normalized, ip_address) DO UPDATE SET
          failed_attempts = excluded.failed_attempts,
          locked_until = excluded.locked_until,
          updated_at = excluded.updated_at
      `).run(normalizedEmail, ip, nextAttempts, failureRow?.first_failed_at || nowIso, lockedUntil, nowIso);

      audit(
        user ? { id: user.id, name: user.name, role: user.role } : { id: null, name: 'Desconhecido', role: 'anonimo' },
        'LOGIN_FALHO',
        'auth',
        user ? String(user.id) : maskEmailForAudit(normalizedEmail),
        {
          reason: user && !user.active ? 'inactive_account' : 'invalid_credentials',
          attempts: nextAttempts,
          locked: Boolean(lockedUntil)
        },
        ip
      );

      // Mensagem única para evitar enumeração de e-mails/contas.
      return sendJson(res, 401, { error: 'Credenciais inválidas.' });
    }

    // Login bem-sucedido: reseta contadores de falha
    resetRateLimit(`login_${ip}_${normalizedEmail}`);
    db.prepare('DELETE FROM login_failures WHERE email_normalized = ? AND ip_address = ?').run(normalizedEmail, ip);

    const token = newToken();
    const tokenHash = hashToken(token);
    const sessionId = crypto.randomUUID();
    const expiresAt = new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();
    const sanitizedUa = sanitizeUserAgentText(req.headers['user-agent']);

    db.prepare(`
      INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, expires_at, created_at, last_seen_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(sessionId, user.id, tokenHash, ip, sanitizedUa, expiresAt, nowIso, nowIso);

    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso, user.id);

    audit(
      user,
      'login',
      'auth',
      String(user.id),
      { sessionId, mustChangePassword: Boolean(user.must_change_password) },
      ip
    );

    res.setHeader('Set-Cookie', sessionCookie(token, 86400, req.settings?.isProduction));

    return sendJson(res, 200, {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tier: user.tier,
        mustChangePassword: Boolean(user.must_change_password),
        lastLoginAt: nowIso
      }
    });
  }

  // POST /api/auth/logout
  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const auth = authenticate(req, { touch: false });
    if (auth.authenticated && auth.sessionId) {
      const nowIso = new Date().toISOString();
      db.prepare("UPDATE sessions SET revoked_at = ?, revoked_reason = 'logout' WHERE id = ? AND revoked_at IS NULL")
        .run(nowIso, auth.sessionId);
      audit(
        auth.user,
        'LOGOUT',
        'auth',
        String(auth.user.id),
        { sessionId: auth.sessionId },
        clientIp(req, req.trustProxy)
      );
    }
    res.setHeader('Set-Cookie', sessionCookie('', 0, req.settings?.isProduction));
    return sendJson(res, 200, { message: 'Sessão encerrada com sucesso.' });
  }

  // POST /api/auth/change-password
  if (pathname === '/api/auth/change-password' && req.method === 'POST') {
    const auth = req.auth || authenticate(req);
    const {
      current_password: current,
      new_password: next,
      confirm_password: confirmSnake,
      confirmPassword: confirmCamel,
      revoke_other_sessions: revokeSnake,
      revokeOtherSessions: revokeCamel
    } = body || {};

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(auth.user.id);
    if (!(await verifyPassword(String(current || ''), row.password_hash))) {
      return sendJson(res, 400, { error: 'Senha atual incorreta.' });
    }
    const confirmValue = confirmSnake !== undefined ? confirmSnake : confirmCamel;
    if (confirmValue !== undefined && next !== confirmValue) {
      return sendJson(res, 400, { error: 'A confirmação da nova senha não confere.' });
    }
    const weak = validatePassword(next, 10);
    if (weak) return sendJson(res, 400, { error: weak });
    if (next === current) return sendJson(res, 400, { error: 'A nova senha deve ser diferente da atual.' });

    const revokeOthers = revokeSnake !== undefined
      ? Boolean(revokeSnake)
      : revokeCamel !== undefined
        ? Boolean(revokeCamel)
        : true;

    db.prepare(`
      UPDATE users
      SET password_hash = ?, must_change_password = 0, version = version + 1, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(await hashPassword(next), auth.user.id);

    const revokedCount = revokeOthers
      ? revokeUserSessions(db, auth.user.id, 'password_changed', auth.sessionId)
      : 0;

    audit(
      auth.user,
      'SENHA_ALTERADA',
      'auth',
      String(auth.user.id),
      { revokedOthers: revokeOthers, revokedCount },
      clientIp(req, req.trustProxy)
    );

    return sendJson(res, 200, {
      message: 'Senha alterada.',
      mustChangePassword: false,
      revokedOtherSessions: revokedCount
    });
  }

  // POST /api/auth/recover (Recuperação de Senha)
  if (pathname === '/api/auth/recover' && req.method === 'POST') {
    const ip = clientIp(req, req.trustProxy);
    const limit = checkRateLimit(`recover_${ip}`, 5, 15 * 60 * 1000);
    if (!limit.allowed) {
      return sendJson(res, 429, { error: 'Muitas solicitações. Tente novamente mais tarde.', retryAfterSeconds: limit.retryAfterSeconds });
    }
    const GENERIC = { message: 'Se o e-mail informado estiver cadastrado, as instruções seguras de recuperação foram enviadas.' };
    const email = String(body?.email || '').trim().toLowerCase();
    if (!isEmail(email)) return sendJson(res, 200, GENERIC);

    const staff = db.prepare('SELECT id FROM users WHERE email = ? AND active = 1').get(email);
    const customer = staff ? null : db.prepare('SELECT id FROM customers WHERE email = ? AND active = 1').get(email);
    const account = staff ? { kind: 'staff', id: staff.id } : customer ? { kind: 'customer', id: customer.id } : null;
    const siteUrl = (process.env.SITE_URL || req.settings?.corsOrigins?.[0] || '').replace(/\/$/, '');
    if (account && siteUrl) {
      const token = newToken();
      db.prepare('INSERT INTO password_resets (account_kind, account_id, token_hash, expires_at) VALUES (?, ?, ?, ?)')
        .run(account.kind, account.id, hashToken(token), new Date(Date.now() + 60 * 60 * 1000).toISOString());
      await sendEmail({
        to: email,
        subject: 'Redefinição de senha',
        text: `Recebemos um pedido para redefinir sua senha.\n\nAcesse: ${siteUrl}/redefinir-senha?token=${token}\n\nO link vale por 1 hora e só pode ser usado uma vez. Se você não pediu, ignore este e-mail.`
      });
    }
    // Resposta idêntica exista ou não a conta: evita enumeração de e-mails.
    return sendJson(res, 200, GENERIC);
  }

  // POST /api/auth/reset (link de uso único, 1 hora)
  if (pathname === '/api/auth/reset' && req.method === 'POST') {
    const ip = clientIp(req, req.trustProxy);
    const limit = checkRateLimit(`reset_${ip}`, 10, 15 * 60 * 1000);
    if (!limit.allowed) return sendJson(res, 429, { error: 'Muitas tentativas. Tente novamente mais tarde.' });
    const { token, password } = body || {};
    const row = token ? db.prepare('SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?')
      .get(hashToken(token), new Date().toISOString()) : null;
    if (!row) return sendJson(res, 400, { error: 'Link inválido ou expirado. Peça uma nova recuperação.' });
    const weak = validatePassword(password, row.account_kind === 'staff' ? 10 : 8);
    if (weak) return sendJson(res, 400, { error: weak });

    const passwordHash = await hashPassword(password);
    if (row.account_kind === 'staff') {
      db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .run(passwordHash, row.account_id);
      revokeUserSessions(db, row.account_id, 'password_reset_token');
    } else {
      db.prepare('UPDATE customers SET password_hash = ? WHERE id = ?').run(passwordHash, row.account_id);
      db.prepare('DELETE FROM customer_sessions WHERE customer_id = ?').run(row.account_id);
    }
    db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
    audit({ id: null, name: 'Sistema', role: 'sistema' }, 'SENHA_REDEFINIDA', row.account_kind, String(row.account_id), { via: 'reset_token' }, ip);
    return sendJson(res, 200, { message: 'Senha redefinida. Entre com a nova senha.' });
  }

  // GET /api/auth/me
  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const auth = req.auth || authenticate(req);
    if (!auth.authenticated) {
      return sendJson(res, auth.status, { error: auth.error, ...(auth.code ? { code: auth.code } : {}) });
    }
    return sendJson(res, 200, { user: auth.user });
  }

  return false;
}

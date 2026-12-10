/**
 * server/src/routes/accessRoutes.js
 * Endpoints autenticados da aba "Acessos" (módulo Core access_control).
 * Nenhuma rota pública é exposta neste arquivo.
 */
import { parse as parseUrl } from 'node:url';
import { getDb } from '../database/db.js';
import { getStoreTier } from '../middlewares/tierGate.js';
import { hashPassword } from '../security/crypto.js';
import { clientIp } from '../security/http.js';
import {
  DEFAULT_SESSION_IDLE_MS,
  MANAGER_MANAGEABLE_ROLES,
  MAX_ACTIVE_USERS,
  SECURITY_ACTION_LABELS,
  SECURITY_AUDIT_ACTIONS,
  STAFF_ROLES,
  assertCanManageTarget,
  buildPermissionMatrix,
  generateTemporaryPassword,
  getActiveStats,
  listSecurityLogs,
  listSessionsForActor,
  normalizeUserRow,
  resolveIdleTimeoutMs,
  revokeUserSessions,
  validatePlainUserName
} from '../services/accessControlService.js';
import { audit, isEmail, sendJson, validatePassword } from './util.js';

export async function handleAccessRoutes(req, res, pathname, body) {
  if (!pathname.startsWith('/api/access')) return false;

  const db = getDb();
  const actor = req.authUser;
  const idleMs = resolveIdleTimeoutMs(req);
  const ip = clientIp(req, req.trustProxy);

  // GET /api/access/overview (todos os perfis ativos)
  if (pathname === '/api/access/overview' && req.method === 'GET') {
    const me = db.prepare(`
      SELECT id, name, email, role, tier, active, must_change_password, created_at, updated_at, last_login_at, version
      FROM users WHERE id = ?
    `).get(actor.id);
    const stats = getActiveStats(db);
    return sendJson(res, 200, {
      account: normalizeUserRow(me),
      policy: {
        maxActiveUsers: MAX_ACTIVE_USERS,
        idleTimeoutMinutes: Math.round(idleMs / 60000),
        idleTimeoutSeconds: Math.round(idleMs / 1000)
      },
      ...(actor.role === 'atendente' ? {} : { capacity: stats }),
      permissionMatrix: buildPermissionMatrix(),
      eventLabels: SECURITY_ACTION_LABELS
    });
  }

  // GET /api/access/users (proprietário e gerente)
  if (pathname === '/api/access/users' && req.method === 'GET') {
    const { query } = parseUrl(req.url, true);
    const search = String(query.search || '').trim().toLowerCase();
    const roleFilter = String(query.role || '').trim();
    const statusFilter = String(query.status || '').trim();

    if (roleFilter && !STAFF_ROLES.includes(roleFilter)) {
      return sendJson(res, 400, { error: 'Filtro de perfil inválido.' });
    }
    if (statusFilter && !['active', 'provisional', 'inactive'].includes(statusFilter)) {
      return sendJson(res, 400, { error: 'Filtro de status inválido.' });
    }

    const rows = db.prepare(`
      SELECT id, name, email, role, tier, active, must_change_password, created_at, updated_at, last_login_at, version
      FROM users
      ORDER BY active DESC, CASE role WHEN 'proprietario' THEN 1 WHEN 'gerente' THEN 2 ELSE 3 END, name ASC
    `).all();

    const filtered = rows
      .filter(row => {
        if (roleFilter && row.role !== roleFilter) return false;
        if (statusFilter === 'inactive' && row.active) return false;
        if (statusFilter === 'active' && (!row.active || row.must_change_password)) return false;
        if (statusFilter === 'provisional' && (!row.active || !row.must_change_password)) return false;
        if (search && !row.name.toLowerCase().includes(search) && !row.email.toLowerCase().includes(search)) return false;
        return true;
      })
      .map(normalizeUserRow);

    return sendJson(res, 200, {
      users: filtered,
      capacity: getActiveStats(db),
      manageableRoles: actor.role === 'proprietario' ? STAFF_ROLES : MANAGER_MANAGEABLE_ROLES
    });
  }

  // POST /api/access/users (proprietário e gerente dentro da hierarquia)
  if (pathname === '/api/access/users' && req.method === 'POST') {
    const nameCheck = validatePlainUserName(body?.name);
    if (!nameCheck.ok) return sendJson(res, 400, { error: nameCheck.error });

    const normalizedEmail = String(body?.email || '').trim().toLowerCase();
    if (!isEmail(normalizedEmail) || /[<>]/.test(normalizedEmail)) {
      return sendJson(res, 400, { error: 'Informe um e-mail válido.' });
    }

    const role = String(body?.role || '').trim();
    if (!STAFF_ROLES.includes(role)) {
      return sendJson(res, 400, { error: `Perfil inválido. Permitidos: ${STAFF_ROLES.join(', ')}.` });
    }

    const hierarchy = assertCanManageTarget(actor, role, role);
    if (!hierarchy.ok) return sendJson(res, hierarchy.status, { error: hierarchy.error });

    const stats = getActiveStats(db);
    if (stats.activeCount >= MAX_ACTIVE_USERS) {
      return sendJson(res, 409, {
        error: `Limite máximo de ${MAX_ACTIVE_USERS} usuários ativos atingido para esta loja. Desative uma conta antes de criar outra.`
      });
    }

    if (db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(normalizedEmail)) {
      return sendJson(res, 409, { error: 'Já existe um usuário cadastrado com este e-mail.' });
    }

    const customPassword = body?.password;
    let temporaryPassword;
    if (customPassword !== undefined && customPassword !== null && customPassword !== '') {
      const weak = validatePassword(customPassword, 10);
      if (weak) return sendJson(res, 400, { error: weak });
      temporaryPassword = customPassword;
    } else {
      temporaryPassword = generateTemporaryPassword();
    }

    const passwordHash = await hashPassword(temporaryPassword);
    const result = db.prepare(`
      INSERT INTO users (name, email, password_hash, role, tier, active, must_change_password, version)
      VALUES (?, ?, ?, ?, ?, 1, 1, 1)
    `).run(nameCheck.value, normalizedEmail, passwordHash, role, getStoreTier());

    const created = db.prepare(`
      SELECT id, name, email, role, tier, active, must_change_password, created_at, updated_at, last_login_at, version
      FROM users WHERE id = ?
    `).get(result.lastInsertRowid);

    audit(
      actor,
      'USUARIO_CRIADO',
      'users',
      String(result.lastInsertRowid),
      { role, email: normalizedEmail, mustChangePassword: true },
      ip
    );

    return sendJson(res, 201, {
      message: 'Usuário criado com senha provisória. Copie a senha exibida agora; ela não poderá ser visualizada novamente.',
      user: normalizeUserRow(created),
      temporaryPassword,
      capacity: getActiveStats(db)
    });
  }

  // PATCH /api/access/users/:id (proprietário e gerente dentro da hierarquia)
  const patchMatch = pathname.match(/^\/api\/access\/users\/(\d+)$/);
  if (patchMatch && req.method === 'PATCH') {
    const id = Number(patchMatch[1]);
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!target) return sendJson(res, 404, { error: 'Usuário não encontrado.' });

    if (!Number.isInteger(body?.version) || body.version < 1) {
      return sendJson(res, 400, { error: 'Informe a versão atual do usuário para salvar.' });
    }

    const nextRole = body?.role !== undefined ? String(body.role).trim() : target.role;
    if (!STAFF_ROLES.includes(nextRole)) {
      return sendJson(res, 400, { error: `Perfil inválido. Permitidos: ${STAFF_ROLES.join(', ')}.` });
    }

    const hierarchy = assertCanManageTarget(actor, target.role, nextRole);
    if (!hierarchy.ok) return sendJson(res, hierarchy.status, { error: hierarchy.error });

    let nextName = target.name;
    if (body?.name !== undefined) {
      const nameCheck = validatePlainUserName(body.name);
      if (!nameCheck.ok) return sendJson(res, 400, { error: nameCheck.error });
      nextName = nameCheck.value;
    }

    let nextEmail = target.email;
    if (body?.email !== undefined) {
      const normalized = String(body.email || '').trim().toLowerCase();
      if (!isEmail(normalized) || /[<>]/.test(normalized)) {
        return sendJson(res, 400, { error: 'Informe um e-mail válido.' });
      }
      if (normalized !== String(target.email).toLowerCase()) {
        const duplicate = db.prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?').get(normalized, id);
        if (duplicate) return sendJson(res, 409, { error: 'Já existe outro usuário com este e-mail.' });
      }
      nextEmail = normalized;
    }

    const nextActive = body?.active !== undefined ? Boolean(body.active) : Boolean(target.active);
    const becomesInactive = Boolean(target.active) && !nextActive;
    const becomesActive = !target.active && nextActive;
    const roleChanged = nextRole !== target.role;

    if (id === actor.id && (becomesInactive || roleChanged)) {
      return sendJson(res, 400, { error: 'Você não pode desativar nem alterar o perfil da própria conta.' });
    }

    const stats = getActiveStats(db);
    if (target.role === 'proprietario' && target.active && (becomesInactive || nextRole !== 'proprietario') && stats.activeOwnersCount <= 1) {
      return sendJson(res, 400, { error: 'Operação bloqueada: a loja precisa manter pelo menos um Proprietário ativo.' });
    }

    if (becomesActive && stats.activeCount >= MAX_ACTIVE_USERS) {
      return sendJson(res, 409, {
        error: `Limite máximo de ${MAX_ACTIVE_USERS} usuários ativos atingido. Desative outra conta antes de reativar este usuário.`
      });
    }

    const update = db.prepare(`
      UPDATE users
      SET name = ?, email = ?, role = ?, active = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND version = ?
    `).run(nextName, nextEmail, nextRole, nextActive ? 1 : 0, id, body.version);

    if (update.changes === 0) {
      const latest = db.prepare(`
        SELECT id, name, email, role, tier, active, must_change_password, created_at, updated_at, last_login_at, version
        FROM users WHERE id = ?
      `).get(id);
      return sendJson(res, 409, {
        error: 'Conflito de edição: os dados deste usuário foram atualizados por outro acesso. Recarregue antes de salvar.',
        user: latest ? normalizeUserRow(latest) : null
      });
    }

    let revokedSessions = 0;
    if (becomesInactive || roleChanged) {
      revokedSessions = revokeUserSessions(db, id, becomesInactive ? 'user_deactivated' : 'role_changed');
    }

    const changedFields = [];
    if (nextName !== target.name) changedFields.push('name');
    if (nextEmail !== target.email) changedFields.push('email');
    if (roleChanged) changedFields.push('role');
    if (nextActive !== Boolean(target.active)) changedFields.push('active');

    audit(
      actor,
      'USUARIO_ALTERADO',
      'users',
      String(id),
      { campos: changedFields, active: nextActive, role: nextRole, sessoesRevogadas: revokedSessions },
      ip
    );

    const updated = db.prepare(`
      SELECT id, name, email, role, tier, active, must_change_password, created_at, updated_at, last_login_at, version
      FROM users WHERE id = ?
    `).get(id);

    return sendJson(res, 200, {
      message: becomesInactive ? 'Usuário desativado e sessões encerradas.' : 'Usuário atualizado com sucesso.',
      user: normalizeUserRow(updated),
      capacity: getActiveStats(db)
    });
  }

  // POST /api/access/users/:id/reset-password (proprietário e gerente dentro da hierarquia)
  const resetMatch = pathname.match(/^\/api\/access\/users\/(\d+)\/reset-password$/);
  if (resetMatch && req.method === 'POST') {
    const id = Number(resetMatch[1]);
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!target) return sendJson(res, 404, { error: 'Usuário não encontrado.' });

    const hierarchy = assertCanManageTarget(actor, target.role, target.role);
    if (!hierarchy.ok) return sendJson(res, hierarchy.status, { error: hierarchy.error });

    if (id === actor.id) {
      return sendJson(res, 400, { error: 'Para alterar sua própria senha, utilize a seção "Minha conta e segurança pessoal".' });
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);

    db.prepare(`
      UPDATE users
      SET password_hash = ?, must_change_password = 1, version = version + 1, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(passwordHash, id);

    const revokedSessions = revokeUserSessions(db, id, 'password_reset_provisional');

    audit(
      actor,
      'SENHA_PROVISORIA_REDEFINIDA',
      'users',
      String(id),
      { targetRole: target.role, sessoesRevogadas: revokedSessions },
      ip
    );

    const updated = db.prepare(`
      SELECT id, name, email, role, tier, active, must_change_password, created_at, updated_at, last_login_at, version
      FROM users WHERE id = ?
    `).get(id);

    return sendJson(res, 200, {
      message: 'Nova senha provisória gerada. O usuário precisará trocá-la no próximo acesso e todas as sessões anteriores foram encerradas.',
      user: normalizeUserRow(updated),
      temporaryPassword
    });
  }

  // GET /api/access/sessions (todos os perfis no respectivo escopo)
  if (pathname === '/api/access/sessions' && req.method === 'GET') {
    const sessions = listSessionsForActor(db, actor, req.authSessionId, idleMs);
    return sendJson(res, 200, {
      sessions,
      idleTimeoutSeconds: Math.round((idleMs || DEFAULT_SESSION_IDLE_MS) / 1000)
    });
  }

  // POST /api/access/sessions/revoke-others (todos os perfis para suas próprias outras sessões)
  if (pathname === '/api/access/sessions/revoke-others' && req.method === 'POST') {
    const revokedCount = revokeUserSessions(db, actor.id, 'user_revoked_others', req.authSessionId);
    audit(
      actor,
      'OUTRAS_SESSOES_ENCERRADAS',
      'sessions',
      String(actor.id),
      { sessoesEncerradas: revokedCount },
      ip
    );
    return sendJson(res, 200, {
      message: revokedCount > 0 ? `${revokedCount} outra(s) sessão(ões) encerrada(s).` : 'Não havia outras sessões ativas.',
      revokedCount
    });
  }

  // DELETE /api/access/sessions/:sessionId
  const delSessionMatch = pathname.match(/^\/api\/access\/sessions\/([A-Za-z0-9-]+)$/);
  if (delSessionMatch && req.method === 'DELETE') {
    const sessionId = delSessionMatch[1];
    const targetSession = db.prepare(`
      SELECT s.id, s.user_id, s.revoked_at, u.role AS user_role
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.id = ?
    `).get(sessionId);

    if (!targetSession || targetSession.revoked_at) {
      return sendJson(res, 404, { error: 'Sessão não encontrada ou já encerrada.' });
    }

    if (actor.role === 'atendente' && targetSession.user_id !== actor.id) {
      return sendJson(res, 403, { error: 'Acesso negado: você só pode encerrar suas próprias sessões.' });
    }
    if (actor.role === 'gerente' && targetSession.user_id !== actor.id && targetSession.user_role === 'proprietario') {
      return sendJson(res, 403, { error: 'Acesso negado: gerentes não podem encerrar sessões de Proprietário.' });
    }

    db.prepare(`
      UPDATE sessions SET revoked_at = ?, revoked_reason = ? WHERE id = ? AND revoked_at IS NULL
    `).run(new Date().toISOString(), 'manual_revoke', sessionId);

    audit(
      actor,
      'SESSAO_ENCERRADA',
      'sessions',
      sessionId,
      { targetUserId: targetSession.user_id, self: targetSession.user_id === actor.id },
      ip
    );

    return sendJson(res, 200, {
      message: 'Sessão encerrada com sucesso.',
      revokedCurrent: sessionId === req.authSessionId
    });
  }

  // GET /api/access/logs (exclusivo proprietário; política já bloqueia gerente/atendente com 403)
  if (pathname === '/api/access/logs' && req.method === 'GET') {
    const { query } = parseUrl(req.url, true);
    const result = listSecurityLogs(db, query);
    if (result.error) return sendJson(res, 400, { error: result.error });
    return sendJson(res, 200, {
      ...result,
      filters: {
        allowedActions: SECURITY_AUDIT_ACTIONS.map(code => ({
          code,
          label: SECURITY_ACTION_LABELS[code] || code
        }))
      }
    });
  }

  return false;
}

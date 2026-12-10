/**
 * server/src/routes/userRoutes.js
 * Equipe da loja (PN-17): rota legada exclusiva do proprietário, compartilhando limite e revogação de sessões.
 */
import { getDb } from '../database/db.js';
import { authenticate } from '../middlewares/authMiddleware.js';
import { getStoreTier } from '../middlewares/tierGate.js';
import { hashPassword } from '../security/crypto.js';
import { clientIp } from '../security/http.js';
import {
  MAX_ACTIVE_USERS,
  STAFF_ROLES,
  getActiveStats,
  revokeUserSessions,
  validatePlainUserName
} from '../services/accessControlService.js';
import { audit, isEmail, sendJson, validatePassword } from './util.js';

const PUBLIC_FIELDS = 'id, name, email, role, active, created_at';

export async function handleUserRoutes(req, res, pathname, body) {
  const db = getDb();

  if (pathname === '/api/users' && req.method === 'GET') {
    return sendJson(res, 200, db.prepare(`SELECT ${PUBLIC_FIELDS} FROM users ORDER BY name`).all());
  }

  if (pathname === '/api/users' && req.method === 'POST') {
    const auth = req.auth || authenticate(req);
    const { name, email, password, role } = body || {};
    const nameCheck = validatePlainUserName(name);
    if (!nameCheck.ok) return sendJson(res, 400, { error: nameCheck.error });
    if (!isEmail(email)) return sendJson(res, 400, { error: 'E-mail inválido.' });
    if (!STAFF_ROLES.includes(role)) return sendJson(res, 400, { error: `Cargo inválido. Permitidos: ${STAFF_ROLES.join(', ')}` });
    const weak = validatePassword(password, 10);
    if (weak) return sendJson(res, 400, { error: weak });

    if (getActiveStats(db).activeCount >= MAX_ACTIVE_USERS) {
      return sendJson(res, 409, { error: `Limite máximo de ${MAX_ACTIVE_USERS} usuários ativos atingido.` });
    }

    const normalized = email.trim().toLowerCase();
    if (db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(normalized)) {
      return sendJson(res, 409, { error: 'Já existe um usuário com este e-mail.' });
    }

    const result = db.prepare(`
      INSERT INTO users (name, email, password_hash, role, tier, active, must_change_password, version)
      VALUES (?, ?, ?, ?, ?, 1, 1, 1)
    `).run(nameCheck.value, normalized, await hashPassword(password), role, getStoreTier());
    audit(auth.user, 'USUARIO_CRIADO', 'users', result.lastInsertRowid, { email: normalized, role }, clientIp(req, req.trustProxy));
    return sendJson(res, 201, { id: result.lastInsertRowid, message: 'Usuário criado.' });
  }

  const match = pathname.match(/^\/api\/users\/(\d+)$/);
  if (match && req.method === 'PATCH') {
    const auth = req.auth || authenticate(req);
    const id = Number(match[1]);
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!target) return sendJson(res, 404, { error: 'Usuário não encontrado.' });

    const { name, role, active, password } = body || {};
    if (role !== undefined && !STAFF_ROLES.includes(role)) return sendJson(res, 400, { error: 'Cargo inválido.' });
    let nextName = null;
    if (name !== undefined) {
      const nameCheck = validatePlainUserName(name);
      if (!nameCheck.ok) return sendJson(res, 400, { error: nameCheck.error });
      nextName = nameCheck.value;
    }

    const becomesInactive = active !== undefined && !active;
    const becomesActive = active !== undefined && Boolean(active) && !target.active;
    const losesOwner = target.role === 'proprietario' && target.active && ((role && role !== 'proprietario') || becomesInactive);
    if (id === auth.user.id && (becomesInactive || (role && role !== target.role))) {
      return sendJson(res, 400, { error: 'Você não pode desativar nem mudar o cargo da própria conta.' });
    }
    const stats = getActiveStats(db);
    if (losesOwner && stats.activeOwnersCount <= 1) {
      return sendJson(res, 400, { error: 'A loja precisa de pelo menos um proprietário ativo.' });
    }
    if (becomesActive && stats.activeCount >= MAX_ACTIVE_USERS) {
      return sendJson(res, 409, { error: `Limite máximo de ${MAX_ACTIVE_USERS} usuários ativos atingido.` });
    }

    let passwordHash = null;
    if (password !== undefined) {
      const weak = validatePassword(password, 10);
      if (weak) return sendJson(res, 400, { error: weak });
      passwordHash = await hashPassword(password);
    }

    db.prepare(`
      UPDATE users
      SET name = COALESCE(?, name),
          role = COALESCE(?, role),
          active = COALESCE(?, active),
          password_hash = COALESCE(?, password_hash),
          must_change_password = CASE WHEN ? IS NULL THEN must_change_password ELSE 1 END,
          version = version + 1,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(nextName, role ?? null, active !== undefined ? (active ? 1 : 0) : null, passwordHash, passwordHash, id);

    if (becomesInactive || (role && role !== target.role) || passwordHash) {
      revokeUserSessions(db, id, becomesInactive ? 'user_deactivated' : passwordHash ? 'password_reset_provisional' : 'role_changed');
    }
    audit(auth.user, 'USUARIO_ALTERADO', 'users', id, { role, active, senhaTrocada: Boolean(passwordHash) }, clientIp(req, req.trustProxy));
    return sendJson(res, 200, { message: 'Usuário atualizado.' });
  }
  return false;
}

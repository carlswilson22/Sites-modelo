/**
 * server/src/services/accessControlService.js
 * Regras de negócio, invariantes de segurança, controle de sessões (10 min de inatividade),
 * limite de 30 usuários ativos e trilha de auditoria da aba "Acessos" (módulo access_control).
 */
import crypto from 'node:crypto';
import { config } from '../config.js';
import { findPolicy } from '../policy.js';
import { validatePassword } from '../routes/util.js';

export const MAX_ACTIVE_USERS = 30;
export const DEFAULT_SESSION_IDLE_MS = 10 * 60 * 1000; // 10 minutos
export const STAFF_ROLES = ['proprietario', 'gerente', 'atendente'];
export const MANAGER_MANAGEABLE_ROLES = ['gerente', 'atendente'];

export const ROLE_LABELS = {
  proprietario: 'Proprietário',
  gerente: 'Gerente',
  atendente: 'Atendente'
};

export const SECURITY_AUDIT_ACTIONS = [
  'login',
  'LOGIN_FALHO',
  'LOGIN_BLOQUEADO',
  'LOGOUT',
  'SESSAO_EXPIRADA_INATIVIDADE',
  'SESSAO_ENCERRADA',
  'OUTRAS_SESSOES_ENCERRADAS',
  'SENHA_ALTERADA',
  'SENHA_PROVISORIA_REDEFINIDA',
  'SENHA_REDEFINIDA',
  'USUARIO_CRIADO',
  'USUARIO_ALTERADO'
];

export const SECURITY_ACTION_LABELS = {
  login: 'Login realizado com sucesso',
  LOGIN_FALHO: 'Tentativa de login malsucedida',
  LOGIN_BLOQUEADO: 'Bloqueio temporário por excesso de tentativas',
  LOGOUT: 'Logout realizado',
  SESSAO_EXPIRADA_INATIVIDADE: 'Sessão expirada por inatividade (10 min)',
  SESSAO_ENCERRADA: 'Sessão encerrada manualmente',
  OUTRAS_SESSOES_ENCERRADAS: 'Outras sessões encerradas',
  SENHA_ALTERADA: 'Troca da própria senha',
  SENHA_PROVISORIA_REDEFINIDA: 'Senha provisória redefinida',
  SENHA_REDEFINIDA: 'Senha redefinida por recuperação',
  USUARIO_CRIADO: 'Usuário criado',
  USUARIO_ALTERADO: 'Usuário atualizado / status alterado'
};

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
const SENSITIVE_KEY_RE = /pass|senha|hash|token|secret|cookie|cpf|bank|key/i;

export function resolveIdleTimeoutMs(reqOrSettings) {
  const candidate = reqOrSettings?.settings?.sessionIdleMs ?? reqOrSettings?.sessionIdleMs ?? config.sessionIdleMs;
  const numeric = Number(candidate);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : DEFAULT_SESSION_IDLE_MS;
}

export function parseTimestampMs(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const raw = String(value || '').trim();
  if (!raw) return NaN;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(raw)) {
    return Date.parse(`${raw.replace(' ', 'T')}Z`);
  }
  return Date.parse(raw);
}

export function sanitizeUserAgentText(raw) {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function summarizeDevice(rawUa) {
  const ua = sanitizeUserAgentText(rawUa);
  if (!ua) return 'Dispositivo sem identificação';

  let browser = 'Navegador';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/node|undici|curl|http/i.test(ua)) browser = 'Cliente HTTP/API';

  let os = '';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(ua)) os = 'iPhone / iPad';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} • ${os}` : browser;
}

export function maskIp(rawIp) {
  let ip = String(rawIp || '').trim();
  if (!ip) return 'Não informado';
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const parts = ip.split('.');
    return `${parts[0]}.${parts[1]}.xxx.xxx`;
  }
  if (ip === '::1') return '::1 (local)';
  const groups = ip.split(':').filter(Boolean);
  if (groups.length >= 2) {
    return `${groups[0]}:${groups[1]}:xxxx:xxxx`;
  }
  return 'xxx.xxx.xxx.xxx';
}

export function maskEmailForAudit(email) {
  const clean = String(email || '').trim().toLowerCase();
  const at = clean.indexOf('@');
  if (at <= 0) return '***';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  return `${local.slice(0, 2)}***@${domain}`;
}

export function validatePlainUserName(name) {
  if (typeof name !== 'string') return { ok: false, error: 'Informe o nome completo.' };
  if (CONTROL_CHARS_RE.test(name) || /[\r\n]/.test(name)) {
    return { ok: false, error: 'O nome contém caracteres inválidos.' };
  }
  if (/[<>]/.test(name)) {
    return { ok: false, error: 'O nome não pode conter caracteres < ou >.' };
  }
  const trimmed = name.replace(/\s+/g, ' ').trim();
  if (trimmed.length < 2 || trimmed.length > 120) {
    return { ok: false, error: 'O nome deve ter entre 2 e 120 caracteres.' };
  }
  return { ok: true, value: trimmed };
}

export function generateTemporaryPassword(length = 14) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%*_-';
  const all = upper + lower + digits + symbols;

  const chars = [
    upper[crypto.randomInt(upper.length)],
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)]
  ];
  while (chars.length < Math.max(12, length)) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  const candidate = chars.join('');
  if (validatePassword(candidate, 10)) {
    return generateTemporaryPassword(length);
  }
  return candidate;
}

export function normalizeUserRow(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    roleLabel: ROLE_LABELS[row.role] || row.role,
    tier: row.tier,
    active: Boolean(row.active),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at || null,
    version: Number(row.version || 1)
  };
}

export function getActiveStats(db) {
  const activeCount = db.prepare('SELECT COUNT(*) AS n FROM users WHERE active = 1').get().n;
  const totalCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  const activeOwnersCount = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'proprietario' AND active = 1").get().n;
  return {
    activeCount,
    totalCount,
    activeOwnersCount,
    maxActiveUsers: MAX_ACTIVE_USERS
  };
}

export function assertCanManageTarget(actor, targetRole, nextRole = null) {
  if (actor.role === 'atendente') {
    return { ok: false, status: 403, error: 'Acesso negado: atendentes não podem gerenciar usuários.' };
  }
  if (actor.role === 'gerente') {
    if (targetRole === 'proprietario') {
      return {
        ok: false,
        status: 403,
        error: 'Acesso negado: gerentes não podem alterar, desativar ou redefinir contas de Proprietário.'
      };
    }
    if (nextRole === 'proprietario') {
      return {
        ok: false,
        status: 403,
        error: 'Acesso negado: apenas o Proprietário pode criar ou promover contas de Proprietário.'
      };
    }
  }
  return { ok: true };
}

export function revokeUserSessions(db, userId, reason = 'admin_revoked', exceptSessionId = null) {
  const nowIso = new Date().toISOString();
  if (exceptSessionId) {
    return db.prepare(`
      UPDATE sessions
      SET revoked_at = ?, revoked_reason = ?
      WHERE user_id = ? AND id != ? AND revoked_at IS NULL
    `).run(nowIso, reason, userId, exceptSessionId).changes;
  }
  return db.prepare(`
    UPDATE sessions
    SET revoked_at = ?, revoked_reason = ?
    WHERE user_id = ? AND revoked_at IS NULL
  `).run(nowIso, reason, userId).changes;
}

export function listSessionsForActor(db, actor, currentSessionId, idleMs = DEFAULT_SESSION_IDLE_MS, nowMs = Date.now()) {
  const nowIso = new Date(nowMs).toISOString();
  const rows = db.prepare(`
    SELECT s.id, s.user_id, s.ip_address, s.user_agent, s.expires_at, s.created_at, s.last_seen_at,
           u.name AS user_name, u.email AS user_email, u.role AS user_role
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.revoked_at IS NULL AND s.expires_at > ? AND u.active = 1
    ORDER BY COALESCE(s.last_seen_at, s.created_at) DESC, s.created_at DESC
  `).all(nowIso);

  const visible = [];
  for (const row of rows) {
    const lastSeenMs = parseTimestampMs(row.last_seen_at || row.created_at);
    if (!Number.isFinite(lastSeenMs) || (nowMs - lastSeenMs) > idleMs) continue;

    if (actor.role === 'atendente' && row.user_id !== actor.id) continue;
    if (actor.role === 'gerente' && row.user_id !== actor.id && row.user_role === 'proprietario') continue;

    const elapsedMs = Math.max(0, nowMs - lastSeenMs);
    const idleRemainingSeconds = Math.max(0, Math.floor((idleMs - elapsedMs) / 1000));
    visible.push({
      id: row.id,
      userId: row.user_id,
      userName: row.user_name,
      userEmail: row.user_email,
      userRole: row.user_role,
      userRoleLabel: ROLE_LABELS[row.user_role] || row.user_role,
      deviceLabel: summarizeDevice(row.user_agent),
      userAgentSummary: sanitizeUserAgentText(row.user_agent).slice(0, 100),
      maskedIp: maskIp(row.ip_address),
      createdAt: row.created_at,
      lastSeenAt: row.last_seen_at || row.created_at,
      idleRemainingSeconds,
      isCurrent: row.id === currentSessionId
    });
  }
  return visible;
}

function sanitizeAuditValue(value) {
  if (Array.isArray(value)) return value.map(sanitizeAuditValue);
  if (value && typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        clean[k] = '[REMOVIDO]';
      } else {
        clean[k] = sanitizeAuditValue(v);
      }
    }
    return clean;
  }
  if (typeof value === 'string') return value.replace(/[\u0000-\u001F\u007F]/g, ' ').slice(0, 240);
  return value;
}

export function sanitizeAuditDetails(detailsText) {
  if (!detailsText) return null;
  try {
    const parsed = JSON.parse(detailsText);
    return sanitizeAuditValue(parsed);
  } catch {
    return String(detailsText).replace(/[\u0000-\u001F\u007F]/g, ' ').slice(0, 240);
  }
}

export function listSecurityLogs(db, query = {}) {
  const page = Math.max(1, Number.parseInt(String(query.page || '1'), 10) || 1);
  const rawLimit = Number.parseInt(String(query.limit || '20'), 10) || 20;
  const limit = Math.min(50, Math.max(1, rawLimit));
  const offset = (page - 1) * limit;

  const action = query.action ? String(query.action).trim() : '';
  if (action && !SECURITY_AUDIT_ACTIONS.includes(action)) {
    return { error: 'Tipo de evento inválido para filtro.' };
  }

  let userId = null;
  if (query.userId !== undefined && query.userId !== '') {
    userId = Number.parseInt(String(query.userId), 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return { error: 'Identificador de usuário inválido para filtro.' };
    }
  }

  const from = query.from ? String(query.from).trim() : '';
  if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    return { error: 'Data inicial inválida. Use o formato YYYY-MM-DD.' };
  }
  const to = query.to ? String(query.to).trim() : '';
  if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return { error: 'Data final inválida. Use o formato YYYY-MM-DD.' };
  }

  const actionPlaceholders = SECURITY_AUDIT_ACTIONS.map(() => '?').join(', ');
  const where = [`a.action IN (${actionPlaceholders})`];
  const params = [...SECURITY_AUDIT_ACTIONS];

  if (action) {
    where.push('a.action = ?');
    params.push(action);
  }
  if (userId !== null) {
    where.push('(a.user_id = ? OR (a.entity = \'users\' AND a.entity_id = ?))');
    params.push(userId, String(userId));
  }
  if (from) {
    where.push("date(a.created_at) >= date(?)");
    params.push(from);
  }
  if (to) {
    where.push("date(a.created_at) <= date(?)");
    params.push(to);
  }

  const whereSql = where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) AS n FROM audit_logs a WHERE ${whereSql}`).get(...params).n;
  const rows = db.prepare(`
    SELECT a.id, a.user_id, a.user_name, a.user_role, a.action, a.entity, a.entity_id, a.details, a.ip_address, a.created_at
    FROM audit_logs a
    WHERE ${whereSql}
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  return {
    items: rows.map(row => ({
      id: row.id,
      userId: row.user_id,
      userName: row.user_name || 'Sistema',
      userRole: row.user_role || 'sistema',
      action: row.action,
      actionLabel: SECURITY_ACTION_LABELS[row.action] || row.action,
      entity: row.entity,
      entityId: row.entity_id,
      details: sanitizeAuditDetails(row.details),
      maskedIp: maskIp(row.ip_address),
      createdAt: row.created_at
    })),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit))
  };
}

function rolesFromPolicy(method, pathname) {
  const rule = findPolicy(method, pathname);
  if (!rule || rule.access !== 'staff') return [];
  if (!rule.roles) return ['proprietario', 'gerente', 'atendente'];
  return ['proprietario', ...rule.roles];
}

function accessFlag(allowedRoles, role) {
  return allowedRoles.includes(role);
}

export function buildPermissionMatrix() {
  const invWrite = rolesFromPolicy('POST', '/api/vehicles');
  const invDelete = rolesFromPolicy('DELETE', '/api/vehicles/1');
  const leadsRead = rolesFromPolicy('GET', '/api/leads');
  const storeRead = rolesFromPolicy('GET', '/api/store/profile');
  const storeEdit = rolesFromPolicy('PUT', '/api/store/profile');
  const billingRead = rolesFromPolicy('GET', '/api/store/billing');
  const accessUsersRead = rolesFromPolicy('GET', '/api/access/users');
  const accessLogsRead = rolesFromPolicy('GET', '/api/access/logs');
  const overviewRead = rolesFromPolicy('GET', '/api/access/overview');

  return [
    {
      area: 'Estoque de veículos',
      description: 'Consultar, cadastrar e editar anúncios (importar e excluir exigem Gerente ou Proprietário).',
      proprietario: accessFlag(invDelete, 'proprietario') ? 'Completo' : 'Parcial',
      gerente: accessFlag(invDelete, 'gerente') ? 'Completo' : 'Parcial',
      atendente: accessFlag(invWrite, 'atendente') ? 'Cadastra e edita (não exclui)' : 'Leitura'
    },
    {
      area: 'Atendimento, leads e agenda',
      description: 'Acompanhar contatos do site, histórico de atendimento e lembretes.',
      proprietario: accessFlag(leadsRead, 'proprietario') ? 'Completo' : 'Sem acesso',
      gerente: accessFlag(leadsRead, 'gerente') ? 'Completo' : 'Sem acesso',
      atendente: accessFlag(leadsRead, 'atendente') ? 'Completo' : 'Sem acesso'
    },
    {
      area: 'Aba Loja (perfil, contatos, endereço e horários)',
      description: 'Identidade, imagens da loja, canais de contato, endereço/mapa e horários de funcionamento.',
      proprietario: accessFlag(storeEdit, 'proprietario') ? 'Visualiza e edita' : 'Leitura',
      gerente: accessFlag(storeEdit, 'gerente') ? 'Visualiza e edita' : 'Leitura',
      atendente: accessFlag(storeRead, 'atendente') ? 'Somente leitura' : 'Sem acesso'
    },
    {
      area: 'Aba Loja (dados cadastrais / CNPJ)',
      description: 'Razão social, nome fantasia, CNPJ e responsável pela loja.',
      proprietario: 'Visualiza e edita',
      gerente: 'Somente leitura',
      atendente: 'Somente leitura'
    },
    {
      area: 'Aba Loja (plano, mensalidade e faturas)',
      description: 'Valores do pacote, módulos avulsos, vencimento e faturas (editado apenas pelo fornecedor).',
      proprietario: accessFlag(billingRead, 'proprietario') ? 'Somente leitura' : 'Sem acesso',
      gerente: accessFlag(billingRead, 'gerente') ? 'Somente leitura' : 'Sem acesso',
      atendente: accessFlag(billingRead, 'atendente') ? 'Somente leitura' : 'Sem acesso'
    },
    {
      area: 'Aba Acessos (minha conta e própria senha)',
      description: 'Dados da própria conta, troca de senha e encerramento de suas próprias sessões.',
      proprietario: accessFlag(overviewRead, 'proprietario') ? 'Permitido' : 'Sem acesso',
      gerente: accessFlag(overviewRead, 'gerente') ? 'Permitido' : 'Sem acesso',
      atendente: accessFlag(overviewRead, 'atendente') ? 'Permitido' : 'Sem acesso'
    },
    {
      area: 'Aba Acessos (usuários da loja — máx. 30 ativos)',
      description: 'Criar, editar, ativar/desativar e redefinir senha provisória de contas.',
      proprietario: accessFlag(accessUsersRead, 'proprietario') ? 'Todos os perfis (Proprietário, Gerente, Atendente)' : 'Sem acesso',
      gerente: accessFlag(accessUsersRead, 'gerente') ? 'Lista todos; gerencia apenas Gerente e Atendente' : 'Sem acesso',
      atendente: accessFlag(accessUsersRead, 'atendente') ? 'Permitido' : 'Sem acesso'
    },
    {
      area: 'Aba Acessos (sessões ativas)',
      description: 'Visualizar e encerrar sessões conectadas (timeout automático em 10 minutos de inatividade).',
      proprietario: 'Próprias e de todos os usuários',
      gerente: 'Próprias e de Gerentes/Atendentes',
      atendente: 'Apenas as próprias sessões'
    },
    {
      area: 'Aba Acessos (histórico de acessos e segurança)',
      description: 'Logins, falhas, bloqueios, trocas de senha, revogações e alterações de usuários.',
      proprietario: accessFlag(accessLogsRead, 'proprietario') ? 'Somente leitura' : 'Sem acesso',
      gerente: accessFlag(accessLogsRead, 'gerente') ? 'Somente leitura' : 'Sem acesso',
      atendente: accessFlag(accessLogsRead, 'atendente') ? 'Somente leitura' : 'Sem acesso'
    }
  ];
}

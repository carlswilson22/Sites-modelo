/**
 * packages/merchant-core/src/utils/accessControl.js
 * Validação compartilhada e persistência isolada por loja (localStorage) no modo demonstração
 * para a aba "Acessos" (usuários, sessões, senha provisória, matriz e histórico de segurança).
 */

export const MAX_ACTIVE_USERS = 30;
export const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
export const STAFF_ROLES = ['proprietario', 'gerente', 'atendente'];
export const MANAGER_MANAGEABLE_ROLES = ['gerente', 'atendente'];

export const ROLE_LABELS = {
  proprietario: 'Proprietário',
  gerente: 'Gerente',
  atendente: 'Atendente'
};

export const EVENT_LABELS = {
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

export function validateUserNameInput(name) {
  if (typeof name !== 'string') return 'Informe o nome completo.';
  if (CONTROL_CHARS_RE.test(name) || /[\r\n]/.test(name)) return 'O nome contém caracteres inválidos.';
  if (/[<>]/.test(name)) return 'O nome não pode conter os caracteres < ou >.';
  const trimmed = name.replace(/\s+/g, ' ').trim();
  if (trimmed.length < 2 || trimmed.length > 120) return 'O nome deve ter entre 2 e 120 caracteres.';
  return null;
}

export function isValidEmailInput(email) {
  return typeof email === 'string' && email.trim().length <= 160 && !/[<>]/.test(email)
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validateStrongPassword(password, min = 10) {
  if (typeof password !== 'string') return `A senha deve ter de ${min} a 128 caracteres.`;
  if (CONTROL_CHARS_RE.test(password) || /\s/.test(password)) {
    return 'A senha não pode conter espaços nem caracteres de controle.';
  }
  if (password.length < min || password.length > 128) return `A senha deve ter de ${min} a 128 caracteres.`;
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    return 'A senha deve incluir letras maiúsculas, minúsculas e números.';
  }
  return null;
}

export function generateDemoTemporaryPassword(length = 14) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%*_-';
  const all = upper + lower + digits + symbols;
  const rnd = max => {
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      const arr = new Uint32Array(1);
      globalThis.crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  };
  const chars = [
    upper[rnd(upper.length)],
    upper[rnd(upper.length)],
    lower[rnd(lower.length)],
    lower[rnd(lower.length)],
    digits[rnd(digits.length)],
    digits[rnd(digits.length)],
    symbols[rnd(symbols.length)]
  ];
  while (chars.length < Math.max(12, length)) chars.push(all[rnd(all.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = rnd(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function formatAccessDateTime(value) {
  if (!value) return 'Nunca acessou';
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(String(value))
    ? `${String(value).replace(' ', 'T')}Z`
    : String(value);
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return 'Data indisponível';
  return parsed.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function formatIdleCountdown(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const min = Math.floor(safe / 60);
  const sec = safe % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function buildDemoPermissionMatrix() {
  return [
    {
      area: 'Estoque de veículos',
      description: 'Consultar, cadastrar e editar anúncios (importar e excluir exigem Gerente ou Proprietário).',
      proprietario: 'Completo',
      gerente: 'Completo',
      atendente: 'Cadastra e edita (não exclui)'
    },
    {
      area: 'Atendimento, leads e agenda',
      description: 'Acompanhar contatos do site, histórico de atendimento e lembretes.',
      proprietario: 'Completo',
      gerente: 'Completo',
      atendente: 'Completo'
    },
    {
      area: 'Aba Loja (perfil, contatos, endereço e horários)',
      description: 'Identidade, imagens da loja, canais de contato, endereço/mapa e horários de funcionamento.',
      proprietario: 'Visualiza e edita',
      gerente: 'Visualiza e edita',
      atendente: 'Somente leitura'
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
      proprietario: 'Somente leitura',
      gerente: 'Sem acesso',
      atendente: 'Sem acesso'
    },
    {
      area: 'Aba Acessos (minha conta e própria senha)',
      description: 'Dados da própria conta, troca de senha e encerramento de suas próprias sessões.',
      proprietario: 'Permitido',
      gerente: 'Permitido',
      atendente: 'Permitido'
    },
    {
      area: 'Aba Acessos (usuários da loja — máx. 30 ativos)',
      description: 'Criar, editar, ativar/desativar e redefinir senha provisória de contas.',
      proprietario: 'Todos os perfis (Proprietário, Gerente, Atendente)',
      gerente: 'Lista todos; gerencia apenas Gerente e Atendente',
      atendente: 'Sem acesso'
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
      proprietario: 'Somente leitura',
      gerente: 'Sem acesso',
      atendente: 'Sem acesso'
    }
  ];
}

function getStorage(storage) {
  if (storage) return storage;
  return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
}

const usersKey = storeKey => `store_access_users_${storeKey || 'default'}`;
const sessionsKey = storeKey => `store_access_sessions_${storeKey || 'default'}`;
const logsKey = storeKey => `store_access_logs_${storeKey || 'default'}`;

function seedDemoUsers(nowIso) {
  return [
    {
      id: 1,
      name: 'Carlos Mendes (Proprietário Demo)',
      email: 'proprietario@demo.invalid',
      role: 'proprietario',
      roleLabel: 'Proprietário',
      tier: 3,
      active: true,
      mustChangePassword: false,
      createdAt: '2026-10-01T12:00:00.000Z',
      updatedAt: nowIso,
      lastLoginAt: nowIso,
      version: 1
    },
    {
      id: 2,
      name: 'Renata Souza (Gerente Demo)',
      email: 'gerente@demo.invalid',
      role: 'gerente',
      roleLabel: 'Gerente',
      tier: 3,
      active: true,
      mustChangePassword: false,
      createdAt: '2026-10-05T14:30:00.000Z',
      updatedAt: nowIso,
      lastLoginAt: nowIso,
      version: 1
    },
    {
      id: 3,
      name: 'Lucas Lima (Atendente Demo)',
      email: 'atendente@demo.invalid',
      role: 'atendente',
      roleLabel: 'Atendente',
      tier: 3,
      active: true,
      mustChangePassword: false,
      createdAt: '2026-10-10T09:15:00.000Z',
      updatedAt: nowIso,
      lastLoginAt: nowIso,
      version: 1
    }
  ];
}

function seedDemoSessions(nowMs) {
  return [
    {
      id: 'demo-sess-owner-1',
      userId: 1,
      userName: 'Carlos Mendes (Proprietário Demo)',
      userEmail: 'proprietario@demo.invalid',
      userRole: 'proprietario',
      userRoleLabel: 'Proprietário',
      deviceLabel: 'Google Chrome • Windows',
      userAgentSummary: 'Navegador atual (demonstração)',
      maskedIp: '189.40.xxx.xxx',
      createdAt: new Date(nowMs - 45 * 60 * 1000).toISOString(),
      lastSeenAt: new Date(nowMs).toISOString()
    },
    {
      id: 'demo-sess-owner-mobile',
      userId: 1,
      userName: 'Carlos Mendes (Proprietário Demo)',
      userEmail: 'proprietario@demo.invalid',
      userRole: 'proprietario',
      userRoleLabel: 'Proprietário',
      deviceLabel: 'Safari • iPhone / iPad',
      userAgentSummary: 'Dispositivo secundário (exemplo)',
      maskedIp: '177.82.xxx.xxx',
      createdAt: new Date(nowMs - 120 * 60 * 1000).toISOString(),
      lastSeenAt: new Date(nowMs - 4 * 60 * 1000).toISOString()
    },
    {
      id: 'demo-sess-mgr-1',
      userId: 2,
      userName: 'Renata Souza (Gerente Demo)',
      userEmail: 'gerente@demo.invalid',
      userRole: 'gerente',
      userRoleLabel: 'Gerente',
      deviceLabel: 'Microsoft Edge • Windows',
      userAgentSummary: 'Estação gerência (exemplo)',
      maskedIp: '189.40.xxx.xxx',
      createdAt: new Date(nowMs - 30 * 60 * 1000).toISOString(),
      lastSeenAt: new Date(nowMs - 2 * 60 * 1000).toISOString()
    },
    {
      id: 'demo-sess-att-1',
      userId: 3,
      userName: 'Lucas Lima (Atendente Demo)',
      userEmail: 'atendente@demo.invalid',
      userRole: 'atendente',
      userRoleLabel: 'Atendente',
      deviceLabel: 'Google Chrome • Android',
      userAgentSummary: 'Atendimento showroom (exemplo)',
      maskedIp: '189.40.xxx.xxx',
      createdAt: new Date(nowMs - 20 * 60 * 1000).toISOString(),
      lastSeenAt: new Date(nowMs - 3 * 60 * 1000).toISOString()
    }
  ];
}

function seedDemoLogs(nowMs) {
  return [
    {
      id: 103,
      userId: 1,
      userName: 'Carlos Mendes (Proprietário Demo)',
      userRole: 'proprietario',
      action: 'login',
      actionLabel: EVENT_LABELS.login,
      entity: 'auth',
      entityId: '1',
      details: { origin: 'demonstracao' },
      maskedIp: '189.40.xxx.xxx',
      createdAt: new Date(nowMs - 25 * 60 * 1000).toISOString()
    },
    {
      id: 102,
      userId: 2,
      userName: 'Renata Souza (Gerente Demo)',
      userRole: 'gerente',
      action: 'SENHA_ALTERADA',
      actionLabel: EVENT_LABELS.SENHA_ALTERADA,
      entity: 'auth',
      entityId: '2',
      details: { revokedOthers: true },
      maskedIp: '189.40.xxx.xxx',
      createdAt: new Date(nowMs - 110 * 60 * 1000).toISOString()
    },
    {
      id: 101,
      userId: null,
      userName: 'Desconhecido',
      userRole: 'anonimo',
      action: 'LOGIN_FALHO',
      actionLabel: EVENT_LABELS.LOGIN_FALHO,
      entity: 'auth',
      entityId: 'te***@demo.invalid',
      details: { reason: 'invalid_credentials', attempts: 1 },
      maskedIp: '201.14.xxx.xxx',
      createdAt: new Date(nowMs - 3 * 60 * 60 * 1000).toISOString()
    }
  ];
}

function readDemoStore(storeKey, storage) {
  const target = getStorage(storage);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let users = null;
  let sessions = null;
  let logs = null;
  try { users = JSON.parse(target?.getItem(usersKey(storeKey)) || 'null'); } catch { users = null; }
  try { sessions = JSON.parse(target?.getItem(sessionsKey(storeKey)) || 'null'); } catch { sessions = null; }
  try { logs = JSON.parse(target?.getItem(logsKey(storeKey)) || 'null'); } catch { logs = null; }

  if (!Array.isArray(users) || !users.length) {
    users = seedDemoUsers(nowIso);
    try { target?.setItem(usersKey(storeKey), JSON.stringify(users)); } catch {}
  }
  if (!Array.isArray(sessions)) {
    sessions = seedDemoSessions(nowMs);
    try { target?.setItem(sessionsKey(storeKey), JSON.stringify(sessions)); } catch {}
  }
  if (!Array.isArray(logs)) {
    logs = seedDemoLogs(nowMs);
    try { target?.setItem(logsKey(storeKey), JSON.stringify(logs)); } catch {}
  }
  return { users, sessions, logs, target };
}

function writeDemoUsers(storeKey, target, users) {
  try { target?.setItem(usersKey(storeKey), JSON.stringify(users)); } catch {}
}
function writeDemoSessions(storeKey, target, sessions) {
  try { target?.setItem(sessionsKey(storeKey), JSON.stringify(sessions)); } catch {}
}
function appendDemoLog(storeKey, target, logs, entry) {
  const next = [{
    id: Date.now() + Math.floor(Math.random() * 1000),
    createdAt: new Date().toISOString(),
    maskedIp: '189.40.xxx.xxx',
    ...entry
  }, ...logs].slice(0, 100);
  try { target?.setItem(logsKey(storeKey), JSON.stringify(next)); } catch {}
  return next;
}

function demoError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function computeDemoCapacity(users) {
  return {
    activeCount: users.filter(u => u.active).length,
    totalCount: users.length,
    activeOwnersCount: users.filter(u => u.active && u.role === 'proprietario').length,
    maxActiveUsers: MAX_ACTIVE_USERS
  };
}

function demoCurrentSessionId(actor) {
  if (actor?.role === 'proprietario') return 'demo-sess-owner-1';
  if (actor?.role === 'gerente') return 'demo-sess-mgr-1';
  return 'demo-sess-att-1';
}

export function getDemoAccessOverview(storeKey, actor, storage) {
  const { users } = readDemoStore(storeKey, storage);
  const current = users.find(u => u.role === actor?.role) || users[0];
  return {
    account: { ...current, name: actor?.name || current.name, email: actor?.email || current.email, demo: true },
    policy: {
      maxActiveUsers: MAX_ACTIVE_USERS,
      idleTimeoutMinutes: 10,
      idleTimeoutSeconds: 600
    },
    ...(actor?.role === 'atendente' ? {} : { capacity: computeDemoCapacity(users) }),
    permissionMatrix: buildDemoPermissionMatrix(),
    eventLabels: EVENT_LABELS
  };
}

export function listDemoAccessUsers(storeKey, actor, filters = {}, storage) {
  if (actor?.role === 'atendente') throw demoError('Acesso negado: atendentes não podem listar usuários.', 403);
  const { users } = readDemoStore(storeKey, storage);
  const search = String(filters.search || '').trim().toLowerCase();
  const roleFilter = String(filters.role || '').trim();
  const statusFilter = String(filters.status || '').trim();

  const filtered = users.filter(u => {
    if (roleFilter && u.role !== roleFilter) return false;
    if (statusFilter === 'inactive' && u.active) return false;
    if (statusFilter === 'active' && (!u.active || u.mustChangePassword)) return false;
    if (statusFilter === 'provisional' && (!u.active || !u.mustChangePassword)) return false;
    if (search && !u.name.toLowerCase().includes(search) && !u.email.toLowerCase().includes(search)) return false;
    return true;
  });

  return {
    users: filtered,
    capacity: computeDemoCapacity(users),
    manageableRoles: actor?.role === 'proprietario' ? STAFF_ROLES : MANAGER_MANAGEABLE_ROLES
  };
}

export function createDemoAccessUser(storeKey, actor, payload = {}, storage) {
  if (actor?.role === 'atendente') throw demoError('Acesso negado: atendentes não podem criar usuários.', 403);
  const nameErr = validateUserNameInput(payload.name);
  if (nameErr) throw demoError(nameErr, 400);
  const email = String(payload.email || '').trim().toLowerCase();
  if (!isValidEmailInput(email)) throw demoError('Informe um e-mail válido.', 400);
  const role = String(payload.role || '').trim();
  if (!STAFF_ROLES.includes(role)) throw demoError('Perfil inválido.', 400);
  if (actor?.role === 'gerente' && role === 'proprietario') {
    throw demoError('Acesso negado: apenas o Proprietário pode criar contas de Proprietário.', 403);
  }

  const { users, logs, target } = readDemoStore(storeKey, storage);
  const capacity = computeDemoCapacity(users);
  if (capacity.activeCount >= MAX_ACTIVE_USERS) {
    throw demoError(`Limite máximo de ${MAX_ACTIVE_USERS} usuários ativos atingido para esta loja.`, 409);
  }
  if (users.some(u => u.email.toLowerCase() === email)) {
    throw demoError('Já existe um usuário cadastrado com este e-mail.', 409);
  }

  const temporaryPassword = payload.password ? payload.password : generateDemoTemporaryPassword();
  const weak = validateStrongPassword(temporaryPassword, 10);
  if (weak) throw demoError(weak, 400);

  const nowIso = new Date().toISOString();
  const nextId = Math.max(0, ...users.map(u => Number(u.id) || 0)) + 1;
  const created = {
    id: nextId,
    name: payload.name.replace(/\s+/g, ' ').trim(),
    email,
    role,
    roleLabel: ROLE_LABELS[role],
    tier: 3,
    active: true,
    mustChangePassword: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    lastLoginAt: null,
    version: 1
  };
  const nextUsers = [...users, created];
  writeDemoUsers(storeKey, target, nextUsers);
  appendDemoLog(storeKey, target, logs, {
    userId: actor.id,
    userName: actor.name,
    userRole: actor.role,
    action: 'USUARIO_CRIADO',
    actionLabel: EVENT_LABELS.USUARIO_CRIADO,
    entity: 'users',
    entityId: String(created.id),
    details: { role, mustChangePassword: true }
  });
  return {
    message: 'Usuário criado (modo demonstração) com senha provisória de exibição única.',
    user: created,
    temporaryPassword,
    capacity: computeDemoCapacity(nextUsers)
  };
}

export function updateDemoAccessUser(storeKey, actor, userId, payload = {}, storage) {
  if (actor?.role === 'atendente') throw demoError('Acesso negado.', 403);
  const { users, sessions, logs, target } = readDemoStore(storeKey, storage);
  const idx = users.findIndex(u => Number(u.id) === Number(userId));
  if (idx < 0) throw demoError('Usuário não encontrado.', 404);
  const current = users[idx];

  if (payload.version !== current.version) {
    throw demoError('Conflito de edição: este usuário foi atualizado em outra ação. Recarregue antes de salvar.', 409);
  }

  const nextRole = payload.role !== undefined ? String(payload.role).trim() : current.role;
  if (!STAFF_ROLES.includes(nextRole)) throw demoError('Perfil inválido.', 400);
  if (actor?.role === 'gerente' && (current.role === 'proprietario' || nextRole === 'proprietario')) {
    throw demoError('Acesso negado: gerentes não podem alterar contas de Proprietário.', 403);
  }

  let nextName = current.name;
  if (payload.name !== undefined) {
    const err = validateUserNameInput(payload.name);
    if (err) throw demoError(err, 400);
    nextName = payload.name.replace(/\s+/g, ' ').trim();
  }
  let nextEmail = current.email;
  if (payload.email !== undefined) {
    const normalized = String(payload.email || '').trim().toLowerCase();
    if (!isValidEmailInput(normalized)) throw demoError('Informe um e-mail válido.', 400);
    if (users.some(u => u.id !== current.id && u.email.toLowerCase() === normalized)) {
      throw demoError('Já existe outro usuário com este e-mail.', 409);
    }
    nextEmail = normalized;
  }

  const nextActive = payload.active !== undefined ? Boolean(payload.active) : current.active;
  const becomesInactive = current.active && !nextActive;
  const becomesActive = !current.active && nextActive;
  if (current.id === actor.id && (becomesInactive || nextRole !== current.role)) {
    throw demoError('Você não pode desativar nem alterar o perfil da própria conta.', 400);
  }
  const capacity = computeDemoCapacity(users);
  if (current.role === 'proprietario' && current.active && (becomesInactive || nextRole !== 'proprietario') && capacity.activeOwnersCount <= 1) {
    throw demoError('Operação bloqueada: a loja precisa manter pelo menos um Proprietário ativo.', 400);
  }
  if (becomesActive && capacity.activeCount >= MAX_ACTIVE_USERS) {
    throw demoError(`Limite máximo de ${MAX_ACTIVE_USERS} usuários ativos atingido.`, 409);
  }

  const updated = {
    ...current,
    name: nextName,
    email: nextEmail,
    role: nextRole,
    roleLabel: ROLE_LABELS[nextRole],
    active: nextActive,
    updatedAt: new Date().toISOString(),
    version: current.version + 1
  };
  const nextUsers = users.map((u, i) => (i === idx ? updated : u));
  writeDemoUsers(storeKey, target, nextUsers);

  if (becomesInactive || nextRole !== current.role) {
    writeDemoSessions(storeKey, target, sessions.filter(s => Number(s.userId) !== Number(current.id)));
  }
  appendDemoLog(storeKey, target, logs, {
    userId: actor.id,
    userName: actor.name,
    userRole: actor.role,
    action: 'USUARIO_ALTERADO',
    actionLabel: EVENT_LABELS.USUARIO_ALTERADO,
    entity: 'users',
    entityId: String(current.id),
    details: { role: nextRole, active: nextActive }
  });

  return {
    message: becomesInactive ? 'Usuário desativado e sessões encerradas.' : 'Usuário atualizado com sucesso.',
    user: updated,
    capacity: computeDemoCapacity(nextUsers)
  };
}

export function resetDemoAccessUserPassword(storeKey, actor, userId, storage) {
  if (actor?.role === 'atendente') throw demoError('Acesso negado.', 403);
  const { users, sessions, logs, target } = readDemoStore(storeKey, storage);
  const idx = users.findIndex(u => Number(u.id) === Number(userId));
  if (idx < 0) throw demoError('Usuário não encontrado.', 404);
  const current = users[idx];
  if (actor?.role === 'gerente' && current.role === 'proprietario') {
    throw demoError('Acesso negado: gerentes não podem redefinir senhas de Proprietário.', 403);
  }
  if (current.id === actor.id) {
    throw demoError('Para alterar sua própria senha, utilize "Minha conta e segurança pessoal".', 400);
  }

  const temporaryPassword = generateDemoTemporaryPassword();
  const updated = { ...current, mustChangePassword: true, updatedAt: new Date().toISOString(), version: current.version + 1 };
  const nextUsers = users.map((u, i) => (i === idx ? updated : u));
  writeDemoUsers(storeKey, target, nextUsers);
  writeDemoSessions(storeKey, target, sessions.filter(s => Number(s.userId) !== Number(current.id)));
  appendDemoLog(storeKey, target, logs, {
    userId: actor.id,
    userName: actor.name,
    userRole: actor.role,
    action: 'SENHA_PROVISORIA_REDEFINIDA',
    actionLabel: EVENT_LABELS.SENHA_PROVISORIA_REDEFINIDA,
    entity: 'users',
    entityId: String(current.id),
    details: { targetRole: current.role }
  });

  return {
    message: 'Nova senha provisória gerada (demonstração). Sessões anteriores encerradas.',
    user: updated,
    temporaryPassword
  };
}

export function listDemoAccessSessions(storeKey, actor, storage) {
  const { sessions } = readDemoStore(storeKey, storage);
  const currentId = demoCurrentSessionId(actor);
  const nowMs = Date.now();
  const visible = sessions
    .filter(s => {
      if (actor?.role === 'atendente') return Number(s.userId) === Number(actor.id);
      if (actor?.role === 'gerente') return Number(s.userId) === Number(actor.id) || ['gerente', 'atendente'].includes(s.userRole);
      return true;
    })
    .map(s => {
      const lastSeenMs = Date.parse(s.lastSeenAt || s.createdAt) || nowMs;
      const remaining = Math.max(0, Math.floor((IDLE_TIMEOUT_MS - Math.max(0, nowMs - lastSeenMs)) / 1000));
      return {
        ...s,
        idleRemainingSeconds: s.id === currentId ? 600 : remaining || 300,
        isCurrent: s.id === currentId
      };
    });
  return { sessions: visible, idleTimeoutSeconds: 600 };
}

export function revokeDemoAccessSession(storeKey, actor, sessionId, storage) {
  const { sessions, logs, target } = readDemoStore(storeKey, storage);
  const found = sessions.find(s => s.id === sessionId);
  if (!found) throw demoError('Sessão não encontrada.', 404);
  if (actor?.role === 'atendente' && Number(found.userId) !== Number(actor.id)) {
    throw demoError('Acesso negado: você só pode encerrar suas próprias sessões.', 403);
  }
  if (actor?.role === 'gerente' && Number(found.userId) !== Number(actor.id) && found.userRole === 'proprietario') {
    throw demoError('Acesso negado: gerentes não podem encerrar sessões de Proprietário.', 403);
  }
  writeDemoSessions(storeKey, target, sessions.filter(s => s.id !== sessionId));
  appendDemoLog(storeKey, target, logs, {
    userId: actor.id,
    userName: actor.name,
    userRole: actor.role,
    action: 'SESSAO_ENCERRADA',
    actionLabel: EVENT_LABELS.SESSAO_ENCERRADA,
    entity: 'sessions',
    entityId: sessionId,
    details: { targetUserId: found.userId }
  });
  return { message: 'Sessão encerrada com sucesso.', revokedCurrent: sessionId === demoCurrentSessionId(actor) };
}

export function revokeOtherDemoAccessSessions(storeKey, actor, storage) {
  const { sessions, logs, target } = readDemoStore(storeKey, storage);
  const currentId = demoCurrentSessionId(actor);
  const removed = sessions.filter(s => Number(s.userId) === Number(actor.id) && s.id !== currentId);
  const kept = sessions.filter(s => !(Number(s.userId) === Number(actor.id) && s.id !== currentId));
  writeDemoSessions(storeKey, target, kept);
  appendDemoLog(storeKey, target, logs, {
    userId: actor.id,
    userName: actor.name,
    userRole: actor.role,
    action: 'OUTRAS_SESSOES_ENCERRADAS',
    actionLabel: EVENT_LABELS.OUTRAS_SESSOES_ENCERRADAS,
    entity: 'sessions',
    entityId: String(actor.id),
    details: { sessoesEncerradas: removed.length }
  });
  return {
    message: removed.length ? `${removed.length} outra(s) sessão(ões) encerrada(s).` : 'Não havia outras sessões ativas.',
    revokedCount: removed.length
  };
}

export function listDemoAccessLogs(storeKey, actor, filters = {}, storage) {
  if (actor?.role !== 'proprietario') {
    throw demoError('Acesso negado: apenas o Proprietário pode consultar o histórico de acessos.', 403);
  }
  const { logs } = readDemoStore(storeKey, storage);
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(filters.limit) || 20));
  const filtered = logs.filter(item => {
    if (filters.action && item.action !== filters.action) return false;
    if (filters.userId && Number(item.userId) !== Number(filters.userId)) return false;
    const day = String(item.createdAt || '').slice(0, 10);
    if (filters.from && day < filters.from) return false;
    if (filters.to && day > filters.to) return false;
    return true;
  });
  const offset = (page - 1) * limit;
  return {
    items: filtered.slice(offset, offset + limit),
    total: filtered.length,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
    filters: {
      allowedActions: Object.entries(EVENT_LABELS).map(([code, label]) => ({ code, label }))
    }
  };
}

export function changeDemoOwnPassword(storeKey, actor, { currentPassword, newPassword, confirmPassword, revokeOtherSessions = true }, storage) {
  if (!currentPassword) throw demoError('Informe a senha atual.', 400);
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    throw demoError('A confirmação da nova senha não confere.', 400);
  }
  const weak = validateStrongPassword(newPassword, 10);
  if (weak) throw demoError(weak, 400);
  if (newPassword === currentPassword) throw demoError('A nova senha deve ser diferente da atual.', 400);

  const { users, sessions, logs, target } = readDemoStore(storeKey, storage);
  const currentId = demoCurrentSessionId(actor);
  if (revokeOtherSessions) {
    writeDemoSessions(storeKey, target, sessions.filter(s => !(Number(s.userId) === Number(actor?.id) && s.id !== currentId)));
  }
  writeDemoUsers(storeKey, target, users.map(u => (Number(u.id) === Number(actor?.id) ? { ...u, mustChangePassword: false, version: u.version + 1 } : u)));
  appendDemoLog(storeKey, target, logs, {
    userId: actor?.id ?? null,
    userName: actor?.name || 'Usuário Demo',
    userRole: actor?.role || 'proprietario',
    action: 'SENHA_ALTERADA',
    actionLabel: EVENT_LABELS.SENHA_ALTERADA,
    entity: 'auth',
    entityId: String(actor?.id ?? ''),
    details: { revokedOthers: Boolean(revokeOtherSessions), origin: 'demonstracao' }
  });
  return { message: 'Senha atualizada no ambiente de demonstração.', mustChangePassword: false };
}

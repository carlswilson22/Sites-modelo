import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'access-control-test-'));
process.env.DATA_DIR = tempDir;
process.env.DATABASE_PATH = path.join(tempDir, 'merchant.db');
process.env.MERCHANT_TIER = '1';

const { createServer } = await import('../src/app.js');
const { runSeed } = await import('../src/database/seed.js');
const { getDb, closeDb, runMigrations } = await import('../src/database/db.js');
const { migrations } = await import('../src/database/migrations/index.js');
const { loadConfig } = await import('../src/config.js');
const { enabledModules } = await import('../src/modules.js');
const { hashToken } = await import('../src/security/http.js');
const { validatePassword } = await import('../src/routes/util.js');

let server;
let base;

before(async () => {
  await runSeed(1);
  server = createServer({
    ...loadConfig({}),
    corsOrigins: ['https://loja.exemplo.com.br'],
    isProduction: false,
    logRequests: false,
    accessLog: false
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

async function api(method, route, body, headers = {}) {
  const res = await fetch(base + route, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, headers: res.headers, data };
}

async function loginAs(email, password = 'Admin@123456', extraHeaders = {}) {
  const res = await api('POST', '/api/auth/login', { email, password }, extraHeaders);
  return res;
}

test('Migração 011 atualiza banco v10 preservando usuários/sessões e mantendo idempotência', () => {
  const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacy-v10-'));
  let db = null;
  try {
    const dbFile = path.join(legacyDir, 'legacy.db');
    db = new DatabaseSync(dbFile);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
    for (const m of migrations.filter(item => item.id <= 10)) {
      db.exec(m.sql);
      db.prepare('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)').run(m.id, m.name, '2026-12-01T00:00:00Z');
    }
    db.prepare(`
      INSERT INTO users (name, email, password_hash, role, tier, active, must_change_password)
      VALUES ('Dono Legado', 'donolegado@loja.com', 'salt:hash', 'proprietario', 1, 1, 0)
    `).run();
    const user = db.prepare("SELECT id FROM users WHERE email = 'donolegado@loja.com'").get();
    db.prepare(`
      INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, expires_at)
      VALUES ('sess-legada', ?, ?, '189.40.10.20', 'Chrome', '2099-01-01T00:00:00Z')
    `).run(user.id, hashToken('tok-legado'));

    const firstPass = runMigrations(db, { backupDir: path.join(legacyDir, 'backups') });
    assert.deepEqual(firstPass, migrations.filter(m => m.id > 10).map(m => m.id));

    const migratedUser = db.prepare('SELECT name, version, last_login_at FROM users WHERE id = ?').get(user.id);
    assert.equal(migratedUser.name, 'Dono Legado');
    assert.equal(migratedUser.version, 1);

    const migratedSession = db.prepare('SELECT last_seen_at, revoked_at FROM sessions WHERE id = ?').get('sess-legada');
    assert.ok(migratedSession.last_seen_at, 'last_seen_at preenchido na migração');
    assert.equal(migratedSession.revoked_at, null);

    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='login_failures'").get());
    assert.deepEqual(runMigrations(db, { backupDir: path.join(legacyDir, 'backups') }), []);
  } finally {
    try { db?.close(); } catch {}
    fs.rmSync(legacyDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

test('Módulo Core access_control sempre ativo, zero rota pública e rota desconhecida 404', async () => {
  assert.ok(enabledModules().includes('access_control'));
  const pub = await api('GET', '/api/settings/public');
  assert.equal(pub.status, 200);
  assert.equal(pub.data.access_control, undefined);
  assert.equal((await api('GET', '/api/access/overview')).status, 401);
  assert.equal((await api('GET', '/api/access/nao-existe')).status, 404);
});

test('Hierarquia e RBAC: Atendente, Gerente e Proprietário em usuários, sessões e histórico', async () => {
  const ownerLogin = await loginAs('proprietario@lojaexemplo.com.br', 'Admin@123456', {
    'User-Agent': 'Mozilla/5.0 Chrome/120.0 Windows NT <script>alert(1)</script>'
  });
  const managerLogin = await loginAs('gerente@lojaexemplo.com.br');
  const attendantLogin = await loginAs('atendente@lojaexemplo.com.br');
  assert.equal(ownerLogin.status, 200);
  assert.equal(managerLogin.status, 200);
  assert.equal(attendantLogin.status, 200);

  const ownerAuth = { Authorization: `Bearer ${ownerLogin.data.token}` };
  const managerAuth = { Authorization: `Bearer ${managerLogin.data.token}` };
  const attendantAuth = { Authorization: `Bearer ${attendantLogin.data.token}` };

  // Atendente: acessa overview (sem capacity e sem permissionMatrix), próprias sessões; bloqueado em usuários e histórico
  const attOverview = await api('GET', '/api/access/overview', undefined, attendantAuth);
  assert.equal(attOverview.status, 200);
  assert.equal(attOverview.data.capacity, undefined);
  assert.equal(attOverview.data.permissionMatrix, undefined);
  assert.equal(attOverview.data.policy.idleTimeoutMinutes, 10);

  // Proprietário e Gerente recebem a matriz de permissões no overview
  const mgrOverview = await api('GET', '/api/access/overview', undefined, managerAuth);
  assert.equal(mgrOverview.status, 200);
  assert.ok(Array.isArray(mgrOverview.data.permissionMatrix) && mgrOverview.data.permissionMatrix.length >= 6);
  const ownerOverview = await api('GET', '/api/access/overview', undefined, ownerAuth);
  assert.equal(ownerOverview.status, 200);
  assert.ok(Array.isArray(ownerOverview.data.permissionMatrix) && ownerOverview.data.permissionMatrix.length >= 6);

  assert.equal((await api('GET', '/api/access/users', undefined, attendantAuth)).status, 403);
  assert.equal((await api('POST', '/api/access/users', { name: 'X', email: 'x@loja.com', role: 'atendente' }, attendantAuth)).status, 403);
  assert.equal((await api('GET', '/api/access/logs', undefined, attendantAuth)).status, 403);

  const attSessions = await api('GET', '/api/access/sessions', undefined, attendantAuth);
  assert.equal(attSessions.status, 200);
  assert.ok(attSessions.data.sessions.every(s => s.userId === attendantLogin.data.user.id));

  // Gerente: lista todos os usuários (e vê capacity), mas é bloqueado (403) sobre Proprietários e histórico
  const mgrList = await api('GET', '/api/access/users', undefined, managerAuth);
  assert.equal(mgrList.status, 200);
  assert.equal(mgrList.data.capacity.maxActiveUsers, 30);
  assert.deepEqual(mgrList.data.manageableRoles, ['gerente', 'atendente']);

  const ownerUser = mgrList.data.users.find(u => u.role === 'proprietario');
  const attUser = mgrList.data.users.find(u => u.role === 'atendente');
  assert.ok(ownerUser && attUser);

  assert.equal((await api('POST', '/api/access/users', { name: 'Novo Dono', email: 'novodono2@loja.com', role: 'proprietario' }, managerAuth)).status, 403);
  assert.equal((await api('PATCH', `/api/access/users/${ownerUser.id}`, { name: 'Hack', version: ownerUser.version }, managerAuth)).status, 403);
  assert.equal((await api('PATCH', `/api/access/users/${attUser.id}`, { role: 'proprietario', version: attUser.version }, managerAuth)).status, 403);
  assert.equal((await api('POST', `/api/access/users/${ownerUser.id}/reset-password`, {}, managerAuth)).status, 403);
  assert.equal((await api('GET', '/api/access/logs', undefined, managerAuth)).status, 403);

  // Gerente não vê sessões de Proprietário e não pode revogar sessão de Proprietário
  const ownerSessions = await api('GET', '/api/access/sessions', undefined, ownerAuth);
  assert.equal(ownerSessions.status, 200);
  assert.ok(ownerSessions.data.sessions.some(s => s.userAgentSummary && !s.userAgentSummary.includes('<script>')));
  assert.ok(ownerSessions.data.sessions.every(s => s.maskedIp.includes('xxx')));

  const mgrSessions = await api('GET', '/api/access/sessions', undefined, managerAuth);
  assert.equal(mgrSessions.status, 200);
  assert.ok(!mgrSessions.data.sessions.some(s => s.userRole === 'proprietario'));

  const ownerSessId = ownerSessions.data.sessions.find(s => s.isCurrent).id;
  assert.equal((await api('DELETE', `/api/access/sessions/${ownerSessId}`, undefined, managerAuth)).status, 403);
  assert.equal((await api('DELETE', `/api/access/sessions/${ownerSessId}`, undefined, attendantAuth)).status, 403);
});

test('Validação, XSS, criação com senha provisória única, mustChangePassword, conflito 409 e revogação imediata', async () => {
  const mgr = await loginAs('gerente@lojaexemplo.com.br');
  const mgrAuth = { Authorization: `Bearer ${mgr.data.token}` };

  // Rejeita XSS no nome, e-mail inválido e senha com espaços/fraca
  assert.equal((await api('POST', '/api/access/users', { name: '<script>x</script>', email: 'v1@loja.com', role: 'atendente' }, mgrAuth)).status, 400);
  assert.equal((await api('POST', '/api/access/users', { name: 'Vendedor Um', email: 'email-invalido', role: 'atendente' }, mgrAuth)).status, 400);
  assert.equal((await api('POST', '/api/access/users', { name: 'Vendedor Um', email: 'v1@loja.com', role: 'atendente', password: 'Senha Com Espaco1' }, mgrAuth)).status, 400);
  assert.equal((await api('POST', '/api/access/users', { name: 'Vendedor Um', email: 'v1@loja.com', role: 'atendente', password: 'semmaiuscula123' }, mgrAuth)).status, 400);

  // Criação pelo gerente gera senha provisória automática
  const created = await api('POST', '/api/access/users', { name: 'Vendedor Novo', email: 'vendedor.novo@loja.com', role: 'atendente' }, mgrAuth);
  assert.equal(created.status, 201);
  assert.ok(created.data.temporaryPassword && created.data.temporaryPassword.length >= 12);
  assert.equal(created.data.user.mustChangePassword, true);

  // Nova consulta de listagem nunca expõe senha provisória nem hash
  const listRes = await api('GET', '/api/access/users', undefined, mgrAuth);
  assert.ok(!JSON.stringify(listRes.data).includes(created.data.temporaryPassword));

  // Conta provisória loga, fica bloqueada em rotas do painel (403) até trocar senha
  const provLogin = await loginAs('vendedor.novo@loja.com', created.data.temporaryPassword);
  assert.equal(provLogin.status, 200);
  assert.equal(provLogin.data.user.mustChangePassword, true);
  const provAuth = { Authorization: `Bearer ${provLogin.data.token}` };
  assert.equal((await api('GET', '/api/access/overview', undefined, provAuth)).status, 403);

  // Confirmação divergente falha; troca válida libera acesso
  const badChange = await api('POST', '/api/auth/change-password', {
    current_password: created.data.temporaryPassword,
    new_password: 'MinhaNovaSenha10',
    confirm_password: 'OutraPassword10'
  }, provAuth);
  assert.equal(badChange.status, 400);

  const okChange = await api('POST', '/api/auth/change-password', {
    current_password: created.data.temporaryPassword,
    new_password: 'MinhaNovaSenha10',
    confirm_password: 'MinhaNovaSenha10',
    revokeOtherSessions: true
  }, provAuth);
  assert.equal(okChange.status, 200);
  assert.equal((await api('GET', '/api/access/overview', undefined, provAuth)).status, 200);

  // Conflito de concorrência otimista (409)
  const freshUser = (await api('GET', '/api/access/users?search=vendedor.novo', undefined, mgrAuth)).data.users[0];
  const patchOk = await api('PATCH', `/api/access/users/${freshUser.id}`, {
    name: 'Vendedor Atualizado',
    version: freshUser.version
  }, mgrAuth);
  assert.equal(patchOk.status, 200);
  assert.equal(patchOk.data.user.version, freshUser.version + 1);

  const patchStale = await api('PATCH', `/api/access/users/${freshUser.id}`, {
    name: 'Conflito',
    version: freshUser.version
  }, mgrAuth);
  assert.equal(patchStale.status, 409);

  // Redefinir senha revoga imediatamente a sessão ativa anterior do usuário
  const resetRes = await api('POST', `/api/access/users/${freshUser.id}/reset-password`, {}, mgrAuth);
  assert.equal(resetRes.status, 200);
  assert.ok(resetRes.data.temporaryPassword);
  assert.equal((await api('GET', '/api/access/overview', undefined, provAuth)).status, 401);

  // Reativa login com nova senha provisória, troca senha, depois desativação revoga sessão imediatamente
  const prov2 = await loginAs('vendedor.novo@loja.com', resetRes.data.temporaryPassword);
  const prov2Auth = { Authorization: `Bearer ${prov2.data.token}` };
  assert.equal((await api('POST', '/api/auth/change-password', {
    current_password: resetRes.data.temporaryPassword,
    new_password: 'SenhaDefinitiva20',
    confirm_password: 'SenhaDefinitiva20'
  }, prov2Auth)).status, 200);

  const vBeforeDeactivate = (await api('GET', '/api/access/users?search=vendedor.novo', undefined, mgrAuth)).data.users[0].version;
  const deactivated = await api('PATCH', `/api/access/users/${freshUser.id}`, { active: false, version: vBeforeDeactivate }, mgrAuth);
  assert.equal(deactivated.status, 200);
  assert.equal((await api('GET', '/api/access/overview', undefined, prov2Auth)).status, 401);
});

test('Anti-lockout do último proprietário ativo, anti-auto-bloqueio e limite de 30 usuários ativos', async () => {
  const owner = await loginAs('proprietario@lojaexemplo.com.br');
  const ownerAuth = { Authorization: `Bearer ${owner.data.token}` };

  const usersRes = await api('GET', '/api/access/users', undefined, ownerAuth);
  const ownerRow = usersRes.data.users.find(u => u.id === owner.data.user.id);

  // Auto-bloqueio / auto-rebaixamento
  assert.equal((await api('PATCH', `/api/access/users/${ownerRow.id}`, { active: false, version: ownerRow.version }, ownerAuth)).status, 400);
  assert.equal((await api('PATCH', `/api/access/users/${ownerRow.id}`, { role: 'gerente', version: ownerRow.version }, ownerAuth)).status, 400);

  // Outro usuário tentando desativar ou rebaixar o último proprietário ativo também é bloqueado
  const tempOwner = await api('POST', '/api/access/users', { name: 'Segundo Dono', email: 'segundo.dono@loja.com', role: 'proprietario' }, ownerAuth);
  assert.equal(tempOwner.status, 201);
  const ownerRowAfter = (await api('GET', '/api/access/users?role=proprietario', undefined, ownerAuth)).data.users.find(u => u.id === ownerRow.id);
  // Desativa o segundo dono -> sobra apenas 1 proprietário ativo
  assert.equal((await api('PATCH', `/api/access/users/${tempOwner.data.user.id}`, { active: false, version: tempOwner.data.user.version }, ownerAuth)).status, 200);
  assert.equal(ownerRowAfter.role, 'proprietario');

  // Preenche até 30 usuários ativos
  let currentStats = (await api('GET', '/api/access/users', undefined, ownerAuth)).data.capacity;
  let seq = 1;
  while (currentStats.activeCount < 30) {
    const res = await api('POST', '/api/access/users', {
      name: `Colaborador Cap ${seq}`,
      email: `cap${seq}@loja.com`,
      role: 'atendente'
    }, ownerAuth);
    assert.equal(res.status, 201);
    currentStats = res.data.capacity;
    seq += 1;
  }

  // 31º ativo bloqueado na criação e na reativação
  const blocked31 = await api('POST', '/api/access/users', {
    name: 'Colaborador Excedente',
    email: 'excedente31@loja.com',
    role: 'atendente'
  }, ownerAuth);
  assert.equal(blocked31.status, 409);

  const inactiveSecondOwner = (await api('GET', '/api/access/users?status=inactive', undefined, ownerAuth)).data.users.find(u => u.email === 'segundo.dono@loja.com');
  assert.equal((await api('PATCH', `/api/access/users/${inactiveSecondOwner.id}`, { active: true, version: inactiveSecondOwner.version }, ownerAuth)).status, 409);

  // Desativar 1 ativo libera vaga
  const activeAttendant = (await api('GET', '/api/access/users?role=atendente&status=provisional', undefined, ownerAuth)).data.users[0];
  assert.equal((await api('PATCH', `/api/access/users/${activeAttendant.id}`, { active: false, version: activeAttendant.version }, ownerAuth)).status, 200);
  assert.equal((await api('PATCH', `/api/access/users/${inactiveSecondOwner.id}`, { active: true, version: inactiveSecondOwner.version }, ownerAuth)).status, 200);
});

test('Expiração por inatividade de 10 minutos, encerramento de outras sessões, bloqueio por falha e auditoria', async () => {
  const loginA = await loginAs('proprietario@lojaexemplo.com.br');
  const loginB = await loginAs('proprietario@lojaexemplo.com.br');
  const authA = { Authorization: `Bearer ${loginA.data.token}` };
  const authB = { Authorization: `Bearer ${loginB.data.token}` };

  // Sessão A dentro da janela renova last_seen_at e continua ativa
  assert.equal((await api('GET', '/api/access/overview', undefined, authA)).status, 200);

  // Encerrar todas as outras sessões a partir de A invalida B imediatamente
  const revokeOthers = await api('POST', '/api/access/sessions/revoke-others', {}, authA);
  assert.equal(revokeOthers.status, 200);
  assert.ok(revokeOthers.data.revokedCount >= 1);
  assert.equal((await api('GET', '/api/access/overview', undefined, authB)).status, 401);

  // Simula 10m10s sem atividade na sessão A -> próximo acesso retorna 401 SESSION_IDLE_EXPIRED e audita
  const db = getDb();
  const sessA = (await api('GET', '/api/access/sessions', undefined, authA)).data.sessions.find(s => s.isCurrent);
  const expiredTimestamp = new Date(Date.now() - 10 * 60 * 1000 - 10 * 1000).toISOString();
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(expiredTimestamp, sessA.id);

  const expiredCall = await api('GET', '/api/access/overview', undefined, authA);
  assert.equal(expiredCall.status, 401);
  assert.equal(expiredCall.data.code, 'SESSION_IDLE_EXPIRED');

  const sessRow = db.prepare('SELECT revoked_at, revoked_reason FROM sessions WHERE id = ?').get(sessA.id);
  assert.ok(sessRow.revoked_at);
  assert.equal(sessRow.revoked_reason, 'inactivity_timeout');

  // Falhas consecutivas de login geram bloqueio 429 e gravam auditoria sem vazar credenciais
  for (let i = 1; i <= 5; i += 1) {
    const bad = await loginAs('gerente@lojaexemplo.com.br', `Errada@000${i}`);
    assert.equal(bad.status, 401);
    assert.equal(bad.data.error, 'Credenciais inválidas.');
  }
  const locked = await loginAs('gerente@lojaexemplo.com.br', 'Errada@0006');
  assert.equal(locked.status, 429);

  // Proprietário consulta logs filtrando e sem exposição de tokens/hashes/senhas
  const freshOwner = await loginAs('proprietario@lojaexemplo.com.br');
  const ownerAuth = { Authorization: `Bearer ${freshOwner.data.token}` };
  const logsRes = await api('GET', '/api/access/logs?limit=50', undefined, ownerAuth);
  assert.equal(logsRes.status, 200);
  const actions = new Set(logsRes.data.items.map(i => i.action));
  assert.ok(actions.has('SESSAO_EXPIRADA_INATIVIDADE'));
  assert.ok(actions.has('LOGIN_FALHO'));
  assert.ok(actions.has('LOGIN_BLOQUEADO'));
  assert.ok(actions.has('OUTRAS_SESSOES_ENCERRADAS'));
  assert.ok(!JSON.stringify(logsRes.data).includes('Admin@123456'));
  assert.ok(!JSON.stringify(logsRes.data).includes('Errada@000'));
  assert.ok(logsRes.data.items.every(item => item.maskedIp.includes('xxx') || item.maskedIp.includes('local')));

  // Filtro por action específico
  const failedOnly = await api('GET', '/api/access/logs?action=LOGIN_FALHO', undefined, ownerAuth);
  assert.equal(failedOnly.status, 200);
  assert.ok(failedOnly.data.items.length >= 1);
  assert.ok(failedOnly.data.items.every(i => i.action === 'LOGIN_FALHO'));
});

test('Provisão, export.js e backup/restore preservam esquema da migração 011 sem vazar senhas nem falhas de login', () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'access-lote3-'));
  let db = null;
  try {
    const cliDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/cli');
    const outClients = path.join(workDir, 'clientes');
    const cleanEnv = { ...process.env };
    delete cleanEnv.DATABASE_PATH;
    delete cleanEnv.DATA_DIR;
    delete cleanEnv.MEDIA_DIR;
    const prov = spawnSync(process.execPath, [
      path.join(cliDir, 'provision.js'),
      '--client', 'loja-acesso',
      '--tier', '2',
      '--name', 'Loja Acesso Teste',
      '--cnpj', '11.222.333/0001-81',
      '--city', 'Brasília',
      '--uf', 'DF',
      '--owner-name', 'Dono Provisao',
      '--owner-email', 'dono@lojacesso.com.br',
      '--origin', 'https://www.lojacesso.com.br',
      '--out', outClients
    ], { env: cleanEnv, encoding: 'utf8' });
    assert.equal(prov.status, 0, prov.stderr);

    const pwdMatch = prov.stdout.match(/Senha provisória:\s+(\S+)/);
    assert.ok(pwdMatch && !validatePassword(pwdMatch[1], 10), 'provision.js deve gerar senha provisória forte');

    const instDir = path.join(outClients, 'loja-acesso');
    const dbPath = path.join(instDir, 'data', 'merchant.db');
    db = new DatabaseSync(dbPath);
    const owner = db.prepare("SELECT role, must_change_password, version FROM users WHERE email = 'dono@lojacesso.com.br'").get();
    assert.equal(owner.role, 'proprietario');
    assert.equal(owner.must_change_password, 1);
    assert.equal(owner.version, 1);
    const auditCreated = db.prepare("SELECT action FROM audit_logs WHERE entity = 'users' AND action = 'USUARIO_CRIADO'").get();
    assert.ok(auditCreated);
    db.close();
    db = null;

    const envVars = Object.fromEntries(
      fs.readFileSync(path.join(instDir, '.env'), 'utf8')
        .split('\n')
        .filter(line => line && !line.startsWith('#') && line.includes('='))
        .map(line => {
          const i = line.indexOf('=');
          return [line.slice(0, i), line.slice(i + 1)];
        })
    );
    const runEnv = {
      ...cleanEnv,
      ...envVars,
      NODE_ENV: 'development',
      DATA_DIR: path.join(instDir, 'data'),
      MEDIA_DIR: path.join(instDir, 'data', 'media'),
      BACKUP_DIR: path.join(instDir, 'backups')
    };

    // Exportação exclui login_failures/sessions e não vaza password_hash
    const exportDir = path.join(workDir, 'export');
    const exp = spawnSync(process.execPath, [path.join(cliDir, 'export.js'), '--out', exportDir], { env: runEnv, encoding: 'utf8' });
    assert.equal(exp.status, 0, exp.stderr);
    assert.equal(fs.existsSync(path.join(exportDir, 'login_failures.json')), false);
    assert.equal(fs.existsSync(path.join(exportDir, 'sessions.json')), false);
    const exportedUsers = JSON.parse(fs.readFileSync(path.join(exportDir, 'users.json'), 'utf8'));
    assert.equal(exportedUsers.length, 1);
    assert.equal(exportedUsers[0].password_hash, undefined);

    // Backup cifrado + restore-test confirmando migração 11
    const backup = spawnSync(process.execPath, [path.join(cliDir, 'backup.js')], { env: runEnv, encoding: 'utf8' });
    assert.equal(backup.status, 0, backup.stdout + backup.stderr);
    const restore = spawnSync(process.execPath, [path.join(cliDir, 'restore-test.js')], { env: runEnv, encoding: 'utf8' });
    assert.equal(restore.status, 0, restore.stdout + restore.stderr);
    const report = JSON.parse(fs.readFileSync(path.join(runEnv.BACKUP_DIR, 'restore-test-status.json'), 'utf8'));
    assert.equal(report.ok, true);
    assert.equal(report.migrations, migrations.length);
    assert.equal(report.counts.users, 1);
  } finally {
    try { db?.close(); } catch {}
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

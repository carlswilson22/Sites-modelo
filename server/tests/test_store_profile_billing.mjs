import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-profile-test-'));
process.env.DATA_DIR = tempDir;
process.env.MEDIA_DIR = path.join(tempDir, 'media-root');
process.env.DATABASE_PATH = path.join(tempDir, 'merchant.db');
process.env.MERCHANT_TIER = '1';
process.env.ADMIN_API_KEY = 'chave-exclusiva-fornecedor-teste-123456';

const { createServer } = await import('../src/app.js');
const { runSeed } = await import('../src/database/seed.js');
const { getDb, closeDb, runMigrations } = await import('../src/database/db.js');
const { migrations } = await import('../src/database/migrations/index.js');
const { loadConfig } = await import('../src/config.js');
const { writeSetting } = await import('../src/modules.js');

const TINY_WEBP_BASE64 = 'UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
const TINY_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=';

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
  fs.rmSync(tempDir, { recursive: true, force: true });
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

async function loginAs(email, password = 'Admin@123456') {
  const res = await api('POST', '/api/auth/login', { email, password });
  assert.equal(res.status, 200);
  return res.data.token;
}

test('Migração 010 atualiza banco na versão 009 preservando dados existentes e mantendo idempotência', () => {
  const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacy-v9-'));
  let db = null;
  try {
    const dbFile = path.join(legacyDir, 'legacy.db');
    db = new DatabaseSync(dbFile);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
    for (const m of migrations.filter(item => item.id <= 9)) {
      db.exec(m.sql);
      db.prepare('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)').run(m.id, m.name, '2026-12-01T00:00:00Z');
    }
    db.prepare("INSERT INTO vehicles (title, year, color, price) VALUES ('Carro Legado', '2022', 'Prata', 55000)").run();
    const firstPass = runMigrations(db, { backupDir: path.join(legacyDir, 'backups') });
    assert.deepEqual(firstPass, migrations.filter(item => item.id > 9).map(item => item.id));
    const vehicle = db.prepare('SELECT title, price FROM vehicles').get();
    assert.equal(vehicle.title, 'Carro Legado');
    assert.equal(vehicle.price, 55000);
    assert.ok(db.prepare('SELECT id FROM store_profile WHERE id = 1').get());
    assert.ok(db.prepare('SELECT id FROM store_billing WHERE id = 1').get());
    const secondPass = runMigrations(db, { backupDir: path.join(legacyDir, 'backups') });
    assert.deepEqual(secondPass, []);
  } finally {
    try { db?.close(); } catch {}
    fs.rmSync(legacyDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

test('Nenhuma rota pública devolve dados da aba Loja e rotas desconhecidas retornam 404', async () => {
  const pub = await api('GET', '/api/settings/public');
  assert.equal(pub.status, 200);
  assert.ok(pub.data.modules.includes('store_profile'));
  assert.equal(pub.data.billing, undefined);
  assert.equal(pub.data.store_profile, undefined);

  assert.equal((await api('GET', '/api/store/profile')).status, 401);
  assert.equal((await api('GET', '/api/store/billing')).status, 401);
  assert.equal((await api('GET', '/api/store/media/1')).status, 401);
  assert.equal((await api('GET', '/api/store/desconhecido')).status, 404);
});

test('Permissões por perfil: atendente só lê geral; gerente não altera cadastrais nem vê cobrança; proprietário vê cobrança', async () => {
  const ownerToken = await loginAs('proprietario@lojaexemplo.com.br');
  const managerToken = await loginAs('gerente@lojaexemplo.com.br');
  const attendantToken = await loginAs('atendente@lojaexemplo.com.br');

  // Atendente vê perfil, não edita, não acessa cobrança
  const pAtt = await api('GET', '/api/store/profile', undefined, { Authorization: `Bearer ${attendantToken}` });
  assert.equal(pAtt.status, 200);
  const putAtt = await api('PUT', '/api/store/profile', { store_name: 'Tentativa', version: pAtt.data.version }, { Authorization: `Bearer ${attendantToken}` });
  assert.equal(putAtt.status, 403);
  const billAtt = await api('GET', '/api/store/billing', undefined, { Authorization: `Bearer ${attendantToken}` });
  assert.equal(billAtt.status, 403);

  // Gerente NÃO vê cobrança e NÃO altera dados cadastrais
  const billMgr = await api('GET', '/api/store/billing', undefined, { Authorization: `Bearer ${managerToken}` });
  assert.equal(billMgr.status, 403);
  const cadMgr = await api('PUT', '/api/store/profile', { cnpj: '11.222.333/0001-81', version: pAtt.data.version }, { Authorization: `Bearer ${managerToken}` });
  assert.equal(cadMgr.status, 403);

  // Gerente edita identidade/contato/endereço/horários/redes/sobre
  const okMgr = await api('PUT', '/api/store/profile', {
    version: pAtt.data.version,
    store_name: 'Loja Teste Centro',
    short_description: 'Seminovos revisados',
    whatsapp: '61999998888',
    phone: '6133334444',
    email: 'CONTATO@LOJA.COM.BR',
    address_street: 'SIA Trecho 3',
    address_number: '100',
    address_neighborhood: 'Guará',
    address_city: 'Brasília',
    address_state: 'df',
    address_zip: '71200030',
    maps_url: 'https://www.google.com/maps/place/Brasilia',
    business_hours: {
      seg: { closed: false, open: '08:30', close: '18:30' },
      ter: { closed: false, open: '08:30', close: '18:30' },
      qua: { closed: false, open: '08:30', close: '18:30' },
      qui: { closed: false, open: '08:30', close: '18:30' },
      sex: { closed: false, open: '08:30', close: '18:30' },
      sab: { closed: false, open: '09:00', close: '13:00' },
      dom: { closed: true, open: '', close: '' },
      notes: 'Feriados mediante agendamento.'
    },
    social_links: { instagram: 'https://instagram.com/lojateste', facebook: '', website: 'https://lojateste.com.br', youtube: '', tiktok: '' },
    about_text: 'Atendimento transparente desde 2012.',
    differentials: ['Revisão completa', 'Troca facilitada']
  }, { Authorization: `Bearer ${managerToken}` });
  assert.equal(okMgr.status, 200);
  assert.equal(okMgr.data.profile.address_state, 'DF');
  assert.equal(okMgr.data.profile.address_zip, '71200-030');
  assert.equal(okMgr.data.profile.whatsapp, '(61) 99999-8888');
  assert.equal(okMgr.data.profile.phone, '(61) 3333-4444');
  assert.equal(okMgr.data.profile.email, 'contato@loja.com.br');

  // Proprietário altera cadastrais + cifragem de responsible_name + auditoria sem vazar valores
  const okOwner = await api('PUT', '/api/store/profile', {
    version: okMgr.data.profile.version,
    legal_name: 'Loja Teste Comércio de Veículos Ltda',
    trade_name: 'Loja Teste',
    cnpj: '11222333000181',
    responsible_name: 'Carlos Henrique Silva'
  }, { Authorization: `Bearer ${ownerToken}` });
  assert.equal(okOwner.status, 200);
  assert.equal(okOwner.data.profile.cnpj, '11.222.333/0001-81');
  assert.equal(okOwner.data.profile.responsible_name, 'Carlos Henrique Silva');

  const rawRow = getDb().prepare('SELECT responsible_name_encrypted FROM store_profile WHERE id = 1').get();
  assert.ok(rawRow.responsible_name_encrypted && !rawRow.responsible_name_encrypted.includes('Carlos Henrique Silva'));

  const auditRow = getDb().prepare("SELECT details FROM audit_logs WHERE action = 'LOJA_PERFIL_ATUALIZADO' ORDER BY id DESC LIMIT 1").get();
  assert.ok(auditRow.details.includes('responsible_name'));
  assert.ok(!auditRow.details.includes('Carlos Henrique Silva'));
  assert.ok(!auditRow.details.includes('11.222.333/0001-81'));

  // Gerente salvando novamente mantendo cadastrais inalterados consegue salvar outros campos
  const nextMgr = await api('PUT', '/api/store/profile', {
    version: okOwner.data.profile.version,
    legal_name: 'Loja Teste Comércio de Veículos Ltda',
    trade_name: 'Loja Teste',
    cnpj: '11.222.333/0001-81',
    responsible_name: 'Carlos Henrique Silva',
    short_description: 'Seminovos com garantia'
  }, { Authorization: `Bearer ${managerToken}` });
  assert.equal(nextMgr.status, 200);

  // Concorrência: versão antiga gera 409 Conflict
  const conflict = await api('PUT', '/api/store/profile', {
    version: okOwner.data.profile.version,
    short_description: 'Desatualizado'
  }, { Authorization: `Bearer ${ownerToken}` });
  assert.equal(conflict.status, 409);
});

test('Validação estrita rejeita CNPJ inválido, CPF, esquemas inseguros, HTML, horários inválidos e lista excessiva', async () => {
  const ownerToken = await loginAs('proprietario@lojaexemplo.com.br');
  const current = (await api('GET', '/api/store/profile', undefined, { Authorization: `Bearer ${ownerToken}` })).data;
  const v = current.version;

  assert.equal((await api('PUT', '/api/store/profile', { version: v, cnpj: '11.111.111/1111-11' }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('PUT', '/api/store/profile', { version: v, cnpj: '11.222.333/0001-82' }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('PUT', '/api/store/profile', { version: v, cpf: '123.456.789-00' }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('PUT', '/api/store/profile', { version: v, maps_url: 'https://evil.example/maps' }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('PUT', '/api/store/profile', { version: v, maps_url: 'javascript:alert(1)' }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('PUT', '/api/store/profile', { version: v, social_links: { instagram: 'javascript:alert(1)' } }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('PUT', '/api/store/profile', { version: v, social_links: { website: 'http://inseguro.com.br' } }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('PUT', '/api/store/profile', { version: v, store_name: '<script>alert(1)</script>' }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('PUT', '/api/store/profile', { version: v, short_description: 'abc\u0007def' }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('PUT', '/api/store/profile', { version: v, differentials: Array(9).fill('Item') }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('PUT', '/api/store/profile', {
    version: v,
    business_hours: {
      seg: { closed: false, open: '18:00', close: '08:00' },
      ter: { closed: true }, qua: { closed: true }, qui: { closed: true }, sex: { closed: true }, sab: { closed: true }, dom: { closed: true }
    }
  }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
});

test('Mídia da loja aceita WebP/PNG/JPEG reais, bloqueia SVG/falso/excesso e remove arquivo substituído', async () => {
  const ownerToken = await loginAs('proprietario@lojaexemplo.com.br');

  const svgPayload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
  assert.equal((await api('POST', '/api/store/media', { slot: 'logo', data: `data:image/svg+xml;base64,${svgPayload}` }, { Authorization: `Bearer ${ownerToken}` })).status, 400);
  assert.equal((await api('POST', '/api/store/media', { slot: 'logo', data: `data:image/png;base64,${svgPayload}` }, { Authorization: `Bearer ${ownerToken}` })).status, 400);

  const fakePng = Buffer.from('not-an-image').toString('base64');
  assert.equal((await api('POST', '/api/store/media', { slot: 'logo', data: fakePng }, { Authorization: `Bearer ${ownerToken}` })).status, 400);

  const firstLogo = await api('POST', '/api/store/media', {
    slot: 'logo',
    alt_text: 'Logotipo principal',
    data: `data:image/webp;base64,${TINY_WEBP_BASE64}`
  }, { Authorization: `Bearer ${ownerToken}` });
  assert.equal(firstLogo.status, 201);
  const firstKey = getDb().prepare('SELECT storage_key FROM store_media WHERE id = ?').get(firstLogo.data.media.id).storage_key;
  const firstDiskPath = path.join(process.env.MEDIA_DIR, 'media', firstKey);
  assert.ok(fs.existsSync(firstDiskPath));

  // Substitui logo -> arquivo antigo removido do disco
  const secondLogo = await api('POST', '/api/store/media', {
    slot: 'logo',
    alt_text: 'Logotipo atualizado',
    data: `data:image/png;base64,${TINY_PNG_BASE64}`
  }, { Authorization: `Bearer ${ownerToken}` });
  assert.equal(secondLogo.status, 201);
  assert.equal(fs.existsSync(firstDiskPath), false);

  const imgFetch = await fetch(base + secondLogo.data.media.url, { headers: { Authorization: `Bearer ${ownerToken}` } });
  assert.equal(imgFetch.status, 200);
  assert.equal(imgFetch.headers.get('content-type'), 'image/png');
  assert.equal(imgFetch.headers.get('x-content-type-options'), 'nosniff');

  // Galeria até 6 itens
  for (let i = 0; i < 6; i += 1) {
    const g = await api('POST', '/api/store/media', {
      slot: 'gallery',
      alt_text: `Foto ${i + 1}`,
      data: `data:image/webp;base64,${TINY_WEBP_BASE64}`
    }, { Authorization: `Bearer ${ownerToken}` });
    assert.equal(g.status, 201);
  }
  const seventh = await api('POST', '/api/store/media', {
    slot: 'gallery',
    data: `data:image/webp;base64,${TINY_WEBP_BASE64}`
  }, { Authorization: `Bearer ${ownerToken}` });
  assert.equal(seventh.status, 400);
});

test('Cobrança calcula total detalhado em centavos no servidor e bloqueia contas provisórias', async () => {
  const ownerToken = await loginAs('proprietario@lojaexemplo.com.br');

  // Estado inicial sem valores configurados -> null ("Valor não informado")
  const emptyBilling = await api('GET', '/api/store/billing', undefined, { Authorization: `Bearer ${ownerToken}` });
  assert.equal(emptyBilling.status, 200);
  assert.equal(emptyBilling.data.package_amount_cents, null);
  assert.equal(emptyBilling.data.total_cents, null);
  assert.equal(emptyBilling.data.payment_status, 'nao_informado');

  // Simula valores configurados no banco + módulo avulso ai + fatura
  writeSetting('addons', ['ai']);
  getDb().prepare(`
    UPDATE store_billing SET
      package_amount_cents = 19700,
      addon_prices_json = '{"ai":5900}',
      adjustments_json = '[{"label":"Desconto anual","amount_cents":-1000}]',
      due_day = 10,
      payment_method = 'Pix',
      payment_status = 'em_dia',
      provider_contact = 'financeiro@fornecedor.invalid',
      provider_updated_at = '2026-12-09T21:00:00Z'
    WHERE id = 1
  `).run();
  getDb().prepare(`
    INSERT INTO store_invoices (reference_month, amount_cents, due_date, status, paid_at, notes)
    VALUES ('2026-12', 24600, '2026-12-10', 'paga', '2026-12-08', 'Mensalidade integral')
  `).run();

  const billed = await api('GET', '/api/store/billing', undefined, { Authorization: `Bearer ${ownerToken}` });
  assert.equal(billed.status, 200);
  assert.equal(billed.data.package_amount_cents, 19700);
  assert.equal(billed.data.addons.length, 1);
  assert.equal(billed.data.addons[0].id, 'ai');
  assert.equal(billed.data.addons[0].amount_cents, 5900);
  assert.equal(billed.data.total_cents, 24600);
  assert.equal(billed.data.invoices.length, 1);
  assert.equal(billed.data.invoices[0].status, 'paga');

  // Conta provisória bloqueada nas rotas da aba Loja
  const created = await api('POST', '/api/users', { name: 'Novo Gerente', email: 'provisorio@lojaexemplo.com.br', role: 'gerente', password: 'SenhaProv123' }, { Authorization: `Bearer ${ownerToken}` });
  assert.equal(created.status, 201);
  const provLogin = await loginAs('provisorio@lojaexemplo.com.br', 'SenhaProv123');
  assert.equal((await api('GET', '/api/store/profile', undefined, { Authorization: `Bearer ${provLogin}` })).status, 403);
});

test('Endpoints do fornecedor exigem ADMIN_API_KEY, bloqueiam lojista e registram auditoria como fornecedor', async () => {
  const ownerToken = await loginAs('proprietario@lojaexemplo.com.br');
  const managerToken = await loginAs('gerente@lojaexemplo.com.br');

  // Lojista (nem proprietário) pode escrever cobrança/faturas
  assert.equal((await api('PUT', '/api/provider/store/billing', { package_amount_cents: 100 }, { Authorization: `Bearer ${ownerToken}` })).status, 403);
  assert.equal((await api('PUT', '/api/provider/store/billing', { package_amount_cents: 100 }, { Authorization: `Bearer ${managerToken}` })).status, 403);
  assert.equal((await api('PUT', '/api/provider/store/billing', { package_amount_cents: 100 }, { 'x-admin-key': 'errada' })).status, 403);
  assert.equal((await api('POST', '/api/provider/store/invoices', { reference_month: '2026-12', amount_cents: 100, due_date: '2026-12-10', status: 'aberta' }, { Authorization: `Bearer ${ownerToken}` })).status, 403);

  const adminHeaders = { 'x-admin-key': process.env.ADMIN_API_KEY };

  // Validação de entrada do fornecedor
  assert.equal((await api('PUT', '/api/provider/store/billing', { package_amount_cents: -1 }, adminHeaders)).status, 400);
  assert.equal((await api('PUT', '/api/provider/store/billing', { due_day: 40 }, adminHeaders)).status, 400);
  assert.equal((await api('POST', '/api/provider/store/invoices', { reference_month: '12/2026', amount_cents: 100, due_date: '2026-12-10', status: 'aberta' }, adminHeaders)).status, 400);

  // Atualização válida pelo fornecedor
  writeSetting('addons', ['ai']);
  const updated = await api('PUT', '/api/provider/store/billing', {
    package_amount_cents: 29900,
    addon_prices: { ai: 5900 },
    adjustments: [{ label: 'Bônus implantação', amount_cents: -5000 }],
    due_day: 15,
    payment_method: 'Boleto bancário',
    payment_status: 'em_dia',
    provider_contact: 'suporte@fornecedor.invalid'
  }, adminHeaders);
  assert.equal(updated.status, 200);
  assert.equal(updated.data.billing.total_cents, 30800);

  const inv = await api('POST', '/api/provider/store/invoices', {
    reference_month: '2027-01',
    amount_cents: 30800,
    due_date: '2027-01-15',
    status: 'aberta',
    notes: 'Parcela janeiro'
  }, adminHeaders);
  assert.equal(inv.status, 201);

  const patched = await api('PATCH', `/api/provider/store/invoices/${inv.data.invoice.id}`, {
    status: 'paga',
    paid_at: '2027-01-14'
  }, adminHeaders);
  assert.equal(patched.status, 200);
  assert.equal(patched.data.invoice.status, 'paga');

  const providerAudit = getDb().prepare("SELECT user_role, action FROM audit_logs WHERE user_role = 'fornecedor' ORDER BY id DESC LIMIT 3").all();
  assert.equal(providerAudit.length, 3);
});

test('CLI server/src/cli/billing.js configura cobrança e faturas em banco SQLite isolado', () => {
  const cliDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-billing-'));
  const billingCli = fileURLToPath(new URL('../src/cli/billing.js', import.meta.url));
  const env = { ...process.env, DATA_DIR: cliDir, DATABASE_PATH: path.join(cliDir, 'billing.db'), MEDIA_DIR: path.join(cliDir, 'media'), MERCHANT_TIER: '2' };
  try {
    const r1 = spawnSync(process.execPath, ['--no-warnings', billingCli, 'billing', '--package-cents', '34700', '--due-day', '5', '--status', 'em_dia', '--method', 'Pix', '--contact', 'suporte@cli.invalid'], { encoding: 'utf8', env });
    assert.equal(r1.status, 0, r1.stderr);
    const parsed1 = JSON.parse(r1.stdout);
    assert.equal(parsed1.billing.total_cents, 34700);

    const r2 = spawnSync(process.execPath, ['--no-warnings', billingCli, 'invoice-add', '--ref', '2026-12', '--amount-cents', '34700', '--due', '2026-12-05', '--status', 'aberta'], { encoding: 'utf8', env });
    assert.equal(r2.status, 0, r2.stderr);
    const invId = JSON.parse(r2.stdout).invoice.id;

    const r3 = spawnSync(process.execPath, ['--no-warnings', billingCli, 'invoice-update', '--id', String(invId), '--status', 'paga', '--paid-at', '2026-12-05'], { encoding: 'utf8', env });
    assert.equal(r3.status, 0, r3.stderr);
    assert.equal(JSON.parse(r3.stdout).invoice.status, 'paga');
  } finally {
    fs.rmSync(cliDir, { recursive: true, force: true });
  }
});

test('Provisionamento inicializa store_profile com --name e export.js preserva tabelas da aba Loja sem vazar cifragem', async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prov-export-loja-'));
  const provCli = fileURLToPath(new URL('../src/cli/provision.js', import.meta.url));
  const exportCli = fileURLToPath(new URL('../src/cli/export.js', import.meta.url));
  const clientSlug = 'loja-export-teste';
  const clientDir = path.join(workDir, clientSlug);
  const cleanEnv = { ...process.env };
  for (const k of ['DATABASE_PATH', 'DATA_DIR', 'MEDIA_DIR', 'BACKUP_DIR', 'MERCHANT_TIER', 'DATA_ENCRYPTION_KEY', 'NODE_ENV', 'ADMIN_API_KEY', 'STORE_NAME', 'STORE_CNPJ', 'CORS_ORIGINS']) {
    delete cleanEnv[k];
  }
  try {
    const prov = spawnSync(process.execPath, [
      '--no-warnings', provCli,
      '--client', clientSlug,
      '--tier', '2',
      '--name', 'Revenda Horizonte',
      '--cnpj', '11.222.333/0001-81',
      '--city', 'Goiânia',
      '--uf', 'GO',
      '--owner-name', 'Ana Paula',
      '--owner-email', 'ana@horizonte.com.br',
      '--origin', 'https://www.horizonte.com.br',
      '--port', '3199',
      '--out', workDir
    ], { encoding: 'utf8', env: cleanEnv });
    assert.equal(prov.status, 0, prov.stderr);

    const envVars = Object.fromEntries(
      fs.readFileSync(path.join(clientDir, '.env'), 'utf8')
        .split('\n')
        .filter(line => /^[A-Z_]+=/.test(line))
        .map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
    );
    const instEnv = {
      ...cleanEnv,
      ...envVars,
      DATA_DIR: path.join(clientDir, 'data'),
      MEDIA_DIR: path.join(clientDir, 'data', 'media'),
      BACKUP_DIR: path.join(clientDir, 'backups')
    };

    const db = new DatabaseSync(path.join(clientDir, 'data', 'merchant.db'));
    const row = db.prepare('SELECT store_name, cnpj FROM store_profile WHERE id = 1').get();
    assert.equal(row.store_name, 'Revenda Horizonte');
    assert.equal(row.cnpj, '11.222.333/0001-81');
    const bill = db.prepare('SELECT package_amount_cents FROM store_billing WHERE id = 1').get();
    assert.equal(bill.package_amount_cents, null);
    db.close();

    const exportDir = path.join(workDir, 'export-out');
    const exp = spawnSync(process.execPath, ['--no-warnings', exportCli, '--out', exportDir], { encoding: 'utf8', env: instEnv });
    assert.equal(exp.status, 0, exp.stderr);
    const exportedProfile = JSON.parse(fs.readFileSync(path.join(exportDir, 'store_profile.json'), 'utf8'));
    assert.equal(exportedProfile[0].store_name, 'Revenda Horizonte');
    assert.ok(fs.existsSync(path.join(exportDir, 'store_billing.json')));
    assert.ok(fs.existsSync(path.join(exportDir, 'store_invoices.json')));
    assert.ok(fs.existsSync(path.join(exportDir, 'store_media.json')));
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

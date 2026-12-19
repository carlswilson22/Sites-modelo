import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'contracts-restructure-test-'));
process.env.DATA_DIR = tempDir;
process.env.MEDIA_DIR = path.join(tempDir, 'media');
process.env.DATABASE_PATH = path.join(tempDir, 'merchant.db');
process.env.MERCHANT_TIER = '1';

const { createServer } = await import('../src/app.js');
const { runSeed } = await import('../src/database/seed.js');
const { getDb, closeDb, runMigrations } = await import('../src/database/db.js');
const { migrations } = await import('../src/database/migrations/index.js');
const { loadConfig } = await import('../src/config.js');
const { decryptSensitive, encryptSensitive } = await import('../src/security/crypto.js');
const {
  CONTRACT_INSPECTION_ITEMS,
  DEFAULT_TRANSFER_DEADLINE_DAYS,
  DEFAULT_WARRANTY_DAYS
} = await import('../../packages/merchant-core/src/utils/contractRules.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VALID_CPF = '529.982.247-25';
const VALID_CNPJ_BUYER = '11.222.333/0001-81';
const VALID_STORE_CNPJ = '12.345.678/0001-95';
const VALID_RENAVAM = '00639884962';
const VALID_CHASSIS = '9BRB33BE6P1000001';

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
  return { status: res.status, data };
}

async function loginAs(email, password = 'Admin@123456') {
  const res = await api('POST', '/api/auth/login', { email, password });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data.token;
}

function buildPayload(overrides = {}) {
  const basePayload = {
    documentType: 'compra_venda',
    buyer: {
      mode: 'new',
      name: 'Maria Clara Ribeiro',
      cpfCnpj: VALID_CPF,
      phone: '(61) 99876-5432',
      email: 'maria.clara@exemplo.com.br',
      rg: '1234567',
      rgIssuer: 'SSP/DF',
      maritalStatus: 'Solteira',
      profession: 'Analista',
      address: {
        zip: '70040-010',
        street: 'SBS Quadra 2',
        number: '120',
        complement: 'Sala 405',
        neighborhood: 'Asa Sul',
        city: 'Brasília',
        state: 'DF'
      }
    },
    vehicle: {
      source: 'stock',
      vehicleId: 1,
      title: 'Sedan Urbano Confort',
      brand: 'Sedan',
      model: 'Urbano Confort',
      version: '1.0 Flex Manual',
      yearFab: 2022,
      yearModel: 2023,
      plate: 'BRA2E19',
      renavam: VALID_RENAVAM,
      chassis: VALID_CHASSIS,
      color: 'Prata Sirius',
      fuel: 'Flex',
      km: 28500,
      keysCount: 2
    },
    declarations: {
      debitsStatus: 'livre',
      debitsNote: '',
      encumbranceStatus: 'sem_gravame',
      encumbranceNote: '',
      historyStatus: 'sem_sinistro',
      historyNote: '',
      recallStatus: 'sem_recall',
      recallNote: ''
    },
    inspection: {
      attachToSale: true,
      items: CONTRACT_INSPECTION_ITEMS.map(item => ({ key: item.key, status: 'conforme', note: '' })),
      generalNotes: 'Veículo entregue lavado e revisado.'
    },
    commercial: {
      totalCents: 6890000,
      depositCents: 500000,
      depositDate: '2026-12-10',
      balanceDueDate: '2026-12-15',
      paymentMethod: 'pix',
      paymentNotes: 'Saldo via PIX na retirada.',
      transferCostResponsibility: 'comprador',
      transferDeadlineDays: DEFAULT_TRANSFER_DEADLINE_DAYS,
      warrantyMode: 'motor_cambio',
      warrantyDays: DEFAULT_WARRANTY_DAYS,
      warrantyKmLimit: 5000,
      deliveryDate: '2026-12-15',
      deliveryLocation: 'SIA Trecho 3, Lote 10 - Guará - Brasília/DF'
    },
    closing: {
      signatureDate: '2026-12-10',
      signaturePlace: 'Brasília/DF',
      jurisdictionForum: 'Brasília/DF',
      witnesses: [{ name: 'João Testemunha', document: '9988776-SSP' }]
    },
    clauses: {}
  };

  return {
    ...basePayload,
    ...overrides,
    buyer: { ...basePayload.buyer, ...(overrides.buyer || {}), address: { ...basePayload.buyer.address, ...(overrides.buyer?.address || {}) } },
    vehicle: { ...basePayload.vehicle, ...(overrides.vehicle || {}) },
    declarations: { ...basePayload.declarations, ...(overrides.declarations || {}) },
    inspection: { ...basePayload.inspection, ...(overrides.inspection || {}) },
    commercial: { ...basePayload.commercial, ...(overrides.commercial || {}) },
    closing: { ...basePayload.closing, ...(overrides.closing || {}) }
  };
}

test('Migração 012 atualiza banco v11 preservando contratos e aditivos e suporta veículo manual nulo', () => {
  const v11Path = path.join(tempDir, 'v11-legacy.db');
  const legacyDb = new DatabaseSync(v11Path);
  try {
    legacyDb.exec('PRAGMA foreign_keys = ON;');
    legacyDb.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
    for (const m of migrations.filter(item => item.id <= 11)) {
      legacyDb.exec(m.sql);
      legacyDb.prepare('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)').run(m.id, m.name, '2026-12-01T00:00:00Z');
    }
    legacyDb.prepare("INSERT INTO users (name, email, password_hash, role, tier, active) VALUES ('Dono', 'dono@v11.test', 'x:y', 'proprietario', 3, 1)").run();
    legacyDb.prepare("INSERT INTO vehicles (title, year, color, price, status) VALUES ('Carro Antigo', '2020', 'Prata', 45000, 'disponivel')").run();
    legacyDb.prepare("INSERT INTO clients (name, cpf_encrypted, phone, address_encrypted) VALUES ('Cliente V11', ?, '(11) 99999-0000', ?)").run(encryptSensitive(VALID_CPF), encryptSensitive('Rua V11, 10'));
    legacyDb.prepare("INSERT INTO contracts (id, code, type, vehicle_id, client_id, terms_data, status, created_by) VALUES (1, 'CTR-2026-0001', 'compra_venda', 1, 1, '{\"legacy\":true}', 'assinado', 1)").run();
    legacyDb.prepare("INSERT INTO contracts (id, code, type, vehicle_id, client_id, parent_contract_id, terms_data, status, created_by) VALUES (2, 'CTR-EXP-0002', 'termo_aditivo', 1, 1, 1, '{\"amendmentReason\":\"Ajuste\"}', 'emitido', 1)").run();

    const applied = runMigrations(legacyDb, { backupDir: path.join(tempDir, 'backups-v11') });
    assert.ok(applied.includes(12) && applied.includes(13));
    assert.deepEqual(runMigrations(legacyDb, { backupDir: path.join(tempDir, 'backups-v11') }), []);

    const migratedContracts = legacyDb.prepare('SELECT id, code, parent_contract_id, buyer_name, vehicle_title FROM contracts ORDER BY id ASC').all();
    assert.equal(migratedContracts.length, 2);
    assert.equal(migratedContracts[0].buyer_name, 'Cliente V11');
    assert.equal(migratedContracts[1].parent_contract_id, 1);

    const manualInsert = legacyDb.prepare("INSERT INTO contracts (code, type, vehicle_id, client_id, terms_data, status) VALUES ('CTR-MANUAL-1', 'vistoria_simples', NULL, 1, '{}', 'emitido')").run();
    assert.ok(manualInsert.lastInsertRowid > 0);
  } finally {
    legacyDb.close();
  }
});

test('Bloqueia emissão formal sem Razão Social e CNPJ em store_profile e valida entradas e XSS', async () => {
  const ownerToken = await loginAs('proprietario@lojaexemplo.com.br');
  const auth = { Authorization: `Bearer ${ownerToken}` };

  const blocked = await api('POST', '/api/contracts/generate', buildPayload(), auth);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.data.code, 'STORE_PROFILE_INCOMPLETE');

  // Preenche dados cadastrais na aba Loja (store_profile)
  const db = getDb();
  db.prepare(`
    UPDATE store_profile
    SET legal_name = 'Auto Elite Comércio de Veículos LTDA',
        trade_name = 'Auto Elite Seminovos',
        cnpj = ?,
        responsible_name_encrypted = ?
    WHERE id = 1
  `).run(VALID_STORE_CNPJ, encryptSensitive('Carlos Silva'));

  // Valor total zero em Compra e Venda deve falhar
  const zeroTotal = await api('POST', '/api/contracts/generate', buildPayload({ commercial: { totalCents: 0, depositCents: 0 } }), auth);
  assert.equal(zeroTotal.status, 400);
  assert.ok(zeroTotal.data.errors['commercial.totalCents']);

  // Sinal zero ou maior que o total no Recibo de Sinal deve falhar
  const zeroDeposit = await api('POST', '/api/contracts/generate', buildPayload({ documentType: 'recibo_sinal', commercial: { depositCents: 0 } }), auth);
  assert.equal(zeroDeposit.status, 400);
  assert.ok(zeroDeposit.data.errors['commercial.depositCents']);

  // CPF inválido, RENAVAM inválido, chassi com I/O/Q e XSS em cláusula devem falhar
  const badFields = await api('POST', '/api/contracts/generate', buildPayload({
    buyer: { cpfCnpj: '111.111.111-11' },
    vehicle: { renavam: '12345678909', chassis: '9BRB33BE6I1000001', plate: '1234567' },
    clauses: { objeto: '<script>alert(1)</script>' }
  }), auth);
  assert.equal(badFields.status, 400);
  assert.ok(badFields.data.errors['buyer.cpfCnpj']);
  assert.ok(badFields.data.errors['vehicle.renavam']);
  assert.ok(badFields.data.errors['vehicle.chassis']);
  assert.ok(badFields.data.errors['vehicle.plate']);
  assert.ok(badFields.data.errors['clauses.objeto']);

  // Ressalva na vistoria exige nota explicativa
  const badInspection = await api('POST', '/api/contracts/generate', buildPayload({
    documentType: 'vistoria_simples',
    commercial: { totalCents: 0, depositCents: 0 },
    inspection: {
      attachToSale: true,
      items: CONTRACT_INSPECTION_ITEMS.map((item, idx) => ({
        key: item.key,
        status: idx === 0 ? 'ressalva' : 'conforme',
        note: ''
      }))
    }
  }), auth);
  assert.equal(badInspection.status, 400);
  assert.ok(badInspection.data.errors['inspection.items.estrutura_lataria.note']);
});

test('Emissão atualiza estoque por tipo, cifra LGPD em repouso e aplica RBAC/auditoria', async () => {
  const ownerToken = await loginAs('proprietario@lojaexemplo.com.br');
  const managerToken = await loginAs('gerente@lojaexemplo.com.br');
  const attendantToken = await loginAs('atendente@lojaexemplo.com.br');
  const db = getDb();

  // Veículo 1 começa disponivel
  assert.equal(db.prepare('SELECT status FROM vehicles WHERE id = 1').get().status, 'disponivel');

  // 1. Atendente emite Vistoria Simples -> status do veículo permanece 'disponivel'
  const vRes = await api('POST', '/api/contracts/generate', buildPayload({
    documentType: 'vistoria_simples',
    commercial: { totalCents: 0, depositCents: 0 },
    vehicle: { vehicleId: 1 }
  }), { Authorization: `Bearer ${attendantToken}` });
  assert.equal(vRes.status, 201, JSON.stringify(vRes.data));
  assert.equal(db.prepare('SELECT status FROM vehicles WHERE id = 1').get().status, 'disponivel');

  // 2. Atendente tenta emitir Compra e Venda -> 403
  const attSaleBlocked = await api('POST', '/api/contracts/generate', buildPayload({ vehicle: { vehicleId: 1 } }), { Authorization: `Bearer ${attendantToken}` });
  assert.equal(attSaleBlocked.status, 403);

  // 3. Atendente emite Recibo de Sinal -> status do veículo passa para 'reservado' na mesma transação
  const sRes = await api('POST', '/api/contracts/generate', buildPayload({
    documentType: 'recibo_sinal',
    vehicle: { vehicleId: 1 },
    commercial: { totalCents: 6890000, depositCents: 300000 }
  }), { Authorization: `Bearer ${attendantToken}` });
  assert.equal(sRes.status, 201, JSON.stringify(sRes.data));
  assert.equal(db.prepare('SELECT status FROM vehicles WHERE id = 1').get().status, 'reservado');

  // Verifica cifragem em repouso de clients e contracts
  const clientRow = db.prepare('SELECT * FROM clients WHERE id = ?').get(sRes.data.clientSync.clientId);
  assert.ok(!String(clientRow.cpf_encrypted).includes('529.982'));
  assert.ok(!String(clientRow.rg_encrypted).includes('1234567'));
  assert.ok(!String(clientRow.address_encrypted).includes('SBS Quadra 2'));
  assert.ok(!String(clientRow.details_encrypted).includes('Asa Sul'));
  assert.equal(decryptSensitive(clientRow.cpf_encrypted), VALID_CPF);
  assert.equal(decryptSensitive(clientRow.rg_encrypted), '1234567');

  const contractRow = db.prepare('SELECT snapshot_encrypted, total_cents, deposit_cents FROM contracts WHERE id = ?').get(sRes.data.id);
  assert.ok(!String(contractRow.snapshot_encrypted).includes('529.982.247-25'));
  assert.ok(!String(contractRow.snapshot_encrypted).includes('Maria Clara'));
  assert.equal(contractRow.total_cents, 6890000);
  assert.equal(contractRow.deposit_cents, 300000);

  // 4. Gerente emite Compra e Venda para o mesmo veículo (agora com comprador PJ por CNPJ e cliente atualizado sem duplicar) -> 'vendido'
  const cvRes = await api('POST', '/api/contracts/generate', buildPayload({
    documentType: 'compra_venda',
    buyer: { mode: 'existing', clientId: clientRow.id, cpfCnpj: VALID_CNPJ_BUYER, name: 'Transportadora Ribeiro LTDA' },
    vehicle: { vehicleId: 1 }
  }), { Authorization: `Bearer ${managerToken}` });
  assert.equal(cvRes.status, 201, JSON.stringify(cvRes.data));
  const vehicleAfterSale = db.prepare('SELECT status, sale_price, sold_at FROM vehicles WHERE id = 1').get();
  assert.equal(vehicleAfterSale.status, 'vendido');
  assert.equal(vehicleAfterSale.sale_price, 68900);
  assert.ok(vehicleAfterSale.sold_at);
  assert.equal(db.prepare('SELECT document_type FROM clients WHERE id = ?').get(clientRow.id).document_type, 'cnpj');

  // 5. Bloqueio de venda/reserva duplicada para veículo já vendido (409)
  const soldBlocked = await api('POST', '/api/contracts/generate', buildPayload({
    documentType: 'recibo_sinal',
    vehicle: { vehicleId: 1 }
  }), { Authorization: `Bearer ${ownerToken}` });
  assert.equal(soldBlocked.status, 409);
  assert.equal(soldBlocked.data.code, 'VEHICLE_ALREADY_SOLD');

  // 6. Veículo manual fora do estoque funciona sem erro e grava vehicle_id NULL
  const manualRes = await api('POST', '/api/contracts/generate', buildPayload({
    documentType: 'compra_venda',
    vehicle: { source: 'manual', vehicleId: null, title: 'Honda Civic Touring', brand: 'Honda', model: 'Civic' }
  }), { Authorization: `Bearer ${ownerToken}` });
  assert.equal(manualRes.status, 201);
  assert.equal(db.prepare('SELECT vehicle_id FROM contracts WHERE id = ?').get(manualRes.data.id).vehicle_id, null);

  // 7. Escopo de leitura por perfil e cancelamento
  const ownerList = await api('GET', '/api/contracts', undefined, { Authorization: `Bearer ${ownerToken}` });
  const attList = await api('GET', '/api/contracts', undefined, { Authorization: `Bearer ${attendantToken}` });
  assert.equal(ownerList.status, 200);
  assert.ok(ownerList.data.length > attList.data.length);
  assert.equal((await api('GET', `/api/contracts/${manualRes.data.id}`, undefined, { Authorization: `Bearer ${attendantToken}` })).status, 403);
  assert.equal((await api('GET', `/api/contracts/${sRes.data.id}`, undefined, { Authorization: `Bearer ${attendantToken}` })).status, 200);

  // Cancelamento negado a atendente e permitido a proprietário/gerente com motivo
  assert.equal((await api('POST', `/api/contracts/${sRes.data.id}/cancel`, { reason: 'Desistência do comprador' }, { Authorization: `Bearer ${attendantToken}` })).status, 403);
  assert.equal((await api('POST', `/api/contracts/${cvRes.data.id}/cancel`, { reason: 'Abc' }, { Authorization: `Bearer ${managerToken}` })).status, 400);
  const cancelled = await api('POST', `/api/contracts/${cvRes.data.id}/cancel`, { reason: 'Erro de preenchimento de prazo comercial' }, { Authorization: `Bearer ${managerToken}` });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.contract.status, 'cancelado');
  assert.equal((await api('POST', `/api/contracts/${cvRes.data.id}/cancel`, { reason: 'Repetido' }, { Authorization: `Bearer ${ownerToken}` })).status, 409);

  // 8. Bloqueio de conta provisória (mustChangePassword) e rotas inexistentes/públicas (404)
  db.prepare("UPDATE users SET must_change_password = 1 WHERE email = 'gerente@lojaexemplo.com.br'").run();
  assert.equal((await api('GET', '/api/contracts', undefined, { Authorization: `Bearer ${managerToken}` })).status, 403);
  db.prepare("UPDATE users SET must_change_password = 0 WHERE email = 'gerente@lojaexemplo.com.br'").run();

  assert.equal((await api('GET', '/api/contracts')).status, 401);
  assert.equal((await api('GET', '/api/contracts/public')).status, 404);
  assert.equal((await api('GET', '/api/public/contracts')).status, 404);

  // 9. Auditoria sem vazamento de PII e snapshot do WhatsApp sem CPF/RG/endereço
  assert.ok(!String(manualRes.data.model.whatsappMessage).includes('529.982'));
  assert.ok(!String(manualRes.data.model.whatsappMessage).includes('Asa Sul'));
  const auditRows = db.prepare("SELECT details FROM audit_logs WHERE entity IN ('contracts', 'vehicles') ORDER BY id DESC LIMIT 10").all();
  const auditBlob = JSON.stringify(auditRows);
  assert.ok(!auditBlob.includes('529.982'));
  assert.ok(!auditBlob.includes('1234567'));
  assert.ok(!auditBlob.includes('Asa Sul'));
  assert.ok(!auditBlob.includes('11.222.333'));

  // 10. Exportação LGPD de backup decifra colunas *_encrypted sem erro
  const exportOut = path.join(tempDir, 'export-contracts');
  const exportRun = spawnSync(process.execPath, [path.join(ROOT, 'server/src/cli/export.js'), '--out', exportOut], {
    env: { ...process.env },
    encoding: 'utf8'
  });
  assert.equal(exportRun.status, 0, exportRun.stderr);
  const exportedContracts = JSON.parse(fs.readFileSync(path.join(exportOut, 'contracts.json'), 'utf8'));
  const targetExported = exportedContracts.find(c => c.id === manualRes.data.id);
  assert.ok(targetExported.snapshot && String(targetExported.snapshot).includes('Honda Civic'));
});

test('Lote 3: provision.js, SEED_DEMO=true, backup.js e restore-test.js preservam snapshots cifrados de contratos', async () => {
  const workDir = path.join(tempDir, 'lote3-cli');
  const provOut = path.join(workDir, 'clientes');
  const clientSlug = 'auto-lote3';
  const cleanEnv = { ...process.env };
  for (const key of ['DATABASE_PATH', 'DATA_DIR', 'MEDIA_DIR', 'BACKUP_DIR', 'MERCHANT_TIER', 'DATA_ENCRYPTION_KEY', 'NODE_ENV', 'ADMIN_API_KEY', 'STORE_NAME', 'STORE_CNPJ', 'CORS_ORIGINS', 'BACKUP_PASSPHRASE']) {
    delete cleanEnv[key];
  }

  const provRun = spawnSync(process.execPath, [
    '--no-warnings', path.join(ROOT, 'server/src/cli/provision.js'),
    '--client', clientSlug,
    '--tier', '2',
    '--name', 'Revenda Lote 3',
    '--cnpj', VALID_STORE_CNPJ,
    '--city', 'Brasília',
    '--uf', 'DF',
    '--owner-name', 'Marcos Dono',
    '--owner-email', 'marcos@lotetres.com.br',
    '--origin', 'https://www.lotetres.com.br',
    '--port', '3188',
    '--out', provOut
  ], { env: cleanEnv, encoding: 'utf8' });
  assert.equal(provRun.status, 0, provRun.stderr);

  const clientDir = path.join(provOut, clientSlug);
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

  const provDb = new DatabaseSync(path.join(clientDir, 'data', 'merchant.db'), { readOnly: true });
  try {
    const profile = provDb.prepare('SELECT store_name, legal_name, cnpj, responsible_name_encrypted FROM store_profile WHERE id = 1').get();
    assert.equal(profile.legal_name, 'Revenda Lote 3');
    assert.equal(profile.cnpj, VALID_STORE_CNPJ);
    assert.ok(profile.responsible_name_encrypted);
  } finally {
    provDb.close();
  }

  // Valida SEED_DEMO=true em banco isolado + backup.js + restore-test.js
  const demoDir = path.join(workDir, 'demo-inst');
  fs.mkdirSync(path.join(demoDir, 'data', 'media'), { recursive: true });
  fs.mkdirSync(path.join(demoDir, 'backups'), { recursive: true });
  const demoEnv = {
    ...cleanEnv,
    NODE_ENV: 'development',
    MERCHANT_TIER: '3',
    SEED_DEMO: 'true',
    STORE_NAME: 'Demo Contratos',
    STORE_CNPJ: VALID_STORE_CNPJ,
    DATA_ENCRYPTION_KEY: envVars.DATA_ENCRYPTION_KEY,
    BACKUP_PASSPHRASE: envVars.BACKUP_PASSPHRASE,
    DATA_DIR: path.join(demoDir, 'data'),
    MEDIA_DIR: path.join(demoDir, 'data', 'media'),
    BACKUP_DIR: path.join(demoDir, 'backups'),
    DATABASE_PATH: path.join(demoDir, 'data', 'merchant.db')
  };

  const seedUrl = pathToFileURL(path.join(ROOT, 'server/src/database/seed.js')).href;
  const dbUrl = pathToFileURL(path.join(ROOT, 'server/src/database/db.js')).href;
  const seedRun = spawnSync(process.execPath, [
    '--no-warnings', '--input-type=module', '-e',
    `import { runSeed } from ${JSON.stringify(seedUrl)}; import { closeDb } from ${JSON.stringify(dbUrl)}; await runSeed(3); closeDb();`
  ], { env: demoEnv, encoding: 'utf8' });
  assert.equal(seedRun.status, 0, seedRun.stderr);

  const demoDb = new DatabaseSync(path.join(demoDir, 'data', 'merchant.db'), { readOnly: true });
  try {
    const profile = demoDb.prepare('SELECT legal_name, cnpj FROM store_profile WHERE id = 1').get();
    assert.ok(profile.legal_name.includes('Demo Contratos'));
    assert.equal(profile.cnpj, VALID_STORE_CNPJ);
    const seededContracts = demoDb.prepare('SELECT code, type, snapshot_encrypted FROM contracts ORDER BY id ASC').all();
    assert.equal(seededContracts.length, 2);
    assert.ok(seededContracts.every(c => c.snapshot_encrypted && !String(c.snapshot_encrypted).includes('Juliana')));
  } finally {
    demoDb.close();
  }

  const backupRun = spawnSync(process.execPath, ['--no-warnings', path.join(ROOT, 'server/src/cli/backup.js')], { env: demoEnv, encoding: 'utf8' });
  assert.equal(backupRun.status, 0, backupRun.stdout + backupRun.stderr);
  const restoreRun = spawnSync(process.execPath, ['--no-warnings', path.join(ROOT, 'server/src/cli/restore-test.js')], { env: demoEnv, encoding: 'utf8' });
  assert.equal(restoreRun.status, 0, restoreRun.stdout + restoreRun.stderr);

  const report = JSON.parse(fs.readFileSync(path.join(demoEnv.BACKUP_DIR, 'restore-test-status.json'), 'utf8'));
  assert.equal(report.ok, true);
  assert.equal(report.counts.contracts, 2);
  assert.equal(report.contractSnapshotReadable, true);
  assert.equal(report.sensitiveDataReadable, true);

  // Confirma export.js decifra também o banco semeado com Lote 3
  const exportSeedOut = path.join(workDir, 'export-seed');
  const exportSeedRun = spawnSync(process.execPath, ['--no-warnings', path.join(ROOT, 'server/src/cli/export.js'), '--out', exportSeedOut], { env: demoEnv, encoding: 'utf8' });
  assert.equal(exportSeedRun.status, 0, exportSeedRun.stderr);
  const seedExportContracts = JSON.parse(fs.readFileSync(path.join(exportSeedOut, 'contracts.json'), 'utf8'));
  assert.equal(seedExportContracts.length, 2);
  assert.ok(seedExportContracts.every(c => String(c.snapshot).includes('Juliana Mendes')));
  void instEnv;
});

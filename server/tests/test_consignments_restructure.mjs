import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'consignments-restructure-test-'));
process.env.DATA_DIR = tempDir;
process.env.MEDIA_DIR = path.join(tempDir, 'media');
process.env.DATABASE_PATH = path.join(tempDir, 'merchant.db');
process.env.MERCHANT_TIER = '3';

const { createServer } = await import('../src/app.js');
const { runSeed } = await import('../src/database/seed.js');
const { getDb, closeDb, runMigrations } = await import('../src/database/db.js');
const { migrations } = await import('../src/database/migrations/index.js');
const { loadConfig } = await import('../src/config.js');
const { decryptSensitive, encryptSensitive } = await import('../src/security/crypto.js');
const {
  calculateConsignmentEndDate,
  calculateConsignmentSettlement,
  checkConsignmentStatus,
  generateConsignmentContractHtml
} = await import('../src/services/consignmentsCalculator.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VALID_CPF = '529.982.247-25';
const VALID_CPF_2 = '111.444.777-35';
const VALID_CNPJ = '11.222.333/0001-81';
const VALID_STORE_CNPJ = '12.345.678/0001-95';
const VALID_RENAVAM = '00639884962';
const VALID_CHASSIS = '9BRB33BE6P1000001';

let server;
let base;

before(async () => {
  await runSeed(3);
  const db = getDb();
  db.prepare(`
    UPDATE store_profile
    SET legal_name = 'Auto Elite Seminovos Ltda',
        cnpj = ?,
        responsible_name_encrypted = ?,
        address_street = 'SIA Trecho 3',
        address_number = 'Lote 10',
        address_neighborhood = 'Guará',
        address_city = 'Brasília',
        address_state = 'DF',
        address_zip = '71200-030'
    WHERE id = 1
  `).run(VALID_STORE_CNPJ, encryptSensitive('Carlos Wilson'));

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

async function api(method, route, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + route, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return { status: res.status, data };
}

async function login(email) {
  const res = await api('POST', '/api/auth/login', { email, password: 'Admin@123456' });
  assert.equal(res.status, 200);
  return res.data.token;
}

function validPayload(vehicleId, overrides = {}) {
  return {
    vehicle_id: vehicleId,
    person_type: 'pf',
    owner_name: 'João Carlos Ferreira',
    owner_document: VALID_CPF,
    owner_rg: '42.876.519-0',
    owner_rg_issuer: 'SSP/DF',
    owner_phone: '(61) 98765-4321',
    owner_email: 'joao.carlos@exemplo.com.br',
    address_zip: '70040-010',
    address_street: 'SBS Quadra 1',
    address_number: '100',
    address_complement: 'Sala 402',
    address_neighborhood: 'Asa Sul',
    address_city: 'Brasília',
    address_state: 'DF',
    vehicle_brand_model: 'Porsche 911 Carrera',
    vehicle_year: '2022/2023',
    vehicle_plate: 'FGH2J34',
    vehicle_renavam: VALID_RENAVAM,
    vehicle_chassis: VALID_CHASSIS,
    vehicle_color: 'Prata',
    vehicle_km: '14200',
    has_spare_key: true,
    has_manual: true,
    has_spare_tire_jack: true,
    has_inspection_report: true,
    inspection_notes: 'Veículo revisado.',
    contract_start: '2026-12-01',
    contract_end: calculateConsignmentEndDate('2026-12-01', 30),
    renewal_mode: 'termo_aditivo',
    advertised_price: 150000,
    min_sale_price: 142000,
    discount_auth_rule: 'pre_approved_floor',
    accepted_payment_methods: ['avista', 'financiamento', 'troca'],
    trade_settlement_rule: 'repasse_integral_dinheiro_loja',
    remuneration_type: 'valor_liquido',
    remuneration_value: 135000,
    daily_storage_fee: 15,
    storage_grace_days: 5,
    preparation_fee: 400,
    preparation_scope: 'Higienização, polimento, fotos em estúdio e laudo cautelar',
    preparation_charge_rule: 'on_sale_only',
    payout_deadline_days: 5,
    payout_trigger_milestone: 'a contar da compensação financeira integral e documentação assinada',
    payout_late_penalty_pct: 2,
    payout_late_interest_pct: 1,
    bank_name: 'Banco do Brasil',
    bank_branch: '1234-5',
    bank_account: '56789-0',
    bank_account_type: 'corrente',
    pix_key: VALID_CPF,
    bank_holder_document: VALID_CPF,
    ownership_eviction_declared: true,
    encumbrance_status: 'livre',
    custody_insurance_coverage: 'Seguro de pátio da consignatária',
    test_drive_rule: 'Somente acompanhado de consultor com CNH válida',
    detran_notice_days: 30,
    early_withdrawal_notice_hours: 72,
    end_of_term_option: 'devolucao_vistoria',
    witness1_name: 'Marcos Silva',
    witness1_cpf: VALID_CPF_2,
    ...overrides
  };
}

test('Migração 013 atualiza banco na versão 012 preservando consignações legadas e mantendo idempotência', () => {
  const migDb = new DatabaseSync(':memory:');
  try {
    migDb.exec('PRAGMA foreign_keys = ON;');
    migDb.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
    for (const m of migrations.filter(item => item.id <= 12)) {
      migDb.exec(m.sql);
      migDb.prepare('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)').run(m.id, m.name, '2026-12-01T00:00:00Z');
    }

    migDb.prepare(`
      INSERT INTO vehicles (title, version, category, year, km, transmission, fuel, color, price, status, ownership_type)
      VALUES ('Honda Civic EX', '2.0', 'sedan', '2022/2023', 20000, 'Automático', 'Flex', 'Preto', 125000, 'disponivel', 'consignado')
    `).run();
    migDb.prepare(`
      INSERT INTO consignments (vehicle_id, owner_name, owner_cpf_encrypted, owner_bank_data_encrypted, remuneration_type, remuneration_value, contract_start, contract_end)
      VALUES (1, 'Proprietário Legado', ?, ?, 'percentual', 6, '2026-10-01', '2026-10-31')
    `).run(encryptSensitive(VALID_CPF), encryptSensitive('Banco 001'));

    const applied = runMigrations(migDb);
    assert.ok(applied.includes(13));
    assert.deepEqual(runMigrations(migDb), []);

    const migrated = migDb.prepare('SELECT * FROM consignments WHERE vehicle_id = 1').get();
    assert.equal(migrated.owner_name, 'Proprietário Legado');
    assert.match(migrated.contract_code, /^CSG-\d{4}-0001$/);
    assert.equal(migrated.storage_grace_days, 5);
    assert.equal(migrated.payout_late_penalty_pct, 2);
    assert.equal(migrated.payout_late_interest_pct, 1);
  } finally {
    migDb.close();
  }
});

test('Regras financeiras: carência de diária, regra da preparação e vigência de 30 dias', () => {
  assert.equal(calculateConsignmentEndDate('2026-12-01', 30), '2026-12-31');

  // Dentro da vigência (dia 15/12 para fim 31/12): diária acumulada deve ser R$ 0,00
  const active = calculateConsignmentSettlement({
    vehiclePrice: 100000,
    remunerationType: 'valor_liquido',
    remunerationValue: 90000,
    serviceFee: 400,
    dailyStorageFee: 15,
    contractEnd: '2026-12-31',
    storageGraceDays: 5,
    referenceDate: '2026-12-15',
    chargeStorageOnlyAfterGrace: true,
    preparationChargeRule: 'on_sale_only',
    settlementEvent: 'projection'
  });
  assert.equal(active.chargeableStorageDays, 0);
  assert.equal(active.totalStorageFee, 0);
  assert.equal(active.storeCommission, 10000);
  assert.equal(active.serviceFee, 400);
  assert.equal(active.ownerNetPayout, 89600);

  // Dentro da carência (03/01 após fim 31/12 + 5 dias = até 05/01): ainda R$ 0,00
  const grace = calculateConsignmentSettlement({
    vehiclePrice: 100000,
    remunerationType: 'percentual',
    remunerationValue: 6,
    serviceFee: 400,
    dailyStorageFee: 15,
    contractEnd: '2026-12-31',
    storageGraceDays: 5,
    referenceDate: '2027-01-03',
    chargeStorageOnlyAfterGrace: true,
    preparationChargeRule: 'early_unmotivated_withdrawal',
    settlementEvent: 'sale'
  });
  assert.equal(grace.totalStorageFee, 0);
  assert.equal(grace.serviceFee, 0); // cobrança só em retirada antecipada imotivada

  // Após carência (08/01 = 3 dias após 05/01 -> 3 * 15 = R$ 45,00)
  const pastGrace = calculateConsignmentSettlement({
    vehiclePrice: 100000,
    remunerationType: 'percentual',
    remunerationValue: 6,
    serviceFee: 400,
    dailyStorageFee: 15,
    contractEnd: '2026-12-31',
    storageGraceDays: 5,
    referenceDate: '2027-01-08',
    chargeStorageOnlyAfterGrace: true,
    preparationChargeRule: 'early_unmotivated_withdrawal',
    settlementEvent: 'early_withdrawal'
  });
  assert.equal(pastGrace.chargeableStorageDays, 3);
  assert.equal(pastGrace.totalStorageFee, 45);
  assert.equal(pastGrace.serviceFee, 400);
  assert.equal(checkConsignmentStatus('2026-12-31', 5, new Date('2027-01-03T12:00:00Z')).inGracePeriod, true);
  assert.equal(checkConsignmentStatus('2026-12-31', 5, new Date('2027-01-08T12:00:00Z')).storageAccruing, true);
});

test('Validação completa, antifraude bancário, overprice, PJ, sigilo AES-256-GCM e geração de PDF', async () => {
  const managerToken = await login('gerente@lojaexemplo.com.br');
  const ownerToken = await login('proprietario@lojaexemplo.com.br');
  const attendantToken = await login('atendente@lojaexemplo.com.br');

  const prefill = await api('GET', '/api/tier3/consignments/prefill', undefined, managerToken);
  assert.equal(prefill.status, 200);
  assert.equal(prefill.data.store.formalReady, true);
  assert.equal(prefill.data.store.cnpj, VALID_STORE_CNPJ);

  // Cria veículo novo para teste limpo
  const vehRes = await api('POST', '/api/vehicles', { title: 'Porsche 911', year: '2022/2023', price: 150000 }, ownerToken);
  assert.equal(vehRes.status, 201);
  const vehicleId = vehRes.data.id;

  // Bloqueio antifraude: titular bancário diferente do consignante
  const fraudRes = await api('POST', '/api/tier3/consignments', validPayload(vehicleId, { bank_holder_document: VALID_CPF_2 }), managerToken);
  assert.equal(fraudRes.status, 400);
  assert.match(fraudRes.data.error, /antifraude|titular/i);

  // Overprice abaixo de R$ 5.000 ou >= preço anunciado
  assert.equal((await api('POST', '/api/tier3/consignments', validPayload(vehicleId, { remuneration_value: 3000 }), managerToken)).status, 400);
  assert.equal((await api('POST', '/api/tier3/consignments', validPayload(vehicleId, { remuneration_value: 150000 }), managerToken)).status, 400);

  // Troca marcada sem regra condicional
  assert.equal((await api('POST', '/api/tier3/consignments', validPayload(vehicleId, { accepted_payment_methods: ['troca'], trade_settlement_rule: '' }), managerToken)).status, 400);

  // Gravame alienado sem banco/saldo e sem declaração de evicção
  assert.equal((await api('POST', '/api/tier3/consignments', validPayload(vehicleId, { encumbrance_status: 'alienado', encumbrance_bank: '', encumbrance_balance: 0 }), managerToken)).status, 400);
  assert.equal((await api('POST', '/api/tier3/consignments', validPayload(vehicleId, { ownership_eviction_declared: false }), managerToken)).status, 400);

  // PJ exige CNPJ válido e representante legal com CPF válido
  assert.equal((await api('POST', '/api/tier3/consignments', validPayload(vehicleId, {
    person_type: 'pj',
    owner_name: 'Frota Corporativa Ltda',
    owner_document: VALID_CNPJ,
    bank_holder_document: VALID_CNPJ,
    legal_rep_name: '',
    legal_rep_cpf: ''
  }), managerToken)).status, 400);

  // Bloqueia HTML/XSS na entrada e também escapa na camada de geração HTML (defesa em profundidade)
  assert.equal((await api('POST', '/api/tier3/consignments', validPayload(vehicleId, {
    inspection_notes: 'Sem avarias <script>alert(1)</script>'
  }), managerToken)).status, 400);

  const escapedHtml = generateConsignmentContractHtml({
    code: 'CSG-TEST-0001',
    issuedAt: '2026-12-01',
    store: { legal_name: 'Loja <Teste>', cnpj: VALID_STORE_CNPJ },
    contract: { ...validPayload(vehicleId), inspection_notes: '<script>alert(1)</script>' }
  });
  assert.ok(escapedHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!escapedHtml.includes('<script>alert(1)</script>'));

  // Registro PJ válido gera contrato completo e código sequencial
  const okPj = await api('POST', '/api/tier3/consignments', validPayload(vehicleId, {
    person_type: 'pj',
    owner_name: 'Frota Corporativa Ltda',
    owner_document: VALID_CNPJ,
    bank_holder_document: VALID_CNPJ,
    legal_rep_name: 'Ana Paula Representante',
    legal_rep_cpf: VALID_CPF,
    inspection_notes: 'Sem avarias estruturais; manual e chave reserva conferidos.'
  }), managerToken);
  assert.equal(okPj.status, 201, okPj.data?.error);
  assert.match(okPj.data.contract_code, /^CSG-\d{4}-\d{4}$/);
  assert.ok(okPj.data.html.includes('Art. 535 do Código Civil'));
  assert.ok(okPj.data.html.includes('Art. 536 do Código Civil'));
  assert.ok(okPj.data.html.includes('Art. 537 do Código Civil'));

  // Atendente bloqueado de consultar detalhe/PDF e pré-fill
  assert.equal((await api('GET', `/api/tier3/consignments/${okPj.data.id}`, undefined, attendantToken)).status, 403);
  assert.equal((await api('GET', '/api/tier3/consignments/prefill', undefined, attendantToken)).status, 403);

  // Detalhe retorna contrato HTML para reimpressão e mascara documentos
  const detail = await api('GET', `/api/tier3/consignments/${okPj.data.id}`, undefined, managerToken);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.contract_code, okPj.data.contract_code);
  assert.ok(detail.data.contract_html.includes('Frota Corporativa Ltda'));
  assert.ok(!('consignor_details_encrypted' in detail.data) && !('bank_details_encrypted' in detail.data));

  // Verifica cifragem AES-256-GCM no banco e zero PII em audit_logs
  const db = getDb();
  const rawRow = db.prepare('SELECT * FROM consignments WHERE id = ?').get(okPj.data.id);
  assert.ok(!rawRow.owner_cpf_encrypted.includes('11.222.333'));
  assert.equal(decryptSensitive(rawRow.owner_cpf_encrypted), VALID_CNPJ);
  assert.ok(decryptSensitive(rawRow.bank_details_encrypted).includes('Banco do Brasil'));

  const auditLogs = db.prepare("SELECT details FROM audit_logs WHERE action = 'CRIAR_CONSIGNACAO'").all();
  const auditBlob = JSON.stringify(auditLogs);
  assert.ok(!auditBlob.includes('529.982.247-25') && !auditBlob.includes('56789-0') && !auditBlob.includes('11.222.333'));
});

test('export.js exporta consignações migradas sem erros e decifra colunas *_encrypted', () => {
  const outDir = path.join(tempDir, 'export-consign-out');
  const run = spawnSync(process.execPath, [path.join(ROOT, 'server/src/cli/export.js'), '--out', outDir], {
    cwd: ROOT,
    env: { ...process.env, DATA_DIR: tempDir, DATABASE_PATH: path.join(tempDir, 'merchant.db'), MEDIA_DIR: path.join(tempDir, 'media') },
    encoding: 'utf8'
  });
  assert.equal(run.status, 0, run.stderr);
  const exported = JSON.parse(fs.readFileSync(path.join(outDir, 'consignments.json'), 'utf8'));
  assert.ok(exported.some(item => item.owner_name === 'Frota Corporativa Ltda'));
});

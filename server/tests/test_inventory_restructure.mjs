import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-restructure-test-'));
process.env.DATA_DIR = tempDir;
process.env.MEDIA_DIR = path.join(tempDir, 'media');
process.env.DATABASE_PATH = path.join(tempDir, 'merchant.db');
process.env.MERCHANT_TIER = '3';

const { createServer } = await import('../src/app.js');
const { runSeed } = await import('../src/database/seed.js');
const { getDb, closeDb, runMigrations } = await import('../src/database/db.js');
const { migrations } = await import('../src/database/migrations/index.js');
const { loadConfig } = await import('../src/config.js');
const { entryDateFromDaysAgo, getDaysInStock } = await import('../../packages/merchant-core/src/utils/vehicles.js');

let server;
let base;

before(async () => {
  await runSeed(3);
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
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

async function login(email) {
  const res = await api('POST', '/api/auth/login', { email, password: 'Admin@123456' });
  assert.equal(res.status, 200);
  return res.data.token;
}

test('Migração 014 atualiza banco v13 preservando veículos e mantendo idempotência', () => {
  const migDb = new DatabaseSync(':memory:');
  try {
    migDb.exec('PRAGMA foreign_keys = ON;');
    migDb.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
    for (const m of migrations.filter(item => item.id <= 13)) {
      migDb.exec(m.sql);
      migDb.prepare('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)').run(m.id, m.name, '2026-12-01T00:00:00Z');
    }
    migDb.prepare(`
      INSERT INTO vehicles (title, version, category, year, km, color, price, status, ownership_type)
      VALUES ('Mercedes-AMG G 63', 'V8', 'suv', '2023/2024', 1200, 'Cinza', 2450000, 'disponivel', 'proprio')
    `).run();

    assert.deepEqual(runMigrations(migDb), migrations.filter(m => m.id >= 14).map(m => m.id));
    assert.deepEqual(runMigrations(migDb), []);

    const v = migDb.prepare('SELECT id, lifecycle_status, internal_code, entry_date FROM vehicles WHERE id = 1').get();
    assert.equal(v.lifecycle_status, 'disponivel');
    assert.equal(v.internal_code, 'EST-0001');
    assert.equal(v.entry_date, null);
  } finally {
    migDb.close();
  }
});

test('Estoque servidor: entry_date (71 dias), busca por placa/chassi, bloqueio DELETE com histórico, transição e sigilo público', async () => {
  const managerToken = await login('gerente@lojaexemplo.com.br');
  const ownerToken = await login('proprietario@lojaexemplo.com.br');

  const entry71 = entryDateFromDaysAgo(71);
  const created = await api('POST', '/api/vehicles', {
    brand: 'Mercedes-Benz',
    title: 'AMG G 63 Magno',
    version: '4.0 V8 BiTurbo',
    category: 'suv',
    year: '2023/2024',
    km: 1850,
    transmission: 'Automático',
    fuel: 'Gasolina',
    color: 'Cinza Magno',
    doors: 4,
    engine: '4.0 V8',
    power: '585 cv',
    price: 2450000,
    min_price: 2300000,
    entry_date: entry71,
    plate: 'MGA6B30',
    chassis: '9BRB33BE6P1000099',
    renavam: '00639884962',
    ownership_type: 'proprio',
    acquisition_origin: 'pf',
    armored: true,
    armored_data: { level: 'III-A', company: 'Carbon Blindados', year: '2024', cert_status: 'Regularizado' },
    internal_docs: [{ name: 'CRLV-e', ref: 'doc-sigiloso-123' }]
  }, managerToken);
  assert.equal(created.status, 201);
  const vid = created.data.id;

  // Busca por placa, chassi e código interno + verificação de 71 dias reais
  const byPlate = await api('GET', '/api/vehicles?q=MGA6B30', undefined, managerToken);
  assert.equal(byPlate.status, 200);
  const found = byPlate.data.find(v => v.id === vid);
  assert.ok(found);
  assert.equal(getDaysInStock(found), 71);
  assert.equal(found.min_price, 2300000);
  assert.equal(found.internal_docs[0].ref, 'doc-sigiloso-123');

  // Rota pública NUNCA expõe min_price, plate, chassis, renavam, internal_docs ou days_in_stock
  const pubDetail = await api('GET', `/api/vehicles/${vid}`);
  assert.equal(pubDetail.status, 200);
  assert.equal('min_price' in pubDetail.data, false);
  assert.equal('plate' in pubDetail.data, false);
  assert.equal('chassis' in pubDetail.data, false);
  assert.equal('renavam' in pubDetail.data, false);
  assert.equal('internal_docs' in pubDetail.data, false);
  assert.equal('days_in_stock' in pubDetail.data, false);

  // Lançamento de despesa bloqueia DELETE com 409 e orienta arquivamento
  const exp = await api('POST', '/api/financial/expenses', {
    vehicle_id: vid,
    category: 'compra',
    description: 'Aquisição direta',
    amount: 2100000
  }, ownerToken);
  assert.equal(exp.status, 201);

  const blockedDelete = await api('DELETE', `/api/vehicles/${vid}`, undefined, ownerToken);
  assert.equal(blockedDelete.status, 409);
  assert.ok(blockedDelete.data.reasons.some(r => r.includes('Financeiro')));

  // Parceiro entra separado de estoque próprio na DRE/Financeiro completo
  const partnerCreated = await api('POST', '/api/vehicles', {
    brand: 'Lamborghini',
    title: 'Huracán EVO',
    year: '2023/2024',
    price: 3680000,
    ownership_type: 'parceiro',
    entry_date: entryDateFromDaysAgo(8),
    partner_data: { partner_name: 'Exotics Parceiro', payout_value: 3500000 }
  }, managerToken);
  assert.equal(partnerCreated.status, 201);

  const fullFin = await api('GET', '/api/tier3/financial/full', undefined, ownerToken);
  assert.equal(fullFin.status, 200);
  assert.equal(fullFin.data.partnerStock.count, 1);
  assert.equal(fullFin.data.partnerStock.total_retail_value, 3680000);

  // Devolução do parceiro tira do estoque ativo e oculta do site público
  const returned = await api('POST', `/api/vehicles/${partnerCreated.data.id}/transition`, {
    action: 'devolver',
    reason: 'Solicitação do parceiro'
  }, managerToken);
  assert.equal(returned.status, 200);
  assert.equal((await api('GET', `/api/vehicles/${partnerCreated.data.id}`)).status, 404);

  // Arquivamento de veículo próprio com histórico
  const archived = await api('POST', `/api/vehicles/${vid}/transition`, {
    action: 'arquivar',
    reason: 'Baixa administrativa preservando razão financeiro'
  }, managerToken);
  assert.equal(archived.status, 200);
  assert.equal((await api('GET', `/api/vehicles/${vid}`)).status, 404);

  // Exportação CSV restrita a Gerente/Proprietário (atendente recebe 403)
  const attendantToken = await login('atendente@lojaexemplo.com.br');
  const attCsvRes = await fetch(`${base}/api/vehicles/export`, { headers: { Authorization: `Bearer ${attendantToken}` } });
  assert.equal(attCsvRes.status, 403);

  const csvRes = await fetch(`${base}/api/vehicles/export`, { headers: { Authorization: `Bearer ${managerToken}` } });
  assert.equal(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert.ok(csvText.includes('MGA6B30') && csvText.includes('Codigo Interno'));

  // API pública não expõe campo 'armored' e transição de reserva persiste has_deposit_receipt
  const resCreated = await api('POST', '/api/vehicles', {
    brand: 'Toyota',
    title: 'Corolla XEi',
    year: '2024/2024',
    price: 155000,
    ownership_type: 'proprio',
    is_published: 1,
    entry_date: entryDateFromDaysAgo(5)
  }, managerToken);
  assert.equal(resCreated.status, 201);
  const pubCar = await api('GET', `/api/vehicles/${resCreated.data.id}`);
  assert.equal(pubCar.status, 200);
  assert.equal('armored' in pubCar.data, false);

  const reserved = await api('POST', `/api/vehicles/${resCreated.data.id}/transition`, {
    action: 'reservar',
    client_name: 'Cliente Sinal',
    deposit_amount: 5000,
    has_deposit_receipt: true
  }, managerToken);
  assert.equal(reserved.status, 200);
  const internalAfter = await api('GET', `/api/vehicles/${resCreated.data.id}`, undefined, managerToken);
  assert.equal(internalAfter.data.reservation_data?.has_deposit_receipt, true);
});

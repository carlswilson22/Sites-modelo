process.env.DATABASE_PATH = ':memory:';
process.env.MERCHANT_TIER = '3';

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/app.js';
import { runSeed } from '../src/database/seed.js';
import { getDb } from '../src/database/db.js';
import { loadConfig } from '../src/config.js';
import { verifyPassword } from '../src/security/crypto.js';
import { calculatePriceFinancing } from '../src/services/financeCalculator.js';

let server, base;

before(async () => {
  await runSeed(3);
  server = createServer({ ...loadConfig({}), corsOrigins: ['https://loja.exemplo.com.br'], isProduction: false, logRequests: false, accessLog: false });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const json = (method, path, body, headers = {}) => fetch(base + path, {
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: body !== undefined ? JSON.stringify(body) : undefined
});

async function loginOwner() {
  const res = await json('POST', '/api/auth/login', { email: '  PROPRIETARIO@LOJAEXEMPLO.COM.BR ', password: 'Admin@123456' });
  assert.equal(res.status, 200);
  return (await res.json()).token;
}

test('verifyPassword rejeita hashes inválidos ou "0:0" sem lançar RangeError', async () => {
  assert.equal(await verifyPassword('qualquer', '0:0'), false);
  assert.equal(await verifyPassword('qualquer', 'abc:def'), false);
  assert.equal(await verifyPassword('qualquer', null), false);
});

test('POST /api/customers/login com e-mail inexistente retorna 401 (nunca 500)', async () => {
  const res = await json('POST', '/api/customers/login', { email: 'naoexiste@exemplo.com', password: 'Senha1234' });
  assert.equal(res.status, 401);
});

test('PUT /api/settings valida theme nulo/inválido e quotas array com 400', async () => {
  const token = await loginOwner();
  const r1 = await json('PUT', '/api/settings', { theme: null }, { Authorization: `Bearer ${token}` });
  assert.equal(r1.status, 400);
  const r2 = await json('PUT', '/api/settings', { theme: { secondary: 'nao-e-cor' } }, { Authorization: `Bearer ${token}` });
  assert.equal(r2.status, 400);
  const r3 = await json('PUT', '/api/settings', { quotas: [] }, {
    Authorization: `Bearer ${token}`,
    'x-admin-key': process.env.ADMIN_API_KEY || ''
  });
  assert.equal(r3.status, 400);
});

test('POST /api/vehicles/:id/costs e /api/leads/:id/timeline inexistentes retornam 404 e validam tipos', async () => {
  const token = await loginOwner();
  const c1 = await json('POST', '/api/vehicles/999999/costs', { city_consumption: 10 }, { Authorization: `Bearer ${token}` });
  assert.equal(c1.status, 404);
  const t1 = await json('POST', '/api/leads/999999/timeline', { action: 'ligacao', note: 'ok' }, { Authorization: `Bearer ${token}` });
  assert.equal(t1.status, 404);

  const v = getDb().prepare('SELECT id FROM vehicles LIMIT 1').get();
  const c2 = await json('POST', `/api/vehicles/${v.id}/costs`, { city_consumption: { bad: true } }, { Authorization: `Bearer ${token}` });
  assert.equal(c2.status, 400);
});

test('POST /api/clients valida CPF e PATCH /api/leads/:id/status valida tipo de note', async () => {
  const token = await loginOwner();
  const badCpf = await json('POST', '/api/clients', { name: 'Teste', cpf: '111.111.111-11', phone: '61999998888' }, { Authorization: `Bearer ${token}` });
  assert.equal(badCpf.status, 400);

  const leadRes = await json('POST', '/api/leads', { name: 'Lead Teste', phone: '61999990000', consent: true });
  assert.equal(leadRes.status, 201);
  const { id } = await leadRes.json();
  const badNote = await json('PATCH', `/api/leads/${id}/status`, { status: 'em_atendimento', note: { obj: 1 } }, { Authorization: `Bearer ${token}` });
  assert.equal(badNote.status, 400);
});

test('POST /api/vehicles/:id/photos bloqueia URL protocol-relative e PUT slug não inclui "null"', async () => {
  const token = await loginOwner();
  const created = await json('POST', '/api/vehicles', { title: 'Carro Teste', year: '2024', price: 90000 }, { Authorization: `Bearer ${token}` });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  getDb().prepare('UPDATE vehicles SET version = NULL WHERE id = ?').run(id);
  const upd = await json('PUT', `/api/vehicles/${id}`, { title: 'Carro Atualizado' }, { Authorization: `Bearer ${token}` });
  assert.equal(upd.status, 200);
  const row = getDb().prepare('SELECT slug FROM vehicles WHERE id = ?').get(id);
  assert.ok(!row.slug.includes('null'), `slug inesperado: ${row.slug}`);

  const badPhoto = await json('POST', `/api/vehicles/${id}/photos`, { photos: [{ url: '//evil.example/a.jpg' }] }, { Authorization: `Bearer ${token}` });
  assert.equal(badPhoto.status, 400);
});

test('calculatePriceFinancing respeita months <= 0 sem cair em 48', () => {
  const res = calculatePriceFinancing({ vehiclePrice: 80000, downPayment: 20000, months: 0, monthlyInterestRate: 1.5 });
  assert.equal(res.months, 0);
  assert.equal(res.installmentValue, 0);
  assert.equal(res.totalInterest, 0);
});

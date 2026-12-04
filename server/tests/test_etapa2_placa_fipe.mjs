/**
 * server/tests/test_etapa2_placa_fipe.mjs
 * Etapa 2: consulta por placa (fonte oficial plugável) + tabela FIPE manual da loja.
 * Decisão de 04/12/2026: placa pela Senatran/Detran; FIPE mantida à mão por proprietário/gerente.
 */
process.env.MERCHANT_TIER = '2';
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { getDb } from '../src/database/db.js';
import { runSeed } from '../src/database/seed.js';
import { createLogger } from '../src/logger.js';
import { CACHE_DAYS, lookupVehicleByPlate, sanitizeVehicle, setVehicleDataProvider } from '../src/services/vehicleData.js';
import { findFipeReference, saveFipeReference } from '../src/services/fipeAdapter.js';
import { usageSummary } from '../src/services/usage.js';

let server;
let base;
const now = new Date();
const MONTH = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const LAST_YEAR = `${now.getFullYear() - 1}-01`;

before(async () => {
  await runSeed(2);
  server = createServer({ ...loadConfig({}), logger: createLogger({ enabled: false }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { setVehicleDataProvider(null); return new Promise(resolve => server.close(resolve)); });
beforeEach(() => {
  setVehicleDataProvider(null);
  getDb().exec("DELETE FROM vehicle_lookups; DELETE FROM fipe_references; DELETE FROM usage_events WHERE kind = 'plate_queries';");
});

const call = async (method, route, { token, body } = {}) => {
  const res = await fetch(base + route, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const login = async role => (await call('POST', '/api/auth/login', { body: { email: `${role}@lojaexemplo.com.br`, password: 'Admin@123456' } })).data.token;

// Fornecedor falso: devolve dados do veículo E do proprietário, para provar que o dono é descartado.
function fakeProvider(result = {}) {
  const calls = [];
  return {
    calls,
    name: 'teste',
    isConfigured: () => true,
    async lookupByPlate(plate) {
      calls.push(plate);
      if (result === null) return null;
      return {
        brand: 'Toyota', model: 'Corolla Cross', version: 'XRE 2.0', yearManufacture: '2022', yearModel: '2023', color: 'Branco', fuel: 'Flex', uf: 'DF',
        ownerName: 'Fulano Proprietário', ownerCpf: '52998224725', ownerAddress: 'Rua X, 10', renavam: '01234567890',
        history: { theft: false, restrictions: ['Alienação fiduciária'], ownerPhone: '61999990000' },
        ...result
      };
    }
  };
}

test('Placa: sem fornecedor ativo responde nao_configurado (preenchimento manual), sem cobrar franquia', async () => {
  const token = await login('atendente');
  const res = await call('GET', '/api/vehicles/lookup?plate=BRA2E19', { token });
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'nao_configurado');
  assert.match(res.data.message, /manual/i);
  assert.equal(usageSummary().find(item => item.kind === 'plate_queries')?.used ?? 0, 0);
});

test('Placa: Senatran configurado no ambiente ainda responde nao_configurado (aguarda TAAD e contrato)', async () => {
  process.env.VEHICLE_API_PROVIDER = 'senatran';
  try {
    const result = await lookupVehicleByPlate('BRA2E19');
    assert.equal(result.status, 'nao_configurado');
    assert.match(result.message, /Senatran/);
  } finally { delete process.env.VEHICLE_API_PROVIDER; }
});

test('Placa: valida formato antigo e Mercosul', async () => {
  const token = await login('atendente');
  assert.equal((await call('GET', '/api/vehicles/lookup?plate=12AB', { token })).status, 400);
  assert.equal((await lookupVehicleByPlate('abc-1234')).status, 'nao_configurado', 'antiga com traço e minúscula é aceita');
  assert.equal((await lookupVehicleByPlate('ABC1D23')).status, 'nao_configurado', 'Mercosul é aceita');
});

test('Placa: exige equipe autenticada (não é pública como o estoque)', async () => {
  assert.equal((await call('GET', '/api/vehicles/lookup?plate=BRA2E19')).status, 401);
});

test('Placa: nunca guarda nem devolve dados do proprietário (LGPD)', async () => {
  const provider = fakeProvider();
  setVehicleDataProvider(provider);
  const token = await login('gerente');
  const res = await call('GET', '/api/vehicles/lookup?plate=BRA2E19', { token });
  assert.equal(res.data.status, 'ok');
  const stored = getDb().prepare('SELECT data FROM vehicle_lookups WHERE plate = ?').get('BRA2E19').data;
  for (const text of [JSON.stringify(res.data), stored]) {
    for (const secret of ['Fulano', '52998224725', 'Rua X', '01234567890', '61999990000', 'owner']) assert.ok(!text.includes(secret), `vazou: ${secret}`);
  }
  assert.deepEqual(res.data.vehicle.history, { theft: false, restrictions: ['Alienação fiduciária'] });
  assert.equal(res.data.vehicle.yearModel, 2023);
  assert.deepEqual(Object.keys(sanitizeVehicle({ cpf: '1', nome: 'x', brand: 'Fiat' })), ['brand']);
});

test('Placa: cache de 30 dias e consumo só quando consulta o fornecedor', async () => {
  const provider = fakeProvider();
  setVehicleDataProvider(provider);
  const first = await lookupVehicleByPlate('BRA2E19');
  const second = await lookupVehicleByPlate('bra-2e19');
  assert.equal(first.cached, false);
  assert.equal(second.cached, true);
  assert.equal(provider.calls.length, 1, 'segunda consulta veio do cache');
  assert.equal(usageSummary().find(item => item.kind === 'plate_queries').used, 1);

  const expired = new Date(Date.now() + (CACHE_DAYS + 1) * 86400000);
  const third = await lookupVehicleByPlate('BRA2E19', { now: expired });
  assert.equal(third.cached, false);
  assert.equal(provider.calls.length, 2, 'cache vencido consulta de novo');
});

test('Placa: placa não encontrada e falha do fornecedor nunca viram sucesso', async () => {
  setVehicleDataProvider(fakeProvider(null));
  assert.equal((await lookupVehicleByPlate('ABC1234')).status, 'nao_encontrado');
  setVehicleDataProvider({ name: 'quebrado', isConfigured: () => true, lookupByPlate: async () => { throw new Error('fora do ar'); } });
  const token = await login('gerente');
  const res = await call('GET', '/api/vehicles/lookup?plate=ABC1235', { token });
  assert.equal(res.status, 502);
  assert.equal(res.data.status, 'erro');
  setVehicleDataProvider({ name: 'lento', isConfigured: () => true, lookupByPlate: () => new Promise(() => {}) });
  assert.equal((await lookupVehicleByPlate('ABC1236', { timeoutMs: 50 })).status, 'erro');
});

test('FIPE manual: a placa traz a FIPE da tabela da loja; sem referência, fica null (preenchimento manual)', async () => {
  setVehicleDataProvider(fakeProvider());
  const semFipe = await lookupVehicleByPlate('BRA2E19');
  assert.equal(semFipe.fipe, null);

  saveFipeReference({ brand: 'Toyota', model: 'Corolla Cross', yearModel: 2023, value: 150000, referenceMonth: MONTH, fipeCode: '002198-9' });
  getDb().exec('DELETE FROM vehicle_lookups;');
  const comFipe = await lookupVehicleByPlate('BRA2E19');
  assert.equal(comFipe.fipe.value, 150000, 'referência "Corolla Cross" serve para "Corolla Cross XRE 2.0"');
  assert.equal(comFipe.fipe.source, 'manual');
  assert.equal(comFipe.fipe.stale, false);
});

test('FIPE manual: só gerente e proprietário alteram; atendente consulta; tudo vai para a auditoria', async () => {
  const [atendente, gerente] = [await login('atendente'), await login('gerente')];
  const body = { brand: 'Chevrolet', model: 'Tracker', yearModel: 2023, value: 120000, referenceMonth: MONTH };
  assert.equal((await call('POST', '/api/fipe/references', { token: atendente, body })).status, 403);

  const created = await call('POST', '/api/fipe/references', { token: gerente, body });
  assert.equal(created.status, 201);
  const updated = await call('POST', '/api/fipe/references', { token: gerente, body: { ...body, model: 'TRACKER', value: 121500 } });
  assert.equal(updated.status, 200, 'mesma marca+modelo+ano atualiza em vez de duplicar');
  assert.equal(updated.data.reference.id, created.data.reference.id);

  const list = await call('GET', '/api/fipe/references', { token: atendente });
  assert.equal(list.status, 200);
  assert.equal(list.data.references.length, 1);
  assert.equal(list.data.references[0].value, 121500);

  assert.equal((await call('DELETE', `/api/fipe/references/${created.data.reference.id}`, { token: atendente })).status, 403);
  assert.equal((await call('DELETE', `/api/fipe/references/${created.data.reference.id}`, { token: gerente })).status, 200);
  const actions = getDb().prepare("SELECT action FROM audit_logs WHERE entity = 'fipe_reference' ORDER BY id").all().map(row => row.action);
  assert.deepEqual(actions.slice(-3), ['fipe_reference_created', 'fipe_reference_updated', 'fipe_reference_deleted']);
});

test('FIPE manual: valida os dados e marca referência de mês anterior como desatualizada', async () => {
  const bad = saveFipeReference({ brand: '', model: 'X', yearModel: 1900, value: -1, referenceMonth: '2999-01', fipeCode: 'abc' });
  assert.equal(bad.errors.length, 5);
  saveFipeReference({ brand: 'Fiat', model: 'Pulse', yearModel: 2024, value: 95000, referenceMonth: LAST_YEAR });
  const ref = findFipeReference({ brand: 'fiat', model: 'pulse', year: '2023/2024' });
  assert.equal(ref.value, 95000);
  assert.equal(ref.stale, true);
  assert.equal(findFipeReference({ brand: 'Fiat', model: 'Pulsee', year: 2024 }), null, 'não casa modelo parecido');
});

test('FIPE manual: o precificador usa a referência cadastrada', async () => {
  saveFipeReference({ brand: 'Volkswagen', model: 'Polo', yearModel: 2023, value: 83500, referenceMonth: MONTH });
  const token = await login('gerente');
  const res = await call('GET', '/api/fipe/lookup?brand=volkswagen&model=polo&year=2023', { token });
  assert.equal(res.data.fipePrice, 83500);
  assert.equal(res.data.source, 'manual');
});

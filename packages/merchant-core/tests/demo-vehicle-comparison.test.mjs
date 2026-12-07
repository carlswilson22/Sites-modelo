import test from 'node:test';
import assert from 'node:assert/strict';
import { demoComparisonVehicle } from '../src/utils/demoVehicleComparison.js';
import { storeSync } from '../src/services/storeSync.js';
import { vehiclesData as basic } from '../../../sites/auto-dealership/src/data/vehicles.js';
import { vehiclesData as expert } from '../../../sites/popular-dealership/src/data/vehicles.js';
import { vehiclesData as premium } from '../../../sites/luxury-dealership/src/data/vehicles.js';

test('todos os veículos demonstrativos oferecem dados para o comparador', () => {
  for (const vehicle of [...basic, ...expert, ...premium]) {
    const example = demoComparisonVehicle(vehicle);
    assert.equal(example.isDemoComparison, true);
    assert(example.fipeReferencia > 0);
    for (const field of ['proprietarios', 'dataUltimaRevisao', 'cidadeRegistro', 'documentacao', 'debitos', 'leilao', 'sinistros', 'recallPendente', 'quilometragemAutentica']) assert.notEqual(example.dossieOficial[field], undefined, `${vehicle.nome}: ${field}`);
    for (const field of ['status', 'estrutura', 'pintura', 'mecanica']) assert(example.laudoCautelar[field], `${vehicle.nome}: ${field}`);
    for (const field of ['consumoUrbano', 'consumoRodoviario', 'portaMalas', 'airbags']) assert(example.fichaTecnica[field], `${vehicle.nome}: ${field}`);
    assert(example.tcoEstimadoAnual.total > 0);
  }
});

test('mantém valores informados em exemplos editados e exclui veículos criados ou substituídos', () => {
  const seed = premium[0];
  const original = { ...seed, fipeReferencia: 123456, dossieOficial: { proprietarios: 4, debitos: 0 }, fichaTecnica: { airbags: '10 airbags' } };
  const result = demoComparisonVehicle(original);
  assert.equal(result.fipeReferencia, 123456);
  assert.equal(result.dossieOficial.proprietarios, 4);
  assert.equal(result.dossieOficial.debitos, 0);
  assert.equal(result.fichaTecnica.airbags, '10 airbags');
  const edited = demoComparisonVehicle({ ...original, updatedAt: '2026-01-01' });
  assert.equal(edited.isDemoComparison, true);
  assert.equal(edited.dossieOficial.proprietarios, 4);
  assert.equal(edited.fichaTecnica.airbags, '10 airbags');
  assert(edited.laudoCautelar.status);
  for (const record of [{ ...seed, createdAt: '2026-01-01' }, { ...seed, id: 999 }, { ...seed, nome: 'Outro veículo' }, { id: 999, nome: 'Veículo cadastrado' }]) assert.equal(demoComparisonVehicle(record), record);
});

test('estoques antigos dos três modelos completam exemplos editados sem gravar dados', () => {
  globalThis.window = {};
  try {
    for (const [storeKey, seeds] of [['autoelite', basic], ['apexluxury', expert], ['drivenow', premium]]) {
      const oldVehicles = seeds.map(({ demoComparison, ...seed }, index) => ({ ...seed, updatedAt: `2026-01-${String(index + 1).padStart(2, '0')}` }));
      const custom = { ...oldVehicles[0], createdAt: '2026-01-01', nome: 'Veículo próprio' };
      const raw = JSON.stringify([...oldVehicles, custom]);
      globalThis.localStorage = { getItem: () => raw, setItem: () => { throw new Error('A leitura não deve gravar'); } };
      const vehicles = storeSync.getVehicles(storeKey, seeds);
      for (const vehicle of vehicles.slice(0, -1)) {
        const example = demoComparisonVehicle(vehicle);
        assert.equal(example.isDemoComparison, true, `${storeKey}: ${vehicle.nome}`);
        assert(example.fipeReferencia > 0, `${vehicle.nome}: preço de referência`);
        assert(example.laudoCautelar.status && example.laudoCautelar.status !== 'Não informado', `${vehicle.nome}: laudo`);
        assert(Array.isArray(example.dossieOficial.sinistros), `${vehicle.nome}: sinistros`);
      }
      assert.equal(demoComparisonVehicle(vehicles.at(-1)).isDemoComparison, undefined);
      assert.equal(vehicles.at(-1).nome, custom.nome);
    }
  } finally {
    delete globalThis.window;
    delete globalThis.localStorage;
  }
});

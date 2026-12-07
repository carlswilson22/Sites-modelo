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

test('mantém valores já informados e não inclui dados simulados em anúncios criados ou editados', () => {
  const seed = premium[0];
  const original = { ...seed, fipeReferencia: 123456, dossieOficial: { proprietarios: 4, debitos: 0 }, fichaTecnica: { airbags: '10 airbags' } };
  const result = demoComparisonVehicle(original);
  assert.equal(result.fipeReferencia, 123456);
  assert.equal(result.dossieOficial.proprietarios, 4);
  assert.equal(result.dossieOficial.debitos, 0);
  assert.equal(result.fichaTecnica.airbags, '10 airbags');
  for (const record of [{ ...seed, createdAt: '2026-01-01' }, { ...seed, updatedAt: '2026-01-01' }, { id: 999, nome: 'Veículo cadastrado' }]) assert.equal(demoComparisonVehicle(record), record);
});

test('estoque antigo de exemplo recebe os dados sem gravar ou mudar veículos do lojista', () => {
  const seed = premium[0];
  const { demoComparison, ...oldSeed } = seed;
  const edited = { ...premium[1], updatedAt: '2026-01-01' };
  const custom = { id: 99, nome: 'Veículo próprio' };
  const raw = JSON.stringify([oldSeed, edited, custom]);
  globalThis.window = {};
  globalThis.localStorage = { getItem: () => raw, setItem: () => { throw new Error('A leitura não deve gravar'); } };
  try {
    const vehicles = storeSync.getVehicles('drivenow', premium);
    assert.equal(demoComparisonVehicle(vehicles[0]).isDemoComparison, true);
    assert.equal(demoComparisonVehicle(vehicles[1]).isDemoComparison, undefined);
    assert.equal(demoComparisonVehicle(vehicles[2]).isDemoComparison, undefined);
    assert.equal(vehicles[2].nome, custom.nome);
  } finally {
    delete globalThis.window;
    delete globalThis.localStorage;
  }
});

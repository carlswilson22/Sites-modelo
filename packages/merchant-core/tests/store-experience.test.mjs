import test from 'node:test';
import assert from 'node:assert/strict';
import { selectFixedPublicVehicles, selectHomeVehicles, selectPublicVehicles, vehicleCardFacts } from '../src/utils/storeExperience.js';
import { dealershipInfo as auto } from '../../../sites/auto-dealership/src/data/dealershipInfo.js';
import { dealershipInfo as luxury } from '../../../sites/luxury-dealership/src/data/dealershipInfo.js';
import { dealershipInfo as popular } from '../../../sites/popular-dealership/src/data/dealershipInfo.js';

test('cards apresentam três informações sem transmissão abreviada nem garantias inventadas', () => {
  const facts = vehicleCardFacts({ cambio: 'Automático 6m', combustivel: 'Flex', motor: '1.0 Turbo', potencia: '120 cv' });
  assert.deepEqual(facts.map(item => item.value), ['Flex', '1.0 Turbo', '120 cv']);
  assert.deepEqual(vehicleCardFacts({}).map(item => item.value), Array(3).fill('Não informado'));
});

test('seleção inicial mostra apenas veículos em destaque', () => {
  const vehicles = Array.from({ length: 8 }, (_, index) => ({ id: index + 1, destaque: index === 2 || index === 4 }));
  const original = structuredClone(vehicles);
  assert.deepEqual(selectHomeVehicles(vehicles).map(vehicle => vehicle.id), [3, 5]);
  assert.deepEqual(selectHomeVehicles(vehicles.map(vehicle => ({ ...vehicle, destaque: false }))), []);
  assert.deepEqual(vehicles, original);
});

test('seleção inicial omite vendidos e ocultos e respeita estoques menores', () => {
  const vehicles = [{ id: 1, destaque: true, status: 'vendido' }, { id: 2, destaque: true, is_published: 0 }, { id: 3 }, { id: 4, destaque: true }, { id: 5, is_published: '0' }];
  assert.deepEqual(selectHomeVehicles(vehicles).map(vehicle => vehicle.id), [4]);
  assert.deepEqual(selectHomeVehicles(), []);
});

test('até quatro veículos publicados são escolhidos como destaques sem alterar o estoque', () => {
  const vehicles = [{ id: 1 }, { id: 2, destaque: true }, { id: 3 }, { id: 4, status: 'vendido' }, { id: 5, is_published: 0 }, { id: 6 }, { id: 7 }];
  const original = structuredClone(vehicles);
  const first = selectPublicVehicles(vehicles, () => 0);
  const last = selectPublicVehicles(vehicles, () => 0.999);
  assert.deepEqual(first.filter(vehicle => vehicle.destaque).map(vehicle => vehicle.id), [1, 2, 3, 6]);
  assert.deepEqual(last.filter(vehicle => vehicle.destaque).map(vehicle => vehicle.id), [1, 2, 3, 7]);
  assert.deepEqual(first.map(vehicle => vehicle.id), [1, 2, 3, 6, 7]);
  assert.equal(selectHomeVehicles(first).length, 4);
  assert.deepEqual(vehicles, original);
  assert.deepEqual(selectPublicVehicles([], () => 0), []);
  assert.equal(selectPublicVehicles([{ id: 1 }], () => 0)[0].destaque, true);
});

test('primeiro modelo mantém a seleção fixa e prioriza destaques publicados do estoque', () => {
  const vehicles = [{ id: 1 }, { id: 2, destaque: true }, { id: 3, destaque: true, status: 'vendido' }, { id: 4, destaque: true }, { id: 5, destaque: true }, { id: 6, is_published: 0 }];
  const original = structuredClone(vehicles);
  const selected = selectFixedPublicVehicles(vehicles);
  assert.deepEqual(selected.filter(vehicle => vehicle.destaque).map(vehicle => vehicle.id), [1, 2, 4, 5]);
  assert.deepEqual(selectHomeVehicles(selected).map(vehicle => vehicle.id), [1, 2, 4, 5]);
  assert.deepEqual(selectFixedPublicVehicles(vehicles), selected);
  assert.deepEqual(vehicles, original);
  assert.deepEqual(selectFixedPublicVehicles([{ id: 1 }, { id: 2 }, { id: 3 }]).filter(vehicle => vehicle.destaque).map(vehicle => vehicle.id), [1, 2, 3]);
  assert.equal(selectFixedPublicVehicles([{ id: 1 }])[0].destaque, true);
  assert.deepEqual(selectFixedPublicVehicles(), []);
});

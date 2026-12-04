import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePlate, isValidPlate, lookupDemoPlate, findVehicleByPlate, applyPlateSample } from '../src/utils/plateLookup.js';
import { storeSync } from '../src/services/storeSync.js';

test('consulta apenas placas de amostra válidas e preserva os dados editados', () => {
  assert.equal(normalizePlate(' abc-1234 '), 'ABC1234');
  assert(isValidPlate('abc-1234'));
  assert(isValidPlate('bra2e19'));
  assert(!isValidPlate('ABC123'));
  assert(!isValidPlate('ABC123!'));
  assert.equal(lookupDemoPlate('ZZZ9999'), null);
  const sample = lookupDemoPlate('abc-1234');
  assert.equal(sample.title, 'Toyota Corolla Cross');
  assert.equal(sample.checks.restrictions, 'Nenhuma pendência');
  assert.equal(lookupDemoPlate('BRA2E19').checks.restrictions, 'Pendência administrativa');
  const form = applyPlateSample({ price: 50000, km: 123, notes: 'Revisar', features: [] }, sample);
  assert.equal(form.plate, 'ABC1234');
  assert.equal(form.price, 50000);
  assert.equal(form.km, 123);
  assert.equal(form.notes, 'Revisar');
  assert(!('referencePrice' in form));
  assert(!('checks' in form), 'As situações simuladas não devem virar dados do veículo');
  sample.checks.theft = 'Alterado';
  assert.equal(lookupDemoPlate('ABC1234').checks.theft, 'Nenhum registro');
  sample.title = 'Alterado';
  assert.equal(lookupDemoPlate('ABC1234').title, 'Toyota Corolla Cross');
});

test('placa aplicada persiste no estoque e permite identificar duplicidade', () => {
  const values = new Map();
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  globalThis.window = { localStorage, dispatchEvent() {} };
  globalThis.CustomEvent = class extends Event { constructor(type, options) { super(type); this.detail = options.detail; } };
  const sample = lookupDemoPlate('BRA2E19');
  const [vehicle] = storeSync.saveVehicle('apexluxury', applyPlateSample({ price: 80000 }, sample));
  const saved = storeSync.getVehicles('apexluxury');
  assert.equal(saved[0].plate, 'BRA2E19');
  assert.equal(saved[0].price, 80000);
  assert.equal(findVehicleByPlate(saved, 'bra-2e19').id, vehicle.id);
  assert.equal(findVehicleByPlate(saved, 'BRA2E19', vehicle.id), undefined);
  assert.equal(findVehicleByPlate(saved, ''), undefined);
  const before = values.get('store_vehicles_apexluxury');
  assert.throws(() => storeSync.saveVehicle('apexluxury', { ...vehicle, id: undefined, plate: 'bra-2e19' }, [], { enforceUniquePlate: true }), /já está cadastrada/);
  assert.equal(values.get('store_vehicles_apexluxury'), before, 'Uma placa repetida não deve alterar o estoque');
  const updated = storeSync.saveVehicle('apexluxury', { ...vehicle, title: 'Tracker editado' }, [], { enforceUniquePlate: true });
  assert.equal(updated[0].title, 'Tracker editado');
  assert.deepEqual(storeSync.getVehicles('autoelite'), []);
});

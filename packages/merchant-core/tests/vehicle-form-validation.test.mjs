import test from 'node:test';
import assert from 'node:assert/strict';
import { validateVehicleForm, normalizeVehicleForm } from '../src/utils/vehicleFormValidation.js';

const valid = { marca: ' Toyota ', title: ' Corolla ', version: 'XEi', category: 'sedan', year: '2023/2024', km: '0', transmission: 'Automático', fuel: 'Flex', color: 'Prata', doors: '4', engine: '2.0', power: '177 cv', price: '119.90', ownership_type: 'proprio', status: 'disponivel', notes: '  Revisado  ' };

test('exige informações essenciais sem confundir quilometragem zero com campo vazio', () => {
  const errors = validateVehicleForm({}, 2026);
  for (const field of ['marca', 'title', 'version', 'category', 'year', 'km', 'transmission', 'fuel', 'color', 'doors', 'engine', 'power', 'price', 'ownership_type', 'status']) assert(errors[field], `Faltou validar ${field}`);
  assert.deepEqual(validateVehicleForm(valid, 2026), {});
  const clean = normalizeVehicleForm(valid);
  assert.equal(clean.marca, 'Toyota');
  assert.equal(clean.notes, 'Revisado');
  assert.equal(clean.km, 0);
  assert.equal(clean.price, 119.9);
  assert.equal(clean.doors, 4);
});

test('rejeita espaços, anos impossíveis, valores fora dos limites e dados inválidos', () => {
  for (const invalidYear of ['', '2099', '2023/99', '1885', '2027/2030', '2024/2023']) assert(validateVehicleForm({ ...valid, year: invalidYear }, 2026).year);
  for (const price of ['', '0', '-1', '1.001', '100000001']) assert(validateVehicleForm({ ...valid, price }, 2026).price);
  for (const km of ['', ' ', '-1', '1.5', '3000001']) assert(validateVehicleForm({ ...valid, km }, 2026).km);
  for (const doors of ['', '0', '1.5', '11']) assert(validateVehicleForm({ ...valid, doors }, 2026).doors);
  assert(validateVehicleForm({ ...valid, title: '  ' }, 2026).title);
  assert(validateVehicleForm({ ...valid, power: 'alta' }, 2026).power);
  assert(validateVehicleForm({ ...valid, ownership_type: 'inexistente', status: 'inexistente' }, 2026).status);
});

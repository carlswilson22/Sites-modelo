import test from 'node:test';
import assert from 'node:assert/strict';
import { splitVehicleYear, syncVehicleYears } from '../src/utils/vehicleFormValidation.js';

test('separa o ano legado AAAA/AAAA nos dois campos', () => {
  assert.deepEqual(splitVehicleYear('2023/2024'), { year_manufacture: '2023', year_model: '2024' });
});

test('ano único preenche fabricação e modelo com o mesmo valor', () => {
  assert.deepEqual(splitVehicleYear('2024'), { year_manufacture: '2024', year_model: '2024' });
});

test('ano vazio ou inválido não inventa valor', () => {
  assert.deepEqual(splitVehicleYear(''), { year_manufacture: '', year_model: '' });
  assert.deepEqual(splitVehicleYear('abc'), { year_manufacture: '', year_model: '' });
  assert.deepEqual(splitVehicleYear(null), { year_manufacture: '', year_model: '' });
});

test('sincroniza year no formato AAAA/AAAA ao editar fabricação', () => {
  const next = syncVehicleYears({ year_manufacture: '2023', year_model: '2024', year: '2023/2024' }, { year_manufacture: '2022' });
  assert.equal(next.year, '2022/2024');
  assert.equal(next.year_manufacture, '2022');
  assert.equal(next.year_model, '2024');
});

test('sincroniza year ao editar o modelo', () => {
  const next = syncVehicleYears({ year_manufacture: '2023', year_model: '2024', year: '2023/2024' }, { year_model: '2025' });
  assert.equal(next.year, '2023/2025');
});

test('descarta caracteres não numéricos e limita a quatro dígitos', () => {
  const next = syncVehicleYears({ year_manufacture: '', year_model: '', year: '' }, { year_manufacture: '20a2345' });
  assert.equal(next.year_manufacture, '2023');
  assert.equal(next.year, '2023');
});

test('com apenas um dos anos preenchido, year não inventa a barra', () => {
  const next = syncVehicleYears({ year_manufacture: '', year_model: '', year: '' }, { year_model: '2024' });
  assert.equal(next.year, '2024');
  assert.equal(next.year_manufacture, '');
});

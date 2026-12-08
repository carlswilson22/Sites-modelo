import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeVehicleFinancial } from '../src/utils/financial.js';
import { normalizeVehicle } from '../src/utils/vehicles.js';
import { formatCurrency } from '../src/utils/formatters.js';

test('summarizeVehicleFinancial reconhece sale_price vindo da API para venda confirmada', () => {
  const vehicle = { id: 10, status: 'vendido', price: 100000, sale_price: 94000 };
  const expenses = [{ vehicle_id: 10, category: 'compra', amount: 80000 }];
  const summary = summarizeVehicleFinancial(vehicle, expenses);
  assert.equal(summary.hasConfirmedSale, true);
  assert.equal(summary.salePrice, 94000);
  assert.equal(summary.profit, 14000);
});

test('normalizeVehicle converte year/ano numérico para string segura em ordenação', () => {
  const v = normalizeVehicle({ id: 1, title: 'Modelo X', year: 2024, price: 80000 });
  assert.equal(typeof v.ano, 'string');
  assert.equal(v.ano, '2024');
  assert.equal(v.ano.localeCompare('2023') > 0, true);
});

test('formatCurrency não retorna NaN quando valor for inválido', () => {
  assert.equal(formatCurrency(NaN), 'R$ 0');
  assert.equal(formatCurrency(undefined), 'R$ 0');
});

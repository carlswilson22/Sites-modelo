import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBrl, formatCount, formatPct, maskAmountInput, mergeFixedExpenses, parseAmount,
  summarizeStoreExpenses, summarizeVehicleLedger, validateEntry
} from '../src/utils/financeLedger.js';

const entry = (overrides = {}) => ({
  id: overrides.id || Math.random().toString(36).slice(2),
  vehicle_id: 1, kind: 'custo', category: 'preparacao', description: 'Preparação',
  amount: 0, competence_date: '2026-12-10', status: 'pago', payment_date: '2026-12-10',
  payment_method: 'PIX', responsibility: 'loja', ...overrides
});

test('parseAmount aceita máscara BRL, ponto decimal e vírgula', () => {
  assert.equal(parseAmount('R$ 2.451.000,00'), 2451000);
  assert.equal(parseAmount('1.234,56'), 1234.56);
  assert.equal(parseAmount('1234.56'), 1234.56);
  assert.equal(parseAmount('1.234'), 1234);
  assert.equal(parseAmount(''), 0);
  assert.equal(parseAmount(15000), 15000);
});

test('máscara monetária e formatação pt-BR', () => {
  assert.equal(maskAmountInput('3000'), '30,00');
  assert.equal(maskAmountInput('300000'), '3.000,00');
  assert.equal(formatBrl(2466000), 'R$ 2.466.000,00');
  assert.equal(formatPct(13.4737), '13,47%');
  assert.equal(formatCount(1, 'registro', 'registros'), '1 registro');
  assert.equal(formatCount(0, 'registro', 'registros'), '0 registros');
});

test('validateEntry bloqueia valor zero e exige vencimento em lançamento a pagar', () => {
  assert.throws(() => validateEntry({ ...entry(), amount: '0,00' }, { vehicleId: 1 }), /maior que zero/);
  assert.throws(() => validateEntry({ ...entry(), amount: '1.000,00', status: 'a_pagar', due_date: '' }, { vehicleId: 1 }), /vencimento/);
  const clean = validateEntry({ ...entry(), amount: '3.000,00' }, { vehicleId: 1 });
  assert.equal(clean.amount, 3000);
  assert.equal(clean.vehicle_id, 1);
});

test('Porsche 911 GT3 RS: CMV, margem bruta e contribuição projetada', () => {
  const vehicle = { id: 1, title: 'Porsche 911 GT3 RS', price: 2850000, status: 'disponivel', days_in_stock: 60 };
  const entries = [
    entry({ category: 'aquisicao', kind: 'aquisicao', description: 'Aquisição', amount: 2451000 }),
    entry({ category: 'preparacao', description: 'Preparação/estética', amount: 15000 })
  ];
  const params = { commissionRatePercent: 1.5, monthlyCapitalRatePercent: 1.5, salesTaxPercent: 0 };
  const summary = summarizeVehicleLedger({ vehicle, entries, params });

  assert.equal(summary.cmvTotal, 2466000);
  assert.equal(summary.grossMargin, 384000);
  assert.equal(summary.grossPct, 13.47);
  assert.equal(summary.projections.commission, 42750);
  assert.equal(summary.projections.capital, 73530);
  assert.equal(summary.projectedContribution, 267720);
  assert.equal(summary.projectedPct, 9.39);
});

test('veículo próprio sem aquisição bloqueia o resultado', () => {
  const vehicle = { id: 1, price: 2850000, status: 'disponivel' };
  const summary = summarizeVehicleLedger({ vehicle, entries: [entry({ amount: 15000 })], params: {} });
  assert.equal(summary.hasPurchase, false);
  assert.equal(summary.grossMargin, null);
  assert.equal(summary.contribution, null);
});

test('consignado: sem alerta de aquisição e repasse não reduz a receita da loja', () => {
  const vehicle = { id: 2, price: 100000, status: 'disponivel', ownership_type: 'consignado', consignment_revenue: 8000, consignment_payout: 90000 };
  const entries = [
    entry({ vehicle_id: 2, category: 'preparacao', amount: 2000, responsibility: 'loja' }),
    entry({ vehicle_id: 2, category: 'mecanica', amount: 1500, responsibility: 'repasse' })
  ];
  const summary = summarizeVehicleLedger({ vehicle, entries, params: {} });
  assert.equal(summary.consigned, true);
  assert.equal(summary.hasPurchase, false);
  assert.equal(summary.abaterRepasse, 1500);
  assert.equal(summary.absorvidos, 2000);
  assert.equal(summary.netStoreRevenue, 6000);
  assert.equal(summary.repasse, 90000);
});

test('lançamento automático não entra em dobro nos totais', () => {
  const vehicle = { id: 1, price: 100000, status: 'disponivel' };
  const entries = [
    entry({ category: 'aquisicao', kind: 'aquisicao', amount: 80000 }),
    entry({ category: 'comissao_dsr', amount: 1500, auto: true })
  ];
  const summary = summarizeVehicleLedger({ vehicle, entries, params: {} });
  assert.equal(summary.cmvTotal, 80000);
  assert.equal(summary.variable, 0);
});

test('despesas fixas do razão substituem a lista manual da DRE', () => {
  const params = { fixedExpenses: [{ label: 'Aluguel', amount: 5000 }] };
  const ledger = [{ category: 'aluguel', description: 'Aluguel dezembro', amount: 6000, status: 'pago' }];
  assert.deepEqual(mergeFixedExpenses(params, ledger), [{ label: 'Aluguel / condomínio — Aluguel dezembro', amount: 6000 }]);
  assert.deepEqual(mergeFixedExpenses(params, []), params.fixedExpenses);
});

test('resumo das despesas da loja separa pago, a pagar e recorrente', () => {
  const summary = summarizeStoreExpenses([
    { category: 'aluguel', amount: 6000, status: 'pago', recurring: true },
    { category: 'utilidades', amount: 800, status: 'a_pagar', recurring: false },
    { category: 'sistemas', amount: 400, status: 'cancelado', recurring: false }
  ]);
  assert.equal(summary.paid, 6000);
  assert.equal(summary.pending, 800);
  assert.equal(summary.recurring, 6000);
  assert.equal(summary.total, 6800);
});

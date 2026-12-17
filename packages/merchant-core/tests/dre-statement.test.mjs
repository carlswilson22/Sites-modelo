import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDreStatement, resolvePeriod, previousPeriod } from '../src/utils/dreStatement.js';

const now = Date.parse('2026-12-17T12:00:00Z');
const period = { id: 'custom', start: '2026-12-01', end: '2026-12-31' };

function scenario(overrides = {}) {
  const vehicles = [
    { id: 1, title: 'Sedan', price: 2510000, status: 'vendido', sale_price: 2510000, sold_at: '2026-12-10T10:00:00Z', sold_by_name: 'Lucas', days_in_stock: 30 }
  ];
  const expenses = [{ vehicle_id: 1, category: 'compra', amount: 2158600 }];
  const params = {
    commissionPolicy: { model: 'percentual_venda', ratePercent: '1.5', dsr: { businessDays: '25', sundaysAndHolidays: '5' } },
    ...overrides
  };
  return buildDreStatement({ vehicles, expenses, params, period, now });
}

test('aceitação: comissão e DSR reduzem a margem de contribuição, nunca a margem bruta', () => {
  const statement = scenario();
  const line = id => statement.lines.find(item => item.id === id);
  const variable = line('variable');
  const child = id => variable.children.find(item => item.id === id);
  assert.equal(line('net').value, 2510000);
  assert.equal(line('gross-profit').value, 351400);
  assert.equal(line('gross-profit').av, 14);
  assert.equal(child('commissions').value, -37650);
  assert.equal(child('dsr').value, -7530);
  assert.equal(line('contribution').value, 306220);
  assert.equal(line('contribution').av, 12.2);
  assert.equal(line('net-result').value, 306220);
  assert.notEqual(line('contribution').value, line('gross-profit').value);
});

test('aceitação: sem DSR configurado a contribuição para em 313.750 (12,5%)', () => {
  const statement = scenario({ commissionPolicy: { model: 'percentual_venda', ratePercent: '1.5' } });
  const contribution = statement.lines.find(item => item.id === 'contribution');
  assert.equal(contribution.value, 313750);
  assert.equal(contribution.av, 12.5);
});

test('consignação entra só pela comissão e o GMV fica informativo fora da soma', () => {
  const vehicles = [
    { id: 2, title: 'Hilux', price: 250000, status: 'vendido', sale_price: 250000, sold_at: '2026-12-05T10:00:00Z', ownership_type: 'consignado', consignment_revenue: 12000 }
  ];
  const statement = buildDreStatement({ vehicles, expenses: [], params: {}, period, now });
  const gross = statement.lines.find(item => item.id === 'gross');
  assert.equal(gross.value, 12000);
  assert.equal(gross.children.find(item => item.id === 'gross-consignment').value, 12000);
  assert.equal(gross.children.find(item => item.id === 'gmv').value, 250000);
  assert.equal(gross.children.find(item => item.id === 'gmv').kind, 'info');
});

test('filtro de origem isola estoque próprio, consignação e F&I', () => {
  const vehicles = [
    { id: 1, price: 100000, status: 'vendido', sale_price: 100000, sold_at: '2026-12-10T10:00:00Z' },
    { id: 2, price: 200000, status: 'vendido', sale_price: 200000, sold_at: '2026-12-11T10:00:00Z', ownership_type: 'consignado', consignment_revenue: 9000 },
    { id: 3, price: 300000, status: 'vendido', sale_price: 300000, sold_at: '2026-12-12T10:00:00Z', fi_revenue: 4000 }
  ];
  const expenses = [{ vehicle_id: 1, category: 'compra', amount: 80000 }, { vehicle_id: 3, category: 'compra', amount: 250000 }];
  const own = buildDreStatement({ vehicles, expenses, params: {}, period, origin: 'own', now });
  assert.equal(own.lines.find(item => item.id === 'gross').value, 400000);
  const consigned = buildDreStatement({ vehicles, expenses, params: {}, period, origin: 'consigned', now });
  assert.equal(consigned.lines.find(item => item.id === 'gross').value, 9000);
  const fi = buildDreStatement({ vehicles, expenses, params: {}, period, origin: 'fi', now });
  assert.equal(fi.lines.find(item => item.id === 'gross').value, 4000);
});

test('integridade: venda sem custo real gera alerta e nunca inventa CMV', () => {
  const vehicles = [{ id: 9, price: 90000, status: 'vendido', sale_price: 90000, sold_at: '2026-12-09T10:00:00Z' }];
  const statement = buildDreStatement({ vehicles, expenses: [], params: {}, period, now });
  assert.equal(statement.lines.find(item => item.id === 'cmv').value, 0);
  assert.equal(statement.meta.hasEstimates, true);
  assert.ok(statement.alerts.some(alert => alert.id === 'missing-cost'));
});

test('regime de caixa avisa quando falta a data de recebimento', () => {
  const vehicles = [{ id: 9, price: 90000, status: 'vendido', sale_price: 90000, sold_at: '2026-12-09T10:00:00Z' }];
  const statement = buildDreStatement({ vehicles, expenses: [], params: {}, period, regime: 'caixa', now });
  assert.ok(statement.alerts.some(alert => alert.id === 'missing-receipt'));
});

test('AH% compara com o período anterior e a visão mensal quebra por mês', () => {
  const vehicles = [
    { id: 1, price: 100000, status: 'vendido', sale_price: 100000, sold_at: '2026-12-10T10:00:00Z' },
    { id: 2, price: 50000, status: 'vendido', sale_price: 50000, sold_at: '2026-11-10T10:00:00Z' }
  ];
  const expenses = [{ vehicle_id: 1, category: 'compra', amount: 80000 }, { vehicle_id: 2, category: 'compra', amount: 45000 }];
  const statement = buildDreStatement({ vehicles, expenses, params: {}, period, now });
  const net = statement.lines.find(item => item.id === 'net');
  assert.equal(net.value, 100000);
  assert.equal(net.ah, 100);
  assert.equal(statement.months.length, 1);
  assert.equal(statement.months[0].lines.find(item => item.id === 'net').value, 100000);
});

test('períodos resolvem mês atual, anterior, trimestre, 12 meses e personalizado', () => {
  assert.equal(resolvePeriod('current_month', {}, now).label, 'dezembro de 2026');
  assert.equal(resolvePeriod('previous_month', {}, now).label, 'novembro de 2026');
  assert.match(resolvePeriod('quarter', {}, now).label, /4º trimestre de 2026/);
  assert.equal(resolvePeriod('last_12_months', {}, now).label, 'Últimos 12 meses');
  assert.throws(() => resolvePeriod('custom', { start: '2026-12-31', end: '2026-12-01' }, now));
  const current = resolvePeriod('current_month', {}, now);
  const before = previousPeriod(current);
  assert.ok(before.end < current.start);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStoreMetrics, stockSnapshot, bucketize, resolveDashboardPeriod, previousDashboardPeriod,
  periodLabelFor, startOfStoreDay, dayDiff, vehicleAgeDays, formatVariation, variation, dashboardCsv,
} from '../src/utils/storeMetrics.js';

const now = Date.parse('2026-12-17T15:00:00Z');

const vehicles = [
  { id: 1, title: 'Mercedes-AMG G 63 Magno', year: 2024, price: 1890000, status: 'disponivel', days_in_stock: 71, ownership_type: 'proprio' },
  { id: 2, title: 'Porsche 911 GT3 RS', year: 2023, price: 2450000, status: 'disponivel', days_in_stock: 12, ownership_type: 'proprio' },
  { id: 3, title: 'Range Rover Sport', year: 2022, price: 780000, status: 'disponivel', days_in_stock: 45, ownership_type: 'consignado' },
  { id: 4, title: 'BMW M4 Competition', year: 2021, price: 620000, status: 'vendido', sale_price: 640000, sold_at: '2026-12-03T18:00:00Z', days_in_stock: 30, ownership_type: 'proprio' },
  { id: 5, title: 'Audi RS6 Avant', year: 2020, price: 540000, status: 'devolvido', days_in_stock: 90, ownership_type: 'consignado' },
];

const expenses = [
  { vehicle_id: 1, category: 'aquisicao', amount: 1500000, status: 'pago' },
  { vehicle_id: 4, category: 'aquisicao', amount: 560000, status: 'pago' },
];

const leads = [
  { id: 'l1', name: 'Rafael Mendes', phone: '11976543210', status: 'novo', source: 'olx', created_at: '2026-12-15T12:00:00Z' },
  { id: 'l2', name: 'Mariana Costa', phone: '11987654321', status: 'novo', source: 'simulador_financiamento', created_at: '2026-12-15T14:00:00Z' },
  { id: 'l3', name: 'Bruno Alves', phone: '11955554444', status: 'novo', source: 'whatsapp_site', created_at: '2026-12-16T10:00:00Z' },
  { id: 'l4', name: 'Carla Souza', phone: '11944443333', status: 'novo', source: 'formulario_site', created_at: '2026-12-16T18:00:00Z' },
  { id: 'l5', name: 'Diego Lima', phone: '11933332222', status: 'em_atendimento', source: 'olx', created_at: '2026-12-10T10:00:00Z', first_response_at: '2026-12-10T10:05:00Z' },
  { id: 'l6', name: 'Elisa Prado', phone: '11922221111', status: 'ganho', source: 'balcao', created_at: '2026-12-01T10:00:00Z', first_response_at: '2026-12-01T10:03:00Z' },
];

const build = (overrides = {}) => buildStoreMetrics({ storeKey: 'autoelite', vehicles, leads, expenses, periodId: 'mes', now, ...overrides });

test('aceitação 1: veículo com 71 dias entra em PARADOS > 60 e na média real do pátio', () => {
  const stock = stockSnapshot(vehicles, expenses, { now, staleDays: 60 });
  assert.ok(stock.stale >= 1, 'parados > 60 deve ser >= 1');
  assert.equal(stock.stale, 1);
  assert.ok(stock.averageDays > 0, 'média de pátio nunca pode ser 0 com carros antigos');
  assert.equal(stock.averageDays, Math.round((71 + 12 + 45) / 3));
  assert.equal(stock.aging.find(item => item.label === '61–90').count, 1);
});

test('aceitação 1b: veículo sem data de entrada é contado como pendência, nunca como 0 dias', () => {
  const list = [...vehicles, { id: 9, title: 'Sem data', price: 100000, status: 'disponivel' }];
  const stock = stockSnapshot(list, expenses, { now, staleDays: 60 });
  assert.equal(stock.missingEntry, 1);
  assert.equal(vehicleAgeDays({ id: 9, status: 'disponivel' }, now), null);
});

test('estoque exclui Vendido e Devolvido e separa próprio de consignado', () => {
  const stock = stockSnapshot(vehicles, expenses, { now, staleDays: 60 });
  assert.equal(stock.total, 3);
  assert.equal(stock.own, 2);
  assert.equal(stock.consigned, 1);
  assert.equal(stock.ownCost, 1500000);
  assert.equal(stock.ownRetail, 1890000 + 2450000);
  assert.equal(stock.consignedGmv, 780000);
});

test('aceitação 2: alternar período recalcula vendas, faturamento e rótulos sem misturar', () => {
  const mes = build({ periodId: 'mes' });
  assert.equal(mes.sales.current.length, 1);
  assert.equal(mes.sales.revenue, 640000);
  assert.equal(periodLabelFor(mes.period, 'Vendas'), 'Vendas do mês');

  const hoje = build({ periodId: 'hoje' });
  assert.equal(hoje.sales.current.length, 0);
  assert.equal(periodLabelFor(hoje.period, 'Vendas'), 'Vendas de hoje');

  const ano = build({ periodId: 'ano' });
  assert.equal(periodLabelFor(ano.period, 'Vendas'), 'Vendas do ano');
  assert.equal(ano.sales.current.length, 1);

  const doze = build({ periodId: '12m' });
  assert.equal(periodLabelFor(doze.period, 'Vendas'), 'Vendas dos últimos 12 meses');
  assert.equal(doze.period.start, resolveDashboardPeriod('12m', {}, now).start);
  assert.ok(doze.period.start <= ano.period.start);
});

test('aceitação 3: venda "há 14 dias" cai no bucket correto e bucket zerado fica em 0', () => {
  const period = resolveDashboardPeriod('mes', {}, now);
  const buckets = bucketize(period, [{ id: 4, soldAt: now - 14 * 86400000, value: 640000, margin: 80000 }]);
  const hit = buckets.filter(bucket => bucket.count > 0);
  assert.equal(hit.length, 1);
  assert.equal(hit[0].label, '01–07');
  assert.equal(hit[0].count, 1);
  assert.equal(hit[0].revenue, 640000);
  assert.equal(buckets.filter(bucket => bucket.count === 0).every(bucket => bucket.revenue === 0 && bucket.margin === 0), true);
});

test('fuso da loja: 23h de Brasília continua no dia local, não no dia UTC seguinte', () => {
  const lateNight = Date.parse('2026-12-14T02:00:00Z');
  assert.equal(dayDiff(startOfStoreDay(lateNight), now), 4);
  const period = resolveDashboardPeriod('mes', {}, now);
  const buckets = bucketize(period, [{ id: 4, soldAt: lateNight, value: 100, margin: 10 }]);
  assert.equal(buckets.find(bucket => bucket.count === 1).label, '08–14');
});

test('aceitação 4: contatos novos sem 1ª resposta listados por maior espera com telefone formatado', () => {
  const summary = build();
  assert.equal(summary.leads.novo, 4);
  assert.equal(summary.leads.awaiting.length, 4);
  assert.equal(summary.leads.awaiting[0].phone, '(11) 97654-3210');
  assert.equal(summary.leads.awaiting[1].phone, '(11) 98765-4321');
  assert.equal(summary.leads.awaiting[0].origin, 'OLX');
  assert.ok(summary.leads.awaiting[0].minutes >= summary.leads.awaiting[3].minutes);
  assert.equal(summary.leads.received, leads.length);
  assert.equal(summary.leads.em_atendimento, 1);
  assert.equal(summary.leads.ganho, 1);
  assert.equal(summary.leads.conversion, (1 / leads.length) * 100);
});

test('aceitação 5: métricas do site respeitam o período e devolvem zero (não undefined) sem eventos', () => {
  const summary = build();
  assert.equal(summary.site.pageviews, 0);
  assert.equal(summary.site.adViews, 0);
  assert.equal(summary.site.whatsapp, 0);
  assert.equal(summary.site.conversion, null);
  assert.equal(summary.site.mode, 'local');
});

test('DRE integrada: lucro e margem do período vêm do mesmo motor da aba DRE', () => {
  const summary = build();
  assert.equal(summary.dre.netRevenue, 640000);
  assert.equal(summary.dre.gross, 80000);
  assert.equal(summary.dre.salesCount, 1);
  assert.equal(typeof summary.dre.netResult, 'number');
});

test('variação contra período anterior e formatação com setas', () => {
  assert.equal(variation(120, 100), 20);
  assert.equal(variation(80, 100), -20);
  assert.equal(variation(10, 0), null);
  assert.equal(formatVariation(20), '▲ +20,0%');
  assert.equal(formatVariation(-20), '▼ 20,0%');
  assert.equal(formatVariation(null), '—');
  const before = previousDashboardPeriod(resolveDashboardPeriod('mes', {}, now));
  assert.ok(before.end < resolveDashboardPeriod('mes', {}, now).start);
});

test('CSV do resumo respeita o período ativo', () => {
  const csv = dashboardCsv(build({ periodId: 'ano' }));
  assert.match(csv, /"Período";"Ano"/);
  assert.match(csv, /"Faturamento no período \(R\$\)";"640000,00"/);
});

test('veículos arquivados não entram no estoque ativo', () => {
  const stock = stockSnapshot([
    ...vehicles,
    { id: 99, title: 'Arquivado Teste', year: 2020, price: 300000, status: 'arquivado', lifecycle_status: 'arquivado', ownership_type: 'proprio', days_in_stock: 40 }
  ], expenses, { now, staleDays: 60 });
  assert.equal(stock.total, 3);
  assert.equal(stock.own, 2);
});

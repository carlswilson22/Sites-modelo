import test from 'node:test';
import assert from 'node:assert/strict';
import {
  summarizeFunnel, slaMetrics, staleAlerts, simulateDiscount, stageOf, formatPct, formatBrl,
  DEFAULT_GIRO_PARAMS, resolveFunnelPeriod, sellerRanking,
} from '../src/utils/salesFunnel.js';

const NOW = Date.parse('2026-12-17T12:00:00.000Z');
const period = resolveFunnelPeriod('30d', {}, NOW);

function lead(status, extra = {}) {
  return { id: Math.random(), status, source: 'formulario_site', created_at: new Date(NOW - 3600000).toISOString(), assignedTo: 'Ana', ...extra };
}

const LEADS = [
  lead('ganho', { source: 'whatsapp_site' }),
  lead('em_atendimento', { source: 'simulador_financiamento' }),
  lead('em_atendimento', { source: 'simulador_financiamento' }),
  lead('em_atendimento'),
  lead('em_atendimento'),
  lead('novo'),
  lead('novo'),
  lead('perdido', { lostReason: 'preco' }),
];

test('etapas fecham 100% dos 8 contatos e financiamento fica fora da sequência', () => {
  const summary = summarizeFunnel(LEADS, { period });
  assert.equal(summary.total, 8);
  const sum = summary.stages.reduce((total, stage) => total + stage.count, 0) + summary.lost.count;
  assert.equal(sum, 8);
  assert.equal(summary.stages.find(stage => stage.id === 'ganho').count, 1);
  assert.equal(summary.stages.find(stage => stage.id === 'em_atendimento').count, 4);
  assert.equal(summary.stages.find(stage => stage.id === 'novo').count, 2);
  assert.equal(summary.lost.count, 1);
  assert.equal(summary.parallel.financing.count, 2);
  assert.equal(formatPct(summary.parallel.financing.share), '25,0%');
  assert.equal(formatPct(summary.stages.find(stage => stage.id === 'ganho').share), '12,5%');
  assert.equal(formatPct(summary.stages.find(stage => stage.id === 'em_atendimento').share), '50,0%');
  assert.equal(formatPct(summary.stages.find(stage => stage.id === 'novo').share), '25,0%');
});

test('percentuais usam vírgula pt-BR e nunca ponto decimal', () => {
  const summary = summarizeFunnel(LEADS, { period });
  const rendered = summary.stages.map(stage => formatPct(stage.share)).join(' ');
  assert.ok(!/\d\.\d%/.test(rendered), `Percentual com ponto decimal: ${rendered}`);
  assert.ok(rendered.includes('62,5%') || rendered.includes('50,0%'));
  assert.equal(formatPct(null), '—');
});

test('SLA mede média, mediana e contatos sem primeira resposta', () => {
  const leads = [
    lead('em_atendimento', { first_response_at: new Date(NOW - 3600000 + 10 * 60000).toISOString() }),
    lead('em_atendimento', { first_response_at: new Date(NOW - 3600000 + 30 * 60000).toISOString() }),
    lead('novo'),
  ];
  const sla = slaMetrics(leads, { slaTargetMinutes: 15 });
  assert.equal(sla.measured, true);
  assert.equal(Math.round(sla.averageMinutes), 20);
  assert.equal(Math.round(sla.medianMinutes), 20);
  assert.equal(sla.unanswered, 1);
  assert.equal(sla.tone, 'warn');
});

test('SLA sem carimbo de data/hora informa não medido', () => {
  const sla = slaMetrics([lead('novo')], { slaTargetMinutes: 15 });
  assert.equal(sla.measured, false);
  assert.equal(sla.averageMinutes, null);
  assert.equal(sla.unanswered, 1);
});

test('Mercedes não publicada prioriza ampliar exposição', () => {
  const vehicles = [{ id: 4, title: 'Mercedes-AMG G 63 Magno', price: 2450000, days_in_stock: 71, status: 'disponivel' }];
  const alerts = staleAlerts(vehicles, { params: DEFAULT_GIRO_PARAMS, olxListings: [{ vehicleId: 4, status: 'nao_publicado' }], metrics: { vehicles: [] } });
  assert.equal(alerts.rows.length, 1);
  assert.equal(alerts.rows[0].priority.id, 'exposicao');
  assert.equal(alerts.rows[0].published, false);
  assert.equal(alerts.rows[0].band, 'atencao');
  assert.equal(alerts.rows[0].category, 'premium');
});

test('desconto de 4% na Mercedes fecha margem de 245.000 e comissão de 35.280', () => {
  const simulation = simulateDiscount(2450000, 4, { costRatio: 0.86, commissionRatePct: 1.5, days: 71, capitalRateMonthlyPct: 1.5 });
  assert.equal(simulation.newPrice, 2352000);
  assert.equal(simulation.discountValue, 98000);
  assert.equal(simulation.cost, 2107000);
  assert.equal(simulation.margin, 245000);
  assert.equal(formatPct(simulation.marginPct), '10,4%');
  assert.equal(simulation.commission, 35280);
  assert.equal(simulation.belowFloor, false);
  assert.ok(simulation.carrying > 0);
});

test('veículo consignado trava a aplicação de novo preço', () => {
  const vehicles = [{ id: 9, title: 'Consignado', price: 300000, days_in_stock: 80, status: 'disponivel', ownership_type: 'consignado' }];
  const alerts = staleAlerts(vehicles, { params: DEFAULT_GIRO_PARAMS, olxListings: [{ vehicleId: 9, status: 'publicado' }], metrics: { vehicles: [{ id: 9, views: 200, whatsapp: 0 }] } });
  assert.equal(alerts.rows[0].consigned, true);
  assert.equal(alerts.rows[0].canApplyPrice, false);
});

test('faixas de giro respeitam limites configuráveis', () => {
  const vehicles = [
    { id: 1, title: 'A', price: 100000, days_in_stock: 35, status: 'disponivel' },
    { id: 2, title: 'B', price: 100000, days_in_stock: 65, status: 'disponivel' },
    { id: 3, title: 'C', price: 100000, days_in_stock: 95, status: 'disponivel' },
  ];
  const alerts = staleAlerts(vehicles, { params: DEFAULT_GIRO_PARAMS, olxListings: [], metrics: { vehicles: [] } });
  assert.deepEqual(alerts.rows.map(row => row.band).sort(), ['atencao', 'critico', 'severo']);
  assert.equal(alerts.total, 3);
  assert.ok(alerts.capital > 0);
});

test('filtro por origem e vendedor recalcula o funil', () => {
  const leads = [
    lead('novo', { source: 'olx', assignedTo: 'Ana' }),
    lead('ganho', { source: 'whatsapp_site', assignedTo: 'Bruno' }),
  ];
  const olx = summarizeFunnel(leads, { period, origin: 'olx' });
  const bruno = summarizeFunnel(leads, { period, seller: 'Bruno' });
  assert.equal(olx.total, 1);
  assert.equal(bruno.total, 1);
  assert.equal(bruno.stages.find(stage => stage.id === 'ganho').count, 1);
});

test('ranking por vendedor calcula conversão', () => {
  const ranking = sellerRanking(LEADS, { slaTargetMinutes: 15 });
  const ana = ranking.find(item => item.name === 'Ana');
  assert.equal(ana.received, 8);
  assert.equal(ana.won, 1);
  assert.equal(formatPct(ana.conversion), '12,5%');
});

test('formatação monetária pt-BR', () => {
  assert.equal(formatBrl(2450000), 'R$ 2.450.000,00');
  assert.equal(formatBrl(35280), 'R$ 35.280,00');
});

test('classificação de etapa é mutuamente exclusiva', () => {
  assert.equal(stageOf({ status: 'ganho' }), 'ganho');
  assert.equal(stageOf({ status: 'perdido' }), 'perdido');
  assert.equal(stageOf({ status: 'em_atendimento', stage: 'proposta' }), 'proposta');
  assert.equal(stageOf({ status: 'novo' }), 'novo');
});

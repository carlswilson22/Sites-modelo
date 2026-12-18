import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolvePeriod, previousPeriod, summarizeMetrics, filterEvents, formatPct, formatBrl, formatVariation, DEFAULT_THRESHOLDS,
} from '../src/utils/siteMetrics.js';

const NOW = Date.parse('2026-12-17T12:00:00.000Z');
const period = resolvePeriod('30d', {}, NOW);

function event(type, extra = {}) {
  return { type, created_at: new Date(NOW - 60 * 60 * 1000).toISOString(), session_id: 's1', channel: 'direto', device: 'desktop', ...extra };
}

test('5 pageviews sem anúncios nem cliques exibem — em todas as taxas', () => {
  const events = Array.from({ length: 5 }, () => event('page_view'));
  const summary = summarizeMetrics(events, [], { period, previous: null, thresholds: DEFAULT_THRESHOLDS });
  assert.equal(summary.kpis.pageViews.total, 5);
  assert.equal(summary.kpis.vehicleViews.total, 0);
  assert.equal(summary.kpis.conversion.value, null);
  assert.equal(formatPct(summary.kpis.conversion.value), '—');
  assert.equal(formatPct(summary.kpis.vehicleViews.shareOfVisits), '0,0%');
  assert.equal(formatPct(summary.funnel[1].share), '0,0%');
  assert.ok(!JSON.stringify(summary).includes('NaN'));
  assert.ok(!JSON.stringify(summary).includes('Infinity'));
});

test('filtro de equipe ignora acessos internos', () => {
  const events = [event('page_view'), event('page_view', { internal: true })];
  const withInternal = summarizeMetrics(events, [], { period, previous: null, ignoreInternal: false });
  const withoutInternal = summarizeMetrics(events, [], { period, previous: null, ignoreInternal: true });
  assert.equal(withInternal.kpis.pageViews.total, 2);
  assert.equal(withoutInternal.kpis.pageViews.total, 1);
});

test('cliques de veículos + contato geral batem com o card de WhatsApp', () => {
  const events = [
    event('vehicle_view', { vehicle_id: '1' }),
    event('whatsapp_click', { vehicle_id: '1' }),
    event('whatsapp_click', { vehicle_id: '2' }),
    event('whatsapp_click', {}),
  ];
  const summary = summarizeMetrics(events, [{ id: 1, nome: 'A' }, { id: 2, nome: 'B' }], { period, previous: null });
  assert.equal(summary.totals.vehicleWhatsapp, 2);
  assert.equal(summary.totals.generalWhatsapp, 1);
  assert.equal(summary.totals.whatsappClicks, 3);
  assert.equal(summary.kpis.whatsapp.total, summary.totals.vehicleWhatsapp + summary.totals.generalWhatsapp);
});

test('diagnóstico sugere revisão com 200 views e zero cliques', () => {
  const events = Array.from({ length: 200 }, () => event('vehicle_view', { vehicle_id: '1' }));
  const summary = summarizeMetrics(events, [{ id: 1, nome: 'Carro', status: 'disponivel', days_in_stock: 10 }], { period, previous: null });
  assert.equal(summary.vehicles[0].diagnosis.id, 'revisar');
  assert.equal(summary.vehicles[0].diagnosis.label, 'Revisar preço / fotos');
});

test('diagnóstico sinaliza baixa exposição com 5 views e 60 dias', () => {
  const events = Array.from({ length: 5 }, () => event('vehicle_view', { vehicle_id: '1' }));
  const summary = summarizeMetrics(events, [{ id: 1, nome: 'Carro', status: 'disponivel', days_in_stock: 60 }], { period, previous: null });
  assert.equal(summary.vehicles[0].diagnosis.id, 'exposicao');
  assert.equal(summary.vehicles[0].diagnosis.label, 'Baixa exposição');
});

test('filtros de canal e dispositivo recalculam de forma consistente', () => {
  const events = [
    event('page_view', { channel: 'instagram', device: 'mobile' }),
    event('page_view', { channel: 'google', device: 'desktop' }),
    event('vehicle_view', { vehicle_id: '1', channel: 'instagram', device: 'mobile' }),
  ];
  const all = summarizeMetrics(events, [{ id: 1, nome: 'A' }], { period, previous: null });
  const instagram = summarizeMetrics(events, [{ id: 1, nome: 'A' }], { period, previous: null, channel: 'instagram' });
  const mobile = summarizeMetrics(events, [{ id: 1, nome: 'A' }], { period, previous: null, device: 'mobile' });
  assert.equal(all.kpis.pageViews.total, 2);
  assert.equal(instagram.kpis.pageViews.total, 1);
  assert.equal(mobile.kpis.pageViews.total, 1);
  assert.equal(instagram.vehicles[0].views, 1);
  assert.equal(formatPct(instagram.devices.mobile), '100,0%');
});

test('formatação pt-BR usa vírgula decimal e moeda', () => {
  assert.equal(formatPct(4.2), '4,2%');
  assert.equal(formatBrl(2850000), 'R$ 2.850.000,00');
  assert.equal(formatVariation(12.5), '+12,5%');
  assert.equal(formatVariation(null), '—');
});

test('período anterior tem a mesma duração e não se sobrepõe', () => {
  const before = previousPeriod(period);
  assert.equal(before.end, period.start - 1);
  assert.ok(before.start < before.end);
});

test('filtro por status do veículo restringe eventos', () => {
  const events = [event('vehicle_view', { vehicle_id: '1' }), event('vehicle_view', { vehicle_id: '2' })];
  const vehicles = [{ id: 1, status: 'vendido' }, { id: 2, status: 'disponivel' }];
  const filtered = filterEvents(events, { period, vehicles, vehicleStatus: 'vendido' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].vehicle_id, '1');
});

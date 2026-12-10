import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPriceDrop, pendingPriceAlerts, priceAlertMessage, whatsappLink } from '../src/utils/priceAlerts.js';
import { computeFullFinancial } from '../src/utils/fullFinancial.js';
import { averageResponseMinutes } from '../src/utils/dashboardMetrics.js';

const car = { id: 7, nome: 'Jeep Compass', preco: 150000 };
const leads = [
  { id: 'a', source: 'alerta_preco', vehicle_id: 7, targetPrice: 140000, status: 'em_atendimento', name: 'Ana Souza', phone: '(61) 98888-7777', vehicle_title: 'Jeep Compass' },
  { id: 'b', source: 'alerta_preco', vehicle_id: 7, targetPrice: 120000, status: 'novo', name: 'Bruno' },
  { id: 'c', source: 'alerta_preco', vehicle_id: 8, targetPrice: 200000, status: 'novo', name: 'Outro carro' },
  { id: 'd', source: 'site_formulario', vehicle_id: 7, status: 'novo', name: 'Sem alerta' }
];

test('Alerta de preço: dispara só para quem pediu valor igual ou acima do novo preço', () => {
  const { leads: updated, triggered } = applyPriceDrop(leads, car, 150000, 139900, new Date('2026-12-08T12:00:00Z'));
  assert.deepEqual(triggered.map(lead => lead.id), ['a']);
  const ana = updated.find(lead => lead.id === 'a');
  assert.equal(ana.status, 'novo');
  assert.equal(ana.temperature, 'quente');
  assert.equal(ana.price_alert_new_price, 139900);
  assert.deepEqual(pendingPriceAlerts(updated).map(lead => lead.id), ['a']);
  assert.equal(applyPriceDrop(updated, car, 139900, 139000).triggered.length, 0, 'não dispara de novo');
  assert.equal(applyPriceDrop(leads, car, 150000, 155000).triggered.length, 0, 'subir o preço não dispara');
  assert.match(priceAlertMessage(ana, 'Loja X'), /Olá, Ana! Aqui é da Loja X.*Jeep Compass baixou para R\$\s?139\.900/);
  assert.match(whatsappLink(ana.phone, 'oi'), /^https:\/\/wa\.me\/5561988887777\?text=oi$/);
  assert.equal(whatsappLink('123', 'oi'), '');
});

test('DRE: calcula com estoque, vendas e gastos da loja; avisa o que falta', () => {
  const now = Date.parse('2026-12-08T12:00:00Z');
  const vehicles = [
    { id: 1, title: 'Onix', price: 80000, status: 'vendido', sale_price: 78000, soldAt: '2026-11-20T10:00:00Z', sold_by_name: 'Lucas' },
    { id: 2, title: 'HB20', price: 70000, status: 'vendido', soldAt: '2026-10-01T10:00:00Z' },
    { id: 3, title: 'Compass', price: 150000, status: 'disponivel' },
    { id: 4, title: 'Hilux', price: 250000, status: 'disponivel', ownership_type: 'consignado' },
    { id: 5, title: 'Antigo', price: 50000, status: 'vendido', soldAt: '2024-01-01T10:00:00Z' }
  ];
  const expenses = [
    { vehicle_id: 1, category: 'compra', amount: 65000 },
    { vehicle_id: 1, category: 'estetica', amount: 1000 },
    { vehicle_id: 3, category: 'compra', amount: 120000 }
  ];
  const report = computeFullFinancial({ vehicles, expenses, commissionRatePercent: 2, storeName: 'Loja', now });
  assert.equal(report.demo, false);
  assert.deepEqual(report.salesMetrics, { totalSoldCars: 2, totalSalesRevenue: 148000, totalRealizedProfit: 12000 });
  assert.deepEqual(report.ownStock, { count: 1, total_retail_value: 150000, total_invested: 120000 });
  assert.deepEqual(report.consignedStock, { count: 1, total_retail_value: 250000 });
  const lucas = report.sellersCommissions.find(seller => seller.name === 'Lucas');
  assert.equal(lucas.commissionAmount, 1560);
  assert.ok(report.warnings.some(text => /HB20: venda sem valor final/.test(text)));
  assert.ok(report.warnings.some(text => /HB20: sem custo de compra/.test(text)));
});

test('DRE: sem vendas registradas, a demonstração usa as vendas de exemplo e avisa', () => {
  const report = computeFullFinancial({ vehicles: [{ id: 1, price: 100, status: 'disponivel' }], sampleSales: [{ value: 90000 }, { value: 60000 }], commissionRatePercent: null });
  assert.equal(report.demo, true);
  assert.equal(report.salesMetrics.totalSalesRevenue, 150000);
  assert.equal(report.salesMetrics.totalRealizedProfit, null, 'lucro não é inventado');
  assert.equal(report.commissionConfigured, false);
  assert.match(report.note, /vendas de exemplo/);
});

test('Funil: tempo médio de primeira resposta', () => {
  const minutes = averageResponseMinutes([
    { created_at: '2026-12-01T10:00:00Z', history: [{ date: '2026-12-01T10:20:00Z' }, { date: '2026-12-01T11:00:00Z' }] },
    { created_at: '2026-12-01T10:00:00Z', history: [{ date: '2026-12-01T10:40:00Z' }] },
    { created_at: '2026-12-01T10:00:00Z', history: [] }
  ]);
  assert.equal(minutes, 30);
  assert.equal(averageResponseMinutes([{ created_at: '2026-12-01T10:00:00Z' }]), null);
});

test('DRE: custos de exemplo só na demonstração e só quando a loja não lançou nenhum', () => {
  const vehicles = [{ id: 1, price: 100000, status: 'disponivel' }];
  const demo = computeFullFinancial({ vehicles, sampleSales: [{ value: 200000, seller: 'Lucas' }], sampleCostRatio: 0.86, commissionRatePercent: 1.5 });
  assert.equal(demo.sampleCosts, true);
  assert.equal(demo.ownStock.total_invested, 86000);
  assert.equal(demo.salesMetrics.totalRealizedProfit, 28000);
  assert.match(demo.note, /custo de exemplo de 86%/);
  const real = computeFullFinancial({ vehicles, expenses: [{ vehicle_id: 1, category: 'compra', amount: 90000 }], sampleCostRatio: 0.86 });
  assert.equal(real.sampleCosts, false, 'com custo lançado pela loja, nada de exemplo');
  assert.equal(real.ownStock.total_invested, 90000);
});

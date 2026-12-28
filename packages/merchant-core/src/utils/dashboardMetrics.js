import { demoSales } from '../data/demoShowcase.js';
import { getDaysInStock, isActiveInventory, vehicleLifecycleStatus } from './vehicles.js';

const DAY = 24 * 60 * 60 * 1000;

/** Indicadores da mesma janela de 30 dias; exemplos são exclusivos da demonstração. */
export function dashboardMetrics(vehicles = [], leads = [], storeKey, { demo = false, now = Date.now() } = {}) {
  const stock = vehicles.filter(vehicle => isActiveInventory(vehicle));
  const sales = vehicles.filter(vehicle => vehicleLifecycleStatus(vehicle) === 'vendido').map(vehicle => ({
    model: vehicle.nome || vehicle.title,
    value: Number(vehicle.sale_price ?? vehicle.preco ?? vehicle.price) || 0,
    soldAt: vehicle.soldAt || vehicle.sold_at || vehicle.updatedAt,
  }));
  if (demo) sales.push(...demoSales(storeKey, now));
  const recent = sales.map(sale => ({ ...sale, timestamp: Date.parse(sale.soldAt) }))
    .filter(sale => Number.isFinite(sale.timestamp) && sale.timestamp <= now && sale.timestamp > now - 30 * DAY)
    .map(sale => ({ ...sale, daysAgo: Math.floor((now - sale.timestamp) / DAY) }))
    .sort((a, b) => b.timestamp - a.timestamp);
  const revenue = recent.reduce((sum, sale) => sum + sale.value, 0);
  const weeks = [
    recent.filter(sale => sale.daysAgo >= 21).length,
    recent.filter(sale => sale.daysAgo >= 14 && sale.daysAgo < 21).length,
    recent.filter(sale => sale.daysAgo >= 7 && sale.daysAgo < 14).length,
    recent.filter(sale => sale.daysAgo < 7).length,
  ];
  const knownDays = stock.map(v => getDaysInStock(v, new Date(now))).filter(d => d !== null);
  return {
    indicators: {
      inStock: stock.length,
      monthlySales: recent.length,
      staleVehicles: knownDays.filter(days => days > 60).length,
      newLeads: leads.filter(lead => lead.status === 'novo').length,
      revenue,
      stockValue: stock.reduce((sum, vehicle) => sum + (Number(vehicle.preco ?? vehicle.price) || 0), 0),
      averageTicket: recent.length ? revenue / recent.length : 0,
      averageStockDays: knownDays.length ? Math.round(knownDays.reduce((sum, days) => sum + days, 0) / knownDays.length) : 0,
    },
    weeks,
    recentSales: recent.slice(0, 4),
    funnel: [
      { label: 'Contatos recebidos', count: leads.length },
      { label: 'Em atendimento', count: leads.filter(lead => lead.status === 'em_atendimento').length },
      { label: 'Contatos ganhos', count: leads.filter(lead => lead.status === 'ganho').length },
    ],
  };
}

/** Dados do funil de demonstração são derivados dos contatos e do estoque da loja. */
export function demoSalesFunnel(vehicles = [], leads = []) {
  const stale = vehicles.filter(vehicle => vehicleLifecycleStatus(vehicle) === 'disponivel' && (getDaysInStock(vehicle) ?? -1) > 60)
    .map(vehicle => {
      const days = getDaysInStock(vehicle);
      const price = Number(vehicle.price ?? vehicle.preco) || 0;
      const discount = days > 90 ? 7 : 4;
      return { id: vehicle.id, title: vehicle.title || vehicle.nome, price, days_in_stock: days,
        suggestedDiscountPercent: discount, suggestedNewPrice: Math.round(price * (1 - discount / 100)) };
    });
  return {
    hasData: leads.length > 0,
    funnelSteps: [
      { step: 'Contatos recebidos', count: leads.length },
      { step: 'Simulações de financiamento', count: leads.filter(lead => lead.source === 'simulador_financiamento').length },
      { step: 'Em atendimento ou ganhos', count: leads.filter(lead => ['em_atendimento', 'ganho'].includes(lead.status)).length },
      { step: 'Contatos ganhos', count: leads.filter(lead => lead.status === 'ganho').length },
    ],
    averageResponseTimeMinutes: averageResponseMinutes(leads),
    staleVehiclesAlert: { totalStale: stale.length, vehicles: stale,
      rule: 'Sugestão por regra fixa: acima de 60 dias, 4%; acima de 90 dias, 7%. Não é uma avaliação de mercado.' },
  };
}

/**
 * Tempo médio de primeira resposta: do contato recebido até o primeiro registro de atendimento
 * (mudança de situação ou observação). Contatos ainda sem resposta não entram na média.
 */
export function averageResponseMinutes(leads = []) {
  const times = leads.map(lead => {
    const created = Date.parse(lead.created_at || lead.createdAt || '');
    const first = (Array.isArray(lead.history) ? lead.history : [])
      .map(entry => Date.parse(entry?.date || ''))
      .filter(Number.isFinite)
      .sort((a, b) => a - b)[0];
    return Number.isFinite(created) && Number.isFinite(first) && first >= created ? (first - created) / 60000 : null;
  }).filter(value => value !== null);
  return times.length ? Math.round(times.reduce((sum, value) => sum + value, 0) / times.length) : null;
}

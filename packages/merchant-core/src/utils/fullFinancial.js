/**
 * packages/merchant-core/src/utils/fullFinancial.js
 * DRE e comissões calculados com os dados da própria loja (estoque, vendas e gastos lançados),
 * no mesmo formato que o servidor devolve em GET /api/tier3/financial/full.
 * Vendas sem valor de venda ou sem custo de compra entram com aviso, nunca com número inventado.
 */
import { summarizeVehicleFinancial } from './financial.js';
import { isActiveInventory, isConsignedStock, isOwnStock, isPartnerStock, vehicleLifecycleStatus } from './vehicles.js';

const DAY = 24 * 60 * 60 * 1000;
const round = value => Math.round(value * 100) / 100;
const soldAt = vehicle => Date.parse(vehicle?.soldAt || vehicle?.sold_at || vehicle?.updatedAt || '');
const isAcquisitionExpense = item => item && item.status !== 'cancelado' && ['compra', 'aquisicao', 'aquisicao_veiculo'].includes(String(item.category || '').toLowerCase());

/**
 * @param vehicles estoque da loja; @param expenses gastos lançados no financeiro;
 * @param sampleSales vendas de exemplo (só na demonstração, quando a loja ainda não registrou vendas).
 */
export function computeFullFinancial({ vehicles = [], expenses = [], commissionRatePercent = null, storeName = 'Loja', sampleSales = [], sampleCostRatio = null, now = Date.now() } = {}) {
  const yearAgo = now - 365 * DAY;
  const active = vehicles.filter(isActiveInventory);
  const own = active.filter(isOwnStock);
  const consigned = active.filter(isConsignedStock);
  const partner = active.filter(isPartnerStock);
  // Demonstração: sem nenhum custo lançado pela loja, usa custo de compra de exemplo (proporção do preço), identificado na nota.
  const useSampleCosts = Number.isFinite(sampleCostRatio) && sampleCostRatio > 0 && !expenses.some(isAcquisitionExpense);
  const sampleExpenses = useSampleCosts
    ? vehicles.map(vehicle => ({ vehicle_id: vehicle.id, category: 'compra', amount: Math.round((Number(vehicle.price ?? vehicle.preco) || 0) * sampleCostRatio) })).filter(item => item.amount > 0)
    : [];
  const ledger = useSampleCosts ? [...expenses, ...sampleExpenses] : expenses;
  const summaries = new Map(vehicles.map(vehicle => [vehicle.id, summarizeVehicleFinancial(vehicle, ledger)]));
  const price = vehicle => Number(vehicle.price ?? vehicle.preco) || 0;

  const warnings = [];
  const sold = vehicles.filter(vehicle => vehicleLifecycleStatus(vehicle) === 'vendido' && (!Number.isFinite(soldAt(vehicle)) || soldAt(vehicle) >= yearAgo));
  const sales = sold.map(vehicle => {
    const summary = summaries.get(vehicle.id);
    if (!summary.hasConfirmedSale) warnings.push(`${vehicle.title || vehicle.nome}: venda sem valor final registrado; usado o preço anunciado.`);
    if (summary.profit === null) warnings.push(`${vehicle.title || vehicle.nome}: sem custo de compra lançado; lucro não calculado.`);
    return { revenue: summary.salePrice, profit: summary.profit, seller: vehicle.sold_by_name || vehicle.seller_name || vehicle.vendedor || null };
  });
  const usingSamples = sales.length === 0 && sampleSales.length > 0;
  const allSales = usingSamples
    ? sampleSales.map(sale => ({ revenue: Number(sale.value) || 0, profit: useSampleCosts ? Math.round((Number(sale.value) || 0) * (1 - sampleCostRatio)) : null, seller: sale.seller || null }))
    : sales;

  const revenue = allSales.reduce((sum, sale) => sum + sale.revenue, 0);
  const knownProfits = allSales.filter(sale => sale.profit !== null);
  const profit = knownProfits.reduce((sum, sale) => sum + sale.profit, 0);
  const rate = Number(commissionRatePercent);
  const commissionConfigured = Number.isFinite(rate) && rate > 0;
  if (!commissionConfigured) warnings.push('Percentual de comissão não configurado: defina em Configurações para calcular as comissões.');

  const bySeller = new Map();
  for (const sale of allSales) {
    const key = sale.seller || 'Equipe de vendas';
    const entry = bySeller.get(key) || { sellerId: bySeller.size + 1, name: key, email: '', salesCount: 0, totalSold: 0, commissionAmount: 0 };
    entry.salesCount += 1;
    entry.totalSold = round(entry.totalSold + sale.revenue);
    entry.commissionAmount = commissionConfigured ? round(entry.totalSold * rate / 100) : 0;
    bySeller.set(key, entry);
  }

  const ownInvested = own.reduce((sum, vehicle) => sum + summaries.get(vehicle.id).totalCost, 0);
  const activeValue = active.reduce((sum, vehicle) => sum + price(vehicle), 0);
  return {
    demo: usingSamples,
    note: [
      usingSamples ? 'A loja ainda não registrou vendas: o faturamento usa vendas de exemplo da demonstração.' : 'Calculado com o estoque, as vendas e os gastos registrados pela loja nos últimos 12 meses.',
      useSampleCosts ? `Sem custos de compra lançados: a demonstração usa custo de exemplo de ${Math.round(sampleCostRatio * 100)}% do preço. Lance os gastos em Financeiro & Margens para ver os números da loja.` : ''
    ].filter(Boolean).join(' '),
    sampleCosts: useSampleCosts,
    period: 'ultimos_12_meses',
    ownStock: { count: own.length, total_retail_value: round(own.reduce((sum, vehicle) => sum + price(vehicle), 0)), total_invested: round(ownInvested) },
    consignedStock: { count: consigned.length, total_retail_value: round(consigned.reduce((sum, vehicle) => sum + price(vehicle), 0)) },
    partnerStock: { count: partner.length, total_retail_value: round(partner.reduce((sum, vehicle) => sum + price(vehicle), 0)) },
    salesMetrics: { totalSoldCars: allSales.length, totalSalesRevenue: round(revenue), totalRealizedProfit: knownProfits.length ? round(profit) : null },
    commissionRatePercent: commissionConfigured ? rate : null,
    commissionConfigured,
    warnings: [...new Set(warnings)].slice(0, 8),
    sellersCommissions: [...bySeller.values()],
    bankReport: {
      storeName,
      generatedAt: new Date(now).toISOString(),
      activeInventoryCount: active.length,
      activeInventoryValue: round(activeValue),
      ownStockInvestedCapital: round(ownInvested),
      last12MonthsGrossRevenue: round(revenue),
      last12MonthsNetProfit: knownProfits.length ? round(profit) : null
    }
  };
}

/**
 * packages/merchant-core/src/utils/dreStatement.js
 * DRE gerencial em cascata, alimentada por Vendas, Estoque e Financeiro & Margens.
 * Determinística: nenhum percentual, custo ou receita vem travado no código — tudo chega em `params`.
 */
import { summarizeVehicleFinancial } from './financial.js';
import { computeSaleCommission, computeDsr, computeCharges, normalizeCommissionPolicy } from './commissionPolicy.js';
import { getDaysInStock, isActiveInventory, isConsignedStock, isOwnStock, isPartnerStock, vehicleLifecycleStatus } from './vehicles.js';

const DAY = 24 * 60 * 60 * 1000;
const round2 = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const num = value => {
  if (value === '' || value === null || value === undefined) return 0;
  const parsed = Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : 0;
};
const isConsigned = vehicle => isConsignedStock(vehicle);
const isThirdParty = vehicle => isConsignedStock(vehicle) || isPartnerStock(vehicle);
const saleDate = (vehicle, regime) => {
  const raw = regime === 'caixa'
    ? vehicle?.received_at || vehicle?.paid_at || vehicle?.settled_at || vehicle?.sold_at || vehicle?.soldAt
    : vehicle?.sold_at || vehicle?.soldAt || vehicle?.updated_at || vehicle?.updatedAt;
  const parsed = Date.parse(raw || '');
  return Number.isFinite(parsed) ? parsed : null;
};

export const DRE_PERIODS = [
  { id: 'current_month', label: 'Mês atual' },
  { id: 'previous_month', label: 'Mês anterior' },
  { id: 'quarter', label: 'Trimestre' },
  { id: 'last_12_months', label: '12 meses' },
  { id: 'custom', label: 'Personalizado' }
];

export const DRE_REGIMES = [
  { id: 'competencia', label: 'Competência' },
  { id: 'caixa', label: 'Caixa' }
];

export const DRE_ORIGINS = [
  { id: 'all', label: 'Todos' },
  { id: 'own', label: 'Estoque Próprio' },
  { id: 'consigned', label: 'Consignação' },
  { id: 'fi', label: 'F&I e Agregados' }
];

export const TAX_REGIMES = [
  { id: 'simples', label: 'Simples Nacional' },
  { id: 'presumido', label: 'Lucro Presumido' },
  { id: 'real', label: 'Lucro Real' }
];

const startOfMonth = date => new Date(date.getFullYear(), date.getMonth(), 1);
const endOfMonth = date => new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);

export function resolvePeriod(id, { start, end } = {}, now = Date.now()) {
  const today = new Date(now);
  if (id === 'custom') {
    const from = Date.parse(`${start}T00:00:00`);
    const to = Date.parse(`${end}T23:59:59.999`);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) throw new Error('Informe um período personalizado válido (data inicial e final).');
    return { id, start: from, end: to, label: `${new Date(from).toLocaleDateString('pt-BR')} a ${new Date(to).toLocaleDateString('pt-BR')}` };
  }
  if (id === 'previous_month') {
    const base = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    return { id, start: startOfMonth(base).getTime(), end: endOfMonth(base).getTime(), label: base.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) };
  }
  if (id === 'quarter') {
    const quarterStart = new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3, 1);
    return { id, start: quarterStart.getTime(), end: endOfMonth(today).getTime(), label: `${Math.floor(today.getMonth() / 3) + 1}º trimestre de ${today.getFullYear()}` };
  }
  if (id === 'last_12_months') {
    return { id, start: now - 365 * DAY, end: now, label: 'Últimos 12 meses' };
  }
  return { id: 'current_month', start: startOfMonth(today).getTime(), end: endOfMonth(today).getTime(), label: today.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) };
}

export function previousPeriod(period) {
  const span = period.end - period.start;
  return { id: 'previous', start: period.start - span - 1, end: period.start - 1, label: 'Período anterior' };
}

function emptyMetrics() {
  return {
    grossOwn: 0, grossConsignmentGmv: 0, consignmentRevenue: 0, fiRevenue: 0,
    deductions: 0, cmvAcquisition: 0, cmvPrep: 0,
    commissions: 0, dsr: 0, charges: 0, marketing: 0, warrantyDoc: 0,
    fixedExpenses: 0, financialResult: 0,
    salesCount: 0, soldDaysSum: 0, soldDaysCount: 0,
    missingCost: 0, uncategorized: 0, missingReceiptDate: 0,
    commissionConfigured: false
  };
}

function collectMetrics({ vehicles, expenses, params, range, regime, origin }) {
  const metrics = emptyMetrics();
  const policy = normalizeCommissionPolicy(params.commissionPolicy);
  const ledgerExpenses = expenses.filter(item => !item?.auto);
  const summaries = new Map(vehicles.map(vehicle => [vehicle.id, summarizeVehicleFinancial(vehicle, ledgerExpenses)]));
  const inRange = value => value !== null && value >= range.start && value <= range.end;
  const wantsOwn = origin === 'all' || origin === 'own';
  const wantsConsigned = origin === 'all' || origin === 'consigned';
  const wantsFi = origin === 'all' || origin === 'fi';

  const sold = vehicles.filter(vehicle => vehicleLifecycleStatus(vehicle) === 'vendido');
  let unitsSoFar = 0;
  let revenueSoFar = 0;
  for (const vehicle of sold) {
    const when = saleDate(vehicle, regime);
    if (!inRange(when)) continue;
    if (regime === 'caixa' && !(vehicle.received_at || vehicle.paid_at || vehicle.settled_at)) metrics.missingReceiptDate += 1;
    const summary = summaries.get(vehicle.id);
    const consigned = isThirdParty(vehicle);
    const salePrice = Number(summary.salePrice) || 0;
    const fiRevenue = num(vehicle.fi_revenue ?? vehicle.fiRevenue);
    let included = false;
    if (consigned) {
      if (wantsConsigned) {
        metrics.grossConsignmentGmv += salePrice;
        metrics.consignmentRevenue += num(vehicle.consignment_revenue ?? vehicle.store_revenue ?? vehicle.consignmentRevenue);
        included = true;
      }
    } else if (wantsOwn) {
      metrics.grossOwn += salePrice;
      if (!summary.hasPurchase) metrics.missingCost += 1;
      metrics.cmvAcquisition += Number(summary.acquisition) || 0;
      metrics.cmvPrep += Number(summary.operatingCosts) || 0;
      included = true;
    }
    if (wantsFi && fiRevenue > 0) { metrics.fiRevenue += fiRevenue; included = true; }
    if (!included) continue;
    metrics.salesCount += 1;
    const days = getDaysInStock(vehicle);
    if (Number.isFinite(days) && days >= 0) { metrics.soldDaysSum += days; metrics.soldDaysCount += 1; }
    unitsSoFar += 1;
    revenueSoFar += salePrice;
    const commission = computeSaleCommission({
      salePrice, totalCost: summary.hasPurchase ? summary.totalCost : null,
      tradeInValue: num(vehicle.trade_in_value ?? vehicle.tradeInValue),
      fiRevenue, consignmentRevenue: num(vehicle.consignment_revenue ?? vehicle.store_revenue)
    }, policy, { unitsSoFar, revenueSoFar });
    if (commission.amount !== null) { metrics.commissions += commission.amount; metrics.commissionConfigured = true; }
    metrics.commissions += commission.fiBonus + commission.consignmentBonus;
  }

  const grossRevenue = metrics.grossOwn + metrics.consignmentRevenue + metrics.fiRevenue;
  const taxPercent = num(params.taxRates?.salesTaxPercent);
  const extraDeductions = num(params.deductions?.returns) + num(params.deductions?.cancellations) + num(params.deductions?.transactionFees);
  metrics.deductions = round2(grossRevenue * taxPercent / 100 + extraDeductions);

  const netRevenue = round2(grossRevenue - metrics.deductions);
  metrics.dsr = computeDsr(metrics.commissions, policy.dsr) ?? 0;
  const charges = computeCharges(metrics.commissions, metrics.dsr, policy.charges);
  metrics.charges = charges.total;
  metrics.marketing = round2(num(params.variableExpenses?.marketingPerVehicle) * metrics.salesCount + num(params.variableExpenses?.marketing));
  metrics.warrantyDoc = round2(num(params.variableExpenses?.warranty) + num(params.variableExpenses?.documentation));
  metrics.fixedExpenses = round2((params.fixedExpenses || []).reduce((sum, item) => sum + num(item?.amount), 0));
  const financial = params.financialResult || {};
  metrics.financialResult = round2(num(financial.income) - num(financial.loanInterest) - num(financial.cardFees) - num(financial.floorPlan));
  metrics.netRevenue = netRevenue;
  metrics.grossRevenue = round2(grossRevenue);
  return metrics;
}

function linesFrom(metrics) {
  const net = metrics.netRevenue || 0;
  const av = value => (net > 0 ? round2(value / net * 100) : null);
  const grossProfit = round2(metrics.netRevenue - metrics.cmvAcquisition - metrics.cmvPrep);
  const variableTotal = round2(metrics.commissions + metrics.dsr + metrics.charges + metrics.marketing + metrics.warrantyDoc);
  const contribution = round2(grossProfit - variableTotal);
  const ebitda = round2(contribution - metrics.fixedExpenses);
  const netResult = round2(ebitda + metrics.financialResult);
  const line = (id, label, level, kind, value, extra = {}) => ({ id, label, level, kind, value: round2(value), av: av(value), ah: null, ...extra });
  return [
    line('gross', 'Receita Operacional Bruta', 0, 'group', metrics.grossRevenue, {
      children: [
        line('gross-own', 'Venda de Estoque Próprio', 1, 'sub', metrics.grossOwn),
        line('gross-consignment', 'Receita de Consignação (comissão / overprice)', 1, 'sub', metrics.consignmentRevenue),
        line('gross-fi', 'Receitas de F&I e Agregados', 1, 'sub', metrics.fiRevenue),
        line('gmv', 'GMV intermediado em consignação (informativo, fora da soma)', 1, 'info', metrics.grossConsignmentGmv)
      ]
    }),
    line('deductions', '(-) Deduções e Impostos sobre Vendas', 0, 'group', -metrics.deductions),
    line('net', '(=) Receita Operacional Líquida', 0, 'total', metrics.netRevenue, { base: true }),
    line('cmv', '(-) CMV — Custo das Mercadorias Vendidas', 0, 'group', -(metrics.cmvAcquisition + metrics.cmvPrep), {
      children: [
        line('cmv-acquisition', 'Custo de aquisição dos veículos próprios vendidos', 1, 'sub', -metrics.cmvAcquisition),
        line('cmv-prep', 'Custos diretos de compra e preparo', 1, 'sub', -metrics.cmvPrep)
      ]
    }),
    line('gross-profit', '(=) Lucro / Margem Bruta', 0, 'total', grossProfit),
    line('variable', '(-) Despesas Variáveis de Venda', 0, 'group', -variableTotal, {
      children: [
        line('commissions', 'Comissões apuradas da equipe', 1, 'sub', -metrics.commissions),
        line('dsr', 'Provisão de DSR sobre comissões', 1, 'sub', -metrics.dsr),
        line('charges', 'Encargos sobre comissões (FGTS, férias, 13º)', 1, 'sub', -metrics.charges),
        line('marketing', 'Anúncios, portais e mídia por veículo', 1, 'sub', -metrics.marketing),
        line('warranty', 'Garantia, documentação e transferência', 1, 'sub', -metrics.warrantyDoc)
      ]
    }),
    line('contribution', '(=) Margem de Contribuição', 0, 'total', contribution),
    line('fixed', '(-) Despesas Fixas Operacionais', 0, 'group', -metrics.fixedExpenses),
    line('ebitda', '(=) Resultado Operacional / EBITDA', 0, 'total', ebitda),
    line('financial', '(+/-) Resultado Financeiro', 0, 'group', metrics.financialResult),
    line('net-result', '(=) Resultado Líquido do Período', 0, 'total', netResult)
  ];
}

function withAh(lines, previousLines) {
  const previous = new Map(previousLines.map(item => [item.id, item.value]));
  return lines.map(item => {
    const before = previous.get(item.id);
    const ah = before === undefined || before === null || before === 0 ? null : round2((item.value - before) / Math.abs(before) * 100);
    return {
      ...item,
      ah,
      children: item.children ? item.children.map(child => {
        const childBefore = previous.get(child.id);
        return { ...child, ah: childBefore === undefined || childBefore === null || childBefore === 0 ? null : round2((child.value - childBefore) / Math.abs(childBefore) * 100) };
      }) : undefined
    };
  });
}

function monthlySeries({ vehicles, expenses, params, range, regime, origin }) {
  const months = [];
  const cursor = new Date(range.start);
  cursor.setDate(1);
  while (cursor.getTime() <= range.end) {
    const start = new Date(cursor.getFullYear(), cursor.getMonth(), 1).getTime();
    const end = endOfMonth(cursor).getTime();
    const metrics = collectMetrics({ vehicles, expenses, params, range: { start, end }, regime, origin });
    months.push({
      key: `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`,
      label: cursor.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }),
      metrics,
      lines: linesFrom(metrics)
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return months;
}

function stockPosition({ vehicles, expenses, now }) {
  const active = vehicles.filter(isActiveInventory);
  const ledgerExpenses = expenses.filter(item => !item?.auto);
  const summaries = new Map(vehicles.map(vehicle => [vehicle.id, summarizeVehicleFinancial(vehicle, ledgerExpenses)]));
  const price = vehicle => Number(vehicle.price ?? vehicle.preco) || 0;
  const days = vehicle => getDaysInStock(vehicle, now);
  const own = active.filter(isOwnStock);
  const consigned = active.filter(isConsigned);
  const partner = active.filter(isPartnerStock);
  const aging = list => {
    const values = list.map(days).filter(value => value !== null);
    return {
      average: values.length ? round2(values.reduce((sum, value) => sum + value, 0) / values.length) : null,
      over45: values.filter(value => value > 45).length,
      over60: values.filter(value => value > 60).length
    };
  };
  return {
    own: {
      count: own.length,
      realCost: round2(own.reduce((sum, vehicle) => sum + (summaries.get(vehicle.id)?.totalCost || 0), 0)),
      advertised: round2(own.reduce((sum, vehicle) => sum + price(vehicle), 0)),
      ...aging(own)
    },
    consigned: {
      count: consigned.length,
      gmv: round2(consigned.reduce((sum, vehicle) => sum + price(vehicle), 0)),
      commissionEstimate: round2(consigned.reduce((sum, vehicle) => sum + num(vehicle.consignment_revenue ?? vehicle.store_revenue), 0)),
      ...aging(consigned)
    },
    partner: {
      count: partner.length,
      gmv: round2(partner.reduce((sum, vehicle) => sum + price(vehicle), 0)),
      ...aging(partner)
    }
  };
}

/**
 * Constrói a DRE gerencial completa do período ativo.
 */
export function buildDreStatement({
  vehicles = [], expenses = [], params = {}, period = { id: 'current_month' },
  regime = 'competencia', origin = 'all', now = Date.now()
} = {}) {
  const active = resolvePeriod(period.id, period, now);
  const previous = previousPeriod(active);
  const current = collectMetrics({ vehicles, expenses, params, range: active, regime, origin });
  const before = collectMetrics({ vehicles, expenses, params, range: previous, regime, origin });
  const lines = withAh(linesFrom(current), linesFrom(before));
  const months = monthlySeries({ vehicles, expenses, params, range: active, regime, origin });
  const stock = stockPosition({ vehicles, expenses, now });
  const net = current.netRevenue || 0;
  const netResultLine = lines.find(item => item.id === 'net-result');
  const grossProfitLine = lines.find(item => item.id === 'gross-profit');
  const contributionLine = lines.find(item => item.id === 'contribution');
  const soldDays = current.soldDaysCount ? round2(current.soldDaysSum / current.soldDaysCount) : null;

  const alerts = [];
  if (current.missingCost) alerts.push({ id: 'missing-cost', tone: 'warning', text: `${current.missingCost} venda(s) sem custo real lançado: o CMV e a margem usam apenas o que foi registrado.` });
  if (current.missingReceiptDate) alerts.push({ id: 'missing-receipt', tone: 'warning', text: `${current.missingReceiptDate} venda(s) sem data de recebimento: no regime de Caixa foi usada a data da venda.` });
  if (!current.commissionConfigured && current.salesCount) alerts.push({ id: 'commission', tone: 'warning', text: 'Política de comissão não configurada: as comissões não entram na DRE.' });
  if (params.taxRegime === 'simples' && current.consignmentRevenue > 0) {
    alerts.push({ id: 'simples-consignment', tone: 'info', text: 'Simples Nacional com receita de intermediação/consignação: valide com o contador a vedação do art. 17, XI, da LC 123/2006 e a diferença frente à Lei 9.716/98.' });
  }
  if (stock.own.over60) alerts.push({ id: 'aging-60', tone: 'warning', text: `${stock.own.over60} veículo(s) próprio(s) acima de 60 dias em pátio: revise a política de reprecificação.` });
  else if (stock.own.over45) alerts.push({ id: 'aging-45', tone: 'info', text: `${stock.own.over45} veículo(s) próprio(s) acima de 45 dias em pátio.` });

  const hasEstimates = current.missingCost > 0 || current.missingReceiptDate > 0;
  return {
    period: active,
    previousPeriod: previous,
    regime,
    origin,
    lines,
    months,
    stock,
    alerts,
    kpis: {
      netRevenue: current.netRevenue,
      netRevenueAh: lines.find(item => item.id === 'net').ah,
      grossProfit: grossProfitLine.value,
      grossProfitPct: grossProfitLine.av,
      contribution: contributionLine.value,
      contributionPct: contributionLine.av,
      netResult: netResultLine.value,
      netResultPct: netResultLine.av,
      salesCount: current.salesCount,
      soldDaysAverage: soldDays,
      stockDaysAverage: stock.own.average
    },
    meta: {
      hasEstimates,
      demo: Boolean(params.demo),
      missingCostSales: current.missingCost,
      commissionConfigured: current.commissionConfigured,
      netRevenueBase: net,
      generatedAt: new Date(now).toISOString()
    }
  };
}

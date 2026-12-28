/**
 * packages/merchant-core/src/utils/storeMetrics.js
 * Fonte única do Painel de Controle: lê os mesmos registros de Estoque, DRE,
 * Financeiro, Contatos, Funil, Agenda, Central OLX e Métricas do site.
 * Todas as datas são resolvidas no fuso da loja (America/Sao_Paulo).
 */
import { analyticsAdapter } from '../services/analyticsAdapter.js';
import { readOlxHub } from '../services/olxHub.js';
import { buildDreStatement } from './dreStatement.js';
import { stageOf } from './salesFunnel.js';
import { slaContacts, readAgendaSettings, buildAgendaItems } from './agendaCrm.js';
import { formatPhoneBR, receivedAt, firstResponseAt } from './leadsCrm.js';
import { summarizeMetrics } from './siteMetrics.js';
import { summarizeVehicleLedger } from './financeLedger.js';
import {
  getDaysInStock,
  isActiveInventory,
  isConsignedStock,
  isOwnStock,
  isPartnerStock,
  parseStoreDateMs,
  vehicleLifecycleStatus,
  vehicleOwnershipType
} from './vehicles.js';
import { resolveStoreDisplayName, storeDateBr, storeDateTimeBr } from './exportNaming.js';

export const STORE_TIME_ZONE = 'America/Sao_Paulo';
const DAY = 24 * 60 * 60 * 1000;

export const DASHBOARD_PERIODS = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'semana', label: 'Semana' },
  { id: 'mes', label: 'Mês' },
  { id: 'ano', label: 'Ano' },
  { id: '12m', label: '12 meses' },
  { id: 'personalizado', label: 'Personalizado' },
];

export const CHART_METRICS = [
  { id: 'qtd', label: 'Qtd. de vendas' },
  { id: 'receita', label: 'Faturamento (R$)' },
  { id: 'margem', label: 'Margem bruta (R$)' },
];

export const DEFAULT_GOALS = { unitsMonth: 0, revenueMonth: 0, netMarginMonth: 0, slaMinutes: 0, staleDays: 60 };

export const brl = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const pct = value => (Number.isFinite(Number(value)) ? `${Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : '—');
export const num = value => Number(value || 0).toLocaleString('pt-BR');

/** Deslocamento do fuso da loja em milissegundos para o instante informado. */
export function timeZoneOffset(timestamp, timeZone = STORE_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(timestamp));
  const read = type => Number(parts.find(part => part.type === type)?.value || 0);
  const asUtc = Date.UTC(read('year'), read('month') - 1, read('day'), read('hour') % 24, read('minute'), read('second'));
  return asUtc - timestamp;
}

/** Meia-noite local da loja — usada tanto para "há X dias" quanto para os buckets do gráfico. */
export function startOfStoreDay(timestamp, timeZone = STORE_TIME_ZONE) {
  const value = Number(timestamp);
  if (!Number.isFinite(value)) return NaN;
  const offset = timeZoneOffset(value, timeZone);
  return Math.floor((value + offset) / DAY) * DAY - offset;
}

export function dayDiff(from, to) {
  const a = startOfStoreDay(from);
  const b = startOfStoreDay(to);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / DAY);
}

function storeDateParts(timestamp, timeZone = STORE_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(timestamp));
  const read = type => Number(parts.find(part => part.type === type)?.value || 0);
  return { year: read('year'), month: read('month'), day: read('day') };
}

function startOfStoreMonth(timestamp) {
  const { year, month } = storeDateParts(timestamp);
  return startOfStoreDay(Date.UTC(year, month - 1, 1, 12));
}

function startOfStoreYear(timestamp) {
  const { year } = storeDateParts(timestamp);
  return startOfStoreDay(Date.UTC(year, 0, 1, 12));
}

function addMonths(timestamp, months) {
  const { year, month } = storeDateParts(timestamp);
  return startOfStoreDay(Date.UTC(year, month - 1 + months, 1, 12));
}

function endOfStoreDay(timestamp) {
  return startOfStoreDay(timestamp) + DAY - 1;
}

export function resolveDashboardPeriod(id = 'mes', { start, end } = {}, now = Date.now()) {
  const today = startOfStoreDay(now);
  const build = (from, label) => ({ id, start: from, end: now, label, days: Math.max(1, Math.round((now - from) / DAY)) });
  if (id === 'hoje') return build(today, 'Hoje');
  if (id === 'semana') return build(today - 6 * DAY, 'Semana');
  if (id === 'mes') return build(startOfStoreMonth(now), 'Mês');
  if (id === 'ano') return build(startOfStoreYear(now), 'Ano');
  if (id === '12m') return build(addMonths(now, -11), '12 meses');
  if (id === 'personalizado') {
    const from = startOfStoreDay(Date.parse(`${start}T12:00:00`));
    const to = endOfStoreDay(Date.parse(`${end}T12:00:00`));
    if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) throw new Error('Informe um período personalizado válido (data inicial e final).');
    return { id, start: from, end: to, label: 'Personalizado', days: Math.max(1, Math.round((to - from) / DAY)) };
  }
  return build(startOfStoreMonth(now), 'Mês');
}

export function previousDashboardPeriod(period) {
  const span = period.end - period.start;
  return { ...period, start: period.start - span - 1, end: period.start - 1, label: 'Período anterior' };
}

export function periodLabelFor(period, base) {
  const suffix = { hoje: 'de hoje', semana: 'da semana', mes: 'do mês', ano: 'do ano', '12m': 'dos últimos 12 meses', personalizado: 'do período' }[period.id] || 'do período';
  return `${base} ${suffix}`;
}

const isoDate = timestamp => {
  const { year, month, day } = storeDateParts(timestamp);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

export function readGoals(storeKey) {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(`store_dashboard_goals_${storeKey}`) || '{}');
    return { ...DEFAULT_GOALS, ...(raw && typeof raw === 'object' ? raw : {}) };
  } catch {
    return { ...DEFAULT_GOALS };
  }
}

export function saveGoals(storeKey, patch = {}) {
  const next = { ...readGoals(storeKey), ...patch };
  try { globalThis.localStorage?.setItem(`store_dashboard_goals_${storeKey}`, JSON.stringify(next)); } catch { /* opcional */ }
  return next;
}

const isConsigned = vehicle => isConsignedStock(vehicle);
const vehiclePrice = vehicle => Number(vehicle?.price ?? vehicle?.preco) || 0;
const vehicleTitle = vehicle => String(vehicle?.title || vehicle?.nome || 'Veículo');
const vehicleStatus = vehicle => vehicleLifecycleStatus(vehicle);

export function vehicleEntryTimestamp(vehicle) {
  const raw = vehicle?.entry_date || vehicle?.data_entrada || vehicle?.entrada || vehicle?.created_at || vehicle?.createdAt;
  const parsed = Date.parse(raw || '');
  return Number.isFinite(parsed) ? parsed : null;
}

export function vehicleAgeDays(vehicle, now = Date.now()) {
  return getDaysInStock(vehicle, now);
}

export function vehicleCost(vehicle, expenses = []) {
  const ledger = summarizeVehicleLedger({ vehicle, entries: expenses });
  return { acquisition: ledger.acquisition, prep: ledger.cmvPrep, total: ledger.cmvTotal, hasAcquisition: ledger.hasPurchase };
}

export function saleRecords(vehicles = [], expenses = [], { now = Date.now() } = {}) {
  return vehicles
    .filter(vehicle => vehicleStatus(vehicle) === 'vendido')
    .map(vehicle => {
      const rawSold = vehicle.soldAt || vehicle.sold_at || vehicle.sold_date || vehicle.updatedAt || vehicle.updated_at || '';
      const soldAt = parseStoreDateMs(rawSold);
      const value = Number(vehicle.sale_price ?? vehicle.sold_price ?? vehicle.price ?? vehicle.preco) || 0;
      const cost = vehicleCost(vehicle, expenses);
      return {
        id: vehicle.id,
        model: `${vehicleTitle(vehicle)}${vehicle.year ? ` ${vehicle.year}` : ''}`,
        value,
        soldAt: Number.isFinite(soldAt) ? soldAt : null,
        seller: String(vehicle.seller || vehicle.vendedor || ''),
        consigned: isConsigned(vehicle),
        ownershipType: vehicleOwnershipType(vehicle),
        margin: cost.hasAcquisition ? value - cost.total : null,
      };
    })
    .filter(sale => Number.isFinite(sale.soldAt));
}

export function stockSnapshot(vehicles = [], expenses = [], { now = Date.now(), staleDays = 60 } = {}) {
  const active = vehicles.filter(isActiveInventory);
  const own = active.filter(isOwnStock);
  const consigned = active.filter(isConsignedStock);
  const partner = active.filter(isPartnerStock);
  const ages = active.map(vehicle => vehicleAgeDays(vehicle, now));
  const known = ages.filter(age => age !== null);
  const costOf = list => list.reduce((sum, vehicle) => sum + vehicleCost(vehicle, expenses).total, 0);
  const retailOf = list => list.reduce((sum, vehicle) => sum + vehiclePrice(vehicle), 0);
  const aging = [
    { label: '0–30', count: known.filter(age => age <= 30).length },
    { label: '31–60', count: known.filter(age => age > 30 && age <= 60).length },
    { label: '61–90', count: known.filter(age => age > 60 && age <= 90).length },
    { label: '90+', count: known.filter(age => age > 90).length },
  ];
  return {
    total: active.length,
    own: own.length,
    consigned: consigned.length,
    partner: partner.length,
    ownCost: costOf(own),
    ownRetail: retailOf(own),
    consignedGmv: retailOf(consigned),
    partnerGmv: retailOf(partner),
    retail: retailOf(active),
    averageDays: known.length ? Math.round(known.reduce((sum, age) => sum + age, 0) / known.length) : 0,
    stale: known.filter(age => age > staleDays).length,
    missingEntry: ages.filter(age => age === null).length,
    missingCost: own.filter(vehicle => !vehicleCost(vehicle, expenses).hasAcquisition).length,
    aging,
  };
}

function monthBuckets(period) {
  const buckets = [];
  let cursor = startOfStoreMonth(period.start);
  const lastMonth = startOfStoreMonth(period.end);
  while (cursor <= lastMonth) {
    const next = addMonths(cursor, 1);
    const label = new Date(cursor + 12 * 60 * 60 * 1000).toLocaleDateString('pt-BR', { month: 'short', timeZone: STORE_TIME_ZONE }).replace('.', '');
    buckets.push({ label: label.charAt(0).toUpperCase() + label.slice(1), start: cursor, end: next - 1 });
    cursor = next;
  }
  return buckets;
}

function weekBuckets(period) {
  const buckets = [];
  let cursor = startOfStoreDay(period.start);
  const last = startOfStoreDay(period.end);
  while (cursor <= last) {
    const end = Math.min(cursor + 7 * DAY - 1, endOfStoreDay(period.end));
    const from = storeDateParts(cursor).day;
    const to = storeDateParts(end).day;
    buckets.push({ label: `${String(from).padStart(2, '0')}–${String(to).padStart(2, '0')}`, start: cursor, end });
    cursor = end + 1;
  }
  return buckets;
}

function dayBuckets(period) {
  const buckets = [];
  let cursor = startOfStoreDay(period.start);
  const last = startOfStoreDay(period.end);
  while (cursor <= last) {
    const label = new Date(cursor + 12 * 60 * 60 * 1000).toLocaleDateString('pt-BR', { weekday: 'short', timeZone: STORE_TIME_ZONE }).replace('.', '');
    buckets.push({ label: label.charAt(0).toUpperCase() + label.slice(1), start: cursor, end: cursor + DAY - 1 });
    cursor += DAY;
  }
  return buckets;
}

function hourBuckets(period) {
  return Array.from({ length: 8 }, (_, index) => {
    const from = startOfStoreDay(period.start) + index * 3 * 60 * 60 * 1000;
    return { label: `${String(index * 3).padStart(2, '0')}h`, start: from, end: from + 3 * 60 * 60 * 1000 - 1 };
  });
}

export function buildBuckets(period) {
  if (period.id === 'hoje') return hourBuckets(period);
  if (period.id === 'semana') return dayBuckets(period);
  if (period.id === 'mes') return weekBuckets(period);
  if (period.id === 'ano' || period.id === '12m') return monthBuckets(period);
  return period.days > 45 ? monthBuckets(period) : dayBuckets(period);
}

export function bucketize(period, sales = []) {
  const buckets = buildBuckets(period).map(bucket => ({ ...bucket, count: 0, revenue: 0, margin: 0, sales: [] }));
  sales.forEach(sale => {
    const day = startOfStoreDay(sale.soldAt);
    const bucket = buckets.find(item => day >= item.start && day <= item.end);
    if (!bucket) return;
    bucket.count += 1;
    bucket.revenue += sale.value;
    bucket.margin += Number(sale.margin) || 0;
    bucket.sales.push(sale);
  });
  return buckets;
}

export function variation(current, before) {
  if (!Number.isFinite(before) || before === 0) return null;
  return ((current - before) / before) * 100;
}

export function formatVariation(value) {
  if (value === null || !Number.isFinite(value)) return '—';
  const arrow = value > 0 ? '▲ +' : value < 0 ? '▼ ' : '— ';
  return `${arrow}${Math.abs(value).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

const ORIGIN_LABELS = {
  olx: 'OLX', simulador_financiamento: 'Simulador de Financiamento', whatsapp_site: 'WhatsApp Site',
  formulario_site: 'Formulário do Site', avaliacao_troca: 'Avaliação de Troca', instagram: 'Instagram',
  balcao: 'Balcão', indicacao: 'Indicação', site: 'Site',
};

export const originLabel = source => ORIGIN_LABELS[String(source || '').toLowerCase()] || String(source || 'Site').replaceAll('_', ' ');

export function duplicatePhones(leads = []) {
  const seen = new Map();
  leads.forEach(lead => {
    const digits = String(lead.phone || '').replace(/\D/g, '');
    if (digits.length < 10) return;
    seen.set(digits, (seen.get(digits) || 0) + 1);
  });
  return new Set([...seen.entries()].filter(([, count]) => count > 1).map(([digits]) => digits));
}

export function buildStoreMetrics({
  storeKey = 'autoelite', vehicles = [], leads = [], expenses = [], consignments = [], reminders = [], periodId = 'mes',
  custom = {}, chartMetric = 'qtd', now = Date.now(), demo = false,
} = {}) {
  const goals = readGoals(storeKey);
  const settings = readAgendaSettings(storeKey);
  const slaTarget = Number(goals.slaMinutes) || Number(settings.slaMinutes) || 15;
  const period = resolveDashboardPeriod(periodId, custom, now);
  const before = previousDashboardPeriod(period);
  const sales = saleRecords(vehicles, expenses, { now });
  const inRange = range => sales.filter(sale => sale.soldAt >= range.start && sale.soldAt <= range.end);
  const current = inRange(period);
  const previous = inRange(before);
  const revenue = current.reduce((sum, sale) => sum + sale.value, 0);
  const previousRevenue = previous.reduce((sum, sale) => sum + sale.value, 0);

  const dre = buildDreStatement({
    vehicles, expenses, params: {}, now,
    period: { id: 'custom', start: isoDate(period.start), end: isoDate(period.end) },
  });

  const stock = stockSnapshot(vehicles, expenses, { now, staleDays: goals.staleDays });
  const buckets = bucketize(period, sales);
  const slaList = slaContacts(leads, { now, targetMinutes: slaTarget });
  const slaAverage = slaList.length
    ? Math.round(slaList.reduce((sum, entry) => sum + entry.sla.minutes, 0) / slaList.length)
    : null;
  const duplicates = duplicatePhones(leads);
  const stageCount = stage => leads.filter(lead => stageOf(lead) === stage).length;
  const newLeads = leads.filter(lead => stageOf(lead) === 'novo');
  const awaiting = newLeads.filter(lead => !firstResponseAt(lead));

  const hub = readOlxHub(storeKey);
  const listings = hub?.listings || {};
  const activeVehicles = vehicles.filter(isActiveInventory);
  const notPublished = activeVehicles.filter(vehicle => !listings[String(vehicle.id)] || listings[String(vehicle.id)].status !== 'publicado').length;
  const outdated = activeVehicles.filter(vehicle => {
    const listing = listings[String(vehicle.id)];
    return listing && listing.status === 'publicado' && Number(listing.price) !== vehiclePrice(vehicle);
  }).length;

  const consignmentDue = consignments.filter(item => {
    const due = Date.parse(item.end_date || item.endDate || item.contract_end || '');
    if (!Number.isFinite(due)) return false;
    const days = dayDiff(now, due);
    return days !== null && days >= 0 && days <= 5;
  }).length;

  const todayStart = startOfStoreDay(now);
  const todayEnd = todayStart + DAY - 1;
  const visitsToday = buildAgendaItems({ leads, vehicles, reminders, consignments, expenses, settings })
    .filter(item => ['visita', 'test_drive'].includes(item.type)
      && item.at >= todayStart && item.at <= todayEnd
      && !['concluido', 'cancelado'].includes(item.status)).length;

  const events = analyticsAdapter.getEvents(storeKey);
  const site = summarizeMetrics(events, vehicles, {
    period: { start: period.start, end: period.end }, previous: { start: before.start, end: before.end },
  });

  const salesBySeller = new Map();
  for (const sale of current) {
    const key = String(sale.seller || '').trim();
    if (!key) continue;
    const item = salesBySeller.get(key) || { sales: 0, volume: 0 };
    item.sales += 1;
    item.volume += Number(sale.value) || 0;
    salesBySeller.set(key, item);
  }

  const periodLeads = leads.filter(lead => {
    const start = receivedAt(lead);
    return Number.isFinite(start) ? (start >= period.start && start <= period.end) : true;
  });

  const team = Object.values(periodLeads.reduce((acc, lead) => {
    const seller = String(lead.seller || lead.assignedTo || lead.assigned_to || '').trim();
    if (!seller) return acc;
    acc[seller] = acc[seller] || { seller, sales: 0, volume: 0, won: 0, received: 0, slaSum: 0, slaCount: 0 };
    const entry = acc[seller];
    entry.received += 1;
    if (stageOf(lead) === 'ganho') entry.won += 1;
    const first = firstResponseAt(lead);
    const start = receivedAt(lead);
    if (Number.isFinite(first) && Number.isFinite(start) && first >= start) {
      entry.slaSum += (first - start) / 60000;
      entry.slaCount += 1;
    }
    return acc;
  }, {})).map(entry => {
    const soldStats = salesBySeller.get(entry.seller) || { sales: 0, volume: 0 };
    return {
      ...entry,
      sales: soldStats.sales,
      volume: soldStats.volume,
      conversion: entry.received ? (entry.won / entry.received) * 100 : null,
      slaMinutes: entry.slaCount ? Math.round(entry.slaSum / entry.slaCount) : null,
    };
  }).sort((a, b) => b.won - a.won || b.received - a.received);

  return {
    period, previousPeriod: before, goals, settings, demo,
    sales: { current, previous, revenue, previousRevenue, variation: variation(revenue, previousRevenue), countVariation: variation(current.length, previous.length) },
    dre: {
      netRevenue: Number(dre.kpis.netRevenue) || 0,
      netResult: Number(dre.kpis.netResult) || 0,
      netResultPct: Number(dre.kpis.netResultPct) || 0,
      gross: Number(dre.kpis.grossProfit) || 0,
      grossPct: Number(dre.kpis.grossProfitPct) || 0,
      salesCount: Number(dre.kpis.salesCount) || 0,
      estimated: Boolean(dre.meta?.hasEstimates),
    },
    stock, buckets, chartMetric,
    sla: { overdue: slaList.length, averageMinutes: slaAverage, targetMinutes: slaTarget, awaiting: awaiting.length },
    leads: {
      received: leads.length, novo: stageCount('novo'), em_atendimento: stageCount('em_atendimento'),
      visita: stageCount('visita'), proposta: stageCount('proposta'), ganho: stageCount('ganho'), perdido: stageCount('perdido'),
      conversion: leads.length ? (stageCount('ganho') / leads.length) * 100 : null,
      awaiting: awaiting
        .map(lead => ({
          id: lead.id, name: lead.name, phone: formatPhoneBR(lead.phone), phoneRaw: lead.phone,
          origin: originLabel(lead.source), vehicle: lead.vehicle_title || lead.vehicleName || '',
          seller: lead.seller || lead.vendedor || '', minutes: Math.max(0, Math.round((now - receivedAt(lead)) / 60000)),
          duplicate: duplicates.has(String(lead.phone || '').replace(/\D/g, '')),
        }))
        .sort((a, b) => b.minutes - a.minutes),
    },
    olx: { notPublished, outdated, total: notPublished + outdated },
    consignmentDue,
    site: {
      pageviews: site.kpis.pageViews.total,
      adViews: site.kpis.vehicleViews.total,
      whatsapp: site.kpis.whatsapp.total,
      conversion: site.kpis.conversion.value,
      variation: site.kpis.pageViews.variation,
      mode: analyticsAdapter.mode(),
    },
    team,
    alerts: {
      sla: slaList.length,
      visitsToday,
      olx: notPublished + outdated,
      missingCost: stock.missingCost,
      consignmentDue,
    },
  };
}

const csvCell = value => {
  const raw = String(value ?? '');
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
};

const decimalPtBr = value => Number(value || 0).toFixed(2).replace('.', ',');

export function dashboardCsv(summary, { dealership = {}, storeKey = '', tier = 1, canSeeMargin = false, canSeeGross = false, now = new Date() } = {}) {
  const storeName = resolveStoreDisplayName(dealership, storeKey);
  const showNetDre = tier >= 3 && canSeeMargin;
  const showMargin = showNetDre || (tier >= 2 && canSeeGross);
  const ticket = summary.sales.current.length ? summary.sales.revenue / summary.sales.current.length : 0;

  const lines = [
    ['Painel de Controle — Planilha Estruturada', storeName],
    ['Período', summary.period.label],
    ['Data de emissão (America/Sao_Paulo)', storeDateTimeBr(now)],
    [],
    ['1. RESUMO EXECUTIVO', 'Valor', 'Detalhe / Unidade'],
    ['Vendas no período', summary.sales.current.length, 'unidades fechadas'],
    ['Faturamento no período (R$)', decimalPtBr(summary.sales.revenue), 'BRL'],
    ['Ticket médio (R$)', decimalPtBr(ticket), 'BRL'],
    ...(showNetDre ? [
      ['Receita líquida DRE (R$)', decimalPtBr(summary.dre.netRevenue), 'BRL'],
      ['Lucro bruto DRE (R$)', decimalPtBr(summary.dre.gross), 'BRL'],
      ['Resultado líquido DRE (R$)', decimalPtBr(summary.dre.netResult), 'BRL'],
      ['Capital imobilizado próprio (R$)', decimalPtBr(summary.stock.ownCost), 'BRL'],
    ] : showMargin ? [
      ['Lucro bruto (R$)', decimalPtBr(summary.dre.gross), 'BRL'],
      ['Capital imobilizado próprio (R$)', decimalPtBr(summary.stock.ownCost), 'BRL'],
    ] : []),
    ['Carros ativos em estoque', summary.stock.total, `${summary.stock.own} próprios / ${summary.stock.consigned} consignados / ${summary.stock.partner || 0} parceiros`],
    ['Valor anunciado em estoque (R$)', decimalPtBr(summary.stock.retail), 'BRL'],
    ['Tempo médio em estoque', summary.stock.averageDays, 'dias'],
    ['Veículos parados acima da meta', summary.stock.stale, `meta ${summary.goals?.staleDays || 60} dias`],
    ['Veículos sem data de entrada', summary.stock.missingEntry || 0, 'pendência'],
    ['Contatos recebidos', summary.leads.received, `meta SLA ${summary.sla.targetMinutes} min`],
    ['Contatos sem 1ª resposta', summary.leads.awaiting.length, 'aguardando'],
    [],
    showMargin
      ? ['2. EVOLUÇÃO DE VENDAS', 'Bloco / Período', 'Qtd. Vendas', 'Faturamento (R$)', 'Margem (R$)']
      : ['2. EVOLUÇÃO DE VENDAS', 'Bloco / Período', 'Qtd. Vendas', 'Faturamento (R$)'],
    ...(summary.buckets || []).map(bucket => (showMargin
      ? ['Evolução', bucket.label, bucket.count, decimalPtBr(bucket.revenue), decimalPtBr(bucket.margin)]
      : ['Evolução', bucket.label, bucket.count, decimalPtBr(bucket.revenue)])),
    [],
    showMargin
      ? ['3. VENDAS DO PERÍODO', 'Data (DD/MM/AAAA)', 'Veículo', 'Vendedor', 'Modalidade', 'Valor Vendido (R$)', 'Margem (R$)']
      : ['3. VENDAS DO PERÍODO', 'Data (DD/MM/AAAA)', 'Veículo', 'Vendedor', 'Modalidade', 'Valor Vendido (R$)'],
    ...(summary.sales.current || []).map(sale => {
      const mod = sale.consigned ? 'Consignado' : (sale.ownershipType === 'parceiro' ? 'Parceiro' : 'Próprio');
      const base = ['Venda', storeDateBr(sale.soldAt), sale.model, sale.seller || 'Não informado', mod, decimalPtBr(sale.value)];
      return showMargin ? [...base, sale.margin === null ? 'Não informado' : decimalPtBr(sale.margin)] : base;
    }),
    [],
    ['4. ESTOQUE E GIRO POR FAIXA', 'Faixa de Dias no Pátio', 'Quantidade'],
    ...(summary.stock.aging || []).map(item => ['Aging', `${item.label} dias`, item.count]),
    [],
    ['5. CONTATOS E FUNIL', 'Etapa do Funil', 'Quantidade'],
    ['Funil', 'Novos', summary.leads.novo || 0],
    ['Funil', 'Em atendimento', summary.leads.em_atendimento || 0],
    ['Funil', 'Visita / Test-drive', summary.leads.visita || 0],
    ['Funil', 'Proposta / Negociação', summary.leads.proposta || 0],
    ['Funil', 'Ganhos', summary.leads.ganho || 0],
    ['Funil', 'Perdidos', summary.leads.perdido || 0],
    ['Funil', 'Conversão geral (%)', summary.leads.conversion === null ? '—' : summary.leads.conversion.toFixed(1).replace('.', ',')]
  ];

  return lines.map(row => row.map(csvCell).join(';')).join('\n');
}

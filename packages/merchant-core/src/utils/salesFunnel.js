import { resolvePeriod } from './siteMetrics.js';
import { getDaysInStock, isActiveInventory, isConsignedStock, vehicleOwnershipType } from './vehicles.js';
import { formatVehicleDisplayName, OWNERSHIP_LABELS } from './inventoryLifecycle.js';

export const FUNNEL_STAGES = [
  { id: 'novo', label: 'Novos / Sem atendimento' },
  { id: 'em_atendimento', label: 'Em atendimento / Qualificação' },
  { id: 'visita', label: 'Visita / Test-drive agendado' },
  { id: 'proposta', label: 'Proposta / Negociação' },
  { id: 'ganho', label: 'Ganhos (Vendas fechadas)' },
];

export const LOST_REASONS = [
  { id: 'preco', label: 'Preço' },
  { id: 'credito', label: 'Crédito recusado' },
  { id: 'vendido', label: 'Veículo já vendido' },
  { id: 'sem_retorno', label: 'Sem retorno' },
  { id: 'concorrente', label: 'Comprou em outro lugar' },
  { id: 'outro', label: 'Outro' },
];

export const ORIGIN_FILTERS = [
  { id: 'todos', label: 'Todos' },
  { id: 'site', label: 'Site' },
  { id: 'olx', label: 'OLX' },
  { id: 'whatsapp', label: 'WhatsApp direto' },
  { id: 'instagram', label: 'Instagram/Meta' },
  { id: 'balcao', label: 'Balcão / Indicação' },
];

export const DEFAULT_GIRO_PARAMS = {
  slaTargetMinutes: 15,
  bands: { attention: 30, critical: 60, severe: 90 },
  reviewStepDays: 15,
  reviewMinPct: 1,
  reviewMaxPct: 2,
  capitalRateMonthlyPct: 1.5,
  commissionRatePct: 1.5,
  costRatio: 0.86,
  minMarginPct: 5,
  byCategory: {
    popular: { attention: 30, critical: 60, severe: 90 },
    medio: { attention: 35, critical: 65, severe: 95 },
    suv: { attention: 40, critical: 70, severe: 100 },
    premium: { attention: 45, critical: 75, severe: 110 },
  },
};

export function resolveFunnelPeriod(preset = '30d', custom = {}, now = Date.now()) {
  return resolvePeriod(preset, custom, now);
}

export function originOf(lead) {
  const source = String(lead?.source || '').toLowerCase();
  if (source.includes('olx')) return 'olx';
  if (source.includes('instagram') || source.includes('meta') || source.includes('facebook')) return 'instagram';
  if (source.includes('whatsapp')) return 'whatsapp';
  if (source.includes('balcao') || source.includes('indicacao') || source.includes('painel')) return 'balcao';
  if (source.includes('simulador') || source.includes('avaliacao') || source.includes('formulario') || source.includes('site') || source.includes('concierge') || source.includes('proposta') || source.includes('alerta')) return 'site';
  return 'balcao';
}

export function stageOf(lead) {
  const status = String(lead?.status || 'novo').toLowerCase();
  const stage = String(lead?.stage || '').toLowerCase();
  if (status === 'ganho') return 'ganho';
  if (status === 'perdido') return 'perdido';
  if (stage === 'visita' || stage === 'visita_agendada') return 'visita';
  if (stage === 'proposta' || stage === 'negociacao') return 'proposta';
  if (status === 'em_atendimento') return 'em_atendimento';
  return 'novo';
}

export function lostReasonOf(lead) {
  const reason = String(lead?.lostReason || lead?.lost_reason || '').toLowerCase();
  return LOST_REASONS.some(item => item.id === reason) ? reason : 'outro';
}

export function filterLeads(leads, { period, origin = 'todos', seller = 'todos', vehicleType = 'todos', vehicles = [] } = {}) {
  const typeById = new Map(vehicles.map(vehicle => [String(vehicle.id), vehicleOwnershipType(vehicle)]));
  return leads.filter(lead => {
    const at = Date.parse(lead.created_at || lead.createdAt || '');
    if (!Number.isFinite(at) || at < period.start || at > period.end) return false;
    if (origin !== 'todos' && originOf(lead) !== origin) return false;
    if (seller !== 'todos' && String(lead.assignedTo || lead.assigned_to || '') !== seller) return false;
    if (vehicleType !== 'todos') {
      const id = lead.vehicle_id ?? lead.vehicleId;
      if (id == null) return false;
      if ((typeById.get(String(id)) || 'proprio') !== vehicleType) return false;
    }
    return true;
  });
}

function pct(part, total) {
  if (!total) return null;
  return (part / total) * 100;
}

export function summarizeFunnel(leads, options = {}) {
  const filtered = filterLeads(leads, options);
  const total = filtered.length;
  const counts = new Map(FUNNEL_STAGES.map(stage => [stage.id, 0]));
  let lost = 0;
  for (const lead of filtered) {
    const stage = stageOf(lead);
    if (stage === 'perdido') lost++;
    else counts.set(stage, (counts.get(stage) || 0) + 1);
  }
  let previous = total;
  const stages = FUNNEL_STAGES.map(stage => {
    const count = counts.get(stage.id) || 0;
    const share = pct(count, total);
    const pass = pct(count, previous);
    previous = count;
    return { ...stage, count, share, pass };
  });
  const bottleneck = stages.slice(1).reduce((worst, stage) => (worst === null || (stage.pass ?? 0) < (worst.pass ?? 0) ? stage : worst), null);

  const lostByReason = LOST_REASONS.map(reason => ({
    ...reason,
    count: filtered.filter(lead => stageOf(lead) === 'perdido' && lostReasonOf(lead) === reason.id).length,
  })).map(reason => ({ ...reason, share: pct(reason.count, lost) }));

  const financing = filtered.filter(lead => String(lead.source || '').includes('simulador')).length;
  const trade = filtered.filter(lead => String(lead.source || '').includes('avaliacao')).length;

  return {
    total,
    stages,
    bottleneck: bottleneck?.id || null,
    lost: { count: lost, share: pct(lost, total), byReason: lostByReason },
    parallel: {
      financing: { count: financing, share: pct(financing, total) },
      trade: { count: trade, share: pct(trade, total) },
    },
    closed: stages.find(stage => stage.id === 'ganho')?.count || 0,
    reconciliation: { closedInFunnel: stages.find(stage => stage.id === 'ganho')?.count || 0 },
  };
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function responseTimes(leads) {
  return leads.map(lead => {
    const created = Date.parse(lead.created_at || lead.createdAt || '');
    const first = Date.parse(lead.first_response_at || lead.firstResponseAt || '');
    return Number.isFinite(created) && Number.isFinite(first) && first >= created ? (first - created) / 60000 : null;
  }).filter(value => value !== null);
}

export function slaMetrics(leads, { slaTargetMinutes = DEFAULT_GIRO_PARAMS.slaTargetMinutes } = {}) {
  const times = responseTimes(leads);
  const average = times.length ? times.reduce((sum, value) => sum + value, 0) / times.length : null;
  const med = median(times);
  const unanswered = leads.filter(lead => {
    const created = Date.parse(lead.created_at || lead.createdAt || '');
    const first = Date.parse(lead.first_response_at || lead.firstResponseAt || '');
    return Number.isFinite(created) && !(Number.isFinite(first) && first >= created);
  }).length;
  const won = leads.filter(lead => stageOf(lead) === 'ganho').length;
  const tone = average === null ? 'neutral' : average <= slaTargetMinutes ? 'good' : average <= slaTargetMinutes * 2 ? 'warn' : 'bad';
  return {
    measured: times.length > 0,
    averageMinutes: average,
    medianMinutes: med,
    targetMinutes: slaTargetMinutes,
    tone,
    unanswered,
    conversion: pct(won, leads.length),
    won,
    received: leads.length,
  };
}

export function sellerRanking(leads, { slaTargetMinutes = DEFAULT_GIRO_PARAMS.slaTargetMinutes } = {}) {
  const map = new Map();
  for (const lead of leads) {
    const name = String(lead.assignedTo || lead.assigned_to || 'Sem responsável');
    const item = map.get(name) || { name, received: 0, won: 0, times: [] };
    item.received++;
    if (stageOf(lead) === 'ganho') item.won++;
    const created = Date.parse(lead.created_at || lead.createdAt || '');
    const first = Date.parse(lead.first_response_at || lead.firstResponseAt || '');
    if (Number.isFinite(created) && Number.isFinite(first) && first >= created) item.times.push((first - created) / 60000);
    map.set(name, item);
  }
  return [...map.values()].map(item => ({
    name: item.name,
    received: item.received,
    won: item.won,
    conversion: pct(item.won, item.received),
    averageMinutes: item.times.length ? item.times.reduce((sum, value) => sum + value, 0) / item.times.length : null,
    tone: item.times.length === 0 ? 'neutral' : (item.times.reduce((sum, value) => sum + value, 0) / item.times.length) <= slaTargetMinutes ? 'good' : 'warn',
  })).sort((first, second) => second.received - first.received);
}

export function bandOf(days, bands = DEFAULT_GIRO_PARAMS.bands) {
  if (days >= bands.severe) return 'severo';
  if (days >= bands.critical) return 'critico';
  if (days >= bands.attention) return 'atencao';
  return 'ok';
}

export function categoryOf(price) {
  const value = Number(price) || 0;
  if (value >= 500000) return 'premium';
  if (value >= 250000) return 'suv';
  if (value >= 120000) return 'medio';
  return 'popular';
}

export function costPerDay(price, { capitalRateMonthlyPct = DEFAULT_GIRO_PARAMS.capitalRateMonthlyPct, costRatio = DEFAULT_GIRO_PARAMS.costRatio } = {}) {
  const cost = (Number(price) || 0) * costRatio;
  return (cost * (capitalRateMonthlyPct / 100)) / 30;
}

export function simulateDiscount(price, discountPct, { costRatio = DEFAULT_GIRO_PARAMS.costRatio, commissionRatePct = DEFAULT_GIRO_PARAMS.commissionRatePct, days = 0, capitalRateMonthlyPct = DEFAULT_GIRO_PARAMS.capitalRateMonthlyPct, minMarginPct = DEFAULT_GIRO_PARAMS.minMarginPct } = {}) {
  const current = Number(price) || 0;
  const pctValue = Math.max(0, Math.min(100, Number(discountPct) || 0));
  const next = Math.round(current * (1 - pctValue / 100) * 100) / 100;
  const cost = current * costRatio;
  const margin = next - cost;
  const marginPct = pct(margin, next);
  const commission = next * (commissionRatePct / 100);
  const carrying = costPerDay(current, { capitalRateMonthlyPct, costRatio }) * (Number(days) || 0);
  return {
    currentPrice: current,
    discountPct: pctValue,
    discountValue: current - next,
    newPrice: next,
    cost,
    margin,
    marginPct,
    commission,
    carrying,
    belowFloor: marginPct !== null && marginPct < minMarginPct,
    negative: margin < 0,
  };
}

export function staleAlerts(vehicles, options = {}) {
  const {
    params = DEFAULT_GIRO_PARAMS, olxListings = [], metrics = null, band = 'todos', now = Date.now(), staleDays
  } = options;
  const resolvedStaleDays = Number.isFinite(Number(staleDays)) && Number(staleDays) > 0 ? Number(staleDays) : null;
  const listingById = new Map(olxListings.map(item => [String(item.vehicleId ?? item.id), item]));
  const viewsById = new Map((metrics?.vehicles || []).map(item => [String(item.id), item]));
  let missingEntryCount = 0;
  const missingEntryVehicles = [];
  const allRows = [];

  for (const vehicle of (vehicles || [])) {
    if (!isActiveInventory(vehicle)) continue;
    const rawDays = getDaysInStock(vehicle, now);
    if (rawDays === null) {
      missingEntryCount += 1;
      missingEntryVehicles.push({
        id: vehicle.id,
        title: formatVehicleDisplayName(vehicle) || vehicle.title || vehicle.nome || `Veículo ${vehicle.id}`,
        plate: vehicle.plate || vehicle.placa || '',
        internalCode: vehicle.internal_code || '',
        ownershipLabel: OWNERSHIP_LABELS[vehicleOwnershipType(vehicle)] || 'Próprio'
      });
      continue;
    }
    const days = rawDays;
    const price = Number(vehicle.price ?? vehicle.preco) || 0;
    const category = categoryOf(price);
    const bands = params.byCategory?.[category] || params.bands;
    const baseBand = bandOf(days, bands);
    const aboveGoal = resolvedStaleDays !== null ? days > resolvedStaleDays : days >= bands.critical;
    const resolvedBand = baseBand === 'ok' && resolvedStaleDays !== null && days >= resolvedStaleDays ? 'atencao' : baseBand;
    const listing = listingById.get(String(vehicle.id));
    const published = Boolean(listing && ['publicado', 'sincronizando'].includes(String(listing.status)));
    const views = viewsById.get(String(vehicle.id))?.views ?? 0;
    const contacts = viewsById.get(String(vehicle.id))?.whatsapp ?? 0;
    const ownership = vehicleOwnershipType(vehicle);
    const consigned = isConsignedStock(vehicle);
    let priority = { id: 'ok', label: 'Sem alerta', tone: 'neutral' };
    if (!published || views < params.bands.attention) priority = { id: 'exposicao', label: 'Prioridade: ampliar exposição', tone: 'warn' };
    else if (views >= 100 && contacts === 0) priority = { id: 'preco', label: 'Prioridade: revisar preço ou negociação', tone: 'warn' };
    else if (days >= bands.critical || aboveGoal) priority = { id: 'revisar', label: 'Prioridade: revisar preço ou negociação', tone: 'warn' };
    const suggestedPct = Math.min(params.reviewMaxPct, params.reviewMinPct + Math.floor(Math.max(0, days - bands.attention) / Math.max(1, params.reviewStepDays)) * (params.reviewMaxPct - params.reviewMinPct));
    const simulation = simulateDiscount(price, suggestedPct, { costRatio: params.costRatio, commissionRatePct: params.commissionRatePct, days, capitalRateMonthlyPct: params.capitalRateMonthlyPct, minMarginPct: params.minMarginPct });
    allRows.push({
      id: vehicle.id,
      title: formatVehicleDisplayName(vehicle) || vehicle.title || vehicle.nome || `Veículo ${vehicle.id}`,
      plate: vehicle.plate || vehicle.placa || '',
      internalCode: vehicle.internal_code || '',
      year: vehicle.year || vehicle.ano || '',
      price,
      days,
      band: resolvedBand,
      aboveGoal,
      category,
      ownership,
      ownershipLabel: OWNERSHIP_LABELS[ownership] || 'Próprio',
      consigned,
      published,
      views,
      contacts,
      priority,
      costPerDay: costPerDay(price, params),
      simulation,
      canApplyPrice: !consigned,
    });
  }

  const rows = allRows
    .filter(item => item.band !== 'ok' || item.aboveGoal)
    .filter(item => band === 'todos' || item.band === band)
    .sort((first, second) => second.days - first.days);
  const aboveGoalRows = allRows
    .filter(item => item.aboveGoal)
    .sort((first, second) => second.days - first.days);
  const capital = rows.reduce((sum, item) => sum + item.price * params.costRatio, 0);
  const monthly = rows.reduce((sum, item) => sum + item.costPerDay * 30, 0);
  return {
    rows,
    total: rows.length,
    aboveGoalTotal: aboveGoalRows.length,
    aboveGoalRows,
    staleDays: resolvedStaleDays ?? params.bands.critical,
    missingEntryCount,
    missingEntryVehicles,
    capital,
    monthly
  };
}

export function formatBrl(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 'R$ 0,00';
  return number.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ');
}

export function formatPct(value, digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `${Number(value).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

export function formatMinutes(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return 'Ainda não medido';
  const minutes = Math.round(Number(value));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

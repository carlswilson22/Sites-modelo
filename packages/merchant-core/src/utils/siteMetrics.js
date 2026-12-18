const DAY_MS = 24 * 60 * 60 * 1000;

export const EVENT_TYPES = ['page_view', 'vehicle_view', 'whatsapp_click', 'financing_sim', 'trade_eval', 'visit_schedule', 'phone_click', 'route_click', 'share_click', 'search'];

export const INTENTION_TYPES = ['financing_sim', 'trade_eval', 'visit_schedule', 'phone_click'];

export const INTENTION_LABELS = {
  financing_sim: 'Simular financiamento',
  trade_eval: 'Avaliar carro na troca',
  visit_schedule: 'Agendar visita',
  phone_click: 'Ver telefone / Ligar',
  route_click: 'Rota / Endereço',
  share_click: 'Compartilhar anúncio',
};

export const CHANNELS = ['google', 'instagram', 'direto', 'portais', 'qrcode', 'outros'];

export const CHANNEL_LABELS = {
  google: 'Google',
  instagram: 'Instagram/Meta',
  direto: 'Direto',
  portais: 'Portais',
  qrcode: 'QR Code',
  outros: 'Outros',
};

export const PERIOD_PRESETS = [
  { id: 'hoje', label: 'Hoje' },
  { id: '7d', label: 'Últimos 7 dias' },
  { id: '30d', label: 'Últimos 30 dias' },
  { id: 'mes_atual', label: 'Mês atual' },
  { id: 'mes_anterior', label: 'Mês anterior' },
  { id: '90d', label: 'Últimos 90 dias' },
  { id: '12m', label: '12 meses' },
  { id: 'personalizado', label: 'Personalizado' },
];

export const DEFAULT_THRESHOLDS = {
  highViews: 100,
  lowViews: 20,
  lowConversionPct: 1,
  agingDays: 45,
  agingCriticalDays: 60,
  sessionWindowMinutes: 30,
};

export const DEFAULT_SETTINGS = {
  ignoreInternal: true,
  thresholds: DEFAULT_THRESHOLDS,
  retentionDays: 90,
  maxEvents: 10000,
};

function startOfDay(date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function resolvePeriod(preset = '30d', custom = {}, now = Date.now()) {
  const today = startOfDay(new Date(now));
  const end = new Date(now);
  const build = (start, label) => ({ start: start.getTime(), end: end.getTime(), label, days: Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY_MS)) });
  if (preset === 'hoje') return build(today, 'Hoje');
  if (preset === '7d') return build(new Date(today.getTime() - 6 * DAY_MS), 'Últimos 7 dias');
  if (preset === '30d') return build(new Date(today.getTime() - 29 * DAY_MS), 'Últimos 30 dias');
  if (preset === '90d') return build(new Date(today.getTime() - 89 * DAY_MS), 'Últimos 90 dias');
  if (preset === 'mes_atual') return build(new Date(today.getFullYear(), today.getMonth(), 1), 'Mês atual');
  if (preset === 'mes_anterior') {
    const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const last = new Date(today.getFullYear(), today.getMonth(), 0, 23, 59, 59, 999);
    return { start: first.getTime(), end: last.getTime(), label: 'Mês anterior', days: Math.max(1, Math.round((last.getTime() - first.getTime()) / DAY_MS)) };
  }
  if (preset === '12m') return build(new Date(today.getFullYear(), today.getMonth() - 11, 1), '12 meses');
  const start = custom.start ? new Date(`${custom.start}T00:00:00`) : new Date(today.getTime() - 29 * DAY_MS);
  const customEnd = custom.end ? new Date(`${custom.end}T23:59:59`) : end;
  return { start: start.getTime(), end: customEnd.getTime(), label: 'Personalizado', days: Math.max(1, Math.round((customEnd.getTime() - start.getTime()) / DAY_MS)) };
}

export function previousPeriod(period) {
  const span = period.end - period.start;
  return { start: period.start - span, end: period.start - 1, label: 'Período anterior', days: period.days };
}

export function normalizeChannel(value) {
  const raw = String(value || '').toLowerCase();
  if (!raw) return 'direto';
  if (raw.includes('google') || raw.includes('adwords')) return 'google';
  if (raw.includes('instagram') || raw.includes('facebook') || raw.includes('meta')) return 'instagram';
  if (raw.includes('portal') || raw.includes('olx') || raw.includes('webmotors') || raw.includes('icarros')) return 'portais';
  if (raw.includes('qr')) return 'qrcode';
  if (raw.includes('direto') || raw.includes('direct') || raw === 'none') return 'direto';
  return 'outros';
}

export function normalizeDevice(value) {
  return String(value || '').toLowerCase().includes('mobile') ? 'mobile' : 'desktop';
}

export function filterEvents(events, { period, channel = 'todos', device = 'todos', ignoreInternal = true, vehicles = [], vehicleStatus = 'todos' } = {}) {
  const statusById = new Map(vehicles.map(vehicle => [String(vehicle.id), String(vehicle.status || 'disponivel').toLowerCase()]));
  return events.filter(event => {
    if (!EVENT_TYPES.includes(event.type)) return false;
    const at = Date.parse(event.created_at);
    if (!Number.isFinite(at) || at < period.start || at > period.end) return false;
    if (ignoreInternal && event.internal) return false;
    if (channel !== 'todos' && normalizeChannel(event.channel) !== channel) return false;
    if (device !== 'todos' && normalizeDevice(event.device) !== device) return false;
    if (vehicleStatus !== 'todos') {
      if (event.vehicle_id == null) return false;
      const status = statusById.get(String(event.vehicle_id)) || 'disponivel';
      if (status !== vehicleStatus) return false;
    }
    return true;
  });
}

function pct(part, total) {
  if (!total) return null;
  return (part / total) * 100;
}

function variation(current, previous) {
  if (previous === null || previous === undefined || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

function uniqueSessions(events, windowMinutes = DEFAULT_THRESHOLDS.sessionWindowMinutes) {
  const seen = new Map();
  const windowMs = windowMinutes * 60 * 1000;
  for (const event of events) {
    const session = event.session_id || 'anon';
    const at = Date.parse(event.created_at);
    const key = `${session}:${event.vehicle_id ?? 'page'}`;
    const last = seen.get(key);
    if (last === undefined || at - last > windowMs) seen.set(key, at);
  }
  return seen.size;
}

export function summarizeMetrics(events, vehicles = [], options = {}) {
  const { period, previous, thresholds = DEFAULT_THRESHOLDS, ignoreInternal = true, channel = 'todos', device = 'todos', vehicleStatus = 'todos' } = options;
  const current = filterEvents(events, { period, channel, device, ignoreInternal, vehicles, vehicleStatus });
  const before = previous ? filterEvents(events, { period: previous, channel, device, ignoreInternal, vehicles, vehicleStatus }) : [];

  const count = (list, type) => list.filter(event => event.type === type).length;
  const vehicleWhatsapp = current.filter(event => event.type === 'whatsapp_click' && event.vehicle_id != null).length;
  const generalWhatsapp = current.filter(event => event.type === 'whatsapp_click' && event.vehicle_id == null).length;

  const pageViews = count(current, 'page_view');
  const vehicleViews = count(current, 'vehicle_view');
  const whatsappClicks = vehicleWhatsapp + generalWhatsapp;
  const intentions = INTENTION_TYPES.reduce((total, type) => total + count(current, type), 0);
  const intentionBreakdown = INTENTION_TYPES.map(type => ({ type, label: INTENTION_LABELS[type], count: count(current, type) }));
  const shareClicks = count(current, 'share_click');

  const kpis = {
    pageViews: { total: pageViews, unique: uniqueSessions(current.filter(event => event.type === 'page_view'), thresholds.sessionWindowMinutes), previous: count(before, 'page_view') },
    vehicleViews: { total: vehicleViews, unique: uniqueSessions(current.filter(event => event.type === 'vehicle_view'), thresholds.sessionWindowMinutes), previous: count(before, 'vehicle_view'), shareOfVisits: pct(vehicleViews, pageViews) },
    whatsapp: { total: whatsappClicks, vehicle: vehicleWhatsapp, general: generalWhatsapp, previous: count(before, 'whatsapp_click') },
    intentions: { total: intentions, breakdown: intentionBreakdown, share: shareClicks, previous: INTENTION_TYPES.reduce((total, type) => total + count(before, type), 0) },
    conversion: { value: pct(vehicleWhatsapp, vehicleViews), previous: pct(count(before, 'whatsapp_click') - before.filter(event => event.type === 'whatsapp_click' && event.vehicle_id == null).length, count(before, 'vehicle_view')) },
  };
  kpis.pageViews.variation = variation(kpis.pageViews.total, kpis.pageViews.previous);
  kpis.vehicleViews.variation = variation(kpis.vehicleViews.total, kpis.vehicleViews.previous);
  kpis.whatsapp.variation = variation(kpis.whatsapp.total, kpis.whatsapp.previous);
  kpis.intentions.variation = variation(kpis.intentions.total, kpis.intentions.previous);

  const funnel = [
    { id: 'pages', label: 'Acessos / Páginas', value: pageViews },
    { id: 'ads', label: 'Anúncios abertos', value: vehicleViews },
    { id: 'intent', label: 'Intenções de contato', value: whatsappClicks + intentions },
  ].map((step, index, list) => ({ ...step, share: index === 0 ? (step.value ? 100 : null) : pct(step.value, list[0].value) }));

  const monthly = period.days > 90;
  const buckets = new Map();
  for (const event of current) {
    const date = new Date(Date.parse(event.created_at));
    const key = monthly ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` : date.toISOString().slice(0, 10);
    const bucket = buckets.get(key) || { key, label: monthly ? `${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}` : `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`, views: 0, contacts: 0 };
    if (event.type === 'vehicle_view') bucket.views++;
    if (event.type === 'whatsapp_click') bucket.contacts++;
    buckets.set(key, bucket);
  }
  const trend = [...buckets.values()].sort((first, second) => first.key.localeCompare(second.key));

  const channelMap = new Map();
  for (const event of current) {
    const key = normalizeChannel(event.channel);
    const item = channelMap.get(key) || { id: key, label: CHANNEL_LABELS[key], views: 0, contacts: 0 };
    if (event.type === 'page_view') item.views++;
    if (event.type === 'whatsapp_click' || event.type === 'phone_click') item.contacts++;
    channelMap.set(key, item);
  }
  const channels = [...channelMap.values()].map(item => ({ ...item, conversion: pct(item.contacts, item.views) })).sort((first, second) => second.views - first.views);

  const mobile = current.filter(event => normalizeDevice(event.device) === 'mobile').length;
  const devices = { mobile: pct(mobile, current.length), desktop: pct(current.length - mobile, current.length), mobileCount: mobile, desktopCount: current.length - mobile };

  const vehicleMap = new Map();
  for (const event of current) {
    if (event.vehicle_id == null) continue;
    const id = String(event.vehicle_id);
    const item = vehicleMap.get(id) || { id, views: 0, sessions: new Set(), whatsapp: 0, actions: {}, channels: {} };
    if (event.type === 'vehicle_view') { item.views++; item.sessions.add(event.session_id || 'anon'); }
    if (event.type === 'whatsapp_click') item.whatsapp++;
    if (INTENTION_TYPES.includes(event.type) || event.type === 'share_click' || event.type === 'route_click') item.actions[event.type] = (item.actions[event.type] || 0) + 1;
    if (event.type === 'vehicle_view') { const key = normalizeChannel(event.channel); item.channels[key] = (item.channels[key] || 0) + 1; }
    vehicleMap.set(id, item);
  }
  const vehicleRows = [...vehicleMap.values()].map(item => {
    const vehicle = vehicles.find(entry => String(entry.id) === item.id);
    const status = String(vehicle?.status || 'disponivel').toLowerCase();
    const days = Number(vehicle?.days_in_stock ?? vehicle?.daysInStock ?? 0) || 0;
    const conversion = pct(item.whatsapp, item.views);
    const otherTotal = Object.values(item.actions).reduce((total, value) => total + value, 0);
    const topChannel = Object.entries(item.channels).sort((first, second) => second[1] - first[1])[0]?.[0] || null;
    let diagnosis = { id: 'sem_dados', label: 'Sem dados suficientes', tone: 'neutral' };
    if (item.views >= thresholds.highViews && (conversion === null || conversion < thresholds.lowConversionPct)) diagnosis = { id: 'revisar', label: 'Revisar preço / fotos', tone: 'warn' };
    else if (item.views < thresholds.lowViews && days >= thresholds.agingDays) diagnosis = { id: 'exposicao', label: 'Baixa exposição', tone: 'warn' };
    else if (conversion !== null && conversion >= thresholds.lowConversionPct && status !== 'vendido') diagnosis = { id: 'demanda', label: 'Alta demanda', tone: 'good' };
    return {
      id: item.id,
      title: vehicle?.nome || vehicle?.title || `Veículo ${item.id} (fora do estoque)`,
      plate: vehicle?.plate || vehicle?.placa || '',
      price: Number(vehicle?.price ?? vehicle?.preco ?? 0) || 0,
      status,
      consigned: String(vehicle?.ownership_type || vehicle?.tipo || '').toLowerCase().includes('consign'),
      days,
      views: item.views,
      uniqueViews: item.sessions.size,
      whatsapp: item.whatsapp,
      actions: item.actions,
      otherTotal,
      conversion,
      topChannel,
      diagnosis,
    };
  }).sort((first, second) => second.views - first.views || second.whatsapp - first.whatsapp);

  const searchMap = new Map();
  for (const event of current) {
    if (event.type !== 'search' || !event.search_term) continue;
    const term = String(event.search_term).trim().slice(0, 60);
    if (!term) continue;
    const item = searchMap.get(term) || { term, count: 0, zeroResults: 0 };
    item.count++;
    if (Number(event.results) === 0) item.zeroResults++;
    searchMap.set(term, item);
  }
  const searches = [...searchMap.values()].sort((first, second) => second.count - first.count).slice(0, 10);

  return {
    period, kpis, funnel, trend, channels, devices, vehicles: vehicleRows, searches,
    totals: { vehicleWhatsapp, generalWhatsapp, whatsappClicks, vehicleViews, pageViews, intentions },
    eventCount: current.length,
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

export function formatNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  return number.toLocaleString('pt-BR');
}

export function formatVariation(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const number = Number(value);
  return `${number > 0 ? '+' : ''}${number.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

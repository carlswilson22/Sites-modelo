import { EVENT_TYPES, DEFAULT_SETTINGS, normalizeChannel, normalizeDevice } from '../utils/siteMetrics.js';

const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_EVENTS = 10000;
const SESSION_KEY = 'merchant_analytics_session';

function storageKey(storeKey) { return `store_analytics_${storeKey}`; }
function dailyKey(storeKey) { return `store_analytics_daily_${storeKey}`; }
function settingsKey(storeKey) { return `store_analytics_settings_${storeKey}`; }

function readJson(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  const raw = localStorage.getItem(key);
  if (raw === null) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function sessionId() {
  if (typeof window === 'undefined') return 'anon';
  try {
    const existing = sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const created = `s_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    sessionStorage.setItem(SESSION_KEY, created);
    return created;
  } catch { return 'anon'; }
}

function dayKeyOf(iso) { return String(iso).slice(0, 10); }

export function aggregateDaily(events) {
  const map = new Map();
  for (const event of events) {
    const day = dayKeyOf(event.created_at);
    const key = `${day}|${event.type}|${event.vehicle_id ?? ''}|${normalizeChannel(event.channel)}|${normalizeDevice(event.device)}`;
    const item = map.get(key) || { day, type: event.type, vehicle_id: event.vehicle_id ?? null, channel: normalizeChannel(event.channel), device: normalizeDevice(event.device), count: 0 };
    item.count++;
    map.set(key, item);
  }
  return [...map.values()];
}

export const analyticsAdapter = {
  mode() {
    if (typeof window === 'undefined') return 'local';
    return window.__MERCHANT_ANALYTICS_ENDPOINT__ ? 'server' : 'local';
  },
  settings(storeKey) {
    return { ...DEFAULT_SETTINGS, ...readJson(settingsKey(storeKey), {}) };
  },
  saveSettings(storeKey, patch) {
    const next = { ...this.settings(storeKey), ...patch };
    try { localStorage.setItem(settingsKey(storeKey), JSON.stringify(next)); } catch { /* opcional */ }
    return next;
  },
  getEvents(storeKey) {
    const events = readJson(storageKey(storeKey), []);
    return Array.isArray(events) ? events.filter(event => event && typeof event === 'object') : [];
  },
  getDaily(storeKey) {
    const daily = readJson(dailyKey(storeKey), []);
    return Array.isArray(daily) ? daily : [];
  },
  quota(storeKey) {
    const settings = this.settings(storeKey);
    const total = this.getEvents(storeKey).length;
    return { used: total, max: settings.maxEvents, pct: settings.maxEvents ? (total / settings.maxEvents) * 100 : 0 };
  },
  track(storeKey, payload = {}, now = Date.now()) {
    if (typeof window === 'undefined' || !EVENT_TYPES.includes(payload.type) || !Number.isFinite(now)) return false;
    try {
      const settings = this.settings(storeKey);
      const previous = this.getEvents(storeKey).filter(event => Date.parse(event.created_at) >= now - settings.retentionDays * 24 * 60 * 60 * 1000);
      const event = {
        type: payload.type,
        created_at: new Date(now).toISOString(),
        session_id: payload.sessionId || sessionId(),
        channel: normalizeChannel(payload.channel || payload.utm_source),
        device: normalizeDevice(payload.device),
      };
      if (payload.page) event.page = String(payload.page).slice(0, 60);
      if (payload.vehicleId != null) event.vehicle_id = String(payload.vehicleId).slice(0, 80);
      if (payload.internal) event.internal = true;
      if (payload.searchTerm) event.search_term = String(payload.searchTerm).slice(0, 60);
      if (payload.results != null) event.results = Number(payload.results) || 0;
      const events = [...previous, event].slice(-settings.maxEvents);
      localStorage.setItem(storageKey(storeKey), JSON.stringify(events));
      const daily = aggregateDaily(events);
      localStorage.setItem(dailyKey(storeKey), JSON.stringify(daily));
      window.dispatchEvent(new CustomEvent(`merchant_store_update_${storeKey}`, { detail: { type: 'ANALYTICS_UPDATED', analytics: events } }));
      return true;
    } catch { return false; }
  },
  clear(storeKey) {
    try {
      localStorage.removeItem(storageKey(storeKey));
      localStorage.removeItem(dailyKey(storeKey));
      window.dispatchEvent(new CustomEvent(`merchant_store_update_${storeKey}`, { detail: { type: 'ANALYTICS_UPDATED', analytics: [] } }));
      return true;
    } catch { return false; }
  },
  exportCsv(storeKey) {
    const rows = [['data', 'tipo', 'veiculo', 'canal', 'dispositivo', 'sessao']];
    for (const event of this.getEvents(storeKey)) {
      rows.push([event.created_at, event.type, event.vehicle_id ?? '', event.channel ?? '', event.device ?? '', event.session_id ?? '']);
    }
    return rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(';')).join('\n');
  },
};

export const RETENTION_LIMITS = { RETENTION_MS, MAX_EVENTS };

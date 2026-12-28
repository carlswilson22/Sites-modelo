export const STORE_TIME_ZONE = 'America/Sao_Paulo';
const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const VEHICLE_STATUSES = ['disponivel', 'em_preparacao', 'reservado', 'vendido', 'devolvido', 'arquivado'];
export const ACTIVE_VEHICLE_STATUSES = ['disponivel', 'em_preparacao', 'reservado'];
export const INACTIVE_VEHICLE_STATUSES = ['vendido', 'devolvido', 'arquivado', 'consignacao_encerrada', 'encerrado'];
export const VEHICLE_OWNERSHIPS = ['proprio', 'consignado', 'parceiro'];

const pairs = {
  title: 'nome', version: 'versao', category: 'categoria', year: 'ano',
  transmission: 'cambio', fuel: 'combustivel', color: 'cor', doors: 'portas',
  engine: 'motor', power: 'potencia', price: 'preco', notes: 'descricao',
  features: 'opcionais', photos: 'imagens', cover_photo: 'imagemPrincipal',
};

function timeZoneOffsetMs(timestamp, timeZone = STORE_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(timestamp));
  const read = type => Number(parts.find(part => part.type === type)?.value || 0);
  const asUtc = Date.UTC(read('year'), read('month') - 1, read('day'), read('hour') % 24, read('minute'), read('second'));
  return asUtc - timestamp;
}

export function startOfStoreDayMs(timestamp, timeZone = STORE_TIME_ZONE) {
  const value = Number(timestamp);
  if (!Number.isFinite(value)) return NaN;
  const offset = timeZoneOffsetMs(value, timeZone);
  return Math.floor((value + offset) / DAY_MS) * DAY_MS - offset;
}

export function parseStoreDateMs(raw) {
  if (!raw && raw !== 0) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const text = String(raw).trim();
  if (!text) return null;
  if (ISO_DATE_RE.test(text)) {
    const [y, m, d] = text.split('-').map(Number);
    const utcCheck = new Date(Date.UTC(y, m - 1, d));
    if (!Number.isFinite(utcCheck.getTime()) || utcCheck.toISOString().slice(0, 10) !== text) return null;
    // Meio-dia em Brasília (15:00 UTC) evita desvios em horários de verão históricos
    return Date.UTC(y, m - 1, d, 15, 0, 0);
  }
  const isoSql = text.includes(' ') && !text.includes('T') ? `${text.replace(' ', 'T')}Z` : text;
  const parsed = Date.parse(isoSql);
  return Number.isFinite(parsed) ? parsed : null;
}

export function toStoreIsoDate(timestamp = Date.now(), timeZone = STORE_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(timestamp));
  const read = type => Number(parts.find(part => part.type === type)?.value || 0);
  return `${read('year')}-${String(read('month')).padStart(2, '0')}-${String(read('day')).padStart(2, '0')}`;
}

export function entryDateFromDaysAgo(days, now = Date.now()) {
  const numeric = Math.max(0, Math.round(Number(days) || 0));
  const todayAnchor = startOfStoreDayMs(now) + 12 * 60 * 60 * 1000;
  return toStoreIsoDate(todayAnchor - numeric * DAY_MS);
}

export function normalizeEntryDate(raw) {
  const text = String(raw || '').trim().slice(0, 10);
  if (!ISO_DATE_RE.test(text)) return '';
  return parseStoreDateMs(text) === null ? '' : text;
}

export function vehicleOwnershipType(vehicle) {
  const raw = String(vehicle?.ownership_type || vehicle?.tipo || 'proprio').trim().toLowerCase();
  if (raw.includes('consign')) return 'consignado';
  if (raw.includes('parceir')) return 'parceiro';
  return 'proprio';
}

export const isOwnStock = vehicle => vehicleOwnershipType(vehicle) === 'proprio';
export const isConsignedStock = vehicle => vehicleOwnershipType(vehicle) === 'consignado';
export const isPartnerStock = vehicle => vehicleOwnershipType(vehicle) === 'parceiro';

export function vehicleLifecycleStatus(vehicle) {
  const raw = String(vehicle?.lifecycle_status || vehicle?.status || 'disponivel').trim().toLowerCase();
  if (raw === 'preparacao') return 'em_preparacao';
  return raw || 'disponivel';
}

export function isActiveInventory(vehicle) {
  return !INACTIVE_VEHICLE_STATUSES.includes(vehicleLifecycleStatus(vehicle));
}

export function hasDepositReceipt(vehicle) {
  return Boolean(vehicle?.reservation_data?.has_deposit_receipt);
}

/**
 * Única função compartilhada do monorepo para calcular os dias em estoque (aging).
 * - Prioriza `entry_date` / `data_entrada` no fuso America/Sao_Paulo.
 * - Preserva `days_in_stock` explícito quando presente (ex.: registros pré-migração ou fixtures).
 * - Retorna `null` quando o veículo não possui data de entrada nem contagem válida ("Sem data").
 */
export function getDaysInStock(vehicle, now = Date.now()) {
  if (!vehicle || typeof vehicle !== 'object') return null;
  const entryIso = normalizeEntryDate(vehicle.entry_date ?? vehicle.data_entrada ?? vehicle.entrada);
  const status = vehicleLifecycleStatus(vehicle);
  const closedAt = status === 'vendido'
    ? parseStoreDateMs(vehicle.sold_at || vehicle.soldAt || vehicle.sold_date)
    : status === 'devolvido'
      ? parseStoreDateMs(vehicle.returned_at || vehicle.returnedAt)
      : status === 'arquivado'
        ? parseStoreDateMs(vehicle.archived_at || vehicle.archivedAt)
        : null;
  const refMs = Number.isFinite(closedAt) ? closedAt : now;

  if (entryIso) {
    const entryMs = parseStoreDateMs(entryIso);
    const a = startOfStoreDayMs(entryMs);
    const b = startOfStoreDayMs(refMs);
    if (Number.isFinite(a) && Number.isFinite(b)) return Math.max(0, Math.round((b - a) / DAY_MS));
  }

  const explicitDays = vehicle.days_in_stock ?? vehicle.daysInStock;
  if (explicitDays !== null && explicitDays !== undefined && explicitDays !== '') {
    const parsed = Number(explicitDays);
    if (Number.isFinite(parsed) && parsed >= 0) {
      if (parsed === 0 && vehicle.has_entry_date === false) return null;
      return Math.max(0, Math.round(parsed));
    }
  }

  const createdMs = parseStoreDateMs(vehicle.created_at || vehicle.createdAt);
  if (Number.isFinite(createdMs) && vehicle.has_entry_date !== false) {
    const a = startOfStoreDayMs(createdMs);
    const b = startOfStoreDayMs(refMs);
    if (Number.isFinite(a) && Number.isFinite(b)) return Math.max(0, Math.round((b - a) / DAY_MS));
  }

  return null;
}

export function normalizeVehicle(vehicle) {
  const result = { ...vehicle };
  for (const [panel, site] of Object.entries(pairs)) {
    const fallback = ['features', 'photos'].includes(panel) ? [] : panel === 'price' ? 0 : '';
    result[panel] = result[site] = vehicle[panel] ?? vehicle[site] ?? fallback;
  }
  result.title = result.nome = String(result.title);
  result.version = result.versao = String(result.version);
  result.year = result.ano = String(result.year ?? '');
  result.color = result.cor = String(result.color);
  result.price = result.preco = Number(result.price) || 0;
  result.km = Math.max(0, Number(result.km) || 0);
  result.photos = result.imagens = Array.isArray(result.photos) ? result.photos : [];
  result.features = result.opcionais = Array.isArray(result.features) ? result.features : [];
  result.cover_photo = result.imagemPrincipal = result.cover_photo || result.photos[0] || '/images/placeholder-carro.jpg';

  const normalizedStatus = vehicleLifecycleStatus(vehicle);
  result.lifecycle_status = normalizedStatus;
  result.status = vehicle.status ? String(vehicle.status).toLowerCase() : normalizedStatus;
  result.ownership_type = vehicleOwnershipType(vehicle);

  const entryIso = normalizeEntryDate(vehicle.entry_date ?? vehicle.data_entrada ?? vehicle.entrada);
  result.entry_date = entryIso;
  result.data_entrada = entryIso;
  result.has_entry_date = Boolean(entryIso || (vehicle.days_in_stock !== null && vehicle.days_in_stock !== undefined && vehicle.days_in_stock !== '' && vehicle.has_entry_date !== false));

  const computedDays = getDaysInStock({ ...vehicle, entry_date: entryIso, has_entry_date: result.has_entry_date });
  result.days_in_stock = computedDays !== null ? computedDays : (Number(vehicle.days_in_stock) || 0);

  result.tags = Array.isArray(result.tags) ? result.tags : [];
  result.marca = result.marca || result.brand || result.title.split(' ')[0];
  result.brand = result.marca;
  result.plate = vehicle.plate ? String(vehicle.plate).toUpperCase() : (vehicle.placa ? String(vehicle.placa).toUpperCase() : '');
  result.chassis = vehicle.chassis ? String(vehicle.chassis).toUpperCase() : (vehicle.chassi ? String(vehicle.chassi).toUpperCase() : '');
  result.renavam = vehicle.renavam ? String(vehicle.renavam).replace(/\D/g, '') : '';
  result.internal_code = vehicle.internal_code ? String(vehicle.internal_code) : (vehicle.id ? `EST-${String(vehicle.id).replace(/\D/g, '').padStart(4, '0') || vehicle.id}` : '');
  result.blindado = Boolean(vehicle.blindado ?? vehicle.armored);
  result.armored = result.blindado;
  if (vehicle.reservation_data && typeof vehicle.reservation_data === 'object') {
    result.reservation_data = {
      ...vehicle.reservation_data,
      has_deposit_receipt: Boolean(vehicle.reservation_data.has_deposit_receipt)
    };
  }
  result.is_published = ([0, false, '0'].includes(result.is_published) || !ACTIVE_VEHICLE_STATUSES.includes(normalizedStatus) || normalizedStatus === 'em_preparacao') ? 0 : 1;
  return result;
}

export function isPublishedVehicle(vehicle) {
  const status = vehicleLifecycleStatus(vehicle);
  return ![0, false, '0'].includes(vehicle.is_published) && status !== 'vendido' && status !== 'devolvido' && status !== 'arquivado' && status !== 'em_preparacao';
}

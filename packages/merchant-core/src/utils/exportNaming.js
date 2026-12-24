/**
 * packages/merchant-core/src/utils/exportNaming.js
 * Padronização central de nomeação de arquivos e cabeçalhos exportados em toda a plataforma.
 * Fuso fixo: America/Sao_Paulo.
 */

export const EXPORT_TIME_ZONE = 'America/Sao_Paulo';

const STORE_KEY_LABELS = {
  autoelite: 'Enterprise Basic',
  apexluxury: 'Enterprise Expert',
  drivenow: 'Enterprise Premium'
};

export function resolveStoreDisplayName(dealership = {}, storeKey = '') {
  const explicit = String(dealership?.nome || dealership?.name || '').trim();
  if (explicit) return explicit;
  const key = String(storeKey || '').trim().toLowerCase();
  if (STORE_KEY_LABELS[key]) return STORE_KEY_LABELS[key];
  return key || 'Loja';
}

export function slugifyExportSegment(value, fallback = 'documento') {
  const raw = String(value ?? '').trim();
  if (!raw) return fallback;
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || fallback;
}

export function storeIsoDate(now = new Date(), timeZone = EXPORT_TIME_ZONE) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return storeIsoDate(new Date(), timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const read = type => parts.find(part => part.type === type)?.value || '00';
  return `${read('year')}-${read('month')}-${read('day')}`;
}

export function storeDateTimeBr(now = new Date(), timeZone = EXPORT_TIME_ZONE) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('pt-BR', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function storeDateBr(now = new Date(), timeZone = EXPORT_TIME_ZONE) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('pt-BR', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

/**
 * Gera nomes limpos no padrão:
 * <slug-do-modelo-ou-loja>_<tipo-do-documento>[_<periodo>]_<YYYY-MM-DD>.<ext>
 */
export function buildExportFilename({
  dealership,
  storeKey = '',
  docType = 'documento',
  periodLabel = '',
  ext = 'pdf',
  now = new Date()
} = {}) {
  const storeSlug = slugifyExportSegment(resolveStoreDisplayName(dealership, storeKey), 'loja');
  const typeSlug = slugifyExportSegment(docType, 'documento');
  const periodSlug = periodLabel ? slugifyExportSegment(periodLabel, '') : '';
  const datePart = storeIsoDate(now);
  const cleanExt = String(ext || 'pdf').replace(/^\.+/, '').toLowerCase() || 'pdf';
  const segments = [storeSlug, typeSlug, ...(periodSlug ? [periodSlug] : []), datePart];
  return `${segments.join('_')}.${cleanExt}`;
}

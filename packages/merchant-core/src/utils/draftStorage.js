/**
 * packages/merchant-core/src/utils/draftStorage.js
 * Persistência segura de rascunhos de formulários no navegador, isolada por loja, formulário e registro.
 */

const PREFIX = 'store_draft';
const MAX_SERIALIZED_CHARS = 180000;
const HEAVY_OR_SENSITIVE_KEYS = new Set([
  'photos', 'cover_photo', 'frames360', 'imagens', 'imagemPrincipal', 'imagens360',
  'password', 'senha', 'currentPassword', 'newPassword', 'confirmPassword', 'token', 'cpf_raw'
]);

export function draftKeyFor(storeKey = 'default', formId = 'form', recordKey = 'novo') {
  const cleanStore = String(storeKey || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanForm = String(formId || 'form').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanRec = String(recordKey ?? 'novo').replace(/[^a-zA-Z0-9_-]/g, '_') || 'novo';
  return `${PREFIX}_${cleanStore}_${cleanForm}_${cleanRec}`;
}

export function sanitizeDraftData(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.startsWith('data:image/') || value.startsWith('data:application/pdf') || value.length > 16000) {
      return '';
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 60).map(item => sanitizeDraftData(item));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (HEAVY_OR_SENSITIVE_KEYS.has(key)) continue;
      if (key === 'receipt' && item && typeof item === 'object') {
        out.receiptMeta = { name: item.name || '', size: item.size || 0, omittedBinary: true };
        continue;
      }
      out[key] = sanitizeDraftData(item);
    }
    return out;
  }
  return value;
}

export function readFormDraft(storeKey, formId, recordKey = 'novo', storage = globalThis.localStorage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(draftKeyFor(storeKey, formId, recordKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeFormDraft(storeKey, formId, recordKey = 'novo', data, storage = globalThis.localStorage) {
  if (!storage) return { ok: false, reason: 'unavailable' };
  const key = draftKeyFor(storeKey, formId, recordKey);
  try {
    const sanitized = sanitizeDraftData(data);
    const payload = JSON.stringify({
      version: 1,
      updatedAt: new Date().toISOString(),
      data: sanitized
    });
    if (payload.length > MAX_SERIALIZED_CHARS) {
      return { ok: false, quotaExceeded: true, reason: 'too_large' };
    }
    storage.setItem(key, payload);
    return { ok: true, key };
  } catch (error) {
    const isQuota = error?.name === 'QuotaExceededError' || /quota/i.test(String(error?.message || ''));
    return { ok: false, quotaExceeded: isQuota, reason: isQuota ? 'quota' : 'error' };
  }
}

export function clearFormDraft(storeKey, formId, recordKey = 'novo', storage = globalThis.localStorage) {
  if (!storage) return;
  try {
    storage.removeItem(draftKeyFor(storeKey, formId, recordKey));
  } catch {
    // Ignora falha de acesso ao storage
  }
}

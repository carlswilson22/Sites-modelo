/** Trilha de auditoria da Central OLX: erros de publicação, quedas de sincronização e mudanças de responsável. */
export const OLX_AUDIT_LIMIT = 120;

export function auditEntry({ type, message, detail = '', at = new Date(), seq = 0 }) {
  const date = at instanceof Date ? at : new Date(at);
  const stamp = Number.isFinite(date.getTime()) ? date.toISOString() : new Date().toISOString();
  return {
    id: `audit-${Date.parse(stamp)}-${Number(seq) || 0}`,
    type: String(type || 'evento'),
    message: String(message || ''),
    detail: String(detail || ''),
    at: stamp,
  };
}

export function appendAudit(log, entry, limit = OLX_AUDIT_LIMIT) {
  const list = Array.isArray(log) ? log : [];
  return [entry, ...list].slice(0, Math.max(1, Number(limit) || OLX_AUDIT_LIMIT));
}

export function auditLog(hub) {
  return Array.isArray(hub?.auditLog) ? hub.auditLog : [];
}

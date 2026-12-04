/**
 * server/src/services/usage.js
 * Consumo de recursos com franquia (IA, consulta veicular por placa), conforme o contrato (item 3.4 e Anexo II).
 *  - Franquia mensal: padrão do pacote/módulo, podendo ser alterada pela empresa em store_settings.quotas.
 *  - Acima da franquia o recurso continua e o excedente é registrado para cobrança, ATÉ o teto mensal.
 *  - Atingido o teto (franquia + teto de excedente), o recurso é PAUSADO até o mês seguinte ou até a ampliação do teto.
 * Chaves em store_settings.quotas: `<tipo>_month` (franquia) e `<tipo>_cap` (teto de excedente, em unidades).
 */
import { getDb } from '../database/db.js';
import { addonModules, readSetting } from '../modules.js';
import { getStoreTier } from '../middlewares/tierGate.js';

// Anexo II, A: consultas veiculares básicas incluídas por pacote.
export const PACKAGE_QUOTAS = {
  1: { plate_queries_month: 50 },
  2: { plate_queries_month: 150 },
  3: { plate_queries_month: 400 }
};
// Anexo II, D: descrição de anúncios por IA, 500 gerações por mês, só para quem contrata o módulo `ai`.
export const ADDON_QUOTAS = { ai: { ai_month: 500 } };
// Item 3.4, teto padrão de excedente convertido em unidades pelos valores de referência do Anexo II:
//   consultas: R$ 100,00 / R$ 0,20 = 500 consultas; IA: 100% do mensal (R$ 29,00) / R$ 3,40 por 1.000 = 8.529 gerações.
export const DEFAULT_CAPS = { plate_queries_cap: 500, ai_cap: 8529 };

export const KIND_LABEL = { plate_queries: 'consultas veiculares', ai: 'IA (descrição de anúncios)' };

const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

/** Franquias e tetos valendo nesta instalação: padrão do pacote e dos módulos, sobrescritos pelo que a empresa gravou. */
export function effectiveQuotas() {
  const addons = addonModules();
  return {
    ...(PACKAGE_QUOTAS[getStoreTier()] || {}),
    ...Object.assign({}, ...addons.map(name => ADDON_QUOTAS[name] || {})),
    ...DEFAULT_CAPS,
    ...(readSetting('quotas', {}) || {})
  };
}

function usedThisMonth(kind, now) {
  return getDb().prepare('SELECT COALESCE(SUM(units), 0) AS used FROM usage_events WHERE kind = ? AND created_at >= ?').get(kind, monthStart(now)).used;
}

function describe(kind, total, quotas) {
  const quota = Number(quotas[`${kind}_month`] ?? 0);
  const cap = Number(quotas[`${kind}_cap`] ?? 0);
  // Tipo sem franquia nem teto configurados não tem limite (só é registrado).
  const limited = `${kind}_month` in quotas || `${kind}_cap` in quotas;
  const limit = limited ? quota + cap : Infinity;
  return {
    kind,
    label: KIND_LABEL[kind] || kind,
    used: total,
    quota,
    cap,
    overage: Math.max(0, total - quota),
    remainingBeforePause: limited ? Math.max(0, limit - total) : null,
    level: total >= limit ? 'pausado' : quota > 0 && total >= quota ? 'excedido' : quota > 0 && total >= quota * 0.8 ? 'atencao' : 'normal'
  };
}

/** Pode consumir mais uma unidade agora? Usado ANTES de chamar o fornecedor pago. */
export function checkUsage(kind, now = new Date()) {
  const item = describe(kind, usedThisMonth(kind, now), effectiveQuotas());
  return { allowed: item.level !== 'pausado', ...item };
}

export function recordUsage(kind, units = 1, userId = null, now = new Date()) {
  getDb().prepare('INSERT INTO usage_events (kind, units, created_by, created_at) VALUES (?, ?, ?, ?)')
    .run(kind, units, userId, now.toISOString());
  // Aviso de franquia (80%, excedido e pausado): assíncrono e à prova de falha, nunca atrapalha o uso.
  import('./notifications.js').then(module => module.notifyQuota(kind, now)).catch(() => {});
}

export function usageSummary(now = new Date()) {
  const quotas = effectiveQuotas();
  const rows = getDb().prepare('SELECT kind, COALESCE(SUM(units), 0) AS used FROM usage_events WHERE created_at >= ? GROUP BY kind').all(monthStart(now));
  const used = Object.fromEntries(rows.map(row => [row.kind, row.used]));
  const kinds = [...new Set([...Object.keys(used), ...Object.keys(quotas).filter(key => key.endsWith('_month')).map(key => key.replace(/_month$/, ''))])];
  return kinds.map(kind => describe(kind, used[kind] || 0, quotas));
}

export const PAUSED_MESSAGE = kind => `O teto mensal de ${KIND_LABEL[kind] || kind} foi atingido. O recurso fica pausado até o próximo mês ou até a ampliação do teto por escrito (contrato, item 3.4).`;

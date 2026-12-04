/**
 * server/src/services/fipeAdapter.js
 * Tabela FIPE MANUAL (decisão de 04/12/2026): a FIPE não é consultada em fornecedor pago.
 * O proprietário ou o gerente da loja cadastra a referência (marca, modelo, ano, valor e mês da tabela),
 * e o sistema reutiliza esse valor no cadastro por placa e no precificador. Nada de valor inventado no código.
 * Também calcula preço de compra sugerido, custos de preparação e margem.
 */
import { getDb } from '../database/db.js';

/** Chave de comparação: minúsculas, sem acento, só letras e números separados por hífen. */
export const normalizeText = value => String(value ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const fipeMatchKey = (brand, model, year) => `${normalizeText(brand)}|${normalizeText(model)}|${yearModelOf(year) || ''}`;

const currentMonth = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const monthLabel = ym => { const [y, m] = String(ym).split('-'); return MONTHS[Number(m) - 1] ? `${MONTHS[Number(m) - 1]} de ${y}` : String(ym); };

/** Ano do modelo a partir de "2023", "2022/2023" ou número. */
export const yearModelOf = year => {
  const parts = String(year ?? '').match(/\d{4}/g);
  return parts ? parseInt(parts[parts.length - 1], 10) : NaN;
};

function present(row, now = new Date()) {
  return {
    id: row.id,
    brand: row.brand,
    model: row.model,
    yearModel: row.year_model,
    fipeCode: row.fipe_code || null,
    value: row.value,
    referenceMonth: row.reference_month,
    referenceLabel: monthLabel(row.reference_month),
    source: row.source,
    // A FIPE muda todo mês: referência de mês anterior aparece como desatualizada.
    stale: row.reference_month < currentMonth(now),
    updatedAt: row.updated_at
  };
}

/**
 * Procura a referência manual. Primeiro a correspondência exata; depois o modelo cadastrado mais longo
 * que seja o começo do modelo informado (ex.: referência "Corolla Cross" serve para "Corolla Cross XRE 2.0").
 */
export function findFipeReference({ brand, model, year }, now = new Date()) {
  const yearModel = yearModelOf(year);
  if (!brand || !model || !yearModel) return null;
  const db = getDb();
  const exact = db.prepare('SELECT * FROM fipe_references WHERE match_key = ?').get(fipeMatchKey(brand, model, yearModel));
  if (exact) return present(exact, now);
  const wanted = normalizeText(model);
  const candidates = db.prepare('SELECT * FROM fipe_references WHERE year_model = ?').all(yearModel)
    .filter(row => normalizeText(row.brand) === normalizeText(brand))
    .filter(row => { const ref = normalizeText(row.model); return wanted === ref || wanted.startsWith(`${ref}-`); })
    .sort((a, b) => normalizeText(b.model).length - normalizeText(a.model).length);
  return candidates[0] ? present(candidates[0], now) : null;
}

/** Consulta usada pelo precificador (formato mantido por compatibilidade com o painel). */
export async function lookupFipe({ brand, model, year }) {
  const ref = findFipeReference({ brand, model, year });
  if (ref) {
    return { fipePrice: ref.value, code: ref.fipeCode, refMonth: ref.referenceLabel, referenceMonth: ref.referenceMonth, source: 'manual', stale: ref.stale, referenceId: ref.id };
  }
  // Sem referência cadastrada: não inventamos valor. A loja informa a referência manualmente.
  return { fipePrice: null, code: null, refMonth: null, isManualFallback: true, source: 'manual', message: 'Valor FIPE não cadastrado. Cadastre a referência na tabela FIPE da loja.' };
}

export function listFipeReferences({ brand, year } = {}, now = new Date()) {
  const rows = getDb().prepare('SELECT * FROM fipe_references ORDER BY brand, model, year_model DESC').all();
  return rows
    .filter(row => !brand || normalizeText(row.brand) === normalizeText(brand))
    .filter(row => !year || row.year_model === yearModelOf(year))
    .map(row => present(row, now));
}

/** Valida e grava (cria ou atualiza pela chave marca+modelo+ano). Retorna { errors } ou { reference, created }. */
export function saveFipeReference(input = {}, userId = null, now = new Date()) {
  const errors = [];
  const brand = String(input.brand ?? '').trim();
  const model = String(input.model ?? '').trim();
  const yearModel = yearModelOf(input.yearModel ?? input.year);
  const value = Number(input.value);
  const referenceMonth = String(input.referenceMonth ?? '').trim();
  const fipeCode = input.fipeCode ? String(input.fipeCode).trim() : null;
  if (!brand || brand.length > 80 || !normalizeText(brand)) errors.push('Informe a marca.');
  if (!model || model.length > 120 || !normalizeText(model)) errors.push('Informe o modelo.');
  if (!Number.isInteger(yearModel) || yearModel < 1950 || yearModel > now.getFullYear() + 1) errors.push('Ano do modelo inválido.');
  if (!Number.isFinite(value) || value <= 0 || value > 50_000_000) errors.push('Valor FIPE inválido.');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(referenceMonth) || referenceMonth > currentMonth(now)) errors.push('Mês de referência inválido: use AAAA-MM, sem data futura.');
  if (fipeCode && !/^\d{6}-\d$/.test(fipeCode)) errors.push('Código FIPE inválido: use o formato 000000-0.');
  if (errors.length) return { errors };

  const db = getDb();
  const key = fipeMatchKey(brand, model, yearModel);
  const existing = db.prepare('SELECT id FROM fipe_references WHERE match_key = ?').get(key);
  const value2 = Math.round(value * 100) / 100;
  if (existing) {
    db.prepare(`UPDATE fipe_references SET brand = ?, model = ?, fipe_code = ?, value = ?, reference_month = ?, updated_by = ?, updated_at = ?
      WHERE id = ?`).run(brand, model, fipeCode, value2, referenceMonth, userId, now.toISOString(), existing.id);
  } else {
    db.prepare(`INSERT INTO fipe_references (brand, model, year_model, match_key, fipe_code, value, reference_month, source, created_by, updated_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?, ?)`).run(brand, model, yearModel, key, fipeCode, value2, referenceMonth, userId, userId, now.toISOString(), now.toISOString());
  }
  const row = db.prepare('SELECT * FROM fipe_references WHERE match_key = ?').get(key);
  return { reference: present(row, now), created: !existing };
}

export function deleteFipeReference(id) {
  return getDb().prepare('DELETE FROM fipe_references WHERE id = ?').run(id).changes > 0;
}

/**
 * Cálculo de Precificação Estratégica (I6)
 * Calcula por quanto pagar e por quanto vender considerando custos e margem desejada.
 * 
 * @param {number} fipePrice Preço de tabela FIPE
 * @param {number} prepCost Gastos previstos de preparação (funilaria, mecânica, laudo, estética)
 * @param {number} targetMarginPct Margem bruta desejada da concessionária (ex: 12%)
 */
export function calculatePricing({ fipePrice, prepCost = 2000, targetMarginPct = 12 }) {
  const fipe = parseFloat(fipePrice) || 0;
  const prep = parseFloat(prepCost) || 0;
  const marginPct = (parseFloat(targetMarginPct) || 12) / 100;

  // Preço de venda sugerido (geralmente 98% a 102% da FIPE para alta liquidez)
  const suggestedSalePrice = Math.round(fipe * 1.0);

  // Margem bruta em reais
  const targetProfit = Math.round(suggestedSalePrice * marginPct);

  // Preço máximo sugerido para compra na troca / aquisição
  // Compra = Venda - Custos de Preparação - Lucro Alvo
  const maxPurchasePrice = Math.max(0, suggestedSalePrice - prep - targetProfit);

  return {
    fipePrice: fipe,
    prepCost: prep,
    targetMarginPct: Math.round(marginPct * 100),
    maxPurchasePrice,
    suggestedSalePrice,
    expectedProfit: targetProfit,
    purchaseToFipePct: Math.round((maxPurchasePrice / fipe) * 1000) / 10
  };
}

/**
 * packages/merchant-core/src/utils/fipeHistory.js
 * Histórico persistente de avaliações FIPE (localStorage por loja).
 */

import { EVALUATION_STATUSES } from './fipeEvaluation.js';

const STATUS_IDS = EVALUATION_STATUSES.map(item => item.id);

export const historyKey = storeKey => `fipe_evaluations_${storeKey}`;

function storage() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readEvaluations(storeKey) {
  const target = storage();
  if (!target) return [];
  try {
    const parsed = JSON.parse(target.getItem(historyKey(storeKey)) || '[]');
    return Array.isArray(parsed) ? parsed.filter(item => item && item.id) : [];
  } catch {
    return [];
  }
}

export function writeEvaluations(storeKey, records) {
  const target = storage();
  if (!target) return records;
  target.setItem(historyKey(storeKey), JSON.stringify(records));
  return records;
}

export function nextEvaluationCode(records = []) {
  const year = new Date().getFullYear();
  const prefix = `AV-${year}-`;
  const highest = records
    .map(item => String(item.code || ''))
    .filter(code => code.startsWith(prefix))
    .map(code => Number(code.slice(prefix.length)))
    .filter(value => Number.isFinite(value))
    .reduce((max, value) => Math.max(max, value), 0);
  return `${prefix}${String(highest + 1).padStart(4, '0')}`;
}

export function saveEvaluation(storeKey, record) {
  const records = readEvaluations(storeKey);
  const index = records.findIndex(item => item.id === record.id);
  const next = index >= 0
    ? records.map((item, position) => (position === index ? { ...item, ...record } : item))
    : [{ ...record, code: record.code || nextEvaluationCode(records) }, ...records];
  writeEvaluations(storeKey, next);
  return next;
}

export function updateEvaluationStatus(storeKey, id, status) {
  if (!STATUS_IDS.includes(status)) throw new Error('Status de avaliação inválido.');
  return writeEvaluations(storeKey, readEvaluations(storeKey).map(item => (item.id === id ? { ...item, status } : item)));
}

export function deleteEvaluation(storeKey, id) {
  return writeEvaluations(storeKey, readEvaluations(storeKey).filter(item => item.id !== id));
}

export function isExpired(record, now = new Date()) {
  if (!record?.expiresAt) return false;
  if (['aceita', 'convertida', 'recusada'].includes(record.status)) return false;
  return new Date(record.expiresAt).getTime() < now.getTime();
}

export function expireEvaluations(storeKey, now = new Date()) {
  const records = readEvaluations(storeKey);
  const next = records.map(item => (isExpired(item, now) && item.status !== 'expirada' ? { ...item, status: 'expirada' } : item));
  if (next.some((item, index) => item.status !== records[index].status)) writeEvaluations(storeKey, next);
  return next;
}

export function filterEvaluations(records, { search = '', status = 'todos' } = {}) {
  const term = String(search || '').trim().toLowerCase();
  return records.filter(item => {
    if (status !== 'todos' && item.status !== status) return false;
    if (!term) return true;
    const haystack = [item.code, item.vehicle?.description, item.vehicle?.plate, item.owner?.name, item.owner?.phone, item.appraiser]
      .filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(term);
  });
}

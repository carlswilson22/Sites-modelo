/**
 * packages/merchant-core/src/services/financeRepository.js
 * Camada de persistência do módulo financeiro, separada por store_id.
 * Local/protótipo: localStorage via storeSync. Nuvem: API da loja (quando disponível).
 * Nenhuma tela grava direto em localStorage — sempre passa por aqui.
 */
import { storeSync } from './storeSync.js';
import { apiClient } from './apiClient.js';
import { createRecordId } from '../utils/recordId.js';
import { FINANCE_CATEGORIES, PAYMENT_STATUS, parseAmount } from '../utils/financeLedger.js';

export const VEHICLE_COLLECTION = 'expenses';
export const STORE_COLLECTION = 'fixed_expenses';

const collectionFor = scope => (scope === 'store' ? STORE_COLLECTION : VEHICLE_COLLECTION);

function sanitize(record, storeKey) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('Lançamento inválido no backup.');
  const category = FINANCE_CATEGORIES[record.category] ? record.category : 'outros';
  const status = PAYMENT_STATUS.some(item => item.id === record.status) ? record.status : 'a_pagar';
  return {
    ...record,
    store_id: record.store_id || storeKey,
    category,
    status,
    amount: parseAmount(record.amount),
    id: record.id || createRecordId()
  };
}

const SERVER_CATEGORY_MAP = {
  compra: 'compra',
  aquisicao: 'compra',
  aquisicao_veiculo: 'compra',
  preparacao: 'estetica',
  pneus_vidros: 'pecas',
  laudo: 'documentacao',
  documentacao: 'documentacao',
  funilaria: 'funilaria',
  mecanica: 'mecanica',
  pecas: 'pecas',
  estetica: 'estetica'
};

function toServerExpense(record) {
  return {
    ...record,
    vehicle_id: Number(record.vehicle_id),
    category: SERVER_CATEGORY_MAP[record.category] || 'outros',
    expense_date: record.expense_date || record.competence_date
  };
}

export const financeRepository = {
  get mode() {
    return storeSync.isRemote ? 'cloud' : 'local';
  },

  isRemote() {
    return Boolean(storeSync.isRemote);
  },

  list(storeKey, scope = 'vehicle') {
    if (storeSync.isRemote) return [];
    try {
      return storeSync.getRecords(storeKey, collectionFor(scope));
    } catch {
      throw new Error('Não foi possível carregar os lançamentos salvos. Os dados existentes foram preservados.');
    }
  },

  async listVehicle(storeKey, vehicleId) {
    if (!storeSync.isRemote) {
      return this.list(storeKey, 'vehicle').filter(item => String(item.vehicle_id) === String(vehicleId));
    }
    const response = await apiClient.getVehicleFinancial(vehicleId);
    const list = Array.isArray(response?.expenses) ? response.expenses : [];
    return list.map(item => ({
      ...item,
      competence_date: item.competence_date || item.expense_date || '',
      payment_date: item.payment_date || item.expense_date || '',
      status: item.status || 'pago'
    }));
  },

  async save(storeKey, scope, record) {
    if (storeSync.isRemote) {
      const payload = toServerExpense(record);
      if (record.id) {
        await apiClient.updateVehicleExpense(record.id, payload);
        return [];
      }
      await apiClient.createVehicleExpense(payload);
      return [];
    }
    return storeSync.saveRecord(storeKey, collectionFor(scope), { ...record, store_id: storeKey });
  },

  async remove(storeKey, scope, recordId) {
    if (storeSync.isRemote) throw new Error('A remoção de lançamentos ainda não está disponível no servidor da loja.');
    return storeSync.deleteRecord(storeKey, collectionFor(scope), recordId);
  },

  subscribe(storeKey, callback) {
    if (storeSync.isRemote) return () => {};
    return storeSync.subscribe(storeKey, detail => {
      if (detail.type === 'EXPENSES_UPDATED') callback({ scope: 'vehicle', records: detail.expenses });
      if (detail.type === 'FIXED_EXPENSES_UPDATED') callback({ scope: 'store', records: detail.fixed_expenses });
    });
  },

  exportBackup(storeKey) {
    const payload = {
      store_id: storeKey,
      generated_at: new Date().toISOString(),
      schema: 'finance-backup/v1',
      vehicle_entries: this.list(storeKey, 'vehicle'),
      store_entries: this.list(storeKey, 'store')
    };
    return JSON.stringify(payload, null, 2);
  },

  importBackup(storeKey, raw) {
    let parsed;
    try {
      parsed = JSON.parse(String(raw || ''));
    } catch {
      throw new Error('O arquivo de backup não é um JSON válido.');
    }
    const vehicleEntries = Array.isArray(parsed?.vehicle_entries) ? parsed.vehicle_entries : [];
    const storeEntries = Array.isArray(parsed?.store_entries) ? parsed.store_entries : [];
    if (!vehicleEntries.length && !storeEntries.length) throw new Error('O backup não contém lançamentos para importar.');
    if (storeSync.isRemote) throw new Error('A importação de backup exige o modo local.');
    let imported = 0;
    for (const entry of vehicleEntries) {
      storeSync.saveRecord(storeKey, VEHICLE_COLLECTION, sanitize(entry, storeKey));
      imported += 1;
    }
    for (const entry of storeEntries) {
      storeSync.saveRecord(storeKey, STORE_COLLECTION, sanitize(entry, storeKey));
      imported += 1;
    }
    return imported;
  }
};

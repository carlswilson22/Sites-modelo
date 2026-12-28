/**
 * packages/merchant-core/src/services/storeSync.js
 * Camada de sincronização de dados bi-direcional e isolamento por loja (Single-Tenant).
 * 
 * Funcionalidades:
 * - Persistência reativa no LocalStorage por storeKey (ex: 'autoelite', 'drivenow', 'apexluxury')
 * - Sincronização em tempo real entre a Vitrine Pública e o Painel do Lojista via CustomEvents
 * - Suporte híbrido: opera offline/estático no GitHub Pages e conecta ao backend local quando disponível
 */

const EVENT_PREFIX = 'merchant_store_update_';
import { normalizeVehicle } from '../utils/vehicles.js';
import { findVehicleByPlate } from '../utils/plateLookup.js';
import { marketingAttribution } from '../utils/marketing.js';
import { reconcileCatalogMedia } from '../utils/catalogMedia.js';
import { createRecordId } from '../utils/recordId.js';
import { applyPriceDrop, vehiclePrice } from '../utils/priceAlerts.js';
import { isRemote } from './remote.js';
import { remoteStoreSync } from './storeSyncRemote.js';
import { demoDaysInStock, demoLeads } from '../data/demoShowcase.js';
const RECORD_COLLECTIONS = ['clients', 'contracts', 'expenses', 'reminders', 'fixed_expenses'];

function readLeadsForMutation(storeKey, fallback) {
  const raw = localStorage.getItem(`store_leads_${storeKey}`);
  if (raw === null) return fallback();
  let list;
  try { list = JSON.parse(raw); } catch {
    throw new Error('Os contatos salvos estão inválidos. Os dados anteriores foram preservados.');
  }
  if (!Array.isArray(list) || list.some(lead => !lead || typeof lead !== 'object' || Array.isArray(lead))) {
    throw new Error('Os contatos salvos estão inválidos. Os dados anteriores foram preservados.');
  }
  return list;
}

function persistLeads(storeKey, leads) {
  try { localStorage.setItem(`store_leads_${storeKey}`, JSON.stringify(leads)); } catch {
    throw new Error('Não foi possível salvar o contato neste navegador. Verifique o armazenamento e tente novamente.');
  }
  window.dispatchEvent(new CustomEvent(`${EVENT_PREFIX}${storeKey}`, { detail: { type: 'LEADS_UPDATED', leads } }));
  return leads;
}

function readVehicles(storeKey, fallbackData) {
  const raw = localStorage.getItem(`store_vehicles_${storeKey}`);
  let parsed;
  try { parsed = raw === null ? fallbackData : JSON.parse(raw); }
  catch (error) {
    throw new Error('O estoque salvo está inválido. Os dados existentes foram preservados.', { cause: error });
  }
  if (!Array.isArray(parsed) || parsed.some(vehicle => !vehicle || typeof vehicle !== 'object' || Array.isArray(vehicle))) {
    throw new Error('O estoque salvo está inválido. Os dados existentes foram preservados.');
  }
  return reconcileCatalogMedia(parsed, fallbackData).map((vehicle, index) => {
    const seed = fallbackData.find(candidate => String(candidate.id) === String(vehicle.id)
      && (candidate.title ?? candidate.nome) === (vehicle.title ?? vehicle.nome));
    const report = vehicle.laudoCautelar;
    // Remove only the old template's approval text, preserving custom reports and saved data.
    const legacyStatus = /^100% Aprovado(?: Sem Reparos| Impecável| \+ Laudo Balístico)?$/;
    const migrated = seed?.laudoCautelar?.status === 'Não informado' && report?.codigoLaudo === seed.laudoCautelar.codigoLaudo && legacyStatus.test(report?.status || '')
      ? { ...vehicle, laudoCautelar: { ...report, status: seed.laudoCautelar.status } }
      : vehicle;
    const withExample = seed?.demoComparison && !migrated.createdAt
      ? { ...migrated, demoComparison: seed.demoComparison }
      : migrated;
    return normalizeVehicle(raw === null && withExample.days_in_stock == null ? { ...withExample, days_in_stock: demoDaysInStock(index) } : withExample);
  });
}

function persistVehicles(storeKey, vehicles) {
  try {
    localStorage.setItem(`store_vehicles_${storeKey}`, JSON.stringify(vehicles));
  } catch (error) {
    throw new Error('Não foi possível salvar o estoque neste navegador. Reduza o tamanho ou a quantidade de fotos e verifique o armazenamento disponível.', { cause: error });
  }
  window.dispatchEvent(new CustomEvent(`${EVENT_PREFIX}${storeKey}`, {
    detail: { type: 'VEHICLES_UPDATED', vehicles }
  }));
  return vehicles;
}

const localStoreSync = {
  getRecords(storeKey, collection, fallback = []) {
    if (!RECORD_COLLECTIONS.includes(collection)) throw new Error('Coleção inválida.');
    if (typeof window === 'undefined') return fallback;
    const raw = localStorage.getItem(`store_${collection}_${storeKey}`);
    if (raw === null) return fallback;
    const records = JSON.parse(raw);
    if (!Array.isArray(records) || records.some(record => !record || typeof record !== 'object' || Array.isArray(record))) throw new Error('Dados locais inválidos.');
    return records;
  },

  saveRecord(storeKey, collection, record) {
    const records = this.getRecords(storeKey, collection);
    const saved = {
      ...record,
      id: record.id || createRecordId(),
      created_at: record.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const updated = [saved, ...records.filter(item => item.id !== saved.id)];
    try {
      localStorage.setItem(`store_${collection}_${storeKey}`, JSON.stringify(updated));
    } catch {
      throw new Error('Não foi possível salvar os dados neste navegador. Libere espaço no armazenamento e tente novamente.');
    }
    window.dispatchEvent(new CustomEvent(`${EVENT_PREFIX}${storeKey}`, {
      detail: { type: `${collection.toUpperCase()}_UPDATED`, [collection]: updated }
    }));
    return updated;
  },

  deleteRecord(storeKey, collection, recordId) {
    const records = this.getRecords(storeKey, collection);
    const updated = records.filter(record => record.id !== recordId);
    try {
      localStorage.setItem(`store_${collection}_${storeKey}`, JSON.stringify(updated));
    } catch {
      throw new Error('Não foi possível atualizar os dados neste navegador.');
    }
    window.dispatchEvent(new CustomEvent(`${EVENT_PREFIX}${storeKey}`, {
      detail: { type: `${collection.toUpperCase()}_UPDATED`, [collection]: updated }
    }));
    return updated;
  },
  /**
   * Obtém os veículos da loja
   */
  getVehicles(storeKey, fallbackData = []) {
    if (typeof window === 'undefined') return fallbackData.map(normalizeVehicle);
    try {
      const list = readVehicles(storeKey, fallbackData);
      if (localStorage.getItem(`store_vehicles_${storeKey}`) === null && list.length) {
        localStorage.setItem(`store_vehicles_${storeKey}`, JSON.stringify(list));
      }
      return list;
    } catch {
      return fallbackData.map(normalizeVehicle);
    }
  },

  /**
   * Salva ou atualiza um veículo no estoque da loja
   */
  saveVehicle(storeKey, vehicle, fallbackData = [], options = {}) {
    const list = readVehicles(storeKey, fallbackData);
    if (options.enforceUniquePlate && vehicle.plate && findVehicleByPlate(list, vehicle.plate, vehicle.id)) {
      throw new Error('Esta placa já está cadastrada no estoque.');
    }
    let updated;
    const exists = list.some(v => v.id === vehicle.id);
    const previous = exists ? list.find(v => v.id === vehicle.id) : null;
    if (exists) {
      updated = list.map(v => v.id === vehicle.id ? normalizeVehicle({ ...v, ...vehicle, updatedAt: new Date().toISOString() }) : v);
    } else {
      const newId = vehicle.id ?? (list.length > 0 ? Math.max(...list.map(v => Number(v.id) || 0)) + 1 : 1);
      const newVehicle = {
        ...vehicle,
        id: newId,
        createdAt: vehicle.createdAt || new Date().toISOString(),
        is_published: vehicle.is_published !== undefined ? vehicle.is_published : 1,
        days_in_stock: vehicle.days_in_stock || 1
      };
      updated = [normalizeVehicle(newVehicle), ...list];
    }

    const saved = persistVehicles(storeKey, updated);
    // Queda de preço: dispara os alertas "avise-me se o preço cair" dos clientes deste carro.
    if (previous) {
      try {
        const current = updated.find(v => v.id === vehicle.id);
        const leads = readLeadsForMutation(storeKey, () => this.getLeads(storeKey));
        const result = applyPriceDrop(leads, current, vehiclePrice(previous), vehiclePrice(current));
        if (result.triggered.length) persistLeads(storeKey, result.leads);
      } catch { /* O estoque já foi salvo; os alertas não impedem a gravação. */ }
    }
    return saved;
  },

  /**
   * Remove um veículo do estoque da loja
   */
  deleteVehicle(storeKey, vehicleId, fallbackData = []) {
    const list = readVehicles(storeKey, fallbackData);
    const updated = list.filter(v => v.id !== vehicleId);

    return persistVehicles(storeKey, updated);
  },

  /**
   * Obtém a lista de leads/contatos da loja
   */
  getLeads(storeKey) {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(`store_leads_${storeKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        // Atualiza apenas os dois exemplos originais, preservando contatos e alterações existentes.
        const legacyExamples = { 'roberto.alves@exemplo.com.br': 'Roberto Alves (Fictício)', 'mariana.costa@exemplo.com.br': 'Mariana Costa (Fictício)' };
        const upgraded = parsed.map(lead => legacyExamples[lead?.email] === lead.name
          ? { ...lead, name: lead.name.replace(' (Fictício)', '') } : lead);
        if (parsed.length === 2 && parsed.every(lead => String(lead?.name).includes('(Fictício)'))) upgraded.push(...demoLeads(storeKey));
        // SLA real: recebido_em / primeira_resposta_em são os campos oficiais; os antigos são migrados uma vez.
        const normalized = upgraded.map(lead => {
          if (!lead || typeof lead !== 'object') return lead;
          const needsReceived = !lead.recebido_em && lead.created_at;
          const needsResponse = !lead.primeira_resposta_em && lead.first_response_at;
          if (!needsReceived && !needsResponse) return lead;
          return {
            ...lead,
            ...(needsReceived ? { recebido_em: lead.created_at } : {}),
            ...(needsResponse ? { primeira_resposta_em: lead.first_response_at } : {})
          };
        });
        if (normalized.length !== parsed.length || normalized.some((lead, index) => lead !== parsed[index])) {
          localStorage.setItem(`store_leads_${storeKey}`, JSON.stringify(normalized));
        }
        return normalized;
      }

      // Seed inicial de demonstração fictício
      const initialLeads = [
        {
          id: 1,
          name: 'Roberto Alves',
          phone: '(11) 98888-0001',
          email: 'roberto.alves@exemplo.com.br',
          vehicleName: 'Chevrolet Tracker 1.2 Turbo',
          vehicleId: 1,
          message: 'Gostaria de saber se aceitam seminovo na troca e qual o valor da entrada mínima.',
          source: 'formulario_site',
          status: 'novo',
          temperature: 'quente',
          created_at: new Date(Date.now() - 3600000 * 2).toISOString(),
          assignedTo: 'Carlos Silva (Proprietário)'
        },
        {
          id: 2,
          name: 'Mariana Costa',
          phone: '(11) 97777-0002',
          email: 'mariana.costa@exemplo.com.br',
          vehicleName: 'Toyota Corolla Cross',
          vehicleId: 2,
          message: 'Tenho interesse no financiamento com entrada de 30% em 36 vezes.',
          source: 'simulador_financiamento',
          status: 'em_atendimento',
          temperature: 'morno',
          recebido_em: '2026-12-15T10:20:00-03:00',
          created_at: '2026-12-15T10:20:00-03:00',
          assignedTo: 'Marcos Oliveira (Atendente)'
        }
      ];

      const seeded = [...initialLeads, ...demoLeads(storeKey)];
      localStorage.setItem(`store_leads_${storeKey}`, JSON.stringify(seeded));
      return seeded;
    } catch {
      return [];
    }
  },

  /**
   * Registra um novo lead (capturado do site público ou criado no painel)
   */
  addLead(storeKey, lead) {
    const list = readLeadsForMutation(storeKey, () => this.getLeads(storeKey));
    const newLead = {
      ...marketingAttribution(),
      ...lead,
      vehicle_id: lead.vehicle_id ?? lead.vehicleId,
      vehicle_title: lead.vehicle_title ?? lead.vehicleName,
      id: createRecordId(),
      status: lead.status || 'novo',
      temperature: lead.temperature || 'quente',
      recebido_em: lead.recebido_em || new Date().toISOString(),
      created_at: new Date().toISOString()
    };
    const updated = [newLead, ...list];

    return persistLeads(storeKey, updated);
  },

  /**
   * Atualiza status ou dados de um lead
   */
  updateLead(storeKey, leadId, updates) {
    const list = readLeadsForMutation(storeKey, () => this.getLeads(storeKey));
    if (!list.some(lead => lead.id === leadId)) throw new Error('Este contato não está mais disponível. Atualize a lista.');
    const updated = list.map(l => l.id === leadId ? { ...l, ...updates, updatedAt: new Date().toISOString() } : l);

    return persistLeads(storeKey, updated);
  },

  deleteLead(storeKey, leadId) {
    const list = readLeadsForMutation(storeKey, () => this.getLeads(storeKey));
    if (!list.some(lead => lead.id === leadId)) throw new Error('Este contato não está mais disponível. Atualize a lista.');
    return persistLeads(storeKey, list.filter(lead => lead.id !== leadId));
  },

  /**
   * Subscrição reativa para escutar mudanças no estoque ou leads
   */
  subscribe(storeKey, callback) {
    if (typeof window === 'undefined') return () => {};
    const handler = (event) => {
      if (event.detail) callback(event.detail);
    };
    window.addEventListener(`${EVENT_PREFIX}${storeKey}`, handler);
    const storageHandler = (event) => {
      if (event.storageArea && event.storageArea !== window.localStorage) return;
      const collections = ['vehicles', 'leads', ...RECORD_COLLECTIONS, 'analytics'];
      const collection = collections.find(name => event.key === `store_${name}_${storeKey}`);
      if (event.key !== null && !collection) return;
      try {
        const data = event.newValue === null ? [] : JSON.parse(event.newValue);
        if (!Array.isArray(data)) return;
        for (const name of event.key === null ? collections : [collection]) {
          callback({ type: `${name.toUpperCase()}_UPDATED`, [name]: name === 'vehicles' ? data.map(normalizeVehicle) : data });
        }
      } catch {
        // Ignora dados externos inválidos e preserva o estado atual.
      }
    };
    window.addEventListener('storage', storageHandler);
    return () => {
      window.removeEventListener(`${EVENT_PREFIX}${storeKey}`, handler);
      window.removeEventListener('storage', storageHandler);
    };
  }
};

// Demonstração: dados no navegador (localStorage). Modo real: dados no servidor da loja.
export const storeSync = isRemote ? remoteStoreSync : localStoreSync;

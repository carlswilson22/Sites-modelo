import { isDemoMode, createDemoAccount } from './demoConfig';
import { loginDemoCustomer, registerDemoCustomer } from './demoCustomerAccounts.js';
import { API_BASE_URL, apiFetch, isRemote } from './remote.js';
import {
  deleteDemoStoreMedia,
  getDemoStoreBilling,
  getDemoStoreProfile,
  saveDemoStoreProfile,
  updateDemoStoreMedia,
  uploadDemoStoreMedia
} from '../utils/storeProfile.js';
import {
  changeDemoOwnPassword,
  createDemoAccessUser,
  getDemoAccessOverview,
  listDemoAccessLogs,
  listDemoAccessSessions,
  listDemoAccessUsers,
  resetDemoAccessUserPassword,
  revokeDemoAccessSession,
  revokeOtherDemoAccessSessions,
  updateDemoAccessUser
} from '../utils/accessControl.js';
import {
  cancelDemoContract,
  generateDemoContract,
  getDemoContractDetail,
  getDemoContractPrefill,
  listDemoContracts
} from '../utils/contractDemoStore.js';
import { buildConsignmentStoreSummary } from '../utils/consignments.js';
import { demoSalesFunnel } from '../utils/dashboardMetrics.js';
/**
 * packages/merchant-core/src/services/apiClient.js
 * Adaptador de dados híbrido:
 * - Em desenvolvimento/produção com servidor: Consome a API HTTP nativa.
 * - Em demonstração estática (GitHub Pages): Opera com repositório seguro em memória/LocalStorage.
 */

async function optionalApi(...args) {
  if (isDemoMode) return null;
  try {
    const response = await fetch(...args);
    if (response.ok) return await response.json();
  } catch {}
  return null;
}

async function toolApi(path, options, sample) {
  if (isDemoMode) return sample();
  const response = await fetch(`${API_BASE_URL}${path}`, { credentials: 'include', ...options });
  if (!response.ok) throw new Error('Não foi possível concluir a operação. Tente novamente.');
  return response.json();
}
const jsonPost = payload => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
const loadSamples = async () => (await import('./demoTools.js')).demoTools;

export const apiClient = {
  /**
   * Consulta de veículo por placa (hook Senatran/Serpro).
   * Sem credencial autorizada o servidor responde `nao_configurado`; a tela preenche à mão.
   */
  async lookupVehicleByPlate(plate) {
    const normalized = String(plate ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (isDemoMode) {
      return { status: 'nao_configurado', plate: normalized, provider: 'senatran', message: 'Consulta oficial (Senatran/Serpro) aguardando autorização (TAAD) e contrato. Preencha os dados manualmente.' };
    }
    try {
      const response = await fetch(`${API_BASE_URL}/vehicles/lookup?plate=${encodeURIComponent(normalized)}`, { credentials: 'include' });
      const payload = await response.json().catch(() => null);
      if (payload && payload.status) return payload;
      return { status: 'erro', plate: normalized, message: 'Não foi possível consultar a placa agora.' };
    } catch {
      return { status: 'erro', plate: normalized, message: 'Não foi possível consultar a placa agora.' };
    }
  },
  /**
   * Scanner de avarias (IA de visão no servidor da loja). Na demonstração estática não há servidor nem IA:
   * responde 'demonstracao' e a tela explica, sem inventar resultado.
   */
  async inspectVehiclePhotos(photos, vehicle = {}) {
    if (!isRemote) return { status: 'demonstracao', message: 'O scanner de avarias usa a IA no servidor da loja. Nesta demonstração no navegador não há servidor conectado.' };
    let response;
    try {
      response = await fetch(`${API_BASE_URL}/ai/photo-inspection`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photos, vehicle }) });
    } catch {
      return { status: 'erro', message: 'Sem conexão com o servidor da loja. Verifique a internet e tente de novo.' };
    }
    let data = null;
    try { data = await response.json(); } catch { data = null; }
    if (response.status === 404) return { status: 'nao_contratado', message: 'O scanner de avarias faz parte do módulo de IA, que não está contratado nesta loja.' };
    if (data?.status) return { ...data, message: data.message || data.error };
    return { status: 'erro', message: data?.error || 'Não foi possível analisar as fotos agora.' };
  },
  async getSummary(tier = 1) {
    if (isRemote) return apiFetch('/dashboard/summary');
    const result = await optionalApi(`${API_BASE_URL}/dashboard/summary`, { credentials: 'include' });
    if (result !== null) return result;

    return {
      tier,
      indicators: {
        inStock: 12,
        monthlySales: 4,
        staleVehicles: 2,
        newLeads: 5
      },
      pendingActions: [
        { id: 101, name: 'Roberto Alves', phone: '(11) 98888-0001', source: 'site_formulario', temperature: 'quente', created_at: new Date().toISOString() },
        { id: 102, name: 'Mariana Costa', phone: '(11) 97777-0002', source: 'site_whatsapp', temperature: 'morno', created_at: new Date().toISOString() }
      ]
    };
  },

  async login(email, password, storeKey = 'default') {
    if (isDemoMode) {
      try { return { user: createDemoAccount(email, password) }; }
      catch { return { user: await loginDemoCustomer(storeKey, email, password) }; }
    }
    // Modo real: tenta a equipe da loja e, se o servidor disser que as credenciais não são de equipe, o cliente do site.
    try {
      return await apiFetch('/auth/login', { method: 'POST', body: { email, password } });
    } catch (error) {
      if (error.status !== 401) throw error;
      try {
        const result = await apiFetch('/customers/login', { method: 'POST', body: { email, password } });
        return { user: { ...result.customer, role: 'cliente' } };
      } catch (second) {
        throw second.status === 401 ? new Error('E-mail ou senha inválidos.') : second;
      }
    }
  },
  async registerCustomer(details, storeKey) {
    if (isDemoMode) return { user: await registerDemoCustomer(storeKey, details) };
    if (details.password !== details.confirmPassword) throw new Error('A confirmação não é igual à senha.');
    const result = await apiFetch('/customers/register', { method: 'POST', body: { name: details.name, email: String(details.email).trim().toLowerCase(), password: details.password, phone: details.phone || undefined, consent: details.consent === true } });
    return { user: { ...result.customer, role: 'cliente' } };
  },
  async getSession() {
    if (isDemoMode) return null;
    try { return (await apiFetch('/auth/me')).user; }
    catch (error) {
      if (error.status !== 401) throw error;
      try {
        const result = await apiFetch('/customers/me');
        return result.customer ? { ...result.customer, role: 'cliente' } : null;
      } catch { return null; }
    }
  },
  async logout() {
    if (isDemoMode) return;
    await Promise.allSettled([apiFetch('/auth/logout', { method: 'POST' }), apiFetch('/customers/logout', { method: 'POST' })]);
  },
  async changePassword(currentPassword, newPassword, confirmPassword, revokeOtherSessions = true, storeKey = 'default', actor = null) {
    if (isDemoMode) {
      return changeDemoOwnPassword(storeKey, actor, { currentPassword, newPassword, confirmPassword, revokeOtherSessions });
    }
    return apiFetch('/auth/change-password', {
      method: 'POST',
      body: {
        current_password: currentPassword,
        new_password: newPassword,
        ...(confirmPassword !== undefined ? { confirm_password: confirmPassword } : {}),
        revoke_other_sessions: revokeOtherSessions
      }
    });
  },
  async recoverPassword(email) {
    if (isDemoMode) return { message: 'Na demonstração não há envio de e-mail.' };
    return apiFetch('/auth/recover', { method: 'POST', body: { email } });
  },
  async resetPassword(token, password) {
    if (isDemoMode) throw new Error('A redefinição de senha não existe na demonstração.');
    return apiFetch('/auth/reset', { method: 'POST', body: { token, password } });
  },

  async getClients() {
    return apiFetch('/clients');
  },
  async createClient(payload) {
    return apiFetch('/clients', { method: 'POST', body: payload });
  },
  async getVehicleFinancial(vehicleId) {
    return apiFetch(`/financial/vehicles/${encodeURIComponent(vehicleId)}`);
  },
  async createVehicleExpense(payload) {
    return apiFetch('/financial/expenses', { method: 'POST', body: payload });
  },
  async updateVehicleExpense(id, payload) {
    return apiFetch(`/financial/expenses/${encodeURIComponent(id)}`, { method: 'PUT', body: payload });
  },

  // E6: Registro de Contato (Leads do site)
  async captureLead(leadData) {
    if (isRemote) return apiFetch('/leads', { method: 'POST', body: leadData });
    try {
      const res = await fetch(`${API_BASE_URL}/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(leadData)
      });
      if (res.ok) return await res.json();
    } catch {
      // Fallback para persistência em LocalStorage no GitHub Pages
    }

    try {
      const stored = JSON.parse(localStorage.getItem('merchant_leads') || '[]');
      const newLead = {
        id: Date.now(),
        ...leadData,
        status: 'novo',
        temperature: 'quente',
        created_at: new Date().toISOString()
      };
      stored.unshift(newLead);
      localStorage.setItem('merchant_leads', JSON.stringify(stored));
      return { success: true, lead: newLead };
    } catch {
      return { success: true };
    }
  },

  // ==========================================
  // NÍVEL 3 (A1 a A8)
  // ==========================================

  async transitionVehicle(id, payload) {
    if (isRemote) return apiFetch(`/vehicles/${id}/transition`, jsonPost(payload));
    return { ok: true };
  },

  getInventoryExportUrl() {
    return `${API_BASE_URL}/vehicles/export`;
  },

  // A1: Consignações
  async getConsignments(storeKey, vehicles = []) {
    return toolApi('/tier3/consignments', {}, async () => (await loadSamples()).consignments(storeKey, vehicles));
  },

  async getConsignmentPrefill(storeKey, dealership) {
    if (isDemoMode) return { store: buildConsignmentStoreSummary(getDemoStoreProfile(storeKey, dealership)) };
    return apiFetch('/tier3/consignments/prefill');
  },

  async saveConsignment(data, storeKey, vehicles = [], dealership = {}) {
    if (isDemoMode) return (await loadSamples()).saveConsignment(storeKey, data, vehicles, undefined, dealership);
    return apiFetch('/tier3/consignments', { method: 'POST', body: data });
  },

  async getConsignmentAlerts(storeKey, vehicles = []) {
    return toolApi('/tier3/consignments/alerts', {}, async () => {
      const list = (await loadSamples()).consignments(storeKey, vehicles);
      return { uncontractedVehicles: [], expiringConsignments: list.filter(item => item.expiry.isExpired || item.expiry.daysRemaining <= 7) };
    });
  },

  // A2: Contratos Avançados
  async createAdvancedContract(data, storeKey, vehicles = [], dealership = {}) {
    return toolApi('/tier3/contracts/advanced', jsonPost(data), async () => (await loadSamples()).createContract(storeKey, data, vehicles, dealership));
  },

  // A3: Financeiro Completo & DRE
  async getFullFinancial({ storeKey = 'autoelite', vehicles = [], storeName = 'Loja' } = {}) {
    if (isRemote) return apiFetch('/tier3/financial/full');
    const result = await optionalApi(`${API_BASE_URL}/tier3/financial/full`, { credentials: 'include' });
    if (result !== null) return result;

    // Demonstração: DRE calculado com o estoque, as vendas e os gastos registrados neste navegador.
    const { computeFullFinancial } = await import('../utils/fullFinancial.js');
    const { demoSales } = await import('../data/demoShowcase.js');
    const { storeSync } = await import('./storeSync.js');
    let expenses = [];
    try { expenses = storeSync.getRecords(storeKey, 'expenses'); } catch { expenses = []; }
    // Percentual de comissão e custo de exemplo vêm dos parâmetros da loja, nunca do código.
    let params = null;
    try { params = JSON.parse(localStorage.getItem(`dre_params_${storeKey}`) || 'null'); } catch { params = null; }
    const rawRate = params?.commissionPolicy?.ratePercent;
    const commissionRatePercent = rawRate === '' || rawRate === null || rawRate === undefined ? null : Number(String(rawRate).replace(',', '.'));
    const demoEnabled = Boolean(params?.demo);
    const sampleCostRatio = demoEnabled ? Number(String(params?.demoCostRatio ?? '').replace(',', '.')) || null : null;
    return computeFullFinancial({
      vehicles, expenses, commissionRatePercent, storeName,
      sampleSales: demoEnabled ? demoSales(storeKey).map((sale, index) => ({ ...sale, seller: ['Lucas Lima', 'Renata Souza'][index % 2] })) : [],
      sampleCostRatio
    });
  },

  // A4: Precificador Completo
  async calculateMarketPricing(payload) {
    return toolApi('/tier3/market-pricing', jsonPost(payload), async () => (await import('../utils/marketPricing.js')).calculateMarketPricing(payload));
  },

  // A5: Funil de Vendas & Giro
  async getSalesFunnel(vehicles = [], leads = []) {
    if (isDemoMode) return demoSalesFunnel(vehicles, leads);
    return apiFetch('/tier3/funnel');
  },

  // A6 & A7: Stories e Instagram
  async getInstagramStatus(storeKey) {
    return toolApi('/tier3/instagram/status', {}, async () => (await loadSamples()).instagramStatus(storeKey));
  },

  async publishInstagramStory(payload, storeKey) {
    return toolApi('/tier3/instagram/queue', jsonPost(payload), async () => (await loadSamples()).publish(storeKey, payload));
  },

  async getInstagramHistory(storeKey) {
    return toolApi('/tier3/instagram/history', {}, async () => (await loadSamples()).history(storeKey));
  },

  // A8: Auditoria & LGPD
  async getAuditLogs(storeKey) {
    return toolApi('/tier3/audit', {}, async () => (await loadSamples()).audit(storeKey));
  },

  async exportLgpdData(clientId, storeKey) {
    return toolApi('/tier3/lgpd/export/' + encodeURIComponent(clientId), {}, async () => (await loadSamples()).exportClient(storeKey, clientId));
  },

  async anonymizeLgpd(clientId, storeKey) {
    return toolApi('/tier3/lgpd/anonymize/' + encodeURIComponent(clientId), { method: 'POST' }, async () => (await loadSamples()).anonymize(storeKey, clientId));
  },

  // Módulo Core: Aba Loja
  async getStoreProfile(storeKey, dealership) {
    if (isDemoMode) return getDemoStoreProfile(storeKey, dealership);
    return apiFetch('/store/profile');
  },

  async updateStoreProfile(storeKey, payload, dealership) {
    if (isDemoMode) return saveDemoStoreProfile(storeKey, payload, dealership);
    return apiFetch('/store/profile', { method: 'PUT', body: payload });
  },

  async uploadStoreMedia(storeKey, payload, dealership) {
    if (isDemoMode) return uploadDemoStoreMedia(storeKey, payload, dealership);
    return apiFetch('/store/media', { method: 'POST', body: payload });
  },

  async updateStoreMedia(storeKey, mediaId, payload, dealership) {
    if (isDemoMode) return updateDemoStoreMedia(storeKey, mediaId, payload, dealership);
    return apiFetch(`/store/media/${encodeURIComponent(mediaId)}`, { method: 'PATCH', body: payload });
  },

  async deleteStoreMedia(storeKey, mediaId, dealership) {
    if (isDemoMode) return deleteDemoStoreMedia(storeKey, mediaId, dealership);
    return apiFetch(`/store/media/${encodeURIComponent(mediaId)}`, { method: 'DELETE' });
  },

  async getStoreBilling(tier = 1) {
    if (isDemoMode) return getDemoStoreBilling(tier);
    return apiFetch('/store/billing');
  },

  // Módulo Core: Aba Acessos
  async getAccessOverview(storeKey, actor) {
    if (isDemoMode) return getDemoAccessOverview(storeKey, actor);
    return apiFetch('/access/overview');
  },

  async getAccessUsers(storeKey, actor, filters = {}) {
    if (isDemoMode) return listDemoAccessUsers(storeKey, actor, filters);
    const params = new URLSearchParams();
    if (filters.search) params.set('search', filters.search);
    if (filters.role) params.set('role', filters.role);
    if (filters.status) params.set('status', filters.status);
    const qs = params.toString();
    return apiFetch(`/access/users${qs ? `?${qs}` : ''}`);
  },

  async createAccessUser(storeKey, actor, payload) {
    if (isDemoMode) return createDemoAccessUser(storeKey, actor, payload);
    return apiFetch('/access/users', { method: 'POST', body: payload });
  },

  async updateAccessUser(storeKey, actor, userId, payload) {
    if (isDemoMode) return updateDemoAccessUser(storeKey, actor, userId, payload);
    return apiFetch(`/access/users/${encodeURIComponent(userId)}`, { method: 'PATCH', body: payload });
  },

  async resetAccessUserPassword(storeKey, actor, userId) {
    if (isDemoMode) return resetDemoAccessUserPassword(storeKey, actor, userId);
    return apiFetch(`/access/users/${encodeURIComponent(userId)}/reset-password`, { method: 'POST', body: {} });
  },

  async getAccessSessions(storeKey, actor) {
    if (isDemoMode) return listDemoAccessSessions(storeKey, actor);
    return apiFetch('/access/sessions');
  },

  async revokeAccessSession(storeKey, actor, sessionId) {
    if (isDemoMode) return revokeDemoAccessSession(storeKey, actor, sessionId);
    return apiFetch(`/access/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
  },

  async revokeOtherAccessSessions(storeKey, actor) {
    if (isDemoMode) return revokeOtherDemoAccessSessions(storeKey, actor);
    return apiFetch('/access/sessions/revoke-others', { method: 'POST', body: {} });
  },

  async getAccessLogs(storeKey, actor, filters = {}) {
    if (isDemoMode) return listDemoAccessLogs(storeKey, actor, filters);
    const params = new URLSearchParams();
    if (filters.page) params.set('page', String(filters.page));
    if (filters.limit) params.set('limit', String(filters.limit));
    if (filters.action) params.set('action', filters.action);
    if (filters.userId) params.set('userId', String(filters.userId));
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    const qs = params.toString();
    return apiFetch(`/access/logs${qs ? `?${qs}` : ''}`);
  },

  // Módulo Core: Contratos reestruturados (Recibo de Sinal, Vistoria Simples e Compra e Venda)
  async getContractPrefill(storeKey, dealership) {
    if (isDemoMode) return getDemoContractPrefill(storeKey, dealership);
    return apiFetch('/contracts/prefill');
  },

  async getContracts(storeKey, actorRole, filters = {}) {
    if (isDemoMode) return listDemoContracts(storeKey, actorRole, filters);
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.type && filters.type !== 'todos') params.set('type', filters.type);
    if (filters.status && filters.status !== 'todos') params.set('status', filters.status);
    const qs = params.toString();
    return apiFetch(`/contracts${qs ? `?${qs}` : ''}`);
  },

  async getContractDetail(storeKey, actorRole, contractId) {
    if (isDemoMode) return getDemoContractDetail(storeKey, actorRole, contractId);
    return apiFetch(`/contracts/${encodeURIComponent(contractId)}`);
  },

  async generateContract({ storeKey, actorRole, actorName, dealership, payload, defaultVehicles }) {
    if (isDemoMode) {
      return generateDemoContract(storeKey, { actorRole, actorName, dealership, payload, defaultVehicles });
    }
    return apiFetch('/contracts/generate', { method: 'POST', body: payload });
  },

  async cancelContract(storeKey, actorRole, contractId, reason) {
    if (isDemoMode) return cancelDemoContract(storeKey, actorRole, contractId, reason);
    return apiFetch(`/contracts/${encodeURIComponent(contractId)}/cancel`, { method: 'POST', body: { reason } });
  }
};

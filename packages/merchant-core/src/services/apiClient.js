import { isDemoMode, createDemoAccount } from './demoConfig';
import { loginDemoCustomer, registerDemoCustomer } from './demoCustomerAccounts.js';
import { API_BASE_URL, apiFetch, isRemote } from './remote.js';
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
  async changePassword(currentPassword, newPassword) {
    if (isDemoMode) throw new Error('A troca de senha não existe na demonstração.');
    return apiFetch('/auth/change-password', { method: 'POST', body: { current_password: currentPassword, new_password: newPassword } });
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

  // A1: Consignações
  async getConsignments(storeKey, vehicles = []) {
    return toolApi('/tier3/consignments', {}, async () => (await loadSamples()).consignments(storeKey, vehicles));
  },

  async saveConsignment(data, storeKey, vehicles = []) {
    return toolApi('/tier3/consignments', jsonPost(data), async () => (await loadSamples()).saveConsignment(storeKey, data, vehicles));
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
  async getFullFinancial() {
    if (isRemote) return apiFetch('/tier3/financial/full');
    const result = await optionalApi(`${API_BASE_URL}/tier3/financial/full`, { credentials: 'include' });
    if (result !== null) return result;

    return {
      ownStock: { count: 8, total_retail_value: 820000, total_invested: 645000 },
      consignedStock: { count: 4, total_retail_value: 390000 },
      salesMetrics: { totalSoldCars: 6, totalSalesRevenue: 580000, totalRealizedProfit: 78500 },
      demo: true,
      period: 'ultimos_12_meses',
      commissionRatePercent: 1.5,
      commissionConfigured: true,
      warnings: [],
      sellersCommissions: [
        { sellerId: 3, name: 'Lucas Lima (Atendente)', email: 'atendente@lojaexemplo.com.br', salesCount: 4, totalSold: 390000, commissionAmount: 5850 }
      ],
      bankReport: {
        storeName: 'Loja de exemplo',
        generatedAt: new Date().toISOString(),
        activeInventoryCount: 12,
        activeInventoryValue: 1210000,
        ownStockInvestedCapital: 645000,
        last12MonthsGrossRevenue: 580000,
        last12MonthsNetProfit: 78500
      }
    };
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
  }
};

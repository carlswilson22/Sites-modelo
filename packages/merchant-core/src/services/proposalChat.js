import { storeSync } from './storeSync.js';
import { createRecordId } from '../utils/recordId.js';

// A demonstração compartilha conversas apenas entre abas da mesma origem e navegador.
function ensureAvailable() {
  if (storeSync.isRemote) throw new Error('O chat de propostas ainda não está conectado ao servidor da loja.');
}

const keyFor = (storeKey, vehicleId) => `store_proposal_${storeKey}_${vehicleId}`;
const textOf = text => {
  const value = String(text || '').trim();
  if (!value || value.length > 1000) throw new Error('Escreva uma mensagem de até 1.000 caracteres.');
  return value;
};

export function getProposal(storeKey, vehicleId) {
  if (storeSync.isRemote) return null;
  try {
    if (typeof localStorage === 'undefined') return null;
    const token = localStorage.getItem(keyFor(storeKey, vehicleId));
    return storeSync.getLeads(storeKey).find(lead => token && lead.proposalToken === token && lead.source === 'proposta_site') || null;
  } catch { return null; }
}

export async function sendProposalMessage(storeKey, { vehicle, name, text }) {
  ensureAvailable();
  const content = textOf(text);
  const entry = { id: createRecordId(), sender: 'cliente', text: content, createdAt: new Date().toISOString() };
  const existing = getProposal(storeKey, vehicle.id);
  if (existing) {
    await storeSync.updateLead(storeKey, existing.id, { messages: [...(existing.messages || []), entry], status: 'novo' });
    return existing.id;
  }
  const customer = String(name || '').trim();
  if (customer.length < 2 || customer.length > 100) throw new Error('Informe seu nome para iniciar a proposta.');
  const token = createRecordId();
  const key = keyFor(storeKey, vehicle.id);
  try { localStorage.setItem(key, token); }
  catch { throw new Error('Não foi possível abrir a conversa neste navegador. Verifique o armazenamento.'); }
  let leads;
  try { leads = await storeSync.addLead(storeKey, { name: customer, phone: '', source: 'proposta_site', vehicle_id: vehicle.id, vehicle_title: vehicle.nome, message: content, messages: [entry], proposalToken: token }); }
  catch (error) { if (localStorage.getItem(key) === token) localStorage.removeItem(key); throw error; }
  const created = leads.find(lead => lead.proposalToken === token);
  if (!created) throw new Error('Não foi possível localizar a proposta criada.');
  return created.id;
}

export async function replyToProposal(storeKey, leadId, text) {
  ensureAvailable();
  const content = textOf(text);
  const lead = storeSync.getLeads(storeKey).find(item => String(item.id) === String(leadId) && item.source === 'proposta_site');
  if (!lead) throw new Error('Esta proposta não está mais disponível.');
  return storeSync.updateLead(storeKey, lead.id, { messages: [...(lead.messages || []), { id: createRecordId(), sender: 'loja', text: content, createdAt: new Date().toISOString() }], status: 'em_atendimento' });
}

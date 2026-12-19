/**
 * Central OLX: conexão da conta, anúncios do estoque e conversas com compradores.
 * Tudo é SIMULADO e fica só neste navegador: nada é enviado nem lido da OLX.
 * A integração real exige parceria aprovada com a OLX, OAuth 2.0, webhook em servidor e homologação.
 */
import { defaultOlxSettings, normalizeOlxSettings } from '../utils/olxSettings.js';
import { auditEntry, appendAudit } from '../utils/olxAudit.js';
import { listingStatus, listingStatusLabels, vehicleId, vehicleTitle, vehiclePrice, vehiclePhotos } from '../utils/olxListings.js';

export { listingStatus, listingStatusLabels };

const MAX_MESSAGE_LENGTH = 1000;
const READ_ERROR = 'Não foi possível ler os dados da OLX salvos neste navegador.';

export const OLX_TIERS = { listings: 2, chat: 3 };

export const olxQuickReplies = defaultOlxSettings().quickReplies;

export function olxHubStorageKey(storeKey) {
  return `store_olx_hub_${storeKey}`;
}

export function emptyOlxHub() {
  return {
    connected: false, account: null, lastSyncAt: null, listings: {}, conversations: [], sampleIndex: 0,
    settings: defaultOlxSettings(), auditLog: [], health: 'conectado',
  };
}

function validHub(value) {
  return value && typeof value === 'object' && typeof value.connected === 'boolean'
    && value.listings && typeof value.listings === 'object' && !Array.isArray(value.listings)
    && Array.isArray(value.conversations)
    && value.conversations.every(item => item && typeof item.id === 'string' && Array.isArray(item.messages));
}

export function readOlxHub(storeKey, storage = globalThis.localStorage) {
  const raw = storage?.getItem(olxHubStorageKey(storeKey));
  if (raw == null) return emptyOlxHub();
  let hub;
  try { hub = JSON.parse(raw); } catch { throw new Error(READ_ERROR); }
  if (!validHub(hub)) throw new Error(READ_ERROR);
  return {
    ...emptyOlxHub(), ...hub,
    settings: normalizeOlxSettings(hub.settings),
    auditLog: Array.isArray(hub.auditLog) ? hub.auditLog : [],
  };
}

export function saveOlxHub(storeKey, hub, storage = globalThis.localStorage) {
  if (!storage) throw new Error('O armazenamento do navegador está indisponível.');
  try { storage.setItem(olxHubStorageKey(storeKey), JSON.stringify(hub)); }
  catch { throw new Error('Não foi possível salvar os dados da OLX neste navegador.'); }
  return hub;
}

const log = (hub, type, message, detail, at) => appendAudit(hub.auditLog, auditEntry({ type, message, detail, at, seq: (hub.auditLog || []).length }));

export function connectOlx(hub, storeName, now = new Date()) {
  const name = String(storeName || '').trim() || 'Loja';
  return {
    ...hub, connected: true, health: 'conectado',
    account: { name: `${name} (conta profissional)`, connectedAt: now.toISOString() },
    lastSyncAt: now.toISOString(),
    auditLog: log(hub, 'conexao', 'Conta profissional conectada', name, now),
  };
}

export function disconnectOlx(hub) {
  return { ...hub, connected: false, account: null };
}

export function updateOlxSettings(hub, settings, now = new Date()) {
  return {
    ...hub, settings: normalizeOlxSettings(settings),
    auditLog: log(hub, 'configuracao', 'Parâmetros da Central OLX atualizados', '', now),
  };
}

function requireConnected(hub) {
  if (!hub.connected) throw new Error('Conecte a conta profissional da OLX primeiro.');
}

/** Problemas que impedem o anúncio (a OLX recusa anúncio sem foto ou sem preço). */
export function listingProblems(vehicle) {
  const problems = [];
  if (!vehiclePrice(vehicle)) problems.push('informe o preço');
  if (!vehiclePhotos(vehicle).filter(photo => !String(photo).includes('placeholder')).length) problems.push('adicione ao menos uma foto');
  return problems;
}

export function publishListing(hub, vehicle, now = new Date()) {
  requireConnected(hub);
  const id = vehicleId(vehicle);
  if (!id) throw new Error('Selecione um veículo do estoque.');
  const problems = listingProblems(vehicle);
  if (problems.length) throw new Error(`Para anunciar na OLX, ${problems.join(' e ')}.`);
  const previous = hub.listings[id];
  const listing = {
    adId: previous?.adId || `OLX-${id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'AD'}${String(now.getTime()).slice(-4)}`,
    status: 'publicado', price: vehiclePrice(vehicle), photoCount: vehiclePhotos(vehicle).length, title: vehicleTitle(vehicle),
    publishedAt: previous?.publishedAt || now.toISOString(), syncedAt: now.toISOString(),
    views: previous?.views || 0, clicks: previous?.clicks || 0, favorites: previous?.favorites || 0, leads: previous?.leads || 0, error: null,
  };
  return {
    ...hub, lastSyncAt: now.toISOString(), listings: { ...hub.listings, [id]: listing },
    auditLog: log(hub, 'publicacao', previous ? 'Anúncio atualizado' : 'Anúncio publicado', vehicleTitle(vehicle), now),
  };
}

export function pauseListing(hub, vehicle, now = new Date()) {
  requireConnected(hub);
  const id = vehicleId(vehicle);
  const listing = hub.listings[id];
  if (!listing) throw new Error('Este veículo não está anunciado na OLX.');
  return {
    ...hub, lastSyncAt: now.toISOString(),
    listings: { ...hub.listings, [id]: { ...listing, status: 'pausado', syncedAt: now.toISOString() } },
    auditLog: log(hub, 'pausa', 'Anúncio pausado', vehicleTitle(vehicle), now),
  };
}

export function syncVehicleChangeToOlx(storeKey, vehicle, action = 'updated', now = new Date(), storage = globalThis.localStorage) {
  try {
    const hub = readOlxHub(storeKey, storage);
    const id = vehicleId(vehicle);
    if (!id || !hub?.listings?.[id]) return null;
    const listing = hub.listings[id];
    if (action === 'pause' || ['vendido', 'devolvido', 'arquivado', 'em_preparacao'].includes(String(vehicle?.lifecycle_status || vehicle?.status || '').toLowerCase())) {
      if (listing.status === 'pausado') return hub;
      const next = {
        ...hub,
        lastSyncAt: now.toISOString(),
        listings: { ...hub.listings, [id]: { ...listing, status: 'pausado', syncedAt: now.toISOString() } },
        auditLog: log(hub, 'pausa', 'Anúncio pausado automaticamente pelo estoque', vehicleTitle(vehicle), now),
      };
      return saveOlxHub(storeKey, next, storage);
    }
    const priceChanged = Number(listing.price) !== vehiclePrice(vehicle);
    const photosChanged = Number(listing.photoCount) !== vehiclePhotos(vehicle).length;
    if (listing.status === 'publicado' && (priceChanged || photosChanged)) {
      const next = {
        ...hub,
        lastSyncAt: now.toISOString(),
        listings: {
          ...hub.listings,
          [id]: { ...listing, status: 'desatualizado', syncedAt: listing.syncedAt }
        },
        auditLog: log(hub, 'atualizacao', 'Anúncio marcado como desatualizado após alteração no estoque', vehicleTitle(vehicle), now),
      };
      return saveOlxHub(storeKey, next, storage);
    }
    return hub;
  } catch {
    return null;
  }
}

export function setListingError(hub, vehicle, reason, now = new Date()) {
  const id = vehicleId(vehicle);
  const listing = hub.listings[id] || { adId: null, price: vehiclePrice(vehicle), photoCount: vehiclePhotos(vehicle).length, title: vehicleTitle(vehicle), publishedAt: null, views: 0 };
  return {
    ...hub,
    listings: { ...hub.listings, [id]: { ...listing, status: 'erro', error: String(reason || 'Falha na publicação'), syncedAt: now.toISOString() } },
    auditLog: log(hub, 'erro', 'Falha na publicação', `${vehicleTitle(vehicle)}: ${reason}`, now),
  };
}

export function syncHub(hub, now = new Date()) {
  requireConnected(hub);
  return { ...hub, lastSyncAt: now.toISOString(), auditLog: log(hub, 'sincronizacao', 'Sincronização concluída', '', now) };
}

export function activeListings(hub, vehicles = []) {
  return vehicles.filter(vehicle => {
    const listing = hub.listings[vehicleId(vehicle)];
    return listing && listing.status !== 'pausado';
  });
}

export function unreadCount(hub) {
  return hub.conversations.reduce((sum, conversation) => sum + (Number(conversation.unread) || 0), 0);
}

// Perguntas de compradores usadas em "Simular nova mensagem" (nomes fictícios, só no modo simulação).
const SAMPLE_BUYERS = [
  { name: 'Mariana Costa', phone: '11987654321', text: 'Oi! Esse carro ainda está disponível? Aceita troca?' },
  { name: 'Rafael Mendes', phone: '11976543210', text: 'Boa tarde, qual o menor valor à vista?' },
  { name: 'Juliana Prado', phone: '11965432109', text: 'Tem como financiar com entrada de 20 mil?' },
  { name: 'Bruno Almeida', phone: '11954321098', text: 'Posso ver o carro no sábado de manhã?' },
  { name: 'Carla Ribeiro', phone: '11943210987', text: 'O carro tem manual e chave reserva?' },
];

/**
 * Simula a chegada de uma mensagem de comprador num anúncio ativo.
 * Devolve { hub, conversation, isNew }. Quem chama cria o lead quando isNew for verdadeiro.
 */
export function simulateIncomingMessage(hub, vehicles = [], now = new Date()) {
  requireConnected(hub);
  const listed = activeListings(hub, vehicles);
  if (!listed.length) throw new Error('Publique ao menos um veículo na OLX para receber mensagens.');
  const index = Number(hub.sampleIndex) || 0;
  const buyer = SAMPLE_BUYERS[index % SAMPLE_BUYERS.length];
  const vehicle = listed[index % listed.length];
  const id = `olx-${vehicleId(vehicle)}-${buyer.phone}`;
  const message = { id: `msg-${now.getTime()}-c`, from: 'comprador', kind: 'cliente', text: buyer.text, at: now.toISOString(), status: 'recebida' };
  const existing = hub.conversations.find(item => item.id === id);
  const conversation = existing
    ? { ...existing, unread: (Number(existing.unread) || 0) + 1, updatedAt: now.toISOString(), messages: [...existing.messages, message] }
    : {
      id, buyer: buyer.name, phone: buyer.phone, vehicleId: vehicleId(vehicle), vehicleTitle: vehicleTitle(vehicle), price: vehiclePrice(vehicle),
      adId: hub.listings[vehicleId(vehicle)].adId, leadId: null, unread: 1, assignee: null, leadStage: 'novo',
      createdAt: now.toISOString(), updatedAt: now.toISOString(), messages: [message],
    };
  const listing = hub.listings[vehicleId(vehicle)];
  return {
    hub: {
      ...hub, sampleIndex: index + 1, lastSyncAt: now.toISOString(),
      listings: { ...hub.listings, [vehicleId(vehicle)]: { ...listing, views: (Number(listing.views) || 0) + 7 + (index % 5) * 3, leads: (Number(listing.leads) || 0) + (existing ? 0 : 1) } },
      conversations: [conversation, ...hub.conversations.filter(item => item.id !== id)],
    },
    conversation, isNew: !existing,
  };
}

export function linkConversationLead(hub, conversationId, leadId) {
  return { ...hub, conversations: hub.conversations.map(item => item.id === conversationId ? { ...item, leadId } : item) };
}

export function markConversationRead(hub, conversationId) {
  return { ...hub, conversations: hub.conversations.map(item => item.id === conversationId ? { ...item, unread: 0 } : item) };
}

export function assignConversation(hub, conversationId, assignee, now = new Date()) {
  const conversation = hub.conversations.find(item => item.id === conversationId);
  if (!conversation) throw new Error('Selecione uma conversa disponível.');
  return {
    ...hub,
    conversations: hub.conversations.map(item => item.id === conversationId ? { ...item, assignee: String(assignee || '') || null, updatedAt: now.toISOString() } : item),
    auditLog: log(hub, 'responsavel', 'Responsável alterado', `${conversation.buyer}: ${assignee || 'sem responsável'}`, now),
  };
}

export function setLeadStage(hub, conversationId, stage) {
  const conversation = hub.conversations.find(item => item.id === conversationId);
  if (!conversation) throw new Error('Selecione uma conversa disponível.');
  return { ...hub, conversations: hub.conversations.map(item => item.id === conversationId ? { ...item, leadStage: String(stage || 'novo'), updatedAt: new Date().toISOString() } : item) };
}

export function scheduleVisit(hub, conversationId, when) {
  const conversation = hub.conversations.find(item => item.id === conversationId);
  if (!conversation) throw new Error('Selecione uma conversa disponível.');
  return { ...hub, conversations: hub.conversations.map(item => item.id === conversationId ? { ...item, visitAt: String(when || '') || null, leadStage: 'visita_agendada' } : item) };
}

export function setFollowUp(hub, conversationId, when) {
  const conversation = hub.conversations.find(item => item.id === conversationId);
  if (!conversation) throw new Error('Selecione uma conversa disponível.');
  return { ...hub, conversations: hub.conversations.map(item => item.id === conversationId ? { ...item, followUpAt: String(when || '') || null } : item) };
}

/** Pausa anúncios de veículos vendidos, reservados ou com consignação encerrada. */
export function autoPauseSoldListings(hub, vehicles = [], now = new Date()) {
  if (!hub.settings?.autoPauseOnSold) return hub;
  const blocked = ['vendido', 'reservado', 'devolvido', 'consignacao_encerrada'];
  const listings = { ...hub.listings };
  let changed = false;
  for (const vehicle of vehicles) {
    const id = vehicleId(vehicle);
    const listing = listings[id];
    if (!listing || listing.status === 'pausado') continue;
    if (!blocked.includes(String(vehicle?.status || '').toLowerCase())) continue;
    listings[id] = { ...listing, status: 'pausado', syncedAt: now.toISOString() };
    changed = true;
  }
  if (!changed) return hub;
  return { ...hub, listings, auditLog: log(hub, 'auto_pausa', 'Anúncios pausados automaticamente', 'Veículo vendido, reservado ou consignação encerrada', now) };
}

/** Resposta da loja. Devolve { hub, firstReply } para registrar o atendimento no lead uma única vez. */
export function replyToConversation(hub, conversationId, text, now = new Date()) {
  requireConnected(hub);
  const content = typeof text === 'string' ? text.trim() : '';
  if (!content || content.length > MAX_MESSAGE_LENGTH) throw new Error('Escreva uma mensagem de até 1.000 caracteres.');
  const conversation = hub.conversations.find(item => item.id === conversationId);
  if (!conversation) throw new Error('Selecione uma conversa disponível.');
  const firstReply = !conversation.messages.some(message => message.from === 'loja');
  const message = { id: `msg-${now.getTime()}-l`, from: 'loja', kind: 'loja', text: content, at: now.toISOString(), status: 'enviada' };
  const updated = { ...conversation, unread: 0, updatedAt: now.toISOString(), messages: [...conversation.messages, message] };
  return { hub: { ...hub, conversations: hub.conversations.map(item => item.id === conversationId ? updated : item) }, conversation: updated, firstReply };
}

/**
 * Envia mensagem da loja ou registra nota interna.
 * kind 'nota' nunca entra no payload enviado ao comprador.
 */
export function sendStoreMessage(hub, conversationId, { text, kind = 'loja', author = '', fail = false } = {}, now = new Date()) {
  requireConnected(hub);
  const content = typeof text === 'string' ? text.trim() : '';
  if (!content || content.length > MAX_MESSAGE_LENGTH) throw new Error('Escreva uma mensagem de até 1.000 caracteres.');
  const conversation = hub.conversations.find(item => item.id === conversationId);
  if (!conversation) throw new Error('Selecione uma conversa disponível.');
  const internal = kind === 'nota';
  const message = {
    id: `msg-${now.getTime()}-${internal ? 'n' : 'l'}`, from: internal ? 'nota' : 'loja', kind: internal ? 'nota' : 'loja',
    text: content, at: now.toISOString(), author: String(author || '') || null,
    status: internal ? 'nota' : fail ? 'falhou' : 'enviada',
  };
  const firstReply = !internal && !conversation.messages.some(item => item.from === 'loja');
  const updated = { ...conversation, unread: internal ? conversation.unread : 0, updatedAt: now.toISOString(), messages: [...conversation.messages, message] };
  return {
    hub: {
      ...hub,
      conversations: hub.conversations.map(item => item.id === conversationId ? updated : item),
      auditLog: fail ? log(hub, 'erro', 'Falha no envio de mensagem', conversation.buyer, now) : hub.auditLog,
    },
    conversation: updated, message, firstReply,
  };
}

export function addInternalNote(hub, conversationId, text, author, now = new Date()) {
  return sendStoreMessage(hub, conversationId, { text, kind: 'nota', author }, now);
}

/** Reenvia uma mensagem que falhou sem duplicar o registro. */
export function retryMessage(hub, conversationId, messageId, now = new Date()) {
  const conversation = hub.conversations.find(item => item.id === conversationId);
  if (!conversation) throw new Error('Selecione uma conversa disponível.');
  const target = conversation.messages.find(message => message.id === messageId);
  if (!target) throw new Error('Mensagem não encontrada nesta conversa.');
  if (target.status !== 'falhou') throw new Error('Esta mensagem não precisa de reenvio.');
  const messages = conversation.messages.map(message => message.id === messageId ? { ...message, status: 'enviada', sentAt: now.toISOString() } : message);
  return {
    hub: { ...hub, conversations: hub.conversations.map(item => item.id === conversationId ? { ...item, messages, updatedAt: now.toISOString() } : item) },
    conversation: { ...conversation, messages },
  };
}

/** Dados do lead criado a partir de uma conversa nova da OLX. */
export function leadFromConversation(conversation) {
  return {
    name: conversation.buyer, phone: conversation.phone, source: 'olx', marketing_source: 'OLX',
    vehicle_id: conversation.vehicleId, vehicle_title: conversation.vehicleTitle,
    message: conversation.messages[0]?.text || '', status: 'novo', temperature: 'quente', olx_conversation_id: conversation.id,
  };
}

/**
 * packages/merchant-core/src/services/olxHub.js
 * Central OLX do protótipo: conexão da conta, anúncios do estoque e conversas com compradores.
 * Tudo é SIMULADO e fica só neste navegador: nada é enviado nem lido da OLX.
 * A integração real exige parceria aprovada com a OLX, OAuth, webhook em servidor e homologação
 * (ver docs/manuais-de-integracao.md).
 */
const MAX_MESSAGE_LENGTH = 1000;
const READ_ERROR = 'Não foi possível ler os dados da OLX salvos neste navegador.';

export const OLX_TIERS = { listings: 2, chat: 3 };

export const olxQuickReplies = [
  { id: 'disponivel', label: 'Ainda disponível', text: 'Olá! Sim, o veículo continua disponível. Quer agendar uma visita para conhecer?' },
  { id: 'visita', label: 'Agendar visita', text: 'Podemos agendar sua visita. Qual dia e horário ficam melhores para você?' },
  { id: 'troca', label: 'Aceita troca?', text: 'Aceitamos seu usado na troca. Me envie modelo, ano e quilometragem para fazermos a avaliação.' },
  { id: 'financiamento', label: 'Financiamento', text: 'Trabalhamos com financiamento. Quanto pretende dar de entrada? Já simulo as parcelas para você.' },
];

// Perguntas de compradores usadas em "Simular nova mensagem" (nomes fictícios).
const SAMPLE_BUYERS = [
  { name: 'Mariana Costa', phone: '11987654321', text: 'Oi! Esse carro ainda está disponível? Aceita troca?' },
  { name: 'Rafael Mendes', phone: '11976543210', text: 'Boa tarde, qual o menor valor à vista?' },
  { name: 'Juliana Prado', phone: '11965432109', text: 'Tem como financiar com entrada de 20 mil?' },
  { name: 'Bruno Almeida', phone: '11954321098', text: 'Posso ver o carro no sábado de manhã?' },
  { name: 'Carla Ribeiro', phone: '11943210987', text: 'O carro tem manual e chave reserva?' },
];

export function olxHubStorageKey(storeKey) {
  return `store_olx_hub_${storeKey}`;
}

export function emptyOlxHub() {
  return { connected: false, account: null, lastSyncAt: null, listings: {}, conversations: [], sampleIndex: 0 };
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
  return { ...emptyOlxHub(), ...hub };
}

export function saveOlxHub(storeKey, hub, storage = globalThis.localStorage) {
  if (!storage) throw new Error('O armazenamento do navegador está indisponível.');
  try { storage.setItem(olxHubStorageKey(storeKey), JSON.stringify(hub)); }
  catch { throw new Error('Não foi possível salvar os dados da OLX neste navegador.'); }
  return hub;
}

const vehicleId = vehicle => String(vehicle?.id ?? '');
const vehicleTitle = vehicle => vehicle?.title || vehicle?.nome || 'Veículo do estoque';
const vehiclePrice = vehicle => Number(vehicle?.price ?? vehicle?.preco) || 0;
const vehiclePhotos = vehicle => (Array.isArray(vehicle?.photos) ? vehicle.photos : Array.isArray(vehicle?.imagens) ? vehicle.imagens : []);
const vehicleUpdated = vehicle => Date.parse(vehicle?.updatedAt || vehicle?.updated_at || '') || 0;

export function connectOlx(hub, storeName, now = new Date()) {
  const name = String(storeName || '').trim() || 'Loja';
  return { ...hub, connected: true, account: { name: `${name} (conta profissional)`, connectedAt: now.toISOString() }, lastSyncAt: now.toISOString() };
}

export function disconnectOlx(hub) {
  return { ...hub, connected: false, account: null };
}

function requireConnected(hub) {
  if (!hub.connected) throw new Error('Conecte a conta profissional da OLX primeiro.');
}

/** Situação do anúncio de um veículo: nao_publicado, publicado, desatualizado ou pausado. */
export function listingStatus(vehicle, listing) {
  if (!listing) return 'nao_publicado';
  if (listing.status === 'pausado') return 'pausado';
  const changed = listing.price !== vehiclePrice(vehicle) || listing.photoCount !== vehiclePhotos(vehicle).length
    || vehicleUpdated(vehicle) > (Date.parse(listing.syncedAt) || 0);
  return changed ? 'desatualizado' : 'publicado';
}

export const listingStatusLabels = {
  nao_publicado: 'Não publicado', publicado: 'Publicado', desatualizado: 'Desatualizado', pausado: 'Pausado',
};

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
    views: previous?.views || 0,
  };
  return { ...hub, lastSyncAt: now.toISOString(), listings: { ...hub.listings, [id]: listing } };
}

export function pauseListing(hub, vehicle, now = new Date()) {
  requireConnected(hub);
  const id = vehicleId(vehicle);
  const listing = hub.listings[id];
  if (!listing) throw new Error('Este veículo não está anunciado na OLX.');
  return { ...hub, lastSyncAt: now.toISOString(), listings: { ...hub.listings, [id]: { ...listing, status: 'pausado', syncedAt: now.toISOString() } } };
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
  const message = { from: 'comprador', text: buyer.text, at: now.toISOString() };
  const existing = hub.conversations.find(item => item.id === id);
  const conversation = existing
    ? { ...existing, unread: (Number(existing.unread) || 0) + 1, updatedAt: now.toISOString(), messages: [...existing.messages, message] }
    : { id, buyer: buyer.name, phone: buyer.phone, vehicleId: vehicleId(vehicle), vehicleTitle: vehicleTitle(vehicle), price: vehiclePrice(vehicle),
      adId: hub.listings[vehicleId(vehicle)].adId, leadId: null, unread: 1, createdAt: now.toISOString(), updatedAt: now.toISOString(), messages: [message] };
  const listing = hub.listings[vehicleId(vehicle)];
  return {
    hub: {
      ...hub, sampleIndex: index + 1, lastSyncAt: now.toISOString(),
      listings: { ...hub.listings, [vehicleId(vehicle)]: { ...listing, views: (Number(listing.views) || 0) + 7 + (index % 5) * 3 } },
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

/** Resposta da loja. Devolve { hub, firstReply } para registrar o atendimento no lead uma única vez. */
export function replyToConversation(hub, conversationId, text, now = new Date()) {
  requireConnected(hub);
  const content = typeof text === 'string' ? text.trim() : '';
  if (!content || content.length > MAX_MESSAGE_LENGTH) throw new Error('Escreva uma mensagem de até 1.000 caracteres.');
  const conversation = hub.conversations.find(item => item.id === conversationId);
  if (!conversation) throw new Error('Selecione uma conversa disponível.');
  const firstReply = !conversation.messages.some(message => message.from === 'loja');
  const updated = { ...conversation, unread: 0, updatedAt: now.toISOString(), messages: [...conversation.messages, { from: 'loja', text: content, at: now.toISOString() }] };
  return { hub: { ...hub, conversations: hub.conversations.map(item => item.id === conversationId ? updated : item) }, conversation: updated, firstReply };
}

/** Dados do lead criado a partir de uma conversa nova da OLX. */
export function leadFromConversation(conversation) {
  return {
    name: conversation.buyer, phone: conversation.phone, source: 'olx', marketing_source: 'OLX',
    vehicle_id: conversation.vehicleId, vehicle_title: conversation.vehicleTitle,
    message: conversation.messages[0]?.text || '', status: 'novo', temperature: 'quente', olx_conversation_id: conversation.id,
  };
}

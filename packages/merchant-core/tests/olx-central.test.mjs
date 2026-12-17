import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyOlxHub, connectOlx, publishListing, pauseListing, activeListings, simulateIncomingMessage, sendStoreMessage,
  retryMessage, addInternalNote, unreadCount, listingStatus, autoPauseSoldListings, updateOlxSettings,
} from '../src/services/olxHub.js';
import { createOlxAdapter, OLX_ADAPTER_ERRORS, isOfficialMode } from '../src/services/olxAdapter.js';
import { OLX_MODES, normalizeOlxSettings } from '../src/utils/olxSettings.js';
import { filterListings, listingCompleteness, listingPriceDivergence } from '../src/utils/olxListings.js';
import { averageFirstResponseMinutes, conversationSla, detectRisk, filterConversations, outboundPayload } from '../src/utils/olxInbox.js';

const t0 = new Date('2026-12-10T12:00:00Z');
const car = {
  id: 'v1', title: 'Honda Civic EXL', version: 'EXL 2.0', year: '2022', km: 45000, price: 120000,
  transmission: 'Automático', fuel: 'Flex', color: 'Prata', notes: 'Único dono', photos: ['/a.jpg', '/b.jpg', '/c.jpg'],
  status: 'disponivel', ownership_type: 'proprio', days_in_stock: 20,
};

test('adaptador: simulação não entrega nada e API oficial exige credenciais e homologação', async () => {
  const mock = createOlxAdapter({ mode: OLX_MODES.simulacao });
  assert.equal(mock.official, false);
  const result = await mock.publish({ id: 'v1' });
  assert.equal(result.delivered, false);
  assert.equal(result.mode, OLX_MODES.simulacao);

  assert.throws(() => createOlxAdapter({ mode: OLX_MODES.oficial }), new RegExp(OLX_ADAPTER_ERRORS.noCredentials.slice(0, 30)));
  assert.throws(() => createOlxAdapter({ mode: OLX_MODES.oficial, credentials: { accessToken: 'x' } }), /homologada/);

  const calls = [];
  const official = createOlxAdapter({
    mode: OLX_MODES.oficial, credentials: { accessToken: 'x', expiresAt: new Date(Date.now() + 7200000).toISOString() },
    homologated: true, transport: async (action, payload) => { calls.push(action); return { delivered: true, action, payload }; },
  });
  assert.equal((await official.sendMessage({ text: 'oi' })).delivered, true);
  assert.deepEqual(calls, ['sendMessage']);
  assert.equal(official.health({ connected: true }), 'token_expirando');
  const fresh = createOlxAdapter({
    mode: OLX_MODES.oficial, credentials: { accessToken: 'x', expiresAt: new Date(Date.now() + 3 * 86400000).toISOString() },
    homologated: true, transport: async () => ({ delivered: true }),
  });
  assert.equal(fresh.health({ connected: true }), 'conectado');
  assert.equal(fresh.health({ connected: false }), 'erro');
  assert.equal(isOfficialMode({ mode: OLX_MODES.oficial }), true);
  assert.equal(isOfficialMode({ mode: OLX_MODES.simulacao }), false);
});

test('pré-validação: bloqueia veículo vendido e lista pendências obrigatórias', () => {
  const settings = normalizeOlxSettings({ minPhotos: 3 });
  assert.equal(listingCompleteness(car, settings).ready, true);
  const sold = listingCompleteness({ ...car, status: 'vendido' }, settings);
  assert.equal(sold.ready, false);
  assert.ok(sold.pending.some(item => item.key === 'status'));
  const incomplete = listingCompleteness({ id: 'x', title: 'Veículo do estoque', price: 0, photos: [] }, settings);
  assert.equal(incomplete.ready, false);
  assert.ok(incomplete.pending.some(item => item.key === 'photos'));
});

test('anúncios: filtro por status, divergência de preço e pausa automática ao vender', () => {
  let hub = connectOlx(emptyOlxHub(), 'Loja', t0);
  hub = publishListing(hub, car, t0);
  assert.equal(filterListings([car], hub, { status: 'publicado' }).length, 1);
  assert.equal(filterListings([car], hub, { status: 'nao_publicado' }).length, 0);
  assert.equal(filterListings([car], hub, { query: 'civic' }).length, 1);
  assert.equal(filterListings([car], hub, { query: 'corolla' }).length, 0);

  const changed = { ...car, price: 118000 };
  assert.equal(listingStatus(changed, hub.listings.v1), 'desatualizado');
  assert.equal(listingPriceDivergence(changed, hub.listings.v1).diverged, true);

  const paused = autoPauseSoldListings(hub, [{ ...car, status: 'vendido' }], t0);
  assert.equal(listingStatus(car, paused.listings.v1), 'pausado');
  assert.deepEqual(activeListings(paused, [car]), []);

  const disabled = updateOlxSettings(hub, { ...hub.settings, autoPauseOnSold: false });
  assert.equal(autoPauseSoldListings(disabled, [{ ...car, status: 'vendido' }], t0), disabled);
});

test('inbox: nota interna nunca entra no payload e falha reenvia sem duplicar', () => {
  let hub = connectOlx(emptyOlxHub(), 'Loja', t0);
  hub = publishListing(hub, car, t0);
  const incoming = simulateIncomingMessage(hub, [car], t0);
  hub = incoming.hub;
  const id = incoming.conversation.id;
  assert.equal(unreadCount(hub), 1);

  const note = addInternalNote(hub, id, 'Cliente pediu desconto — não oferecer abaixo de 112 mil', 'Ana', t0);
  hub = note.hub;
  const payload = outboundPayload(hub.conversations[0].messages);
  assert.equal(payload.length, 1, 'nota interna não pode entrar no payload');
  assert.ok(!payload.some(item => item.text.includes('não oferecer')));

  const failed = sendStoreMessage(hub, id, { text: 'Bom dia!', fail: true }, t0);
  hub = failed.hub;
  assert.equal(failed.message.status, 'falhou');
  const before = hub.conversations[0].messages.length;
  const retried = retryMessage(hub, id, failed.message.id, t0);
  assert.equal(retried.conversation.messages.length, before, 'reenvio não pode duplicar a mensagem');
  assert.equal(retried.conversation.messages.at(-1).status, 'enviada');
  assert.throws(() => retryMessage(retried.hub, id, failed.message.id, t0), /não precisa de reenvio/);
});

test('inbox: SLA, filtros, tempo médio de resposta e detecção de risco', () => {
  const settings = normalizeOlxSettings({ sla: { firstResponseMinutes: 30, warnMinutes: 20 } });
  const conversation = {
    id: 'c1', buyer: 'Mariana', vehicleTitle: 'Civic', unread: 2, assignee: null, leadStage: 'novo',
    messages: [
      { id: 'm1', kind: 'cliente', text: 'Oi, tenho interesse', at: t0.toISOString() },
      { id: 'm2', kind: 'loja', text: 'Olá!', at: new Date(t0.getTime() + 4 * 60000).toISOString() },
      { id: 'm3', kind: 'cliente', text: 'Qual o menor valor?', at: new Date(t0.getTime() + 10 * 60000).toISOString() },
    ],
  };
  const now = new Date(t0.getTime() + 10 * 60000 + 25 * 60000);
  assert.equal(conversationSla(conversation, settings, now).level, 'warn');
  assert.equal(conversationSla(conversation, settings, new Date(now.getTime() + 10 * 60000)).level, 'late');
  assert.equal(averageFirstResponseMinutes([conversation]), 4);
  assert.equal(filterConversations([conversation], { filter: 'nao_lidas' }).length, 1);
  assert.equal(filterConversations([conversation], { filter: 'sem_responsavel' }).length, 1);
  assert.equal(filterConversations([conversation], { filter: 'minhas', currentUser: 'Ana' }).length, 0);
  assert.equal(filterConversations([conversation], { query: 'menor valor' }).length, 1);

  assert.equal(detectRisk('me passa o código do SMS').risky, true);
  assert.equal(detectRisk('pode ser pix pessoal?').risky, true);
  assert.equal(detectRisk('o carro está disponível?').risky, false);
});

test('aceitação: publicar atualiza contador, preço vira desatualizado e mensagem aparece no badge', () => {
  let hub = connectOlx(emptyOlxHub(), 'Loja', t0);
  assert.equal(activeListings(hub, [car]).length, 0);
  hub = publishListing(hub, car, t0);
  assert.equal(activeListings(hub, [car]).length, 1, 'publicar deve atualizar Anúncios ativos');

  const repriced = { ...car, price: 121000 };
  assert.equal(listingStatus(repriced, hub.listings.v1), 'desatualizado', 'preço alterado deve virar Desatualizado');

  const incoming = simulateIncomingMessage(hub, [repriced], t0);
  assert.equal(unreadCount(incoming.hub), 1, 'nova mensagem deve aparecer no badge de Conversas');
  assert.equal(incoming.isNew, true);

  hub = pauseListing(incoming.hub, repriced, t0);
  assert.equal(activeListings(hub, [repriced]).length, 0);
});

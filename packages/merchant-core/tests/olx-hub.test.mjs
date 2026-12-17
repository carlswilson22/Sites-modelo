import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import {
  emptyOlxHub, readOlxHub, saveOlxHub, olxHubStorageKey, connectOlx, disconnectOlx, listingStatus, listingProblems,
  publishListing, pauseListing, activeListings, simulateIncomingMessage, replyToConversation, markConversationRead,
  unreadCount, leadFromConversation, linkConversationLead,
} from '../src/services/olxHub.js';
import { canAccessMerchantRoute } from '../src/utils/merchantAccess.js';
import { averageResponseMinutes } from '../src/utils/dashboardMetrics.js';
import { buildLeadStatusUpdates } from '../src/utils/leadHistory.js';

function memoryStorage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}
const civic = { id: 'v1', title: 'Honda Civic EXL', price: 120000, photos: ['/a.jpg', '/b.jpg'] };
const tracker = { id: 'v2', title: 'Chevrolet Tracker', price: 110000, photos: ['/c.jpg'] };
const t0 = new Date('2026-12-10T12:00:00Z');

test('Central OLX: Expert e Premium acessam; Basic não', () => {
  assert.equal(canAccessMerchantRoute('olx', 1, 'proprietario'), false);
  for (const role of ['atendente', 'gerente', 'proprietario']) {
    assert.equal(canAccessMerchantRoute('olx', 2, role), true);
    assert.equal(canAccessMerchantRoute('olx', 3, role), true);
  }
});

test('exige conexão antes de publicar e guarda os dados por loja', () => {
  const storage = memoryStorage();
  assert.throws(() => publishListing(emptyOlxHub(), civic, t0), /Conecte/);
  const hub = connectOlx(emptyOlxHub(), 'Auto Elite', t0);
  assert.match(hub.account.name, /Auto Elite/);
  saveOlxHub('luxury', hub, storage);
  assert.equal(readOlxHub('luxury', storage).connected, true);
  assert.equal(readOlxHub('outra', storage).connected, false);
  storage.setItem(olxHubStorageKey('quebrado'), '{x');
  assert.throws(() => readOlxHub('quebrado', storage), /ler os dados/);
  assert.equal(disconnectOlx(hub).connected, false);
});

test('anúncio: publica, detecta preço alterado, atualiza e pausa', () => {
  let hub = connectOlx(emptyOlxHub(), 'Loja', t0);
  assert.equal(listingStatus(civic, hub.listings.v1), 'nao_publicado');
  hub = publishListing(hub, civic, t0);
  assert.equal(listingStatus(civic, hub.listings.v1), 'publicado');
  assert.match(hub.listings.v1.adId, /^OLX-/);
  assert.equal(listingStatus({ ...civic, price: 115000 }, hub.listings.v1), 'desatualizado');
  const adId = hub.listings.v1.adId;
  hub = publishListing(hub, { ...civic, price: 115000 }, t0);
  assert.equal(hub.listings.v1.adId, adId, 'atualizar mantém o mesmo anúncio');
  assert.equal(hub.listings.v1.price, 115000);
  hub = pauseListing(hub, civic, t0);
  assert.equal(listingStatus(civic, hub.listings.v1), 'pausado');
  assert.deepEqual(activeListings(hub, [civic]), []);
  assert.throws(() => pauseListing(hub, tracker, t0), /não está anunciado/);
});

test('não publica veículo sem preço ou sem foto', () => {
  const hub = connectOlx(emptyOlxHub(), 'Loja', t0);
  assert.deepEqual(listingProblems({ id: 'x', price: 0, photos: ['/images/placeholder-carro.jpg'] }), ['informe o preço', 'adicione ao menos uma foto']);
  assert.throws(() => publishListing(hub, { id: 'x', price: 50000, photos: [] }, t0), /foto/);
});

test('mensagem simulada só chega em anúncio ativo, vira lead e a primeira resposta conta no tempo de resposta', () => {
  let hub = connectOlx(emptyOlxHub(), 'Loja', t0);
  assert.throws(() => simulateIncomingMessage(hub, [civic], t0), /Publique/);
  hub = publishListing(hub, civic, t0);
  const first = simulateIncomingMessage(hub, [civic, tracker], t0);
  assert.equal(first.isNew, true);
  assert.equal(first.conversation.vehicleId, 'v1');
  assert.equal(unreadCount(first.hub), 1);

  const lead = { ...leadFromConversation(first.conversation), id: 'lead-1', created_at: t0.toISOString() };
  assert.equal(lead.source, 'olx');
  assert.equal(lead.vehicle_title, 'Honda Civic EXL');
  hub = linkConversationLead(first.hub, first.conversation.id, 'lead-1');
  hub = markConversationRead(hub, first.conversation.id);
  assert.equal(unreadCount(hub), 0);

  const later = new Date(t0.getTime() + 4 * 60000);
  const answer = replyToConversation(hub, first.conversation.id, ' Ainda disponível! ', later);
  assert.equal(answer.firstReply, true);
  assert.equal(answer.conversation.messages.at(-1).text, 'Ainda disponível!');
  const updatedLead = { ...lead, ...buildLeadStatusUpdates(lead, 'em_atendimento', 'Primeira resposta pelo chat OLX', later) };
  assert.equal(averageResponseMinutes([updatedLead]), 4);
  assert.equal(replyToConversation(answer.hub, first.conversation.id, 'Mais uma', later).firstReply, false);
  assert.throws(() => replyToConversation(answer.hub, first.conversation.id, ' ', later), /mensagem/);
  assert.throws(() => replyToConversation(answer.hub, 'inexistente', 'oi', later), /conversa/);
});

test('OlxHubView: resolve fotos com BASE_URL do modelo e usa botões alinhados ao tema do painel', async () => {
  const require = createRequire(import.meta.url);
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' });
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    localStorage: globalThis.localStorage,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.localStorage = dom.window.localStorage;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Node = dom.window.Node;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  const React = require('react');
  const { act } = require('react');
  const { createRoot } = require('react-dom/client');
  const compiled = buildSync({
    stdin: {
      contents: "export { OlxHubView } from './packages/merchant-core/src/pages/OlxHubView.jsx';",
      resolveDir: process.cwd(),
      loader: 'jsx',
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    logLevel: 'silent',
    loader: { '.css': 'empty' },
    external: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    define: {
      'import.meta.env.BASE_URL': JSON.stringify('/Sites-modelo/luxury-dealership/'),
      'import.meta.env.VITE_MERCHANT_DEMO': JSON.stringify('true'),
    },
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(require, mod, mod.exports);

  const hubConnected = connectOlx(emptyOlxHub(), 'Apex Motors', t0);
  saveOlxHub('luxury', hubConnected, dom.window.localStorage);

  const container = dom.window.document.getElementById('root');
  const root = createRoot(container);
  try {
    const vehicles = [
      { id: 1, nome: 'Porsche 911 GT3 RS', preco: 2850000, cover_photo: '/images/catalog/porsche-911-gt3-rs-front.jpg', photos: ['/images/catalog/porsche-911-gt3-rs-front.jpg'] },
      { id: 2, nome: 'Ferrari F8 Tributo', preco: 3950000, photos: [{ url: '/images/catalog/ferrari-f8-tributo-front.jpg' }] },
      { id: 3, nome: 'Veículo Sem Foto', preco: 100000, photos: [] },
    ];
    await act(async () => {
      root.render(React.createElement(mod.exports.OlxHubView, {
        storeKey: 'luxury',
        vehicles,
        tier: 3,
        dealership: { nome: 'Apex Motors' },
      }));
    });

    const imgs = [...container.querySelectorAll('img')];
    assert.equal(imgs[0]?.getAttribute('src'), '/Sites-modelo/luxury-dealership/images/catalog/porsche-911-gt3-rs-front.jpg');
    assert.equal(imgs[1]?.getAttribute('src'), '/Sites-modelo/luxury-dealership/images/catalog/ferrari-f8-tributo-front.jpg');
    assert.equal(imgs[2]?.getAttribute('src'), '/Sites-modelo/luxury-dealership/images/placeholder-carro.jpg');

    const html = container.innerHTML;
    assert.doesNotMatch(html, /violet-/);

    const buttons = [...container.querySelectorAll('button')];
    const simulateBtn = buttons.find(b => b.textContent.includes('Simular nova mensagem'));
    const anunciosTab = buttons.find(b => b.textContent.includes('Anúncios'));
    const publishBtn = buttons.find(b => b.textContent.includes('Publicar na OLX'));
    assert.ok(simulateBtn?.className.includes('bg-[#7a4a12]'));
    assert.ok(anunciosTab?.className.includes('bg-[#7a4a12]'));
    assert.ok(publishBtn?.className.includes('bg-[#7a4a12]'));
  } finally {
    await act(async () => { root.unmount(); });
    dom.window.close();
    globalThis.window = prev.window;
    globalThis.document = prev.document;
    globalThis.localStorage = prev.localStorage;
    globalThis.HTMLElement = prev.HTMLElement;
    globalThis.Node = prev.Node;
    globalThis.IS_REACT_ACT_ENVIRONMENT = prev.IS_REACT_ACT_ENVIRONMENT;
  }
});

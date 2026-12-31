import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const source = `
import React from 'react';
import { renderToString } from 'react-dom/server';
import { AuthProvider, TierProvider } from './packages/merchant-core/src/index.js';
import { StoreAccessProvider } from './packages/merchant-core/src/context/StoreAccessContext.jsx';
import { merchantRoutes } from './packages/merchant-core/src/components/layout/MerchantPanel.jsx';
import { normalizeVehicle } from './packages/merchant-core/src/utils/vehicles.js';
import { getVehicleGallery } from './packages/merchant-core/src/utils/vehicleGallery.js';
import { StoreServicesPage } from './packages/merchant-core/src/components/layout/StoreServicesPage.jsx';
import { StoreConciergePage } from './packages/merchant-core/src/pages/StoreConciergePage.jsx';
import { StoreFooter } from './packages/merchant-core/src/components/layout/StoreFooter.jsx';
import { VehicleCard as AutoCard } from './sites/auto-dealership/src/components/vehicles/VehicleCard.jsx';
import { VehicleCard as LuxuryCard } from './sites/luxury-dealership/src/components/vehicles/VehicleCard.jsx';
import { VehicleCard as PopularCard } from './sites/popular-dealership/src/components/vehicles/VehicleCard.jsx';
import PortalApp from './sites/portal/src/App.jsx';
import { modelsList } from './sites/portal/src/data/modelsData.js';
import AutoApp from './sites/auto-dealership/src/App.jsx';
import LuxuryApp from './sites/luxury-dealership/src/App.jsx';
import PopularApp from './sites/popular-dealership/src/App.jsx';
import { VehicleComparatorModal } from './packages/merchant-core/src/components/vehicles/VehicleComparatorModal.jsx';
import { VehicleTechnicalSheet } from './packages/merchant-core/src/components/common/VehicleAdInformation.jsx';
import { AboutContactPage as AutoAbout } from './sites/auto-dealership/src/pages/AboutContactPage.jsx';
import { AboutContactPage as LuxuryAbout } from './sites/luxury-dealership/src/pages/AboutContactPage.jsx';
import { AboutContactPage as PopularAbout } from './sites/popular-dealership/src/pages/AboutContactPage.jsx';
import { FeaturedPage as AutoFeatured } from './sites/auto-dealership/src/pages/FeaturedPage.jsx';
import { FeaturedPage as LuxuryFeatured } from './sites/luxury-dealership/src/pages/FeaturedPage.jsx';
import { FeaturedPage as PopularFeatured } from './sites/popular-dealership/src/pages/FeaturedPage.jsx';
import { FinancingPage as LuxuryFinancing } from './sites/luxury-dealership/src/pages/FinancingPage.jsx';
import { FinancingPage as PopularFinancing } from './sites/popular-dealership/src/pages/FinancingPage.jsx';
import { TradeInPage as LuxuryTrade } from './sites/luxury-dealership/src/pages/TradeInPage.jsx';
import { TradeInPage as PopularTrade } from './sites/popular-dealership/src/pages/TradeInPage.jsx';
import { PriceAlertModal } from './sites/popular-dealership/src/components/vehicles/PriceAlertModal.jsx';
import { VehicleDetailModal as AutoModal } from './sites/auto-dealership/src/components/vehicles/VehicleDetailModal.jsx';
import { VehicleDetailModal as LuxuryModal } from './sites/luxury-dealership/src/components/vehicles/VehicleDetailModal.jsx';
import { VehicleDetailModal as PopularModal } from './sites/popular-dealership/src/components/vehicles/VehicleDetailModal.jsx';
import { vehiclesData as autoVehicles } from './sites/auto-dealership/src/data/vehicles.js';
import { vehiclesData as luxuryVehicles } from './sites/luxury-dealership/src/data/vehicles.js';
import { vehiclesData as popularVehicles } from './sites/popular-dealership/src/data/vehicles.js';
import { dealershipInfo as autoInfo } from './sites/auto-dealership/src/data/dealershipInfo.js';
import { dealershipInfo as luxuryInfo } from './sites/luxury-dealership/src/data/dealershipInfo.js';
import { dealershipInfo as popularInfo } from './sites/popular-dealership/src/data/dealershipInfo.js';
function AboutWithFooter({ Page, dealership }) {
  return React.createElement(React.Fragment, null, React.createElement(Page), React.createElement(StoreFooter, { dealership, compact: true }));
}
for (const [name, Component, props] of [
  ['portal', PortalApp], ['modelo-1', AutoApp], ['modelo-2', LuxuryApp], ['modelo-3', PopularApp],
  ...[autoVehicles, luxuryVehicles, popularVehicles].map((vehicles, index) => ['ficha-compacta-' + (index + 1), VehicleTechnicalSheet, { vehicle: vehicles[0] }]),
  ['selecao-comparacao', VehicleComparatorModal, { vehicles: popularVehicles, comparedVehicles: [], onClose: () => {}, onConfirm: () => {}, onSelectVehicle: () => {} }],
  ['selecao-comparacao-premium', VehicleComparatorModal, { vehicles: luxuryVehicles, comparedVehicles: [], theme: 'amber', onClose: () => {}, onConfirm: () => {}, onSelectVehicle: () => {} }],
  ['servicos-modelo-2', StoreServicesPage, { premium: true, onNavigate: () => {} }],
  ['servicos-modelo-3', StoreServicesPage, { onNavigate: () => {} }],
  ['concierge-vip', StoreConciergePage, { dealership: luxuryInfo, storeKey: 'drivenow', vehicles: luxuryVehicles, onSelectVehicle: () => {}, onNavigate: () => {}, title: 'Concierge VIP', showWhatsApp: false }],
  ['sobre-modelo-1', AboutWithFooter, { Page: AutoAbout, dealership: autoInfo }],
  ['sobre-modelo-2', AboutWithFooter, { Page: LuxuryAbout, dealership: luxuryInfo }],
  ['sobre-modelo-3', AboutWithFooter, { Page: PopularAbout, dealership: popularInfo }],
  ...[[AutoFeatured, autoVehicles], [LuxuryFeatured, luxuryVehicles], [PopularFeatured, popularVehicles]].map(([Component, vehicles], index) => ['destaques-modelo-' + (index + 1), Component, { vehicles, onNavigate: () => {}, onSelectVehicle: () => {} }]),
  ['financiamento-publico-2', LuxuryFinancing, { vehicles: luxuryVehicles }],
  ['financiamento-publico-3', PopularFinancing, { vehicles: popularVehicles }],
  ['troca-publica-2', LuxuryTrade, { vehicles: luxuryVehicles }],
  ['troca-publica-3', PopularTrade, { vehicles: popularVehicles }],
  ['condicao-preco-3', PriceAlertModal, { vehicle: popularVehicles[0], onClose: () => {} }],
  ...[[AutoCard, autoVehicles[0]], [LuxuryCard, luxuryVehicles[0]], [PopularCard, popularVehicles[0]]].map(([Component, vehicle], index) => ['card-modelo-' + (index + 1), Component, { vehicle, onSelect: () => {} }]),
  ...[[autoInfo, 'autoelite', autoVehicles], [luxuryInfo, 'drivenow', luxuryVehicles], [popularInfo, 'apexluxury', popularVehicles]].flatMap(([dealership, storeKey, vehicles], index) => [
    ['chat-modelo-' + (index + 1), StoreConciergePage, { dealership, storeKey, vehicles, onSelectVehicle: () => {}, onNavigate: () => {} }],
  ]),
  ...[[AutoModal, autoVehicles], [LuxuryModal, luxuryVehicles], [PopularModal, popularVehicles]]
    .flatMap(([Component, vehicles], index) => [
      ...vehicles.map(vehicle => ['anuncio-modelo-' + (index + 1) + '-' + vehicle.id, Component, { vehicle: normalizeVehicle(vehicle), onClose: () => {} }]),
      ['anuncio-novo-modelo-' + (index + 1), Component, { vehicle: normalizeVehicle({ id: 'new', title: 'Teste', price: 45000 }), onClose: () => {} }],
      ['anuncio-com-simulador-' + (index + 1), Component, { vehicle: normalizeVehicle(vehicles[0]), initialFinancing: true, onClose: () => {} }],
    ]),
]) {
  try {
    const html = renderToString(React.createElement(StoreAccessProvider, { storeKey: 'qa', storeName: 'Loja de teste' }, React.createElement(Component, props)));
    if (!html.length) throw new Error('Conteúdo vazio');
    if (name === 'portal') {
      const seenFeatures = new Set();
      for (const model of modelsList) {
        if (model.features.length !== 5) throw new Error('Cada modelo deve apresentar cinco destaques principais');
        for (const feature of model.features) {
          const normalized = feature.trim().toLowerCase();
          if (seenFeatures.has(normalized)) throw new Error('Destaque repetido entre os modelos do portal: ' + feature);
          seenFeatures.add(normalized);
        }
      }
      const hasPlate = modelsList.some(model => model.features.some(feature => /cadastro rápido por placa/i.test(feature)));
      if (!hasPlate) throw new Error('Cadastro por placa ausente dos destaques do portal');
      if (/visualizador 360|giro 360|visão 360/i.test(html)) throw new Error('Portal ainda divulga o visualizador removido');
      if (/blindag|blindad/i.test(html)) throw new Error('Portal ainda divulga referência à blindagem removida');
    }
    if (name === 'modelo-1') {
      const originalRandom = Math.random;
      let first, second;
      try {
        Math.random = () => 0;
        first = renderToString(React.createElement(Component, props));
        Math.random = () => 0.999;
        second = renderToString(React.createElement(Component, props));
      } finally {
        Math.random = originalRandom;
      }
      const cardIds = value => (value.match(/data-vehicle-id="[^"]+"/g) || []).join(',');
      if (cardIds(first) !== cardIds(second)) throw new Error('Vitrine do primeiro modelo muda entre acessos');
    }
    if (name.startsWith('ficha-compacta-')) {
      const vehicle = props.vehicle;
      for (const value of [vehicle.motor, vehicle.potencia, vehicle.aceleracao, ...Object.values(vehicle.fichaTecnica || {})].filter(value => value != null && value !== '')) {
        const encoded = renderToString(React.createElement(React.Fragment, null, value));
        if (!html.includes(encoded)) throw new Error('Ficha compacta perdeu uma especificação do veículo: ' + value);
      }
    }
    const whatsappLinks = html.split('<a ').slice(1).map(part => part.slice(0, part.indexOf('</a>'))).filter(part => part.includes('href="https://wa.me/'));
    const elementText = part => part.slice(part.indexOf('>') + 1).replace(/<[^>]*>/g, '').trim();
    const interestButtons = html.split('<button ').slice(1).map(part => elementText(part.slice(0, part.indexOf('</button>')))).filter(text => text === 'Tenho interesse');
    if ((name.startsWith('card-modelo-') || name.startsWith('destaques-modelo-') || name.startsWith('chat-modelo-') || name.startsWith('anuncio-')) && whatsappLinks.some(link => !link.includes('data-whatsapp-icon=') || !link.includes('fill="#128c4f"') || !link.includes('fill="#fff"'))) throw new Error('Contato sem o símbolo verde e branco do WhatsApp');
    if (name.startsWith('chat-modelo-')) {
      if (whatsappLinks.length !== 1 || elementText(whatsappLinks[0]) !== 'Tenho interesse') throw new Error('Contato público ausente, duplicado ou com texto incorreto');
    }
    if (name.startsWith('financiamento-publico-') && (whatsappLinks.length || !html.includes('Quero ver minha parcela') || !html.includes('Condição C'))) throw new Error('Simulador público deve reunir as condições e o formulário de contato');
    if (name.startsWith('sobre-modelo-') || name === 'condicao-preco-3') {
      if (whatsappLinks.length !== 0 || interestButtons.length !== 1) throw new Error('Formulário de contato sem ação única Tenho interesse');
    }
    if (name.startsWith('troca-publica-') && (whatsappLinks.length || interestButtons.length || !html.includes('Enviar Pedido de Avaliação'))) throw new Error('Formulário de troca sem o botão de envio esperado');
    if (name === 'concierge-vip' && (whatsappLinks.length || !html.includes('Registrar preferência'))) throw new Error('Concierge VIP sem registro de preferência ou com botão de WhatsApp');
    if (name.startsWith('destaques-modelo-')) {
      if (whatsappLinks.length) throw new Error('Destaques ainda redirecionam para WhatsApp');
      if (name === 'destaques-modelo-2' && html.includes('Ativar Serviço de Concierge')) throw new Error('Concierge ainda aparece nos destaques');
    }
    if (name === 'servicos-modelo-2' && !html.includes('Concierge VIP')) throw new Error('Concierge VIP ausente dos serviços');
    if (name === 'troca-publica-2' && html.includes('Avaliação de Alto Padrão')) throw new Error('Selo antigo ainda aparece na avaliação de troca');
    if (name.startsWith('modelo-') && (html.includes('Voltar ao Topo') || html.includes('Auto-Dealership'))) throw new Error('Texto genérico ou atalho antigo presente');
    if (name.startsWith('modelo-') && ((html.match(/data-vehicle-id=/g) || []).length !== 4 || (html.match(/class="store-featured-badge"/g) || []).length !== 4)) throw new Error('Página inicial deve apresentar quatro veículos com selo de destaque');
    if (name === 'modelo-3' && html.includes('Conheça a loja e nossa equipe')) throw new Error('Página inicial do Expert ainda tem o atalho para Sobre nós');
    if (name === 'portal' && html.includes('a-la-carte-title')) throw new Error('Ferramentas à la carte ainda presentes no portal');
    if (name.startsWith('modelo-') || name.startsWith('sobre-modelo-')) {
      if (html.includes('data-store-highlight=') || ['Carros entregues com sucesso', 'Veículos periciados', 'Pré-análise de crédito', 'Veículos disponíveis'].some(label => html.includes(label))) throw new Error('Indicadores antigos ainda presentes');
      if (html.includes('Pedido de visita') || html.includes('Visitas e showroom')) throw new Error('Navegação antiga de visitas ainda presente');
      if (!html.replace(/<[^>]*>/g, ' ').replace(/\\s+/g, ' ').includes('Sobre Nós e Contato')) throw new Error('Página institucional ausente');
    }
    if (name.startsWith('sobre-modelo-') && (!html.includes('data-store-photo=') || html.includes('type="date"'))) throw new Error('Página institucional sem foto ou com agendamento');
    if (name.startsWith('sobre-modelo-') && (html.includes('Vamos conversar') || html.includes('Foto ilustrativa') || html.includes('Redimensionada, sem outras alterações.'))) throw new Error('Atalho ou legenda de demonstração ainda aparece na página institucional');
    if (name.startsWith('sobre-modelo-')) {
      const visibleText = html.replace(/<[^>]*>/g, ' ');
      const dealership = props.dealership;
      for (const value of [dealership.telefone, dealership.whatsappFormatado, dealership.email, dealership.cnpj, dealership.endereco.logradouro, ...Object.values(dealership.horarios)]) {
        const encoded = renderToString(React.createElement(React.Fragment, null, value));
        if (visibleText.split(encoded).length - 1 !== 1) throw new Error('Informação de contato ausente ou duplicada: ' + value);
      }
    }
    if (name.startsWith('card-modelo-')) {
      if (whatsappLinks.length || html.includes('Enviar proposta')) throw new Error('Card mantém ação de proposta ou contato externo duplicada');
      if (!html.includes('Visualizar anúncio') || !['Ano', 'Quilometragem', 'Câmbio', 'Combustível'].every(label => html.includes(label))) throw new Error('Informações ou CTA do card incorretos');
      if (!html.includes('data-card-details=') || !html.includes(renderToString(React.createElement(React.Fragment, null, props.vehicle.cambio)))) throw new Error('Card sem informações organizadas do veículo');
      if (!html.includes('store-vehicle-price')) throw new Error('Card sem classe de tipografia dedicada para o preço');
      if (props.vehicle.opcionais?.length && !html.includes('Opcionais em destaque')) throw new Error('Card não apresenta os opcionais cadastrados');
    }
    if (name.startsWith('anuncio-')) {
      if (!html.includes('store-vehicle-price')) throw new Error('Anúncio sem classe de tipografia dedicada para o preço');
      if (whatsappLinks.length || html.includes('Tirar dúvidas')) throw new Error('Contato externo permanece no anúncio');
      if (html.includes('data-ad-tool="laudo"') || html.includes('data-ad-tool="galeria"')) throw new Error('Laudo ou galeria duplicada ainda aparecem no anúncio');
      const count = getVehicleGallery(props.vehicle).length;
      if (!html.includes(count ? 'Foto 1 de ' + count : 'Sem fotos cadastradas')) throw new Error('Contador da galeria incorreto');
      if (count > 1 && !html.includes('Ver foto ' + count + ' de ' + count)) throw new Error('Navegação de fotos incompleta');
      if (html.includes('Foto ilustrativa do modelo') || html.includes('Redimensionada, sem outras alterações.')) throw new Error('Legenda de demonstração ainda aparece na galeria');
      if (html.includes('data-financing-vehicle=') !== Boolean(props.initialFinancing)) throw new Error('Montagem inicial do simulador público incorreta');
      if (html.includes('data-concierge-vehicle=') || html.includes('<textarea')) throw new Error('Chat fechado está sendo montado antecipadamente');
      if (html.includes('data-feature="vehicle-360"') || html.includes('data-ad-tool="360"')) throw new Error('Giro 360° não deve aparecer no anúncio');
      const services = html.indexOf('data-vehicle-services=');
      const tools = html.indexOf('data-vehicle-tools=');
      const gallery = html.indexOf('Foto 1 de ');
      const financing = html.indexOf('data-financing-vehicle=');
      if (gallery >= 0 && services <= gallery) throw new Error('Serviços não estão no final do anúncio');
      if (services < 0 || !html.includes('Contato e agendamento') || !html.includes('Simular financiamento deste veículo')) throw new Error('Contato ou financiamento fora do final do anúncio');
      if (tools <= services || !html.includes('data-vehicle-gallery=')) throw new Error('Ferramentas fora do final do anúncio ou galeria principal ausente');
      if (html.includes('data-ad-tool=') && html.slice(tools).includes('aria-expanded="true"')) throw new Error('Ferramentas adicionais abertas antes do clique');
      if (html.includes('Enviar proposta')) throw new Error('Botão de proposta ainda aparece no anúncio');
    }
    console.log('OK:', name);
  } catch (error) { console.error('FALHA:', name, error.message); process.exitCode = 1; }
}
for (const [key, route] of Object.entries(merchantRoutes)) {
  if (!route.component) continue;
  try {
    const html = renderToString(React.createElement(AuthProvider, null,
      React.createElement(TierProvider, { tier: 3 }, React.createElement(route.component, {
        storeKey: 'qa', defaultVehicles: [], vehicles: [], onNavigateTo: () => {}
      }))));
    if (!html.length) throw new Error('Seção vazia');
    console.log('OK:', key);
  } catch (error) { console.error('FALHA:', key, error.message); process.exitCode = 1; }
}
`;
const result = buildSync({ stdin: { contents: source, resolveDir: process.cwd(), loader: 'jsx' },
  bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'silent', loader: { '.jpg': 'dataurl', '.css': 'empty' },
  define: { 'import.meta.env.BASE_URL': JSON.stringify('/Sites-modelo/auto-dealership/'), 'import.meta.env.VITE_MERCHANT_DEMO': 'true' },
});
new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, { exports: {} }, {});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const scenarios = [
  ['auto-dealership', 'normal'], ['luxury-dealership', 'normal'], ['popular-dealership', 'normal'],
  ['auto-dealership', 'motion'], ['auto-dealership', 'legacy-media'], ['auto-dealership', 'no-media'], ['auto-dealership', 'invalid-storage'],
  ['popular-dealership', 'invalid-favorites'], ['popular-dealership', 'legacy-favorites'],
  ['auto-dealership', 'lan-http'],
  ['auto-dealership', 'legacy-staff'], ['popular-dealership', 'invalid-account'],
  ['auto-dealership', 'staff-entry'], ['luxury-dealership', 'staff-entry'], ['popular-dealership', 'staff-entry'],
];
for (const [model, scenario] of scenarios) {
  const storeKey = { 'auto-dealership': 'autoelite', 'luxury-dealership': 'drivenow', 'popular-dealership': 'apexluxury' }[model];
  const fullFlow = scenario === 'normal' || scenario === 'lan-http';
  const directory = path.resolve('dist', model);
  const html = fs.readFileSync(path.join(directory, 'index.html'), 'utf8');
  const panelCss = fs.readdirSync(path.join(directory, 'assets')).filter(file => /^MerchantPanel-.*\.css$/.test(file)).map(file => fs.readFileSync(path.join(directory, 'assets', file), 'utf8')).join('\n');
  assert(panelCss.includes('merchant-modal-card-in') && panelCss.includes('merchant-modal-card-out') && panelCss.includes('data-merchant-view') && panelCss.includes('merchant-sidebar-section-content') && panelCss.includes('prefers-reduced-motion'), `Animações do painel ausentes: ${model}`);
  const siteCss = fs.readdirSync(path.join(directory, 'assets')).filter(file => /^index-.*\.css$/.test(file)).map(file => fs.readFileSync(path.join(directory, 'assets', file), 'utf8')).join('\n');
  assert(siteCss.includes('public-modal-card-in') && siteCss.includes('public-modal-card-out') && siteCss.includes('store-mobile-navigation') && siteCss.includes('data-store-disclosure') && siteCss.includes('prefers-reduced-motion'), `Animações da loja ausentes: ${model}`);
  const entry = html.match(/<script[^>]+src="([^"]+)"/)?.[1];
  assert(entry, `Entrada não encontrada: ${model}`);
  const failures = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => failures.push(error.message));
  virtualConsole.on('error', (...args) => failures.push(args.map(String).join(' ')));
  const origin = scenario === 'lan-http' ? 'http://192.168.1.10' : 'https://carlswilson22.github.io';
  const dom = new JSDOM(html, { url: `${origin}/Sites-principal/${model}/${scenario === 'staff-entry' ? '#painel-lojista' : ''}`, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole });
  const { window } = dom;
  // O JSDOM não carrega folhas adicionadas pelo pré-carregamento de módulos do Vite.
  const appendHead = window.document.head.appendChild.bind(window.document.head);
  window.document.head.appendChild = element => {
    const result = appendHead(element);
    if (element.tagName === 'LINK' && element.rel === 'stylesheet') {
      const pathname = new URL(element.href, window.location.href).pathname;
      const file = path.join(directory, pathname.split(`/${model}/`)[1] || '');
      window.setTimeout(() => element.dispatchEvent(new window.Event(fs.existsSync(file) && fs.statSync(file).isFile() ? 'load' : 'error')), 0);
    }
    return result;
  };
  window.TextEncoder = TextEncoder;
  if (scenario === 'lan-http') Object.defineProperty(window, 'crypto', { value: undefined });
  const openedWindows = [];
  window.open = (...args) => { openedWindows.push(args); return null; };
  window.matchMedia = query => ({ matches: scenario !== 'motion' && query.includes('prefers-reduced-motion'), media: query, ...(scenario === 'legacy-media' ? { addListener() {}, removeListener() {} } : { addEventListener() {}, removeEventListener() {} }) });
  if (scenario === 'no-media') delete window.matchMedia;
  if (scenario === 'invalid-storage') window.localStorage.setItem('store_vehicles_autoelite', '{invalid');
  if (scenario === 'invalid-favorites') window.localStorage.setItem('apexluxury_favorites_v1', '{"invalid":true}');
  if (scenario === 'legacy-favorites') window.localStorage.setItem('drivenow_favorites_v1', '[1,"1",999,2]');
  if (scenario === 'legacy-staff') window.sessionStorage.setItem('merchant_demo_user', JSON.stringify({ id: 1, role: 'proprietario', email: 'proprietario@demo.invalid', demo: true }));
  if (scenario === 'invalid-account') window.sessionStorage.setItem(`store_access_${storeKey}`, '{invalid');
  const windowScrollCalls = [];
  const elementScrollCalls = [];
  window.scrollTo = (...args) => windowScrollCalls.push(args);
  window.HTMLElement.prototype.scrollTo = function (options) {
    elementScrollCalls.push({ element: this, ...options });
    this.scrollTop = options.top;
  };
  window.fetch = async input => {
    const url = new URL(String(input), window.location.href);
    const file = path.join(directory, url.pathname.split(`/${model}/`)[1] || '');
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { failures.push(`Recurso indisponível: ${url.pathname}`); return new Response('', { status: 404 }); }
    return new Response(fs.readFileSync(file));
  };
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.addEventListener('error', event => failures.push(event.error?.stack || event.message));
  const context = dom.getInternalVMContext();
  const modules = new Map();
  function moduleFor(filename) {
    if (modules.has(filename)) return modules.get(filename);
    const source = fs.readFileSync(filename, 'utf8');
    const module = new vm.SourceTextModule(source, {
      context, identifier: filename,
      initializeImportMeta(meta) { meta.url = pathToFileURL(filename).href; },
      async importModuleDynamically(specifier, referencing) {
        const imported = moduleFor(path.resolve(path.dirname(referencing.identifier), specifier));
        if (imported.status === 'unlinked') await imported.link(link);
        if (imported.status === 'linked') await imported.evaluate();
        return imported;
      },
    });
    modules.set(filename, module);
    return module;
  }
  const link = (specifier, referencing) => moduleFor(path.resolve(path.dirname(referencing.identifier), specifier));
  const document = window.document;
  let initialAdId;
  let initialAdPhotos;
  const buttons = () => [...document.querySelectorAll('button')];
  const button = text => buttons().find(item => item.textContent.trim() === text);
  const wait = async predicate => {
    const deadline = Date.now() + 4000;
    while (!predicate() && !failures.length && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(failures.length, 0, failures.join('\n'));
    assert(predicate(), `Estado não encontrado: ${model} (${scenario})`);
  };
  const loginForm = () => document.querySelector('form[aria-label="Login da loja"]');
  const favoriteShortcut = () => document.querySelector('button[aria-label="Ver carros favoritos"]');
  const changeField = async (field, value) => {
    const prototype = field instanceof window.HTMLSelectElement ? window.HTMLSelectElement.prototype : field instanceof window.HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field, value);
    field.dispatchEvent(new window.Event(field instanceof window.HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
  };
  const setLoginFields = async (email, password) => {
    await wait(() => loginForm());
    const form = loginForm();
    for (const [name, value] of Object.entries({ email, password })) {
      const input = form.elements.namedItem(name);
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  };
  const submitLogin = async (email, password, failure = false) => {
    await setLoginFields(email, password);
    const form = loginForm();
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    await wait(() => failure ? form.querySelector('[role="alert"]') : !loginForm());
  };
  const signInStaff = async role => {
    window.location.hash = '#painel-lojista';
    await wait(() => loginForm());
    assert.equal(document.querySelector('[data-account-theme]').dataset.accountTheme, { 'auto-dealership': 'classic', 'luxury-dealership': 'editorial', 'popular-dealership': 'workspace' }[model]);
    assert(!button('Criar conta'), 'O acesso da equipe nao deve oferecer cadastro de clientes');
    assert.equal(loginForm().elements.namedItem('email').value, '');
    assert.equal(loginForm().elements.namedItem('password').value, '');
    await setLoginFields('cliente@demo.invalid', 'Cliente@2026');
    document.querySelector('button[aria-label="Mostrar senha"]').click();
    await wait(() => loginForm().elements.namedItem('password').type === 'text');
    assert.equal(loginForm().elements.namedItem('password').value, 'Cliente@2026');
    document.querySelector('button[aria-label="Ocultar senha"]').click();
    await wait(() => loginForm().elements.namedItem('password').type === 'password');
    button('Esqueceu a senha?').click();
    await wait(() => document.querySelector('section[aria-label="Recuperar acesso"]'));
    assert(document.querySelector('section[aria-label="Recuperar acesso"]').textContent.includes('administrador da loja'));
    button('Voltar ao login').click();
    await wait(() => loginForm());
    assert.equal(loginForm().elements.namedItem('password').type, 'password');
    await submitLogin('cliente@demo.invalid', 'Cliente@2026', true);
    assert.equal(window.sessionStorage.getItem(`store_access_${storeKey}`), null, 'Cliente nao pode acessar o painel');
    await submitLogin('proprietario@demo.invalid', 'senha-incorreta', true);
    assert.equal(window.sessionStorage.getItem(`store_access_${storeKey}`), null, 'Senha incorreta abriu sessao');
    await submitLogin(`${role}@demo.invalid`, 'Demonstracao@2026');
    await wait(() => button('Contratos & Termos'));
    assert.equal(JSON.parse(window.sessionStorage.getItem(`store_access_${storeKey}`)).user.role, role);
    assert.equal(document.querySelector('main h1')?.textContent.trim(), 'Painel de Controle');
    assert.equal(document.querySelector('[data-merchant-panel]')?.dataset.merchantTheme, { autoelite: 'classic', drivenow: 'editorial', apexluxury: 'workspace' }[storeKey]);
    const profiles = document.querySelector('select[aria-label="Perfil de acesso"]');
    assert(profiles);
    assert.deepEqual([...profiles.options].map(option => option.value), ['proprietario', 'gerente', 'atendente']);
    assert.equal(profiles.value, role);
  };
  const switchStaffRole = async role => {
    const profiles = document.querySelector('select[aria-label="Perfil de acesso"]');
    await changeField(profiles, role);
    await wait(() => JSON.parse(window.sessionStorage.getItem(`store_access_${storeKey}`))?.user.role === role
      && document.querySelector('nav[aria-label="Navegação do painel"] button[aria-current="page"]')?.textContent.trim() === 'Início & Indicadores'
      && document.querySelector('main h1')?.textContent === 'Painel de Controle');
    const session = JSON.parse(window.sessionStorage.getItem(`store_access_${storeKey}`));
    assert.equal(session.user.email, `${role}@demo.invalid`, 'Troca manteve a identidade anterior');
    assert.equal(session.storeKey, storeKey, 'Troca mudou a loja da sessão');
    assert.equal(document.querySelector('select[aria-label="Perfil de acesso"]').value, role);
    assert(button('Simulador de financiamento') && button('Contratos & Termos'), 'Perfil sem ferramentas essenciais de atendimento');
    if (role !== 'proprietario') for (const label of ['Financeiro & Margens', 'DRE & Comissões Vendedores', 'Auditoria & LGPD']) assert(!button(label), `Perfil ${role} recebeu ${label}`);
    if (role === 'atendente') for (const label of ['Métricas do Site', 'Consignação', 'Contratos avançados e aditivos', 'Funil de Vendas & Giro']) assert(!button(label), `Atendente recebeu ${label}`);
  };
  const signOut = async () => {
    const staffExit = document.querySelector('button[aria-label="Encerrar Sess\u00e3o"]');
    assert(staffExit, 'Botao de saida da equipe ausente');
    staffExit.click();
    await wait(() => loginForm());
    assert.equal(window.sessionStorage.getItem(`store_access_${storeKey}`), null);
    assert.equal(window.location.hash, '#painel-lojista');
  };
  try {
    const root = moduleFor(path.join(directory, entry.slice(entry.lastIndexOf('/assets/') + 1)));
    await root.link(link);
    await root.evaluate();
    if (scenario === 'staff-entry') {
      await wait(() => loginForm());
      assert(!document.querySelector('nav[aria-label="Navegação do painel"]'), 'Endereço reservado abriu o painel sem autenticação');
      await signInStaff('atendente');
      document.querySelector('button[aria-label="Ver vitrine da loja"]').click();
      await wait(() => document.querySelector('[data-store-layout]'));
      assert.equal(window.location.hash, '');
      document.querySelector('button[aria-label="Painel do lojista"]').click();
      await wait(() => button('Contratos & Termos'));
      assert.equal(window.location.hash, '#painel-lojista', 'Voltar ao painel não preservou o endereço reservado');
      await signOut();
      assert(!document.querySelector('nav[aria-label="Navegação do painel"]'), 'Painel continuou aberto após sair');
      console.log(`OK: ${model} (endereço reservado, acesso da equipe e saída)`);
      continue;
    }
    await wait(() => document.querySelector('[data-store-layout]'));
    assert(document.querySelector('#root h1'), `Página em branco: ${model}`);
    if (scenario === 'normal') {
      await wait(() => document.querySelectorAll('[data-vehicle-id] [data-vehicle-photo]').length >= 5);
      const cards = [...document.querySelectorAll('[data-vehicle-id]')];
      assert.equal(cards.filter(card => card.textContent.includes('Destaque')).length, 2, 'A vitrine deve apresentar dois destaques');
      for (const photo of document.querySelectorAll('[data-vehicle-id] [data-vehicle-photo]')) {
        assert(photo.querySelector('img') && !photo.textContent.trim(), 'Foto do cartão contém informações sobrepostas');
        assert(!photo.querySelector('[aria-pressed]'), 'Ações rápidas devem ficar fora da foto');
      }
    }
    const mobileMenu = document.querySelector('button[aria-label="Abrir menu"]');
    assert(mobileMenu && mobileMenu.getAttribute('aria-expanded') === 'false', 'Menu móvel não iniciou fechado');
    mobileMenu.click();
    await wait(() => mobileMenu.getAttribute('aria-expanded') === 'true');
    assert.equal(document.querySelector('nav[aria-label="Navegação principal"]')?.dataset.open, 'true', 'Menu do site não iniciou a abertura');
    const mobileNav = document.getElementById(mobileMenu.getAttribute('aria-controls'));
    assert(mobileNav && mobileNav.querySelector('[aria-current="page"]'), 'Menu móvel não exibe navegação e página ativa');
    const aboutButton = [...mobileNav.querySelectorAll('button')].find(item => item.textContent.trim() === 'Sobre Nós e Contato');
    const favorites = favoriteShortcut();
    if (model === 'auto-dealership') assert(!favorites, 'Modelo sem favoritos recebeu o atalho');
    else {
      assert.equal(document.querySelectorAll('button[aria-label="Ver carros favoritos"]').length, 1, 'Atalho de favoritos duplicado');
      assert(aboutButton && aboutButton.nextElementSibling === favorites, 'Favoritos não está à direita de Sobre Nós e Contato');
    }
    const storeFooter = document.querySelector('[data-store-theme] > footer');
    assert(storeFooter && !/cnpj|endere[cç]o|hor[aá]rio|telefone/i.test(storeFooter.textContent) && !storeFooter.querySelector('a[href^="mailto:"],a[href^="tel:"]'), 'Rodapé contém informações da loja');
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait(() => mobileMenu.getAttribute('aria-expanded') === 'false');
    if (fullFlow) {
      aboutButton.click();
      await wait(() => document.querySelector('[aria-label="Informações de contato da loja"]'));
      assert(document.querySelector('[aria-label="Informações de contato da loja"]').textContent.includes('CNPJ'), 'CNPJ ausente da página Sobre Nós e Contato');
      button('Início').click();
      await wait(() => document.querySelectorAll('[data-vehicle-id]').length >= 5);
    }
    assert(!button('Entrar') && !document.querySelector('button[aria-label="Painel do lojista"]'), 'Visitante nao deve ver login ou painel');
    assert(!document.querySelector('select[aria-label="Perfil de acesso"]'), 'Visitante recebeu perfis da equipe');
    if (model === 'popular-dealership') {
      assert(!document.querySelector('a[href="#explorar-enterprise"]'), 'Atalho de rolagem continua na abertura');
      for (const label of ['Comparar escolhas', 'Meus favoritos']) assert(!buttons().find(item => item.textContent.includes(label)), `Atalho não foi movido para o estoque: ${label}`);
      assert(favoriteShortcut() && favoriteShortcut().dataset.favoritesCount === '0', 'Visitante não recebeu o atalho de favoritos vazio');
      if (fullFlow) {
        favoriteShortcut().click();
        await wait(() => document.querySelector('h1')?.textContent.includes('Meus Ve\u00edculos Salvos'));
        assert(!loginForm(), 'Favoritos exigiu login');
        button('Estoque').click();
        await wait(() => buttons().find(item => item.textContent.includes('Comparar escolhas')));
        buttons().find(item => item.textContent.includes('Comparar escolhas')).click();
        await wait(() => document.querySelector('[data-comparison-stage="selection"]'));
        assert(!loginForm(), 'Comparação ainda exige login');
        const guestDialog = () => document.querySelector('[data-comparison-stage]');
        const guestCompare = () => [...guestDialog().querySelectorAll('button')].find(item => /^Comparar veículos \(/.test(item.textContent.trim()));
        assert(guestCompare().disabled);
        guestDialog().querySelector('input[type="checkbox"]:not(:checked)').click();
        await wait(() => guestCompare().textContent.includes('(1)'));
        guestDialog().querySelector('input[type="checkbox"]:not(:checked)').click();
        await wait(() => !guestCompare().disabled);
        guestCompare().click();
        await wait(() => guestDialog()?.dataset.comparisonStage === 'results');
        assert.equal(guestDialog().querySelectorAll('[data-comparison-vehicle]').length, 2);
        assert.equal(window.sessionStorage.getItem(`store_access_${storeKey}`), null, 'Comparação pública criou uma sessão');
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
        await wait(() => !guestDialog());
        console.log('OK: Enterprise (visitante compara dois veículos sem login)');
        button('Início').click();
        await wait(() => document.querySelector('[data-store-layout]'));
      }
    } else if (model === 'luxury-dealership') {
      assert(favoriteShortcut() && favoriteShortcut().dataset.favoritesCount === '0', 'Expert (DriveNow) sem o atalho de favoritos para o visitante');
    } else assert(!favoriteShortcut(), 'Atalho de favoritos apareceu em modelo sem essa função');
    if (scenario === 'legacy-favorites') {
      assert.equal(window.localStorage.getItem('drivenow_favorites_v1'), '[1,"1",999,2]', 'Preferências antigas foram alteradas sem login');
    }
    const ads = buttons().filter(item => item.textContent.includes('Visualizar anúncio'));
    assert(ads.length >= 5, `Vitrine incompleta: ${model}`);
    const cardWhatsappLinks = [...document.querySelectorAll('[data-vehicle-id] a[href*="wa.me"]')];
    assert.equal(cardWhatsappLinks.length, 0, 'Cartões ainda redirecionam para o WhatsApp');
    assert(buttons().filter(item => item.textContent.trim() === 'Enviar proposta').length >= 5, 'Cartões sem acesso às propostas');
    if (fullFlow) {
      buttons().find(item => item.textContent.trim() === 'Enviar proposta').click();
      await wait(() => document.querySelector('[data-vehicle-ad] [data-proposal-chat] textarea'));
      assert(!loginForm(), 'Enviar proposta exigiu login');
      document.querySelector('button[title="Fechar (Esc)"]').click();
      await wait(() => !document.querySelector('[data-vehicle-ad]'));
    }
    ads[0].click();
    await wait(() => document.querySelector('[role="dialog"]'));
    if (fullFlow) {
      const originalMotionPreference = window.matchMedia;
      window.matchMedia = () => ({ matches: false });
      assert.equal(document.querySelector('[role="dialog"]').closest('[data-public-modal]')?.dataset.phase, 'open', 'Anúncio sem transição de abertura');
      document.querySelector('button[title="Fechar (Esc)"]').click();
      await wait(() => document.querySelector('[role="dialog"]')?.closest('[data-public-modal]')?.dataset.phase === 'closing');
      await wait(() => !document.querySelector('[role="dialog"]'));
      window.matchMedia = originalMotionPreference;
      ads[0].click();
      await wait(() => document.querySelector('[role="dialog"]'));
      let vehicleAd = document.querySelector('[role="dialog"]');
      const firstId = vehicleAd.dataset.vehicleId;
      const otherVehicle = vehicleAd.querySelector('[data-other-vehicle-id]');
      assert(otherVehicle, 'Outros anúncios não estão disponíveis');
      const otherId = otherVehicle.dataset.otherVehicleId;
      otherVehicle.click();
      await wait(() => document.querySelector('[data-vehicle-ad]')?.dataset.vehicleId === otherId);
      vehicleAd = document.querySelector('[data-vehicle-ad]');
      vehicleAd.querySelector(`[data-other-vehicle-id="${firstId}"]`).click();
      await wait(() => document.querySelector('[data-vehicle-ad]')?.dataset.vehicleId === firstId);
      vehicleAd = document.querySelector('[data-vehicle-ad]');
      elementScrollCalls.length = 0;
      const mainGallery = vehicleAd.querySelector('[data-vehicle-gallery]');
      initialAdId = vehicleAd.dataset.vehicleId;
      const counter = mainGallery?.querySelector('[role="status"]')?.textContent;
      initialAdPhotos = Number(counter?.match(/de (\d+)/)?.[1] || 0);
      const galleryPhoto = mainGallery?.querySelector('[data-gallery-photo]');
      assert(galleryPhoto?.querySelector('img') && !galleryPhoto.textContent.trim() && !galleryPhoto.querySelector('button'), 'Foto principal contém informações ou controles sobrepostos');
      if (initialAdPhotos > 1) {
        mainGallery.querySelector('button[aria-label="Próxima foto"]').click();
        await wait(() => mainGallery.querySelector('[role="status"]')?.textContent.includes('Foto 2 de'));
        mainGallery.querySelector('button[aria-label="Foto anterior"]').click();
        await wait(() => mainGallery.querySelector('[role="status"]')?.textContent.includes('Foto 1 de'));
      }
      const tools = vehicleAd.querySelector('[data-vehicle-tools]');
      const services = vehicleAd.querySelector('[data-vehicle-services]');
      assert(mainGallery && tools && services, 'Anúncio sem galeria ou ferramentas');
      assert(services.compareDocumentPosition(tools) & window.Node.DOCUMENT_POSITION_FOLLOWING, 'Ferramentas não estão no final do anúncio');
      const controls = [...tools.querySelectorAll('[data-ad-tool]')];
      const panelFor = control => document.getElementById(control.getAttribute('aria-controls'));
      const scroller = vehicleAd.querySelector('[data-vehicle-ad-scroll]');
      const toolsRow = tools.querySelector('[data-ad-tool-controls]');
      assert(scroller && toolsRow, 'Anúncio sem área de rolagem ou linha das ferramentas');
      assert.equal(elementScrollCalls.length, 0, 'Abrir o anúncio iniciou rolagem sem escolher uma ferramenta');
      const pageScrollCount = windowScrollCalls.length;
      const pagePosition = { x: window.scrollX, y: window.scrollY };
      scroller.getBoundingClientRect = () => ({ top: 100 });
      toolsRow.getBoundingClientRect = () => ({ top: 100 + 900 - scroller.scrollTop });
      const controlTop = control => 888 + controls.indexOf(control) * 48;
      for (const control of controls) {
        control.getBoundingClientRect = () => ({ top: 100 + 900 + controls.indexOf(control) * 48 - scroller.scrollTop });
        panelFor(control).getBoundingClientRect = () => ({ top: 100 + 1100 - scroller.scrollTop });
        assert.equal(control.nextElementSibling, panelFor(control), 'Painel não está logo abaixo da sua linha vertical');
      }
      assert.equal(vehicleAd.querySelectorAll('[data-ad-facts] > div').length, 4, 'Resumo inicial sem as quatro informações essenciais');
      assert(vehicleAd.querySelector('[data-ad-contact] button')?.textContent.includes('Enviar proposta'), 'Ação de proposta ausente no rodapé');
      assert(!vehicleAd.querySelector('[data-ad-contact] a[href*="wa.me"]'), 'Anúncio ainda redireciona ao WhatsApp');
      assert(!vehicleAd.querySelector('[data-ad-tool="laudo"], [data-ad-tool="galeria"]'), 'Laudo ou galeria duplicada continuam no anúncio');
      assert(controls.length > 0 && controls.every(control => control.getAttribute('aria-expanded') === 'false' && panelFor(control).hidden && !panelFor(control).childElementCount), 'Ferramentas carregadas antes do clique');
      for (const control of controls) {
        const panel = panelFor(control);
        control.click();
        await wait(() => control.getAttribute('aria-expanded') === 'true' && !panel.hidden && panel.childElementCount > 0);
        await wait(() => elementScrollCalls.at(-1)?.top === 1088 && document.activeElement === panel.querySelector('[data-close-ad-tool]'));
        assert.equal(elementScrollCalls.at(-1).element, scroller, 'Ferramenta rolou fora do anúncio');
        assert.equal(elementScrollCalls.at(-1).behavior, 'auto', 'Rolagem ignorou movimento reduzido');
        assert(mainGallery.isConnected && mainGallery.querySelector('img'), 'Ferramenta substituiu as fotos principais');
        if (control.dataset.adTool === 'tco') {
          await changeField(panel.querySelector('input[type="range"]'), '1800');
          await wait(() => panel.textContent.includes('1800 km/mês'));
        }
        control.click();
        await wait(() => control.getAttribute('aria-expanded') === 'false' && panel.hidden);
        await wait(() => elementScrollCalls.at(-1)?.top === controlTop(control) && document.activeElement === control);
        if (control.dataset.adTool === '360') assert.equal(panel.childElementCount, 0, 'Visualizador 360° continuou ativo após fechar');
        control.click();
        await wait(() => control.getAttribute('aria-expanded') === 'true' && !panel.hidden);
        await wait(() => elementScrollCalls.at(-1)?.top === 1088 && document.activeElement === panel.querySelector('[data-close-ad-tool]'));
        if (control.dataset.adTool === 'tco') assert.equal(panel.querySelector('input[type="range"]').value, '1800', 'Fechar a TCO apagou a simulação');
        panel.querySelector('[data-close-ad-tool]').click();
        await wait(() => panel.hidden);
        await wait(() => elementScrollCalls.at(-1)?.top === controlTop(control) && document.activeElement === control);
      }
      if (controls.length > 1) {
        controls[0].click();
        await wait(() => !panelFor(controls[0]).hidden);
        controls.at(-1).click();
        await wait(() => panelFor(controls[0]).hidden && !panelFor(controls.at(-1)).hidden);
        controls.at(-1).click();
        await wait(() => panelFor(controls.at(-1)).hidden);
        await wait(() => document.activeElement === controls.at(-1));
      }
      const previousMedia = window.matchMedia;
      window.matchMedia = () => ({ matches: false });
      controls[0].click();
      await wait(() => elementScrollCalls.at(-1)?.top === 1088 && elementScrollCalls.at(-1)?.behavior === 'smooth');
      panelFor(controls[0]).querySelector('[data-close-ad-tool]').click();
      await wait(() => elementScrollCalls.at(-1)?.top === controlTop(controls[0]) && document.activeElement === controls[0]);
      window.matchMedia = previousMedia;
      // Framer Motion restaura a posição ao medir height:auto; a restauração
      // é aceitável desde que não altere a posição da página de fundo.
      for (const args of windowScrollCalls.slice(pageScrollCount)) {
        const x = typeof args[0] === 'object' ? args[0].left ?? pagePosition.x : args[0];
        const y = typeof args[0] === 'object' ? args[0].top ?? pagePosition.y : args[1];
        assert.equal(x, pagePosition.x, 'Ferramenta alterou a posição horizontal da página');
        assert.equal(y, pagePosition.y, 'Ferramenta rolou a página por trás do anúncio');
      }
      assert(!loginForm(), 'Ferramenta pública do anúncio exigiu login');
      console.log(`OK: ${model} (ferramentas, rolagem ao abrir e fechar, foco e movimento reduzido)`);
      const ad = document.querySelector('[role="dialog"]');
      const assertNoWhatsapp = () => {
        const contacts = [...ad.querySelectorAll('a[href]')].filter(link => ['wa.me', 'api.whatsapp.com', 'web.whatsapp.com'].includes(new URL(link.href).hostname));
        assert.equal(contacts.length, 0, 'Anúncio ainda contém WhatsApp');
      };
      assertNoWhatsapp();
      ad.querySelector('[data-ad-service="chat"]').click();
      await wait(() => ad.querySelector('[data-proposal-chat] textarea'));
      assert(!loginForm(), 'Proposta pública exigiu login');
      const proposal = ad.querySelector('[data-proposal-chat]');
      await changeField(proposal.querySelector('input'), 'Cliente Teste');
      await changeField(proposal.querySelector('textarea'), 'Minha proposta de teste');
      proposal.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => proposal.textContent.includes('Minha proposta de teste'));
      const storedProposal = JSON.parse(window.localStorage.getItem(`store_leads_${storeKey}`)).find(lead => lead.source === 'proposta_site');
      assert.equal(String(storedProposal.vehicle_id), ad.dataset.vehicleId);
      assert.equal(storedProposal.messages[0].text, 'Minha proposta de teste');
      assertNoWhatsapp();
      button('Simular financiamento deste veículo').click();
      await wait(() => document.querySelector('[data-financing-vehicle]'));
      assert(!loginForm(), 'Simulador exigiu login');
      assertNoWhatsapp();
      assert(!ad.querySelector('[data-financing-vehicle] a[href*="wa.me"]'), 'Simulador criou outro botão de WhatsApp no anúncio');
      assert.equal(document.querySelector('[data-financing-vehicle]').dataset.financingVehicle, ad.dataset.vehicleId, 'Login perdeu o contexto do veículo');
      assert(!document.querySelector('button[aria-label="Painel do lojista"]'), 'Cliente autenticado recebeu o painel');
      const financing = ad.querySelector('[data-financing-vehicle]');
      const bankOptions = [...financing.querySelectorAll('input[type="radio"]')];
      assert.deepEqual(bankOptions.map(input => input.value), ['condicao-a', 'condicao-b', 'condicao-c'], 'Anúncio sem as três condições');
      assert(bankOptions.every(input => input.labels.length === 1) && new Set(bankOptions.map(input => input.name)).size === 1, 'Condições sem grupo de seleção acessível');
      for (const label of ['Condição A', 'Condição B', 'Condição C', '1,42% a.m.', '1,45% a.m.', '1,49% a.m.', 'taxas ilustrativas']) assert(financing.textContent.includes(label), `Simulador sem ${label}`);
      assert.equal(financing.dataset.financingBank, 'condicao-a');
      const payment = () => Number(financing.querySelector('[data-monthly-payment]').dataset.monthlyPayment);
      const entry = financing.querySelector('input[id$="-entry"]');
      const slider = financing.querySelector('input[id$="-entry-range"]');
      const initialEntry = Number(entry.value);
      const initialPayment = payment();
      const price = Number(slider.max) / 0.8;
      for (const bank of bankOptions.slice(1)) {
        bank.click();
        await wait(() => financing.dataset.financingBank === bank.value);
        assert(payment() > initialPayment, 'Trocar a condição não recalculou a parcela');
        assert.equal(Number(entry.value), initialEntry, 'Trocar a condição alterou a entrada');
      }
      financing.querySelector('[data-entry-ratio="0.5"]').click();
      await wait(() => Number(entry.value) === Math.round(price * 0.5 * 100) / 100);
      assert.equal(slider.value, entry.value, 'Slider e campo de entrada estão divergentes');
      assert(payment() < initialPayment, 'Aumentar a entrada não reduziu a parcela');
      await changeField(slider, '0');
      await wait(() => entry.value === '0');
      const longTermPayment = payment();
      financing.querySelector('button[aria-label="Prazo de 12 meses"]').click();
      await wait(() => financing.querySelector('button[aria-label="Prazo de 12 meses"]').getAttribute('aria-pressed') === 'true');
      assert(payment() > longTermPayment, 'Trocar o prazo não recalculou a parcela');
      const shortTermPayment = payment();
      assert(!financing.querySelector('[data-financing-costs]').open, 'Custos detalhados ocuparam a tela antes de serem solicitados');
      assert(financing.querySelector('[data-monthly-payment]').textContent.includes('••••'), 'Parcela apareceu antes de enviar os dados');
      const simulationForm = financing.querySelector('form[aria-label="Enviar simulação de financiamento"]');
      assert(simulationForm && !simulationForm.querySelector('button[type="submit"]').disabled);
      await changeField(simulationForm.querySelector('input[autocomplete="name"]'), 'Cliente de Teste');
      await changeField(simulationForm.querySelector('input[type="tel"]'), '(61) 99999-1234');
      simulationForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => simulationForm.querySelector('[role="alert"]'));
      assert(!JSON.parse(window.localStorage.getItem(`store_leads_${storeKey}`) || '[]').some(item => item.phone === '(61) 99999-1234'), 'Simulação foi enviada sem consentimento');
      simulationForm.querySelector('input[type="checkbox"]').click();
      simulationForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      simulationForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => financing.textContent.includes('Simulação registrada.'));
      assert(!financing.querySelector('[data-monthly-payment]').textContent.includes('••••'), 'Parcela não apareceu após o envio');
      const savedLead = JSON.parse(window.localStorage.getItem(`store_leads_${storeKey}`))[0];
      assert.equal(savedLead.source, 'simulador_financiamento');
      assert.equal(String(savedLead.vehicle_id), ad.dataset.vehicleId);
      assert.equal(savedLead.simulation_data.parcelas, 12);
      assert.equal(savedLead.simulation_data.valorParcela, shortTermPayment);
      assert.equal(savedLead.simulation_data.banco, 'Condição C');
      assert.equal(savedLead.phone, '(61) 99999-1234');
      assert.equal(JSON.parse(window.localStorage.getItem(`store_leads_${storeKey}`)).filter(item => item.phone === '(61) 99999-1234').length, 1, 'Cliques simultâneos duplicaram a simulação');
      button('Simular financiamento deste veículo').click();
      await wait(() => button('Simular financiamento deste veículo').getAttribute('aria-expanded') === 'false');
      button('Simular financiamento deste veículo').click();
      await wait(() => button('Simular financiamento deste veículo').getAttribute('aria-expanded') === 'true');
      assert.equal(financing.dataset.financingBank, 'condicao-c', 'Reabrir apagou a condição selecionada');
      assert.equal(payment(), shortTermPayment, 'Reabrir apagou os valores da simulação');
      const openAdSections = () => ad.querySelectorAll('[data-ad-tool][aria-expanded="true"], [data-ad-service][aria-expanded="true"]').length;
      assert.equal(openAdSections(), 1, 'Financiamento ficou aberto junto com outra seção');
      ad.querySelector('[data-ad-service="chat"]').click();
      await wait(() => ad.querySelector('[data-ad-service="chat"]').getAttribute('aria-expanded') === 'true');
      assert.equal(openAdSections(), 1, 'Abrir atendimento não fechou o financiamento');
      controls[0].click();
      await wait(() => controls[0].getAttribute('aria-expanded') === 'true');
      assert.equal(openAdSections(), 1, 'Abrir ficha técnica não fechou o atendimento');
      button('Simular financiamento deste veículo').click();
      await wait(() => ad.querySelector('[data-ad-service="financing"]').getAttribute('aria-expanded') === 'true');
      assert.equal(openAdSections(), 1, 'Abrir financiamento não fechou os detalhes técnicos');
      assert.equal(payment(), shortTermPayment, 'Trocar de seção apagou a simulação');
      assertNoWhatsapp();
      if (model === 'popular-dealership') {
        const ad = document.querySelector('[role="dialog"]');
        button('Alerta de Preço').click();
        await wait(() => document.querySelector('button[aria-label="Fechar alerta de preço"]'));
        assert.equal(document.querySelectorAll('[role="dialog"]').length, 2, 'Alerta substituiu indevidamente o anúncio');
        const photo = ad.querySelector('img').getAttribute('src');
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight' }));
        assert.equal(ad.querySelector('img').getAttribute('src'), photo, 'Galeria mudou sob outro modal');
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
        await wait(() => document.querySelectorAll('[role="dialog"]').length === 1);
        assert(ad.isConnected && document.body.style.overflow === 'hidden', 'Esc fechou também o anúncio');
        button('Alerta de Preço').click();
        await wait(() => document.querySelector('button[aria-label="Fechar alerta de preço"]'));
        const alert = [...document.querySelectorAll('[role="dialog"]')].at(-1);
        const form = alert.querySelector('form');
        form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => alert.querySelector('[role="alert"]'));
        assert.equal(openedWindows.length, 0, 'Preço sem contato abriu o WhatsApp');
        for (const [selector, value] of [['input[type="text"]', 'Cliente de Teste'], ['input[type="tel"]', '(61) 90000-0000']]) {
          const input = form.querySelector(selector);
          Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
          input.dispatchEvent(new window.Event('input', { bubbles: true }));
        }
        await new Promise(resolve => setTimeout(resolve, 20));
        assert(form.checkValidity(), 'Preço inicial não passa na própria validação');
        const savedLeads = window.localStorage.getItem('store_leads_apexluxury');
        window.localStorage.setItem('store_leads_apexluxury', '{invalid');
        form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => alert.querySelector('[role="alert"]')?.textContent.includes('Não foi possível registrar'));
        assert(!alert.querySelector('[role="status"]') && alert.querySelector('a[href*="wa.me"]'), 'Falha no registro confirmou sucesso ou perdeu o contato alternativo');
        if (savedLeads === null) window.localStorage.removeItem('store_leads_apexluxury');
        else window.localStorage.setItem('store_leads_apexluxury', savedLeads);
        form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => alert.querySelector('[role="status"]'));
        assert.equal(openedWindows.length, 1);
        assert.equal(JSON.parse(window.localStorage.getItem('store_leads_apexluxury')).filter(item => item.source === 'alerta_preco').length, 1, 'Alerta duplicou o contato');
        assert(alert.textContent.includes('Continue no WhatsApp') && !alert.textContent.includes('Você será avisado'), 'Alerta promete notificação automática');
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
        await wait(() => document.querySelectorAll('[role="dialog"]').length === 1);
        openedWindows.length = 0;
        assert(ad.isConnected, 'Fechar o alerta deve preservar o anúncio');
      }
    }
    document.querySelector('button[title="Fechar (Esc)"]').click();
    await wait(() => !document.querySelector('[role="dialog"]'));
    if (fullFlow) {
      button('Agenda').click();
      await wait(() => document.querySelector('form[data-booking-form]'));
      assert(!loginForm(), 'Agenda exigiu login');
      const booking = document.querySelector('form[data-booking-form]');
      button('Test drive').click();
      const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
      const day = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
      await changeField(booking.querySelector('input[type="date"]'), day);
      await changeField(booking.querySelectorAll('select')[1], '10:00');
      await changeField(booking.querySelector('input[autocomplete="name"]'), 'Visitante Agenda');
      await changeField(booking.querySelector('input[type="tel"]'), '(61) 98888-1234');
      booking.querySelector('input[type="checkbox"]').click();
      booking.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => booking.querySelector('[role="status"]')?.textContent.includes('Solicitação registrada'));
      const entry = JSON.parse(window.localStorage.getItem(`store_leads_${storeKey}`)).find(item => item.name === 'Visitante Agenda');
      assert.equal(entry.simulation_data.booking.type, 'test_drive');
      assert(!loginForm(), 'Agendamento criou exigência de login');
    }
    button('Sobre Nós e Contato').click();
    await wait(() => document.querySelector('[data-store-photo]'));
    assert.equal(document.querySelectorAll('a[href^="mailto:"]').length, 1, 'Contato duplicado na página institucional');
    assert.equal(document.querySelectorAll('a[href^="https://wa.me/"]').length, 0, 'Número da loja duplica o contato do formulário');
    assert.equal(document.querySelector('form[data-store-inquiry] button[type="submit"]').textContent.trim(), 'Tenho interesse');
    if (fullFlow) {
      const inquiry = document.querySelector('form[data-store-inquiry]');
      assert(inquiry, 'Formulário institucional ausente');
      inquiry.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => inquiry.querySelector('[role="alert"]'));
      assert.equal(openedWindows.length, 0, 'Contato inválido abriu o WhatsApp');
      for (const [name, value] of Object.entries({ nome: 'Cliente de Teste', telefone: '(61) 90000-0000' })) {
        const input = inquiry.elements.namedItem(name);
        const prototype = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, value);
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      }
      await new Promise(resolve => setTimeout(resolve, 20));
      inquiry.querySelector('input[type="checkbox"]').click();
      inquiry.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => inquiry.querySelector('[role="status"]'));
      assert.equal(openedWindows.length, 0, 'Formulário curto abriu WhatsApp sem solicitação');
      const storeKey = inquiry.dataset.storeInquiry;
      const leads = JSON.parse(window.localStorage.getItem(`store_leads_${storeKey}`));
      assert(leads.some(lead => lead.name === 'Cliente de Teste' && lead.source === 'formulario_site'), 'Contato não acompanha a loja no painel');
      assert.equal(inquiry.querySelector('[role="alert"]'), null);
      assert(inquiry.querySelector('[role="status"]').textContent.includes('Contato registrado'), 'Confirmação de contato incorreta');
      inquiry.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await new Promise(resolve => setTimeout(resolve, 20));
      assert.equal(openedWindows.length, 0, 'Contato abriu conversa duplicada');
      assert.equal(JSON.parse(window.localStorage.getItem(`store_leads_${storeKey}`)).filter(lead => lead.name === 'Cliente de Teste' && lead.source === 'formulario_site').length, 1, 'Formulário duplicou o contato');
      if (model === 'popular-dealership') {
        const address = [...document.querySelectorAll('details')].find(item => item.querySelector('summary')?.textContent.includes('Endereço'));
        assert(address && !address.open, 'Diretório de contato indisponível');
        address.querySelector('summary').click();
        await wait(() => address.open);
        const sectionLinks = [...document.querySelectorAll('nav[aria-label="Nesta página"] a')];
        assert(sectionLinks.length && sectionLinks.every(link => document.getElementById(link.hash.slice(1))), 'Navegação institucional aponta para uma seção ausente');
      }
    }
    button('Início').click();
    await wait(() => document.querySelector('[data-store-layout]'));
    if (fullFlow && model === 'auto-dealership') {
      const input = document.querySelector('form[role="search"] input');
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'HB20');
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 20));
      document.querySelector('form[role="search"]').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => !document.querySelector('[data-store-layout]'));
      const results = [...document.querySelectorAll('[data-vehicle-id]')];
      assert(results.length && results.every(item => item.textContent.includes('HB20')), 'Busca inicial não acompanha o estoque');
    }
    if (fullFlow && model !== 'auto-dealership') {
      button('Serviços').click();
      await wait(() => document.querySelector('h1')?.textContent === 'Serviços da loja');
      buttons().find(item => item.textContent.includes('Financiamento')).click();
      await wait(() => document.querySelector('h1')?.textContent === 'Simulador de financiamento');
      assert(document.querySelector('[data-financing-vehicle]'), 'Atalho de financiamento abriu uma tela vazia');
      button('Serviços').click();
      await wait(() => buttons().find(item => item.textContent.includes('Avaliação de troca')));
      buttons().find(item => item.textContent.includes('Avaliação de troca')).click();
      await wait(() => document.querySelector('form input[name="marca"]'));
      const tradeForm = document.querySelector('form input[name="marca"]').closest('form');
      for (const [name, value] of Object.entries({ nome: 'Cliente Troca', telefone: '(61) 99999-4321', marca: 'Fiat', modelo: 'Argo' })) {
        await changeField(tradeForm.querySelector(`[name="${name}"]`), value);
      }
      tradeForm.querySelector('input[name="consent"]').click();
      const previousLeads = window.localStorage.getItem(`store_leads_${storeKey}`);
      window.localStorage.setItem(`store_leads_${storeKey}`, '{invalid');
      tradeForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => tradeForm.querySelector('[role="alert"]'));
      assert(!tradeForm.querySelector('[role="status"]') && tradeForm.querySelector('a[href*="wa.me"]'), 'Falha na avaliação perdeu o contato alternativo ou confirmou sucesso');
      if (previousLeads === null) window.localStorage.removeItem(`store_leads_${storeKey}`);
      else window.localStorage.setItem(`store_leads_${storeKey}`, previousLeads);
      openedWindows.length = 0;
      tradeForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => tradeForm.textContent.includes('Solicitação registrada'));
      assert(JSON.parse(window.localStorage.getItem(`store_leads_${storeKey}`)).some(lead => lead.name === 'Cliente Troca' && lead.source === 'avaliacao_troca'), 'Avaliação não registrou o contato no painel');
      assert(tradeForm.querySelector('a[href*="wa.me"]'), 'Avaliação sem alternativa quando o WhatsApp é bloqueado');
      assert.equal(openedWindows.length, 1, 'Avaliação não abriu uma única conversa');
      openedWindows.length = 0;
      console.log(`OK: ${model} (atalhos de serviços e avaliação de troca)`);
      button('Início').click();
      await wait(() => document.querySelector('[data-store-layout]'));
    }
    if (fullFlow && model === 'luxury-dealership') {
      button('Estoque').click();
      await wait(() => buttons().find(item => item.textContent.includes('Meus favoritos')));
      assert.equal(favoriteShortcut().dataset.favoritesCount, '0', 'Expert começou com favoritos');
      for (let index = 0; index < 2; index += 1) {
        document.querySelector('button[aria-label="Salvar nos favoritos"]').click();
        await wait(() => favoriteShortcut().dataset.favoritesCount === String(index + 1));
      }
      assert.equal(JSON.parse(window.localStorage.getItem(`customer_favorites_${storeKey}_visitante`)).length, 2, 'Favoritos do visitante não foram persistidos');
      buttons().find(item => item.textContent.includes('Meus favoritos')).click();
      await wait(() => document.querySelector('h1')?.textContent.includes('Meus Veículos Salvos'));
      const savedExpert = document.querySelectorAll('[data-vehicle-id]').length;
      assert.equal(savedExpert, 2, 'Favoritos do Expert não abriram os dois veículos salvos');
      document.querySelector('button[aria-label="Remover dos favoritos"]').click();
      await wait(() => document.querySelectorAll('[data-vehicle-id]').length === savedExpert - 1);
      button('Estoque').click();
      await wait(() => buttons().find(item => item.textContent.includes('Meus favoritos')));
      assert.equal(favoriteShortcut().dataset.favoritesCount, '1', 'Atalho do cabeçalho não acompanha os favoritos do Expert');
      assert(buttons().find(item => item.textContent.includes('Meus favoritos')).textContent.endsWith('1'), 'Atalho do estoque não acompanha os favoritos do Expert');
      document.querySelector('button[aria-label="Remover dos favoritos"]').click();
      await wait(() => favoriteShortcut().dataset.favoritesCount === '0');
      console.log('OK: DriveNow (favoritos: salvar, abrir, remover e contagem)');
    }
    if (fullFlow && model === 'popular-dealership') {
      button('Serviços').click();
      await wait(() => document.querySelector('h1')?.textContent === 'Serviços da loja');
      assert(!button('Favoritos') && !button('Comparar veículos'), 'Serviços preservou cópias dos atalhos do estoque');
      buttons().find(item => item.textContent.includes('Consultor virtual')).click();
      await wait(() => document.querySelector('h1')?.textContent === 'Atendimento Enterprise Veículos');
      assert(document.querySelector('textarea'), 'Atendimento não abriu para receber uma mensagem');
      assert(!document.querySelector('main').textContent.includes('DriveNow'), 'Atendimento mostra o nome de outra loja');
      button('Estoque').click();
      await wait(() => buttons().find(item => item.textContent.includes('Comparar escolhas')));
      for (let index = 0; index < 2; index += 1) {
        document.querySelector('button[aria-label="Salvar nos favoritos"]').click();
        await wait(() => favoriteShortcut().dataset.favoritesCount === String(index + 1));
      }
      assert.equal(JSON.parse(window.localStorage.getItem(`customer_favorites_${storeKey}_visitante`)).length, 2, 'Favoritos do visitante não foram persistidos');
      buttons().find(item => item.textContent.includes('Meus favoritos')).click();
      await wait(() => document.querySelector('h1')?.textContent.includes('Meus Veículos Salvos'));
      const saved = document.querySelectorAll('[data-vehicle-id]').length;
      assert(saved > 0, 'Atalho não abriu os veículos favoritos');
      document.querySelector('button[aria-label="Remover dos favoritos"]').click();
      await wait(() => document.querySelectorAll('[data-vehicle-id]').length === saved - 1);
      button('Estoque').click();
      await wait(() => buttons().find(item => item.textContent.includes('Meus favoritos')));
      assert(favoriteShortcut().dataset.favoritesCount === String(saved - 1), 'Atalho do perfil não acompanha os favoritos');
      assert(buttons().find(item => item.textContent.includes('Meus favoritos')).textContent.endsWith(String(saved - 1)), 'Atalho do estoque não acompanha os favoritos');
      const filters = document.querySelector('[aria-label="Filtros do estoque"]');
      const select = filters.querySelector('select');
      select.value = select.options[1].value;
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
      await wait(() => document.querySelectorAll('[data-vehicle-id]').length < 6);
      const selected = select.value;
      assert([...document.querySelectorAll('[data-vehicle-id]')].every(item => item.textContent.toUpperCase().includes(selected.toUpperCase())), 'Filtro da vitrine não atualiza os veículos');
      button('Limpar filtros').click();
      await wait(() => document.querySelectorAll('[data-vehicle-id]').length === 6);
      const search = filters.querySelector('input');
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(search, 'nenhum-veiculo-encontrado');
      search.dispatchEvent(new window.Event('input', { bubbles: true }));
      await wait(() => button('Limpar busca'));
      assert.equal(document.querySelectorAll('[data-vehicle-id]').length, 0);
      button('Limpar busca').click();
      await wait(() => document.querySelectorAll('[data-vehicle-id]').length === 6);
      const compare = document.querySelector('button[aria-label="Comparar este veículo"]') || document.querySelector('button[aria-label="Remover da comparação"]');
      const before = buttons().find(item => item.textContent.includes('Comparar escolhas')).textContent;
      compare.click();
      await wait(() => buttons().find(item => item.textContent.includes('Comparar escolhas')).textContent !== before);
      for (let index = 0; index < 3; index += 1) {
        document.querySelector('button[aria-label="Comparar este veículo"]').click();
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert(buttons().find(item => item.textContent.includes('Comparar escolhas')).textContent.endsWith('3'), 'Limite de comparação foi ultrapassado');
      assert(document.querySelector('[role="status"]').textContent.includes('Você pode comparar até 3'), 'Comparação não explicou o limite');
      buttons().find(item => item.textContent.includes('Comparar escolhas')).click();
      const comparisonDialog = () => document.querySelector('[data-comparison-stage]');
      const submitComparison = () => buttons().find(item => /^Comparar veículos \(/.test(item.textContent.trim()));
      await wait(() => comparisonDialog()?.dataset.comparisonStage === 'selection');
      assert(document.querySelector('main h1').textContent.includes('Explore as possibilidades'), 'Comparação retirou o usuário do estoque');
      assert.equal(document.body.style.overflow, 'hidden', 'Janela não bloqueia a rolagem de fundo');
      const removeChoice = () => comparisonDialog().querySelector('button[aria-label^="Remover "]');
      removeChoice().click();
      await wait(() => submitComparison().textContent.includes('(2)'));
      button('Cancelar').click();
      await wait(() => !comparisonDialog());
      assert(buttons().find(item => item.textContent.includes('Comparar escolhas')).textContent.endsWith('3'), 'Cancelar alterou as escolhas anteriores');
      buttons().find(item => item.textContent.includes('Comparar escolhas')).click();
      await wait(() => comparisonDialog()?.dataset.comparisonStage === 'selection');
      removeChoice().click();
      await wait(() => submitComparison().textContent.includes('(2)'));
      removeChoice().click();
      await wait(() => submitComparison().disabled);
      const choose = () => comparisonDialog().querySelector('input[type="checkbox"]:not(:checked):not(:disabled)');
      choose().click();
      await wait(() => !submitComparison().disabled);
      const comparisonSearch = comparisonDialog().querySelector('input[type="search"]');
      await changeField(comparisonSearch, 'nenhum-veiculo-comparavel');
      assert(comparisonDialog().textContent.includes('Nenhum veículo encontrado'));
      assert.equal(comparisonDialog().querySelectorAll('input[type="checkbox"]').length, 0);
      button('Limpar busca da comparação').click();
      await wait(() => choose());
      submitComparison().click();
      await wait(() => comparisonDialog()?.dataset.comparisonStage === 'results');
      assert.equal(comparisonDialog().querySelectorAll('[data-comparison-vehicle]').length, 2);
      assert.equal(comparisonDialog().querySelectorAll('details').length, 5);
      assert(comparisonDialog().querySelector('details').open, 'Preço não começa expandido');
      assert(comparisonDialog().textContent.includes('Resumo das escolhas'));
      buttons().find(item => item.textContent.includes('Adicionar 3º veículo')).click();
      await wait(() => comparisonDialog()?.dataset.comparisonStage === 'selection');
      choose().click();
      await wait(() => submitComparison().textContent.includes('(3)'));
      assert([...comparisonDialog().querySelectorAll('input[type="checkbox"]:not(:checked)')].every(field => field.disabled), 'Seleção ultrapassa três veículos');
      submitComparison().click();
      await wait(() => comparisonDialog()?.querySelectorAll('[data-comparison-vehicle]').length === 3);
      comparisonDialog().querySelectorAll('summary')[1].click();
      assert(comparisonDialog().querySelectorAll('details')[1].open, 'Seção de quilometragem não expande');
      comparisonDialog().querySelector('button').focus();
      window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
      await wait(() => !comparisonDialog());
      assert.equal(document.body.style.overflow, '', 'Fechar comparação manteve a página bloqueada');
      buttons().find(item => item.textContent.includes('Comparar escolhas')).click();
      await wait(() => submitComparison());
      submitComparison().click();
      await wait(() => comparisonDialog()?.dataset.comparisonStage === 'results');
      const chosenId = comparisonDialog().querySelector('[data-comparison-vehicle]').dataset.comparisonVehicle;
      button('Ver anúncio').click();
      await wait(() => document.querySelector('[role="dialog"][data-vehicle-id]'));
      await wait(() => !comparisonDialog());
      assert(!comparisonDialog(), 'Anúncio abriu sobre outra janela de comparação');
      assert.equal(document.querySelector('[role="dialog"][data-vehicle-id]').dataset.vehicleId, chosenId);
      document.querySelector('button[title="Fechar (Esc)"]').click();
      await wait(() => !document.querySelector('[role="dialog"]'));
      console.log('OK: Enterprise (comparação em janela, seleção, limite, cancelamento, análise e anúncio)');
    }
    if (fullFlow) {
      button('Início').click();
      await wait(() => document.querySelector('[data-store-layout]'));
      buttons().find(item => item.textContent.includes('Visualizar anúncio')).click();
      await wait(() => document.querySelector('[role="dialog"]'));
      const registrationAd = document.querySelector('[role="dialog"]');
      button('Simular financiamento deste veículo').click();
      await wait(() => document.querySelector('[data-financing-vehicle]'));
      assert(!loginForm(), 'Simulador exigiu conta');
      const guestFinancing = document.querySelector('[data-financing-vehicle]');
      const guestForm = guestFinancing.querySelector('form[aria-label="Enviar simulação de financiamento"]');
      await changeField(guestForm.querySelector('input[autocomplete="name"]'), 'Simulação sem conta');
      await changeField(guestForm.querySelector('input[type="tel"]'), '(61) 97777-0000');
      guestForm.querySelector('input[type="checkbox"]').click();
      guestForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => guestFinancing.textContent.includes('Simulação registrada.'));
      assert.equal(window.sessionStorage.getItem(`store_access_${storeKey}`), null, 'Simulação abriu sessão');
      assert(JSON.parse(window.localStorage.getItem(`store_leads_${storeKey}`)).some(lead => lead.name === 'Simulação sem conta' && lead.simulation_data?.parcelas), 'Simulação pública não gerou contato');
      await signInStaff('atendente');
      button('Contatos e propostas').click();
      await wait(() => document.querySelector('[data-merchant-proposal]'));
      const merchantChat = document.querySelector('[data-merchant-proposal]');
      merchantChat.querySelector('summary').click();
      await changeField(merchantChat.querySelector('textarea'), 'Resposta da loja');
      merchantChat.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => merchantChat.textContent.includes('Resposta da loja'));
      const answered = JSON.parse(window.localStorage.getItem(`store_leads_${storeKey}`)).find(lead => lead.source === 'proposta_site');
      assert.equal(answered.messages.at(-1).sender, 'loja');
      assert.equal(answered.messages.at(-1).text, 'Resposta da loja');
      document.querySelector('button[aria-label="Ver vitrine da loja"]').click();
      await wait(() => document.querySelector('[data-store-layout]'));
      if (!document.querySelector('[data-vehicle-ad]')) {
        const originalCard = document.querySelector(`[data-vehicle-id="${initialAdId}"]`);
        [...originalCard.querySelectorAll('button')].find(item => item.textContent.includes('Visualizar anúncio')).click();
        await wait(() => document.querySelector('[data-vehicle-ad]'));
      }
      const customerAd = document.querySelector('[data-vehicle-ad]');
      assert.equal(customerAd.dataset.vehicleId, initialAdId);
      customerAd.querySelector('[data-ad-service="chat"]').click();
      await wait(() => customerAd.querySelector('[data-proposal-chat]')?.textContent.includes('Resposta da loja'));
      customerAd.querySelector('button[title="Fechar (Esc)"]').click();
      await wait(() => !document.querySelector('[data-vehicle-ad]'));
      window.location.hash = '#painel-lojista';
      await wait(() => document.querySelector('[data-merchant-panel]'));
      button('Agenda e próximas ações').click();
      await wait(() => document.querySelector('[data-merchant-agenda]'));
      assert(!button('Gerenciar contatos e próximas ações'), 'Agenda ainda redireciona para outra tela');
      button('Novo lembrete').click();
      await wait(() => document.querySelector('form[aria-label="Lembrete da agenda"]'));
      let reminderForm = document.querySelector('form[aria-label="Lembrete da agenda"]');
      await changeField(reminderForm.elements.namedItem('title'), 'Revisar documentação');
      await changeField(reminderForm.elements.namedItem('due_at'), '2099-04-12T10:00');
      reminderForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      reminderForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => document.querySelector('[data-merchant-agenda]').textContent.includes('Revisar documentação') && !document.querySelector('form[aria-label="Lembrete da agenda"]'));
      assert.equal(JSON.parse(window.localStorage.getItem(`store_reminders_${storeKey}`)).filter(item => item.title === 'Revisar documentação').length, 1, 'Envios simultâneos duplicaram o lembrete');
      button('Editar').click();
      await wait(() => document.querySelector('form[aria-label="Lembrete da agenda"]'));
      reminderForm = document.querySelector('form[aria-label="Lembrete da agenda"]');
      await changeField(reminderForm.elements.namedItem('title'), 'Confirmar documentação');
      reminderForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => document.querySelector('[data-merchant-agenda]').textContent.includes('Confirmar documentação') && !document.querySelector('form[aria-label="Lembrete da agenda"]'));
      button('Início & Indicadores').click();
      await wait(() => !document.querySelector('[data-merchant-agenda]'));
      button('Agenda e próximas ações').click();
      await wait(() => document.querySelector('[data-merchant-agenda]')?.textContent.includes('Confirmar documentação'));
      button('Concluir').click();
      await wait(() => document.querySelector('[data-merchant-agenda] details summary')?.textContent.includes('Lembretes concluídos'));
      button('Reabrir').click();
      await wait(() => button('Concluir'));
      button('Excluir').click();
      await wait(() => !document.querySelector('[data-merchant-agenda]').textContent.includes('Confirmar documentação'));
      const leadSelect = document.querySelector('select[aria-label="Contato para próxima ação"]');
      assert(leadSelect.options.length > 1, 'Agenda não oferece contatos para uma próxima ação');
      await changeField(leadSelect, leadSelect.options[1].value);
      const leadSection = leadSelect.closest('section');
      leadSection.querySelector('summary').click();
      await changeField(leadSection.querySelector('input:not([type])'), 'Acompanhar proposta');
      await changeField(leadSection.querySelector('input[type="datetime-local"]'), '2099-04-12T10:00');
      [...leadSection.querySelectorAll('button')].find(item => item.textContent.trim() === 'Salvar ação').click();
      await wait(() => document.querySelector('[data-merchant-agenda]').textContent.includes('Acompanhar proposta'));
      leadSection.querySelector('summary').click();
      [...leadSection.querySelectorAll('button')].find(item => item.textContent.trim() === 'Remover').click();
      await wait(() => !document.querySelector('[data-merchant-agenda]').textContent.includes('Acompanhar proposta'));
      console.log(`OK: ${model} (criar, editar, concluir, reabrir e excluir lembretes; próxima ação de contato)`);
      const notification = document.querySelector('button[aria-label*="novas simulações de financiamento"]');
      assert(notification, 'Painel não avisou sobre a simulação recebida');
      notification.click();
      await wait(() => document.querySelector('main h1')?.textContent.includes('Contatos')
        && document.querySelector('main').textContent.includes('Condição C')
        && document.querySelector('main').textContent.includes('(61) 99999-1234'));
      assert(!button('Cadastrar cliente'), 'Contato mantém cadastro duplicado');
      button('Criar contrato').click();
      await wait(() => button('Gerar Documento'));
      assert(button('Gerar Documento').form.querySelector('input[type="text"]').value, 'Contrato não recebeu os dados do contato');
      document.querySelector('button[aria-label="Fechar emissão de documento"]').click();
      button('Contatos e propostas').click();
      await wait(() => document.querySelector('main h1')?.textContent.includes('Contatos'));
      const panelMenuToggle = document.querySelector('button[aria-label="Abrir menu de navegação"]');
      assert.equal(panelMenuToggle.getAttribute('aria-expanded'), 'false');
      panelMenuToggle.click();
      await wait(() => panelMenuToggle.getAttribute('aria-expanded') === 'true');
      assert.equal(document.querySelector('#merchant-navigation')?.dataset.open, 'true', 'Menu móvel não iniciou a abertura');
      window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await wait(() => panelMenuToggle.getAttribute('aria-expanded') === 'false');
      assert.equal(document.querySelector('#merchant-navigation')?.dataset.open, 'false', 'Menu móvel não iniciou o fechamento');
      button('Estoque de Veículos').click();
      await wait(() => document.querySelector(`[data-inventory-vehicle-id="${initialAdId}"]`));
      button('Cadastrar Veículo').click();
      await wait(() => button('Salvar Veículo'));
      const platePanel = document.querySelector('[data-plate-lookup]');
      assert.equal(Boolean(platePanel), model !== 'auto-dealership', 'Cadastro por placa deve aparecer no DriveNow e no Enterprise');
      if (platePanel) {
        await changeField(platePanel.querySelector('input'), 'ZZZ9999');
        button('Consultar placa').click();
        await wait(() => platePanel.textContent.includes('Nenhuma amostra'));
        await changeField(platePanel.querySelector('input'), 'BRA2E19');
        button('Consultar placa').click();
        await wait(() => document.querySelector('[data-plate-result]')?.textContent.includes('Pendência administrativa'));
        await changeField(platePanel.querySelector('input'), 'abc-1234');
        button('Consultar placa').click();
        await wait(() => document.querySelector('[data-plate-result]'));
        const lookupText = document.querySelector('[data-plate-result]').textContent;
        for (const expected of ['situações simuladas', 'Roubo/furto: Nenhum registro', 'Restrições: Nenhuma pendência', 'Leilão: Sem histórico']) assert(lookupText.includes(expected), `Consulta sem ${expected}`);
        assert(!lookupText.includes('Amostra fictícia'));
        assert(button('Aplicar preço ao anúncio').disabled, 'Preço aplicado antes da seleção do veículo');
        button('Preencher dados do veículo').click();
        await wait(() => platePanel.textContent.includes('Dados preenchidos'));
        assert(!button('Aplicar preço ao anúncio').disabled);
        button('Aplicar preço ao anúncio').click();
        await wait(() => [...button('Salvar Veículo').form.querySelectorAll('input')].some(input => input.value === '142500'));
        await changeField(button('Salvar Veículo').form.elements.namedItem('km'), '10000');
        await changeField(button('Salvar Veículo').form.elements.namedItem('ownership_type'), 'proprio');
        await changeField(button('Salvar Veículo').form.elements.namedItem('status'), 'disponivel');
        button('Salvar Veículo').form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => !button('Salvar Veículo'));
        const savedPlate = JSON.parse(window.localStorage.getItem(`store_vehicles_${storeKey}`)).find(car => car.plate === 'ABC1234');
        assert.equal(savedPlate?.price, 142500, 'Veículo ou preço da amostra não persistiu');
        assert(!('checks' in savedPlate), 'Situações simuladas não devem ser gravadas no anúncio');
        button('Cadastrar Veículo').click();
        await wait(() => document.querySelector('[data-plate-lookup]'));
        await changeField(document.querySelector('[data-plate-lookup] input'), 'ABC1234');
        button('Consultar placa').click();
        await wait(() => button('Preencher dados do veículo'));
        button('Preencher dados do veículo').click();
        await wait(() => document.querySelector('[data-plate-lookup] [role="alert"]')?.textContent.includes('já está cadastrada'));
      }
      button('Salvar Veículo').form.parentElement.querySelector('h2').parentElement.querySelector('button').click();
      await wait(() => !button('Salvar Veículo'));
      button('Cadastrar Veículo').click();
      await wait(() => button('Salvar Veículo'));
      const createForm = button('Salvar Veículo').form;
      createForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => createForm.querySelector('[role="alert"]')?.textContent.includes('Informe marca'));
      assert(button('Salvar Veículo'), 'Cadastro incompleto foi salvo');
      for (const [name, value] of Object.entries({ marca: 'Toyota', version: '2.0 XEi', category: 'sedan', year: '2023/2024', km: '0', transmission: 'Automático', fuel: 'Flex', color: 'Prata', doors: '4', engine: '2.0', power: '177 cv', price: '119900', ownership_type: 'proprio', status: 'disponivel' })) {
        await changeField(createForm.elements.namedItem(name), value);
      }
      await changeField(createForm.querySelector('input[placeholder="Ex: Chevrolet Tracker"]'), 'Veículo de teste do cadastro');
      await changeField(createForm.elements.namedItem('km'), '-1');
      createForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => createForm.querySelector('[role="alert"]')?.textContent.includes('quilometragem'));
      await changeField(createForm.elements.namedItem('km'), '0');
      createForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      createForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => !button('Salvar Veículo'));
      const created = JSON.parse(window.localStorage.getItem(`store_vehicles_${storeKey}`)).filter(car => car.title === 'Veículo de teste do cadastro');
      assert.equal(created.length, 1, 'Envio repetido duplicou o veículo');
      const createdCard = document.querySelector(`[data-inventory-vehicle-id="${created[0].id}"]`);
      assert.equal(createdCard.querySelector('[data-inventory-status]').textContent.trim(), 'Disponível');
      createdCard.querySelector('button[title="Editar Veículo"]').click();
      await wait(() => button('Salvar Veículo'));
      assert.equal(button('Salvar Veículo').form.querySelector('input[placeholder="Ex: Chevrolet Tracker"]').value, 'Veículo de teste do cadastro');
      document.querySelector('button[aria-label="Fechar cadastro de veículo"]').click();
      button('Cadastrar Veículo').click();
      await wait(() => button('Salvar Veículo')?.form.querySelector('input[placeholder="Ex: Chevrolet Tracker"]')?.value === '');
      document.querySelector('button[aria-label="Fechar cadastro de veículo"]').click();
      await wait(() => !button('Salvar Veículo'));
      document.querySelector(`[data-inventory-vehicle-id="${created[0].id}"] button[title="Editar Veículo"]`).click();
      await wait(() => button('Salvar Veículo'));
      const editForm = button('Salvar Veículo').form;
      await changeField(editForm.querySelector('input[placeholder="Ex: Chevrolet Tracker"]'), 'Veículo editado');
      await changeField(editForm.elements.namedItem('status'), 'reservado');
      editForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await wait(() => !button('Salvar Veículo'));
      assert.equal(JSON.parse(window.localStorage.getItem(`store_vehicles_${storeKey}`)).find(car => car.id === created[0].id)?.title, 'Veículo editado', 'Edição não foi salva');
      assert.equal(document.querySelector(`[data-inventory-vehicle-id="${created[0].id}"] [data-inventory-status]`).textContent.trim(), 'Reservado');
      const inventoryCard = document.querySelector(`[data-inventory-vehicle-id="${initialAdId}"]`);
      const visibility = inventoryCard.querySelector('button[aria-label="Ocultar veículo da vitrine"]');
      assert(visibility, 'Controle de visibilidade não está identificado');
      visibility.click();
      await wait(() => inventoryCard.querySelector('button[aria-label="Publicar veículo na vitrine"]'));
      inventoryCard.querySelector('button[aria-label="Publicar veículo na vitrine"]').click();
      await wait(() => inventoryCard.querySelector('button[aria-label="Ocultar veículo da vitrine"]'));
      const photoButton = [...inventoryCard.querySelectorAll('button')].find(item => item.textContent.includes('Fotos ('));
      assert.equal(Number(photoButton.textContent.match(/Fotos \((\d+)\)/)?.[1]), initialAdPhotos, 'Painel e anúncio contam fotos diferentes');
      const previousMotionPreference = window.matchMedia;
      window.matchMedia = () => ({ matches: false });
      photoButton.click();
      await wait(() => document.querySelector('[data-photo-manager]'));
      assert.equal(document.querySelector('[data-photo-manager]').closest('[data-merchant-modal]')?.dataset.phase, 'open', 'Abertura do modal sem transição');
      assert(document.querySelector('[data-photo-manager]').textContent.includes(`${initialAdPhotos} / 20`), 'Gerenciador e anúncio contam fotos diferentes');
      document.querySelector('button[aria-label="Fechar gerenciador de fotos"]').click();
      await wait(() => document.querySelector('[data-photo-manager]')?.closest('[data-merchant-modal]')?.dataset.phase === 'closing');
      await wait(() => !document.querySelector('[data-photo-manager]'));
      window.matchMedia = previousMotionPreference;
      photoButton.click();
      await wait(() => document.querySelector('[data-photo-manager]'));
      document.querySelector('button[aria-label="Fechar gerenciador de fotos"]').click();
      await wait(() => !document.querySelector('[data-photo-manager]'));
      assert(!button('Financeiro & Margens'), 'Atendente recebeu acesso financeiro');
      assert(!button('Contratos avançados e aditivos'), 'Atendente recebeu acesso a contratos avançados');
      assert(button('Simulador de financiamento'), 'Simulador ausente para o atendente');
      const financialSection = button('Simulador de financiamento').closest('details');
      assert(financialSection.open, 'Seção do simulador não começou disponível');
      assert([...financialSection.querySelectorAll('button')].length > 1, 'Seção com apenas uma ferramenta');
      const sidebarMotionPreference = window.matchMedia;
      window.matchMedia = () => ({ matches: false });
      financialSection.querySelector('summary').click();
      await wait(() => financialSection.dataset.expanded === 'false');
      assert(financialSection.open, 'Seção desapareceu antes da animação de fechamento');
      assert.equal(financialSection.querySelector('summary').getAttribute('aria-expanded'), 'false');
      await wait(() => !financialSection.open);
      financialSection.querySelector('summary').click();
      await wait(() => financialSection.open && financialSection.dataset.expanded === 'true');
      assert.equal(financialSection.querySelector('summary').getAttribute('aria-expanded'), 'true');
      window.matchMedia = sidebarMotionPreference;
      button('Contratos & Termos').click();
      await wait(() => button('Emitir Novo Documento'));
      assert(!button('Gerar Documento'), 'Contato antigo reabriu o formulário de contrato');
      assert(!button('Contratos avançados e aditivos'), 'Atendente recebeu acesso a minutas avançadas');
      assert(document.querySelector('h1').textContent.includes('Contratos e Termos'), 'Rota de documentos indisponível ao atendente');
      for (const type of ['compra_venda', 'recibo_sinal', 'vistoria_simples']) {
        button('Emitir Novo Documento').click();
        await wait(() => button('Gerar Documento'));
        const form = button('Gerar Documento').form;
        const vehicle = [...form.querySelectorAll('select')].find(item => [...item.options].some(option => option.textContent.includes('Selecione um veículo')));
        assert(vehicle.options.length > 1, 'Emissão sem acesso ao estoque da loja');
        vehicle.value = vehicle.options[1].value;
        vehicle.dispatchEvent(new window.Event('change', { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 20));
        const documentType = [...form.querySelectorAll('select')].find(item => [...item.options].some(option => option.value === 'compra_venda'));
        documentType.value = type;
        documentType.dispatchEvent(new window.Event('change', { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 20));
        const client = form.querySelector('input[type="text"]');
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(client, 'Cliente de Teste');
        client.dispatchEvent(new window.Event('input', { bubbles: true }));
        const phone = form.querySelector('input[type="tel"]');
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(phone, '(61) 99888-1234');
        phone.dispatchEvent(new window.Event('input', { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 20));
        form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => button('Imprimir / PDF'));
        const records = JSON.parse(window.localStorage.getItem(`store_contracts_${storeKey}`));
        const record = records.find(item => item.type === type && item.clientName === 'Cliente de Teste');
        assert(record?.vehicleTitle && record.doc.html.includes('Cliente de Teste'), 'Documento perdeu cliente ou veículo');
        const clients = JSON.parse(window.localStorage.getItem(`store_clients_${storeKey}`));
        assert.equal(clients.filter(item => item.name === 'Cliente de Teste').length, 1, 'Documentos duplicaram o cadastro do cliente');
        assert.equal(record.clientId, clients.find(item => item.name === 'Cliente de Teste').id, 'Documento não foi vinculado ao cliente');
        for (const otherStore of ['autoelite', 'drivenow', 'apexluxury'].filter(key => key !== storeKey)) assert.equal(window.localStorage.getItem(`store_contracts_${otherStore}`), null, 'Documento gravado em outra loja');
        document.querySelector('button[aria-label="Fechar documento"]').click();
        await wait(() => !button('Imprimir / PDF'));
      }
      let checkedRoutes = 0;
      for (const role of ['atendente', 'gerente', 'proprietario']) {
        if (role !== 'atendente') await switchStaffRole(role);
        const menu = document.querySelector('nav[aria-label="Navegação do painel"]');
        const labels = [...menu.querySelectorAll('button')].map(item => item.textContent.trim());
        assert.equal(labels.includes('Auditoria & LGPD'), role === 'proprietario', 'Auditoria deve estar disponível apenas ao proprietário em todos os modelos');
        assert.equal(new Set(labels).size, labels.length, 'Itens duplicados no menu do painel');
        assert(!labels.includes('Clientes (CRM)') && !labels.includes('Contratos Avançados & Troca'), 'Menu mantém cadastros ou contratos separados');
        assert([...menu.querySelectorAll('details')].every(group => group.querySelectorAll('button').length > 1), 'Menu contém seção com apenas uma ferramenta');
        const icons = [...menu.querySelectorAll('button svg')].map(icon => icon.getAttribute('class'));
        assert.equal(new Set(icons).size, icons.length, 'Menu contém ícones repetidos');
        for (const label of labels) {
          [...menu.querySelectorAll('button')].find(item => item.textContent.trim() === label).click();
          await wait(() => menu.querySelector('button[aria-current="page"]')?.textContent.trim() === label && document.querySelector('main h1'));
          assert(document.querySelector('[data-merchant-view]'), 'Ferramenta sem transição de entrada');
          assert(!document.querySelector('main').textContent.includes('Não foi possível abrir esta seção'), `Rota com erro: ${model}/${role}/${label}`);
          checkedRoutes += 1;
        }
      }
      await switchStaffRole('gerente');
      if (model !== 'auto-dealership') {
        button('Métricas do Site').click();
        await wait(() => document.querySelector('main h1')?.textContent.includes('Métricas'));
        assert(document.querySelector('main').textContent.includes('Visualizações de anúncios') && document.querySelector('main').textContent.includes('Cada abertura do mesmo anúncio conta uma visualização'), 'Métricas não explicam as visualizações repetidas');
        assert(!document.querySelector('main').textContent.includes('Anúncios abertos'), 'Métricas mantiveram o rótulo ambíguo');
        button('Precificador FIPE').click();
        await wait(() => document.querySelector('select[aria-label="Marca / Fabricante"]')?.options.length > 0);
        const brands = document.querySelector('select[aria-label="Marca / Fabricante"]');
        const models = document.querySelector('select[aria-label="Modelo"]');
        assert(brands.options.length > 1 && models.options.length, 'Precificador sem opções do estoque');
        await changeField(brands, brands.options[1].value);
        await wait(() => models.value && models.options.length);
        const reference = document.querySelector('input[aria-label="Valor de referência informado"]');
        const prep = document.querySelector('input[aria-label="Custos de preparação"]');
        const margin = document.querySelector('input[aria-label="Margem alvo"]');
        await changeField(reference, '100000');
        await changeField(prep, '2000');
        await changeField(margin, '0');
        await wait(() => document.querySelector('[data-pricing-max]')?.textContent.includes('98.000'));
        await changeField(margin, '10');
        await wait(() => document.querySelector('[data-pricing-max]')?.textContent.includes('88.000'));
      }
      await switchStaffRole('atendente');
      assert(!document.querySelector('main').textContent.includes('Métricas do Site'), 'Troca de perfil manteve uma tela restrita');
      button('Ver Vitrine').click();
      await wait(() => document.querySelector('[data-store-layout]'));
      document.querySelector('button[aria-label="Painel do lojista"]').click();
      await wait(() => document.querySelector('select[aria-label="Perfil de acesso"]'));
      assert.equal(document.querySelector('select[aria-label="Perfil de acesso"]').value, 'atendente', 'Reabrir painel perdeu o perfil escolhido');
      await switchStaffRole('proprietario');
      if (model === 'popular-dealership') {
        button('Simulador de financiamento').click();
        await wait(() => document.querySelector('main [data-financing-vehicle]'));
        const financing = document.querySelector('main [data-financing-vehicle]');
        const chosenPrice = Number(financing.querySelector('input[id$="-price"]').value);
        await changeField(financing.querySelector('input[id$="-entry"]'), '0');
        await changeField(financing.querySelector('select[id$="-term"]'), '12');
        await changeField(financing.querySelector('input[id$="-rate"]'), '0');
        const expectedPayment = (chosenPrice / 12).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        assert(financing.querySelector('strong').textContent.includes(expectedPayment), 'Simulador não atualiza a parcela');
        const interest = [...financing.querySelectorAll('dl > div')].find(row => row.querySelector('dt').textContent === 'Juros estimados no período');
        assert(/0,00$/.test(interest.querySelector('dd').textContent), 'Simulador com taxa zero adiciona juros');
        button('Estúdio de Stories 1080p').click();
        await wait(() => button('Simular publicação') && !button('Simular publicação').disabled);
        assert(document.querySelector('main').textContent.includes('Conta de exemplo'));
        assert(!document.querySelector('main').textContent.includes('INSTAGRAM_ACCESS_TOKEN'));
        button('Editorial · 3 fotos').click();
        await wait(() => document.querySelector('[data-story-template="showcase_trio"]'));
        assert.equal(document.querySelector('[data-story-template]').querySelectorAll('img').length, 3, 'Layout editorial não mostra três fotos');
        button('Simular publicação').click(); button('Simular publicação')?.click();
        const samplesKey = 'store_tool_samples_' + storeKey;
        await wait(() => button('Ver publicação') && JSON.parse(window.localStorage.getItem(samplesKey))?.stories.length);
        assert(!document.querySelector('[data-publication-id]'), 'Publicar abriu uma janela sem solicitação');
        const publication = JSON.parse(window.localStorage.getItem(samplesKey)).stories[0];
        assert.equal(JSON.parse(window.localStorage.getItem(samplesKey)).stories.length, 1, 'Clique repetido duplicou a publicação');
        assert.equal(publication.story.template, 'showcase_trio');
        const titleField = [...document.querySelectorAll('label')].find(label => label.textContent.includes('Título da arte')).querySelector('input');
        await changeField(titleField, 'Título editado depois');
        assert.equal(JSON.parse(window.localStorage.getItem(samplesKey)).stories[0].story.vehicle.title, publication.story.vehicle.title, 'Edição alterou a publicação salva');
        const savedMotionPreference = window.matchMedia;
        window.matchMedia = () => ({ matches: false });
        button('Ver publicação').click();
        await wait(() => document.querySelector('[role="dialog"][data-publication-id]'));
        assert.equal(document.querySelector('[data-publication-id] h3').textContent, publication.story.vehicle.title);
        assert.equal(document.body.style.overflow, 'hidden', 'Publicação não abriu uma janela visível');
        document.querySelector('button[aria-label="Fechar publicação"]').click();
        await wait(() => document.querySelector('[data-publication-id]')?.closest('[data-merchant-modal]')?.dataset.phase === 'closing');
        button('Ver publicação').click();
        await wait(() => document.querySelector('[data-publication-id]')?.closest('[data-merchant-modal]')?.dataset.phase === 'open');
        await new Promise(resolve => setTimeout(resolve, 280));
        assert(document.querySelector('[data-publication-id]'), 'Reabrir durante a saída fechou a janela novamente');
        assert.equal(document.querySelector('[data-publication-id]').dataset.publicationId, publication.id, 'Botão não reabre a mesma publicação');
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
        await wait(() => !document.querySelector('[data-publication-id]') && document.body.style.overflow === '');
        window.matchMedia = savedMotionPreference;
        button('Consignação').click();
        await wait(() => button('Nova Consignação'));
        button('Nova Consignação').click();
        await wait(() => document.querySelector('select[aria-label="Veículo em consignação"]'));
        const consignmentForm = button('Registrar Consignação').form;
        button('Preencher dados de exemplo').click();
        await wait(() => [...consignmentForm.querySelectorAll('input')].some(field => field.value === '000.000.000-00'));
        const vehicleField = consignmentForm.querySelector('select[aria-label="Veículo em consignação"]');
        await changeField(vehicleField, vehicleField.options[1].value);
        await changeField(consignmentForm.querySelector('input[type="text"]'), 'Consignante de exemplo');
        assert(consignmentForm.checkValidity(), 'Formulário de exemplo não está pronto para envio');
        consignmentForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => !button('Registrar Consignação') && document.querySelector('main').textContent.includes('Consignante de exemplo'));
        button('Contratos & Termos').click();
        await wait(() => button('Contratos avançados e aditivos'));
        button('Contratos avançados e aditivos').click();
        await wait(() => button('Gerar e Emitir Minuta Contratual'));
        button('Gerar e Emitir Minuta Contratual').form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => document.querySelector('iframe[title="Prévia da minuta"]'));
        const contract = JSON.parse(window.localStorage.getItem(samplesKey)).contracts[0];
        assert(document.querySelector('iframe').srcdoc.includes(contract.vehicleTitle));
        assert(document.querySelector('iframe').srcdoc.includes('CLÁUSULA 2ª'));
        const contractType = button('Gerar e Emitir Minuta Contratual').form.querySelector('select');
        await changeField(contractType, 'termo_aditivo');
        const original = document.querySelector('select[aria-label="Contrato original"]');
        await changeField(original, contract.id);
        button('Gerar e Emitir Minuta Contratual').form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => JSON.parse(window.localStorage.getItem(samplesKey)).contracts.length === 2);
        assert(document.querySelector('iframe').srcdoc.includes(contract.code), 'Aditivo sem vínculo à minuta');
        await changeField(contractType, 'consignacao');
        const existingClient = JSON.parse(window.localStorage.getItem(`store_clients_${storeKey}`)).find(item => item.name === 'Cliente de Teste');
        const advancedClient = document.getElementById('advanced-contract-client');
        await changeField(advancedClient, `registered:${existingClient.id}`);
        button('Gerar e Emitir Minuta Contratual').form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => JSON.parse(window.localStorage.getItem(samplesKey)).contracts.length === 3);
        assert(document.querySelector('iframe').srcdoc.includes('Cliente de Teste'), 'Minuta avançada não usou o cliente da carteira');
        await changeField(advancedClient, 'new');
        const advancedForm = button('Gerar e Emitir Minuta Contratual').form;
        const nameInput = [...advancedForm.querySelectorAll('label')].find(label => label.textContent.includes('Nome do cliente')).querySelector('input');
        await changeField(nameInput, 'Novo Cliente Avançado');
        await changeField(advancedForm.querySelector('input[type="tel"]'), '(61) 98765-4321');
        advancedForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => JSON.parse(window.localStorage.getItem(samplesKey)).contracts.length === 4);
        const created = JSON.parse(window.localStorage.getItem(`store_clients_${storeKey}`)).filter(item => item.name === 'Novo Cliente Avançado');
        assert.equal(created.length, 1, 'Minuta avançada não cadastrou o cliente exatamente uma vez');
        assert.equal(JSON.parse(window.localStorage.getItem(samplesKey)).contracts[0].client_id, String(created[0].id));
        assert(document.querySelector('iframe').srcdoc.includes('Novo Cliente Avançado'));
        button('Auditoria & LGPD').click();
        await wait(() => button('Exportar Dados (Art. 18, II)'));
        button('Exportar Dados (Art. 18, II)').form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => button('Baixar arquivo JSON'));
        assert(document.querySelector('main pre').textContent.includes('Marina Oliveira'));
        window.confirm = () => true;
        button('Anonimizar Titular (Art. 18, IV e VI)').click();
        await wait(() => document.querySelector('main').textContent.includes('Cliente de exemplo anonimizado'));
        button('Exportar Dados (Art. 18, II)').form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await wait(() => document.querySelector('main pre')?.textContent.includes('Titular anonimizado'));
        assert(!document.querySelector('main pre').textContent.includes('90000-0000'));
        assert(document.querySelector('main').textContent.includes('STORY_PUBLICADO_NA_PREVIA'));
        button('Estúdio de Stories 1080p').click();
        await wait(() => button('Ver publicação'));
        button('Ver publicação').click();
        await wait(() => document.querySelector('[data-publication-id]'));
        assert.equal(document.querySelector('[data-publication-id]').dataset.publicationId, publication.id, 'Histórico não foi restaurado');
        button('Voltar ao histórico').click();
        await wait(() => !document.querySelector('[data-publication-id]'));
        button('DRE & Comissões Vendedores').click();
        await wait(() => button('Estoque (CSV)'));
        const downloads = [];
        const blobs = [];
        window.URL.createObjectURL = blob => { blobs.push(blob); return 'blob:sample-' + blobs.length; };
        window.URL.revokeObjectURL = () => {};
        window.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
        button('Estoque (CSV)').click();
        assert.equal(downloads.at(-1), 'catalogo-veiculos.csv');
        assert.equal(blobs.at(-1).type, 'text/csv;charset=utf-8');
        assert(button('Resumo 12 meses (CSV)'), 'Resumo financeiro não oferece uma planilha CSV');
        button('Resumo 12 meses (CSV)').click();
        assert.equal(downloads.at(-1), 'resumo_financeiro_12_meses.csv');
        assert.equal(blobs.at(-1).type, 'text/csv;charset=utf-8');
        const financialCsv = await new Promise((resolve, reject) => {
          const reader = new window.FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsText(blobs.at(-1));
        });
        assert(financialCsv.includes('Receita da loja nas vendas registradas') && financialCsv.includes('Demonstração'), 'Planilha não contém os dados financeiros de demonstração');
        assert(!openedWindows.some(([url]) => String(url).includes('/api/tier3/portals/export')), 'Exportação abriu uma rota inexistente');
        console.log('OK: Enterprise (publicação de Story, histórico, consignação, minutas, aditivo e anonimização)');
      }
      await signOut();
      assert(!document.querySelector('nav[aria-label="Navegação do painel"]'), 'Painel continuou montado após sair');
      assert(!document.querySelector('select[aria-label="Perfil de acesso"]'), 'Seletor da equipe continuou disponível após sair');
      console.log(`OK: ${model} (${checkedRoutes} acessos a módulos nos três perfis)`);
    }
    assert.equal(failures.length, 0, failures.join('\n'));
    console.log(`OK: ${model} (${scenario}: inicialização, anúncio, navegação${fullFlow ? ' e documentos do atendente' : ''})`);
  } catch (error) {
    console.error(`FALHA: ${model} (${scenario})\n${error.stack}`);
    process.exitCode = 1;
  } finally { window.close(); }
}

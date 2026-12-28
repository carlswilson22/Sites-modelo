import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import { canAccessMerchantRoute } from '../src/utils/merchantAccess.js';
import {
  MAX_ACTIVE_USERS,
  createDemoAccessUser,
  getDemoAccessOverview,
  listDemoAccessLogs,
  listDemoAccessSessions,
  listDemoAccessUsers,
  resetDemoAccessUserPassword,
  updateDemoAccessUser,
  validateStrongPassword,
  validateUserNameInput
} from '../src/utils/accessControl.js';

const require = createRequire(import.meta.url);

function setupDom(url = 'http://localhost/') {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url, pretendToBeVisual: true });
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    navigator: globalThis.navigator,
    localStorage: globalThis.localStorage,
    sessionStorage: globalThis.sessionStorage,
    HTMLElement: globalThis.HTMLElement,
    Node: globalThis.Node,
    Event: globalThis.Event,
    CustomEvent: globalThis.CustomEvent,
    fetch: globalThis.fetch,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT
  };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  globalThis.localStorage = dom.window.localStorage;
  globalThis.sessionStorage = dom.window.sessionStorage;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.Node = dom.window.Node;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  return {
    dom,
    restore() {
      dom.window.close();
      globalThis.window = prev.window;
      globalThis.document = prev.document;
      Object.defineProperty(globalThis, 'navigator', { value: prev.navigator, configurable: true });
      globalThis.localStorage = prev.localStorage;
      globalThis.sessionStorage = prev.sessionStorage;
      globalThis.HTMLElement = prev.HTMLElement;
      globalThis.Node = prev.Node;
      globalThis.Event = prev.Event;
      globalThis.CustomEvent = prev.CustomEvent;
      globalThis.fetch = prev.fetch;
      globalThis.IS_REACT_ACT_ENVIRONMENT = prev.IS_REACT_ACT_ENVIRONMENT;
    }
  };
}

async function loadAccessBundle({ demoMode }) {
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const { act } = ReactMod;
  const { createRoot } = await import('react-dom/client');
  const source = `
    import React from 'react';
    import { AuthProvider, useAuth } from './packages/merchant-core/src/context/AuthContext.jsx';
    import { TierProvider } from './packages/merchant-core/src/context/TierContext.jsx';
    import { AccessView } from './packages/merchant-core/src/pages/AccessView.jsx';
    import { MerchantSidebar } from './packages/merchant-core/src/components/layout/MerchantSidebar.jsx';
    import { MerchantPanel } from './packages/merchant-core/src/components/layout/MerchantPanel.jsx';
    import { LoginView } from './packages/merchant-core/src/pages/LoginView.jsx';
    export { AuthProvider, useAuth, TierProvider, AccessView, MerchantSidebar, MerchantPanel, LoginView };
  `;
  const compiled = buildSync({
    stdin: { contents: source, resolveDir: process.cwd(), loader: 'jsx' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    logLevel: 'silent',
    external: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    loader: { '.css': 'empty', '.jpg': 'dataurl' },
    define: {
      'import.meta.env.VITE_MERCHANT_DEMO': JSON.stringify(demoMode ? 'true' : 'false')
    }
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(require, mod, mod.exports);
  return { React, createRoot, act, ...mod.exports };
}

const wait = async (check, label, timeout = 3000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const val = check();
    if (val) return val;
    await new Promise(r => setTimeout(r, 15));
  }
  throw new Error(`Tempo esgotado aguardando: ${typeof label === 'function' ? label() : label}`);
};

function setNativeValue(el, value) {
  const win = el.ownerDocument.defaultView;
  const descriptor = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value');
  descriptor.set.call(el, value);
  el.dispatchEvent(new win.Event('input', { bubbles: true }));
  el.dispatchEvent(new win.Event('change', { bubbles: true }));
}

test('Aba Acessos (access) está ativa nos pacotes 1, 2 e 3 para toda a equipe e bloqueada fora dela', () => {
  for (const tier of [1, 2, 3]) {
    for (const role of ['proprietario', 'gerente', 'atendente']) {
      assert.equal(canAccessMerchantRoute('access', tier, role), true);
    }
    assert.equal(canAccessMerchantRoute('access', tier, 'cliente'), false);
    assert.equal(canAccessMerchantRoute('access', tier, 'visitante'), false);
  }
});

test('Validação e regras do modo demonstração isolam dados por loja e impõem hierarquia e teto de 30 usuários', () => {
  assert.ok(validateStrongPassword('curta', 10));
  assert.ok(validateStrongPassword('Senha Com Espaco1', 10));
  assert.ok(validateStrongPassword('semmaiuscula123', 10));
  assert.equal(validateStrongPassword('SenhaForte2026', 10), null);
  assert.ok(validateUserNameInput('<script>alert(1)</script>'));
  assert.equal(validateUserNameInput('Renata Souza'), null);

  const mem = new Map();
  const storage = {
    getItem: k => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, String(v))
  };

  const owner = { id: 1, name: 'Carlos', email: 'proprietario@demo.invalid', role: 'proprietario' };
  const manager = { id: 2, name: 'Renata', email: 'gerente@demo.invalid', role: 'gerente' };
  const attendant = { id: 3, name: 'Lucas', email: 'atendente@demo.invalid', role: 'atendente' };

  assert.equal(getDemoAccessOverview('autoelite', owner, storage).policy.idleTimeoutMinutes, 10);
  assert.ok(Array.isArray(getDemoAccessOverview('autoelite', owner, storage).permissionMatrix));
  assert.ok(Array.isArray(getDemoAccessOverview('autoelite', manager, storage).permissionMatrix));
  assert.equal(getDemoAccessOverview('autoelite', attendant, storage).permissionMatrix, undefined);
  assert.throws(() => listDemoAccessUsers('autoelite', attendant, {}, storage), { status: 403 });
  assert.throws(() => listDemoAccessLogs('autoelite', manager, {}, storage), { status: 403 });
  assert.throws(() => createDemoAccessUser('autoelite', manager, { name: 'Dono Novo', email: 'dn@loja.com', role: 'proprietario' }, storage), { status: 403 });
  assert.throws(() => updateDemoAccessUser('autoelite', manager, 1, { name: 'Alterado', version: 1 }, storage), { status: 403 });
  assert.throws(() => resetDemoAccessUserPassword('autoelite', manager, 1, storage), { status: 403 });

  // Isolamento por loja: criar usuário em autoelite não aparece em drivenow
  const created = createDemoAccessUser('autoelite', manager, { name: 'Ana Gerente', email: 'ana@autoelite.com', role: 'gerente' }, storage);
  assert.equal(created.user.mustChangePassword, true);
  assert.ok(created.temporaryPassword.length >= 12);
  assert.equal(listDemoAccessUsers('drivenow', owner, {}, storage).users.some(u => u.email === 'ana@autoelite.com'), false);

  // Conflito de versão (409)
  assert.throws(() => updateDemoAccessUser('autoelite', owner, created.user.id, { name: 'Dup', version: 999 }, storage), { status: 409 });

  // Escopo de sessões: atendente só vê as próprias
  const attSessions = listDemoAccessSessions('autoelite', attendant, storage).sessions;
  assert.ok(attSessions.every(s => s.userId === 3));
  const mgrSessions = listDemoAccessSessions('autoelite', manager, storage).sessions;
  assert.ok(!mgrSessions.some(s => s.userRole === 'proprietario'));

  // Preencher até 30 usuários ativos
  let cap = created.capacity;
  let n = 1;
  while (cap.activeCount < MAX_ACTIVE_USERS) {
    const res = createDemoAccessUser('autoelite', owner, { name: `Colab ${n}`, email: `c${n}@autoelite.com`, role: 'atendente' }, storage);
    cap = res.capacity;
    n += 1;
  }
  assert.throws(() => createDemoAccessUser('autoelite', owner, { name: 'Extra 31', email: 'extra@autoelite.com', role: 'atendente' }, storage), { status: 409 });
});

test('AccessView em modo demonstração respeita visibilidade por perfil, sidebar nos 3 visuais e modal de senha única', async () => {
  const env = setupDom();
  let React;
  let createRoot;
  let act;
  let root;
  try {
    const mod = await loadAccessBundle({ demoMode: true });
    ({ React, createRoot, act } = mod);
    const container = document.getElementById('root');

    for (const storeKey of ['autoelite', 'apexluxury', 'drivenow']) {
      for (const tier of [1, 2, 3]) {
        window.sessionStorage.setItem(
          `store_access_${storeKey}`,
          JSON.stringify({
            storeKey,
            user: { id: 1, name: 'Carlos', email: 'proprietario@demo.invalid', role: 'proprietario', demo: true },
            expiresAt: Date.now() + 3600000,
            lastSeenAt: Date.now()
          })
        );
        root = createRoot(container);
        await act(async () => {
          root.render(
            React.createElement(mod.TierProvider, { tier },
              React.createElement(mod.AuthProvider, { storeKey, idleTimeoutMs: 0 },
                React.createElement(mod.MerchantSidebar, { activeTab: 'access', onSelectTab: () => {} })
              )
            )
          );
        });
        const buttons = [...container.querySelectorAll('nav button')].map(b => b.textContent.trim());
        const storeIdx = buttons.indexOf('Loja');
        const accessIdx = buttons.indexOf('Acessos');
        assert.ok(storeIdx >= 0 && accessIdx === storeIdx + 1, `Acessos deve aparecer após Loja (${storeKey}, tier ${tier})`);
        await act(async () => { root.unmount(); root = null; });
      }
    }

    // Proprietário: vê usuários (3/30), histórico e matriz; cria usuário e exibe modal de senha única
    window.sessionStorage.setItem(
      'store_access_autoelite',
      JSON.stringify({
        storeKey: 'autoelite',
        user: { id: 1, name: 'Carlos', email: 'proprietario@demo.invalid', role: 'proprietario', demo: true },
        expiresAt: Date.now() + 3600000,
        lastSeenAt: Date.now()
      })
    );
    root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(mod.TierProvider, { tier: 1 },
          React.createElement(mod.AuthProvider, { storeKey: 'autoelite', idleTimeoutMs: 0 },
            React.createElement(mod.AccessView, { storeKey: 'autoelite' })
          )
        )
      );
    });
    await wait(() => container.textContent.includes('Usuários do painel'), 'seção de usuários');
    assert.equal(container.querySelector('[data-testid="users-capacity-counter"]'), null);
    assert.equal(container.textContent.includes('Capacidade da loja'), false);
    assert.ok(container.textContent.includes('Histórico de acessos e eventos de segurança'));
    assert.ok(container.textContent.includes('Matriz de permissões por perfil'));

    // Cria usuário e valida modal de exibição única
    const newBtn = [...container.querySelectorAll('button')].find(b => b.textContent.includes('Novo usuário'));
    await act(async () => { newBtn.click(); });
    const createForm = await wait(() => [...container.querySelectorAll('form')].find(f => f.textContent.includes('Cadastrar novo usuário')), 'formulário de criação');
    const nameInput = createForm.querySelector('input[type="text"]');
    const emailInput = createForm.querySelector('input[type="email"]');
    await act(async () => {
      setNativeValue(nameInput, 'Paula Vendedora');
      setNativeValue(emailInput, 'paula@autoelite.com');
    });
    assert.equal(nameInput.value, 'Paula Vendedora', 'nome deve estar preenchido antes do submit');
    assert.equal(emailInput.value, 'paula@autoelite.com', 'email deve estar preenchido antes do submit');
    await act(async () => {
      createForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });

    const modal = await wait(() => container.querySelector('[role="dialog"]'), 'modal de senha provisória');
    assert.ok(modal.querySelector('[data-testid="provisional-password-value"]').textContent.length >= 12);
    const closeBtn = [...modal.querySelectorAll('button')].find(b => b.textContent.includes('Concluir e fechar'));
    assert.equal(closeBtn.disabled, true, 'fechar exige marcar ciência');
    await act(async () => { modal.querySelector('input[type="checkbox"]').click(); });
    assert.equal(closeBtn.disabled, false);
    await act(async () => { closeBtn.click(); });
    await act(async () => { root.unmount(); root = null; });

    // Gerente: vê usuários (com Proprietário protegido), NÃO vê histórico
    window.sessionStorage.setItem(
      'store_access_autoelite',
      JSON.stringify({
        storeKey: 'autoelite',
        user: { id: 2, name: 'Renata', email: 'gerente@demo.invalid', role: 'gerente', demo: true },
        expiresAt: Date.now() + 3600000,
        lastSeenAt: Date.now()
      })
    );
    root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(mod.TierProvider, { tier: 2 },
          React.createElement(mod.AuthProvider, { storeKey: 'autoelite', idleTimeoutMs: 0 },
            React.createElement(mod.AccessView, { storeKey: 'autoelite' })
          )
        )
      );
    });
    await wait(() => container.textContent.includes('Protegido (Proprietário)'), 'linha protegida para gerente');
    assert.ok(container.textContent.includes('Matriz de permissões por perfil'));
    assert.equal(container.textContent.includes('Histórico de acessos e eventos de segurança'), false);
    await act(async () => { root.unmount(); root = null; });

    // Atendente: NÃO vê lista de usuários, sessões ativas, histórico nem Matriz de permissões; vê apenas Minha conta
    window.sessionStorage.setItem(
      'store_access_autoelite',
      JSON.stringify({
        storeKey: 'autoelite',
        user: { id: 3, name: 'Lucas', email: 'atendente@demo.invalid', role: 'atendente', demo: true },
        expiresAt: Date.now() + 3600000,
        lastSeenAt: Date.now()
      })
    );
    root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(mod.TierProvider, { tier: 3 },
          React.createElement(mod.AuthProvider, { storeKey: 'autoelite', idleTimeoutMs: 0 },
            React.createElement(mod.AccessView, { storeKey: 'autoelite' })
          )
        )
      );
    });
    await wait(() => container.textContent.includes('Minha conta e segurança pessoal'), 'minha conta para atendente');
    assert.equal(container.textContent.includes('Sessões ativas e dispositivos conectados'), false);
    assert.equal(container.textContent.includes('Encerrar todas as outras sessões'), false);
    assert.equal(container.textContent.includes('Usuários do painel'), false);
    assert.equal(container.textContent.includes('Histórico de acessos e eventos de segurança'), false);
    assert.equal(container.textContent.includes('Matriz de permissões por perfil'), false);
  } finally {
    if (root) await act(async () => root.unmount());
    env.restore();
  }
});

test('AccessView em modo real exibe erro com Tentar novamente, timeout por inatividade e bloqueio de senha provisória', async () => {
  const env = setupDom();
  let React;
  let createRoot;
  let act;
  let root;
  try {
    const mod = await loadAccessBundle({ demoMode: false });
    ({ React, createRoot, act } = mod);
    const container = document.getElementById('root');

    // 1) Sem fallback silencioso em erro de API
    let failOverview = true;
    globalThis.fetch = async (url) => {
      if (String(url).endsWith('/api/auth/me')) {
        return new Response(JSON.stringify({ user: { id: 1, name: 'Carlos', email: 'c@loja.com', role: 'proprietario', mustChangePassword: false } }), { status: 200 });
      }
      if (String(url).includes('/api/access/overview') && failOverview) {
        return new Response(JSON.stringify({ error: 'Falha ao consultar serviço.' }), { status: 500 });
      }
      if (String(url).includes('/api/access/overview')) {
        return new Response(JSON.stringify({ account: { id: 1, name: 'Carlos', email: 'c@loja.com', role: 'proprietario' }, policy: { idleTimeoutMinutes: 10, maxActiveUsers: 30 }, permissionMatrix: [] }), { status: 200 });
      }
      if (String(url).includes('/api/access/sessions')) {
        return new Response(JSON.stringify({ sessions: [], idleTimeoutSeconds: 600 }), { status: 200 });
      }
      if (String(url).includes('/api/access/users')) {
        return new Response(JSON.stringify({ users: [], capacity: { activeCount: 1, maxActiveUsers: 30 }, manageableRoles: ['proprietario', 'gerente', 'atendente'] }), { status: 200 });
      }
      if (String(url).includes('/api/access/logs')) {
        return new Response(JSON.stringify({ items: [], total: 0, page: 1, totalPages: 1 }), { status: 200 });
      }
      if (String(url).endsWith('/api/auth/logout')) {
        return new Response(JSON.stringify({ message: 'ok' }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    };

    root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(mod.TierProvider, { tier: 1 },
          React.createElement(mod.AuthProvider, { storeKey: 'autoelite', idleTimeoutMs: 0 },
            React.createElement(mod.AccessView, { storeKey: 'autoelite' })
          )
        )
      );
    });
    const retryBtn = await wait(() => [...container.querySelectorAll('button')].find(b => b.textContent.includes('Tentar novamente')), 'botão tentar novamente');
    failOverview = false;
    await act(async () => { retryBtn.click(); });
    await wait(() => container.textContent.includes('Minha conta e segurança pessoal'), 'carregou após retentar');
    await act(async () => { root.unmount(); root = null; });

    // 2) Conta provisória bloqueada em MerchantPanel até concluir troca obrigatória de senha
    globalThis.fetch = async (url) => {
      if (String(url).endsWith('/api/auth/me')) {
        return new Response(JSON.stringify({ user: { id: 9, name: 'Novo Acesso', email: 'novo@loja.com', role: 'atendente', mustChangePassword: true } }), { status: 200 });
      }
      if (String(url).endsWith('/api/auth/change-password')) {
        return new Response(JSON.stringify({ message: 'Senha alterada.', mustChangePassword: false }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    };

    root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(mod.TierProvider, { tier: 1 },
          React.createElement(mod.AuthProvider, { storeKey: 'autoelite', idleTimeoutMs: 0 },
            React.createElement(mod.MerchantPanel, {
              storeKey: 'autoelite',
              dealership: { nome: 'Auto Elite', modelo: 'Essential', endereco: {} },
              defaultVehicles: []
            })
          )
        )
      );
    });
    await wait(() => container.textContent.includes('Troca obrigatória de senha'), 'tela provisória bloqueando painel');
    await act(async () => { root.unmount(); root = null; });

    // 3) Encerramento automático por inatividade (timer curto simulando 10 min)
    globalThis.fetch = async (url) => {
      if (String(url).endsWith('/api/auth/me')) {
        return new Response(JSON.stringify({ user: { id: 1, name: 'Carlos', email: 'c@loja.com', role: 'proprietario', mustChangePassword: false } }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    };
    root = createRoot(container);
    await act(async () => {
      root.render(
        React.createElement(mod.TierProvider, { tier: 1 },
          React.createElement(mod.AuthProvider, { storeKey: 'autoelite', idleTimeoutMs: 60 },
            React.createElement(mod.MerchantPanel, {
              storeKey: 'autoelite',
              dealership: { nome: 'Auto Elite', modelo: 'Essential', endereco: {} },
              defaultVehicles: []
            })
          )
        )
      );
    });
    await act(async () => {
      await new Promise(r => setTimeout(r, 120));
    });
    await wait(() => container.textContent.includes('encerrada automaticamente após 10 minutos de inatividade'), 'aviso de expiração por inatividade no login', 2000);
  } finally {
    if (root) await act(async () => root.unmount());
    env.restore();
  }
});

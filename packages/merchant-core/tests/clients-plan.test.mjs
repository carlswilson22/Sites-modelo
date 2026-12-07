import test from 'node:test';
import assert from 'node:assert/strict';
import { clientHistory, normalizeClientInput, samePhone, searchClients } from '../src/utils/clients.js';
import { pageAllowed, planAllows, resolveStoreTier } from '../src/utils/storePlan.js';
import { canAccessMerchantRoute } from '../src/utils/merchantAccess.js';

test('CRM: valida cadastro e não aceita telefone repetido', () => {
  assert.match(normalizeClientInput({ name: 'A', phone: '61999990000' }).error, /nome/);
  assert.match(normalizeClientInput({ name: 'Ana', phone: '123' }).error, /telefone/);
  assert.match(normalizeClientInput({ name: 'Ana', phone: '61999990000', email: 'x' }).error, /E-mail/);
  const existing = [{ id: 'c1', name: 'Bia', phone: '(61) 99999-0000' }];
  assert.match(normalizeClientInput({ name: 'Ana', phone: '5561999990000' }, existing).error, /outro cliente/);
  assert.equal(normalizeClientInput({ id: 'c1', name: 'Bia', phone: '61999990000' }, existing).client.id, 'c1', 'editar o próprio cadastro pode');
  assert.equal(samePhone('61 99999-0000', '+55 (61) 99999-0000'), true);
});

test('CRM: busca por nome sem acento, telefone ou e-mail, em ordem alfabética', () => {
  const list = [{ id: 1, name: 'Zé', phone: '61988887777', email: 'ze@x.com' }, { id: 2, name: 'Ângela', phone: '61911112222', email: '' }];
  assert.deepEqual(searchClients(list, '').map(c => c.id), [2, 1]);
  assert.deepEqual(searchClients(list, 'angela').map(c => c.id), [2]);
  assert.deepEqual(searchClients(list, '8888').map(c => c.id), [1]);
  assert.deepEqual(searchClients(list, 'ze@').map(c => c.id), [1]);
});

test('CRM: histórico junta contatos pelo telefone/e-mail e contratos pelo cliente', () => {
  const client = { id: 'c1', name: 'Ana', phone: '61999990000', email: 'ana@x.com' };
  const history = clientHistory(client, {
    leads: [{ id: 'l1', phone: '+55 61 99999-0000' }, { id: 'l2', phone: '6100000000', email: 'ANA@x.com' }, { id: 'l3', phone: '6111111111' }],
    contracts: [{ id: 'k1', clientId: 'c1' }, { id: 'k2', clientId: 'c2' }]
  });
  assert.deepEqual(history.leads.map(l => l.id), ['l1', 'l2']);
  assert.deepEqual(history.contracts.map(c => c.id), ['k1']);
});

test('Pacote: qualquer modelo visual segue o pacote configurado', () => {
  assert.equal(resolveStoreTier(3, { VITE_STORE_TIER: '1' }), 1, 'visual panorâmico com pacote Basic');
  assert.equal(resolveStoreTier(1, { VITE_STORE_TIER: '3' }), 3, 'visual direto com pacote Premium');
  assert.equal(resolveStoreTier(2, {}), 2, 'sem configuração, vale o pacote de referência do modelo');
  assert.equal(resolveStoreTier(2, { VITE_STORE_TIER: '9' }), 2);
  assert.equal(planAllows(2, 'favorites'), true);
  assert.equal(planAllows(2, 'compare'), true, 'comparador no Expert desde 04/12/2026');
  assert.equal(planAllows(1, 'compare'), false);
  assert.equal(planAllows(1, 'trade_in'), false);
  assert.equal(pageAllowed(1, 'favoritos'), false);
  assert.equal(pageAllowed(1, 'estoque'), true);
  assert.equal(pageAllowed(3, 'consultor-ia'), true);
});

test('Painel: cadastro em contratos sem aba de CRM; atendente não vê o funil', () => {
  assert.equal(canAccessMerchantRoute('clients', 1, 'proprietario'), false);
  assert.equal(canAccessMerchantRoute('clients', 2, 'atendente'), false);
  assert.equal(canAccessMerchantRoute('funnel', 2, 'gerente'), true);
  assert.equal(canAccessMerchantRoute('funnel', 2, 'atendente'), false);
  assert.equal(canAccessMerchantRoute('funnel', 1, 'proprietario'), false);
});

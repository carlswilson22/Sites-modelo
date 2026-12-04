import test from 'node:test';
import assert from 'node:assert/strict';
import { storeSync } from '../src/services/storeSync.js';

test('nomes de exemplo antigos são atualizados sem perder outros dados', () => {
  const values = new Map();
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  globalThis.window = { localStorage, dispatchEvent() {} };
  const contacts = [
    { id: 1, name: 'Roberto Alves (Fictício)', email: 'roberto.alves@exemplo.com.br', notes: 'Não perder' },
    { id: 2, name: 'Mariana Costa (Fictício)', email: 'mariana.costa@exemplo.com.br' },
    { id: 3, name: 'Outro (Fictício)', email: 'outro@exemplo.com' },
  ];
  values.set('store_leads_autoelite', JSON.stringify(contacts));
  const result = storeSync.getLeads('autoelite');
  assert.equal(result[0].name, 'Roberto Alves');
  assert.equal(result[0].notes, 'Não perder');
  assert.equal(result[1].name, 'Mariana Costa');
  assert.deepEqual(result[2], contacts[2]);
  assert.deepEqual(JSON.parse(values.get('store_leads_autoelite')), result);
  assert(storeSync.getLeads('drivenow').some(lead => lead.name === 'Roberto Alves'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legacyModelHref } from '../../../sites/portal/src/data/modelNavigation.js';
import { modelsList } from '../../../sites/portal/src/data/modelsData.js';

test('links antigos abrem diretamente a vitrine escolhida em cada base', () => {
  for (const base of ['/', '/Sites-modelo/', '/outra-base/']) {
    for (const model of modelsList) {
      assert.equal(legacyModelHref(base, `?modelo=${model.id}&origem=teste`, '#escolhas', modelsList), `${base}${model.path}?origem=teste#escolhas`);
    }
  }
});

test('seleção antiga desconhecida ou indisponível mantém o portal', () => {
  assert.equal(legacyModelHref('/', '', '', modelsList), null);
  assert.equal(legacyModelHref('/', '?modelo=desconhecido', '', modelsList), null);
  assert.equal(legacyModelHref('/', '?modelo=auto-dealership', '', [{ ...modelsList[0], status: 'unavailable' }]), null);
});

test('cartões do Portal Hub descrevem destaques únicos por modelo sem blindagem nem duplicidades', () => {
  assert.equal(modelsList.length, 3);
  const all = [];
  for (const model of modelsList) {
    assert.equal(model.features.length, 5, `${model.id} deve ter 5 destaques`);
    assert.equal(/blindag|blindad/i.test(`${model.title} ${model.tagline} ${model.description} ${model.features.join(' ')}`), false, `${model.id} não deve mencionar blindagem`);
    all.push(...model.features.map(item => item.trim().toLowerCase()));
  }
  assert.equal(new Set(all).size, all.length, 'Os destaques inclusos dos 3 modelos não devem se repetir entre cartões');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legacyModelHref } from '../../../sites/portal/src/data/modelNavigation.js';
import { modelsList } from '../../../sites/portal/src/data/modelsData.js';

test('links antigos abrem diretamente a vitrine escolhida em cada base', () => {
  for (const base of ['/', '/Sites-principal/', '/outra-base/']) {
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

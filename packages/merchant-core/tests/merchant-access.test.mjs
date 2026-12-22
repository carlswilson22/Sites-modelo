import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessMerchantRoute } from '../src/utils/merchantAccess.js';

test('financiamento está disponível ao atendente, gerente e proprietário nas três edições', () => {
  for (const tier of [1, 2, 3]) for (const role of ['atendente', 'gerente', 'proprietario']) assert.equal(canAccessMerchantRoute('financing', tier, role), true);
  assert.equal(canAccessMerchantRoute('financing', 0, 'atendente'), false);
  assert.equal(canAccessMerchantRoute('financing', 3, 'desconhecido'), false);
});

test('contratos e termos estão disponíveis aos três perfis em todas as edições', () => {
  for (const tier of [1, 2, 3]) for (const role of ['atendente', 'gerente', 'proprietario']) assert.equal(canAccessMerchantRoute('contracts', tier, role), true);
  assert.equal(canAccessMerchantRoute('contracts', 0, 'atendente'), false);
  assert.equal(canAccessMerchantRoute('contracts', 3, 'desconhecido'), false);
});

test('consignação acompanha o Tier 2 e contratos avançados não existem mais', () => {
  for (const tier of [2, 3]) {
    assert.equal(canAccessMerchantRoute('consignments', tier, 'gerente'), true);
    assert.equal(canAccessMerchantRoute('consignments', tier, 'proprietario'), true);
  }
  assert.equal(canAccessMerchantRoute('consignments', 1, 'proprietario'), false);
  for (const tier of [1, 2, 3]) for (const role of ['atendente', 'gerente', 'proprietario']) assert.equal(canAccessMerchantRoute('contracts_adv', tier, role), false);
});

test('ferramentas de atendimento mantêm as restrições financeiras e administrativas', () => {
  for (const tier of [1, 2, 3]) {
    assert.equal(canAccessMerchantRoute('audit_lgpd', tier, 'proprietario'), true);
    assert.equal(canAccessMerchantRoute('audit_lgpd', tier, 'gerente'), false);
    assert.equal(canAccessMerchantRoute('financial', tier, 'atendente'), false);
    assert.equal(canAccessMerchantRoute('financial_full', tier, 'gerente'), false);
    assert.equal(canAccessMerchantRoute('contracts_adv', tier, 'atendente'), false);
    assert.equal(canAccessMerchantRoute('audit_lgpd', tier, 'atendente'), false);
  }
  assert.equal(canAccessMerchantRoute('financial_full', 3, 'proprietario'), true);
  assert.equal(canAccessMerchantRoute('financial_full', 2, 'proprietario'), false);
  assert.equal(canAccessMerchantRoute('inexistente', 3, 'proprietario'), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { inventoryCapabilities } from '../src/utils/inventoryPermissions.js';

test('atendente consulta o estoque e apoia cadastro e fotos em qualquer pacote', () => {
  for (const tier of [1, 2, 3]) {
    const caps = inventoryCapabilities(tier, 'atendente');
    assert.equal(caps.canView, true);
    assert.equal(caps.canCreate, true);
    assert.equal(caps.canEdit, true);
    assert.equal(caps.canManagePhotos, true);
  }
});

test('atendente não exclui, não arquiva e não altera status', () => {
  for (const tier of [1, 2, 3]) {
    const caps = inventoryCapabilities(tier, 'atendente');
    assert.equal(caps.canDelete, false);
    assert.equal(caps.canArchive, false);
    assert.equal(caps.canTransitionStatus, false);
    assert.equal(caps.canBatch, false);
  }
});

test('atendente não vê custo, margem, piso interno nem exportação contábil', () => {
  for (const tier of [1, 2, 3]) {
    const caps = inventoryCapabilities(tier, 'atendente');
    assert.equal(caps.canSeeCosts, false);
    assert.equal(caps.canEditFloor, false);
    assert.equal(caps.canExportAccounting, false);
    assert.equal(caps.canDisconnectOlx, false);
  }
});

test('gerente e proprietário gerenciam o estoque, com custo apenas do Tier 2 em diante', () => {
  for (const role of ['gerente', 'proprietario']) {
    const tier1 = inventoryCapabilities(1, role);
    assert.equal(tier1.canDelete, true);
    assert.equal(tier1.canArchive, true);
    assert.equal(tier1.canEditFloor, true);
    assert.equal(tier1.canDisconnectOlx, true);
    assert.equal(tier1.canSeeCosts, false);
    for (const tier of [2, 3]) {
      const caps = inventoryCapabilities(tier, role);
      assert.equal(caps.canSeeCosts, true);
      assert.equal(caps.canExportAccounting, true);
      assert.equal(caps.canTransitionStatus, true);
    }
  }
});

test('perfil desconhecido cai no menor privilégio', () => {
  const caps = inventoryCapabilities(3, 'desconhecido');
  assert.equal(caps.role, 'atendente');
  assert.equal(caps.canDelete, false);
  assert.equal(caps.canSeeCosts, false);
});

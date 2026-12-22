/**
 * packages/merchant-core/src/utils/inventoryPermissions.js
 * Permissões finas da Gestão de Estoque por perfil e pacote.
 * Regra aprovada em 22/12/2026: o atendente consulta o estoque e apoia cadastro e fotos,
 * mas não exclui, não arquiva, não vê custo/margem/piso interno e não desconecta a OLX.
 */

const ROLES = ['proprietario', 'gerente', 'atendente'];

export function inventoryCapabilities(tier = 1, role = 'atendente') {
  const safeTier = Number(tier) || 1;
  const safeRole = ROLES.includes(role) ? role : 'atendente';
  const isManager = safeRole === 'proprietario' || safeRole === 'gerente';
  return {
    role: safeRole,
    tier: safeTier,
    // Consulta e apoio de cadastro/fotos valem para todos os perfis.
    canView: true,
    canCreate: true,
    canEdit: true,
    canManagePhotos: true,
    // Ações destrutivas e dados internos ficam com proprietário e gerente.
    canDelete: isManager,
    canArchive: isManager,
    canSeeCosts: isManager && safeTier >= 2,
    canEditFloor: isManager,
    canBatch: isManager,
    canExportAccounting: isManager,
    canDisconnectOlx: isManager,
    canTransitionStatus: isManager,
  };
}

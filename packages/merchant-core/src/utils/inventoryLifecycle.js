/**
 * packages/merchant-core/src/utils/inventoryLifecycle.js
 * Regras puras da Gestão de Estoque:
 * - Diagnóstico de pendências (custo lançado, fotos mínimas, OLX, meta de dias parados)
 * - Integração com FIPE (% sobre referência)
 * - Bloqueio de exclusão com histórico e orientação para arquivamento
 * - Roteiro visual de ângulos de fotos e exportação CSV completa
 */
import {
  getDaysInStock,
  isActiveInventory,
  isConsignedStock,
  isOwnStock,
  isPartnerStock,
  isPublishedVehicle,
  vehicleLifecycleStatus,
  vehicleOwnershipType
} from './vehicles.js';
import { formatPlate, isValidChassis, isValidPlate, isValidRenavam, normalizeChassis, normalizePlate, normalizeRenavam } from './contractRules.js';
import { listingStatus } from './olxListings.js';
import { normalizeOlxSettings } from './olxSettings.js';

export const ACQUISITION_ORIGINS = [
  { id: 'pf', label: 'Pessoa Física (PF)' },
  { id: 'pj', label: 'Pessoa Jurídica (PJ)' },
  { id: 'leilao', label: 'Leilão' },
  { id: 'troca', label: 'Entrada na Troca' }
];

export const LIFECYCLE_STATUS_META = {
  disponivel: { label: 'Disponível', badgeClass: 'bg-blue-700 text-white' },
  em_preparacao: { label: 'Em preparação', badgeClass: 'bg-amber-600 text-white' },
  reservado: { label: 'Reservado', badgeClass: 'bg-purple-700 text-white' },
  vendido: { label: 'Vendido', badgeClass: 'bg-emerald-700 text-white' },
  devolvido: { label: 'Devolvido', badgeClass: 'bg-slate-600 text-white' },
  arquivado: { label: 'Arquivado', badgeClass: 'bg-slate-700 text-white' }
};

export const OWNERSHIP_LABELS = {
  proprio: 'Próprio',
  consignado: 'Consignado',
  parceiro: 'Parceiro'
};

export const RECOMMENDED_PHOTO_ANGLES = [
  { id: 'frente_34', label: 'Frente 3/4' },
  { id: 'traseira', label: 'Traseira' },
  { id: 'laterais', label: 'Laterais (esq./dir.)' },
  { id: 'interior_dianteiro', label: 'Interior dianteiro' },
  { id: 'interior_traseiro', label: 'Interior traseiro' },
  { id: 'painel_odometro', label: 'Painel / Odômetro' },
  { id: 'motor', label: 'Motor' },
  { id: 'rodas_pneus', label: 'Rodas / Pneus' },
  { id: 'porta_malas', label: 'Porta-malas' },
  { id: 'documentos_chaves', label: 'Manual / Chaves / Blindagem' }
];

export function stripDuplicateBrandFromModel(brand, title) {
  const b = String(brand || '').trim();
  const t = String(title || '').trim();
  if (!b || !t) return t;
  const escaped = b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = t.match(new RegExp(`^${escaped}\\s+(.+)$`, 'i'));
  return match ? match[1].trim() : t;
}

export function formatVehicleDisplayName(vehicle) {
  const brand = String(vehicle?.marca || vehicle?.brand || '').trim();
  const title = String(vehicle?.title || vehicle?.nome || '').trim();
  if (!brand) return title;
  if (title.toLowerCase().startsWith(brand.toLowerCase())) return title;
  return `${brand} ${title}`.trim();
}

export function computeFipeComparison(vehicle, evaluations = []) {
  const price = Number(vehicle?.price ?? vehicle?.preco) || 0;
  let refValue = Number(vehicle?.fipe_reference_price ?? vehicle?.fipeReferencia) || 0;
  let refMonth = String(vehicle?.fipe_reference_month || '').trim();

  if (!refValue && Array.isArray(evaluations) && evaluations.length) {
    const vid = String(vehicle?.id ?? '');
    const titleLower = String(vehicle?.title || vehicle?.nome || '').toLowerCase();
    const matched = evaluations.find(ev => String(ev?.vehicleId ?? ev?.vehicle_id ?? '') === vid)
      || evaluations.find(ev => titleLower && String(ev?.vehicleLabel || ev?.model || '').toLowerCase().includes(titleLower));
    if (matched) {
      refValue = Number(matched?.fipeValue ?? matched?.fipe_value ?? matched?.value ?? 0) || 0;
      refMonth = refMonth || String(matched?.referenceMonth || matched?.reference_month || '');
    }
  }

  if (!(refValue > 0) || !(price > 0)) return null;
  const diffPct = Math.round(((price - refValue) / refValue) * 1000) / 10;
  return { fipeValue: refValue, referenceMonth: refMonth, diffPct };
}

export function realPhotoCount(vehicle) {
  const list = Array.isArray(vehicle?.photos) ? vehicle.photos : Array.isArray(vehicle?.imagens) ? vehicle.imagens : [];
  return list.filter(item => {
    const url = typeof item === 'string' ? item : item?.url;
    return typeof url === 'string' && url.trim() !== '' && !url.includes('placeholder-carro.jpg');
  }).length;
}

export function vehicleHasCost(vehicle, expenses = []) {
  const vid = String(vehicle?.id ?? '');
  return (expenses || []).some(item => item && String(item.vehicle_id) === vid && item.status !== 'cancelado' && Number(item.amount) > 0);
}

export function vehicleTotalCost(vehicle, expenses = []) {
  const vid = String(vehicle?.id ?? '');
  return (expenses || [])
    .filter(item => item && String(item.vehicle_id) === vid && item.status !== 'cancelado')
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
}

export function vehicleHealthSummary(
  vehicle,
  { expenses = [], olxHub = null, olxSettings = null, analyticsSummary = null, leads = [], evaluations = [], staleDays = 60, now = Date.now() } = {}
) {
  const settings = normalizeOlxSettings(olxSettings);
  const minPhotos = Math.max(1, Number(settings.minPhotos) || 3);
  const days = getDaysInStock(vehicle, now);
  const active = isActiveInventory(vehicle);
  const own = isOwnStock(vehicle);
  const photos = realPhotoCount(vehicle);
  const belowMinPhotos = photos < minPhotos;
  const hasCost = vehicleHasCost(vehicle, expenses);
  const totalCost = vehicleTotalCost(vehicle, expenses);
  const costPending = own && !hasCost;

  const listing = olxHub?.listings?.[String(vehicle?.id ?? '')] || null;
  const olxStatus = listingStatus(vehicle, listing);
  const viewsFromMetrics = (analyticsSummary?.vehicles || []).find(item => String(item.id) === String(vehicle?.id))?.views;
  const views = (Number(viewsFromMetrics) || 0) + (Number(listing?.views) || 0);
  const leadsCount = (leads || []).filter(item => String(item?.vehicleId ?? item?.vehicle_id ?? '') === String(vehicle?.id)).length
    + (Number(listing?.leads) || 0);

  const isStale = active && days !== null && days > staleDays;
  const isAttention = active && days !== null && days > Math.max(15, Math.round(staleDays * 0.6)) && !isStale;
  const missingEntryDate = days === null;
  const olxPending = active && olxStatus !== 'publicado';
  const hasAdPending = active && (belowMinPhotos || costPending || olxPending);
  const fipe = computeFipeComparison(vehicle, evaluations);

  return {
    days,
    missingEntryDate,
    isStale,
    isAttention,
    photos,
    minPhotos,
    belowMinPhotos,
    hasCost,
    costPending,
    totalCost,
    olxStatus,
    olxPending,
    hasAdPending,
    views,
    leadsCount,
    fipe,
    published: isPublishedVehicle(vehicle)
  };
}

/**
 * Verifica vínculos históricos que impedem a exclusão física do veículo (integridade e DRE).
 */
export function checkVehicleHistoryLinks(
  vehicle,
  { expenses = [], leads = [], contracts = [], consignments = [] } = {}
) {
  const reasons = [];
  const vid = String(vehicle?.id ?? '');
  if (!vid) return { blocked: false, reasons };

  if (vehicleLifecycleStatus(vehicle) === 'vendido') {
    reasons.push('Veículo com venda fechada registrada (compõe histórico de DRE e comissões)');
  }
  const vehicleExpenses = (expenses || []).filter(item => item && String(item.vehicle_id) === vid);
  if (vehicleExpenses.length > 0) {
    reasons.push(`${vehicleExpenses.length} lançamento(s) no Financeiro por veículo`);
  }
  const vehicleLeads = (leads || []).filter(item => item && String(item.vehicleId ?? item.vehicle_id ?? '') === vid);
  if (vehicleLeads.length > 0) {
    reasons.push(`${vehicleLeads.length} contato(s)/lead(s) vinculados em Contatos`);
  }
  const vehicleContracts = (contracts || []).filter(item => item && String(item.vehicle_id ?? item.vehicleId ?? '') === vid);
  if (vehicleContracts.length > 0) {
    reasons.push(`${vehicleContracts.length} documento(s)/contrato(s) emitidos`);
  }
  const vehicleConsignments = (consignments || []).filter(item => item && String(item.vehicle_id ?? item.vehicleId ?? '') === vid);
  if (vehicleConsignments.length > 0) {
    reasons.push('Contrato de consignação vinculado');
  }

  return { blocked: reasons.length > 0, reasons };
}

export function computeInventoryKpis(vehicles = [], { expenses = [], olxHub = null, olxSettings = null, staleDays = 60, now = Date.now() } = {}) {
  const active = vehicles.filter(isActiveInventory);
  const available = vehicles.filter(v => vehicleLifecycleStatus(v) === 'disponivel');
  const preparing = vehicles.filter(v => vehicleLifecycleStatus(v) === 'em_preparacao');
  const reserved = vehicles.filter(v => vehicleLifecycleStatus(v) === 'reservado');
  const own = active.filter(isOwnStock);
  const consigned = active.filter(isConsignedStock);
  const partner = active.filter(isPartnerStock);

  const retailSum = list => list.reduce((sum, v) => sum + (Number(v.price ?? v.preco) || 0), 0);
  const ownCost = own.reduce((sum, v) => sum + vehicleTotalCost(v, expenses), 0);
  const ages = active.map(v => getDaysInStock(v, now)).filter(d => d !== null);
  const avgDays = ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : 0;
  const staleCount = ages.filter(d => d > staleDays).length;

  let pendingCount = 0;
  for (const vehicle of active) {
    const health = vehicleHealthSummary(vehicle, { expenses, olxHub, olxSettings, staleDays, now });
    if (health.hasAdPending) pendingCount += 1;
  }

  return {
    activeCount: active.length,
    availableCount: available.length,
    preparingCount: preparing.length,
    reservedCount: reserved.length,
    ownCount: own.length,
    ownRetailValue: retailSum(own),
    ownCostValue: ownCost,
    consignedCount: consigned.length,
    consignedGmvValue: retailSum(consigned),
    partnerCount: partner.length,
    partnerGmvValue: retailSum(partner),
    totalManagedValue: retailSum(active),
    avgDays,
    staleCount,
    pendingCount
  };
}

const csvSafeCell = value => {
  const text = String(value ?? '');
  const sanitized = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${sanitized.replace(/"/g, '""')}"`;
};

export function buildInventoryCsv(vehicles = [], expenses = [], now = Date.now()) {
  const header = [
    'Codigo Interno', 'Modelo', 'Versao', 'Ano', 'Placa', 'Chassi', 'RENAVAM',
    'Modalidade', 'Origem Aquisicao', 'Status', 'Vitrine', 'Data Entrada',
    'Dias em Patio', 'Custo Total (R$)', 'Preco Varejo (R$)'
  ];
  const originMap = { pf: 'PF', pj: 'PJ', leilao: 'Leilao', troca: 'Troca' };
  const rows = vehicles.map(vehicle => {
    const days = getDaysInStock(vehicle, now);
    const totalCost = vehicleTotalCost(vehicle, expenses);
    const status = vehicleLifecycleStatus(vehicle);
    const ownership = vehicleOwnershipType(vehicle);
    return [
      vehicle.internal_code || `EST-${String(vehicle.id || '').padStart(4, '0')}`,
      formatVehicleDisplayName(vehicle),
      vehicle.version || vehicle.versao || '',
      vehicle.year || vehicle.ano || '',
      vehicle.plate ? formatPlate(vehicle.plate) : '',
      vehicle.chassis || '',
      vehicle.renavam || '',
      OWNERSHIP_LABELS[ownership] || ownership,
      originMap[vehicle.acquisition_origin] || vehicle.acquisition_origin || '',
      LIFECYCLE_STATUS_META[status]?.label || status,
      isPublishedVehicle(vehicle) ? 'Na vitrine' : 'Oculto',
      vehicle.entry_date || vehicle.data_entrada || '',
      days === null ? 'Sem data' : String(days),
      totalCost.toFixed(2),
      (Number(vehicle.price ?? vehicle.preco) || 0).toFixed(2)
    ].map(csvSafeCell).join(';');
  });
  return '\uFEFF' + [header.map(csvSafeCell).join(';'), ...rows].join('\n');
}

export function validateExtraVehicleFields(vehicle) {
  const errors = {};
  if (vehicle.plate && !isValidPlate(vehicle.plate)) {
    errors.plate = 'Informe uma placa válida (ex.: ABC-1234 ou ABC1D23).';
  }
  if (vehicle.chassis && !isValidChassis(vehicle.chassis)) {
    errors.chassis = 'Chassi inválido (17 caracteres alfanuméricos sem I, O ou Q).';
  }
  if (vehicle.renavam && !isValidRenavam(vehicle.renavam)) {
    errors.renavam = 'RENAVAM inválido (11 dígitos verificadores).';
  }
  const type = vehicleOwnershipType(vehicle);
  if (type === 'consignado') {
    if (!String(vehicle.consignment_summary?.owner_name || '').trim()) {
      errors.consignment_owner = 'Informe o nome do proprietário consignante.';
    }
    if (!String(vehicle.consignment_summary?.owner_contact || '').trim()) {
      errors.consignment_contact = 'Informe telefone/WhatsApp do consignante.';
    }
  }
  if (type === 'parceiro') {
    if (!String(vehicle.partner_data?.partner_name || '').trim()) {
      errors.partner_name = 'Informe o nome da loja ou corretor parceiro.';
    }
    if (!(Number(vehicle.partner_data?.payout_value) > 0)) {
      errors.partner_payout = 'Informe o valor de repasse ao parceiro maior que zero.';
    }
  }
  if (vehicle.blindado || vehicle.armored) {
    const arm = vehicle.armored_data || {};
    if (!String(arm.level || '').trim()) errors.armored_level = 'Informe o nível da blindagem (ex.: III-A).';
    if (!String(arm.company || '').trim()) errors.armored_company = 'Informe a blindadora responsável.';
  }
  return errors;
}

export { formatPlate, normalizePlate, normalizeChassis, normalizeRenavam };

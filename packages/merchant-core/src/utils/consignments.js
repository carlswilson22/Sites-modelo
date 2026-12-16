/**
 * Cálculos, validações matemáticas e regras de negócio compartilhadas
 * de Consignação Mercantil (Contrato Estimatório — Nível 3 / A1).
 */
import {
  formatPlate,
  isPlainContractText,
  isValidBrPhone,
  isValidCep,
  isValidChassis,
  isValidCnpj,
  isValidCpf,
  isValidEmail,
  isValidIsoDate,
  isValidPlate,
  isValidRenavam,
  isValidUf,
  maskBrPhoneInput,
  maskCepInput,
  maskCnpjInput,
  maskCpfInput,
  maskCpfOrCnpjInput,
  normalizeChassis,
  normalizePlain,
  normalizePlate,
  normalizeRenavam,
  validateCpfOrCnpj
} from './contractRules.js';
import { generateConsignmentContractHtml } from './consignmentContractHtml.js';

export { generateConsignmentContractHtml };

const DAY_MS = 86400000;

export const MIN_OVERPRICE_LIQUID_VALUE = 5000;
export const DEFAULT_CONSIGNMENT_TERM_DAYS = 30;
export const DEFAULT_STORAGE_GRACE_DAYS = 5;
export const DEFAULT_PAYOUT_DEADLINE_DAYS = 5;
export const DEFAULT_PAYOUT_LATE_PENALTY_PCT = 2;
export const DEFAULT_PAYOUT_LATE_INTEREST_PCT = 1;
export const DEFAULT_PAYOUT_MILESTONE = 'a contar da compensação financeira integral do pagamento e entrega da documentação assinada';

export const CONSIGNMENT_RENEWAL_MODES = [
  { id: 'termo_aditivo', label: 'Somente mediante Termo Aditivo' },
  { id: 'automatica_30d', label: 'Renovação automática por 30 dias' },
  { id: 'sem_renovacao', label: 'Sem renovação automática' }
];

export const PAYMENT_METHOD_OPTIONS = [
  { id: 'avista', label: 'À vista (PIX / TED / dinheiro)' },
  { id: 'financiamento', label: 'Financiamento bancário' },
  { id: 'consorcio', label: 'Carta de crédito / Consórcio' },
  { id: 'troca', label: 'Veículo na troca' }
];

export const DISCOUNT_AUTH_RULES = [
  { id: 'pre_approved_floor', label: 'Pré-aprovado pela loja até o piso mínimo de negociação' },
  { id: 'formal_owner_consent', label: 'Somente mediante aceite formal e expresso do consignante' }
];

export const TRADE_SETTLEMENT_RULES = [
  { id: 'repasse_integral_dinheiro_loja', label: 'Repasse integral em dinheiro pela loja após avaliação do usado' },
  { id: 'condicionado_aprovacao_consignante', label: 'Condicionado à aprovação prévia e formal do consignante' }
];

export const PREPARATION_CHARGE_RULES = [
  { id: 'on_sale_only', label: 'Abatida do repasse somente se o veículo for vendido (isenta na devolução no prazo)' },
  { id: 'early_unmotivated_withdrawal', label: 'Cobrada apenas em caso de retirada antecipada imotivada pelo consignante' }
];

export const END_OF_TERM_OPTIONS = [
  { id: 'devolucao_vistoria', label: 'Devolução mediante vistoria técnica de saída' },
  { id: 'proposta_compra_direta', label: 'Devolução ou proposta de compra direta pela loja' }
];

export const CONSIGNMENT_STATUS_LABELS = {
  ativo: 'Ativo',
  liquidado: 'Liquidado',
  cancelado: 'Cancelado',
  devolvido: 'Devolvido',
  expirado: 'Vencido'
};

export const CONSIGNMENT_FIELD_TABS = {
  store: 0,
  person_type: 0,
  owner_name: 0,
  owner_document: 0,
  owner_rg: 0,
  owner_rg_issuer: 0,
  legal_rep_name: 0,
  legal_rep_cpf: 0,
  owner_phone: 0,
  owner_email: 0,
  address_zip: 0,
  address_street: 0,
  address_number: 0,
  address_neighborhood: 0,
  address_city: 0,
  address_state: 0,
  vehicle_id: 1,
  vehicle_brand_model: 1,
  vehicle_year: 1,
  vehicle_plate: 1,
  vehicle_renavam: 1,
  vehicle_chassis: 1,
  vehicle_color: 1,
  vehicle_km: 1,
  inspection_notes: 1,
  contract_start: 2,
  contract_end: 2,
  renewal_mode: 2,
  advertised_price: 2,
  min_sale_price: 2,
  discount_auth_rule: 2,
  accepted_payment_methods: 2,
  trade_settlement_rule: 2,
  remuneration_type: 2,
  remuneration_value: 2,
  min_remuneration: 2,
  daily_storage_fee: 2,
  storage_grace_days: 2,
  preparation_fee: 2,
  preparation_scope: 2,
  preparation_charge_rule: 2,
  advanced_expenses: 2,
  payout_deadline_days: 2,
  payout_trigger_milestone: 2,
  payout_late_penalty_pct: 2,
  payout_late_interest_pct: 2,
  bank_name: 2,
  bank_branch: 2,
  bank_account: 2,
  bank_account_type: 2,
  pix_key: 2,
  bank_holder_document: 2,
  ownership_eviction_declared: 3,
  encumbrance_status: 3,
  encumbrance_bank: 3,
  encumbrance_balance: 3,
  custody_insurance_coverage: 3,
  test_drive_rule: 3,
  detran_notice_days: 3,
  early_withdrawal_notice_hours: 4,
  end_of_term_option: 4,
  witness1_name: 4,
  witness1_cpf: 4,
  witness2_name: 4,
  witness2_cpf: 4
};

const round2 = (value) => Number(Number(value || 0).toFixed(2));
const onlyDigits = (raw) => String(raw || '').replace(/\D/g, '');
const toNumber = (raw, fallback = NaN) => {
  if (raw === '' || raw === null || raw === undefined) return fallback;
  const num = Number(raw);
  return Number.isFinite(num) ? num : NaN;
};

function isoToUtcMs(iso) {
  if (!isValidIsoDate(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function calculateConsignmentEndDate(startIso, days = DEFAULT_CONSIGNMENT_TERM_DAYS) {
  const startMs = isoToUtcMs(startIso);
  if (startMs === null) return '';
  return new Date(startMs + Math.max(0, Number(days) || 0) * DAY_MS).toISOString().slice(0, 10);
}

export function maskConsignorDocument(raw) {
  const digits = onlyDigits(raw);
  if (digits.length === 14) return `**.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-**`;
  if (digits.length === 11) return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  return '***.***.***-**';
}

export function maskBankSummary(bank = {}) {
  const name = normalizePlain(bank.bank_name || '');
  const branch = normalizePlain(bank.bank_branch || '');
  const account = normalizePlain(bank.bank_account || '');
  if (!name && !account) return 'Dados bancários protegidos';
  const tail = account.length > 2 ? `***${account.slice(-2)}` : '***';
  return [name || 'Banco', branch ? `Ag. ${branch}` : '', `Conta ${tail}`].filter(Boolean).join(' · ');
}

export function buildConsignmentStoreSummary(profile = {}) {
  const fullAddress = [
    [profile.address_street, profile.address_number].filter(Boolean).join(', '),
    profile.address_complement,
    profile.address_neighborhood,
    [profile.address_city, profile.address_state].filter(Boolean).join('/'),
    profile.address_zip ? `CEP ${profile.address_zip}` : ''
  ].filter(Boolean).join(' — ');

  return {
    store_name: profile.store_name || '',
    legal_name: profile.legal_name || '',
    trade_name: profile.trade_name || '',
    cnpj: profile.cnpj || '',
    responsible_name: profile.responsible_name || '',
    whatsapp: profile.whatsapp || '',
    phone: profile.phone || '',
    email: profile.email || '',
    address: fullAddress,
    city: profile.address_city || '',
    state: profile.address_state || '',
    formalReady: Boolean(String(profile.legal_name || '').trim() && String(profile.cnpj || '').trim())
  };
}

/**
 * Calcula repasse e retenções da consignação.
 * Preserva assinatura simples para testes unitários diretos e aplica carência
 * de diárias + regra da taxa de preparação quando os parâmetros contratuais são informados.
 */
export function calculateConsignmentSettlement({
  vehiclePrice,
  remunerationType,
  remunerationValue,
  minRemuneration = 0,
  serviceFee = 0,
  dailyStorageFee = 0,
  daysInStock = 0,
  advancedExpenses = 0,
  contractEnd = null,
  storageGraceDays = DEFAULT_STORAGE_GRACE_DAYS,
  referenceDate = null,
  withdrawalRequestedAt = null,
  chargeStorageOnlyAfterGrace = false,
  preparationChargeRule = 'on_sale_only',
  settlementEvent = 'projection'
}) {
  const price = Number(vehiclePrice) || 0;
  const remValue = Number(remunerationValue) || 0;
  const minRem = Number(minRemuneration) || 0;
  const configuredServiceFee = Math.max(0, Number(serviceFee) || 0);
  const dailyFee = Math.max(0, Number(dailyStorageFee) || 0);
  const days = Math.max(0, Number(daysInStock) || 0);
  const advExp = Math.max(0, Number(advancedExpenses) || 0);
  const grace = Math.max(0, Number.isFinite(Number(storageGraceDays)) ? Number(storageGraceDays) : DEFAULT_STORAGE_GRACE_DAYS);

  let storeCommission = 0;
  if (remunerationType === 'percentual') {
    const rawComm = (price * remValue) / 100;
    storeCommission = Math.max(rawComm, minRem);
  } else if (remunerationType === 'valor_liquido') {
    storeCommission = Math.max(0, price - remValue);
  }

  let chargeableStorageDays = days;
  const usesGraceSchedule = Boolean(chargeStorageOnlyAfterGrace || contractEnd || withdrawalRequestedAt);
  if (usesGraceSchedule) {
    const refMs = referenceDate instanceof Date
      ? Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate())
      : (isoToUtcMs(String(referenceDate || '').slice(0, 10)) ?? Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
    const withdrawMs = isoToUtcMs(String(withdrawalRequestedAt || '').slice(0, 10));
    const endMs = isoToUtcMs(String(contractEnd || '').slice(0, 10));
    const anchorMs = withdrawMs !== null && endMs !== null
      ? Math.min(withdrawMs, endMs)
      : (withdrawMs ?? endMs);
    if (anchorMs === null) {
      chargeableStorageDays = 0;
    } else {
      const graceEndMs = anchorMs + grace * DAY_MS;
      chargeableStorageDays = refMs > graceEndMs ? Math.floor((refMs - graceEndMs) / DAY_MS) : 0;
    }
  }

  let effectiveServiceFee = configuredServiceFee;
  if (preparationChargeRule === 'early_unmotivated_withdrawal') {
    effectiveServiceFee = settlementEvent === 'early_withdrawal' ? configuredServiceFee : 0;
  } else if (settlementEvent === 'on_time_return' || settlementEvent === 'early_withdrawal') {
    effectiveServiceFee = 0;
  }

  const totalStorageFee = round2(chargeableStorageDays * dailyFee);
  const totalStoreDeductions = round2(storeCommission + effectiveServiceFee + totalStorageFee + advExp);

  let ownerNetPayout = 0;
  if (remunerationType === 'valor_liquido') {
    ownerNetPayout = Math.max(0, round2(remValue - effectiveServiceFee - totalStorageFee - advExp));
  } else {
    ownerNetPayout = Math.max(0, round2(price - totalStoreDeductions));
  }

  return {
    vehiclePrice: round2(price),
    storeCommission: round2(storeCommission),
    serviceFee: round2(effectiveServiceFee),
    configuredServiceFee: round2(configuredServiceFee),
    dailyStorageFee: round2(dailyFee),
    daysInStock: days,
    chargeableStorageDays,
    totalStorageFee,
    advancedExpenses: round2(advExp),
    totalStoreDeductions,
    ownerNetPayout,
    storeTotalRevenue: round2(storeCommission + effectiveServiceFee + totalStorageFee),
    preparationChargeRule,
    settlementEvent
  };
}

/**
 * Verifica vencimento contratual, carência sem cobrança e início das diárias.
 */
export function checkConsignmentStatus(
  contractEndDate,
  storageGraceDays = DEFAULT_STORAGE_GRACE_DAYS,
  now = new Date(),
  withdrawalRequestedAt = null
) {
  if (!contractEndDate) {
    return {
      isExpired: false,
      inGracePeriod: false,
      storageAccruing: false,
      daysRemaining: 0,
      graceDaysRemaining: 0,
      daysPastGrace: 0,
      warning: null,
      phase: 'ativo'
    };
  }
  const endMs = isoToUtcMs(String(contractEndDate).slice(0, 10));
  const withdrawMs = isoToUtcMs(String(withdrawalRequestedAt || '').slice(0, 10));
  const nowDayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const grace = Math.max(0, Number.isFinite(Number(storageGraceDays)) ? Number(storageGraceDays) : DEFAULT_STORAGE_GRACE_DAYS);

  if (endMs === null) {
    return { isExpired: false, inGracePeriod: false, storageAccruing: false, daysRemaining: 0, graceDaysRemaining: 0, daysPastGrace: 0, warning: null, phase: 'ativo' };
  }

  const diffTime = endMs - nowDayMs;
  const daysRemaining = Math.ceil(diffTime / DAY_MS);
  const isExpired = daysRemaining < 0;
  const anchorMs = withdrawMs !== null ? Math.min(endMs, withdrawMs) : endMs;
  const graceEndMs = anchorMs + grace * DAY_MS;
  const daysPastAnchor = nowDayMs > anchorMs ? Math.floor((nowDayMs - anchorMs) / DAY_MS) : 0;
  const storageAccruing = nowDayMs > graceEndMs;
  const daysPastGrace = storageAccruing ? Math.floor((nowDayMs - graceEndMs) / DAY_MS) : 0;
  const inGracePeriod = nowDayMs > anchorMs && !storageAccruing;
  const graceDaysRemaining = inGracePeriod ? Math.max(0, Math.ceil((graceEndMs - nowDayMs) / DAY_MS)) : 0;

  let warning = null;
  let phase = 'ativo';
  if (storageAccruing) {
    phase = 'cobrando_diaria';
    warning = `Carência encerrada há ${daysPastGrace} dia(s): diária de guarda em cobrança`;
  } else if (inGracePeriod) {
    phase = 'carencia';
    warning = `Em carência para retirada (${graceDaysRemaining} dia(s) restante(s) sem diária)`;
  } else if (daysRemaining <= 7 && daysRemaining >= 0) {
    phase = 'vencendo';
    warning = 'Vencendo nos próximos 7 dias';
  }

  return {
    isExpired,
    inGracePeriod,
    storageAccruing,
    daysRemaining,
    graceDaysRemaining,
    daysPastGrace,
    daysPastAnchor,
    warning,
    phase
  };
}

export function buildEmptyConsignmentForm(vehicle = null, todayIso = new Date().toISOString().slice(0, 10)) {
  const start = isValidIsoDate(todayIso) ? todayIso : new Date().toISOString().slice(0, 10);
  const price = vehicle ? Number(vehicle.price ?? vehicle.preco ?? 0) || '' : '';
  const floor = price ? Math.round(Number(price) * 0.94) : '';
  return {
    vehicle_id: vehicle ? String(vehicle.id) : '',
    person_type: 'pf',
    owner_name: '',
    owner_document: '',
    owner_rg: '',
    owner_rg_issuer: 'SSP/SP',
    legal_rep_name: '',
    legal_rep_cpf: '',
    owner_phone: '',
    owner_email: '',
    address_zip: '',
    address_street: '',
    address_number: '',
    address_complement: '',
    address_neighborhood: '',
    address_city: '',
    address_state: 'SP',
    vehicle_brand_model: vehicle ? String(vehicle.title || vehicle.nome || '') : '',
    vehicle_year: vehicle ? String(vehicle.year || vehicle.ano || '') : '',
    vehicle_plate: vehicle?.plate ? formatPlate(vehicle.plate) : '',
    vehicle_renavam: vehicle?.renavam ? normalizeRenavam(vehicle.renavam) : '',
    vehicle_chassis: vehicle?.chassis || vehicle?.chassi ? normalizeChassis(vehicle.chassis || vehicle.chassi) : '',
    vehicle_color: vehicle ? String(vehicle.color || vehicle.cor || '') : '',
    vehicle_km: vehicle && vehicle.km !== undefined && vehicle.km !== null ? String(vehicle.km) : '',
    has_spare_key: true,
    has_manual: true,
    has_spare_tire_jack: true,
    has_inspection_report: false,
    inspection_notes: '',
    contract_start: start,
    contract_end: calculateConsignmentEndDate(start, DEFAULT_CONSIGNMENT_TERM_DAYS),
    renewal_mode: 'termo_aditivo',
    advertised_price: price ? String(price) : '',
    min_sale_price: floor ? String(floor) : '',
    discount_auth_rule: 'pre_approved_floor',
    accepted_payment_methods: ['avista', 'financiamento', 'consorcio'],
    trade_settlement_rule: 'repasse_integral_dinheiro_loja',
    remuneration_type: 'percentual',
    remuneration_value: '6',
    min_remuneration: '3500',
    daily_storage_fee: '15',
    storage_grace_days: String(DEFAULT_STORAGE_GRACE_DAYS),
    preparation_fee: '350',
    preparation_scope: 'Lavagem técnica detalhada, higienização interna, fotos em estúdio e vistoria cautelar.',
    preparation_charge_rule: 'on_sale_only',
    advanced_expenses: '0',
    payout_deadline_days: String(DEFAULT_PAYOUT_DEADLINE_DAYS),
    payout_trigger_milestone: DEFAULT_PAYOUT_MILESTONE,
    payout_late_penalty_pct: String(DEFAULT_PAYOUT_LATE_PENALTY_PCT),
    payout_late_interest_pct: String(DEFAULT_PAYOUT_LATE_INTEREST_PCT),
    bank_name: '',
    bank_branch: '',
    bank_account: '',
    bank_account_type: 'corrente',
    pix_key: '',
    bank_holder_document: '',
    ownership_eviction_declared: false,
    encumbrance_status: 'livre',
    encumbrance_bank: '',
    encumbrance_balance: '',
    custody_insurance_coverage: 'Seguro total de pátio e cobertura patrimonial contra roubo, furto, incêndio e colisão sob guarda da loja.',
    test_drive_rule: 'Test-drive permitido exclusivamente com acompanhamento de consultor da loja e CNH válida do interessado.',
    detran_notice_days: '30',
    early_withdrawal_notice_hours: '72',
    end_of_term_option: 'devolucao_vistoria',
    witness1_name: '',
    witness1_cpf: '',
    witness2_name: '',
    witness2_cpf: ''
  };
}

export function buildDemoConsignmentForm(vehicle = null, todayIso = new Date().toISOString().slice(0, 10)) {
  const base = buildEmptyConsignmentForm(vehicle, todayIso);
  const price = Number(vehicle?.price ?? vehicle?.preco ?? 120000) || 120000;
  return {
    ...base,
    vehicle_id: vehicle ? String(vehicle.id) : base.vehicle_id,
    person_type: 'pf',
    owner_name: 'Fernando Prado de Almeida',
    owner_document: '529.982.247-25',
    owner_rg: '42.876.519-0',
    owner_rg_issuer: 'SSP/SP',
    owner_phone: '(11) 98765-4321',
    owner_email: 'fernando.prado@exemplo.com.br',
    address_zip: '01310-100',
    address_street: 'Avenida Paulista',
    address_number: '1500',
    address_complement: 'Conjunto 82',
    address_neighborhood: 'Bela Vista',
    address_city: 'São Paulo',
    address_state: 'SP',
    vehicle_brand_model: vehicle ? String(vehicle.title || vehicle.nome || 'Sedan Executivo 2.0') : 'Sedan Executivo 2.0',
    vehicle_year: vehicle ? String(vehicle.year || vehicle.ano || '2023/2024') : '2023/2024',
    vehicle_plate: vehicle?.plate ? formatPlate(vehicle.plate) : 'FGH2J34',
    vehicle_renavam: '00639884962',
    vehicle_chassis: '9BRB33BE6P1000001',
    vehicle_color: vehicle ? String(vehicle.color || vehicle.cor || 'Cinza') : 'Cinza',
    vehicle_km: vehicle && vehicle.km !== undefined ? String(vehicle.km) : '18500',
    has_spare_key: true,
    has_manual: true,
    has_spare_tire_jack: true,
    has_inspection_report: true,
    inspection_notes: 'Sem avarias estruturais; pintura original em bom estado.',
    advertised_price: String(price),
    min_sale_price: String(Math.round(price * 0.94)),
    bank_name: 'Banco do Brasil (001)',
    bank_branch: '1234-5',
    bank_account: '56789-0',
    bank_account_type: 'corrente',
    pix_key: '529.982.247-25',
    bank_holder_document: '529.982.247-25',
    ownership_eviction_declared: true,
    witness1_name: 'Marcos Oliveira',
    witness1_cpf: '111.444.777-35',
    witness2_name: 'Juliana Santos',
    witness2_cpf: '390.533.447-05'
  };
}

export function validateAndNormalizeConsignmentInput(
  raw = {},
  { store = {}, vehicle = null, requireCompleteStore = true } = {}
) {
  const errors = {};
  const addError = (field, message) => {
    if (!errors[field]) errors[field] = message;
  };

  // 0. Validação da Consignatária (Loja)
  const storeName = normalizePlain(store.legal_name || store.name || store.trade_name || '');
  const storeCnpjRaw = String(store.cnpj || '').trim();
  if (requireCompleteStore && (!storeName || !isValidCnpj(storeCnpjRaw))) {
    addError('store', 'Cadastre a Razão Social e um CNPJ válido na aba "Loja" antes de registrar a consignação.');
  }

  // 1. Partes Contratantes (PF / PJ)
  const personType = raw.person_type === 'pj' ? 'pj' : raw.person_type === 'pf' ? 'pf' : '';
  if (!personType) addError('person_type', 'Selecione Pessoa Física ou Pessoa Jurídica.');

  const ownerName = normalizePlain(raw.owner_name || '');
  if (!isPlainContractText(ownerName, 120) || ownerName.length < 3) {
    addError('owner_name', personType === 'pj'
      ? 'Informe a Razão Social completa da empresa consignante (3 a 120 caracteres).'
      : 'Informe o nome completo do consignante (3 a 120 caracteres).');
  }

  let ownerDoc = '';
  let ownerDocFormatted = '';
  let ownerRg = '';
  let ownerRgIssuer = '';
  let legalRepName = '';
  let legalRepCpf = '';

  if (personType === 'pj') {
    const cleanCnpj = onlyDigits(raw.owner_document);
    if (!isValidCnpj(cleanCnpj)) {
      addError('owner_document', 'Informe um CNPJ válido com 14 dígitos verificadores.');
    } else {
      ownerDoc = cleanCnpj;
      ownerDocFormatted = maskCnpjInput(cleanCnpj);
    }
    legalRepName = normalizePlain(raw.legal_rep_name || '');
    if (!isPlainContractText(legalRepName, 120) || legalRepName.length < 3) {
      addError('legal_rep_name', 'Informe o nome completo do representante legal da empresa.');
    }
    const cleanRepCpf = onlyDigits(raw.legal_rep_cpf);
    if (!isValidCpf(cleanRepCpf)) {
      addError('legal_rep_cpf', 'Informe um CPF válido do representante legal.');
    } else {
      legalRepCpf = maskCpfInput(cleanRepCpf);
    }
  } else {
    const cleanCpf = onlyDigits(raw.owner_document);
    if (!isValidCpf(cleanCpf)) {
      addError('owner_document', 'Informe um CPF válido com 11 dígitos verificadores.');
    } else {
      ownerDoc = cleanCpf;
      ownerDocFormatted = maskCpfInput(cleanCpf);
    }
    ownerRg = normalizePlain(raw.owner_rg || '');
    if (!isPlainContractText(ownerRg, 30) || ownerRg.length < 4) {
      addError('owner_rg', 'Informe o número do RG do consignante.');
    }
    ownerRgIssuer = normalizePlain(raw.owner_rg_issuer || '').toUpperCase();
    if (!isPlainContractText(ownerRgIssuer, 20) || ownerRgIssuer.length < 2) {
      addError('owner_rg_issuer', 'Informe o órgão emissor do RG (ex.: SSP/SP).');
    }
  }

  const ownerPhone = normalizePlain(raw.owner_phone || '');
  if (!isValidBrPhone(ownerPhone)) {
    addError('owner_phone', 'Informe um telefone ou WhatsApp válido com DDD.');
  }

  const ownerEmail = String(raw.owner_email || '').trim().toLowerCase();
  if (!ownerEmail || !isValidEmail(ownerEmail)) {
    addError('owner_email', 'Informe um e-mail válido do consignante.');
  }

  const addressZip = onlyDigits(raw.address_zip);
  if (!isValidCep(addressZip)) addError('address_zip', 'Informe um CEP válido com 8 dígitos.');
  const addressStreet = normalizePlain(raw.address_street || '');
  if (!isPlainContractText(addressStreet, 120) || addressStreet.length < 3) addError('address_street', 'Informe o logradouro.');
  const addressNumber = normalizePlain(raw.address_number || '');
  if (!isPlainContractText(addressNumber, 20) || addressNumber.length < 1) addError('address_number', 'Informe o número.');
  const addressComplement = normalizePlain(raw.address_complement || '');
  if (addressComplement && !isPlainContractText(addressComplement, 60)) addError('address_complement', 'Complemento inválido.');
  const addressNeighborhood = normalizePlain(raw.address_neighborhood || '');
  if (!isPlainContractText(addressNeighborhood, 80) || addressNeighborhood.length < 2) addError('address_neighborhood', 'Informe o bairro.');
  const addressCity = normalizePlain(raw.address_city || '');
  if (!isPlainContractText(addressCity, 80) || addressCity.length < 2) addError('address_city', 'Informe a cidade.');
  const addressState = normalizePlain(raw.address_state || '').toUpperCase();
  if (!isValidUf(addressState)) addError('address_state', 'Selecione uma UF válida.');

  // 2. Identificação e Vistoria do Veículo
  const vehicleIdRaw = String(raw.vehicle_id ?? '').trim();
  if (!vehicleIdRaw) addError('vehicle_id', 'Selecione um veículo do estoque.');
  if (vehicle && String(vehicle.status || '').toLowerCase() === 'vendido') {
    addError('vehicle_id', 'Este veículo já está marcado como vendido e não pode entrar em nova consignação.');
  }

  const vehicleBrandModel = normalizePlain(raw.vehicle_brand_model || '');
  if (!isPlainContractText(vehicleBrandModel, 120) || vehicleBrandModel.length < 3) {
    addError('vehicle_brand_model', 'Informe marca e modelo do veículo.');
  }
  const vehicleYear = normalizePlain(raw.vehicle_year || '');
  if (!isPlainContractText(vehicleYear, 20) || !/^\d{4}(\/\d{4})?$/.test(vehicleYear)) {
    addError('vehicle_year', 'Informe o ano no formato AAAA ou AAAA/AAAA.');
  }
  const vehiclePlate = normalizePlate(raw.vehicle_plate);
  if (!isValidPlate(vehiclePlate)) {
    addError('vehicle_plate', 'Informe uma placa válida (padrão antigo ou Mercosul).');
  }
  const vehicleRenavam = normalizeRenavam(raw.vehicle_renavam);
  if (!isValidRenavam(vehicleRenavam)) {
    addError('vehicle_renavam', 'Informe um RENAVAM válido com 11 dígitos.');
  }
  const vehicleChassis = normalizeChassis(raw.vehicle_chassis);
  if (!isValidChassis(vehicleChassis)) {
    addError('vehicle_chassis', 'Informe o chassi (VIN) com 17 caracteres alfanuméricos (sem I, O ou Q).');
  }
  const vehicleColor = normalizePlain(raw.vehicle_color || '');
  if (!isPlainContractText(vehicleColor, 40) || vehicleColor.length < 2) {
    addError('vehicle_color', 'Informe a cor do veículo.');
  }
  const vehicleKm = toNumber(raw.vehicle_km);
  if (!Number.isInteger(vehicleKm) || vehicleKm < 0 || vehicleKm > 2000000) {
    addError('vehicle_km', 'Informe uma quilometragem inteira maior ou igual a zero.');
  }
  const inspectionNotes = String(raw.inspection_notes || '').trim();
  if (inspectionNotes && !isPlainContractText(inspectionNotes, 1000, { allowNewlines: true })) {
    addError('inspection_notes', 'Observações da vistoria devem conter apenas texto simples (até 1.000 caracteres).');
  }

  // 3. Vigência, Finanças, Negociação, Taxas e Antifraude Bancário
  const contractStart = String(raw.contract_start || '').trim();
  const contractEnd = String(raw.contract_end || '').trim();
  if (!isValidIsoDate(contractStart)) addError('contract_start', 'Informe uma data inicial válida (AAAA-MM-DD).');
  if (!isValidIsoDate(contractEnd)) addError('contract_end', 'Informe uma data final válida (AAAA-MM-DD).');
  if (isValidIsoDate(contractStart) && isValidIsoDate(contractEnd) && contractEnd < contractStart) {
    addError('contract_end', 'O término da vigência não pode ser anterior ao início.');
  }
  const renewalMode = String(raw.renewal_mode || 'termo_aditivo');
  if (!CONSIGNMENT_RENEWAL_MODES.some(item => item.id === renewalMode)) {
    addError('renewal_mode', 'Selecione um regime de renovação válido.');
  }

  const advertisedPrice = toNumber(raw.advertised_price);
  if (!(advertisedPrice > 0) || advertisedPrice > 100000000) {
    addError('advertised_price', 'O Preço de Venda Anunciado deve ser maior que R$ 0,00.');
  }
  const minSalePrice = toNumber(raw.min_sale_price);
  if (!(minSalePrice > 0) || minSalePrice > 100000000) {
    addError('min_sale_price', 'Informe o Piso Mínimo de Negociação maior que R$ 0,00.');
  } else if (advertisedPrice > 0 && minSalePrice > advertisedPrice) {
    addError('min_sale_price', 'O Piso Mínimo de Negociação não pode ultrapassar o Preço de Venda Anunciado.');
  }

  const remunerationType = String(raw.remuneration_type || '');
  if (!['percentual', 'valor_liquido'].includes(remunerationType)) {
    addError('remuneration_type', 'Selecione a modalidade de remuneração (Percentual ou Valor Líquido Fixo).');
  }

  const remValue = toNumber(raw.remuneration_value);
  let minRemuneration = 0;
  if (remunerationType === 'valor_liquido') {
    if (!Number.isFinite(remValue) || remValue < MIN_OVERPRICE_LIQUID_VALUE) {
      addError('remuneration_value', `No modo Valor Líquido Fixo (Overprice), informe ao menos ${MIN_OVERPRICE_LIQUID_VALUE.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`);
    } else if (advertisedPrice > 0 && remValue >= advertisedPrice) {
      addError('remuneration_value', 'O Valor Líquido ao Consignante deve ser estritamente menor que o Preço de Venda Anunciado.');
    } else if (minSalePrice > 0 && minSalePrice < remValue) {
      addError('min_sale_price', 'O Piso Mínimo de Negociação não pode ser menor que o Valor Líquido garantido ao consignante.');
    }
    minRemuneration = 0;
  } else if (remunerationType === 'percentual') {
    if (!Number.isFinite(remValue) || remValue <= 0 || remValue > 100) {
      addError('remuneration_value', 'Informe um percentual de comissão maior que 0% e de até 100%.');
    }
    const parsedMin = toNumber(raw.min_remuneration, 0);
    if (!Number.isFinite(parsedMin) || parsedMin < 0 || parsedMin > 100000000) {
      addError('min_remuneration', 'A Comissão Mínima Garantida deve ser maior ou igual a zero.');
    } else if (advertisedPrice > 0 && parsedMin >= advertisedPrice) {
      addError('min_remuneration', 'A Comissão Mínima Garantida deve ser menor que o Preço de Venda Anunciado.');
    } else {
      minRemuneration = parsedMin;
    }
  }

  const discountAuthRule = String(raw.discount_auth_rule || '');
  if (!DISCOUNT_AUTH_RULES.some(item => item.id === discountAuthRule)) {
    addError('discount_auth_rule', 'Defina quem autoriza descontos na negociação.');
  }

  const rawPayments = Array.isArray(raw.accepted_payment_methods) ? raw.accepted_payment_methods : [];
  const acceptedPaymentMethods = [...new Set(rawPayments.filter(id => PAYMENT_METHOD_OPTIONS.some(opt => opt.id === id)))];
  if (acceptedPaymentMethods.length === 0) {
    addError('accepted_payment_methods', 'Selecione ao menos uma forma de pagamento aceita.');
  }
  const hasTrade = acceptedPaymentMethods.includes('troca');
  const tradeSettlementRule = hasTrade ? String(raw.trade_settlement_rule || '') : '';
  if (hasTrade && !TRADE_SETTLEMENT_RULES.some(item => item.id === tradeSettlementRule)) {
    addError('trade_settlement_rule', 'Defina a regra de liquidação ao consignante quando houver veículo na troca.');
  }

  const dailyStorageFee = toNumber(raw.daily_storage_fee, 0);
  if (!Number.isFinite(dailyStorageFee) || dailyStorageFee < 0 || dailyStorageFee > 10000) {
    addError('daily_storage_fee', 'A diária de guarda deve ser um valor maior ou igual a zero.');
  }
  const storageGraceDays = toNumber(raw.storage_grace_days, DEFAULT_STORAGE_GRACE_DAYS);
  if (!Number.isInteger(storageGraceDays) || storageGraceDays < 0 || storageGraceDays > 60) {
    addError('storage_grace_days', 'A carência para retirada após vencimento/aviso deve ser de 0 a 60 dias.');
  }

  const preparationFee = toNumber(raw.preparation_fee ?? raw.service_fee, 0);
  if (!Number.isFinite(preparationFee) || preparationFee < 0 || preparationFee > 100000) {
    addError('preparation_fee', 'A taxa de preparação/higienização deve ser maior ou igual a zero.');
  }
  const preparationScope = normalizePlain(raw.preparation_scope || '');
  if (preparationFee > 0 && (!isPlainContractText(preparationScope, 300) || preparationScope.length < 5)) {
    addError('preparation_scope', 'Descreva o escopo dos serviços da taxa de preparação/higienização.');
  }
  const preparationChargeRule = String(raw.preparation_charge_rule || '');
  if (!PREPARATION_CHARGE_RULES.some(item => item.id === preparationChargeRule)) {
    addError('preparation_charge_rule', 'Selecione a regra de cobrança da taxa de preparação.');
  }

  const advancedExpenses = toNumber(raw.advanced_expenses, 0);
  if (!Number.isFinite(advancedExpenses) || advancedExpenses < 0 || advancedExpenses > 1000000) {
    addError('advanced_expenses', 'Despesas adiantadas devem ser maiores ou iguais a zero.');
  }

  const payoutDeadlineDays = toNumber(raw.payout_deadline_days, DEFAULT_PAYOUT_DEADLINE_DAYS);
  if (!Number.isInteger(payoutDeadlineDays) || payoutDeadlineDays < 0 || payoutDeadlineDays > 90) {
    addError('payout_deadline_days', 'O prazo de repasse deve ser um número inteiro de 0 a 90 dias.');
  }
  const payoutMilestone = normalizePlain(raw.payout_trigger_milestone || '');
  if (!isPlainContractText(payoutMilestone, 250) || payoutMilestone.length < 5) {
    addError('payout_trigger_milestone', 'Informe o marco inicial obrigatório do prazo de repasse.');
  }
  const payoutPenaltyPct = toNumber(raw.payout_late_penalty_pct, DEFAULT_PAYOUT_LATE_PENALTY_PCT);
  if (!Number.isFinite(payoutPenaltyPct) || payoutPenaltyPct < 0 || payoutPenaltyPct > 50) {
    addError('payout_late_penalty_pct', 'Informe a multa por atraso entre 0% e 50%.');
  }
  const payoutInterestPct = toNumber(raw.payout_late_interest_pct, DEFAULT_PAYOUT_LATE_INTEREST_PCT);
  if (!Number.isFinite(payoutInterestPct) || payoutInterestPct < 0 || payoutInterestPct > 20) {
    addError('payout_late_interest_pct', 'Informe os juros de mora ao mês entre 0% e 20%.');
  }

  // Dados Bancários Estruturados + Bloqueio Antifraude
  const bankName = normalizePlain(raw.bank_name || '');
  if (!isPlainContractText(bankName, 80) || bankName.length < 2) addError('bank_name', 'Informe o banco para repasse.');
  const bankBranch = normalizePlain(raw.bank_branch || '');
  if (!isPlainContractText(bankBranch, 20) || bankBranch.length < 2) addError('bank_branch', 'Informe a agência bancária.');
  const bankAccount = normalizePlain(raw.bank_account || '');
  if (!isPlainContractText(bankAccount, 30) || bankAccount.length < 2) addError('bank_account', 'Informe o número da conta com dígito.');
  const bankAccountType = String(raw.bank_account_type || '');
  if (!['corrente', 'poupanca'].includes(bankAccountType)) addError('bank_account_type', 'Selecione Corrente ou Poupança.');
  const pixKey = normalizePlain(raw.pix_key || '');
  if (pixKey && !isPlainContractText(pixKey, 120)) addError('pix_key', 'Chave PIX inválida.');

  const holderDocCheck = validateCpfOrCnpj(raw.bank_holder_document);
  if (!holderDocCheck.valid) {
    addError('bank_holder_document', 'Informe um CPF ou CNPJ válido do titular da conta.');
  } else if (ownerDoc && holderDocCheck.digits !== ownerDoc) {
    addError('bank_holder_document', 'Bloqueio antifraude: o CPF/CNPJ do titular da conta deve ser idêntico ao do Consignante.');
  }

  // 4. Situação Jurídica, Custódia e Detran
  if (raw.ownership_eviction_declared !== true) {
    addError('ownership_eviction_declared', 'Confirme a declaração obrigatória de propriedade, evicção e origem lícita.');
  }
  const encumbranceStatus = String(raw.encumbrance_status || '');
  if (!['livre', 'alienado'].includes(encumbranceStatus)) {
    addError('encumbrance_status', 'Informe a situação financeira / gravame do veículo.');
  }
  const encumbranceBank = normalizePlain(raw.encumbrance_bank || '');
  const encumbranceBalance = toNumber(raw.encumbrance_balance, 0);
  if (encumbranceStatus === 'alienado') {
    if (!isPlainContractText(encumbranceBank, 100) || encumbranceBank.length < 2) {
      addError('encumbrance_bank', 'Informe a instituição financeira detentora do gravame.');
    }
    if (!Number.isFinite(encumbranceBalance) || encumbranceBalance <= 0 || encumbranceBalance > 100000000) {
      addError('encumbrance_balance', 'Informe o saldo de quitação do financiamento/gravame maior que zero.');
    }
  }

  const custodyInsurance = normalizePlain(raw.custody_insurance_coverage || '');
  if (!isPlainContractText(custodyInsurance, 300) || custodyInsurance.length < 5) {
    addError('custody_insurance_coverage', 'Informe as condições de seguro e guarda do veículo na loja.');
  }
  const testDriveRule = normalizePlain(raw.test_drive_rule || '');
  if (!isPlainContractText(testDriveRule, 300) || testDriveRule.length < 5) {
    addError('test_drive_rule', 'Informe a regra para realização de test-drive.');
  }
  const detranNoticeDays = toNumber(raw.detran_notice_days, 30);
  if (!Number.isInteger(detranNoticeDays) || detranNoticeDays < 1 || detranNoticeDays > 60) {
    addError('detran_notice_days', 'Informe o prazo para comunicação de venda ao Detran (1 a 60 dias).');
  }

  // 5. Encerramento e Testemunhas
  const earlyNoticeHours = toNumber(raw.early_withdrawal_notice_hours, 72);
  if (!Number.isInteger(earlyNoticeHours) || earlyNoticeHours < 12 || earlyNoticeHours > 360) {
    addError('early_withdrawal_notice_hours', 'Informe o aviso prévio para retirada antecipada (12 a 360 horas).');
  }
  const endOfTermOption = String(raw.end_of_term_option || '');
  if (!END_OF_TERM_OPTIONS.some(item => item.id === endOfTermOption)) {
    addError('end_of_term_option', 'Selecione a destinação ao término da vigência.');
  }

  const witnesses = [];
  for (const idx of [1, 2]) {
    const nameKey = `witness${idx}_name`;
    const cpfKey = `witness${idx}_cpf`;
    const wName = normalizePlain(raw[nameKey] || '');
    const wCpfRaw = String(raw[cpfKey] || '').trim();
    if (wName || wCpfRaw) {
      if (!isPlainContractText(wName, 120) || wName.length < 3) addError(nameKey, `Informe o nome completo da ${idx}ª testemunha.`);
      if (!isValidCpf(wCpfRaw)) addError(cpfKey, `Informe um CPF válido para a ${idx}ª testemunha.`);
    }
    witnesses.push({ name: wName, cpf: wCpfRaw ? maskCpfInput(onlyDigits(wCpfRaw)) : '' });
  }

  const errorList = Object.values(errors);
  if (errorList.length) {
    return { valid: false, errorsByField: errors, errorList, normalized: null };
  }

  const formattedBankLine = `${bankName} · Ag. ${bankBranch} · Conta ${bankAccount} (${bankAccountType === 'poupanca' ? 'Poupança' : 'Corrente'})${pixKey ? ` · PIX: ${pixKey}` : ''}`;

  const normalized = {
    vehicle_id: vehicleIdRaw,
    person_type: personType,
    owner_name: ownerName,
    owner_document_digits: ownerDoc,
    owner_document: ownerDocFormatted,
    owner_rg: personType === 'pf' ? ownerRg : '',
    owner_rg_issuer: personType === 'pf' ? ownerRgIssuer : '',
    legal_rep_name: personType === 'pj' ? legalRepName : '',
    legal_rep_cpf: personType === 'pj' ? legalRepCpf : '',
    owner_phone: maskBrPhoneInput(ownerPhone),
    owner_email: ownerEmail,
    address_zip: maskCepInput(addressZip),
    address_street: addressStreet,
    address_number: addressNumber,
    address_complement: addressComplement,
    address_neighborhood: addressNeighborhood,
    address_city: addressCity,
    address_state: addressState,
    vehicle_brand_model: vehicleBrandModel,
    vehicle_year: vehicleYear,
    vehicle_plate: formatPlate(vehiclePlate),
    vehicle_renavam: vehicleRenavam,
    vehicle_chassis: vehicleChassis,
    vehicle_color: vehicleColor,
    vehicle_km: vehicleKm,
    has_spare_key: Boolean(raw.has_spare_key),
    has_manual: Boolean(raw.has_manual),
    has_spare_tire_jack: Boolean(raw.has_spare_tire_jack),
    has_inspection_report: Boolean(raw.has_inspection_report),
    inspection_notes: inspectionNotes,
    contract_start: contractStart,
    contract_end: contractEnd,
    renewal_mode: renewalMode,
    advertised_price: round2(advertisedPrice),
    min_sale_price: round2(minSalePrice),
    discount_auth_rule: discountAuthRule,
    accepted_payment_methods: acceptedPaymentMethods,
    trade_settlement_rule: tradeSettlementRule,
    remuneration_type: remunerationType,
    remuneration_value: round2(remValue),
    min_remuneration: round2(minRemuneration),
    daily_storage_fee: round2(dailyStorageFee),
    storage_grace_days: storageGraceDays,
    preparation_fee: round2(preparationFee),
    service_fee: round2(preparationFee),
    preparation_scope: preparationScope,
    preparation_charge_rule: preparationChargeRule,
    advanced_expenses: round2(advancedExpenses),
    payout_deadline_days: payoutDeadlineDays,
    payout_trigger_milestone: payoutMilestone,
    payout_no_unilateral_installment: true,
    payout_late_penalty_pct: round2(payoutPenaltyPct),
    payout_late_interest_pct: round2(payoutInterestPct),
    bank_name: bankName,
    bank_branch: bankBranch,
    bank_account: bankAccount,
    bank_account_type: bankAccountType,
    pix_key: pixKey,
    bank_holder_document_digits: holderDocCheck.digits,
    bank_holder_document: holderDocCheck.formatted,
    owner_bank_data: formattedBankLine,
    ownership_eviction_declared: true,
    encumbrance_status: encumbranceStatus,
    encumbrance_bank: encumbranceStatus === 'alienado' ? encumbranceBank : '',
    encumbrance_balance: encumbranceStatus === 'alienado' ? round2(encumbranceBalance) : 0,
    prior_debts_rule: 'Debitos anteriores a venda sao de responsabilidade do consignante; posteriores cabem a loja/comprador.',
    custody_insurance_coverage: custodyInsurance,
    test_drive_rule: testDriveRule,
    store_fine_liability: true,
    detran_notice_days: detranNoticeDays,
    early_withdrawal_notice_hours: earlyNoticeHours,
    end_of_term_option: endOfTermOption,
    witness1_name: witnesses[0].name,
    witness1_cpf: witnesses[0].cpf,
    witness2_name: witnesses[1].name,
    witness2_cpf: witnesses[1].cpf
  };

  return { valid: true, errorsByField: {}, errorList: [], normalized };
}

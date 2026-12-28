/**
 * packages/merchant-core/src/utils/contractRules.js
 * Regras puras, máscaras, validações matemáticas, padrões comerciais e construtor
 * estruturado de contratos (Recibo de Sinal, Termo de Vistoria Simples e Compra e Venda).
 * Compartilhado entre front-end (@autodealership/merchant-core) e back-end (Node/SQLite).
 */
import { storeIsoDate } from './exportNaming.js';
import {
  STORE_UFS,
  formatCurrencyFromCents,
  isPlainStoreText,
  maskCnpjInput,
  isValidCnpj,
  maskCepInput,
  maskBrPhoneInput,
  isValidBrPhone
} from './storeProfile.js';

export {
  STORE_UFS,
  formatCurrencyFromCents,
  isPlainStoreText,
  maskCnpjInput,
  isValidCnpj,
  maskCepInput,
  maskBrPhoneInput,
  isValidBrPhone
};

export const CONTRACT_DOC_TYPES = ['recibo_sinal', 'vistoria_simples', 'compra_venda'];

export const CONTRACT_DOC_LABELS = {
  recibo_sinal: 'Recibo de Sinal (Arras)',
  vistoria_simples: 'Termo de Vistoria Simples / Estado de Entrega',
  compra_venda: 'Contrato de Compra e Venda de Veículo'
};

export const CONTRACT_STATUS_LABELS = {
  rascunho: 'Rascunho',
  emitido: 'Emitido',
  assinado: 'Assinado',
  cancelado: 'Cancelado'
};

export const VEHICLE_STATUS_BY_CONTRACT_TYPE = {
  recibo_sinal: 'reservado',
  compra_venda: 'vendido',
  vistoria_simples: null
};

export const DEFAULT_TRANSFER_DEADLINE_DAYS = 7;
export const DEFAULT_WARRANTY_MODE = 'motor_cambio';
export const DEFAULT_WARRANTY_DAYS = 90;

export const WARRANTY_MODES = [
  { value: 'motor_cambio', label: 'Garantia contratual de motor e câmbio' },
  { value: 'completa', label: 'Garantia contratual completa' },
  { value: 'sem_garantia', label: 'Sem garantia contratual adicional (venda no estado)' }
];

export const PAYMENT_METHODS = [
  { value: 'pix', label: 'PIX' },
  { value: 'ted_doc', label: 'Transferência Bancária (TED/DOC)' },
  { value: 'financiamento', label: 'Financiamento Bancário' },
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'veiculo_troca', label: 'Veículo na troca' },
  { value: 'misto', label: 'Misto (combinação de formas)' }
];

export const TRANSFER_COST_OPTIONS = [
  { value: 'comprador', label: 'Comprador' },
  { value: 'vendedor', label: 'Vendedor' },
  { value: 'dividido', label: 'Dividido conforme observado' }
];

export const CONTRACT_DECLARATIONS_CONFIG = [
  {
    key: 'debits',
    label: 'Situação de débitos (IPVA, licenciamento e multas)',
    clearValue: 'livre',
    clearLabel: 'Livre e desembaraçado de débitos',
    issueValue: 'com_debitos',
    issueLabel: 'Com débitos assumidos conforme observação'
  },
  {
    key: 'encumbrance',
    label: 'Gravame ou alienação fiduciária',
    clearValue: 'sem_gravame',
    clearLabel: 'Sem gravame ou alienação fiduciária',
    issueValue: 'com_gravame',
    issueLabel: 'Com gravame ou alienação informados'
  },
  {
    key: 'history',
    label: 'Histórico de sinistro, leilão ou perda total',
    clearValue: 'sem_sinistro',
    clearLabel: 'Sem registro declarado de sinistro, leilão ou PT',
    issueValue: 'com_historico',
    issueLabel: 'Com histórico declarado pelo vendedor'
  },
  {
    key: 'recall',
    label: 'Recall pendente',
    clearValue: 'sem_recall',
    clearLabel: 'Sem recall pendente conhecido',
    issueValue: 'com_recall',
    issueLabel: 'Com recall pendente informado'
  }
];

export const CONTRACT_INSPECTION_ITEMS = [
  { key: 'estrutura_lataria', label: 'Estrutura e Lataria' },
  { key: 'pintura', label: 'Pintura' },
  { key: 'pneus_rodas', label: 'Pneus e Rodas' },
  { key: 'motor_cambio', label: 'Motor e Câmbio' },
  { key: 'eletrica_ar', label: 'Parte Elétrica e Ar-Condicionado' },
  { key: 'vidros_farois', label: 'Vidros e Faróis' },
  { key: 'itens_obrigatorios', label: 'Estepe, Macaco, Chave de Roda e Triângulo' },
  { key: 'documentacao_manual', label: 'Manual do Proprietário e CRLV' }
];

export const CONTRACT_INSPECTION_STATUSES = [
  { value: 'conforme', label: 'Conforme' },
  { value: 'ressalva', label: 'Com ressalva' },
  { value: 'nao_aplica', label: 'Não se aplica' }
];

export const CONTRACT_LEGAL_DISCLAIMER =
  'AVISO LEGAL E ORIENTAÇÃO DE CONFORMIDADE: Este documento é um modelo comercial estruturado. Prazos como transferência de propriedade (sugerido em 7 dias corridos) e comunicação de venda ao Detran variam conforme a legislação vigente e as normas estaduais. Recomenda-se revisão por advogado ou despachante antes do uso comercial definitivo.';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PLATE_RE = /^(?:[A-Z]{3}\d{4}|[A-Z]{3}\d[A-Z]\d{2})$/;
const CHASSIS_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
const UNSAFE_HTML_RE = /[<>]/;

export function escapeContractHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

export function isPlainContractText(value, maxLength = 300, { allowNewlines = false } = {}) {
  if (!isPlainStoreText(value, maxLength, { allowNewlines })) return false;
  if (UNSAFE_HTML_RE.test(value)) return false;
  if (/javascript\s*:/i.test(value)) return false;
  return true;
}

export function normalizePlain(value) {
  return String(value ?? '').trim();
}

export function isValidCpf(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  for (const length of [9, 10]) {
    let sum = 0;
    for (let i = 0; i < length; i += 1) sum += Number(digits[i]) * (length + 1 - i);
    if (((sum * 10) % 11) % 10 !== Number(digits[length])) return false;
  }
  return true;
}

export function maskCpfInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function maskCpfOrCnpjInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 14);
  return digits.length <= 11 ? maskCpfInput(digits) : maskCnpjInput(digits);
}

export function validateCpfOrCnpj(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 11 && isValidCpf(digits)) {
    return { valid: true, type: 'cpf', digits, formatted: maskCpfInput(digits) };
  }
  if (digits.length === 14 && isValidCnpj(digits)) {
    return { valid: true, type: 'cnpj', digits, formatted: maskCnpjInput(digits) };
  }
  return { valid: false, type: digits.length > 11 ? 'cnpj' : 'cpf', digits, formatted: maskCpfOrCnpjInput(digits) };
}

export function normalizePlate(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
}

export function formatPlate(raw) {
  const clean = normalizePlate(raw);
  return /^[A-Z]{3}\d{4}$/.test(clean) ? `${clean.slice(0, 3)}-${clean.slice(3)}` : clean;
}

export function isValidPlate(raw) {
  return PLATE_RE.test(normalizePlate(raw));
}

export function normalizeRenavam(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 11);
}

export function isValidRenavam(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const weights = [3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((acc, weight, idx) => acc + Number(digits[idx]) * weight, 0);
  const mod = (sum * 10) % 11;
  const dv = mod === 10 ? 0 : mod;
  return dv === Number(digits[10]);
}

export function normalizeChassis(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17);
}

export function isValidChassis(raw) {
  return CHASSIS_RE.test(normalizeChassis(raw));
}

export function isValidCep(raw) {
  return String(raw || '').replace(/\D/g, '').length === 8;
}

export function isValidUf(raw) {
  return STORE_UFS.includes(String(raw || '').trim().toUpperCase());
}

export function isValidEmail(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return true;
  return trimmed.length <= 160 && EMAIL_RE.test(trimmed);
}

export function isValidIsoDate(raw) {
  const text = String(raw || '').trim();
  if (!ISO_DATE_RE.test(text)) return false;
  const parsed = Date.parse(`${text}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === text;
}

export function formatDateBR(isoDate) {
  const text = String(isoDate || '').slice(0, 10);
  if (!ISO_DATE_RE.test(text)) return String(isoDate || '-');
  const [y, m, d] = text.split('-');
  return `${d}/${m}/${y}`;
}

export function formatCentsBRL(cents) {
  if (cents === null || cents === undefined || !Number.isSafeInteger(Number(cents))) {
    return formatCurrencyFromCents(cents);
  }
  return formatCurrencyFromCents(Number(cents));
}

export function parseCentsInput(raw) {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return null;
    return Number.isSafeInteger(raw) ? raw : Math.round(raw * 100);
  }
  const text = String(raw || '').trim();
  if (!text) return 0;
  const normalized = text.replace(/[^\d,.-]/g, '');
  if (!normalized || /^-/.test(normalized)) return null;
  let value;
  if (normalized.includes(',')) {
    value = Number(normalized.replace(/\./g, '').replace(',', '.'));
  } else {
    const parts = normalized.split('.');
    value = parts.length > 2 ? Number(parts.join('')) : Number(normalized);
  }
  if (!Number.isFinite(value) || value < 0) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function maskMoneyInputFromCents(cents) {
  const numeric = Number.isSafeInteger(Number(cents)) ? Math.max(0, Number(cents)) : 0;
  return (numeric / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatSellerAddress(profile = {}) {
  const parts = [
    [profile.address_street, profile.address_number].filter(Boolean).join(', '),
    profile.address_complement,
    profile.address_neighborhood,
    [profile.address_city, profile.address_state].filter(Boolean).join('/'),
    profile.address_zip ? `CEP ${maskCepInput(profile.address_zip)}` : ''
  ].filter(Boolean);
  return parts.join(' - ');
}

export function formatBuyerAddress(addr = {}) {
  if (typeof addr === 'string') return addr;
  const parts = [
    [addr.street, addr.number].filter(Boolean).join(', '),
    addr.complement,
    addr.neighborhood,
    [addr.city, addr.state].filter(Boolean).join('/'),
    addr.zip ? `CEP ${maskCepInput(addr.zip)}` : ''
  ].filter(Boolean);
  return parts.join(' - ');
}

export function defaultInspectionItems() {
  return CONTRACT_INSPECTION_ITEMS.map(item => ({
    key: item.key,
    label: item.label,
    status: 'conforme',
    note: ''
  }));
}

export function defaultDeclarations() {
  return {
    debitsStatus: 'livre',
    debitsNote: '',
    encumbranceStatus: 'sem_gravame',
    encumbranceNote: '',
    historyStatus: 'sem_sinistro',
    historyNote: '',
    recallStatus: 'sem_recall',
    recallNote: ''
  };
}

export function emptyContractFormState({ documentType = 'compra_venda', seller = {}, todayIso } = {}) {
  const today = todayIso || storeIsoDate();
  const place = [seller.address_city, seller.address_state].filter(Boolean).join('/');
  return {
    documentType,
    buyer: {
      mode: 'existing', // 'existing' | 'new'
      clientId: '',
      name: '',
      cpfCnpj: '',
      phone: '',
      email: '',
      rg: '',
      rgIssuer: '',
      maritalStatus: '',
      profession: '',
      address: {
        zip: '',
        street: '',
        number: '',
        complement: '',
        neighborhood: '',
        city: '',
        state: seller.address_state || ''
      }
    },
    vehicle: {
      source: 'stock', // 'stock' | 'manual'
      vehicleId: '',
      title: '',
      brand: '',
      model: '',
      version: '',
      yearFab: '',
      yearModel: '',
      plate: '',
      renavam: '',
      chassis: '',
      color: '',
      fuel: '',
      km: '',
      keysCount: '2'
    },
    declarations: defaultDeclarations(),
    inspection: {
      attachToSale: false,
      items: defaultInspectionItems(),
      generalNotes: ''
    },
    commercial: {
      totalCents: 0,
      depositCents: 0,
      depositDate: today,
      balanceDueDate: today,
      paymentMethod: 'pix',
      financeInstitution: '',
      tradeInDescription: '',
      paymentNotes: '',
      transferCostResponsibility: 'comprador',
      transferDeadlineDays: DEFAULT_TRANSFER_DEADLINE_DAYS,
      warrantyMode: DEFAULT_WARRANTY_MODE,
      warrantyDays: DEFAULT_WARRANTY_DAYS,
      warrantyKmLimit: '',
      deliveryDate: today,
      deliveryLocation: formatSellerAddress(seller) || place || ''
    },
    closing: {
      signatureDate: today,
      signaturePlace: place || '',
      jurisdictionForum: place || '',
      witnesses: []
    },
    clauses: {}
  };
}

function addFieldError(fieldErrors, path, message) {
  if (!fieldErrors[path]) fieldErrors[path] = message;
}

function validatePlainRequired(fieldErrors, path, value, label, maxLen = 160, { allowNewlines = false } = {}) {
  const trimmed = normalizePlain(value);
  if (!trimmed) {
    addFieldError(fieldErrors, path, `${label} é obrigatório.`);
    return '';
  }
  if (!isPlainContractText(trimmed, maxLen, { allowNewlines })) {
    addFieldError(fieldErrors, path, `${label} contém caracteres inválidos ou excede ${maxLen} caracteres.`);
    return trimmed;
  }
  return trimmed;
}

function validatePlainOptional(fieldErrors, path, value, label, maxLen = 200, { allowNewlines = false } = {}) {
  const trimmed = normalizePlain(value);
  if (!trimmed) return '';
  if (!isPlainContractText(trimmed, maxLen, { allowNewlines })) {
    addFieldError(fieldErrors, path, `${label} contém caracteres inválidos ou excede ${maxLen} caracteres.`);
  }
  return trimmed;
}

export function validateAndNormalizeContractInput(rawInput = {}, sellerProfile = {}, options = {}) {
  const fieldErrors = {};
  const documentType = normalizePlain(rawInput.documentType || rawInput.type);

  if (!CONTRACT_DOC_TYPES.includes(documentType)) {
    return {
      ok: false,
      blockerCode: 'VALIDATION_ERROR',
      error: 'Selecione um tipo de documento válido.',
      fieldErrors: { documentType: 'Tipo de documento inválido.' },
      normalized: null
    };
  }

  const legalName = normalizePlain(sellerProfile.legal_name);
  const tradeName = normalizePlain(sellerProfile.trade_name || sellerProfile.store_name);
  const storeCnpj = validateCpfOrCnpj(sellerProfile.cnpj || '');
  const sellerAddress = formatSellerAddress(sellerProfile);
  const sellerNameDisplay = legalName || tradeName || normalizePlain(sellerProfile.store_name);

  if (documentType !== 'vistoria_simples') {
    if (!legalName || !storeCnpj.valid || storeCnpj.type !== 'cnpj') {
      return {
        ok: false,
        blockerCode: 'STORE_PROFILE_INCOMPLETE',
        error: 'Cadastre a Razão Social e um CNPJ válido da loja na aba "Loja" antes de emitir contratos ou recibos.',
        fieldErrors: {
          seller: 'Dados cadastrais obrigatórios da loja ausentes na aba "Loja" (Razão Social e CNPJ).'
        },
        normalized: null
      };
    }
  } else if (!sellerNameDisplay) {
    return {
      ok: false,
      blockerCode: 'STORE_PROFILE_INCOMPLETE',
      error: 'Informe ao menos o nome da loja na aba "Loja" antes de emitir o termo de vistoria.',
      fieldErrors: { seller: 'Nome da loja ausente na aba "Loja".' },
      normalized: null
    };
  }

  const seller = {
    storeName: normalizePlain(sellerProfile.store_name),
    legalName: sellerNameDisplay,
    tradeName: tradeName || sellerNameDisplay,
    cnpj: storeCnpj.valid && storeCnpj.type === 'cnpj' ? storeCnpj.formatted : normalizePlain(sellerProfile.cnpj),
    responsibleName: normalizePlain(sellerProfile.responsible_name),
    phone: normalizePlain(sellerProfile.whatsapp || sellerProfile.phone),
    email: normalizePlain(sellerProfile.email),
    address: sellerAddress,
    city: normalizePlain(sellerProfile.address_city),
    state: normalizePlain(sellerProfile.address_state).toUpperCase()
  };

  // --- Comprador ---
  const bIn = rawInput.buyer || {};
  const buyerMode = bIn.mode === 'existing' ? 'existing' : 'new';
  const parsedClientId = bIn.clientId !== undefined && bIn.clientId !== null && bIn.clientId !== '' ? Number(bIn.clientId) : null;
  if (buyerMode === 'existing' && !Number.isInteger(parsedClientId)) {
    addFieldError(fieldErrors, 'buyer.clientId', 'Selecione um cliente cadastrado ou escolha cadastrar novo cliente.');
  }
  const buyerName = validatePlainRequired(fieldErrors, 'buyer.name', bIn.name, 'Nome do comprador', 140);
  const docCheck = validateCpfOrCnpj(bIn.cpfCnpj);
  if (!normalizePlain(bIn.cpfCnpj)) {
    addFieldError(fieldErrors, 'buyer.cpfCnpj', 'CPF ou CNPJ do comprador é obrigatório.');
  } else if (!docCheck.valid) {
    addFieldError(fieldErrors, 'buyer.cpfCnpj', 'Informe um CPF ou CNPJ válido.');
  }
  const phoneText = normalizePlain(bIn.phone);
  if (!phoneText) {
    addFieldError(fieldErrors, 'buyer.phone', 'Telefone / WhatsApp do comprador é obrigatório.');
  } else if (!isValidBrPhone(phoneText)) {
    addFieldError(fieldErrors, 'buyer.phone', 'Informe um telefone/WhatsApp brasileiro válido com DDD.');
  }
  const buyerEmail = normalizePlain(bIn.email).toLowerCase();
  if (buyerEmail && !isValidEmail(buyerEmail)) {
    addFieldError(fieldErrors, 'buyer.email', 'Informe um e-mail válido.');
  }

  const addrIn = bIn.address || {};
  const zipMasked = maskCepInput(addrIn.zip);
  if (!normalizePlain(addrIn.zip) || !isValidCep(zipMasked)) {
    addFieldError(fieldErrors, 'buyer.address.zip', 'CEP válido (8 dígitos) é obrigatório.');
  }
  const addrStreet = validatePlainRequired(fieldErrors, 'buyer.address.street', addrIn.street, 'Logradouro', 140);
  const addrNumber = validatePlainRequired(fieldErrors, 'buyer.address.number', addrIn.number, 'Número', 20);
  const addrComplement = validatePlainOptional(fieldErrors, 'buyer.address.complement', addrIn.complement, 'Complemento', 80);
  const addrNeighborhood = validatePlainRequired(fieldErrors, 'buyer.address.neighborhood', addrIn.neighborhood, 'Bairro', 80);
  const addrCity = validatePlainRequired(fieldErrors, 'buyer.address.city', addrIn.city, 'Cidade', 80);
  const addrState = normalizePlain(addrIn.state).toUpperCase();
  if (!isValidUf(addrState)) {
    addFieldError(fieldErrors, 'buyer.address.state', 'Selecione uma UF válida.');
  }

  const buyer = {
    mode: buyerMode,
    clientId: Number.isInteger(parsedClientId) && parsedClientId > 0 ? parsedClientId : null,
    name: buyerName,
    documentType: docCheck.type,
    cpfCnpj: docCheck.formatted,
    cpfCnpjDigits: docCheck.digits,
    phone: maskBrPhoneInput(phoneText),
    email: buyerEmail,
    rg: validatePlainOptional(fieldErrors, 'buyer.rg', bIn.rg, 'RG', 30),
    rgIssuer: validatePlainOptional(fieldErrors, 'buyer.rgIssuer', bIn.rgIssuer, 'Órgão emissor do RG', 30),
    maritalStatus: validatePlainOptional(fieldErrors, 'buyer.maritalStatus', bIn.maritalStatus, 'Estado civil', 40),
    profession: validatePlainOptional(fieldErrors, 'buyer.profession', bIn.profession, 'Profissão', 80),
    address: {
      zip: zipMasked,
      street: addrStreet,
      number: addrNumber,
      complement: addrComplement,
      neighborhood: addrNeighborhood,
      city: addrCity,
      state: addrState
    }
  };
  buyer.formattedAddress = formatBuyerAddress(buyer.address);

  // --- Veículo ---
  const vIn = rawInput.vehicle || {};
  const vehicleSource = vIn.source === 'manual' ? 'manual' : 'stock';
  const parsedVehicleId = vIn.vehicleId !== undefined && vIn.vehicleId !== null && vIn.vehicleId !== '' ? Number(vIn.vehicleId) : null;
  if (vehicleSource === 'stock' && (!Number.isInteger(parsedVehicleId) || parsedVehicleId <= 0)) {
    addFieldError(fieldErrors, 'vehicle.vehicleId', 'Selecione um veículo do estoque ou marque entrada manual.');
  }
  const brand = validatePlainRequired(fieldErrors, 'vehicle.brand', vIn.brand, 'Marca', 60);
  const model = validatePlainRequired(fieldErrors, 'vehicle.model', vIn.model, 'Modelo', 90);
  const version = validatePlainOptional(fieldErrors, 'vehicle.version', vIn.version, 'Versão', 80);
  const yearFab = Number(vIn.yearFab);
  const yearModel = Number(vIn.yearModel);
  if (!Number.isInteger(yearFab) || yearFab < 1940 || yearFab > 2100) {
    addFieldError(fieldErrors, 'vehicle.yearFab', 'Ano de fabricação inválido.');
  }
  if (!Number.isInteger(yearModel) || yearModel < 1940 || yearModel > 2100) {
    addFieldError(fieldErrors, 'vehicle.yearModel', 'Ano do modelo inválido.');
  }
  const plateNormalized = normalizePlate(vIn.plate);
  if (!plateNormalized || !isValidPlate(plateNormalized)) {
    addFieldError(fieldErrors, 'vehicle.plate', 'Informe uma placa válida (padrão antigo ABC-1234 ou Mercosul ABC1D23).');
  }
  const renavamNormalized = normalizeRenavam(vIn.renavam);
  if (!renavamNormalized || !isValidRenavam(renavamNormalized)) {
    addFieldError(fieldErrors, 'vehicle.renavam', 'Informe um RENAVAM válido com 11 dígitos.');
  }
  const chassisNormalized = normalizeChassis(vIn.chassis);
  if (!chassisNormalized || !isValidChassis(chassisNormalized)) {
    addFieldError(fieldErrors, 'vehicle.chassis', 'Informe um Chassi/VIN válido com 17 caracteres (sem I, O ou Q).');
  }
  const color = validatePlainRequired(fieldErrors, 'vehicle.color', vIn.color, 'Cor', 40);
  const fuel = validatePlainRequired(fieldErrors, 'vehicle.fuel', vIn.fuel, 'Combustível', 40);

  const kmRaw = vIn.km;
  const km = kmRaw === '' || kmRaw === null || kmRaw === undefined ? NaN : Number(kmRaw);
  if (!Number.isInteger(km) || km < 0 || km > 9999999) {
    addFieldError(fieldErrors, 'vehicle.km', 'Quilometragem deve ser um número inteiro maior ou igual a zero.');
  }
  const keysRaw = vIn.keysCount;
  const keysCount = keysRaw === '' || keysRaw === null || keysRaw === undefined ? NaN : Number(keysRaw);
  if (!Number.isInteger(keysCount) || keysCount < 0 || keysCount > 10) {
    addFieldError(fieldErrors, 'vehicle.keysCount', 'Informe a quantidade de chaves entregues (0 a 10).');
  }

  const vehicle = {
    source: vehicleSource,
    vehicleId: vehicleSource === 'stock' ? parsedVehicleId : null,
    title: normalizePlain(vIn.title) || [brand, model].filter(Boolean).join(' '),
    brand,
    model,
    version,
    yearFab,
    yearModel,
    plate: formatPlate(plateNormalized),
    plateRaw: plateNormalized,
    renavam: renavamNormalized,
    chassis: chassisNormalized,
    color,
    fuel,
    km: Number.isInteger(km) ? km : 0,
    keysCount: Number.isInteger(keysCount) ? keysCount : 0
  };

  // --- Declarações (Compra e Venda) ---
  const dIn = rawInput.declarations || {};
  const declarations = {
    debitsStatus: normalizePlain(dIn.debitsStatus),
    debitsNote: validatePlainOptional(fieldErrors, 'declarations.debitsNote', dIn.debitsNote, 'Observação de débitos', 250),
    encumbranceStatus: normalizePlain(dIn.encumbranceStatus),
    encumbranceNote: validatePlainOptional(fieldErrors, 'declarations.encumbranceNote', dIn.encumbranceNote, 'Observação de gravame', 250),
    historyStatus: normalizePlain(dIn.historyStatus),
    historyNote: validatePlainOptional(fieldErrors, 'declarations.historyNote', dIn.historyNote, 'Observação de histórico', 250),
    recallStatus: normalizePlain(dIn.recallStatus),
    recallNote: validatePlainOptional(fieldErrors, 'declarations.recallNote', dIn.recallNote, 'Observação de recall', 250)
  };
  if (documentType === 'compra_venda') {
    for (const cfg of CONTRACT_DECLARATIONS_CONFIG) {
      const val = declarations[`${cfg.key}Status`];
      const note = declarations[`${cfg.key}Note`];
      if (val !== cfg.clearValue && val !== cfg.issueValue) {
        addFieldError(fieldErrors, `declarations.${cfg.key}Status`, `Selecione uma opção válida para ${cfg.label}.`);
      } else if (val === cfg.issueValue && !note) {
        addFieldError(fieldErrors, `declarations.${cfg.key}Note`, `Descreva a observação para ${cfg.label}.`);
      }
    }
  }

  // --- Vistoria ---
  const iIn = rawInput.inspection || {};
  const includeInspection = documentType === 'vistoria_simples' || (documentType === 'compra_venda' && Boolean(iIn.attachToSale));
  const rawItems = Array.isArray(iIn.items) ? iIn.items : [];
  const itemsByKey = new Map(rawItems.map(item => [item?.key, item]));
  const inspectionItems = CONTRACT_INSPECTION_ITEMS.map(def => {
    const found = itemsByKey.get(def.key) || {};
    const status = normalizePlain(found.status || (documentType === 'vistoria_simples' ? '' : 'conforme'));
    const note = validatePlainOptional(fieldErrors, `inspection.items.${def.key}.note`, found.note, `Observação de ${def.label}`, 200);
    if (includeInspection && !CONTRACT_INSPECTION_STATUSES.some(opt => opt.value === status)) {
      addFieldError(fieldErrors, `inspection.items.${def.key}`, `Informe o status de "${def.label}".`);
    } else if (includeInspection && status === 'ressalva' && !note) {
      addFieldError(fieldErrors, `inspection.items.${def.key}.note`, `Descreva a ressalva identificada em "${def.label}".`);
    }
    return { key: def.key, label: def.label, status: status || 'conforme', note };
  });
  const inspectionGeneralNotes = validatePlainOptional(fieldErrors, 'inspection.generalNotes', iIn.generalNotes, 'Observações de vistoria', 600, { allowNewlines: true });

  // --- Condições Comerciais ---
  const cIn = rawInput.commercial || {};
  const totalCents = parseCentsInput(cIn.totalCents ?? 0);
  const depositCents = parseCentsInput(cIn.depositCents ?? 0);

  if (totalCents === null) {
    addFieldError(fieldErrors, 'commercial.totalCents', 'Valor total inválido.');
  } else if (documentType !== 'vistoria_simples' && totalCents <= 0) {
    addFieldError(fieldErrors, 'commercial.totalCents', 'O valor total da operação deve ser maior que zero.');
  }

  if (depositCents === null) {
    addFieldError(fieldErrors, 'commercial.depositCents', 'Valor do sinal inválido.');
  } else if (documentType === 'recibo_sinal' && depositCents <= 0) {
    addFieldError(fieldErrors, 'commercial.depositCents', 'O valor do sinal deve ser maior que zero.');
  } else if (totalCents !== null && depositCents > totalCents) {
    addFieldError(fieldErrors, 'commercial.depositCents', 'O sinal não pode ser maior que o valor total.');
  }

  const balanceCents = totalCents !== null && depositCents !== null ? Math.max(0, totalCents - depositCents) : 0;
  const depositDate = normalizePlain(cIn.depositDate);
  if ((documentType === 'recibo_sinal' || (depositCents || 0) > 0) && !isValidIsoDate(depositDate)) {
    addFieldError(fieldErrors, 'commercial.depositDate', 'Informe a data do pagamento do sinal.');
  }
  const balanceDueDate = normalizePlain(cIn.balanceDueDate);
  if ((documentType === 'recibo_sinal' || balanceCents > 0) && balanceDueDate && !isValidIsoDate(balanceDueDate)) {
    addFieldError(fieldErrors, 'commercial.balanceDueDate', 'Data de vencimento do saldo inválida.');
  }
  if (documentType === 'recibo_sinal' && balanceCents > 0 && !balanceDueDate) {
    addFieldError(fieldErrors, 'commercial.balanceDueDate', 'Informe a data limite ou prazo para quitação do saldo.');
  }

  const paymentMethod = normalizePlain(cIn.paymentMethod);
  if (documentType !== 'vistoria_simples' && !PAYMENT_METHODS.some(m => m.value === paymentMethod)) {
    addFieldError(fieldErrors, 'commercial.paymentMethod', 'Selecione a forma de pagamento.');
  }
  const financeInstitution = validatePlainOptional(fieldErrors, 'commercial.financeInstitution', cIn.financeInstitution, 'Instituição financeira', 120);
  if (documentType !== 'vistoria_simples' && paymentMethod === 'financiamento' && !financeInstitution) {
    addFieldError(fieldErrors, 'commercial.financeInstitution', 'Informe o banco ou instituição financeira.');
  }
  const tradeInDescription = validatePlainOptional(fieldErrors, 'commercial.tradeInDescription', cIn.tradeInDescription, 'Veículo na troca', 240);
  if (documentType !== 'vistoria_simples' && paymentMethod === 'veiculo_troca' && !tradeInDescription) {
    addFieldError(fieldErrors, 'commercial.tradeInDescription', 'Descreva o veículo dado na troca.');
  }
  const paymentNotes = validatePlainOptional(fieldErrors, 'commercial.paymentNotes', cIn.paymentNotes, 'Observações de pagamento', 300, { allowNewlines: true });
  if (documentType === 'recibo_sinal' && !paymentNotes && !balanceDueDate) {
    addFieldError(fieldErrors, 'commercial.paymentNotes', 'Informe a condição para quitação ou devolução do sinal.');
  }

  const transferCostResponsibility = normalizePlain(cIn.transferCostResponsibility || 'comprador');
  if (documentType === 'compra_venda' && !TRANSFER_COST_OPTIONS.some(opt => opt.value === transferCostResponsibility)) {
    addFieldError(fieldErrors, 'commercial.transferCostResponsibility', 'Informe quem arca com as despesas de transferência.');
  }
  const transferDeadlineDays = cIn.transferDeadlineDays === '' || cIn.transferDeadlineDays === undefined
    ? DEFAULT_TRANSFER_DEADLINE_DAYS
    : Number(cIn.transferDeadlineDays);
  if (!Number.isInteger(transferDeadlineDays) || transferDeadlineDays < 0 || transferDeadlineDays > 365) {
    addFieldError(fieldErrors, 'commercial.transferDeadlineDays', 'Informe um prazo de transferência válido (0 a 365 dias corridos).');
  }

  const warrantyMode = normalizePlain(cIn.warrantyMode || DEFAULT_WARRANTY_MODE);
  if (documentType === 'compra_venda' && !WARRANTY_MODES.some(w => w.value === warrantyMode)) {
    addFieldError(fieldErrors, 'commercial.warrantyMode', 'Selecione a modalidade de garantia contratual.');
  }
  const warrantyDays = warrantyMode === 'sem_garantia'
    ? 0
    : (cIn.warrantyDays === '' || cIn.warrantyDays === undefined ? DEFAULT_WARRANTY_DAYS : Number(cIn.warrantyDays));
  if (documentType === 'compra_venda' && warrantyMode !== 'sem_garantia' && (!Number.isInteger(warrantyDays) || warrantyDays <= 0 || warrantyDays > 1825)) {
    addFieldError(fieldErrors, 'commercial.warrantyDays', 'Informe o prazo de garantia em dias (1 a 1825).');
  }
  const warrantyKmLimitRaw = cIn.warrantyKmLimit;
  const warrantyKmLimit = warrantyKmLimitRaw === '' || warrantyKmLimitRaw === null || warrantyKmLimitRaw === undefined
    ? null
    : Number(warrantyKmLimitRaw);
  if (warrantyKmLimit !== null && (!Number.isInteger(warrantyKmLimit) || warrantyKmLimit <= 0 || warrantyKmLimit > 500000)) {
    addFieldError(fieldErrors, 'commercial.warrantyKmLimit', 'Limite de quilometragem da garantia inválido.');
  }

  const deliveryDate = normalizePlain(cIn.deliveryDate);
  if (deliveryDate && !isValidIsoDate(deliveryDate)) {
    addFieldError(fieldErrors, 'commercial.deliveryDate', 'Data de entrega inválida.');
  }
  const deliveryLocation = validatePlainOptional(fieldErrors, 'commercial.deliveryLocation', cIn.deliveryLocation, 'Local de entrega', 200);

  // --- Fechamento ---
  const clIn = rawInput.closing || {};
  const signatureDate = normalizePlain(clIn.signatureDate);
  if (!isValidIsoDate(signatureDate)) {
    addFieldError(fieldErrors, 'closing.signatureDate', 'Informe uma data de assinatura válida.');
  }
  const signaturePlace = validatePlainRequired(fieldErrors, 'closing.signaturePlace', clIn.signaturePlace, 'Local da assinatura', 100);
  const jurisdictionForum = documentType === 'vistoria_simples'
    ? validatePlainOptional(fieldErrors, 'closing.jurisdictionForum', clIn.jurisdictionForum, 'Foro de eleição', 100)
    : validatePlainRequired(fieldErrors, 'closing.jurisdictionForum', clIn.jurisdictionForum, 'Foro de eleição', 100);

  const rawWitnesses = Array.isArray(clIn.witnesses) ? clIn.witnesses.slice(0, 2) : [];
  const witnesses = rawWitnesses
    .filter(w => w && (normalizePlain(w.name) || normalizePlain(w.document)))
    .map((w, idx) => {
      const name = validatePlainRequired(fieldErrors, `closing.witnesses.${idx}.name`, w.name, `Nome da testemunha ${idx + 1}`, 120);
      const doc = validatePlainRequired(fieldErrors, `closing.witnesses.${idx}.document`, w.document, `CPF/RG da testemunha ${idx + 1}`, 30);
      return { name, document: doc };
    });

  // --- Cláusulas ajustadas na pré-visualização ---
  const clausesIn = rawInput.clauses && typeof rawInput.clauses === 'object' && !Array.isArray(rawInput.clauses)
    ? rawInput.clauses
    : {};
  const clauses = {};
  for (const [key, val] of Object.entries(clausesIn)) {
    if (!/^[a-z0-9_]{1,40}$/i.test(key)) continue;
    const text = normalizePlain(val);
    if (!text) continue;
    if (!isPlainContractText(text, 2500, { allowNewlines: true })) {
      addFieldError(fieldErrors, `clauses.${key}`, 'Texto de cláusula contém caracteres inválidos ou excede 2500 caracteres.');
    } else {
      clauses[key] = text;
    }
  }

  const errorKeys = Object.keys(fieldErrors);
  if (errorKeys.length) {
    return {
      ok: false,
      blockerCode: 'VALIDATION_ERROR',
      error: options.summaryError || fieldErrors[errorKeys[0]],
      fieldErrors,
      normalized: null
    };
  }

  return {
    ok: true,
    blockerCode: null,
    error: null,
    fieldErrors: {},
    normalized: {
      documentType,
      seller,
      buyer,
      vehicle,
      declarations,
      inspection: {
        attachToSale: includeInspection,
        items: inspectionItems,
        generalNotes: inspectionGeneralNotes
      },
      commercial: {
        totalCents: totalCents ?? 0,
        depositCents: depositCents ?? 0,
        balanceCents,
        depositDate,
        balanceDueDate,
        paymentMethod,
        financeInstitution,
        tradeInDescription,
        paymentNotes,
        transferCostResponsibility,
        transferDeadlineDays,
        warrantyMode,
        warrantyDays,
        warrantyKmLimit,
        deliveryDate,
        deliveryLocation
      },
      closing: {
        signatureDate,
        signaturePlace,
        jurisdictionForum,
        witnesses
      },
      clauses
    }
  };
}

function labelFor(list, value, fallback = '') {
  return list.find(item => item.value === value)?.label || fallback;
}

export function buildStructuredContractModel(input, { code = 'PRÉVIA', issuedAt = new Date().toISOString() } = {}) {
  const { documentType, seller, buyer, vehicle, declarations, inspection, commercial, closing, clauses = {} } = input;
  const documentTitle = CONTRACT_DOC_LABELS[documentType] || documentType;

  const paymentSummary = [
    labelFor(PAYMENT_METHODS, commercial.paymentMethod, commercial.paymentMethod),
    commercial.financeInstitution ? `Instituição: ${commercial.financeInstitution}` : '',
    commercial.tradeInDescription ? `Troca: ${commercial.tradeInDescription}` : '',
    commercial.paymentNotes || ''
  ].filter(Boolean).join(' — ');

  const transferCostLabel = labelFor(TRANSFER_COST_OPTIONS, commercial.transferCostResponsibility, commercial.transferCostResponsibility);
  const warrantyLabel = labelFor(WARRANTY_MODES, commercial.warrantyMode, commercial.warrantyMode);

  const declarationsSummary = CONTRACT_DECLARATIONS_CONFIG.map(cfg => {
    const val = declarations[`${cfg.key}Status`];
    const note = declarations[`${cfg.key}Note`];
    return {
      key: cfg.key,
      label: cfg.label,
      statusText: val === cfg.issueValue ? `${cfg.issueLabel}: ${note}` : cfg.clearLabel
    };
  });

  const inspectionSummary = inspection.items.map(item => ({
    key: item.key,
    label: item.label,
    statusLabel: labelFor(CONTRACT_INSPECTION_STATUSES, item.status, item.status),
    status: item.status,
    note: item.note || ''
  }));

  const defaultClauses = [];
  if (documentType === 'compra_venda') {
    defaultClauses.push({
      key: 'objeto',
      title: '1. DO OBJETO E CARACTERÍSTICAS DO VEÍCULO',
      editable: true,
      body: clauses.objeto || `O(A) VENDEDOR(A) vende ao(à) COMPRADOR(A) o veículo ${vehicle.brand} ${vehicle.model}${vehicle.version ? ` ${vehicle.version}` : ''}, ano ${vehicle.yearFab}/${vehicle.yearModel}, placa ${vehicle.plate}, RENAVAM ${vehicle.renavam}, chassi ${vehicle.chassis}, cor ${vehicle.color}, combustível ${vehicle.fuel}, com ${vehicle.km.toLocaleString('pt-BR')} km rodados e ${vehicle.keysCount} chave(s) entregue(s).`
    });
    defaultClauses.push({
      key: 'declaracoes',
      title: '2. DAS DECLARAÇÕES DE PROCEDÊNCIA E SITUAÇÃO',
      editable: true,
      body: clauses.declaracoes || declarationsSummary.map(item => `${item.label}: ${item.statusText}.`).join(' ')
    });
    defaultClauses.push({
      key: 'preco_pagamento',
      title: '3. DO PREÇO E CONDIÇÕES DE PAGAMENTO',
      editable: true,
      body: clauses.preco_pagamento || `O preço total ajustado é de ${formatCentsBRL(commercial.totalCents)}.${commercial.depositCents > 0 ? ` Sinal/entrada de ${formatCentsBRL(commercial.depositCents)} pago em ${formatDateBR(commercial.depositDate)}, restando saldo de ${formatCentsBRL(commercial.balanceCents)}${commercial.balanceDueDate ? ` com vencimento em ${formatDateBR(commercial.balanceDueDate)}` : ''}.` : ''} Forma de pagamento: ${paymentSummary}.`
    });
    defaultClauses.push({
      key: 'transferencia',
      title: '4. DA TRANSFERÊNCIA DE PROPRIEDADE E DESPESAS',
      editable: true,
      body: clauses.transferencia || `As despesas de transferência de propriedade ficam sob responsabilidade de: ${transferCostLabel}. Prazo acordado pelas partes para providenciar a transferência e comunicação de venda ao Detran: ${commercial.transferDeadlineDays} dias corridos (sujeito às normas estaduais e legislação de trânsito vigente). Débitos e infrações anteriores à entrega permanecem sob responsabilidade do vendedor, salvo ressalva expressa.`
    });
    defaultClauses.push({
      key: 'garantia_entrega',
      title: '5. DA ENTREGA E GARANTIA CONTRATUAL',
      editable: true,
      body: clauses.garantia_entrega || `${warrantyLabel}${commercial.warrantyMode !== 'sem_garantia' ? ` pelo prazo de ${commercial.warrantyDays} dias${commercial.warrantyKmLimit ? ` ou ${commercial.warrantyKmLimit.toLocaleString('pt-BR')} km (o que ocorrer primeiro)` : ''}` : ''}, sem prejuízo das garantias legais aplicáveis.${commercial.deliveryDate ? ` Entrega prevista/efetivada em ${formatDateBR(commercial.deliveryDate)}${commercial.deliveryLocation ? ` no endereço ${commercial.deliveryLocation}` : ''}.` : ''}`
    });
    defaultClauses.push({
      key: 'foro',
      title: '6. DO FORO DE ELEIÇÃO',
      editable: true,
      body: clauses.foro || `Fica eleito o foro da comarca de ${closing.jurisdictionForum} para dirimir controvérsias oriundas deste contrato, ressalvados os foros legais obrigatórios.`
    });
  } else if (documentType === 'recibo_sinal') {
    defaultClauses.push({
      key: 'recebimento',
      title: '1. DO RECEBIMENTO PRESENCIAL DO SINAL (ARRAS) E RESERVA',
      editable: true,
      body: clauses.recebimento || `O(A) VENDEDOR(A) e o(a) COMPRADOR(A) declaram que todo o processo de conferência, pagamento e recebimento do sinal ocorreu presencialmente entre as partes. O(A) VENDEDOR(A) recebeu de ${buyer.name} a quantia de ${formatCentsBRL(commercial.depositCents)} em ${formatDateBR(commercial.depositDate)}, mediante ${paymentSummary}, a título de sinal e reserva presencial do veículo ${vehicle.brand} ${vehicle.model}${vehicle.version ? ` ${vehicle.version}` : ''}, ano ${vehicle.yearFab}/${vehicle.yearModel}, placa ${vehicle.plate}, RENAVAM ${vehicle.renavam}, chassi ${vehicle.chassis}, com ${vehicle.km.toLocaleString('pt-BR')} km.`
    });
    defaultClauses.push({
      key: 'saldo',
      title: '2. DO VALOR TOTAL E QUITAÇÃO DO SALDO',
      editable: true,
      body: clauses.saldo || `Valor total ajustado para o veículo: ${formatCentsBRL(commercial.totalCents)}. Saldo restante de ${formatCentsBRL(commercial.balanceCents)} a ser quitado presencialmente até ${formatDateBR(commercial.balanceDueDate)}.${commercial.paymentNotes ? ` Condições acordadas para quitação ou devolução: ${commercial.paymentNotes}.` : ''}`
    });
    defaultClauses.push({
      key: 'foro',
      title: '3. DAS DISPOSIÇÕES FINAIS, ATENDIMENTO PRESENCIAL E FORO',
      editable: true,
      body: clauses.foro || `A reserva vincula as partes até a data limite informada para conclusão presencial da operação, assinatura definitiva e entrega da via impressa. O sistema não intermedia cobrança nem recebimento à distância. Fica eleito o foro de ${closing.jurisdictionForum}, observada a legislação aplicável.`
    });
  } else {
    defaultClauses.push({
      key: 'vistoria_objeto',
      title: '1. DA CONFERÊNCIA E ENTREGA DO VEÍCULO',
      editable: true,
      body: clauses.vistoria_objeto || `As partes realizam neste ato a conferência visual e operacional do veículo ${vehicle.brand} ${vehicle.model}${vehicle.version ? ` ${vehicle.version}` : ''}, ano ${vehicle.yearFab}/${vehicle.yearModel}, placa ${vehicle.plate}, RENAVAM ${vehicle.renavam}, chassi ${vehicle.chassis}, cor ${vehicle.color}, combustível ${vehicle.fuel}, com hodômetro marcando ${vehicle.km.toLocaleString('pt-BR')} km e entrega de ${vehicle.keysCount} chave(s).`
    });
    defaultClauses.push({
      key: 'vistoria_observacoes',
      title: '2. DAS CONDIÇÕES GERAIS E OBSERVAÇÕES DE AVARIAS',
      editable: true,
      body: clauses.vistoria_observacoes || inspection.generalNotes || 'Sem observações adicionais registradas no ato da conferência.'
    });
  }

  let whatsappMessage = '';
  if (documentType !== 'recibo_sinal') {
    const whatsappLines = [
      `*${seller.tradeName || seller.legalName}*`,
      `Documento emitido: *${documentTitle}* (${code})`,
      `Veículo: ${vehicle.brand} ${vehicle.model} (${vehicle.yearFab}/${vehicle.yearModel}) - Placa ${vehicle.plate}`
    ];
    if (documentType !== 'vistoria_simples') {
      whatsappLines.push(`Valor total: ${formatCentsBRL(commercial.totalCents)}`);
      if (commercial.depositCents > 0) whatsappLines.push(`Sinal informado: ${formatCentsBRL(commercial.depositCents)}`);
    }
    if (commercial.deliveryDate) whatsappLines.push(`Data de referência: ${formatDateBR(commercial.deliveryDate)}`);
    whatsappLines.push('Para proteger seus dados pessoais, documentos e endereço constam apenas na via impressa/entregue em loja.');
    whatsappMessage = whatsappLines.join('\n');
  }

  return {
    code,
    documentType,
    documentTitle,
    issuedAt,
    legalDisclaimer: CONTRACT_LEGAL_DISCLAIMER,
    seller,
    buyer,
    vehicle,
    commercial,
    closing,
    declarationsSummary,
    includeInspection: inspection.attachToSale,
    inspectionSummary,
    inspectionGeneralNotes: inspection.generalNotes,
    clauses: defaultClauses,
    whatsappMessage
  };
}

export function renderStructuredContractHtml(model) {
  const esc = escapeContractHtml;
  const clausesHtml = model.clauses.map(clause => `
    <section style="margin-top: 14px;">
      <h3 style="font-size: 13px; font-weight: bold; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin-bottom: 6px;">${esc(clause.title)}</h3>
      <p style="margin: 0; white-space: pre-line;">${esc(clause.body)}</p>
    </section>
  `).join('');

  const inspectionHtml = model.includeInspection ? `
    <section style="margin-top: 16px;">
      <h3 style="font-size: 13px; font-weight: bold; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin-bottom: 6px;">ANEXO — CHECKLIST DE VISTORIA E ESTADO DE ENTREGA</h3>
      <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
        <thead>
          <tr style="background: #f1f5f9;">
            <th style="border: 1px solid #cbd5e1; padding: 5px; text-align: left;">Item</th>
            <th style="border: 1px solid #cbd5e1; padding: 5px; text-align: left; width: 130px;">Status</th>
            <th style="border: 1px solid #cbd5e1; padding: 5px; text-align: left;">Observação</th>
          </tr>
        </thead>
        <tbody>
          ${model.inspectionSummary.map(item => `
            <tr>
              <td style="border: 1px solid #cbd5e1; padding: 5px;">${esc(item.label)}</td>
              <td style="border: 1px solid #cbd5e1; padding: 5px;">${esc(item.statusLabel)}</td>
              <td style="border: 1px solid #cbd5e1; padding: 5px;">${esc(item.note || '—')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      ${model.inspectionGeneralNotes ? `<p style="margin-top: 8px;"><strong>Observações gerais de avarias:</strong> ${esc(model.inspectionGeneralNotes)}</p>` : ''}
    </section>
  ` : '';

  const witnessesHtml = (model.closing.witnesses || []).length ? `
    <div style="margin-top: 24px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 24px;">
      ${model.closing.witnesses.map((w, idx) => `
        <div style="text-align: center; border-top: 1px solid #64748b; padding-top: 6px; font-size: 12px;">
          <strong>Testemunha ${idx + 1}: ${esc(w.name)}</strong><br/>Doc.: ${esc(w.document)}
        </div>
      `).join('')}
    </div>
  ` : '';

  return `
    <style>
      @media print {
        @page { margin: 12mm; }
        body { background: #ffffff !important; color: #0f172a !important; }
        section, table { break-inside: avoid; }
      }
    </style>
    <div style="font-family: Arial, sans-serif; max-width: 820px; margin: 0 auto; padding: 24px; color: #0f172a; line-height: 1.55; font-size: 13px; background: #ffffff;">
      <header style="text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px;">
        <h1 style="font-size: 18px; margin: 0; text-transform: uppercase;">${esc(model.seller.legalName || model.seller.tradeName)}</h1>
        <p style="margin: 4px 0 0; font-size: 12px; color: #475569;">
          ${model.seller.cnpj ? `CNPJ: ${esc(model.seller.cnpj)} • ` : ''}Documento nº ${esc(model.code)} • ${esc(formatDateBR(model.closing.signatureDate))}
        </p>
      </header>
      <h2 style="font-size: 15px; text-align: center; text-transform: uppercase; margin: 0 0 14px;">${esc(model.documentTitle)}</h2>
      <p style="margin: 4px 0;"><strong>VENDEDOR(A):</strong> ${esc(model.seller.legalName)}${model.seller.cnpj ? `, inscrita no CNPJ nº ${esc(model.seller.cnpj)}` : ''}${model.seller.address ? `, com sede em ${esc(model.seller.address)}` : ''}${model.seller.responsibleName ? `, neste ato representada por ${esc(model.seller.responsibleName)}` : ''}.</p>
      <p style="margin: 4px 0;"><strong>COMPRADOR(A):</strong> ${esc(model.buyer.name)}, ${model.buyer.documentType === 'cnpj' ? 'CNPJ' : 'CPF'} nº ${esc(model.buyer.cpfCnpj)}${model.buyer.rg ? `, RG nº ${esc(model.buyer.rg)}${model.buyer.rgIssuer ? ` (${esc(model.buyer.rgIssuer)})` : ''}` : ''}${model.buyer.maritalStatus ? `, ${esc(model.buyer.maritalStatus)}` : ''}${model.buyer.profession ? `, ${esc(model.buyer.profession)}` : ''}, telefone ${esc(model.buyer.phone)}${model.buyer.email ? `, e-mail ${esc(model.buyer.email)}` : ''}, residente/sediado em ${esc(model.buyer.formattedAddress)}.</p>
      ${clausesHtml}
      ${inspectionHtml}
      <p style="margin-top: 20px;">${esc(model.closing.signaturePlace)}, ${esc(formatDateBR(model.closing.signatureDate))}.</p>
      <div style="margin-top: 34px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 24px;">
        <div style="text-align: center; border-top: 1px solid #64748b; padding-top: 6px;">
          <strong>${esc(model.seller.legalName || model.seller.tradeName)}</strong><br/>Vendedor(a)
        </div>
        <div style="text-align: center; border-top: 1px solid #64748b; padding-top: 6px;">
          <strong>${esc(model.buyer.name)}</strong><br/>Comprador(a)
        </div>
      </div>
      ${witnessesHtml}
      <footer style="margin-top: 24px; padding: 10px; border: 1px solid #cbd5e1; background: #f8fafc; font-size: 11px; color: #475569;">
        ${esc(model.legalDisclaimer)}
      </footer>
    </div>
  `;
}

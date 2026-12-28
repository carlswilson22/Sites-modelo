/**
 * packages/merchant-core/src/utils/contractDemoStore.js
 * Persistência demonstrativa isolada por loja (localStorage) para Contratos,
 * com validação unificada, sincronização de carteira de clientes e atualização
 * automática do status do veículo no estoque.
 */
import { storeSync } from '../services/storeSync.js';
import { getDemoStoreProfile } from './storeProfile.js';
import { createRecordId } from './recordId.js';
import {
  VEHICLE_STATUS_BY_CONTRACT_TYPE,
  buildStructuredContractModel,
  formatBuyerAddress,
  isPlainContractText,
  maskBrPhoneInput,
  maskCepInput,
  maskCpfOrCnpjInput,
  normalizePlain,
  renderStructuredContractHtml,
  validateAndNormalizeContractInput
} from './contractRules.js';

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function hydrateDemoClient(record) {
  const rawDoc = record.cpfCnpj || record.cpfMasked || '';
  const addrObj = record.structuredAddress && typeof record.structuredAddress === 'object'
    ? record.structuredAddress
    : {
        zip: '',
        street: typeof record.address === 'string' ? record.address : '',
        number: '',
        complement: '',
        neighborhood: '',
        city: '',
        state: ''
      };

  return {
    id: record.id,
    name: record.name || '',
    documentType: record.documentType || (digitsOnly(rawDoc).length === 14 ? 'cnpj' : 'cpf'),
    cpfCnpj: rawDoc ? maskCpfOrCnpjInput(rawDoc) : '',
    cpfMasked: record.cpfMasked || '',
    phone: record.phone ? maskBrPhoneInput(record.phone) : '',
    email: record.email || '',
    rg: record.rg || '',
    rgIssuer: record.rgIssuer || '',
    maritalStatus: record.maritalStatus || '',
    profession: record.profession || '',
    address: {
      zip: addrObj.zip ? maskCepInput(addrObj.zip) : '',
      street: addrObj.street || '',
      number: addrObj.number || '',
      complement: addrObj.complement || '',
      neighborhood: addrObj.neighborhood || '',
      city: addrObj.city || '',
      state: addrObj.state || ''
    },
    formattedAddress: formatBuyerAddress(addrObj) || (typeof record.address === 'string' ? record.address : '')
  };
}

export function getDemoContractPrefill(storeKey, dealership = {}) {
  const sellerProfile = getDemoStoreProfile(storeKey, dealership);
  const clients = storeSync.getRecords(storeKey, 'clients').map(hydrateDemoClient);
  return {
    seller: {
      ...sellerProfile,
      formalReady: Boolean(normalizePlain(sellerProfile.legal_name) && normalizePlain(sellerProfile.cnpj))
    },
    clients
  };
}

export function listDemoContracts(storeKey, actorRole = 'proprietario', filters = {}) {
  const list = storeSync.getRecords(storeKey, 'contracts');
  const q = normalizePlain(filters.q).toLowerCase();
  const type = normalizePlain(filters.type);
  const status = normalizePlain(filters.status);

  return list
    .filter(item => {
      if (actorRole === 'atendente' && item.createdByRole && item.createdByRole !== 'atendente') {
        return false;
      }
      if (type && type !== 'todos' && item.type !== type) return false;
      if (status && status !== 'todos' && (item.status || 'emitido') !== status) return false;
      if (q) {
        const hay = `${item.code || ''} ${item.buyer_name || item.clientName || ''} ${item.plate || ''} ${item.vehicle_title || item.vehicleTitle || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map(item => ({
      ...item,
      buyer_name: item.buyer_name || item.clientName || '',
      vehicle_title: item.vehicle_title || item.vehicleTitle || '',
      total_cents: Number(item.total_cents ?? Math.round(Number(item.vehiclePrice || 0) * 100)),
      deposit_cents: Number(item.deposit_cents ?? 0),
      status: item.status || 'emitido',
      issued_at: item.issued_at || item.created_at
    }));
}

export function getDemoContractDetail(storeKey, actorRole = 'proprietario', contractId) {
  const item = storeSync.getRecords(storeKey, 'contracts').find(c => String(c.id) === String(contractId));
  if (!item) {
    const err = new Error('Contrato não encontrado.');
    err.status = 404;
    throw err;
  }
  if (actorRole === 'atendente' && item.createdByRole && item.createdByRole !== 'atendente') {
    const err = new Error('Atendentes podem consultar apenas os documentos que emitiram.');
    err.status = 403;
    throw err;
  }
  return {
    contract: item,
    model: item.model || null,
    legacy: !item.model,
    html: item.doc?.html || ''
  };
}

function nextDemoContractCode(existing) {
  const year = new Date().getUTCFullYear();
  let maxSeq = 0;
  for (const row of existing) {
    const match = String(row.code || '').match(/^CTR-\d{4}-(\d+)$/);
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]));
  }
  return `CTR-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export function generateDemoContract(storeKey, {
  actorRole = 'proprietario',
  actorName = 'Equipe',
  dealership = {},
  payload,
  defaultVehicles = []
}) {
  const requestedType = normalizePlain(payload?.documentType || payload?.type);
  if (actorRole === 'atendente' && requestedType === 'compra_venda') {
    const err = new Error('Atendentes podem emitir apenas Recibo de Sinal e Termo de Vistoria Simples. Contratos de Compra e Venda exigem Gerente ou Proprietário.');
    err.status = 403;
    throw err;
  }

  const sellerProfile = getDemoStoreProfile(storeKey, dealership);
  const validation = validateAndNormalizeContractInput(payload || {}, sellerProfile);
  if (!validation.ok) {
    const err = new Error(validation.error);
    err.status = validation.blockerCode === 'STORE_PROFILE_INCOMPLETE' ? 409 : 400;
    err.code = validation.blockerCode;
    err.errors = validation.fieldErrors;
    throw err;
  }

  const input = validation.normalized;
  const stockVehicles = storeSync.getVehicles(storeKey, defaultVehicles);
  const nextVehicleStatus = VEHICLE_STATUS_BY_CONTRACT_TYPE[input.documentType];
  let linkedVehicle = null;
  let vehicleStatusUpdate = null;

  if (input.vehicle.vehicleId) {
    linkedVehicle = stockVehicles.find(v => String(v.id) === String(input.vehicle.vehicleId));
    if (!linkedVehicle) {
      const err = new Error('Veículo selecionado do estoque não encontrado.');
      err.status = 404;
      throw err;
    }
    if (input.documentType !== 'vistoria_simples' && linkedVehicle.status === 'vendido') {
      const err = new Error('Este veículo já consta como vendido no estoque e não pode receber nova venda ou reserva.');
      err.status = 409;
      err.code = 'VEHICLE_ALREADY_SOLD';
      throw err;
    }
  }

  // Sincronização completa da carteira de clientes (sem duplicar por CPF/CNPJ ou ID)
  const existingClients = storeSync.getRecords(storeKey, 'clients');
  let matchedClient = input.buyer.clientId
    ? existingClients.find(c => String(c.id) === String(input.buyer.clientId))
    : existingClients.find(c => digitsOnly(c.cpfCnpj || c.cpfMasked) === input.buyer.cpfCnpjDigits);

  const clientRecord = {
    ...(matchedClient || {}),
    id: matchedClient?.id || createRecordId(),
    name: input.buyer.name,
    documentType: input.buyer.documentType,
    cpfCnpj: input.buyer.cpfCnpj,
    cpfMasked: input.buyer.cpfCnpj,
    phone: input.buyer.phone,
    email: input.buyer.email || matchedClient?.email || '',
    rg: input.buyer.rg || matchedClient?.rg || '',
    rgIssuer: input.buyer.rgIssuer || matchedClient?.rgIssuer || '',
    maritalStatus: input.buyer.maritalStatus || matchedClient?.maritalStatus || '',
    profession: input.buyer.profession || matchedClient?.profession || '',
    address: input.buyer.formattedAddress,
    structuredAddress: input.buyer.address,
    notes: matchedClient?.notes || ''
  };
  storeSync.saveRecord(storeKey, 'clients', clientRecord);

  const existingContracts = storeSync.getRecords(storeKey, 'contracts');
  const code = nextDemoContractCode(existingContracts);
  const issuedAt = new Date().toISOString();

  if (linkedVehicle && nextVehicleStatus) {
    const previousStatus = linkedVehicle.lifecycle_status || linkedVehicle.status || 'disponivel';
    const prevRes = linkedVehicle.reservation_data && typeof linkedVehicle.reservation_data === 'object' ? linkedVehicle.reservation_data : {};
    const patch = {
      ...linkedVehicle,
      status: nextVehicleStatus,
      lifecycle_status: nextVehicleStatus,
      ...(nextVehicleStatus === 'reservado' ? {
        reservation_data: {
          ...prevRes,
          client_name: input.buyer.name,
          deposit_amount: Number((input.commercial.depositCents / 100).toFixed(2)),
          ...(input.documentType === 'recibo_sinal'
            ? { has_deposit_receipt: true, deposit_receipt_code: code, deposit_receipt_marked_at: issuedAt }
            : {})
        }
      } : {}),
      ...(nextVehicleStatus === 'vendido' ? {
        sale_price: Number((input.commercial.totalCents / 100).toFixed(2)),
        soldAt: linkedVehicle.soldAt || issuedAt
      } : {})
    };
    storeSync.saveVehicle(storeKey, patch, defaultVehicles);
    vehicleStatusUpdate = {
      vehicleId: linkedVehicle.id,
      previousStatus,
      newStatus: nextVehicleStatus
    };
  }

  const model = buildStructuredContractModel(input, { code, issuedAt });
  const docHtml = renderStructuredContractHtml(model);
  const recordId = createRecordId();

  const savedRecord = {
    id: recordId,
    code,
    type: input.documentType,
    status: 'emitido',
    vehicle_id: input.vehicle.vehicleId,
    client_id: clientRecord.id,
    clientId: clientRecord.id,
    clientName: input.buyer.name,
    buyer_name: input.buyer.name,
    vehicle_title: input.vehicle.title,
    vehicleTitle: input.vehicle.title,
    plate: input.vehicle.plate,
    total_cents: input.commercial.totalCents,
    deposit_cents: input.commercial.depositCents,
    createdByRole: actorRole,
    author_name: actorName,
    issued_at: issuedAt,
    model,
    doc: {
      code,
      type: input.documentType,
      title: model.documentTitle,
      disclaimer: model.legalDisclaimer,
      html: docHtml
    }
  };

  storeSync.saveRecord(storeKey, 'contracts', savedRecord);

  return {
    message: 'Documento emitido e registrado com sucesso (modo demonstração).',
    id: recordId,
    code,
    contract: savedRecord,
    document: savedRecord.doc,
    model,
    vehicleStatusUpdate,
    clientSync: { clientId: clientRecord.id, action: matchedClient ? 'updated' : 'created' }
  };
}

export function cancelDemoContract(storeKey, actorRole = 'proprietario', contractId, reason) {
  if (!['proprietario', 'gerente'].includes(actorRole)) {
    const err = new Error('Apenas Gerente ou Proprietário pode cancelar contratos emitidos.');
    err.status = 403;
    throw err;
  }
  const existing = storeSync.getRecords(storeKey, 'contracts').find(c => String(c.id) === String(contractId));
  if (!existing) {
    const err = new Error('Contrato não encontrado.');
    err.status = 404;
    throw err;
  }
  if (existing.status === 'cancelado') {
    const err = new Error('Este contrato já está cancelado.');
    err.status = 409;
    throw err;
  }
  const cleanReason = normalizePlain(reason);
  if (cleanReason.length < 5 || !isPlainContractText(cleanReason, 300)) {
    const err = new Error('Informe um motivo válido para o cancelamento (5 a 300 caracteres).');
    err.status = 400;
    throw err;
  }

  const cancelledAt = new Date().toISOString();
  const updated = {
    ...existing,
    status: 'cancelado',
    cancelled_at: cancelledAt,
    cancel_reason: cleanReason
  };
  storeSync.saveRecord(storeKey, 'contracts', updated);

  return {
    message: 'Contrato cancelado no histórico.',
    contract: updated
  };
}

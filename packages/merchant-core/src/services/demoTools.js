import { createRecordId } from '../utils/recordId.js';
import { normalizeVehicle } from '../utils/vehicles.js';
import {
  buildConsignmentStoreSummary,
  calculateConsignmentSettlement,
  checkConsignmentStatus,
  generateConsignmentContractHtml,
  maskConsignorDocument,
  validateAndNormalizeConsignmentInput
} from '../utils/consignments.js';
import { getDemoStoreProfile } from '../utils/storeProfile.js';
import { generateAdvancedContractHtml, generateContractCode } from '../utils/advancedContracts.js';

const empty = () => ({ stories: [], consignments: [], contracts: [], audit: [], anonymized: [] });
const keyFor = storeKey => {
  if (!storeKey || !/^[\w-]{1,80}$/.test(storeKey)) throw new Error('Selecione uma loja para continuar.');
  return `store_tool_samples_${storeKey}`;
};
function read(storeKey, storage = globalThis.localStorage) {
  const raw = storage?.getItem(keyFor(storeKey));
  if (raw == null) return empty();
  try {
    const data = JSON.parse(raw);
    if (!data || Object.keys(empty()).some(key => !Array.isArray(data[key]))) throw Error();
    for (const key of ['stories', 'consignments', 'contracts', 'audit']) if (data[key].some(item => !item || typeof item !== 'object' || Array.isArray(item))) throw Error();
    if (data.stories.some(item => !item.story?.vehicle || !Array.isArray(item.story?.photos))) throw Error();
    return data;
  } catch { throw new Error('Os exemplos salvos estão inválidos. Os dados foram preservados.'); }
}
function write(storeKey, data, storage = globalThis.localStorage) {
  try { storage.setItem(keyFor(storeKey), JSON.stringify(data)); }
  catch { throw new Error('Não foi possível salvar neste navegador. Libere espaço e tente novamente.'); }
}
function audit(data, action, entity, entityId) {
  data.audit.unshift({ id: createRecordId(), user_name: 'Equipe da loja', user_role: 'proprietario', action, entity, entity_id: entityId, created_at: new Date().toISOString(), ip_address: 'Exemplo local' });
  data.audit = data.audit.slice(0, 100);
}
const sampleClient = id => ({ id: String(id), name: 'Marina Oliveira — exemplo', cpf_masked: '***.***.***-**', phone: '(11) 90000-0000', address: 'Endereço de exemplo', email: 'cliente@example.invalid' });
const money = value => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error('Informe valores válidos, maiores ou iguais a zero.');
  return number;
};
function nextConsignmentCode(records, year) {
  const prefix = `CSG-${year}-`;
  let maxSeq = 0;
  for (const record of records) {
    const match = String(record.contract_code || '').match(/^CSG-\d{4}-(\d+)$/);
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]));
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export const demoTools = {
  instagramStatus(storeKey) {
    keyFor(storeKey);
    return { configured: false, demo: true, canPublish: true, account: 'enterprise.veiculos.exemplo', status: 'sample' };
  },
  history(storeKey, storage) { return read(storeKey, storage).stories; },
  publish(storeKey, payload, storage) {
    if (!payload.story?.vehicle?.title?.trim() || !payload.story?.photos?.length) throw new Error('Escolha um veículo e uma foto para publicar.');
    const data = read(storeKey, storage);
    const story = JSON.parse(JSON.stringify(payload.story));
    if (JSON.stringify(story).length > 100000) throw new Error('Use fotos do catálogo para esta publicação de exemplo.');
    const publication = { id: createRecordId(), status: 'sample_published', caption: String(payload.caption || '').slice(0, 2200), story, account: this.instagramStatus(storeKey).account, created_at: new Date().toISOString() };
    data.stories = [publication, ...data.stories].slice(0, 20);
    audit(data, 'STORY_PUBLICADO_NA_PREVIA', 'stories', publication.id);
    write(storeKey, data, storage);
    return { success: true, demo: true, publication, message: 'Simulação concluída: o Story foi salvo na prévia. Nada foi enviado ao Instagram.' };
  },
  consignments(storeKey, vehicles = [], storage) {
    const data = read(storeKey, storage);
    const first = vehicles[0] && normalizeVehicle(vehicles[0]);
    const records = data.consignments.length || !first ? data.consignments : [{ id: 'sample-consignment', contract_code: 'CSG-EXEMPLO', vehicle_id: first.id, owner_name: 'Fernando Prado de Almeida', remuneration_type: 'percentual', remuneration_value: 6, min_remuneration: 3500, service_fee: 350, preparation_charge_rule: 'on_sale_only', daily_storage_fee: 15, storage_grace_days: 5, contract_start: new Date().toISOString().slice(0, 10), contract_end: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10), payout_deadline_days: 5 }];
    const today = new Date().toISOString().slice(0, 10);
    return records.map(record => {
      const vehicle = vehicles.find(item => String(item.id) === String(record.vehicle_id));
      const car = vehicle ? normalizeVehicle(vehicle) : { title: record.vehicle_title, price: record.vehicle_price };
      const price = record.advertised_price ?? car.price;
      const days = Math.max(0, Math.floor((Date.now() - new Date(`${record.contract_start}T00:00:00`).getTime()) / 86400000));
      const { html, ...safe } = record;
      return { ...safe, vehicle_title: car.title, vehicle_price: price, days_in_stock: days, owner_cpf_masked: record.owner_cpf_masked || '***.***.***-**', expiry: checkConsignmentStatus(record.contract_end, record.storage_grace_days ?? 5), settlement: calculateConsignmentSettlement({ vehiclePrice: price, remunerationType: record.remuneration_type, remunerationValue: record.remuneration_value, minRemuneration: record.min_remuneration, serviceFee: record.service_fee, dailyStorageFee: record.daily_storage_fee, daysInStock: days, advancedExpenses: record.advanced_expenses, contractEnd: record.contract_end, storageGraceDays: record.storage_grace_days ?? 5, referenceDate: today, chargeStorageOnlyAfterGrace: true, preparationChargeRule: record.preparation_charge_rule }) };
    });
  },
  saveConsignment(storeKey, form, vehicles, storage, dealership = {}) {
    const vehicle = vehicles.find(item => String(item.id) === String(form.vehicle_id));
    if (!vehicle) throw new Error('Selecione um veículo do estoque.');
    let store;
    try { store = buildConsignmentStoreSummary(getDemoStoreProfile(storeKey, dealership)); }
    catch { store = buildConsignmentStoreSummary({ trade_name: dealership.nome }); }
    const validation = validateAndNormalizeConsignmentInput(form, { store, vehicle, requireCompleteStore: false });
    if (!validation.valid) {
      const error = new Error(validation.errorList[0]);
      error.errors = validation.errorsByField;
      throw error;
    }
    const normalized = validation.normalized;
    const car = normalizeVehicle(vehicle);
    const data = read(storeKey, storage);
    const existing = data.consignments.find(item => String(item.vehicle_id) === String(car.id));
    const contractCode = existing?.contract_code || nextConsignmentCode(data.consignments, new Date().getFullYear());
    const settlement = calculateConsignmentSettlement({
      vehiclePrice: normalized.advertised_price,
      remunerationType: normalized.remuneration_type,
      remunerationValue: normalized.remuneration_value,
      minRemuneration: normalized.min_remuneration,
      serviceFee: normalized.preparation_fee,
      dailyStorageFee: normalized.daily_storage_fee,
      daysInStock: 0,
      advancedExpenses: normalized.advanced_expenses,
      contractEnd: normalized.contract_end,
      storageGraceDays: normalized.storage_grace_days,
      referenceDate: normalized.contract_start,
      chargeStorageOnlyAfterGrace: true,
      preparationChargeRule: normalized.preparation_charge_rule,
      settlementEvent: 'projection'
    });
    const html = generateConsignmentContractHtml({ code: contractCode, issuedAt: new Date().toISOString().slice(0, 10), store, contract: normalized, settlement });
    const record = {
      id: existing?.id || createRecordId(),
      contract_code: contractCode,
      vehicle_id: car.id,
      vehicle_title: car.title,
      vehicle_price: normalized.advertised_price,
      owner_name: normalized.owner_name,
      person_type: normalized.person_type,
      owner_cpf_masked: maskConsignorDocument(normalized.owner_document),
      remuneration_type: normalized.remuneration_type,
      remuneration_value: normalized.remuneration_value,
      min_remuneration: normalized.min_remuneration,
      service_fee: normalized.preparation_fee,
      preparation_charge_rule: normalized.preparation_charge_rule,
      daily_storage_fee: normalized.daily_storage_fee,
      storage_grace_days: normalized.storage_grace_days,
      advertised_price: normalized.advertised_price,
      min_sale_price: normalized.min_sale_price,
      contract_start: normalized.contract_start,
      contract_end: normalized.contract_end,
      renewal_mode: normalized.renewal_mode,
      payout_deadline_days: normalized.payout_deadline_days,
      advanced_expenses: normalized.advanced_expenses,
      status: 'ativo',
      created_at: new Date().toISOString(),
      html
    };
    data.consignments = [record, ...data.consignments.filter(item => String(item.vehicle_id) !== String(car.id))];
    audit(data, 'CONSIGNACAO_CRIADA', 'consignments', record.id);
    write(storeKey, data, storage);
    return { success: true, id: record.id, contract_code: contractCode, record, html, settlement, message: `Consignação ${contractCode} registrada e contrato gerado.` };
  },
  contracts(storeKey, storage) { return read(storeKey, storage).contracts; },
  createContract(storeKey, payload, vehicles, dealership, storage) {
    const data = read(storeKey, storage);
    const vehicle = vehicles.find(item => String(item.id) === String(payload.vehicle_id));
    if (!vehicle || !String(payload.client_id || '').trim()) throw new Error('Selecione um veículo e informe o cliente.');
    if (!['consignacao', 'compra_venda_troca', 'termo_aditivo'].includes(payload.type)) throw new Error('Selecione um tipo de contrato.');
    const parent = data.contracts.find(item => String(item.id) === String(payload.parent_contract_id));
    if (payload.type === 'termo_aditivo' && !parent) throw new Error('Escolha um contrato emitido para vincular o aditivo.');
    const car = normalizeVehicle(vehicle);
    const consignment = this.consignments(storeKey, vehicles, storage).find(item => String(item.vehicle_id) === String(car.id));
    const terms = { remunerationType: consignment?.remuneration_type || 'percentual', remunerationValue: consignment?.remuneration_value ?? 6, minRemuneration: consignment?.min_remuneration ?? 0, serviceFee: consignment?.service_fee ?? 350, ...payload.terms };
    terms.tradeValue = money(terms.tradeValue || 0);
    terms.tradeDebtAmount = terms.tradeHasDebt ? money(terms.tradeDebtAmount || 0) : 0;
    terms.cashDownPayment = money(terms.cashDownPayment || 0);
    terms.financedBalance = Math.max(0, car.price - terms.tradeValue - terms.cashDownPayment);
    const code = generateContractCode('CTR', data.contracts.length + 1);
    const client = payload.demo_client?.name ? payload.demo_client : sampleClient(payload.client_id);
    const html = generateAdvancedContractHtml({ ...payload, code, parentCode: parent?.code, terms, client, vehicle: car, store: { name: dealership.nome || 'Enterprise Veículos', cnpj: dealership.cnpj || '00.000.000/0001-00 (exemplo)', address: dealership.cidade ? `${dealership.cidade}/${dealership.uf || ''}` : 'Endereço da loja de exemplo' } });
    const record = { id: createRecordId(), code, type: payload.type, vehicle_id: car.id, vehicleTitle: car.title, client_id: String(payload.client_id), parent_contract_id: parent?.id, html, created_at: new Date().toISOString() };
    data.contracts.unshift(record);
    audit(data, 'CONTRATO_EMITIDO', 'contracts', record.id);
    write(storeKey, data, storage);
    return record;
  },
  audit(storeKey, storage) { return read(storeKey, storage).audit; },
  exportClient(storeKey, id, storage) {
    if (!String(id).trim()) throw new Error('Informe o identificador do cliente de exemplo.');
    const data = read(storeKey, storage);
    const key = String(id).trim();
    const anonymized = data.anonymized.includes(key);
    const baseClient = sampleClient(key);
    const titular = anonymized
      ? { id: key, name: 'Titular anonimizado', cpf_masked: null, phone: null, email: null, address: null, cadastrado_em: '2026-10-01T12:00:00Z' }
      : { ...baseClient, cpf_masked: baseClient.cpf_masked || '***.111.222-**', cadastrado_em: baseClient.cadastrado_em || '2026-10-01T12:00:00Z' };
    audit(data, 'DADOS_EXPORTADOS', 'sample_clients', key);
    write(storeKey, data, storage);

    const contatos_comerciais = anonymized
      ? []
      : [{
          id: `lead-demo-${key}`,
          source: 'formulario_site',
          status: 'em_atendimento',
          vehicle_title: 'Veículo de interesse (demonstração)',
          message: 'Solicitou proposta e simulação de financiamento.',
          created_at: '2026-12-10T14:20:00Z'
        }];

    const veiculos_vinculados = anonymized
      ? []
      : [{
          id: key,
          title: 'Veículo de demonstração vinculado',
          plate: 'EXM-0001',
          status: 'reservado'
        }];

    const consignacoes_vinculadas = anonymized
      ? []
      : (data.consignments || []).filter(item => String(item.client_id || '') === key || String(item.owner_name || '') === titular.name);

    const contratos_vinculados = (data.contracts || []).filter(item => String(item.client_id || '') === key);
    const trilha_auditoria = (data.audit || []).slice(0, 15).map(entry => ({
      ...entry,
      user_name: entry.user_name || 'Proprietário (Demonstração)',
      action_label: entry.action,
      entity_label: entry.entity
    }));

    return {
      titular,
      contatos_comerciais,
      veiculos_vinculados,
      consignacoes_vinculadas,
      contratos_vinculados,
      trilha_auditoria,
      base: 'Exemplo local',
      anonimizado: anonymized,
      exportado_em: new Date().toISOString(),
      observacao: 'Dados demonstrativos gerados neste navegador; para produção, utilize os registros reais do banco da loja.'
    };
  },
  anonymize(storeKey, id, storage) {
    if (!String(id).trim()) throw new Error('Informe o identificador do cliente de exemplo.');
    const data = read(storeKey, storage);
    data.anonymized = [...new Set([...data.anonymized, String(id)])];
    audit(data, 'TITULAR_ANONIMIZADO', 'sample_clients', id);
    write(storeKey, data, storage);
    return { success: true, message: 'Cliente de exemplo anonimizado. Exporte novamente para conferir o resultado.' };
  }
};

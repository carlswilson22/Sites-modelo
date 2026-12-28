/**
 * server/src/services/consignmentService.js
 * Serviço transacional de consignação estimatória: pré-carregamento da loja,
 * validação completa dos 5 blocos + antifraude bancário, cifragem AES-256-GCM,
 * apuração com carência de diária e geração do Contrato Estimatório em HTML/PDF.
 */
import { encryptSensitive, decryptSensitive, maskBankData } from '../security/crypto.js';
import { getStoreProfile } from './storeProfileService.js';
import {
  calculateConsignmentSettlement,
  checkConsignmentStatus,
  generateConsignmentContractHtml,
  maskBankSummary,
  maskConsignorDocument,
  validateAndNormalizeConsignmentInput
} from './consignmentsCalculator.js';
import { audit, parseJson } from '../routes/util.js';
import { storeIsoDate } from '../../../packages/merchant-core/src/utils/exportNaming.js';

const CONSIGNMENT_STATUSES = ['ativo', 'liquidado', 'cancelado', 'devolvido'];
const DAY = 86400000;

const toId = value => (typeof value === 'string' && /^\d{1,9}$/.test(value) ? Number(value) : value);
const isId = value => Number.isInteger(value) && value > 0;
const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

function elapsedDays(fromIso, toDate = new Date()) {
  const from = Date.parse(fromIso);
  return Number.isFinite(from) ? Math.max(0, Math.floor((toDate.getTime() - from) / DAY)) : 0;
}

function buildStoreSummary(db) {
  const profile = getStoreProfile(db);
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

function nextConsignmentCode(db, year) {
  const prefix = `CSG-${year}-`;
  const rows = db.prepare('SELECT contract_code FROM consignments WHERE contract_code LIKE ?').all(`${prefix}%`);
  let maxSeq = 0;
  for (const row of rows) {
    const match = String(row.contract_code || '').match(/^CSG-\d{4}-(\d+)$/);
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]));
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function getConsignmentPrefill(db) {
  return {
    store: buildStoreSummary(db)
  };
}

function stripEncryptedFields(row) {
  const {
    owner_cpf_encrypted,
    owner_bank_data_encrypted,
    consignor_details_encrypted,
    bank_details_encrypted,
    contract_payload_encrypted,
    ...safe
  } = row;
  return safe;
}

export function listConsignments(db) {
  const rows = db.prepare(`
    SELECT c.*,
           v.title AS vehicle_title,
           v.price AS vehicle_price,
           v.sale_price,
           v.status AS vehicle_status,
           v.sold_at
    FROM consignments c
    JOIN vehicles v ON v.id = c.vehicle_id
    ORDER BY c.created_at DESC, c.id DESC
  `).all();

  return rows.map((row) => {
    const rawDoc = decryptSensitive(row.owner_cpf_encrypted);
    const rawBank = row.bank_details_encrypted
      ? parseJson(decryptSensitive(row.bank_details_encrypted), null)
      : null;
    const rawBankLegacy = row.owner_bank_data_encrypted ? decryptSensitive(row.owner_bank_data_encrypted) : '';

    const endRef = row.sold_at ? new Date(row.sold_at) : (row.settled_at ? new Date(row.settled_at) : new Date());
    const storedDays = elapsedDays(`${row.contract_start}T00:00:00Z`, endRef);
    const effectivePrice = row.sale_price ?? (row.advertised_price || row.vehicle_price);
    const event = row.sale_price ? 'sale' : row.status === 'devolvido' ? 'on_time_return' : 'projection';

    const settlement = calculateConsignmentSettlement({
      vehiclePrice: effectivePrice,
      remunerationType: row.remuneration_type,
      remunerationValue: row.remuneration_value,
      minRemuneration: row.min_remuneration,
      serviceFee: row.service_fee,
      dailyStorageFee: row.daily_storage_fee,
      daysInStock: storedDays,
      advancedExpenses: row.advanced_expenses,
      contractEnd: row.contract_end,
      storageGraceDays: row.storage_grace_days ?? 5,
      referenceDate: endRef,
      withdrawalRequestedAt: row.withdrawal_requested_at || null,
      chargeStorageOnlyAfterGrace: true,
      preparationChargeRule: row.preparation_charge_rule || 'on_sale_only',
      settlementEvent: event
    });

    return {
      ...stripEncryptedFields(row),
      owner_cpf_masked: maskConsignorDocument(rawDoc),
      owner_bank_masked: rawBank ? maskBankSummary(rawBank) : maskBankData(rawBankLegacy),
      settlement,
      settlementBasis: row.sale_price ? 'valor_da_venda' : 'preco_anunciado_projecao',
      expiry: checkConsignmentStatus(
        row.contract_end,
        row.storage_grace_days ?? 5,
        new Date(),
        row.withdrawal_requested_at || null
      )
    };
  });
}

export function getConsignmentDetail(db, id) {
  if (!isId(id)) return { status: 400, data: { error: 'ID de consignação inválido.' } };
  const row = db.prepare(`
    SELECT c.*, v.title AS vehicle_title, v.price AS vehicle_price, v.year, v.km, v.color
    FROM consignments c
    JOIN vehicles v ON v.id = c.vehicle_id
    WHERE c.id = ?
  `).get(id);
  if (!row) return { status: 404, data: { error: 'Consignação não encontrada.' } };

  const payload = row.contract_payload_encrypted
    ? parseJson(decryptSensitive(row.contract_payload_encrypted), null)
    : null;
  const rawDoc = decryptSensitive(row.owner_cpf_encrypted);
  const rawBank = row.bank_details_encrypted
    ? parseJson(decryptSensitive(row.bank_details_encrypted), null)
    : null;
  const rawBankLegacy = row.owner_bank_data_encrypted ? decryptSensitive(row.owner_bank_data_encrypted) : '';

  return {
    status: 200,
    data: {
      ...stripEncryptedFields(row),
      owner_cpf_masked: maskConsignorDocument(rawDoc),
      owner_bank_masked: rawBank ? maskBankSummary(rawBank) : maskBankData(rawBankLegacy),
      contract_html: payload?.html || '',
      snapshot: payload?.snapshot || null
    }
  };
}

export function createOrUpdateConsignment(db, user, rawBody, ip) {
  const b = { ...(rawBody || {}) };
  const parsedVehicleId = toId(b.vehicle_id);
  if (!isId(parsedVehicleId)) {
    return { status: 400, data: { error: 'Informe um veículo válido para a consignação.' } };
  }

  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(parsedVehicleId);
  if (!vehicle) {
    return { status: 404, data: { error: 'Veículo não encontrado no estoque.' } };
  }
  if (vehicle.status === 'vendido') {
    return { status: 409, data: { error: 'Veículo já marcado como vendido não pode ser consignado.' } };
  }

  const store = buildStoreSummary(db);
  const validation = validateAndNormalizeConsignmentInput(
    { ...b, vehicle_id: String(parsedVehicleId) },
    { store, vehicle, requireCompleteStore: true }
  );
  if (!validation.valid) {
    const status = validation.errorsByField.store && Object.keys(validation.errorsByField).length === 1 ? 409 : 400;
    return {
      status,
      data: {
        error: validation.errorList[0],
        errors: validation.errorsByField
      }
    };
  }

  const n = validation.normalized;
  const existing = db.prepare('SELECT id, contract_code FROM consignments WHERE vehicle_id = ?').get(parsedVehicleId);
  const issuedAt = storeIsoDate();
  const year = Number(issuedAt.slice(0, 4));
  const contractCode = existing?.contract_code || nextConsignmentCode(db, year);

  const settlement = calculateConsignmentSettlement({
    vehiclePrice: n.advertised_price,
    remunerationType: n.remuneration_type,
    remunerationValue: n.remuneration_value,
    minRemuneration: n.min_remuneration,
    serviceFee: n.preparation_fee,
    dailyStorageFee: n.daily_storage_fee,
    daysInStock: 0,
    advancedExpenses: n.advanced_expenses,
    contractEnd: n.contract_end,
    storageGraceDays: n.storage_grace_days,
    referenceDate: n.contract_start,
    chargeStorageOnlyAfterGrace: true,
    preparationChargeRule: n.preparation_charge_rule,
    settlementEvent: 'projection'
  });

  const html = generateConsignmentContractHtml({
    code: contractCode,
    issuedAt,
    store,
    contract: n,
    settlement
  });

  const consignorDetailsEnc = encryptSensitive(JSON.stringify({
    person_type: n.person_type,
    owner_rg: n.owner_rg,
    owner_rg_issuer: n.owner_rg_issuer,
    legal_rep_name: n.legal_rep_name,
    legal_rep_cpf: n.legal_rep_cpf,
    owner_phone: n.owner_phone,
    owner_email: n.owner_email,
    address: {
      zip: n.address_zip,
      street: n.address_street,
      number: n.address_number,
      complement: n.address_complement,
      neighborhood: n.address_neighborhood,
      city: n.address_city,
      state: n.address_state
    },
    witnesses: [
      { name: n.witness1_name, cpf: n.witness1_cpf },
      { name: n.witness2_name, cpf: n.witness2_cpf }
    ]
  }));

  const bankDetailsEnc = encryptSensitive(JSON.stringify({
    bank_name: n.bank_name,
    bank_branch: n.bank_branch,
    bank_account: n.bank_account,
    bank_account_type: n.bank_account_type,
    pix_key: n.pix_key,
    bank_holder_document: n.bank_holder_document
  }));

  const contractPayloadEnc = encryptSensitive(JSON.stringify({
    code: contractCode,
    issuedAt,
    snapshot: { store, contract: n, settlement },
    html
  }));

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      INSERT INTO consignments (
        vehicle_id, contract_code, person_type, owner_name, owner_cpf_encrypted, owner_bank_data_encrypted,
        consignor_details_encrypted, bank_details_encrypted, contract_payload_encrypted,
        advertised_price, min_sale_price, remuneration_type, remuneration_value, min_remuneration,
        service_fee, preparation_charge_rule, daily_storage_fee, storage_grace_days,
        contract_start, contract_end, renewal_mode,
        payout_deadline_days, payout_late_penalty_pct, payout_late_interest_pct,
        advanced_expenses, withdrawal_requested_at, settled_at, created_by, status, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, 'ativo', CURRENT_TIMESTAMP)
      ON CONFLICT(vehicle_id) DO UPDATE SET
        contract_code = COALESCE(consignments.contract_code, excluded.contract_code),
        person_type = excluded.person_type,
        owner_name = excluded.owner_name,
        owner_cpf_encrypted = excluded.owner_cpf_encrypted,
        owner_bank_data_encrypted = excluded.owner_bank_data_encrypted,
        consignor_details_encrypted = excluded.consignor_details_encrypted,
        bank_details_encrypted = excluded.bank_details_encrypted,
        contract_payload_encrypted = excluded.contract_payload_encrypted,
        advertised_price = excluded.advertised_price,
        min_sale_price = excluded.min_sale_price,
        remuneration_type = excluded.remuneration_type,
        remuneration_value = excluded.remuneration_value,
        min_remuneration = excluded.min_remuneration,
        service_fee = excluded.service_fee,
        preparation_charge_rule = excluded.preparation_charge_rule,
        daily_storage_fee = excluded.daily_storage_fee,
        storage_grace_days = excluded.storage_grace_days,
        contract_start = excluded.contract_start,
        contract_end = excluded.contract_end,
        renewal_mode = excluded.renewal_mode,
        payout_deadline_days = excluded.payout_deadline_days,
        payout_late_penalty_pct = excluded.payout_late_penalty_pct,
        payout_late_interest_pct = excluded.payout_late_interest_pct,
        advanced_expenses = excluded.advanced_expenses,
        withdrawal_requested_at = NULL,
        settled_at = NULL,
        created_by = excluded.created_by,
        status = 'ativo',
        updated_at = CURRENT_TIMESTAMP
    `).run(
      parsedVehicleId,
      contractCode,
      n.person_type,
      n.owner_name,
      encryptSensitive(n.owner_document),
      encryptSensitive(n.owner_bank_data),
      consignorDetailsEnc,
      bankDetailsEnc,
      contractPayloadEnc,
      n.advertised_price,
      n.min_sale_price,
      n.remuneration_type,
      n.remuneration_value,
      n.min_remuneration,
      n.preparation_fee,
      n.preparation_charge_rule,
      n.daily_storage_fee,
      n.storage_grace_days,
      n.contract_start,
      n.contract_end,
      n.renewal_mode,
      n.payout_deadline_days,
      n.payout_late_penalty_pct,
      n.payout_late_interest_pct,
      n.advanced_expenses,
      user.id
    );

    db.prepare(`
      UPDATE vehicles
      SET ownership_type = 'consignado',
          price = ?,
          km = ?,
          color = CASE WHEN COALESCE(color, '') = '' THEN ? ELSE color END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(n.advertised_price, n.vehicle_km, n.vehicle_color, parsedVehicleId);

    audit(
      user,
      'CRIAR_CONSIGNACAO',
      'consignments',
      parsedVehicleId,
      { contract_code: contractCode, person_type: n.person_type, remuneration_type: n.remuneration_type },
      ip
    );

    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }

  const saved = db.prepare('SELECT id, contract_code FROM consignments WHERE vehicle_id = ?').get(parsedVehicleId);
  return {
    status: 201,
    data: {
      id: saved?.id,
      contract_code: saved?.contract_code || contractCode,
      html,
      settlement,
      message: `Consignação ${saved?.contract_code || contractCode} registrada e contrato gerado.`
    }
  };
}

export function updateConsignmentStatus(db, user, body, ip) {
  const { status, withdrawal_requested_at } = body || {};
  const vehicleId = toId(body?.vehicle_id);
  if (!isId(vehicleId) || !CONSIGNMENT_STATUSES.includes(status)) {
    return { status: 400, data: { error: 'Informe o veículo e um status válido (ativo, liquidado, cancelado ou devolvido).' } };
  }

  let withdrawIso = null;
  if (withdrawal_requested_at !== undefined && withdrawal_requested_at !== null && withdrawal_requested_at !== '') {
    if (!isoDate(withdrawal_requested_at)) {
      return { status: 400, data: { error: 'Data de solicitação de retirada inválida (use AAAA-MM-DD).' } };
    }
    withdrawIso = withdrawal_requested_at;
  }

  const isClosing = ['liquidado', 'cancelado', 'devolvido'].includes(status);
  const result = db.prepare(`
    UPDATE consignments
    SET status = ?,
        withdrawal_requested_at = COALESCE(?, withdrawal_requested_at),
        settled_at = CASE WHEN ? = 1 THEN CURRENT_TIMESTAMP ELSE NULL END,
        updated_at = CURRENT_TIMESTAMP
    WHERE vehicle_id = ?
  `).run(status, withdrawIso, isClosing ? 1 : 0, vehicleId);

  if (!result.changes) return { status: 404, data: { error: 'Consignação não encontrada.' } };
  audit(user, 'STATUS_CONSIGNACAO', 'consignments', vehicleId, { status }, ip);
  return { status: 200, data: { message: 'Status da consignação atualizado.' } };
}

export function getConsignmentAlerts(db) {
  const uncontracted = db.prepare(`
    SELECT v.id, v.title, v.price
    FROM vehicles v
    LEFT JOIN consignments c ON c.vehicle_id = v.id
    WHERE v.ownership_type = 'consignado' AND c.id IS NULL AND v.status = 'disponivel'
  `).all();

  const expiring = db.prepare(`
    SELECT c.id, c.vehicle_id, c.contract_code, c.owner_name, c.contract_end, c.storage_grace_days, c.withdrawal_requested_at,
           v.title AS vehicle_title, v.price AS vehicle_price
    FROM consignments c
    JOIN vehicles v ON v.id = c.vehicle_id
    WHERE c.status = 'ativo' AND v.status = 'disponivel'
  `).all().filter((row) => {
    const expiry = checkConsignmentStatus(
      row.contract_end,
      row.storage_grace_days ?? 5,
      new Date(),
      row.withdrawal_requested_at || null
    );
    return expiry.isExpired || expiry.inGracePeriod || expiry.storageAccruing || expiry.daysRemaining <= 7;
  });

  return { uncontractedVehicles: uncontracted, expiringConsignments: expiring };
}

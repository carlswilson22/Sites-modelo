/**
 * server/src/services/contractService.js
 * Serviço transacional de emissão, consulta e cancelamento de contratos
 * com cifragem aes-256-gcm (LGPD), sincronização com carteira de clientes
 * e atualização automática de status do veículo no estoque.
 */
import { encryptSensitive, decryptSensitive, maskCPF } from '../security/crypto.js';
import { getStoreProfile } from './storeProfileService.js';
import { audit, parseJson } from '../routes/util.js';
import {
  VEHICLE_STATUS_BY_CONTRACT_TYPE,
  buildStructuredContractModel,
  formatBuyerAddress,
  isPlainContractText,
  maskBrPhoneInput,
  maskCepInput,
  maskCpfOrCnpjInput,
  normalizePlain,
  validateAndNormalizeContractInput
} from './contractGenerator.js';

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '');
}

function hydrateClientRow(row) {
  const rawDoc = decryptSensitive(row.cpf_encrypted) || '';
  const rawAddress = decryptSensitive(row.address_encrypted) || '';
  const rawRg = row.rg_encrypted ? decryptSensitive(row.rg_encrypted) : '';
  const details = row.details_encrypted ? parseJson(decryptSensitive(row.details_encrypted), {}) || {} : {};
  const addrObj = details.address && typeof details.address === 'object' ? details.address : null;

  return {
    id: row.id,
    name: row.name || '',
    documentType: row.document_type || (digitsOnly(rawDoc).length === 14 ? 'cnpj' : 'cpf'),
    cpfCnpj: rawDoc ? maskCpfOrCnpjInput(rawDoc) : '',
    cpfMasked: maskCPF(rawDoc),
    phone: row.phone ? maskBrPhoneInput(row.phone) : '',
    email: row.email || '',
    rg: rawRg || '',
    rgIssuer: details.rgIssuer || '',
    maritalStatus: details.maritalStatus || '',
    profession: details.profession || '',
    address: addrObj ? {
      zip: addrObj.zip ? maskCepInput(addrObj.zip) : '',
      street: addrObj.street || '',
      number: addrObj.number || '',
      complement: addrObj.complement || '',
      neighborhood: addrObj.neighborhood || '',
      city: addrObj.city || '',
      state: addrObj.state || ''
    } : {
      zip: '',
      street: rawAddress,
      number: '',
      complement: '',
      neighborhood: '',
      city: '',
      state: ''
    },
    formattedAddress: addrObj ? formatBuyerAddress(addrObj) : rawAddress
  };
}

function upsertBuyerInTransaction(db, buyer) {
  const detailsJson = JSON.stringify({
    rgIssuer: buyer.rgIssuer || '',
    maritalStatus: buyer.maritalStatus || '',
    profession: buyer.profession || '',
    address: buyer.address
  });

  const cpfEnc = encryptSensitive(buyer.cpfCnpj);
  const rgEnc = buyer.rg ? encryptSensitive(buyer.rg) : null;
  const addrEnc = encryptSensitive(buyer.formattedAddress);
  const detailsEnc = encryptSensitive(detailsJson);

  let target = null;
  if (buyer.clientId) {
    target = db.prepare('SELECT * FROM clients WHERE id = ?').get(buyer.clientId);
    if (!target) {
      const err = new Error('Cliente selecionado não localizado.');
      err.status = 404;
      throw err;
    }
  } else {
    const allClients = db.prepare('SELECT id, cpf_encrypted FROM clients').all();
    const matched = allClients.find(item => digitsOnly(decryptSensitive(item.cpf_encrypted)) === buyer.cpfCnpjDigits);
    if (matched) {
      target = db.prepare('SELECT * FROM clients WHERE id = ?').get(matched.id);
    }
  }

  if (target) {
    const nextRg = rgEnc || target.rg_encrypted || null;
    const nextEmail = buyer.email || target.email || null;
    db.prepare(`
      UPDATE clients
      SET
        name = ?,
        document_type = ?,
        cpf_encrypted = ?,
        phone = ?,
        email = ?,
        rg_encrypted = ?,
        address_encrypted = ?,
        details_encrypted = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      buyer.name,
      buyer.documentType,
      cpfEnc,
      buyer.phone,
      nextEmail,
      nextRg,
      addrEnc,
      detailsEnc,
      target.id
    );
    return { clientId: target.id, clientAction: 'updated' };
  }

  const inserted = db.prepare(`
    INSERT INTO clients (
      name, document_type, cpf_encrypted, phone, email, rg_encrypted, address_encrypted, details_encrypted
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    buyer.name,
    buyer.documentType,
    cpfEnc,
    buyer.phone,
    buyer.email || null,
    rgEnc,
    addrEnc,
    detailsEnc
  );
  return { clientId: Number(inserted.lastInsertRowid), clientAction: 'created' };
}

function nextContractCode(db, year, attempt = 0) {
  const prefix = `CTR-${year}-`;
  const rows = db.prepare('SELECT code FROM contracts WHERE code LIKE ?').all(`${prefix}%`);
  let maxSeq = 0;
  for (const row of rows) {
    const match = String(row.code || '').match(/^CTR-\d{4}-(\d+)$/);
    if (match) maxSeq = Math.max(maxSeq, Number(match[1]));
  }
  const seq = maxSeq + 1 + attempt;
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

export function getContractPrefill(db) {
  const sellerProfile = getStoreProfile(db);
  const clients = db.prepare('SELECT * FROM clients ORDER BY updated_at DESC, id DESC').all().map(hydrateClientRow);

  return {
    seller: {
      store_name: sellerProfile.store_name || '',
      legal_name: sellerProfile.legal_name || '',
      trade_name: sellerProfile.trade_name || '',
      cnpj: sellerProfile.cnpj || '',
      responsible_name: sellerProfile.responsible_name || '',
      whatsapp: sellerProfile.whatsapp || '',
      phone: sellerProfile.phone || '',
      email: sellerProfile.email || '',
      address_street: sellerProfile.address_street || '',
      address_number: sellerProfile.address_number || '',
      address_complement: sellerProfile.address_complement || '',
      address_neighborhood: sellerProfile.address_neighborhood || '',
      address_city: sellerProfile.address_city || '',
      address_state: sellerProfile.address_state || '',
      address_zip: sellerProfile.address_zip || '',
      formalReady: Boolean(normalizePlain(sellerProfile.legal_name) && normalizePlain(sellerProfile.cnpj))
    },
    clients
  };
}

export function listContracts(db, user, query = {}) {
  const where = [];
  const params = [];

  if (user.role === 'atendente') {
    where.push('c.created_by = ?');
    params.push(user.id);
  }

  const q = normalizePlain(query.q);
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    where.push('(LOWER(c.code) LIKE ? OR LOWER(COALESCE(NULLIF(c.buyer_name, \'\'), cl.name)) LIKE ? OR LOWER(c.plate) LIKE ? OR LOWER(COALESCE(NULLIF(c.vehicle_title, \'\'), v.title, \'\')) LIKE ?)');
    params.push(like, like, like, like);
  }

  const typeFilter = normalizePlain(query.type);
  if (typeFilter && typeFilter !== 'todos') {
    where.push('c.type = ?');
    params.push(typeFilter);
  }

  const statusFilter = normalizePlain(query.status);
  if (statusFilter && statusFilter !== 'todos') {
    where.push('c.status = ?');
    params.push(statusFilter);
  }

  const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT
      c.id, c.code, c.type, c.status, c.vehicle_id, c.client_id, c.parent_contract_id,
      c.total_cents, c.deposit_cents, c.terms_data, c.issued_at, c.cancelled_at, c.cancel_reason,
      c.created_by, c.created_at, c.updated_at,
      COALESCE(NULLIF(c.buyer_name, ''), cl.name, '') AS buyer_name,
      COALESCE(NULLIF(c.vehicle_title, ''), v.title, '') AS vehicle_title,
      c.plate,
      v.status AS vehicle_status,
      u.name AS author_name
    FROM contracts c
    LEFT JOIN clients cl ON cl.id = c.client_id
    LEFT JOIN vehicles v ON v.id = c.vehicle_id
    LEFT JOIN users u ON u.id = c.created_by
    ${sqlWhere}
    ORDER BY c.id DESC
    LIMIT 200
  `).all(...params);

  return rows.map(row => ({
    id: row.id,
    code: row.code,
    type: row.type,
    status: row.status,
    vehicle_id: row.vehicle_id,
    client_id: row.client_id,
    parent_contract_id: row.parent_contract_id,
    total_cents: Number(row.total_cents || 0),
    deposit_cents: Number(row.deposit_cents || 0),
    buyer_name: row.buyer_name,
    vehicle_title: row.vehicle_title,
    plate: row.plate || '',
    vehicle_status: row.vehicle_status || null,
    author_name: row.author_name || '',
    created_by: row.created_by,
    issued_at: row.issued_at || row.created_at,
    cancelled_at: row.cancelled_at || null,
    cancel_reason: row.cancel_reason || '',
    created_at: row.created_at
  }));
}

export function getContractDetail(db, user, contractId) {
  const row = db.prepare(`
    SELECT
      c.*,
      cl.name AS joined_client_name,
      cl.cpf_encrypted AS joined_client_cpf_encrypted,
      v.title AS joined_vehicle_title,
      v.status AS vehicle_status,
      u.name AS author_name,
      cu.name AS cancelled_by_name
    FROM contracts c
    LEFT JOIN clients cl ON cl.id = c.client_id
    LEFT JOIN vehicles v ON v.id = c.vehicle_id
    LEFT JOIN users u ON u.id = c.created_by
    LEFT JOIN users cu ON cu.id = c.cancelled_by
    WHERE c.id = ?
  `).get(contractId);

  if (!row) {
    return { status: 404, data: { error: 'Contrato não encontrado.' } };
  }
  if (user.role === 'atendente' && row.created_by !== user.id) {
    return { status: 403, data: { error: 'Atendentes podem consultar apenas os documentos que emitiram.' } };
  }

  let snapshot = null;
  if (row.snapshot_encrypted) {
    snapshot = parseJson(decryptSensitive(row.snapshot_encrypted), null);
  }

  return {
    status: 200,
    data: {
      contract: {
        id: row.id,
        code: row.code,
        type: row.type,
        status: row.status,
        vehicle_id: row.vehicle_id,
        client_id: row.client_id,
        total_cents: Number(row.total_cents || 0),
        deposit_cents: Number(row.deposit_cents || 0),
        buyer_name: row.buyer_name || row.joined_client_name || '',
        vehicle_title: row.vehicle_title || row.joined_vehicle_title || '',
        plate: row.plate || '',
        vehicle_status: row.vehicle_status || null,
        author_name: row.author_name || '',
        issued_at: row.issued_at || row.created_at,
        cancelled_at: row.cancelled_at || null,
        cancelled_by_name: row.cancelled_by_name || '',
        cancel_reason: row.cancel_reason || ''
      },
      model: snapshot?.model || null,
      snapshot: snapshot || null,
      terms: parseJson(row.terms_data, {}),
      legacy: !snapshot
    }
  };
}

export function generateContractTransaction(db, user, rawBody, ip) {
  const requestedType = normalizePlain(rawBody?.documentType || rawBody?.type);
  if (user.role === 'atendente' && requestedType === 'compra_venda') {
    return {
      status: 403,
      data: { error: 'Atendentes podem emitir apenas Recibo de Sinal e Termo de Vistoria Simples. Contratos de Compra e Venda exigem Gerente ou Proprietário.' }
    };
  }

  const sellerProfile = getStoreProfile(db);
  const validation = validateAndNormalizeContractInput(rawBody || {}, sellerProfile);
  if (!validation.ok) {
    const status = validation.blockerCode === 'STORE_PROFILE_INCOMPLETE' ? 409 : 400;
    return {
      status,
      data: {
        error: validation.error,
        code: validation.blockerCode,
        errors: validation.fieldErrors
      }
    };
  }

  const input = validation.normalized;
  const year = new Date().getUTCFullYear();
  const nextVehicleStatus = VEHICLE_STATUS_BY_CONTRACT_TYPE[input.documentType];

  let resultPayload = null;
  for (let attempt = 0; attempt < 3 && !resultPayload; attempt += 1) {
    db.exec('BEGIN');
    try {
      const { clientId, clientAction } = upsertBuyerInTransaction(db, input.buyer);

      const code = nextContractCode(db, year, attempt);
      const issuedAt = new Date().toISOString();

      let vehicleStatusUpdate = null;
      if (input.vehicle.vehicleId) {
        const stockVehicle = db.prepare('SELECT id, title, status, lifecycle_status, price, reservation_data FROM vehicles WHERE id = ?').get(input.vehicle.vehicleId);
        if (!stockVehicle) {
          db.exec('ROLLBACK');
          return { status: 404, data: { error: 'Veículo selecionado do estoque não encontrado.' } };
        }
        if (input.documentType !== 'vistoria_simples' && (stockVehicle.status === 'vendido' || stockVehicle.lifecycle_status === 'vendido')) {
          db.exec('ROLLBACK');
          return {
            status: 409,
            data: {
              error: 'Este veículo já consta como vendido no estoque e não pode receber nova venda ou reserva.',
              code: 'VEHICLE_ALREADY_SOLD'
            }
          };
        }
        if (nextVehicleStatus) {
          if (nextVehicleStatus === 'vendido') {
            db.prepare(`
              UPDATE vehicles
              SET status = 'vendido', lifecycle_status = 'vendido', sale_price = ?, sold_at = COALESCE(sold_at, CURRENT_TIMESTAMP), updated_at = CURRENT_TIMESTAMP
              WHERE id = ?
            `).run(Number((input.commercial.totalCents / 100).toFixed(2)), stockVehicle.id);
          } else if (nextVehicleStatus === 'reservado') {
            let prevRes = {};
            try { prevRes = JSON.parse(stockVehicle.reservation_data || '{}') || {}; } catch { prevRes = {}; }
            const nextRes = JSON.stringify({
              ...prevRes,
              client_name: input.buyer.name,
              deposit_amount: Number((input.commercial.depositCents / 100).toFixed(2)),
              ...(input.documentType === 'recibo_sinal'
                ? { has_deposit_receipt: true, deposit_receipt_code: code, deposit_receipt_marked_at: issuedAt }
                : {})
            });
            db.prepare(`
              UPDATE vehicles
              SET status = 'reservado', lifecycle_status = 'reservado', reservation_data = ?, updated_at = CURRENT_TIMESTAMP
              WHERE id = ?
            `).run(nextRes, stockVehicle.id);
          } else {
            db.prepare(`
              UPDATE vehicles
              SET status = ?, lifecycle_status = ?, updated_at = CURRENT_TIMESTAMP
              WHERE id = ?
            `).run(nextVehicleStatus, nextVehicleStatus, stockVehicle.id);
          }
          vehicleStatusUpdate = {
            vehicleId: stockVehicle.id,
            previousStatus: stockVehicle.lifecycle_status || stockVehicle.status,
            newStatus: nextVehicleStatus
          };
        }
      }

      const model = buildStructuredContractModel(input, { code, issuedAt });
      const snapshot = { ...input, buyer: { ...input.buyer, clientId }, model };
      const snapshotEncrypted = encryptSensitive(JSON.stringify(snapshot));

      const publicTermsSummary = {
        documentType: input.documentType,
        totalCents: input.commercial.totalCents,
        depositCents: input.commercial.depositCents,
        balanceCents: input.commercial.balanceCents,
        paymentMethod: input.commercial.paymentMethod,
        transferCostResponsibility: input.commercial.transferCostResponsibility,
        transferDeadlineDays: input.commercial.transferDeadlineDays,
        warrantyMode: input.commercial.warrantyMode,
        warrantyDays: input.commercial.warrantyDays,
        vehicleSource: input.vehicle.source
      };

      const insertResult = db.prepare(`
        INSERT INTO contracts (
          code, type, vehicle_id, client_id, terms_data, snapshot_encrypted,
          total_cents, deposit_cents, buyer_name, vehicle_title, plate,
          status, created_by, issued_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'emitido', ?, ?, CURRENT_TIMESTAMP)
      `).run(
        code,
        input.documentType,
        input.vehicle.vehicleId,
        clientId,
        JSON.stringify(publicTermsSummary),
        snapshotEncrypted,
        input.commercial.totalCents,
        input.commercial.depositCents,
        input.buyer.name,
        input.vehicle.title,
        input.vehicle.plate,
        user.id,
        issuedAt
      );

      db.exec('COMMIT');

      const contractId = Number(insertResult.lastInsertRowid);
      audit(user, 'EMISSAO_CONTRATO', 'contracts', contractId, {
        code,
        type: input.documentType,
        clientId,
        clientAction,
        vehicleId: input.vehicle.vehicleId,
        totalCents: input.commercial.totalCents,
        depositCents: input.commercial.depositCents,
        vehicleStatusChangedTo: vehicleStatusUpdate?.newStatus || null
      }, ip);

      if (vehicleStatusUpdate) {
        audit(user, 'ATUALIZACAO_STATUS_VEICULO_CONTRATO', 'vehicles', vehicleStatusUpdate.vehicleId, {
          contractCode: code,
          previousStatus: vehicleStatusUpdate.previousStatus,
          newStatus: vehicleStatusUpdate.newStatus
        }, ip);
      }

      resultPayload = {
        status: 201,
        data: {
          message: 'Documento emitido e registrado com sucesso.',
          id: contractId,
          code,
          contract: {
            id: contractId,
            code,
            type: input.documentType,
            status: 'emitido',
            vehicle_id: input.vehicle.vehicleId,
            client_id: clientId,
            total_cents: input.commercial.totalCents,
            deposit_cents: input.commercial.depositCents,
            buyer_name: input.buyer.name,
            vehicle_title: input.vehicle.title,
            plate: input.vehicle.plate,
            issued_at: issuedAt
          },
          document: {
            code,
            type: input.documentType,
            title: model.documentTitle,
            disclaimer: model.legalDisclaimer
          },
          model,
          vehicleStatusUpdate,
          clientSync: { clientId, action: clientAction }
        }
      };
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch { /* rollback defensivo */ }
      if (error.status) {
        return { status: error.status, data: { error: error.message } };
      }
      if (/UNIQUE/i.test(error.message) && attempt < 2) {
        continue;
      }
      throw error;
    }
  }

  return resultPayload || { status: 409, data: { error: 'Não foi possível gerar uma numeração única. Tente novamente.' } };
}

export function cancelContractTransaction(db, user, contractId, body, ip) {
  if (!['proprietario', 'gerente'].includes(user.role)) {
    return { status: 403, data: { error: 'Apenas Gerente ou Proprietário pode cancelar contratos emitidos.' } };
  }
  const existing = db.prepare('SELECT id, code, type, status FROM contracts WHERE id = ?').get(contractId);
  if (!existing) {
    return { status: 404, data: { error: 'Contrato não encontrado.' } };
  }
  if (existing.status === 'cancelado') {
    return { status: 409, data: { error: 'Este contrato já está cancelado.' } };
  }
  const reason = normalizePlain(body?.reason);
  if (reason.length < 5 || !isPlainContractText(reason, 300)) {
    return {
      status: 400,
      data: { error: 'Informe um motivo válido para o cancelamento (5 a 300 caracteres, texto simples).' }
    };
  }

  const cancelledAt = new Date().toISOString();
  db.prepare(`
    UPDATE contracts
    SET status = 'cancelado', cancelled_at = ?, cancelled_by = ?, cancel_reason = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(cancelledAt, user.id, reason, contractId);

  audit(user, 'CANCELAMENTO_CONTRATO', 'contracts', contractId, {
    code: existing.code,
    type: existing.type
  }, ip);

  return {
    status: 200,
    data: {
      message: 'Contrato cancelado no histórico.',
      contract: {
        id: contractId,
        code: existing.code,
        status: 'cancelado',
        cancelled_at: cancelledAt,
        cancel_reason: reason
      }
    }
  };
}

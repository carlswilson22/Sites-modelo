/**
 * server/src/routes/inventoryRoutes.js
 * Estoque e fotos. A consulta pública devolve só o que o site pode mostrar:
 * nunca notas internas, preço FIPE, dias parados, piso mínimo, documentos internos nem tipo de propriedade.
 */
import { getDb } from '../database/db.js';
import { authenticate } from '../middlewares/authMiddleware.js';
import { checkRole } from '../middlewares/rbacMiddleware.js';
import { audit, effectiveDaysInStock, parseJson, sendJson, slugify } from './util.js';
import { clientIp } from '../security/http.js';
import { decryptSensitive } from '../security/crypto.js';
import { enabledModules } from '../modules.js';
import { DB_LEGACY_STATUS, JSON_FIELDS, insertVehicle, normalizeVehicleInput } from '../services/vehicleInput.js';
import { parseStockFile } from '../services/stockImport.js';
import { vehicleUsage } from '../services/vehicleLimit.js';
import { notifyPriceDrop } from '../services/priceAlertNotifier.js';
import { buildInventoryCsv } from '../../../packages/merchant-core/src/utils/inventoryLifecycle.js';

const PUBLIC_COLUMNS = [
  'id', 'slug', 'title', 'version', 'brand', 'category', 'year', 'km',
  'transmission', 'fuel', 'color', 'doors', 'engine', 'power', 'price',
  'original_price', 'highlight', 'status', 'tags', 'features',
  'spec_sheet', 'report_data', 'dossier'
];

function hydrate(row, { internal, role } = {}) {
  if (!row) return row;
  const out = {};
  const columns = internal ? Object.keys(row) : PUBLIC_COLUMNS;
  for (const key of columns) {
    if (key === 'internal_docs_encrypted') continue;
    out[key] = JSON_FIELDS.includes(key) ? parseJson(row[key], key === 'tags' || key === 'features' ? [] : null) : row[key];
  }
  if (internal) {
    const lifecycle = row.lifecycle_status || row.status || 'disponivel';
    out.lifecycle_status = lifecycle;
    out.status = lifecycle;
    out.armored = Boolean(row.armored);
    if (row.internal_docs_encrypted && ['proprietario', 'gerente'].includes(role)) {
      out.internal_docs = parseJson(decryptSensitive(row.internal_docs_encrypted), []);
    }
    if ('days_in_stock' in row && row.created_at) out.days_in_stock = effectiveDaysInStock(row);
  }
  // O que o pacote não inclui não sai pela API pública, mesmo que esteja gravado no banco.
  if (!internal && !enabledModules().includes('dossier')) delete out.dossier;
  // Laudo e dossiê são informados pela loja: o site não pode apresentá-los como consulta oficial.
  if (out.report_data) out.report_data = { ...out.report_data, source: 'informado_pela_loja' };
  if (out.dossier) out.dossier = { ...out.dossier, source: 'informado_pela_loja' };
  return out;
}

function mediaFor(db, vehicleId) {
  const rows = db.prepare('SELECT id, url, is_cover, order_index, kind FROM vehicle_photos WHERE vehicle_id = ? ORDER BY order_index, id').all(vehicleId);
  return { photos: rows.filter(row => row.kind === 'photo'), frames360: rows.filter(row => row.kind === 'frame360') };
}

function historyReasonsForVehicle(db, vehicleId, row) {
  const reasons = [];
  const lifecycle = row.lifecycle_status || row.status;
  if (lifecycle === 'vendido' || row.status === 'vendido') {
    reasons.push('Veículo com venda fechada registrada (histórico de DRE e comissões)');
  }
  const expCount = db.prepare('SELECT COUNT(*) AS n FROM vehicle_expenses WHERE vehicle_id = ?').get(vehicleId)?.n || 0;
  if (expCount > 0) reasons.push(`${expCount} lançamento(s) no Financeiro por veículo`);
  const leadCount = db.prepare('SELECT COUNT(*) AS n FROM leads WHERE vehicle_id = ?').get(vehicleId)?.n || 0;
  if (leadCount > 0) reasons.push(`${leadCount} contato(s)/lead(s) vinculado(s) em Contatos`);
  const contractCount = db.prepare('SELECT COUNT(*) AS n FROM contracts WHERE vehicle_id = ?').get(vehicleId)?.n || 0;
  if (contractCount > 0) reasons.push(`${contractCount} contrato(s)/termo(s) vinculado(s)`);
  const consignCount = db.prepare('SELECT COUNT(*) AS n FROM consignments WHERE vehicle_id = ?').get(vehicleId)?.n || 0;
  if (consignCount > 0) reasons.push('Registro de consignação vinculado');
  return reasons;
}

export async function handleInventoryRoutes(req, res, pathname, body) {
  const db = getDb();

  // GET /api/vehicles/export - exportação CSV completa para a equipe
  if (pathname === '/api/vehicles/export' && req.method === 'GET') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });
    const rows = db.prepare('SELECT * FROM vehicles ORDER BY created_at DESC').all().map(r => hydrate(r, { internal: true, role: auth.user.role }));
    const expenses = db.prepare('SELECT vehicle_id, amount FROM vehicle_expenses').all();
    const csv = buildInventoryCsv(rows, expenses);
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="estoque-veiculos.csv"'
    });
    res.end(csv);
    return true;
  }

  // GET /api/vehicles - lista (pública filtrada; equipe vê tudo)
  if (pathname === '/api/vehicles' && req.method === 'GET') {
    const auth = authenticate(req);
    const staff = auth.authenticated;
    const url = new URL(req.url, 'http://localhost');
    const search = url.searchParams.get('q') || '';
    const params = [];
    let query = `SELECT v.*,
      (SELECT url FROM vehicle_photos WHERE vehicle_id = v.id AND kind = 'photo' AND is_cover = 1 LIMIT 1) AS cover_photo,
      (SELECT COUNT(*) FROM vehicle_photos WHERE vehicle_id = v.id AND kind = 'photo') AS photos_count
      FROM vehicles v WHERE 1=1`;
    if (!staff) {
      query += " AND v.is_published = 1 AND v.status != 'vendido' AND COALESCE(v.lifecycle_status, v.status) IN ('disponivel', 'reservado')";
    }
    if (search) {
      if (staff) {
        query += ' AND (v.title LIKE ? OR v.version LIKE ? OR v.color LIKE ? OR v.brand LIKE ? OR v.plate LIKE ? OR v.chassis LIKE ? OR v.renavam LIKE ? OR v.internal_code LIKE ?)';
        params.push(...Array(8).fill(`%${search}%`));
      } else {
        query += ' AND (v.title LIKE ? OR v.version LIKE ? OR v.color LIKE ? OR v.brand LIKE ?)';
        params.push(...Array(4).fill(`%${search}%`));
      }
    }
    for (const [name, column] of [['category', 'category'], ['brand', 'brand']]) {
      const value = url.searchParams.get(name);
      if (value) { query += ` AND v.${column} = ?`; params.push(value); }
    }
    const statusParam = url.searchParams.get('status');
    if (statusParam) {
      query += ' AND COALESCE(v.lifecycle_status, v.status) = ?';
      params.push(statusParam);
    }
    if (staff) {
      const ownership = url.searchParams.get('ownership');
      if (ownership) { query += ' AND v.ownership_type = ?'; params.push(ownership); }
      const published = url.searchParams.get('published');
      if (published !== null && published !== '') { query += ' AND v.is_published = ?'; params.push(published === '1' || published === 'true' ? 1 : 0); }
    }
    const sort = {
      price_asc: 'v.price ASC',
      price_desc: 'v.price DESC',
      year_desc: 'v.year DESC',
      km_asc: 'v.km ASC',
      days_desc: 'COALESCE(v.entry_date, v.created_at) ASC'
    }[url.searchParams.get('sort')] || 'v.highlight DESC, v.created_at DESC';
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '100', 10) || 100, 1), 200);
    const offset = Math.max(parseInt(url.searchParams.get('offset') || '0', 10) || 0, 0);
    const rows = db.prepare(`${query} ORDER BY ${sort} LIMIT ? OFFSET ?`).all(...params, limit, offset);
    // Fotos de todos os veículos da página em uma única consulta (o front monta a galeria sem uma chamada por carro)
    const media = new Map();
    if (rows.length) {
      const wanted = staff ? "('photo', 'frame360')" : "('photo')";
      const found = db.prepare(`SELECT id, vehicle_id, url, is_cover, order_index, kind FROM vehicle_photos
        WHERE kind IN ${wanted} AND vehicle_id IN (${rows.map(() => '?').join(',')}) ORDER BY order_index, id`).all(...rows.map(row => row.id));
      for (const item of found) {
        const entry = media.get(item.vehicle_id) || { photos: [], frames360: [] };
        entry[item.kind === 'photo' ? 'photos' : 'frames360'].push({ id: item.id, url: item.url, is_cover: item.is_cover, order_index: item.order_index });
        media.set(item.vehicle_id, entry);
      }
    }
    return sendJson(res, 200, rows.map(row => ({
      ...hydrate(row, { internal: staff, role: auth.user?.role }),
      cover_photo: row.cover_photo,
      photos_count: row.photos_count,
      photos: media.get(row.id)?.photos || [],
      frames360: staff ? (media.get(row.id)?.frames360 || []) : []
    })));
  }

  // GET /api/vehicles/:idOuSlug
  const detail = pathname.match(/^\/api\/vehicles\/([\w-]+)$/);
  if (detail && req.method === 'GET') {
    const auth = authenticate(req);
    const staff = auth.authenticated;
    const key = detail[1];
    const row = /^\d+$/.test(key)
      ? db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(key))
      : db.prepare('SELECT * FROM vehicles WHERE slug = ?').get(key);
    const lifecycle = row ? (row.lifecycle_status || row.status) : '';
    // Não publicado, em preparação, devolvido, arquivado ou vendido: para o público é como se não existisse.
    if (!row || (!staff && (!row.is_published || row.status === 'vendido' || ['em_preparacao', 'devolvido', 'arquivado', 'vendido'].includes(lifecycle)))) {
      return sendJson(res, 404, { error: 'Veículo não encontrado.' });
    }
    const detailOut = { ...hydrate(row, { internal: staff, role: auth.user?.role }), ...mediaFor(db, row.id) };
    if (!staff) {
      detailOut.frames360 = [];
      const enabled = enabledModules();
      if (enabled.includes('tco')) {
        const costs = db.prepare('SELECT city_consumption, road_consumption, tank_capacity, avg_maintenance, annual_insurance FROM vehicle_costs WHERE vehicle_id = ?').get(row.id);
        if (costs) detailOut.costs = costs;
      }
    }
    return sendJson(res, 200, detailOut);
  }

  // POST /api/vehicles
  if (pathname === '/api/vehicles' && req.method === 'POST') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });
    const { error, values } = normalizeVehicleInput(body, { partial: false });
    if (error) return sendJson(res, 400, { error });

    const { id, slug, internal_code } = insertVehicle(db, values);
    audit(auth.user, 'create_vehicle', 'vehicles', id, `Criado veículo: ${values.title}`, clientIp(req, req.trustProxy));
    return sendJson(res, 201, { id, slug, internal_code, message: 'Veículo cadastrado com sucesso!' });
  }

  // POST /api/vehicles/import - importação de planilha (CSV em texto). dry_run=true só confere.
  if (pathname === '/api/vehicles/import' && req.method === 'POST') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });
    if (typeof body?.csv !== 'string' || !body.csv.trim()) return sendJson(res, 400, { error: 'Envie o conteúdo da planilha em CSV (campo csv).' });
    const parsed = parseStockFile(body.csv);
    if (parsed.fatal) return sendJson(res, 400, { error: parsed.fatal });
    const dryRun = body.dry_run === true;
    const created = [];
    if (!dryRun && parsed.errors.length) {
      return sendJson(res, 422, { error: 'Nada foi importado. Corrija as linhas com erro e envie a planilha de novo.', total_lines: parsed.total, valid: parsed.valid.length, imported: 0, rejected: parsed.errors.length, errors: parsed.errors.slice(0, 100) });
    }
    if (!dryRun && parsed.valid.length) {
      db.exec('BEGIN');
      try {
        for (const item of parsed.valid) created.push({ line: item.line, ...insertVehicle(db, item.values) });
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      audit(auth.user, 'import_stock', 'vehicles', '', { importados: created.length, rejeitados: parsed.errors.length }, clientIp(req, req.trustProxy));
    }
    return sendJson(res, dryRun ? 200 : 201, {
      dry_run: dryRun,
      total_lines: parsed.total,
      valid: parsed.valid.length,
      imported: created.length,
      rejected: parsed.errors.length,
      errors: parsed.errors.slice(0, 100),
      vehicles: vehicleUsage(db)
    });
  }

  // POST /api/vehicles/:id/transition - transição guiada de ciclo de vida
  const transitionMatch = pathname.match(/^\/api\/vehicles\/(\d+)\/transition$/);
  if (transitionMatch && req.method === 'POST') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });
    const id = parseInt(transitionMatch[1], 10);
    const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: 'Veículo não encontrado.' });

    const action = String(body?.action || '').trim().toLowerCase();
    const mapAction = {
      disponibilizar: 'disponivel',
      preparar: 'em_preparacao',
      reservar: 'reservado',
      vender: 'vendido',
      devolver: 'devolvido',
      arquivar: 'arquivado'
    };
    const nextLifecycle = mapAction[action];
    if (!nextLifecycle) return sendJson(res, 400, { error: 'Ação de transição inválida.' });

    if (nextLifecycle === 'devolvido' && existing.ownership_type === 'proprio') {
      return sendJson(res, 400, { error: 'Apenas veículos consignados ou de parceiros podem ser devolvidos ao dono/parceiro.' });
    }

    const dbStatus = DB_LEGACY_STATUS[nextLifecycle] || 'disponivel';
    const nextPublished = ['em_preparacao', 'vendido', 'devolvido', 'arquivado'].includes(nextLifecycle)
      ? 0
      : (body?.is_published !== undefined ? (body.is_published ? 1 : 0) : existing.is_published);

    let salePrice = existing.sale_price;
    let soldAt = existing.sold_at;
    let reservationJson = existing.reservation_data;
    let saleJson = existing.sale_data;
    let returnedAt = existing.returned_at;
    let returnReason = existing.return_reason || '';
    let archivedAt = existing.archived_at;
    let archiveReason = existing.archive_reason || '';

    if (nextLifecycle === 'reservado') {
      const expiresAt = String(body?.expires_at || '').trim();
      const deposit = Number(body?.deposit_amount || 0);
      if (deposit < 0 || !Number.isFinite(deposit)) return sendJson(res, 400, { error: 'Valor de sinal inválido.' });
      const prevRes = parseJson(existing.reservation_data, {}) || {};
      const hasDepositReceipt = body?.has_deposit_receipt !== undefined ? Boolean(body.has_deposit_receipt) : Boolean(prevRes.has_deposit_receipt);
      reservationJson = JSON.stringify({
        ...prevRes,
        client_name: String(body?.client_name || '').trim().slice(0, 120),
        expires_at: expiresAt.slice(0, 20),
        deposit_amount: deposit,
        has_deposit_receipt: hasDepositReceipt,
        ...(hasDepositReceipt ? { deposit_receipt_marked_at: prevRes.deposit_receipt_marked_at || new Date().toISOString() } : {})
      });
    } else if (nextLifecycle === 'vendido') {
      const finalPrice = body?.sale_price !== undefined && body?.sale_price !== '' ? Number(body.sale_price) : Number(existing.price);
      if (!Number.isFinite(finalPrice) || finalPrice <= 0) return sendJson(res, 400, { error: 'Informe um valor final de venda maior que zero.' });
      salePrice = finalPrice;
      soldAt = String(body?.sold_at || '').trim() || new Date().toISOString();
      saleJson = JSON.stringify({
        buyer_name: String(body?.buyer_name || '').trim().slice(0, 120),
        seller_name: String(body?.seller_name || '').trim().slice(0, 120),
        payment_method: String(body?.payment_method || '').trim().slice(0, 60)
      });
    } else if (nextLifecycle === 'devolvido') {
      const reason = String(body?.reason || '').trim();
      if (reason.length < 3) return sendJson(res, 400, { error: 'Informe o motivo da devolução.' });
      returnedAt = String(body?.returned_at || '').trim() || new Date().toISOString();
      returnReason = reason.slice(0, 300);
      db.prepare("UPDATE consignments SET status = 'devolvido', updated_at = CURRENT_TIMESTAMP WHERE vehicle_id = ?").run(id);
    } else if (nextLifecycle === 'arquivado') {
      const reason = String(body?.reason || '').trim();
      if (reason.length < 3) return sendJson(res, 400, { error: 'Informe o motivo do arquivamento.' });
      archivedAt = new Date().toISOString();
      archiveReason = reason.slice(0, 300);
    }

    db.prepare(`
      UPDATE vehicles
      SET status = ?,
          lifecycle_status = ?,
          is_published = ?,
          sale_price = ?,
          sold_at = ?,
          reservation_data = ?,
          sale_data = ?,
          returned_at = ?,
          return_reason = ?,
          archived_at = ?,
          archive_reason = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(dbStatus, nextLifecycle, nextPublished, salePrice, soldAt, reservationJson, saleJson, returnedAt, returnReason, archivedAt, archiveReason, id);

    audit(auth.user, 'transition_vehicle', 'vehicles', id, { lifecycle_status: nextLifecycle }, clientIp(req, req.trustProxy));
    return sendJson(res, 200, { message: 'Status do veículo atualizado com sucesso.', lifecycle_status: nextLifecycle });
  }

  const idMatch = pathname.match(/^\/api\/vehicles\/(\d+)$/);

  // PUT /api/vehicles/:id
  if (idMatch && req.method === 'PUT') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });
    const id = parseInt(idMatch[1], 10);
    const existing = db.prepare('SELECT id, title, version, year FROM vehicles WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: 'Veículo não encontrado.' });
    const { error, values } = normalizeVehicleInput(body, { partial: true });
    if (error) return sendJson(res, 400, { error });
    if (values.title || values.version || values.year) {
      const next = { ...existing, ...values };
      values.slug = `${slugify([next.title, next.version, String(next.year || '').slice(0, 4)].filter(Boolean).join(' '))}-${id}`;
    }
    // Venda: guarda o preço efetivamente vendido e a data (usados no financeiro, comissões e consignação)
    const previous = db.prepare('SELECT status, lifecycle_status, price, created_at, days_in_stock FROM vehicles WHERE id = ?').get(id);
    if (values.days_in_stock !== undefined && values.entry_date === undefined) {
      values.days_in_stock = Math.max(0, Number(values.days_in_stock) - (effectiveDaysInStock({ ...previous, days_in_stock: 0 }) ?? 0));
    }
    if ((values.lifecycle_status === 'vendido' || values.status === 'vendido') && previous.status !== 'vendido') {
      const informed = body && body.sale_price !== undefined && body.sale_price !== '' ? Number(body.sale_price) : null;
      if (informed !== null && (!Number.isFinite(informed) || informed <= 0)) return sendJson(res, 400, { error: 'Informe um preço de venda maior que zero.' });
      values.sale_price = informed ?? Number(values.price ?? previous.price);
      values.sold_at = new Date().toISOString();
    } else if (values.status && values.status !== 'vendido' && previous.status === 'vendido') {
      values.sale_price = null;
      values.sold_at = null;
    }
    const columns = Object.keys(values);
    if (columns.length) {
      db.prepare(`UPDATE vehicles SET ${columns.map(column => `${column} = ?`).join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(...columns.map(column => values[column]), id);
    }
    audit(auth.user, 'update_vehicle', 'vehicles', id, { campos: columns }, clientIp(req, req.trustProxy));
    // Queda de preço: avisa os clientes que pediram esse valor (em segundo plano, sem atrasar a resposta).
    if (values.price !== undefined && Number(values.price) < Number(previous.price)) {
      notifyPriceDrop(id, Number(previous.price), Number(values.price)).catch(() => {});
    }
    return sendJson(res, 200, { message: 'Veículo atualizado com sucesso!' });
  }

  // DELETE /api/vehicles/:id (bloqueia exclusão definitiva se houver histórico financeiro/lead/contrato/venda)
  if (idMatch && req.method === 'DELETE') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });
    const roleCheck = checkRole(auth.user, ['proprietario', 'gerente']);
    if (!roleCheck.allowed) return sendJson(res, roleCheck.status, { error: roleCheck.error });
    const id = parseInt(idMatch[1], 10);
    const row = db.prepare('SELECT id, status, lifecycle_status FROM vehicles WHERE id = ?').get(id);
    if (!row) return sendJson(res, 404, { error: 'Veículo não encontrado.' });

    const reasons = historyReasonsForVehicle(db, id, row);
    if (reasons.length) {
      return sendJson(res, 409, {
        error: 'Exclusão definitiva bloqueada: este veículo possui histórico vinculado. Utilize "Arquivar / Inativar".',
        reasons
      });
    }

    const files = db.prepare('SELECT storage_key FROM vehicle_photos WHERE vehicle_id = ? AND storage_key IS NOT NULL').all(id);
    const deleted = db.prepare('DELETE FROM vehicles WHERE id = ?').run(id);
    if (deleted.changes === 0) return sendJson(res, 404, { error: 'Veículo não encontrado.' });
    const { storage } = await import('../services/storage.js');
    for (const file of files) storage.delete(file.storage_key);
    audit(auth.user, 'delete_vehicle', 'vehicles', id, '', clientIp(req, req.trustProxy));
    return sendJson(res, 200, { message: 'Veículo removido com sucesso.' });
  }

  // POST /api/vehicles/:id/photos - lista por URL (legado). Não apaga arquivos enviados pelo upload.
  const photosMatch = pathname.match(/^\/api\/vehicles\/(\d+)\/photos$/);
  if (photosMatch && req.method === 'POST') {
    const auth = authenticate(req);
    if (!auth.authenticated) return sendJson(res, auth.status, { error: auth.error });
    const vehicleId = parseInt(photosMatch[1], 10);
    if (!db.prepare('SELECT id FROM vehicles WHERE id = ?').get(vehicleId)) return sendJson(res, 404, { error: 'Veículo não encontrado.' });
    const { photos } = body || {};
    if (!Array.isArray(photos)) return sendJson(res, 400, { error: 'Formato inválido. Esperado array de fotos.' });
    const uploaded = db.prepare("SELECT COUNT(*) AS n FROM vehicle_photos WHERE vehicle_id = ? AND kind = 'photo' AND storage_key IS NOT NULL").get(vehicleId).n;
    if (photos.length + uploaded > 20) return sendJson(res, 400, { error: 'Limite excedido: Máximo de 20 fotos permitidas por veículo.' });
    if (photos.some(photo => typeof photo?.url !== 'string' || !/^(https:\/\/|\/(?!\/))/.test(photo.url) || photo.url.length > 500)) {
      return sendJson(res, 400, { error: 'Cada foto precisa de uma url https ou caminho local válido.' });
    }
    db.prepare("DELETE FROM vehicle_photos WHERE vehicle_id = ? AND kind = 'photo' AND storage_key IS NULL").run(vehicleId);
    const insert = db.prepare('INSERT INTO vehicle_photos (vehicle_id, url, is_cover, order_index) VALUES (?, ?, ?, ?)');
    photos.forEach((photo, index) => insert.run(vehicleId, photo.url, photo.is_cover ? 1 : 0, photo.order_index ?? index));
    return sendJson(res, 200, { message: 'Fotos atualizadas com sucesso!', total: photos.length });
  }

  return false;
}

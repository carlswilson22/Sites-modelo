/**
 * server/src/routes/storeProfileRoutes.js
 * Rotas autenticadas da aba "Loja" (perfil, mídia e leitura de plano/mensalidade).
 * Nenhuma rota pública é exposta neste módulo.
 */
import crypto from 'node:crypto';
import { getDb } from '../database/db.js';
import { audit, sendJson } from './util.js';
import { clientIp } from '../security/http.js';
import { detectImage, storage } from '../services/storage.js';
import {
  MAX_GALLERY_MEDIA,
  MAX_STORE_MEDIA_BYTES,
  REGISTRATION_FIELDS,
  calculateBillingSummary,
  createProviderInvoice,
  ensureStoreRows,
  getStoreProfile,
  isSvgPayload,
  persistProfileUpdate,
  updateProviderInvoice,
  upsertProviderBilling,
  validateInvoicePayload,
  validateMediaAlt,
  validateProfilePayload,
  validateProviderBillingPayload
} from '../services/storeProfileService.js';

const SINGLETON_SLOTS = new Set(['logo', 'favicon', 'cover']);
const ALL_SLOTS = new Set(['logo', 'favicon', 'cover', 'gallery']);

export async function handleStoreProfileRoutes(req, res, pathname, body) {
  const db = getDb();

  if (pathname === '/api/store/profile' && req.method === 'GET') {
    return sendJson(res, 200, getStoreProfile(db));
  }

  if (pathname === '/api/store/profile' && req.method === 'PUT') {
    if (!body || typeof body !== 'object' || !Number.isInteger(body.version) || body.version < 1) {
      return sendJson(res, 400, { error: 'Informe a versão atual do perfil da loja para salvar.' });
    }
    const current = getStoreProfile(db);
    const { errors, data } = validateProfilePayload(body);
    if (errors.length) return sendJson(res, 400, { error: errors.join(' '), errors });

    if (req.authUser.role !== 'proprietario') {
      const touchedRegistration = REGISTRATION_FIELDS.filter(
        field => data[field] !== undefined && data[field] !== current[field]
      );
      if (touchedRegistration.length > 0) {
        return sendJson(res, 403, { error: 'Acesso negado: apenas o proprietário pode alterar dados cadastrais da loja.' });
      }
    }

    const result = persistProfileUpdate(db, current, data, req.authUser);
    if (result.conflict) {
      return sendJson(res, 409, {
        error: 'Conflito de edição: os dados da loja foram atualizados por outro usuário. Recarregue antes de salvar.',
        profile: getStoreProfile(db)
      });
    }

    audit(
      req.authUser,
      'LOJA_PERFIL_ATUALIZADO',
      'store_profile',
      '1',
      { campos: result.changed },
      clientIp(req, req.trustProxy)
    );
    return sendJson(res, 200, { message: 'Dados da loja salvos.', profile: result.profile });
  }

  if (pathname === '/api/store/media' && req.method === 'POST') {
    ensureStoreRows(db);
    const slot = String(body?.slot || '');
    if (!ALL_SLOTS.has(slot)) {
      return sendJson(res, 400, { error: 'Slot de imagem inválido. Use logo, favicon, cover ou gallery.' });
    }
    if (typeof body?.data !== 'string' || !body.data.trim()) {
      return sendJson(res, 400, { error: 'Envie a imagem em base64 no campo data.' });
    }
    const altCheck = validateMediaAlt(body?.alt_text);
    if (!altCheck.ok) {
      return sendJson(res, 400, { error: 'Texto alternativo deve ser texto simples de até 160 caracteres.' });
    }

    const rawBase64 = body.data.trim().replace(/^data:[^,]+,/, '');
    const buffer = Buffer.from(rawBase64, 'base64');
    if (!buffer.length) {
      return sendJson(res, 400, { error: 'Arquivo de imagem vazio ou inválido.' });
    }
    if (buffer.length > MAX_STORE_MEDIA_BYTES) {
      return sendJson(res, 413, { error: 'Imagem acima do limite permitido (8 MB).' });
    }
    if (isSvgPayload(buffer, body.data)) {
      return sendJson(res, 400, { error: 'Formato SVG não é permitido. Envie WebP, PNG ou JPEG.' });
    }
    const image = detectImage(buffer);
    if (!image) {
      return sendJson(res, 400, { error: 'Formato de imagem inválido ou adulterado. Envie apenas WebP, PNG ou JPEG.' });
    }

    if (slot === 'gallery') {
      const count = db.prepare("SELECT COUNT(*) AS n FROM store_media WHERE slot = 'gallery'").get().n;
      if (count >= MAX_GALLERY_MEDIA) {
        return sendJson(res, 400, { error: `Limite de ${MAX_GALLERY_MEDIA} imagens na galeria da loja atingido.` });
      }
    }

    const storageKey = `store/${crypto.randomUUID()}.${image.ext}`;
    storage.put(storageKey, buffer);

    let replacedStorageKey = null;
    let createdRow;
    try {
      db.exec('BEGIN');
      if (SINGLETON_SLOTS.has(slot)) {
        const existing = db.prepare('SELECT id, storage_key FROM store_media WHERE slot = ?').get(slot);
        if (existing) {
          replacedStorageKey = existing.storage_key;
          db.prepare('DELETE FROM store_media WHERE id = ?').run(existing.id);
        }
      }
      const nextOrder = slot === 'gallery'
        ? (db.prepare("SELECT COALESCE(MAX(order_index), -1) + 1 AS next FROM store_media WHERE slot = 'gallery'").get().next)
        : 0;
      const inserted = db.prepare(`
        INSERT INTO store_media (slot, storage_key, url, content_type, file_size, alt_text, order_index)
        VALUES (?, ?, '', ?, ?, ?, ?)
      `).run(slot, storageKey, image.type, buffer.length, altCheck.value, nextOrder);
      const mediaId = Number(inserted.lastInsertRowid);
      const url = `/api/store/media/${mediaId}`;
      db.prepare('UPDATE store_media SET url = ? WHERE id = ?').run(url, mediaId);
      createdRow = db.prepare(
        'SELECT id, slot, url, content_type, file_size, alt_text, order_index, created_at FROM store_media WHERE id = ?'
      ).get(mediaId);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      storage.delete(storageKey);
      throw error;
    }

    if (replacedStorageKey) {
      storage.delete(replacedStorageKey);
    }

    audit(
      req.authUser,
      'LOJA_MIDIA_ENVIADA',
      'store_media',
      String(createdRow.id),
      { slot, substituida: Boolean(replacedStorageKey) },
      clientIp(req, req.trustProxy)
    );
    return sendJson(res, 201, { media: createdRow });
  }

  const mediaMatch = pathname.match(/^\/api\/store\/media\/(\d+)$/);
  if (mediaMatch) {
    const mediaId = Number(mediaMatch[1]);
    const row = db.prepare('SELECT * FROM store_media WHERE id = ?').get(mediaId);
    if (!row) return sendJson(res, 404, { error: 'Imagem da loja não encontrada.' });

    if (req.method === 'GET') {
      const buffer = storage.get(row.storage_key);
      if (!buffer) return sendJson(res, 404, { error: 'Arquivo de imagem não encontrado.' });
      const detected = detectImage(buffer);
      if (!detected) return sendJson(res, 404, { error: 'Arquivo de imagem inválido.' });
      res.writeHead(200, {
        'Content-Type': detected.type,
        'Content-Length': buffer.length,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(buffer);
      return true;
    }

    if (req.method === 'PATCH') {
      const changed = [];
      if (body?.alt_text !== undefined) {
        const altCheck = validateMediaAlt(body.alt_text);
        if (!altCheck.ok) {
          return sendJson(res, 400, { error: 'Texto alternativo deve ser texto simples de até 160 caracteres.' });
        }
        db.prepare('UPDATE store_media SET alt_text = ? WHERE id = ?').run(altCheck.value, mediaId);
        changed.push('alt_text');
      }
      if (body?.order_index !== undefined) {
        if (!Number.isInteger(body.order_index) || body.order_index < 0) {
          return sendJson(res, 400, { error: 'order_index deve ser um inteiro maior ou igual a zero.' });
        }
        db.prepare('UPDATE store_media SET order_index = ? WHERE id = ?').run(body.order_index, mediaId);
        changed.push('order_index');
      }
      const updated = db.prepare(
        'SELECT id, slot, url, content_type, file_size, alt_text, order_index, created_at FROM store_media WHERE id = ?'
      ).get(mediaId);
      if (changed.length) {
        audit(
          req.authUser,
          'LOJA_MIDIA_ATUALIZADA',
          'store_media',
          String(mediaId),
          { slot: row.slot, campos: changed },
          clientIp(req, req.trustProxy)
        );
      }
      return sendJson(res, 200, { media: updated });
    }

    if (req.method === 'DELETE') {
      db.prepare('DELETE FROM store_media WHERE id = ?').run(mediaId);
      storage.delete(row.storage_key);
      audit(
        req.authUser,
        'LOJA_MIDIA_REMOVIDA',
        'store_media',
        String(mediaId),
        { slot: row.slot },
        clientIp(req, req.trustProxy)
      );
      return sendJson(res, 200, { message: 'Imagem removida.' });
    }
  }

  if (pathname === '/api/store/billing' && req.method === 'GET') {
    if (req.authUser?.role !== 'proprietario') {
      return sendJson(res, 403, { error: 'Acesso negado: somente o proprietário pode visualizar plano e mensalidade.' });
    }
    return sendJson(res, 200, calculateBillingSummary(db));
  }

  if (pathname === '/api/provider/store/billing' && req.method === 'PUT') {
    const { errors, data } = validateProviderBillingPayload(body);
    if (errors.length) return sendJson(res, 400, { error: errors.join(' '), errors });
    const summary = upsertProviderBilling(db, data, clientIp(req, req.trustProxy));
    return sendJson(res, 200, { message: 'Cobrança da loja atualizada.', billing: summary });
  }

  if (pathname === '/api/provider/store/invoices' && req.method === 'POST') {
    const { errors, data } = validateInvoicePayload(body, { partial: false });
    if (errors.length) return sendJson(res, 400, { error: errors.join(' '), errors });
    const invoice = createProviderInvoice(db, data, clientIp(req, req.trustProxy));
    return sendJson(res, 201, { message: 'Fatura registrada.', invoice });
  }

  const invoiceMatch = pathname.match(/^\/api\/provider\/store\/invoices\/(\d+)$/);
  if (invoiceMatch && req.method === 'PATCH') {
    const { errors, data } = validateInvoicePayload(body, { partial: true });
    if (errors.length) return sendJson(res, 400, { error: errors.join(' '), errors });
    const updated = updateProviderInvoice(db, Number(invoiceMatch[1]), data, clientIp(req, req.trustProxy));
    if (!updated) return sendJson(res, 404, { error: 'Fatura não encontrada.' });
    return sendJson(res, 200, { message: 'Fatura atualizada.', invoice: updated });
  }

  return false;
}

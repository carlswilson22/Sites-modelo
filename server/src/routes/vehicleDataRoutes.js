/**
 * server/src/routes/vehicleDataRoutes.js
 * Consulta por placa (Etapa 2) e tabela FIPE manual da loja.
 * Acesso, perfis e módulos são aplicados antes, pela política central (policy.js).
 */
import { authenticate } from '../middlewares/authMiddleware.js';
import { clientIp } from '../security/http.js';
import { audit, sendJson } from './util.js';
import { lookupVehicleByPlate } from '../services/vehicleData.js';
import { inspectVehiclePhotos } from '../services/photoInspection.js';
import { checkUsage, PAUSED_MESSAGE, recordUsage } from '../services/usage.js';
import { deleteFipeReference, listFipeReferences, saveFipeReference } from '../services/fipeAdapter.js';

const STATUS_HTTP = { ok: 200, nao_configurado: 200, nao_encontrado: 200, pausado: 429, erro: 502, invalida: 400 };

export async function handleVehicleDataRoutes(req, res, pathname, body) {
  const url = new URL(req.url, 'http://localhost');

  if (pathname === '/api/vehicles/lookup' && req.method === 'GET') {
    const { user } = authenticate(req);
    const result = await lookupVehicleByPlate(url.searchParams.get('plate'), { userId: user?.id ?? null, requestId: req.requestId });
    // Registro de quem consultou cada placa, inclusive pelo cache (contrato, Anexo III).
    if (['ok', 'nao_encontrado'].includes(result.status)) {
      audit(user, 'CONSULTA_PLACA', 'vehicle_lookups', result.plate, { status: result.status, cache: Boolean(result.cached) }, clientIp(req, req.trustProxy));
    }
    return sendJson(res, STATUS_HTTP[result.status] || 200, result), true;
  }

  // Scanner de avarias: cada foto analisada conta como uma geração na franquia de IA (contrato, item 3.3).
  if (pathname === '/api/ai/photo-inspection' && req.method === 'POST') {
    const { user } = authenticate(req);
    const photos = Array.isArray(body?.photos) ? body.photos : [];
    const usage = checkUsage('ai');
    if (!usage.allowed || (usage.remainingBeforePause != null && usage.remainingBeforePause < photos.length)) {
      return sendJson(res, 429, { status: 'pausado', error: PAUSED_MESSAGE('ai') }), true;
    }
    const result = await inspectVehiclePhotos({ photos, vehicle: body?.vehicle || {}, requestId: req.requestId });
    if (result.status === 'ok') {
      recordUsage('ai', result.photos, user?.id ?? null);
      audit(user, 'SCANNER_AVARIAS', 'vehicles', body?.vehicle?.id ?? '', { fotos: result.photos, avarias: result.findings.length, condicao: result.overallCondition }, clientIp(req, req.trustProxy));
    }
    const http = { ok: 200, nao_configurado: 503, invalida: 400, erro: 502 }[result.status] || 200;
    return sendJson(res, http, result), true;
  }

  if (pathname === '/api/fipe/references' && req.method === 'GET') {
    return sendJson(res, 200, { references: listFipeReferences({ brand: url.searchParams.get('brand'), year: url.searchParams.get('year') }) }), true;
  }

  if (pathname === '/api/fipe/references' && req.method === 'POST') {
    const { user } = authenticate(req);
    const result = saveFipeReference(body || {}, user?.id ?? null);
    if (result.errors) return sendJson(res, 400, { error: result.errors.join(' '), errors: result.errors }), true;
    const ref = result.reference;
    audit(user, result.created ? 'fipe_reference_created' : 'fipe_reference_updated', 'fipe_reference', ref.id,
      { brand: ref.brand, model: ref.model, yearModel: ref.yearModel, value: ref.value, referenceMonth: ref.referenceMonth }, clientIp(req, req.trustProxy));
    return sendJson(res, result.created ? 201 : 200, { reference: ref }), true;
  }

  const deleteMatch = pathname.match(/^\/api\/fipe\/references\/(\d+)$/);
  if (deleteMatch && req.method === 'DELETE') {
    const { user } = authenticate(req);
    const id = parseInt(deleteMatch[1], 10);
    if (!deleteFipeReference(id)) return sendJson(res, 404, { error: 'Referência FIPE não encontrada.' }), true;
    audit(user, 'fipe_reference_deleted', 'fipe_reference', id, {}, clientIp(req, req.trustProxy));
    return sendJson(res, 200, { message: 'Referência FIPE removida.' }), true;
  }

  return false;
}

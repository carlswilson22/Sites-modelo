/**
 * server/src/services/vehicleData.js
 * Consulta de veículo por placa (VehicleDataProvider). Decisão de 04/12/2026: fonte oficial (Senatran/Detran,
 * via "Consulta Online Senatran" do Serpro). A FIPE NÃO vem do fornecedor: sai da tabela manual da loja.
 *
 * Regras:
 *  - Sem fornecedor ativo, responde `nao_configurado` e a loja preenche à mão. Nunca finge sucesso.
 *  - Cache por placa em vehicle_lookups, válido por 30 dias.
 *  - Cada consulta real ao fornecedor registra consumo (usage_events, tipo `plate_queries`, franquia `plate_queries_month`).
 *  - Só campos do VEÍCULO são guardados e devolvidos. Dados do proprietário são descartados (LGPD).
 */
import { getDb } from '../database/db.js';
import { logger } from '../logger.js';
import { checkUsage, PAUSED_MESSAGE, recordUsage } from './usage.js';
import { findFipeReference } from './fipeAdapter.js';

export const CACHE_DAYS = 30;
export const USAGE_KIND = 'plate_queries';

export const normalizePlate = value => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const isValidPlate = value => /^[A-Z]{3}(?:\d{4}|\d[A-Z]\d{2})$/.test(normalizePlate(value));

// Lista fechada do que pode sair do fornecedor. Qualquer outro campo (nome, CPF, endereço do dono...) é descartado.
const VEHICLE_FIELDS = ['brand', 'model', 'version', 'yearManufacture', 'yearModel', 'color', 'fuel', 'city', 'uf', 'chassisEnd', 'category', 'situation'];
const HISTORY_FIELDS = ['theft', 'restrictions', 'recall'];

export function sanitizeVehicle(raw = {}) {
  const out = {};
  for (const key of VEHICLE_FIELDS) {
    const value = raw[key];
    if (value === undefined || value === null || value === '') continue;
    out[key] = ['yearManufacture', 'yearModel'].includes(key) ? parseInt(value, 10) : String(value).slice(0, 120);
  }
  if (raw.history && typeof raw.history === 'object') {
    const history = {};
    for (const key of HISTORY_FIELDS) {
      if (key === 'restrictions' && Array.isArray(raw.history.restrictions)) history.restrictions = raw.history.restrictions.slice(0, 20).map(item => String(item).slice(0, 200));
      else if (typeof raw.history[key] === 'boolean') history[key] = raw.history[key];
    }
    if (Object.keys(history).length) out.history = history;
  }
  return out;
}

/**
 * Fornecedor oficial: Consulta Online Senatran (Serpro).
 * O contrato técnico da API só é entregue após a autorização da Senatran (TAAD) e a contratação no Serpro,
 * por isso a chamada HTTP ainda não está implementada: o fornecedor responde `nao_configurado` até lá.
 */
export const senatranProvider = {
  name: 'senatran',
  isConfigured: () => false,
  pendingReason: 'Consulta oficial (Senatran/Serpro) aguardando autorização (TAAD) e contrato. Preencha os dados manualmente.',
  async lookupByPlate() {
    throw Object.assign(new Error('Integração Senatran ainda não implementada.'), { code: 'nao_configurado' });
  }
};

const PROVIDERS = { senatran: senatranProvider };
let override = null;

/** Só para testes: injeta um fornecedor falso. Passe null para voltar ao configurado no ambiente. */
export function setVehicleDataProvider(provider) { override = provider; }

export function currentProvider(env = process.env) {
  if (override) return override;
  return PROVIDERS[String(env.VEHICLE_API_PROVIDER || '').toLowerCase()] || null;
}

function withFipe(vehicle) {
  const ref = findFipeReference({ brand: vehicle.brand, model: [vehicle.model, vehicle.version].filter(Boolean).join(' '), year: vehicle.yearModel })
    || findFipeReference({ brand: vehicle.brand, model: vehicle.model, year: vehicle.yearModel });
  return ref
    ? { code: ref.fipeCode, value: ref.value, referenceMonth: ref.referenceMonth, referenceLabel: ref.referenceLabel, source: 'manual', stale: ref.stale, referenceId: ref.id }
    : null;
}

/**
 * Retorna { status: 'ok' | 'nao_configurado' | 'nao_encontrado' | 'pausado' | 'erro' | 'invalida', ... }.
 * Em 'ok': { plate, vehicle, fipe, provider, fetchedAt, cached }.
 */
export async function lookupVehicleByPlate(plateInput, { userId = null, requestId = null, now = new Date(), timeoutMs = 8000 } = {}) {
  const plate = normalizePlate(plateInput);
  if (!isValidPlate(plate)) return { status: 'invalida', message: 'Placa inválida. Use o padrão antigo (ABC1234) ou Mercosul (ABC1D23).' };

  const db = getDb();
  const cached = db.prepare('SELECT * FROM vehicle_lookups WHERE plate = ?').get(plate);
  if (cached && now - new Date(cached.fetched_at) < CACHE_DAYS * 86400000) {
    const vehicle = JSON.parse(cached.data);
    return { status: 'ok', plate, vehicle, fipe: withFipe(vehicle), provider: cached.provider, fetchedAt: cached.fetched_at, cached: true };
  }

  const provider = currentProvider();
  if (!provider || !provider.isConfigured()) {
    return { status: 'nao_configurado', plate, fipe: null, message: provider?.pendingReason || 'Consulta por placa não ativada nesta instalação. Preencha os dados manualmente.' };
  }

  // Teto mensal de excedente atingido: não chama o fornecedor pago (contrato, item 3.4). O cache continua valendo.
  if (!checkUsage(USAGE_KIND, now).allowed) return { status: 'pausado', plate, fipe: null, message: PAUSED_MESSAGE(USAGE_KIND) };

  const started = Date.now();
  let raw;
  try {
    raw = await Promise.race([
      provider.lookupByPlate(plate),
      new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('Tempo esgotado.'), { code: 'timeout' })), timeoutMs))
    ]);
  } catch (error) {
    logger.warn('integration_call', { integration: 'vehicle_data', provider: provider.name, request_id: requestId, ok: false, error: error.code || 'erro', duration_ms: Date.now() - started });
    if (error.code === 'nao_configurado') return { status: 'nao_configurado', plate, fipe: null, message: provider.pendingReason };
    return { status: 'erro', plate, fipe: null, message: 'A consulta por placa falhou. Tente de novo ou preencha manualmente.' };
  }
  logger.info('integration_call', { integration: 'vehicle_data', provider: provider.name, request_id: requestId, ok: Boolean(raw), duration_ms: Date.now() - started });
  // A consulta ao fornecedor foi feita (mesmo sem resultado): conta na franquia.
  recordUsage(USAGE_KIND, 1, userId, now);

  if (!raw) return { status: 'nao_encontrado', plate, fipe: null, message: 'Placa não encontrada na base. Preencha os dados manualmente.' };
  const vehicle = sanitizeVehicle(raw);
  const fetchedAt = now.toISOString();
  db.prepare(`INSERT INTO vehicle_lookups (plate, provider, data, fetched_at, created_by) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(plate) DO UPDATE SET provider = excluded.provider, data = excluded.data, fetched_at = excluded.fetched_at, created_by = excluded.created_by`)
    .run(plate, provider.name, JSON.stringify(vehicle), fetchedAt, userId);
  return { status: 'ok', plate, vehicle, fipe: withFipe(vehicle), provider: provider.name, fetchedAt, cached: false };
}

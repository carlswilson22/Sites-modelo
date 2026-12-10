/**
 * server/src/services/photoInspection.js
 * Scanner de avarias: analisa fotos do veículo com IA de visão (Gemini, Google; contrato item 6.4) e devolve
 * as avarias VISÍVEIS (amassados, riscos, pintura, ferrugem, vidros, faróis, rodas...), com local, gravidade,
 * confiança e a área marcada na foto. É apoio à avaliação: não substitui vistoria cautelar nem laudo.
 *
 * Regras:
 *  - Sem GEMINI_API_KEY, responde `nao_configurado` (nunca inventa resultado).
 *  - Envia só as fotos e dados do veículo; nada de dados do cliente. Modalidade paga do Gemini (sem treino).
 *  - Resposta validada e normalizada aqui: o que vier fora do formato é descartado.
 */
import { logger } from '../logger.js';

export const MAX_PHOTOS = 8;
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const MIME = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

export const CATEGORIES = ['amassado', 'risco', 'pintura', 'ferrugem', 'vidro', 'farol_lanterna', 'pneu_roda', 'para_choque', 'interior', 'outro'];
export const SEVERITIES = ['leve', 'moderada', 'grave'];
export const CONDITIONS = ['sem_avarias_visiveis', 'avarias_leves', 'avarias_moderadas', 'avarias_graves', 'inconclusivo'];

export const DISCLAIMER = 'Análise automática por IA a partir das fotos: aponta avarias visíveis para apoiar a avaliação. Pode errar com reflexos, sujeira ou ângulo. Não substitui vistoria cautelar, laudo técnico nem a inspeção presencial.';

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    vehicleVisible: { type: 'BOOLEAN' },
    overallCondition: { type: 'STRING', enum: CONDITIONS },
    summary: { type: 'STRING' },
    findings: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          photo: { type: 'INTEGER' },
          category: { type: 'STRING', enum: CATEGORIES },
          location: { type: 'STRING' },
          severity: { type: 'STRING', enum: SEVERITIES },
          confidence: { type: 'NUMBER' },
          description: { type: 'STRING' },
          repair: { type: 'STRING' },
          box_2d: { type: 'ARRAY', items: { type: 'INTEGER' } }
        },
        required: ['photo', 'category', 'location', 'severity', 'confidence', 'description']
      }
    },
    photoQuality: {
      type: 'ARRAY',
      items: { type: 'OBJECT', properties: { photo: { type: 'INTEGER' }, usable: { type: 'BOOLEAN' }, note: { type: 'STRING' } }, required: ['photo', 'usable'] }
    }
  },
  required: ['vehicleVisible', 'overallCondition', 'summary', 'findings']
};

export function buildPrompt(vehicle = {}, count = 1) {
  const facts = [vehicle.title, vehicle.version, vehicle.year, vehicle.color].filter(Boolean).map(value => String(value).slice(0, 80)).join(' · ');
  return [
    'Você é um avaliador de veículos usados de uma revenda. Analise as fotos e liste SOMENTE avarias claramente visíveis na lataria, pintura, vidros, faróis/lanternas, para-choques, rodas/pneus ou interior.',
    `As fotos estão numeradas de 1 a ${count}, na ordem enviada.${facts ? ` Veículo informado pela loja: ${facts}.` : ''}`,
    'Regras: não invente nem suponha danos fora do que aparece; reflexos, sombras, poeira, sujeira e gotas NÃO são avarias. Diferença de tonalidade entre peças pode indicar repintura (categoria "pintura").',
    'Para cada avaria, diga a foto, a categoria, o local no carro (ex.: porta dianteira direita), a gravidade (leve: polimento ou retoque; moderada: funilaria/pintura de uma peça; grave: estrutural, várias peças ou troca), a confiança de 0 a 1, uma descrição curta e o reparo provável.',
    'Quando possível, marque a área em box_2d = [ymin, xmin, ymax, xmax], normalizado de 0 a 1000 na foto.',
    'Se não houver carro visível ou a foto não permitir avaliar, use vehicleVisible=false ou overallCondition="inconclusivo" e explique em photoQuality.',
    'Não estime preço nem valor de mercado. Ignore placas e pessoas. Responda em português do Brasil.'
  ].join('\n');
}

/** Valida as fotos enviadas pelo painel. Retorna { error } ou { images: [{ mime, data }] }. */
export function parsePhotos(photos) {
  if (!Array.isArray(photos) || !photos.length) return { error: 'Envie ao menos uma foto do veículo.' };
  if (photos.length > MAX_PHOTOS) return { error: `Envie no máximo ${MAX_PHOTOS} fotos por análise.` };
  const images = [];
  for (const [index, photo] of photos.entries()) {
    const match = MIME.exec(String(photo || ''));
    if (!match) return { error: `A foto ${index + 1} precisa ser JPEG, PNG ou WebP.` };
    if (Math.floor(match[2].length * 3 / 4) > MAX_PHOTO_BYTES) return { error: `A foto ${index + 1} passa de 3 MB.` };
    images.push({ mime: match[1], data: match[2] });
  }
  return { images };
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const text = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Normaliza a resposta da IA: só o formato esperado, índices de foto válidos e box dentro da imagem. */
export function normalizeResult(raw, count) {
  const findings = (Array.isArray(raw?.findings) ? raw.findings : [])
    .map(item => {
      const photo = parseInt(item?.photo, 10);
      if (!Number.isInteger(photo) || photo < 1 || photo > count) return null;
      if (!CATEGORIES.includes(item.category) || !SEVERITIES.includes(item.severity)) return null;
      const box = Array.isArray(item.box_2d) && item.box_2d.length === 4 && item.box_2d.every(Number.isFinite)
        ? item.box_2d.map(value => clamp(Math.round(value), 0, 1000)) : null;
      const validBox = box && box[2] > box[0] && box[3] > box[1] ? box : null;
      return {
        photo,
        category: item.category,
        location: text(item.location, 80) || 'Local não informado',
        severity: item.severity,
        confidence: Math.round(clamp(Number(item.confidence) || 0, 0, 1) * 100) / 100,
        description: text(item.description, 300),
        repair: text(item.repair, 160),
        box: validBox
      };
    })
    .filter(Boolean)
    .slice(0, 40);
  const photoQuality = (Array.isArray(raw?.photoQuality) ? raw.photoQuality : [])
    .map(item => ({ photo: parseInt(item?.photo, 10), usable: item?.usable !== false, note: text(item?.note, 160) }))
    .filter(item => Number.isInteger(item.photo) && item.photo >= 1 && item.photo <= count);
  const condition = CONDITIONS.includes(raw?.overallCondition) ? raw.overallCondition : 'inconclusivo';
  return {
    vehicleVisible: raw?.vehicleVisible !== false,
    overallCondition: raw?.vehicleVisible === false ? 'inconclusivo' : condition,
    summary: text(raw?.summary, 600),
    findings,
    photoQuality
  };
}

async function geminiClient({ images, prompt, timeoutMs }) {
  const model = process.env.GEMINI_VISION_MODEL || 'gemini-3.8-flash';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }, ...images.map(image => ({ inline_data: { mime_type: image.mime, data: image.data } }))] }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA }
      })
    });
    if (!response.ok) throw Object.assign(new Error(`Gemini respondeu ${response.status}`), { code: `http_${response.status}` });
    const payload = await response.json();
    const content = payload?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
    return { raw: JSON.parse(content), model };
  } finally {
    clearTimeout(timer);
  }
}

let client = geminiClient;
/** Só para testes: troca o cliente da IA. Passe null para voltar ao Gemini. */
export function setPhotoInspectionClient(fn) { client = fn || geminiClient; }

/** Retorna { status: 'ok' | 'nao_configurado' | 'invalida' | 'erro', ... }. */
export async function inspectVehiclePhotos({ photos, vehicle = {}, requestId = null, timeoutMs = 45000 }) {
  const parsed = parsePhotos(photos);
  if (parsed.error) return { status: 'invalida', message: parsed.error };
  if (client === geminiClient && !process.env.GEMINI_API_KEY) {
    return { status: 'nao_configurado', message: 'O scanner de avarias precisa da chave da IA (GEMINI_API_KEY) no servidor da loja.' };
  }
  const started = Date.now();
  try {
    const { raw, model } = await client({ images: parsed.images, prompt: buildPrompt(vehicle, parsed.images.length), timeoutMs });
    const result = normalizeResult(raw, parsed.images.length);
    logger.info('integration_call', { integration: 'photo_inspection', request_id: requestId, ok: true, photos: parsed.images.length, findings: result.findings.length, duration_ms: Date.now() - started });
    return { status: 'ok', ...result, photos: parsed.images.length, model: model || 'teste', analyzedAt: new Date().toISOString(), disclaimer: DISCLAIMER };
  } catch (error) {
    logger.warn('integration_call', { integration: 'photo_inspection', request_id: requestId, ok: false, error: error.code || error.name || 'erro', duration_ms: Date.now() - started });
    return { status: 'erro', message: 'A análise das fotos falhou. Tente de novo em instantes.' };
  }
}

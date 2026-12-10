/**
 * server/tests/test_scanner_avarias.mjs
 * Scanner de avarias nas fotos: validação, IA não configurada, resultado normalizado, franquia e permissões.
 * A IA (Gemini) é trocada por um cliente falso; nenhum teste chama a internet.
 */
process.env.MERCHANT_TIER = '2';
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { getDb } from '../src/database/db.js';
import { runSeed } from '../src/database/seed.js';
import { createLogger } from '../src/logger.js';
import { deleteSetting, writeSetting } from '../src/modules.js';
import { buildPrompt, normalizeResult, parsePhotos, setPhotoInspectionClient } from '../src/services/photoInspection.js';

// JPEG mínimo (cabeçalho) em base64: o scanner só valida o formato; quem olha a imagem é a IA.
const PHOTO = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]).toString('base64')}`;
let server;
let base;
let calls;

const fakeAi = raw => async ({ images, prompt }) => { calls.push({ images, prompt }); return { raw, model: 'teste' }; };

before(async () => {
  await runSeed(2);
  server = createServer({ ...loadConfig({}), logger: createLogger({ enabled: false }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { setPhotoInspectionClient(null); deleteSetting('addons'); deleteSetting('quotas'); return new Promise(resolve => server.close(resolve)); });
beforeEach(() => {
  calls = [];
  setPhotoInspectionClient(null);
  writeSetting('addons', ['ai']);
  deleteSetting('quotas');
  getDb().exec("DELETE FROM usage_events WHERE kind = 'ai'");
});

const call = async (body, role = 'atendente') => {
  const login = await (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${role}@lojaexemplo.com.br`, password: 'Admin@123456' }) })).json();
  const res = await fetch(`${base}/api/ai/photo-inspection`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};

test('Scanner: valida formato e quantidade das fotos', () => {
  assert.match(parsePhotos([]).error, /ao menos uma/);
  assert.match(parsePhotos(Array(9).fill(PHOTO)).error, /no máximo 8/);
  assert.match(parsePhotos(['data:image/gif;base64,AAAA']).error, /JPEG, PNG ou WebP/);
  assert.match(parsePhotos(['https://exemplo.com/foto.jpg']).error, /JPEG, PNG ou WebP/);
  assert.equal(parsePhotos([PHOTO, PHOTO]).images.length, 2);
});

test('Scanner: sem chave da IA responde "não configurado", sem inventar resultado nem cobrar franquia', async () => {
  delete process.env.GEMINI_API_KEY;
  const res = await call({ photos: [PHOTO] });
  assert.equal(res.status, 503);
  assert.equal(res.data.status, 'nao_configurado');
  assert.ok(!('findings' in res.data));
  assert.equal(getDb().prepare("SELECT COUNT(*) AS n FROM usage_events WHERE kind = 'ai'").get().n, 0);
});

test('Scanner: devolve avarias normalizadas, conta uma geração por foto e registra na auditoria', async () => {
  setPhotoInspectionClient(fakeAi({
    vehicleVisible: true,
    overallCondition: 'avarias_moderadas',
    summary: 'Amassado na porta e risco no para-choque.',
    findings: [
      { photo: 1, category: 'amassado', location: 'Porta dianteira direita', severity: 'moderada', confidence: 0.86, description: 'Amassado de cerca de 10 cm.', repair: 'Martelinho de ouro', box_2d: [400, 300, 600, 520] },
      { photo: 2, category: 'risco', location: 'Para-choque traseiro', severity: 'leve', confidence: 1.7, description: 'Riscos superficiais.', box_2d: [900, 100, 100, 50] },
      { photo: 7, category: 'amassado', location: 'Teto', severity: 'grave', confidence: 0.9, description: 'Foto inexistente: descartar.' },
      { photo: 1, category: 'explosao', location: 'Capô', severity: 'grave', confidence: 0.9, description: 'Categoria inválida: descartar.' }
    ],
    photoQuality: [{ photo: 2, usable: true, note: 'Foto um pouco escura.' }]
  }));
  const res = await call({ photos: [PHOTO, PHOTO], vehicle: { id: 1, title: 'Corolla', year: '2022', color: 'Prata' } });
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'ok');
  assert.equal(res.data.overallCondition, 'avarias_moderadas');
  assert.equal(res.data.findings.length, 2, 'descarta foto inexistente e categoria inválida');
  assert.deepEqual(res.data.findings[0].box, [400, 300, 600, 520]);
  assert.equal(res.data.findings[1].confidence, 1, 'confiança limitada a 1');
  assert.equal(res.data.findings[1].box, null, 'área invertida é descartada');
  assert.match(res.data.disclaimer, /Não substitui vistoria/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].images.length, 2);
  assert.match(calls[0].prompt, /Corolla/);
  assert.equal(getDb().prepare("SELECT COALESCE(SUM(units), 0) AS n FROM usage_events WHERE kind = 'ai'").get().n, 2);
  assert.ok(getDb().prepare("SELECT 1 FROM audit_logs WHERE action = 'SCANNER_AVARIAS'").get());
});

test('Scanner: carro fora da foto vira "inconclusivo"; falha da IA nunca vira sucesso', async () => {
  setPhotoInspectionClient(fakeAi({ vehicleVisible: false, overallCondition: 'sem_avarias_visiveis', summary: 'Não há carro na foto.', findings: [] }));
  const res = await call({ photos: [PHOTO] });
  assert.equal(res.data.overallCondition, 'inconclusivo');
  setPhotoInspectionClient(async () => { throw new Error('fora do ar'); });
  const fail = await call({ photos: [PHOTO] });
  assert.equal(fail.status, 502);
  assert.equal(fail.data.status, 'erro');
});

test('Scanner: respeita o teto da franquia de IA e o módulo contratado', async () => {
  setPhotoInspectionClient(fakeAi({ vehicleVisible: true, overallCondition: 'sem_avarias_visiveis', summary: 'Sem avarias visíveis.', findings: [] }));
  writeSetting('quotas', { ai_month: 1, ai_cap: 0 });
  const paused = await call({ photos: [PHOTO, PHOTO] });
  assert.equal(paused.status, 429, 'duas fotos não cabem na franquia restante de 1');
  assert.equal(calls.length, 0, 'a IA não é chamada quando o teto seria passado');
  deleteSetting('addons');
  assert.equal((await call({ photos: [PHOTO] })).status, 404, 'sem o módulo de IA o recurso não existe');
});

test('Scanner: o pedido à IA proíbe inventar avarias e estimar preço', () => {
  const prompt = buildPrompt({ title: 'Onix' }, 3);
  assert.match(prompt, /1 a 3/);
  assert.match(prompt, /não invente/i);
  assert.match(prompt, /Não estime preço/);
  assert.equal(normalizeResult({ overallCondition: 'qualquer' }, 1).overallCondition, 'inconclusivo');
});

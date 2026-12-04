/**
 * server/tests/test_logs_estruturados.mjs
 * Observabilidade (Etapa 1): toda requisição recebe um request_id, devolvido no cabeçalho X-Request-Id,
 * e gera uma linha de log JSON com installation_id. Nenhum dado pessoal, query string ou corpo vai para o log.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createLogger, resolveRequestId } from '../src/logger.js';

const lines = [];
let server;
let base;

before(async () => {
  const settings = { ...loadConfig({}), installationId: 'loja-teste', logger: createLogger({ installationId: 'loja-teste', write: line => lines.push(line) }) };
  server = createServer(settings);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise(resolve => server.close(resolve)));

// O log é escrito no evento 'finish' da resposta; espera a linha aparecer.
async function logFor(requestId) {
  for (let i = 0; i < 50; i += 1) {
    const found = lines.map(line => JSON.parse(line)).find(entry => entry.request_id === requestId);
    if (found) return found;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error(`sem log para ${requestId}`);
}

test('Logs: cada requisição recebe X-Request-Id e gera log JSON com installation_id', async () => {
  const res = await fetch(`${base}/api/health`);
  const id = res.headers.get('x-request-id');
  assert.match(id, /^[0-9a-f-]{36}$/);
  const entry = await logFor(id);
  assert.equal(entry.event, 'http_request');
  assert.equal(entry.installation_id, 'loja-teste');
  assert.equal(entry.method, 'GET');
  assert.equal(entry.path, '/api/health');
  assert.equal(entry.status, 200);
  assert.ok(typeof entry.duration_ms === 'number' && entry.duration_ms >= 0);
  assert.ok(entry.ts && entry.level === 'info');
});

test('Logs: X-Request-Id do proxy é mantido quando seguro e trocado quando não é', async () => {
  const kept = await fetch(`${base}/api/health`, { headers: { 'X-Request-Id': 'caddy-req-12345678' } });
  assert.equal(kept.headers.get('x-request-id'), 'caddy-req-12345678');
  const replaced = await fetch(`${base}/api/health`, { headers: { 'X-Request-Id': 'injeção "quebra" de log\n' } });
  assert.match(replaced.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
  assert.equal(resolveRequestId('x'.repeat(65)).length, 36);
});

test('Logs: nunca registram query string, corpo, telefone ou token', async () => {
  const plate = await fetch(`${base}/api/fipe/lookup?plate=ABC1D23&cpf=52998224725`, { headers: { Authorization: 'Bearer token-secreto-123' } });
  const plateLog = await logFor(plate.headers.get('x-request-id'));
  assert.equal(plateLog.path, '/api/fipe/lookup');

  const lead = await fetch(`${base}/api/leads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Maria Privada', phone: '61987654321', email: 'maria@exemplo.com.br', consent: true })
  });
  await logFor(lead.headers.get('x-request-id'));

  const all = lines.join('\n');
  for (const secret of ['ABC1D23', '52998224725', 'token-secreto-123', 'Maria Privada', '61987654321', 'maria@exemplo.com.br']) {
    assert.ok(!all.includes(secret), `vazou no log: ${secret}`);
  }
});

test('Logs: LOG_REQUESTS=false desliga o log de requisições', () => {
  assert.equal(loadConfig({ LOG_REQUESTS: 'false' }).logRequests, false);
  assert.equal(loadConfig({}).logRequests, true);
  const silent = [];
  createLogger({ enabled: false, write: line => silent.push(line) }).info('x');
  assert.equal(silent.length, 0);
});

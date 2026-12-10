/**
 * server/tests/test_alerta_preco_disparo.mjs
 * Alerta de queda de preço no sistema real e tempo médio de resposta do funil.
 */
process.env.MERCHANT_TIER = '3';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { getDb } from '../src/database/db.js';
import { runSeed } from '../src/database/seed.js';
import { createLogger } from '../src/logger.js';
import { setEmailSender } from '../src/services/emailAdapter.js';
import { notifyPriceDrop } from '../src/services/priceAlertNotifier.js';

let server;
let base;
const sent = [];

before(async () => {
  await runSeed(3);
  setEmailSender(async message => { sent.push(message); return { sent: true, status: 'enviado' }; });
  server = createServer({ ...loadConfig({}), logger: createLogger({ enabled: false }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { setEmailSender(null); return new Promise(resolve => server.close(resolve)); });

const json = (method, route, body, headers = {}) => fetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
const tick = () => new Promise(resolve => setTimeout(resolve, 80));

test('Alerta de preço: ao baixar o preço até o valor pedido, o cliente recebe e-mail uma única vez', async () => {
  const db = getDb();
  const car = db.prepare('SELECT id, price, title FROM vehicles WHERE is_published = 1 ORDER BY id LIMIT 1').get();
  const register = await json('POST', '/api/customers/register', { name: 'Marina Teste', email: 'marina.alerta@exemplo.com', password: 'Senha1234', phone: '61988887777', consent: true });
  assert.equal(register.status, 201, await register.clone().text());
  const cookie = register.headers.get('set-cookie').split(';')[0];
  const target = Math.round(car.price * 0.95);
  const alert = await json('POST', '/api/price-alerts', { vehicle_id: car.id, desired_price: target, consent: true }, { Cookie: cookie });
  assert.equal(alert.status, 201);
  assert.match((await alert.json()).message, /Avisaremos por e-mail/);

  const login = await (await json('POST', '/api/auth/login', { email: 'proprietario@lojaexemplo.com.br', password: 'Admin@123456' })).json();
  const staff = { Authorization: `Bearer ${login.token}` };

  sent.length = 0;
  await json('PUT', `/api/vehicles/${car.id}`, { price: Math.round(car.price * 0.98) }, staff);
  await tick();
  assert.equal(sent.length, 0, 'queda que não chega ao valor pedido não avisa');

  await json('PUT', `/api/vehicles/${car.id}`, { price: target - 100 }, staff);
  await tick();
  assert.equal(sent.length, 1, 'avisa ao atingir o valor pedido');
  assert.equal(sent[0].to, 'marina.alerta@exemplo.com');
  assert.match(sent[0].text, /Olá, Marina!/);
  assert.match(sent[0].subject, /Baixou o preço/);

  const row = db.prepare('SELECT notified_at, notified_price, lead_id FROM price_alerts WHERE vehicle_id = ?').get(car.id);
  assert.ok(row.notified_at);
  assert.equal(row.notified_price, target - 100);
  const lead = db.prepare('SELECT status, temperature FROM leads WHERE id = ?').get(row.lead_id);
  assert.deepEqual([lead.status, lead.temperature], ['novo', 'quente']);
  assert.ok(db.prepare("SELECT 1 FROM lead_history WHERE lead_id = ? AND action = 'alerta_preco_disparado'").get(row.lead_id));

  await json('PUT', `/api/vehicles/${car.id}`, { price: target - 2000 }, staff);
  await tick();
  assert.equal(sent.length, 1, 'não repete o aviso');
});

test('Alerta de preço: subir o preço ou manter não avisa ninguém', async () => {
  assert.deepEqual(await notifyPriceDrop(1, 100000, 100000), { notified: 0 });
  assert.deepEqual(await notifyPriceDrop(1, 100000, 120000), { notified: 0 });
});

test('Funil: tempo médio de primeira resposta vem do histórico de atendimento', async () => {
  const db = getDb();
  db.exec('DELETE FROM lead_history');
  const lead = db.prepare("INSERT INTO leads (name, phone, source, status, temperature, created_at, consent_lgpd) VALUES ('Teste Resposta', '61900000000', 'site_formulario', 'novo', 'morno', '2026-12-01 10:00:00', 1)").run();
  db.prepare("INSERT INTO lead_history (lead_id, action, note, created_at) VALUES (?, 'status', 'primeiro contato', '2026-12-01 10:30:00')").run(lead.lastInsertRowid);
  db.prepare("INSERT INTO lead_history (lead_id, action, note, created_at) VALUES (?, 'status', 'depois', '2026-12-01 12:00:00')").run(lead.lastInsertRowid);
  const login = await (await json('POST', '/api/auth/login', { email: 'gerente@lojaexemplo.com.br', password: 'Admin@123456' })).json();
  const funnel = await (await json('GET', '/api/tier3/funnel', undefined, { Authorization: `Bearer ${login.token}` })).json();
  assert.equal(funnel.averageResponseTimeMinutes, 30);
});

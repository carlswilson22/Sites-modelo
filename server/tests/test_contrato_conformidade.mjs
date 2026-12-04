/**
 * server/tests/test_contrato_conformidade.mjs
 * O sistema cumpre o que o Contrato-Mestre (v3) promete:
 *  - franquias por pacote (Anexo II, A) e teto de excedente com pausa (item 3.4), com avisos corretos por e-mail;
 *  - registros de acesso com IP guardados por 6 meses (item 10.3, Marco Civil art. 15);
 *  - exportação completa dos dados na saída, em formatos abertos (item 13.9).
 */
process.env.MERCHANT_TIER = '2';
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { getDb } from '../src/database/db.js';
import { runSeed } from '../src/database/seed.js';
import { createLogger } from '../src/logger.js';
import { writeSetting, deleteSetting } from '../src/modules.js';
import { checkUsage, effectiveQuotas, usageSummary } from '../src/services/usage.js';
import { notifyQuota } from '../src/services/notifications.js';
import { setEmailSender } from '../src/services/emailAdapter.js';
import { lookupVehicleByPlate, setVehicleDataProvider } from '../src/services/vehicleData.js';
import { purgeAccessLogs, retentionDays } from '../src/services/accessLog.js';

let server;
let base;
const sent = [];

before(async () => {
  await runSeed(2);
  setEmailSender(async message => { sent.push(message); return { sent: true, status: 'enviado' }; });
  server = createServer({ ...loadConfig({}), logger: createLogger({ enabled: false }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { setEmailSender(null); setVehicleDataProvider(null); return new Promise(resolve => server.close(resolve)); });
beforeEach(() => {
  sent.length = 0;
  deleteSetting('quotas');
  deleteSetting('addons');
  getDb().exec("DELETE FROM usage_events; DELETE FROM vehicle_lookups; DELETE FROM store_settings WHERE key LIKE 'quota_notice:%';");
  setVehicleDataProvider(null);
});

const call = async (method, route, { token, body } = {}) => {
  const res = await fetch(base + route, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const login = async role => (await call('POST', '/api/auth/login', { body: { email: `${role}@lojaexemplo.com.br`, password: 'Admin@123456' } })).data.token;
const tick = () => new Promise(resolve => setTimeout(resolve, 50));
const fakeProvider = () => { const calls = []; return { calls, name: 'teste', isConfigured: () => true, async lookupByPlate(plate) { calls.push(plate); return { brand: 'Fiat', model: 'Argo', yearModel: 2023 }; } }; };

// ---------- Franquias e teto (item 3.4, Anexo II) ----------
test('Franquia: consultas veiculares do pacote vêm por padrão (Expert = 150) e teto padrão de 500 excedentes', () => {
  const quotas = effectiveQuotas();
  assert.equal(quotas.plate_queries_month, 150);
  assert.equal(quotas.plate_queries_cap, 500);
  assert.equal(quotas.ai_month, undefined, 'IA só tem franquia quando o módulo é contratado');
  writeSetting('addons', ['ai']);
  assert.equal(effectiveQuotas().ai_month, 500);
  writeSetting('quotas', { plate_queries_month: 300 });
  assert.equal(effectiveQuotas().plate_queries_month, 300, 'a OS pode alterar a franquia');
});

test('Teto: depois da franquia segue com excedente; no teto a consulta pausa sem chamar o fornecedor', async () => {
  writeSetting('quotas', { plate_queries_month: 2, plate_queries_cap: 1 });
  const provider = fakeProvider();
  setVehicleDataProvider(provider);
  for (const plate of ['AAA1111', 'AAA1112', 'AAA1113']) assert.equal((await lookupVehicleByPlate(plate)).status, 'ok');
  const item = usageSummary().find(entry => entry.kind === 'plate_queries');
  assert.deepEqual([item.used, item.overage, item.level], [3, 1, 'pausado']);

  const paused = await lookupVehicleByPlate('AAA1114');
  assert.equal(paused.status, 'pausado');
  assert.match(paused.message, /pausado até o próximo mês/);
  assert.equal(provider.calls.length, 3, 'o fornecedor pago não foi chamado');
  assert.equal((await lookupVehicleByPlate('AAA1111')).cached, true, 'placa já consultada segue saindo do cache');

  const token = await login('gerente');
  assert.equal((await call('GET', '/api/vehicles/lookup?plate=AAA1115', { token })).status, 429);
});

test('Teto: a IA também pausa no teto (429) e volta quando a empresa amplia o teto', async () => {
  writeSetting('addons', ['ai']);
  writeSetting('quotas', { ai_month: 1, ai_cap: 0 });
  const token = await login('gerente');
  assert.equal((await call('POST', '/api/ai/description', { token, body: { title: 'Carro', year: '2022' } })).status, 200);
  const blocked = await call('POST', '/api/ai/description', { token, body: { title: 'Carro', year: '2022' } });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.data.status, 'pausado');
  writeSetting('quotas', { ai_month: 1, ai_cap: 5 });
  assert.equal(checkUsage('ai').allowed, true);
  assert.equal((await call('POST', '/api/ai/description', { token, body: { title: 'Carro', year: '2022' } })).status, 200);
});

test('Avisos: e-mails dizem o preço do excedente do contrato, o teto e a pausa (sem "continua funcionando" no teto)', async () => {
  writeSetting('quotas', { plate_queries_month: 5, plate_queries_cap: 2 });
  setVehicleDataProvider(fakeProvider());
  for (let i = 0; i < 4; i += 1) await lookupVehicleByPlate(`BBB111${i}`);
  await tick();
  const atencao = sent.find(m => m.subject.includes('80%'));
  assert.ok(atencao, 'aviso de 80%');
  assert.match(atencao.text, /R\$ 0,20 por consulta/);
  assert.match(atencao.text, /teto de 2/);

  await lookupVehicleByPlate('BBB1115');
  await tick();
  const esgotada = sent.find(m => m.subject.includes('esgotada'));
  assert.ok(esgotada);
  assert.match(esgotada.text, /Atingido o teto, o recurso é pausado/);

  for (const plate of ['BBB1116', 'BBB1117']) await lookupVehicleByPlate(plate);
  await tick();
  const pausado = sent.find(m => m.subject.includes('pausado'));
  assert.ok(pausado, 'aviso de pausa');
  assert.match(pausado.text, /está pausado até o próximo mês/);
  assert.equal((await notifyQuota('plate_queries')).skipped, true, 'não repete o aviso no mês');
});

// ---------- Registros de acesso (item 10.3, Marco Civil art. 15) ----------
test('Registro de acesso: guarda data, IP, rota sem query e quem acessou; não guarda health check', async () => {
  getDb().exec('DELETE FROM access_logs');
  const token = await login('gerente');
  await call('GET', '/api/leads?busca=Maria%20Privada', { token });
  await call('GET', '/api/health');
  await tick();
  const rows = getDb().prepare('SELECT * FROM access_logs ORDER BY id').all();
  const leads = rows.find(row => row.path === '/api/leads');
  assert.ok(leads, 'acesso registrado');
  assert.match(leads.ip, /127\.0\.0\.1|::1|::ffff:127\.0\.0\.1/);
  assert.equal(leads.actor, 'staff');
  assert.ok(leads.user_id > 0);
  assert.equal(leads.status, 200);
  assert.ok(leads.request_id);
  assert.ok(!JSON.stringify(rows).includes('Maria'), 'query string não é guardada');
  assert.ok(!rows.some(row => row.path === '/api/health'));
  assert.ok(rows.some(row => row.path === '/api/auth/login' && row.actor === 'public'));
});

test('Registro de acesso: retenção de no mínimo 6 meses, mesmo se configurarem menos', () => {
  const db = getDb();
  db.exec('DELETE FROM access_logs');
  const now = new Date();
  const ago = days => new Date(now.getTime() - days * 86400000).toISOString();
  const insert = db.prepare("INSERT INTO access_logs (ts, ip, method, path, status, actor) VALUES (?, '10.0.0.1', 'GET', '/api/leads', 200, 'staff')");
  insert.run(ago(250));
  insert.run(ago(170));
  insert.run(ago(1));
  assert.equal(purgeAccessLogs(now, 10), 1, 'pedido de 10 dias vira 183: só o de 250 dias sai');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM access_logs').get().n, 2);
  assert.equal(retentionDays({ ACCESS_LOG_RETENTION_DAYS: '30' }), 183);
  assert.equal(retentionDays({}), 200);
});

// ---------- Exportação completa (item 13.9) ----------
test('Exportação completa: JSON e CSV por tabela, mídias compactadas, CPF decifrado e sem senhas nem tokens', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'exportacao-'));
  const dbFile = path.join(root, 'loja.db');
  const mediaDir = path.join(root, 'midia');
  fs.mkdirSync(path.join(mediaDir, 'media', 'vehicles', '1'), { recursive: true });
  fs.writeFileSync(path.join(mediaDir, 'media', 'vehicles', '1', 'foto.webp'), Buffer.from('imagem'));
  const env = { ...process.env, DATABASE_PATH: dbFile, DATA_DIR: root, MEDIA_DIR: mediaDir, DATA_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'), MERCHANT_TIER: '3', INSTALLATION_ID: 'loja-export', LOG_REQUESTS: 'false' };
  delete env.NODE_ENV;
  const node = (args, extra = {}) => spawnSync(process.execPath, ['--no-warnings', ...args], { encoding: 'utf8', env: { ...env, ...extra } });

  // Banco de uma loja com dados fictícios e um cliente com CPF cifrado
  const seedUrl = new URL('../src/database/seed.js', import.meta.url).href;
  const dbUrl = new URL('../src/database/db.js', import.meta.url).href;
  const cryptoUrl = new URL('../src/security/crypto.js', import.meta.url).href;
  const prep = node(['--input-type=module', '-e', `
    const { runSeed } = await import(${JSON.stringify(seedUrl)});
    const { getDb } = await import(${JSON.stringify(dbUrl)});
    const { encryptSensitive } = await import(${JSON.stringify(cryptoUrl)});
    await runSeed(3);
    getDb().prepare("INSERT INTO clients (name, cpf_encrypted, phone, email, address_encrypted, notes) VALUES ('Titular Exportação', ?, '61988887777', '', ?, '')")
      .run(encryptSensitive('529.982.247-25'), encryptSensitive('Rua Exemplo, 1'));
    getDb().prepare("INSERT INTO access_logs (ts, ip, method, path, status, actor) VALUES ('2026-01-01T00:00:00.000Z', '10.0.0.9', 'GET', '/x', 200, 'public')").run();`]);
  assert.equal(prep.status, 0, prep.stderr);

  const cli = fileURLToPath(new URL('../src/cli/export.js', import.meta.url));
  const outDir = path.join(root, 'saida');
  const result = node([cli, '--out', outDir]);
  assert.equal(result.status, 0, result.stderr);
  const files = fs.readdirSync(outDir);
  for (const name of ['vehicles.json', 'vehicles.csv', 'leads.json', 'leads.csv', 'clients.json', 'store_settings.json', 'midias.tar.gz', 'manifesto.json']) assert.ok(files.includes(name), `falta ${name}`);
  for (const name of ['sessions.json', 'password_resets.json', 'access_logs.json', 'usage_events.json', 'schema_migrations.json']) assert.ok(!files.includes(name), `não deveria exportar ${name}`);

  const clients = JSON.parse(fs.readFileSync(path.join(outDir, 'clients.json'), 'utf8'));
  const titular = clients.find(row => row.name === 'Titular Exportação');
  assert.equal(titular.cpf, '529.982.247-25', 'CPF decifrado para a controladora');
  assert.equal(titular.address, 'Rua Exemplo, 1');
  assert.ok(!('cpf_encrypted' in titular));
  const users = JSON.parse(fs.readFileSync(path.join(outDir, 'users.json'), 'utf8'));
  assert.ok(users.length > 0 && users.every(user => !('password_hash' in user)));
  assert.ok(fs.readFileSync(path.join(outDir, 'vehicles.csv'), 'utf8').startsWith('﻿'), 'CSV com BOM para o Excel');

  const manifest = JSON.parse(fs.readFileSync(path.join(outDir, 'manifesto.json'), 'utf8'));
  assert.equal(manifest.installationId, 'loja-export');
  assert.equal(manifest.media.included, true);
  assert.ok(manifest.counts.vehicles > 0);
  const tarFile = manifest.files.find(file => file.name === 'midias.tar.gz');
  assert.equal(tarFile.sha256, crypto.createHash('sha256').update(fs.readFileSync(path.join(outDir, 'midias.tar.gz'))).digest('hex'));

  const again = node([cli, '--out', outDir]);
  assert.notEqual(again.status, 0, 'recusa sobrescrever uma exportação');
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

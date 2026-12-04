/**
 * server/tests/test_isolamento_instalacoes.mjs
 * Decisão D5 (04/12/2026): uma instalação por cliente. Este teste sobe DUAS instalações de verdade
 * (processos, bancos e chaves diferentes, mesmo código) e prova que a loja A não lê nem altera dados da loja B.
 * Roda na CI (npm run test:server) e trava o merge se falhar.
 */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ENTRY = fileURLToPath(new URL('../src/index.js', import.meta.url));
const CRYPTO = new URL('../src/security/crypto.js', import.meta.url).href;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'isolamento-'));
const PASSWORD = 'Admin@123456'; // senha do seed de demonstração (só em teste)

const freePort = () => new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.unref();
  srv.on('error', reject);
  srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
});

function cleanEnv(extra) {
  const env = { ...process.env };
  for (const key of ['DATABASE_PATH', 'DATA_DIR', 'MEDIA_DIR', 'BACKUP_DIR', 'MERCHANT_TIER', 'DATA_ENCRYPTION_KEY', 'NODE_ENV', 'ADMIN_API_KEY', 'STORE_NAME', 'STORE_CNPJ', 'CORS_ORIGINS', 'PORT']) delete env[key];
  return { ...env, ...extra };
}

async function startInstallation(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  const port = await freePort();
  const key = crypto.randomBytes(32).toString('hex');
  const env = cleanEnv({
    PORT: String(port), DATA_DIR: dir, DATABASE_PATH: path.join(dir, 'merchant.db'), MEDIA_DIR: dir,
    DATA_ENCRYPTION_KEY: key, MERCHANT_TIER: '2', SEED_DEMO: 'true', STORE_NAME: `Loja ${name}`, INSTALLATION_ID: name
  });
  const child = spawn(process.execPath, ['--no-warnings', ENTRY], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Instalação ${name} não subiu:\n${output}`)), 15000);
    const onData = chunk => { output += chunk; if (output.includes('"event":"server_started"')) { clearTimeout(timer); resolve(); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', code => { clearTimeout(timer); reject(new Error(`Instalação ${name} saiu (${code}):\n${output}`)); });
  });
  const base = `http://127.0.0.1:${port}`;
  const call = async (method, pathname, { token, body } = {}) => {
    const res = await fetch(base + pathname, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const login = async email => {
    const { status, data } = await call('POST', '/api/auth/login', { body: { email, password: PASSWORD } });
    assert.equal(status, 200, `login em ${name}: ${JSON.stringify(data)}`);
    return data.token;
  };
  return { name, dir, key, child, call, login, dbFile: env.DATABASE_PATH };
}

let A;
let B;
before(async () => { [A, B] = await Promise.all([startInstallation('loja-a'), startInstallation('loja-b')]); });
after(async () => {
  // Espera os processos terminarem antes de apagar (no Windows o arquivo do banco fica preso enquanto aberto).
  await Promise.all([A, B].filter(Boolean).map(inst => new Promise(resolve => {
    if (inst.child.exitCode !== null) return resolve();
    inst.child.once('exit', resolve);
    inst.child.kill();
  })));
  if (path.basename(root).startsWith('isolamento-')) fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const lead = name => ({ name, phone: '61999990000', consent: true, message: 'Teste de isolamento' });

test('Isolamento: contato criado na loja A não aparece na loja B, e vice-versa', async () => {
  const marcaA = `Contato-A-${crypto.randomUUID()}`;
  const marcaB = `Contato-B-${crypto.randomUUID()}`;
  assert.equal((await A.call('POST', '/api/leads', { body: lead(marcaA) })).status, 201);
  assert.equal((await B.call('POST', '/api/leads', { body: lead(marcaB) })).status, 201);

  const [tokenA, tokenB] = await Promise.all([A.login('proprietario@lojaexemplo.com.br'), B.login('proprietario@lojaexemplo.com.br')]);
  const textA = JSON.stringify((await A.call('GET', '/api/leads', { token: tokenA })).data);
  const textB = JSON.stringify((await B.call('GET', '/api/leads', { token: tokenB })).data);
  assert.ok(textA.includes(marcaA) && !textA.includes(marcaB), 'A vê só os seus contatos');
  assert.ok(textB.includes(marcaB) && !textB.includes(marcaA), 'B vê só os seus contatos');
});

test('Isolamento: sessão da loja A não vale na loja B (nem para ler, nem para alterar)', async () => {
  const tokenA = await A.login('proprietario@lojaexemplo.com.br');
  assert.equal((await B.call('GET', '/api/leads', { token: tokenA })).status, 401);
  assert.equal((await B.call('GET', '/api/settings', { token: tokenA })).status, 401);
  const put = await B.call('PUT', '/api/settings', { token: tokenA, body: { theme: { primary: '#ff0000' } } });
  assert.equal(put.status, 401);
  const tokenB = await B.login('proprietario@lojaexemplo.com.br');
  const settingsB = (await B.call('GET', '/api/settings', { token: tokenB })).data;
  assert.notEqual(settingsB?.theme?.primary, '#ff0000', 'B não foi alterada pela sessão de A');
});

test('Isolamento: CPF da loja A, no arquivo de A, não abre com a chave da loja B', async () => {
  const cpf = '529.982.247-25';
  const tokenA = await A.login('proprietario@lojaexemplo.com.br');
  const created = await A.call('POST', '/api/clients', { token: tokenA, body: { name: 'Titular Isolamento', cpf, phone: '61988887777' } });
  assert.equal(created.status, 201, JSON.stringify(created.data));

  const db = new DatabaseSync(A.dbFile, { readOnly: true });
  const stored = db.prepare('SELECT cpf_encrypted FROM clients WHERE id = ?').get(created.data.id).cpf_encrypted;
  db.close();
  assert.ok(!stored.includes('529'), 'CPF cifrado em repouso');

  const decryptWith = key => spawnSync(process.execPath, ['--no-warnings', '--input-type=module', '-e',
    `const { decryptSensitive } = await import(${JSON.stringify(CRYPTO)}); process.stdout.write(decryptSensitive(process.argv[1]));`, stored],
  { encoding: 'utf8', env: cleanEnv({ DATA_ENCRYPTION_KEY: key }) }).stdout;
  assert.equal(decryptWith(A.key), cpf, 'a própria loja abre');
  assert.notEqual(decryptWith(B.key), cpf, 'a chave de outra loja não abre');
});

test('Isolamento: cada instalação tem banco e chave próprios', () => {
  assert.notEqual(A.dbFile, B.dbFile);
  assert.notEqual(A.key, B.key);
  assert.ok(fs.existsSync(A.dbFile) && fs.existsSync(B.dbFile));
});

process.env.DATABASE_PATH = ':memory:';
process.env.MERCHANT_TIER = '3';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, before, after } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from '../src/app.js';
import { runSeed } from '../src/database/seed.js';
import { loadConfig } from '../src/config.js';
import { getDb, runMigrations } from '../src/database/db.js';
import { migrations } from '../src/database/migrations/index.js';

let server, base, owner;
const settings = { ...loadConfig({}), corsOrigins: [], isProduction: false, trustProxy: false };

before(async () => {
  process.env.MERCHANT_TIER = '3';
  await runSeed(3);
  server = createServer(settings);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'proprietario@lojaexemplo.com.br', password: 'Admin@123456' })
  });
  owner = { Authorization: `Bearer ${(await res.json()).token}`, 'content-type': 'application/json' };
});

after(() => server.close());

test('Migração 015 adiciona coluna notes preservando despesas existentes e mantém idempotência', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig15-'));
  const db = new DatabaseSync(path.join(dir, 'v14.db'));
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('CREATE TABLE schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);');
  for (const mig of migrations.filter(m => m.id <= 14)) {
    db.exec(mig.sql);
    db.prepare('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)').run(mig.id, mig.name, new Date().toISOString());
  }
  db.prepare("INSERT INTO vehicles (title, year, color, price) VALUES ('Pulse', '2024', 'Branco', 95000)").run();
  db.prepare("INSERT INTO vehicle_expenses (vehicle_id, category, description, amount, expense_date) VALUES (1, 'estetica', 'Polimento', 450, '2026-12-01')").run();

  const applied = runMigrations(db, { backupDir: path.join(dir, 'backups') });
  assert.deepStrictEqual(applied, [15]);
  const row = db.prepare('SELECT description, notes FROM vehicle_expenses WHERE id = 1').get();
  assert.strictEqual(row.description, 'Polimento');
  assert.strictEqual(row.notes, '');
  assert.deepStrictEqual(runMigrations(db, { backupDir: path.join(dir, 'backups') }), []);
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('POST e PUT /api/financial/expenses persistem comentário interno e LGPD exporta seções estruturadas', async () => {
  const db = getDb();
  const vehicleId = db.prepare('SELECT id FROM vehicles LIMIT 1').get().id;
  const createRes = await fetch(`${base}/api/financial/expenses`, {
    method: 'POST',
    headers: owner,
    body: JSON.stringify({
      vehicle_id: vehicleId,
      category: 'mecanica',
      description: 'Revisão completa',
      amount: 1200,
      expense_date: '2026-12-10',
      notes: 'Peça original trocada com nota da oficina'
    })
  });
  assert.strictEqual(createRes.status, 201);
  const created = await createRes.json();

  const badRes = await fetch(`${base}/api/financial/expenses`, {
    method: 'POST',
    headers: owner,
    body: JSON.stringify({
      vehicle_id: vehicleId,
      category: 'mecanica',
      description: 'Teste XSS',
      amount: 100,
      notes: '<script>alert(1)</script>'
    })
  });
  assert.strictEqual(badRes.status, 400);

  const putRes = await fetch(`${base}/api/financial/expenses/${created.id}`, {
    method: 'PUT',
    headers: owner,
    body: JSON.stringify({
      amount: 1350,
      notes: 'Atualizado após revisão de garantia'
    })
  });
  assert.strictEqual(putRes.status, 200);

  const finRes = await fetch(`${base}/api/financial/vehicles/${vehicleId}`, { headers: owner });
  assert.strictEqual(finRes.status, 200);
  const finData = await finRes.json();
  const savedExpense = finData.expenses.find(item => item.id === created.id);
  assert.strictEqual(savedExpense?.notes, 'Atualizado após revisão de garantia');
  assert.strictEqual(savedExpense?.amount, 1350);

  const clientId = db.prepare('SELECT id FROM clients LIMIT 1').get().id;
  const lgpdRes = await fetch(`${base}/api/tier3/lgpd/export/${clientId}`, { headers: owner });
  assert.strictEqual(lgpdRes.status, 200);
  const lgpd = await lgpdRes.json();
  assert.ok(Array.isArray(lgpd.veiculos_vinculados));
  assert.ok(Array.isArray(lgpd.trilha_auditoria));
});

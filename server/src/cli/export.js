/**
 * server/src/cli/export.js
 * Exportação completa dos dados de UMA instalação, para entregar à loja no fim do contrato (item 13.9) ou a pedido.
 * Gera, em formatos abertos: <tabela>.json e <tabela>.csv para cada tabela de dados da loja, midias.tar.gz com as fotos
 * e manifesto.json com contagens e SHA-256 de cada arquivo.
 *
 * Uso: node --env-file=.env server/src/cli/export.js --out ./exportacao-loja
 *
 * - CPF, endereço e dados bancários saem DECIFRADOS: a loja é a controladora e recebe os próprios dados.
 * - Nunca saem: hashes de senha, tokens, sessões e links de recuperação.
 * - Ficam com a UP (não exportados): registros de acesso (guarda legal do provedor, Marco Civil) e consumo de franquia.
 * O arquivo gerado contém dados pessoais: entregue por canal seguro e apague a cópia local depois.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const argv = process.argv.slice(2);
const arg = name => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
const fail = message => { console.error(`Erro: ${message}`); process.exit(1); };

const out = arg('out');
if (!out) fail('informe a pasta de saída com --out.');
const outDir = path.resolve(out);
if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) fail(`A pasta ${outDir} já existe e não está vazia. Nada foi alterado.`);

const { DATA_DIR, getDb } = await import('../database/db.js');
const { decryptSensitive } = await import('../security/crypto.js');
const { audit } = await import('../routes/util.js');

// Tabelas que não são da loja ou que nunca podem sair.
const EXCLUDED_TABLES = new Set(['schema_migrations', 'sessions', 'customer_sessions', 'password_resets', 'access_logs', 'usage_events', 'login_failures']);
const SECRET_COLUMN = /(password|token|secret)/i;
// Configurações internas que não interessam à loja.
const INTERNAL_SETTING = /^(quota_notice:|weekly_report:)/;

const csvCell = value => {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[";\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const toCsv = rows => {
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  // BOM e ponto e vírgula: abre direto no Excel em português.
  return `﻿${[columns.join(';'), ...rows.map(row => columns.map(col => csvCell(row[col])).join(';'))].join('\r\n')}\r\n`;
};

function cleanRow(row) {
  const outRow = {};
  for (const [column, value] of Object.entries(row)) {
    if (SECRET_COLUMN.test(column)) continue;
    if (column.endsWith('_encrypted')) outRow[column.replace(/_encrypted$/, '')] = value ? decryptSensitive(value) : value;
    else outRow[column] = value;
  }
  return outRow;
}

function exportInstallation(db, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
    .map(row => row.name).filter(name => !EXCLUDED_TABLES.has(name));
  const counts = {};
  for (const table of tables) {
    let rows = db.prepare(`SELECT * FROM "${table}"`).all().map(cleanRow);
    if (table === 'store_settings') rows = rows.filter(row => !INTERNAL_SETTING.test(row.key));
    counts[table] = rows.length;
    fs.writeFileSync(path.join(dir, `${table}.json`), JSON.stringify(rows, null, 2));
    fs.writeFileSync(path.join(dir, `${table}.csv`), toCsv(rows));
  }
  return counts;
}

function exportMedia(dir) {
  const base = process.env.MEDIA_DIR || DATA_DIR;
  const root = [path.join(base, 'media'), base].find(candidate => fs.existsSync(candidate) && fs.readdirSync(candidate).length);
  if (!root) return { included: false, reason: 'sem mídias' };
  const target = path.join(dir, 'midias.tar.gz');
  const gnu = /GNU tar/.test(spawnSync('tar', ['--version'], { encoding: 'utf8' }).stdout || '');
  const slash = value => value.replaceAll('\\', '/');
  const result = spawnSync('tar', [...(gnu ? ['--force-local'] : []), '-czf', slash(target), '-C', slash(root), '.'], { encoding: 'utf8' });
  if (result.status !== 0) fail(`não foi possível compactar as mídias: ${String(result.stderr || result.error || '').slice(0, 300)}`);
  return { included: true };
}

const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const db = getDb();
const counts = exportInstallation(db, outDir);
const media = exportMedia(outDir);
const files = fs.readdirSync(outDir).sort().map(name => ({ name, bytes: fs.statSync(path.join(outDir, name)).size, sha256: sha256(path.join(outDir, name)) }));
const manifest = {
  generatedAt: new Date().toISOString(),
  installationId: process.env.INSTALLATION_ID || 'local',
  store: process.env.STORE_NAME || '',
  formats: 'JSON e CSV (UTF-8, separador ponto e vírgula) por tabela; mídias em midias.tar.gz',
  counts,
  media,
  files
};
fs.writeFileSync(path.join(outDir, 'manifesto.json'), JSON.stringify(manifest, null, 2));
audit(null, 'EXPORTACAO_COMPLETA', 'instalacao', manifest.installationId, { tabelas: Object.keys(counts).length, midias: media.included }, null);
console.log(`Exportação concluída em ${outDir}: ${Object.keys(counts).length} tabelas${media.included ? ' e mídias' : ''}.`);
console.log('Contém dados pessoais: entregue por canal seguro e apague a cópia local depois da entrega.');

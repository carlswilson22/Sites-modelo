import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPERATIONS, buildSpec, renderSpec, samplePath, uncoveredPolicyRules } from '../src/openapi.js';
import { findPolicy } from '../src/policy.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('Contrato OpenAPI: toda rota da política central está no contrato', () => {
  assert.deepEqual(uncoveredPolicyRules(), []);
});

test('Contrato OpenAPI: toda operação do contrato existe na política, sem duplicatas', () => {
  const seen = new Set();
  for (const [method, template] of OPERATIONS) {
    assert.ok(findPolicy(method, samplePath(template)), `${method} ${template} sem regra`);
    const key = `${method} ${template}`;
    assert.ok(!seen.has(key), `duplicada: ${key}`);
    seen.add(key);
  }
});

test('Contrato OpenAPI: perfis e módulos espelham a política (ex.: financeiro só proprietário)', () => {
  const spec = buildSpec();
  assert.deepEqual(spec.paths['/api/tier3/financial/full'].get['x-roles'], ['proprietario']);
  assert.equal(spec.paths['/api/tier3/financial/full'].get['x-module'], 'financial_full');
  assert.equal(spec.paths['/api/leads'].post['x-access'], 'public');
  assert.ok(!spec.paths['/api/settings'].put['x-roles'].includes('gerente'));
});

test('Contrato OpenAPI: contracts/openapi.yaml está atualizado', () => {
  const file = path.join(root, 'contracts/openapi.yaml');
  assert.ok(fs.existsSync(file), 'rode npm run openapi');
  assert.equal(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'), renderSpec(), 'contrato desatualizado: rode npm run openapi');
});

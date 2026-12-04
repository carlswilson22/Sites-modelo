// Gera contracts/openapi.yaml a partir da política central. Use --check para só conferir (CI).
import fs from 'node:fs';
import { renderSpec, uncoveredPolicyRules } from '../server/src/openapi.js';

const file = 'contracts/openapi.yaml';
const missing = uncoveredPolicyRules();
if (missing.length) {
  console.error(`Rotas da política sem operação no contrato:\n  ${missing.join('\n  ')}`);
  process.exit(1);
}
const spec = renderSpec();
if (process.argv.includes('--check')) {
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
  if (current !== spec) {
    console.error(`${file} está desatualizado. Rode: npm run openapi`);
    process.exit(1);
  }
  console.log(`${file} confere com a política central.`);
} else {
  fs.writeFileSync(file, spec);
  console.log(`${file} gerado.`);
}

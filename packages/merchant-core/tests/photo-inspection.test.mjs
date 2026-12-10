import test from 'node:test';
import assert from 'node:assert/strict';
import { boxStyle, countBySeverity, findingsToNote, sortFindings } from '../src/utils/photoInspection.js';

const result = {
  status: 'ok', overallCondition: 'avarias_moderadas', photos: 2,
  findings: [
    { photo: 2, category: 'risco', location: 'Para-choque traseiro', severity: 'leve', confidence: 0.4, description: 'Riscos', repair: '' },
    { photo: 1, category: 'amassado', location: 'Porta dianteira direita', severity: 'moderada', confidence: 0.9, description: 'Amassado', repair: 'Martelinho de ouro' }
  ]
};

test('Scanner: avarias da mais grave para a mais leve e contagem por gravidade', () => {
  assert.deepEqual(sortFindings(result.findings).map(item => item.category), ['amassado', 'risco']);
  assert.deepEqual(countBySeverity(result.findings), { leve: 1, moderada: 1, grave: 0 });
});

test('Scanner: área da avaria vira posição em porcentagem sobre a foto', () => {
  assert.deepEqual(boxStyle([100, 200, 300, 600]), { top: '10%', left: '20%', height: '20%', width: '40%' });
  assert.equal(boxStyle([300, 200, 100, 600]), null);
  assert.equal(boxStyle(null), null);
});

test('Scanner: texto para as observações marca baixa confiança', () => {
  const note = findingsToNote(result, new Date(2026, 11, 8));
  assert.match(note, /Avarias moderadas/);
  assert.match(note, /Amassado, Moderada: Porta dianteira direita, foto 1\. Reparo provável: Martelinho de ouro/);
  assert.match(note, /Risco, Leve: Para-choque traseiro, foto 2 \(verificar presencialmente\)/);
  assert.equal(findingsToNote({ status: 'erro' }), '');
});


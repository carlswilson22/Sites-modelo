/**
 * packages/merchant-core/src/utils/photoInspection.js
 * Apresentação do scanner de avarias (resultado vindo do servidor): rótulos, cores, área marcada e texto
 * para as observações da avaliação. Sem dependência de tela, para poder ser testado em Node.
 */
export const CATEGORY_LABEL = {
  amassado: 'Amassado', risco: 'Risco', pintura: 'Pintura / repintura', ferrugem: 'Ferrugem', vidro: 'Vidro',
  farol_lanterna: 'Farol / lanterna', pneu_roda: 'Pneu / roda', para_choque: 'Para-choque', interior: 'Interior', outro: 'Outro'
};
export const SEVERITY_LABEL = { leve: 'Leve', moderada: 'Moderada', grave: 'Grave' };
export const SEVERITY_ORDER = { grave: 0, moderada: 1, leve: 2 };
export const CONDITION_LABEL = {
  sem_avarias_visiveis: 'Sem avarias visíveis',
  avarias_leves: 'Avarias leves',
  avarias_moderadas: 'Avarias moderadas',
  avarias_graves: 'Avarias graves',
  inconclusivo: 'Inconclusivo'
};
// Classes de cor por gravidade (borda da área marcada e selo).
export const SEVERITY_TONE = {
  leve: { badge: 'bg-amber-100 text-amber-900 border-amber-300', box: 'border-amber-400' },
  moderada: { badge: 'bg-orange-100 text-orange-900 border-orange-300', box: 'border-orange-500' },
  grave: { badge: 'bg-rose-100 text-rose-900 border-rose-300', box: 'border-rose-600' }
};
export const CONDITION_TONE = {
  sem_avarias_visiveis: 'bg-emerald-50 text-emerald-900 border-emerald-300',
  avarias_leves: 'bg-amber-50 text-amber-900 border-amber-300',
  avarias_moderadas: 'bg-orange-50 text-orange-900 border-orange-300',
  avarias_graves: 'bg-rose-50 text-rose-900 border-rose-300',
  inconclusivo: 'bg-slate-50 text-slate-800 border-slate-300'
};

/** Abaixo disso, a avaria aparece como "verificar presencialmente". */
export const LOW_CONFIDENCE = 0.5;

/** Área [ymin, xmin, ymax, xmax] (0 a 1000) em porcentagem para posicionar sobre a foto. */
export function boxStyle(box) {
  if (!Array.isArray(box) || box.length !== 4) return null;
  const [ymin, xmin, ymax, xmax] = box.map(Number);
  if (![ymin, xmin, ymax, xmax].every(Number.isFinite) || ymax <= ymin || xmax <= xmin) return null;
  return { top: `${ymin / 10}%`, left: `${xmin / 10}%`, height: `${(ymax - ymin) / 10}%`, width: `${(xmax - xmin) / 10}%` };
}

/** Avarias da mais grave para a mais leve; empate pela confiança. */
export function sortFindings(findings = []) {
  return [...findings].sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 3) - (SEVERITY_ORDER[b.severity] ?? 3) || (b.confidence || 0) - (a.confidence || 0));
}

export function countBySeverity(findings = []) {
  return findings.reduce((acc, item) => ({ ...acc, [item.severity]: (acc[item.severity] || 0) + 1 }), { leve: 0, moderada: 0, grave: 0 });
}

/** Texto curto para o campo "Observações da avaliação". */
export function findingsToNote(result, today = new Date()) {
  if (!result || result.status !== 'ok') return '';
  const date = today.toLocaleDateString('pt-BR');
  const lines = [`Scanner de avarias (IA, ${date}): ${CONDITION_LABEL[result.overallCondition] || 'Inconclusivo'}.`];
  for (const item of sortFindings(result.findings)) {
    const doubt = item.confidence < LOW_CONFIDENCE ? ' (verificar presencialmente)' : '';
    lines.push(`- ${CATEGORY_LABEL[item.category] || item.category}, ${SEVERITY_LABEL[item.severity] || item.severity}: ${item.location}, foto ${item.photo}${doubt}.${item.repair ? ` Reparo provável: ${item.repair}.` : ''}`);
  }
  if (!result.findings?.length) lines.push('- Nenhuma avaria visível nas fotos analisadas.');
  return lines.join('\n');
}

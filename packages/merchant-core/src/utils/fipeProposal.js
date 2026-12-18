/**
 * packages/merchant-core/src/utils/fipeProposal.js
 * Documento da Visão Cliente (impressão/PDF). Usa apenas o payload público da proposta.
 */

import { formatBrl } from './fipeEvaluation.js';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function buildProposalHtml(proposal) {
  const issued = new Date(proposal.issuedAt).toLocaleDateString('pt-BR');
  const expires = new Date(proposal.expiresAt).toLocaleDateString('pt-BR');
  const deductions = proposal.deductions.length
    ? `<h2>Deduções justificadas</h2><table>${proposal.deductions.map(item => `<tr><th>${escapeHtml(item.label)}</th><td>${escapeHtml(formatBrl(item.value))}</td></tr>`).join('')}</table>`
    : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Proposta de avaliação</title>
<style>
  body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#3f2d10;background:#fffdf7;margin:0;padding:32px}
  header{border-bottom:2px solid #d8bd85;padding-bottom:12px;margin-bottom:24px}
  h1{font-size:20px;margin:0 0 4px}
  h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#8a6a3a;margin:24px 0 8px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #efe1c4}
  th{font-weight:600;color:#5b3a12}
  td{text-align:right;font-variant-numeric:tabular-nums}
  .total{margin-top:24px;border:1px solid #d8bd85;border-radius:12px;padding:16px;background:#fdf3df}
  .total span{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#8a6a3a}
  .total strong{font-size:24px}
  footer{margin-top:28px;font-size:11px;color:#8a6a3a;line-height:1.5}
</style></head><body>
<header><h1>${escapeHtml(proposal.title)}</h1><p>${escapeHtml(proposal.storeName || '')}</p></header>
<h2>Veículo avaliado</h2>
<table>
  <tr><th>Veículo</th><td>${escapeHtml(proposal.vehicle.description || '—')}</td></tr>
  <tr><th>Ano</th><td>${escapeHtml(proposal.vehicle.years || '—')}</td></tr>
  <tr><th>Quilometragem</th><td>${escapeHtml(proposal.vehicle.km || '—')}</td></tr>
  <tr><th>Placa</th><td>${escapeHtml(proposal.vehicle.plate || '—')}</td></tr>
  <tr><th>Referência FIPE</th><td>${escapeHtml(formatBrl(proposal.fipe.value))}${proposal.fipe.month ? ` · ${escapeHtml(proposal.fipe.month)}` : ''}</td></tr>
</table>
${deductions}
<div class="total"><span>Valor líquido da proposta</span><strong>${escapeHtml(formatBrl(proposal.netProposal))}</strong></div>
<footer>
  Emitida em ${escapeHtml(issued)} · válida por ${escapeHtml(String(proposal.validityDays))} dias (até ${escapeHtml(expires)}).<br>
  ${escapeHtml(proposal.condition)}
</footer>
</body></html>`;
}

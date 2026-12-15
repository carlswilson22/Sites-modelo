/**
 * packages/merchant-core/src/components/contracts/ContractPreviewPane.jsx
 * Pré-visualização e leitura estruturada de contratos 100% em JSX escapado (sem dangerouslySetInnerHTML).
 */
import React from 'react';
import { AlertTriangle, FileText } from 'lucide-react';
import { formatCentsBRL, formatDateBR } from '../../utils/contractRules';

export function ContractPreviewPane({
  model,
  editableClauses = false,
  clauseOverrides = {},
  onClauseChange,
  fieldErrors = {}
}) {
  if (!model) return null;

  return (
    <article
      aria-label={`Visualização do documento ${model.documentTitle}`}
      className="bg-white text-slate-900 border border-slate-300 rounded-xl p-4 sm:p-6 space-y-4 shadow-sm text-sm leading-relaxed"
    >
      <header className="text-center border-b-2 border-slate-900 pb-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          {model.code === 'PRÉVIA' ? 'Pré-visualização antes da emissão' : `Documento nº ${model.code}`}
        </p>
        <h4 className="text-base sm:text-lg font-bold uppercase text-slate-900 mt-1">
          {model.seller.legalName || model.seller.tradeName}
        </h4>
        <p className="text-xs text-slate-600 mt-1">
          {model.seller.cnpj ? `CNPJ: ${model.seller.cnpj} · ` : ''}
          {formatDateBR(model.closing.signatureDate)}
        </p>
      </header>

      <h5 className="text-center text-sm sm:text-base font-bold uppercase text-slate-900">
        {model.documentTitle}
      </h5>

      <section className="space-y-2 text-xs sm:text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3">
        <p>
          <strong>VENDEDOR(A):</strong> {model.seller.legalName}
          {model.seller.cnpj ? `, inscrita no CNPJ nº ${model.seller.cnpj}` : ''}
          {model.seller.address ? `, com sede em ${model.seller.address}` : ''}
          {model.seller.responsibleName ? `, neste ato representada por ${model.seller.responsibleName}` : ''}.
        </p>
        <p>
          <strong>COMPRADOR(A):</strong> {model.buyer.name},{' '}
          {model.buyer.documentType === 'cnpj' ? 'CNPJ' : 'CPF'} nº {model.buyer.cpfCnpj}
          {model.buyer.rg ? `, RG nº ${model.buyer.rg}${model.buyer.rgIssuer ? ` (${model.buyer.rgIssuer})` : ''}` : ''}
          {model.buyer.maritalStatus ? `, ${model.buyer.maritalStatus}` : ''}
          {model.buyer.profession ? `, ${model.buyer.profession}` : ''}, telefone {model.buyer.phone}
          {model.buyer.email ? `, e-mail ${model.buyer.email}` : ''}, residente/sediado em {model.buyer.formattedAddress}.
        </p>
        <p>
          <strong>VEÍCULO:</strong> {model.vehicle.brand} {model.vehicle.model}
          {model.vehicle.version ? ` ${model.vehicle.version}` : ''} · Ano {model.vehicle.yearFab}/{model.vehicle.yearModel} ·
          Placa {model.vehicle.plate} · RENAVAM {model.vehicle.renavam} · Chassi {model.vehicle.chassis} ·
          Cor {model.vehicle.color} · Combustível {model.vehicle.fuel} · {Number(model.vehicle.km).toLocaleString('pt-BR')} km ·{' '}
          {model.vehicle.keysCount} chave(s).
        </p>
        {model.documentType !== 'vistoria_simples' && (
          <p>
            <strong>VALOR DA OPERAÇÃO:</strong> {formatCentsBRL(model.commercial.totalCents)}
            {model.commercial.depositCents > 0 ? ` · Sinal: ${formatCentsBRL(model.commercial.depositCents)} · Saldo: ${formatCentsBRL(model.commercial.balanceCents)}` : ''}
          </p>
        )}
      </section>

      <div className="space-y-3">
        {model.clauses.map(clause => {
          const currentText = clauseOverrides[clause.key] ?? clause.body;
          const err = fieldErrors[`clauses.${clause.key}`];
          return (
            <section key={clause.key} className="space-y-1.5">
              <h6 className="text-xs sm:text-sm font-bold text-slate-900 border-b border-slate-300 pb-1">
                {clause.title}
              </h6>
              {editableClauses && clause.editable ? (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Ajustar redação da cláusula (opcional, texto simples)
                  </label>
                  <textarea
                    rows={3}
                    value={currentText}
                    onChange={e => onClauseChange?.(clause.key, e.target.value)}
                    aria-invalid={Boolean(err)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                  {err && <p role="alert" className="text-xs text-rose-700 mt-1">{err}</p>}
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-slate-800 whitespace-pre-line">{clause.body}</p>
              )}
            </section>
          );
        })}
      </div>

      {model.includeInspection && (
        <section className="space-y-2 pt-2">
          <h6 className="text-xs sm:text-sm font-bold text-slate-900 border-b border-slate-300 pb-1">
            ANEXO — CHECKLIST DE VISTORIA E ESTADO DE ENTREGA
          </h6>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 px-2 py-1.5 text-left text-slate-900">Item</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left text-slate-900">Situação</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left text-slate-900">Observação</th>
                </tr>
              </thead>
              <tbody>
                {model.inspectionSummary.map(item => (
                  <tr key={item.key}>
                    <td className="border border-slate-300 px-2 py-1 text-slate-800">{item.label}</td>
                    <td className="border border-slate-300 px-2 py-1 text-slate-800 font-medium">{item.statusLabel}</td>
                    <td className="border border-slate-300 px-2 py-1 text-slate-700">{item.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {model.inspectionGeneralNotes && (
            <p className="text-xs text-slate-800">
              <strong>Observações gerais de avarias:</strong> {model.inspectionGeneralNotes}
            </p>
          )}
        </section>
      )}

      <div className="pt-2 text-xs sm:text-sm text-slate-800">
        <p>{model.closing.signaturePlace}, {formatDateBR(model.closing.signatureDate)}.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-6">
          <div className="border-t border-slate-400 pt-2 text-center text-xs">
            <strong className="text-slate-900">{model.seller.legalName || model.seller.tradeName}</strong>
            <div className="text-slate-600">Vendedor(a)</div>
          </div>
          <div className="border-t border-slate-400 pt-2 text-center text-xs">
            <strong className="text-slate-900">{model.buyer.name}</strong>
            <div className="text-slate-600">Comprador(a)</div>
          </div>
        </div>
        {Array.isArray(model.closing.witnesses) && model.closing.witnesses.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-6">
            {model.closing.witnesses.map((w, idx) => (
              <div key={`${w.name}-${idx}`} className="border-t border-slate-400 pt-2 text-center text-xs">
                <strong className="text-slate-900">Testemunha {idx + 1}: {w.name}</strong>
                <div className="text-slate-600">Doc.: {w.document}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <footer className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <span>{model.legalDisclaimer}</span>
      </footer>
    </article>
  );
}

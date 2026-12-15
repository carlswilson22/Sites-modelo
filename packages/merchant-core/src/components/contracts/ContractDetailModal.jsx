/**
 * packages/merchant-core/src/components/contracts/ContractDetailModal.jsx
 * Modal de exibição, impressão limpa (@media print), compartilhamento WhatsApp
 * sem dados pessoais sensíveis e cancelamento auditado de contrato emitido.
 */
import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, FileText, Loader2, Printer, Share2, X, XCircle } from 'lucide-react';
import { MerchantModalTransition } from '../common/MerchantModalTransition';
import { ContractPreviewPane } from './ContractPreviewPane';
import { renderStructuredContractHtml } from '../../utils/contractRules';
import { printDocument } from '../../utils/printDocument';

export function ContractDetailModal({
  open,
  detail,
  loading = false,
  canCancel = false,
  vehicleStatusUpdate = null,
  onClose,
  onCancelContract
}) {
  const [printError, setPrintError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  const contract = detail?.contract || null;
  const model = detail?.model || null;

  const handlePrint = () => {
    if (!model && !detail?.html) return;
    setPrintError('');
    try {
      const html = model ? renderStructuredContractHtml(model) : detail.html;
      printDocument(html, model?.documentTitle || contract?.code || 'Documento');
    } catch (err) {
      setPrintError(err?.message || 'Não foi possível preparar a impressão.');
    }
  };

  const whatsappUrl = (() => {
    if (!model || model.documentType === 'recibo_sinal' || !model.whatsappMessage) return null;
    const rawDigits = String(model.buyer?.phone || '').replace(/\D/g, '');
    if (rawDigits.length < 10) return null;
    const intlDigits = rawDigits.startsWith('55') ? rawDigits : `55${rawDigits}`;
    return `https://wa.me/${intlDigits}?text=${encodeURIComponent(model.whatsappMessage)}`;
  })();

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!contract || cancelling) return;
    setCancelError('');
    const trimmed = cancelReason.trim();
    if (trimmed.length < 5) {
      setCancelError('Informe o motivo do cancelamento com pelo menos 5 caracteres.');
      return;
    }
    setCancelling(true);
    try {
      await onCancelContract(contract.id, trimmed);
      setCancelOpen(false);
      setCancelReason('');
    } catch (err) {
      setCancelError(err?.message || 'Não foi possível cancelar o documento.');
    } finally {
      setCancelling(false);
    }
  };

  const statusUpdateBanner = vehicleStatusUpdate?.newStatus === 'vendido'
    ? 'Status do veículo no estoque atualizado automaticamente para Vendido.'
    : vehicleStatusUpdate?.newStatus === 'reservado'
      ? 'Status do veículo no estoque atualizado automaticamente para Reservado.'
      : null;

  return (
    <MerchantModalTransition open={open}>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={contract ? `Documento ${contract.code}` : 'Detalhes do documento'}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto print:hidden"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl my-auto">
            <div className="p-4 sm:p-5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-bold text-white text-sm sm:text-base flex items-center gap-2 truncate">
                  <FileText className="w-5 h-5 text-blue-400 shrink-0" />
                  <span>{model?.documentTitle || contract?.code || 'Documento emitido'}</span>
                </h3>
                {contract?.status === 'cancelado' && (
                  <p className="text-xs text-rose-300 mt-0.5">
                    Cancelado em histórico · Motivo: {contract.cancel_reason || 'Não informado'}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {(model || detail?.html) && (
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold text-xs hover:bg-blue-500 transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Imprimir / Salvar PDF
                  </button>
                )}
                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold text-xs hover:bg-emerald-500 transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Enviar via WhatsApp
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {canCancel && contract && contract.status !== 'cancelado' && !cancelOpen && (
                  <button
                    type="button"
                    onClick={() => { setCancelOpen(true); setCancelError(''); }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-700/60 bg-rose-950/40 text-rose-300 font-semibold text-xs hover:bg-rose-900/50 transition-colors"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Cancelar contrato
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fechar documento"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-4 bg-slate-950 flex-1">
              {statusUpdateBanner && (
                <div role="status" className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 p-3 text-xs sm:text-sm text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{statusUpdateBanner}</span>
                </div>
              )}

              {model?.documentType === 'recibo_sinal' && (
                <div role="status" className="rounded-xl border border-amber-700/60 bg-amber-950/40 p-3 text-xs sm:text-sm text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    Processo presencial obrigatório: pagamento, conferência e assinatura da via impressa do Recibo de Sinal devem ser realizados pessoalmente entre vendedor e cliente (sem envio remoto por WhatsApp).
                  </span>
                </div>
              )}

              {printError && (
                <p role="alert" className="rounded-xl border border-rose-700/60 bg-rose-950/40 p-3 text-xs sm:text-sm text-rose-300">
                  {printError}
                </p>
              )}

              {cancelOpen && (
                <form onSubmit={handleConfirmCancel} className="rounded-xl border border-rose-700/60 bg-rose-950/40 p-4 space-y-3">
                  <div className="flex items-start gap-2 text-xs sm:text-sm text-rose-300">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <strong>Confirmar cancelamento do documento {contract?.code}</strong>
                      <p className="text-xs mt-0.5">
                        O registro permanece auditável no histórico. Caso o veículo tenha sido reservado ou marcado como vendido, revise manualmente o status na aba Estoque.
                      </p>
                    </div>
                  </div>
                  <label className="block text-xs text-slate-200 font-medium">
                    Motivo do cancelamento *
                    <input
                      type="text"
                      required
                      maxLength={300}
                      value={cancelReason}
                      onChange={e => setCancelReason(e.target.value)}
                      placeholder="Ex.: Desistência formalizada pelo comprador"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                    />
                  </label>
                  {cancelError && <p role="alert" className="text-xs text-rose-300">{cancelError}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={cancelling}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
                    >
                      {cancelling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Confirmar cancelamento
                    </button>
                    <button
                      type="button"
                      onClick={() => { setCancelOpen(false); setCancelError(''); }}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Voltar
                    </button>
                  </div>
                </form>
              )}

              {loading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-300">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Carregando conteúdo do documento...</span>
                </div>
              ) : model ? (
                <ContractPreviewPane model={model} editableClauses={false} />
              ) : (
                <div className="bg-white text-slate-900 rounded-xl p-5 border border-slate-300 space-y-2 text-sm">
                  <p className="font-bold">Documento legado ({contract?.code})</p>
                  <p className="text-xs text-slate-600">
                    Este documento foi emitido antes da reestruturação. Consulte os parâmetros registrados:
                  </p>
                  <pre className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 overflow-x-auto">
                    {JSON.stringify(detail?.terms || {}, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </MerchantModalTransition>
  );
}

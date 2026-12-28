import React, { useState } from 'react';
import { X, AlertTriangle, CheckCircle2, Archive, RotateCcw, CalendarClock, FileCheck2 } from 'lucide-react';
import { toStoreIsoDate } from '../../utils/vehicles';
import { PortalModal } from '../common/PortalModal';

const inputCls = 'mt-1 w-full rounded-xl border border-[#e2cfa4] bg-white px-3 py-2 text-sm text-[#4a3413] focus:border-[#7a4a12] focus:outline-none focus:ring-2 focus:ring-[#f3e2b8]';
const labelCls = 'block text-xs font-semibold text-[#5b3a12]';

export function VehicleTransitionModal({ modal, onClose, onConfirmTransition, onSwitchToArchive }) {
  const vehicle = modal?.vehicle;
  const action = modal?.action;

  const [clientName, setClientName] = useState(() => String(vehicle?.reservation_data?.client_name || ''));
  const [expiresAt, setExpiresAt] = useState(() => vehicle?.reservation_data?.expires_at || toStoreIsoDate(Date.now() + 3 * 86400000));
  const [depositAmount, setDepositAmount] = useState(() => (
    vehicle?.reservation_data?.deposit_amount ? String(vehicle.reservation_data.deposit_amount) : ''
  ));
  const [hasDepositReceipt, setHasDepositReceipt] = useState(() => Boolean(vehicle?.reservation_data?.has_deposit_receipt));
  const [saleDate, setSaleDate] = useState(() => toStoreIsoDate());
  const [salePrice, setSalePrice] = useState(() => String(vehicle?.price ?? vehicle?.preco ?? ''));
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('PIX / Transferência');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!modal || !vehicle) return null;

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await onConfirmTransition(vehicle, {
        action,
        client_name: clientName,
        expires_at: expiresAt,
        deposit_amount: Number(depositAmount) || 0,
        has_deposit_receipt: hasDepositReceipt,
        sold_at: saleDate ? `${saleDate}T12:00:00-03:00` : undefined,
        sale_price: salePrice,
        buyer_name: buyerName,
        buyer_phone: buyerPhone,
        seller_name: sellerName,
        payment_method: paymentMethod,
        returned_at: toStoreIsoDate(),
        reason
      });
      onClose();
    } catch (failure) {
      setError(failure.message || 'Não foi possível concluir a alteração.');
    } finally {
      setBusy(false);
    }
  };

  const titles = {
    delete_blocked: 'Exclusão Bloqueada — Veículo com Histórico',
    reservar: 'Marcar Veículo como Reservado',
    vender: 'Registrar Venda do Veículo',
    devolver: 'Devolver Veículo ao Dono / Parceiro',
    arquivar: 'Arquivar / Inativar Veículo'
  };

  return (
    <PortalModal open={Boolean(modal && vehicle)} onClose={onClose} ariaLabel={titles[action] || 'Transição do veículo'} maxWidthClass="max-w-lg">
      <div className="w-full overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-[#e8d5a8] bg-[#fdf3df] px-5 py-4">
          <h3 className="font-bold text-base text-[#4a3413]">{titles[action]}</h3>
          <button type="button" onClick={onClose} aria-label="Fechar janela de ação" className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl border border-[#d8bd85] bg-white text-[#6b4310]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl border border-[#e2cfa4] bg-white p-3 text-xs">
            <strong className="text-sm text-[#4a3413]">{vehicle.title || vehicle.nome}</strong>
            <span className="ml-2 text-[#7a5a2e]">{vehicle.plate || 'Sem placa'} · {Number(vehicle.price || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
          </div>

          {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}

          {action === 'delete_blocked' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-2">
                <div className="flex items-center gap-2 font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  A exclusão definitiva foi bloqueada para preservar a auditoria e os saldos da DRE.
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  {(modal.reasons || []).map(item => <li key={item}>{item}</li>)}
                </ul>
              </div>
              <p className="text-xs text-[#5b3a12]">Você pode arquivar/inativar o veículo para retirá-lo da vitrine e do pátio ativo mantendo todos os registros intactos.</p>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="rounded-xl border border-[#d8bd85] bg-white px-4 py-2 text-xs font-semibold text-[#6b4310]">Cancelar</button>
                <button type="button" onClick={() => onSwitchToArchive(vehicle)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#7a4a12] hover:bg-[#5f3a0e] px-4 py-2 text-xs font-semibold text-[#fff8ea]">
                  <Archive className="w-4 h-4" /> Arquivar / Inativar
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              {action === 'reservar' && (
                <>
                  <p className="text-xs text-[#7a5a2e] flex items-center gap-1.5"><CalendarClock className="w-4 h-4 text-[#7a4a12]" /> Será gerado um lembrete automático na Agenda para acompanhar o vencimento da reserva.</p>
                  <div><label className={labelCls}>Cliente / Contato interessado (opcional)<input type="text" value={clientName} onChange={e => setClientName(e.target.value)} className={inputCls} placeholder="Nome do cliente" /></label></div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className={labelCls}>Expiração da reserva<input type="date" required value={expiresAt} onChange={e => setExpiresAt(e.target.value)} className={inputCls} /></label></div>
                    <div><label className={labelCls}>Valor do sinal (R$)<input type="number" min="0" step="0.01" value={depositAmount} onChange={e => setDepositAmount(e.target.value)} className={inputCls} placeholder="5000" /></label></div>
                  </div>
                  <label className="flex items-start gap-2.5 rounded-xl border border-[#e2cfa4] bg-white p-3 text-xs text-[#4a3413] cursor-pointer">
                    <input
                      type="checkbox"
                      data-reservation-deposit-receipt
                      checked={hasDepositReceipt}
                      onChange={e => setHasDepositReceipt(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#d8bd85]"
                    />
                    <span className="space-y-0.5">
                      <span className="flex items-center gap-1.5 font-semibold text-[#4a3413]">
                        <FileCheck2 className="h-3.5 w-3.5 text-[#7a4a12]" aria-hidden="true" />
                        Recibo de sinal já emitido / assinado com o cliente
                      </span>
                      <span className="block text-[11px] text-[#7a5a2e]">
                        Ajuda a equipe a identificar rapidamente reservas já formalizadas.
                      </span>
                    </span>
                  </label>
                </>
              )}

              {action === 'vender' && (
                <>
                  <p className="text-xs text-[#7a5a2e] flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-[#4a3413]" /> O veículo sairá do estoque ativo, pausará automaticamente na Central OLX e alimentará a DRE e Contatos. A garantia legal de 90 dias passa a ser acompanhada.</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className={labelCls}>Data da venda *<input type="date" required value={saleDate} onChange={e => setSaleDate(e.target.value)} className={inputCls} /></label></div>
                    <div><label className={labelCls}>Valor final fechado (R$) *<input type="number" required min="0.01" step="0.01" value={salePrice} onChange={e => setSalePrice(e.target.value)} className={inputCls} /></label></div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className={labelCls}>Comprador (Contatos)<input type="text" value={buyerName} onChange={e => setBuyerName(e.target.value)} className={inputCls} placeholder="Nome completo" /></label></div>
                    <div><label className={labelCls}>Telefone do comprador<input type="text" value={buyerPhone} onChange={e => setBuyerPhone(e.target.value)} className={inputCls} placeholder="(11) 99999-0000" /></label></div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className={labelCls}>Vendedor responsável<input type="text" value={sellerName} onChange={e => setSellerName(e.target.value)} className={inputCls} placeholder="Nome do vendedor" /></label></div>
                    <div>
                      <label className={labelCls}>Condição de pagamento</label>
                      <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} className={inputCls}>
                        <option>PIX / Transferência</option>
                        <option>Financiamento Bancário</option>
                        <option>Troca + Diferença</option>
                        <option>Consórcio / Carta de Crédito</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {(action === 'devolver' || action === 'arquivar') && (
                <>
                  <p className="text-xs text-[#7a5a2e] flex items-center gap-1.5">
                    {action === 'devolver' ? <RotateCcw className="w-4 h-4 text-[#7a4a12]" /> : <Archive className="w-4 h-4 text-[#7a4a12]" />}
                    {action === 'devolver'
                      ? 'Retira da vitrine e pausa na Central OLX sem contabilizar venda na DRE.'
                      : 'Retira o veículo da vitrine e do estoque ativo mantendo todo o histórico financeiro e comercial.'}
                  </p>
                  <div>
                    <label className={labelCls}>Motivo obrigatório *</label>
                    <textarea required minLength={3} maxLength={300} rows={3} value={reason} onChange={e => setReason(e.target.value)} className={inputCls} placeholder="Descreva o motivo..." />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-[#e8d5a8]">
                <button type="button" onClick={onClose} disabled={busy} className="rounded-xl border border-[#d8bd85] bg-white px-4 py-2 text-xs font-semibold text-[#6b4310]">Cancelar</button>
                <button type="submit" disabled={busy} className="rounded-xl bg-[#7a4a12] hover:bg-[#5f3a0e] px-4 py-2 text-xs font-semibold text-[#fff8ea] disabled:opacity-50">
                  {busy ? 'Processando…' : 'Confirmar alteração'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </PortalModal>
  );
}

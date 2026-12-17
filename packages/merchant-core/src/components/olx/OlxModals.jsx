import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { MerchantModalTransition } from '../common/MerchantModalTransition';
import { useDialog } from '../common/useDialog';
import { listingCompleteness, vehicleOrigin, vehicleTitle } from '../../utils/olxListings.js';
import { olxField, olxGhost, olxPrimary, olxSecondary } from './olxTheme.js';

const shell = 'fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm';
const panel = 'my-auto flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-[#e8d5a8] bg-[#fffaf0] shadow-2xl';

function Header({ title, subtitle, onClose }) {
  return <div className="flex items-start justify-between gap-3 border-b border-[#f0e2c4] p-4 sm:p-5">
    <div className="min-w-0"><h2 className="text-base font-bold text-[#4a3413]">{title}</h2>{subtitle && <p className="mt-1 text-xs text-[#7a5a2e]">{subtitle}</p>}</div>
    <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg border border-[#e2cfa4] p-1.5 text-[#6b4310] hover:bg-[#fdf3df]"><X aria-hidden="true" className="h-4 w-4" /></button>
  </div>;
}

function PublishReview({ vehicle, settings, onClose, onConfirm }) {
  const ref = useDialog(onClose);
  const { ready, pending } = listingCompleteness(vehicle, settings);
  const consigned = vehicleOrigin(vehicle) === 'Consignado';
  const [authorized, setAuthorized] = useState(!consigned);
  const blockers = pending.filter(item => ['price', 'photos', 'status'].includes(item.key));
  const blocked = blockers.length > 0 || !authorized;
  return <div role="dialog" aria-modal="true" aria-label="Revisar e publicar na OLX" ref={ref} className={shell}>
    <div data-olx-publish-review className={`${panel} max-w-lg`}>
      <Header title="Revisar e publicar na OLX" subtitle={vehicleTitle(vehicle)} onClose={onClose} />
      <div className="space-y-3 overflow-y-auto p-4 sm:p-5">
        <ul className="space-y-1 text-sm">
          {ready ? <li className="flex items-center gap-2 text-emerald-700"><CheckCircle2 aria-hidden="true" className="h-4 w-4" />Todos os itens obrigatórios estão preenchidos.</li>
            : pending.map(item => <li key={item.key} className="flex items-center gap-2 text-amber-900"><AlertTriangle aria-hidden="true" className="h-4 w-4" />Falta: {item.label}</li>)}
        </ul>
        {consigned && <label className="flex items-start gap-2 rounded-xl border border-[#d8bd85] bg-[#fdf3df] p-3 text-sm text-[#6b4310]">
          <input type="checkbox" checked={authorized} onChange={event => setAuthorized(event.target.checked)} className="mt-0.5" />
          <span>Confirmo que existe autorização ativa de anúncio no contrato de consignação deste veículo.</span>
        </label>}
        {!ready && <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          {blocked ? 'A publicação fica bloqueada até regularizar os itens obrigatórios no estoque.' : 'Você pode publicar agora, mas complete as pendências para o anúncio render mais contatos.'}
        </p>}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-[#f0e2c4] p-4">
        <button type="button" onClick={onClose} className={olxSecondary}>Cancelar</button>
        <button type="button" onClick={onConfirm} disabled={blocked} className={olxPrimary}>Confirmar publicação</button>
      </div>
    </div>
  </div>;
}

function DisconnectConfirm({ onClose, onConfirm }) {
  const ref = useDialog(onClose);
  return <div role="dialog" aria-modal="true" aria-label="Desconectar conta OLX" ref={ref} className={shell}>
    <div className={`${panel} max-w-md`}>
      <Header title="Desconectar conta OLX" subtitle="A ação interrompe publicações e o recebimento de leads." onClose={onClose} />
      <div className="space-y-2 p-4 text-sm text-[#5b3a12] sm:p-5">
        <p>Os anúncios deixam de ser sincronizados e novas mensagens não chegam mais ao painel.</p>
        <p>Os anúncios e as conversas já registrados ficam guardados neste navegador.</p>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-[#f0e2c4] p-4">
        <button type="button" onClick={onClose} className={olxSecondary}>Cancelar</button>
        <button type="button" onClick={onConfirm} className={olxPrimary}>Confirmar desconexão</button>
      </div>
    </div>
  </div>;
}

export function OlxPublishReviewModal({ open, vehicle, settings, onClose, onConfirm }) {
  return <MerchantModalTransition open={open}>{open && vehicle && <PublishReview vehicle={vehicle} settings={settings} onClose={onClose} onConfirm={onConfirm} />}</MerchantModalTransition>;
}

export function OlxDisconnectModal({ open, onClose, onConfirm }) {
  return <MerchantModalTransition open={open}>{open && <DisconnectConfirm onClose={onClose} onConfirm={onConfirm} />}</MerchantModalTransition>;
}

export { Header as OlxModalHeader, shell as olxModalShell, panel as olxModalPanel, olxField, olxGhost };

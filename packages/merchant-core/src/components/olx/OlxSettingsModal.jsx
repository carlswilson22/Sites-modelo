import React, { useState } from 'react';
import { MerchantModalTransition } from '../common/MerchantModalTransition';
import { useDialog } from '../common/useDialog';
import { OLX_MODES, normalizeOlxSettings } from '../../utils/olxSettings.js';
import { OlxModalHeader, olxModalPanel, olxModalShell } from './OlxModals.jsx';
import { olxField, olxPrimary, olxSecondary, time } from './olxTheme.js';

function SettingsForm({ settings, auditLog, onClose, onSave }) {
  const ref = useDialog(onClose);
  const [draft, setDraft] = useState(() => normalizeOlxSettings(settings));
  const patch = (key, value) => setDraft(previous => ({ ...previous, [key]: value }));
  const patchSla = (key, value) => setDraft(previous => ({ ...previous, sla: { ...previous.sla, [key]: value } }));
  const patchReply = (index, key, value) => setDraft(previous => ({
    ...previous,
    quickReplies: previous.quickReplies.map((item, position) => position === index ? { ...item, [key]: value } : item),
  }));
  return <div role="dialog" aria-modal="true" aria-label="Configurações e logs da Central OLX" ref={ref} className={olxModalShell}>
    <div data-olx-settings className={`${olxModalPanel} max-w-3xl`}>
      <OlxModalHeader title="Configurações e Logs" subtitle="Parâmetros da loja, automação segura e trilha de auditoria." onClose={onClose} />
      <div className="space-y-5 overflow-y-auto p-4 sm:p-5">
        <section className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-[#5b3a12]">Ambiente
            <select value={draft.mode} onChange={event => patch('mode', event.target.value)} className={olxField}>
              <option value={OLX_MODES.simulacao}>Simulação / Homologação</option>
              <option value={OLX_MODES.oficial}>API Oficial (OAuth 2.0 + Webhooks)</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-[#5b3a12]">Cota de anúncios do plano
            <input type="number" min="1" value={draft.adQuota} onChange={event => patch('adQuota', event.target.value)} className={olxField} />
          </label>
          <label className="block text-sm font-medium text-[#5b3a12]">Mínimo de fotos por anúncio
            <input type="number" min="1" value={draft.minPhotos} onChange={event => patch('minPhotos', event.target.value)} className={olxField} />
          </label>
          <label className="block text-sm font-medium text-[#5b3a12]">Meta de 1ª resposta (minutos)
            <input type="number" min="1" value={draft.sla.firstResponseMinutes} onChange={event => patchSla('firstResponseMinutes', event.target.value)} className={olxField} />
          </label>
          <label className="block text-sm font-medium text-[#5b3a12]">Alerta de SLA (minutos)
            <input type="number" min="0" value={draft.sla.warnMinutes} onChange={event => patchSla('warnMinutes', event.target.value)} className={olxField} />
          </label>
          <label className="block text-sm font-medium text-[#5b3a12]">Horário de atendimento
            <span className="mt-1 flex items-center gap-2">
              <input type="time" value={draft.sla.businessStart} onChange={event => patchSla('businessStart', event.target.value)} className={olxField} />
              <input type="time" value={draft.sla.businessEnd} onChange={event => patchSla('businessEnd', event.target.value)} className={olxField} />
            </span>
          </label>
        </section>

        <label className="flex items-start gap-2 rounded-xl border border-[#d8bd85] bg-[#fdf3df] p-3 text-sm text-[#6b4310]">
          <input type="checkbox" checked={draft.autoPauseOnSold} onChange={event => patch('autoPauseOnSold', event.target.checked)} className="mt-0.5" />
          <span>Pausar/remover anúncio automaticamente na OLX quando o veículo for marcado como Vendido, Reservado ou Consignação Encerrada.</span>
        </label>

        <section className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className="block text-sm font-medium text-[#5b3a12]">URL do webhook
            <input value={draft.webhook.url} onChange={event => patch('webhook', { ...draft.webhook, url: event.target.value })} placeholder="https://" className={olxField} />
          </label>
          <label className="flex items-end gap-2 pb-2 text-sm font-medium text-[#5b3a12]">
            <input type="checkbox" checked={draft.webhook.enabled} onChange={event => patch('webhook', { ...draft.webhook, enabled: event.target.checked })} />
            Webhook ativo
          </label>
        </section>

        <section>
          <h3 className="text-sm font-bold text-[#4a3413]">Respostas rápidas</h3>
          <div className="mt-2 space-y-2">
            {draft.quickReplies.map((item, index) => <div key={item.id} className="grid gap-2 sm:grid-cols-[10rem_1fr]">
              <input value={item.label} onChange={event => patchReply(index, 'label', event.target.value)} aria-label={`Rótulo do modelo ${index + 1}`} className={olxField} />
              <input value={item.text} onChange={event => patchReply(index, 'text', event.target.value)} aria-label={`Texto do modelo ${index + 1}`} className={olxField} />
            </div>)}
          </div>
        </section>

        <section>
          <h3 className="text-sm font-bold text-[#4a3413]">Histórico de sincronização e auditoria</h3>
          {!auditLog.length ? <p className="mt-1 text-xs text-[#7a5a2e]">Nenhum evento registrado ainda.</p>
            : <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto text-xs text-[#5b3a12]">
              {auditLog.map(entry => <li key={entry.id} className="border-b border-[#f0e2c4] py-1">{time(entry.at)} · <strong>{entry.message}</strong>{entry.detail ? ` — ${entry.detail}` : ''}</li>)}
            </ul>}
        </section>

        <p className="rounded-xl border border-[#e2cfa4] bg-[#fdf3df] px-3 py-2 text-xs text-[#7a5a2e]">
          O uso em produção depende de credenciais e homologação na API oficial do Grupo OLX. O armazenamento de dados pessoais de compradores segue a LGPD, com opção de anonimizar ou excluir o lead mediante solicitação.
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-[#f0e2c4] p-4">
        <button type="button" onClick={onClose} className={olxSecondary}>Fechar</button>
        <button type="button" onClick={() => onSave(draft)} className={olxPrimary}>Salvar parâmetros</button>
      </div>
    </div>
  </div>;
}

export function OlxSettingsModal({ open, settings, auditLog = [], onClose, onSave }) {
  return <MerchantModalTransition open={open}>{open && <SettingsForm settings={settings} auditLog={auditLog} onClose={onClose} onSave={onSave} />}</MerchantModalTransition>;
}

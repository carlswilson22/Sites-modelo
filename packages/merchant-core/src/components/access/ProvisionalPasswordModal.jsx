import React, { useState } from 'react';
import { AlertTriangle, Check, Copy, KeyRound, ShieldCheck } from 'lucide-react';

export function ProvisionalPasswordModal({ modal, onClose }) {
  const [copied, setCopied] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);

  if (!modal) return null;

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(modal.temporaryPassword);
      }
      setCopied(true);
    } catch {
      setCopied(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="provisional-pwd-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-amber-500/40 bg-slate-900 p-6 shadow-2xl space-y-5 text-slate-100">
        <div className="flex items-start gap-3">
          <KeyRound className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h2 id="provisional-pwd-title" className="text-lg font-bold text-white">{modal.title}</h2>
            <p className="text-sm text-slate-300">
              Colaborador: <strong>{modal.userName}</strong> ({modal.userEmail})
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-3.5 flex items-start gap-2.5 text-xs text-amber-200 leading-5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" aria-hidden="true" />
          <span>
            <strong>Exibição única:</strong> copie esta senha provisória agora e envie em canal seguro para o colaborador. Por segurança, ela não poderá ser visualizada novamente e precisará ser trocada no primeiro acesso.
          </span>
        </div>

        <div className="rounded-xl border border-slate-700 bg-slate-950 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <code className="text-base font-mono font-bold tracking-wider text-emerald-300 break-all" data-testid="provisional-password-value">
            {modal.temporaryPassword}
          </code>
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-3.5 py-2 text-xs font-semibold text-white shrink-0"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
            {copied ? 'Senha copiada!' : 'Copiar senha'}
          </button>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={e => setAcknowledged(e.target.checked)}
            className="mt-0.5 rounded border-slate-600"
          />
          <span>Confirmo que copiei e repassarei esta senha provisória com segurança antes de fechar.</span>
        </label>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!acknowledged}
            onClick={onClose}
            className="min-h-11 inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed px-5 py-2.5 text-sm font-semibold text-white"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            Concluir e fechar
          </button>
        </div>
      </div>
    </div>
  );
}

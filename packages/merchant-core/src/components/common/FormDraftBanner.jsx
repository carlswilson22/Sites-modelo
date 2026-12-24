/**
 * packages/merchant-core/src/components/common/FormDraftBanner.jsx
 * Indicador discreto de rascunho automático com ação de descarte confirmado.
 */
import React from 'react';
import { RotateCcw, Save } from 'lucide-react';

export function FormDraftBanner({ hasDraft, quotaWarning, onDiscard, className = '' }) {
  if (!hasDraft && !quotaWarning) return null;

  return (
    <div
      data-draft-banner
      role="status"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e0cba0] bg-[#fffaf0] px-3 py-2 text-xs text-[#5b3a12] ${className}`}
    >
      <span className="inline-flex items-center gap-1.5 font-medium">
        <Save className="h-3.5 w-3.5 shrink-0 text-[#7a4a12]" aria-hidden="true" />
        {quotaWarning
          ? 'Armazenamento do navegador cheio: salve ou finalize o envio para não perder os dados.'
          : 'Rascunho salvo automaticamente'}
      </span>
      {hasDraft && onDiscard && (
        <button
          type="button"
          onClick={onDiscard}
          className="inline-flex items-center gap-1 rounded-lg border border-[#d8bd85] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6b4310] hover:bg-[#fdf3df]"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Descartar rascunho
        </button>
      )}
    </div>
  );
}

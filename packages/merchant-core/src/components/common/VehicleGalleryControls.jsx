import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function VehicleGalleryControls({ count, index, onPrevious, onNext }) {
  return <div className="flex items-center justify-center gap-3 py-1 text-sm text-slate-300">
    {count > 1 && <button type="button" onClick={onPrevious} aria-label="Foto anterior" className="min-h-11 min-w-11 rounded-full border border-slate-600 flex items-center justify-center hover:bg-slate-800"><ChevronLeft aria-hidden="true" className="w-5 h-5" /></button>}
    <span role="status" aria-live="polite">{count ? `Foto ${index + 1} de ${count}` : 'Sem fotos cadastradas'}</span>
    {count > 1 && <button type="button" onClick={onNext} aria-label="Próxima foto" className="min-h-11 min-w-11 rounded-full border border-slate-600 flex items-center justify-center hover:bg-slate-800"><ChevronRight aria-hidden="true" className="w-5 h-5" /></button>}
  </div>;
}

import React from 'react';
import { Scale } from 'lucide-react';

export function CompareVehicleButton({ selected, onClick }) {
  return <button type="button" onClick={onClick} aria-pressed={Boolean(selected)} aria-label={selected ? 'Remover da comparação' : 'Comparar este veículo'} className={`min-w-11 min-h-11 rounded-full inline-flex items-center justify-center border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 ${selected ? 'bg-blue-600 border-blue-600 text-white' : 'border-cyan-500/40 text-cyan-400'}`}><Scale aria-hidden="true" className="w-4 h-4" /></button>;
}

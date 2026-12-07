import React from 'react';
import { Cog, Fuel, Zap } from 'lucide-react';
import { vehicleCardFacts } from '../../utils/storeExperience';

export function VehicleCardFacts({ vehicle, aligned = false, plain = false }) {
  const icons = [Fuel, Cog, Zap];
  return <dl className={`${aligned ? 'grid grid-cols-3 items-start' : 'flex flex-wrap'} gap-1.5 mt-3 mb-4 text-xs`}>
    {vehicleCardFacts(vehicle).map((fact, index) => {
      if (fact.value === 'Não informado') return null;
      const Icon = icons[index];
      return <div key={fact.label} style={aligned ? { gridColumn: index + 1 } : undefined} className={`inline-flex min-w-0 max-w-full items-center gap-1.5 text-slate-300 ${plain ? '' : 'rounded-full border border-slate-700/60 bg-slate-800/90 px-2.5 py-1.5'} ${aligned ? 'w-full' : ''}`}>
        <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
        <dt className="sr-only">{fact.label}</dt><dd className="min-w-0 break-words">{fact.value}</dd>
      </div>;
    })}
  </dl>;
}

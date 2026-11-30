import React from 'react';
import { Cog, Fuel, Zap } from 'lucide-react';
import { vehicleCardFacts } from '../../utils/storeExperience';

export function VehicleCardFacts({ vehicle }) {
  const icons = [Fuel, Cog, Zap];
  return <dl className="flex flex-wrap gap-1.5 mt-3 mb-4 text-xs">
    {vehicleCardFacts(vehicle).map((fact, index) => {
      if (fact.value === 'Não informado') return null;
      const Icon = icons[index];
      return <div key={fact.label} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-700/60 bg-slate-800/90 px-2.5 py-1.5 text-slate-300">
        <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
        <dt className="sr-only">{fact.label}</dt><dd className="break-words">{fact.value}</dd>
      </div>;
    })}
  </dl>;
}

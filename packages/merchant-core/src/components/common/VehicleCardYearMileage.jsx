import React from 'react';
import { CalendarDays, Gauge } from 'lucide-react';

export function VehicleCardYearMileage({ year, mileage, plain = false }) {
  const itemClass = plain ? 'inline-flex items-center gap-1 whitespace-nowrap' : 'inline-flex items-center gap-1 rounded-full border border-slate-700/60 bg-slate-800/90 px-2 py-1 whitespace-nowrap';
  return <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
    <span className={itemClass}>
      <CalendarDays aria-hidden="true" className="h-3 w-3" /><span className="sr-only">Ano: </span>{year || 'Não informado'}
    </span>
    <span className={itemClass}>
      <Gauge aria-hidden="true" className="h-3 w-3" /><span className="sr-only">Quilometragem: </span>{mileage}
    </span>
  </div>;
}

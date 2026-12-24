import React from 'react';
import { demoComparisonVehicle } from '../../utils/demoVehicleComparison.js';
import { getStoreCapabilities } from '../../utils/storeCapabilities.js';

export function VehicleAdFacts({ items }) {
  return <dl data-ad-facts className="divide-y divide-slate-700/60 text-sm">
    {items.map(([label, value]) => <div key={label} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1.5">
      <dt className="text-slate-400">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-white">{value ?? 'Não informado'}</dd>
    </div>)}
  </dl>;
}

export function VehicleEquipmentList({ vehicle }) {
  return vehicle.opcionais?.length ? <ul className="divide-y divide-slate-700/60 text-sm text-slate-200">
    {vehicle.opcionais.map((item, index) => <li key={`${item}-${index}`} className="py-2">{item}</li>)}
  </ul> : <p className="text-sm text-slate-400">Equipamentos não informados.</p>;
}

export function VehicleTechnicalSheet({ vehicle, supportsArmoring }) {
  const details = demoComparisonVehicle(vehicle);
  const allowArmoring = supportsArmoring ?? getStoreCapabilities('').supportsArmoring;
  const fields = { motor: details.motor, potencia: details.potencia, aceleracao: details.aceleracao,
    ...(allowArmoring && typeof details.blindado === 'boolean' ? { blindagem: details.blindado ? 'Sim' : 'Não' } : {}),
    ...details.fichaTecnica };
  return <>{details.isDemoComparison && <p className="mb-2 text-xs text-slate-400">Dados de exemplo; valores indicados como simulação são ilustrativos.</p>}<VehicleAdFacts items={Object.entries(fields).filter(([, value]) => value != null && value !== '').map(([key, value]) => [key.replace(/([A-Z])/g, ' $1').replace(/^./, letter => letter.toUpperCase()), value])} /></>;
}

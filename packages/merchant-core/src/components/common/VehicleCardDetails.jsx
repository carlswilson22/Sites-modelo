import React from 'react';
import { CalendarDays, Gauge, Palette } from 'lucide-react';
import { vehicleCardFacts } from '../../utils/storeExperience';

export function VehicleCardDetails({ vehicle }) {
  const mileage = vehicle.km == null ? 'Não informado' : `${Number(vehicle.km).toLocaleString('pt-BR')} km`;
  const facts = [
    { label: 'Ano', value: vehicle.ano || vehicle.year || 'Não informado', Icon: CalendarDays },
    { label: 'Quilometragem', value: mileage, Icon: Gauge },
    { label: 'Cor', value: vehicle.cor || vehicle.color || 'Não informada', Icon: Palette },
  ];
  const description = vehicle.descricao || vehicle.notes;
  const features = Array.isArray(vehicle.opcionais) ? vehicle.opcionais : Array.isArray(vehicle.features) ? vehicle.features : [];
  const options = [...new Set(features.filter(value => typeof value === 'string').map(value => value.trim()).filter(Boolean))].slice(0, 2);

  return <div data-card-details className="mt-3 space-y-3">
    <dl className="grid grid-cols-3 gap-2">
      {facts.map(({ label, value, Icon }) => <div key={label} className="min-w-0 rounded-xl px-2 py-2 text-center" style={{ backgroundColor: 'var(--store-muted)', color: 'var(--store-copy)' }}>
        <Icon aria-hidden="true" className="mx-auto h-4 w-4" />
        <dt className="sr-only">{label}</dt><dd title={String(value)} className="mt-1 break-words text-xs font-semibold leading-snug">{value}</dd>
      </div>)}
    </dl>
    {description && <p className="line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--store-copy)' }}>{description}</p>}
    <dl className="flex flex-wrap gap-1.5 text-xs">
      {vehicleCardFacts(vehicle).filter(fact => fact.value !== 'Não informado').map(fact => <div key={fact.label} className="max-w-full rounded-full px-2.5 py-1 font-semibold" style={{ backgroundColor: 'var(--store-feature)', color: 'var(--store-accent)' }}>
        <dt className="sr-only">{fact.label}</dt><dd className="break-words">{fact.value}</dd>
      </div>)}
    </dl>
    {options.length > 0 && <ul aria-label="Opcionais em destaque" className="flex flex-wrap gap-1.5 text-xs">
      {options.map(option => <li key={option} className="max-w-full rounded-full px-2.5 py-1 font-medium" style={{ backgroundColor: 'var(--store-muted)', color: 'var(--store-accent)' }}>{option}</li>)}
    </ul>}
  </div>;
}

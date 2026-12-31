import React from 'react';
import { VehicleImage } from './VehicleImage';

export function OtherVehicleAds({ vehicles = [], vehicle, onSelect }) {
  const others = vehicles.filter(item => String(item.id) !== String(vehicle.id));
  if (!others.length || !onSelect) return null;
  return <section aria-label="Outros anúncios" className="space-y-2">
    <h3 className="text-sm font-semibold text-white">Veja outros anúncios</h3>
    <div className="flex gap-2 overflow-x-auto pb-2">{others.map(item => <button key={item.id} data-other-vehicle-id={item.id} type="button" onClick={() => onSelect(item)} className="flex w-48 shrink-0 items-center gap-2 rounded-xl border border-slate-600 bg-slate-900 p-2 text-left hover:border-blue-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400">
      <VehicleImage src={item.imagemPrincipal} alt="" loading="lazy" className="h-14 w-16 shrink-0 rounded-lg object-cover" />
      <span className="min-w-0 text-xs text-white"><strong className="block break-words">{item.nome}</strong><span className="store-vehicle-price">{item.preco != null && Number.isFinite(Number(item.preco)) ? Number(item.preco).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'Preço sob consulta'}</span></span>
    </button>)}</div>
  </section>;
}

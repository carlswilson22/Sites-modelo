import React from 'react';
import { selectHomeVehicles } from '../../../../packages/merchant-core/src/utils/storeExperience';
import { HeroSection } from '../components/home/HeroSection';
import { VehicleCard } from '../components/vehicles/VehicleCard';

export function HomePage({ vehicles = [], onNavigate, onSelectVehicle, isFavorite, onToggleFavorite, isComparing, onToggleCompare, onOpenPriceAlert }) {
  const selection = selectHomeVehicles(vehicles);
  return <div data-store-layout="explorer" className="pb-16">
    <HeroSection onNavigate={onNavigate} />
    <section aria-labelledby="home-featured-title" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div><h2 id="home-featured-title" className="font-heading text-2xl sm:text-3xl font-bold text-white">Destaques da loja</h2><p className="mt-2 text-sm text-slate-400">Conheça os veículos em destaque da nossa seleção.</p></div>
        <button type="button" onClick={() => onNavigate('estoque')} className="min-h-11 rounded-xl border border-slate-700 px-4 text-sm font-semibold text-white">Ver estoque completo</button>
      </div>
      {selection.length ? <div className="grid gap-6 sm:grid-cols-2">{selection.map(vehicle => <VehicleCard key={vehicle.id} vehicle={vehicle} onSelect={onSelectVehicle} isFavorite={isFavorite?.(vehicle.id) || false} onToggleFavorite={onToggleFavorite} isComparing={isComparing?.(vehicle.id) || false} onToggleCompare={onToggleCompare} onOpenPriceAlert={onOpenPriceAlert} />)}</div> : <p className="rounded-2xl bg-slate-900 p-6 text-slate-300">Novos destaques serão apresentados aqui em breve.</p>}
    </section>
  </div>;
}

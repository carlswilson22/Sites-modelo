import React from 'react';
import { VehicleCard } from '../components/vehicles/VehicleCard';
import { Sparkles } from 'lucide-react';

export function FeaturedPage({ vehicles, onNavigate, onSelectVehicle, isFavorite, onToggleFavorite }) {
  const featured = vehicles.filter(v => v.destaque).slice(0, 2);

  return (
    <div className="pb-20 space-y-10">
      {/* Header */}
      <div className="border-b border-white/10 bg-gradient-to-b from-amber-500/10 via-[#050508] to-transparent py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20 mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Seleção em destaque</span>
          </div>
          <h1 className="font-heading text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            Acervo em Destaque VIP
          </h1>
          <p className="text-slate-400 text-sm sm:text-base max-w-2xl mt-2 font-light">
            Conheça dois veículos da nossa seleção e consulte os detalhes de cada anúncio.
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {featured.map(v => (
            <VehicleCard key={v.id} vehicle={v} onSelect={onSelectVehicle} isFavorite={isFavorite ? isFavorite(v.id) : false} onToggleFavorite={onToggleFavorite} />
          ))}
        </div>

      </div>
    </div>
  );
}

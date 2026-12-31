import { VehicleCardDetails } from '../../../../../packages/merchant-core/src/components/common/VehicleCardDetails';
import { VehicleImage } from '../../../../../packages/merchant-core/src/components/common/VehicleImage.jsx';
import { FeaturedBadge } from '../../../../../packages/merchant-core/src/components/common/FeaturedBadge';
import { CompareVehicleButton } from '../../../../../packages/merchant-core/src/components/common/CompareVehicleButton';
﻿import React from 'react';
import { Heart, ArrowRight } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';

export function VehicleCard({ 
  vehicle, 
  onSelect, 
  isFavorite, 
  onToggleFavorite, 
  isComparing, 
  onToggleCompare
}) {

  return (
    <div data-vehicle-id={vehicle.id} className="group rounded-3xl bg-[#090d16] border border-slate-800 hover:border-cyan-500/40 transition-all duration-300 flex flex-col overflow-hidden shadow-lg hover:shadow-2xl hover:shadow-cyan-950/20 relative">
      {/* Imagem com Overlay */}
      <div data-vehicle-photo data-preserve-dark className="relative aspect-[16/10] overflow-hidden bg-slate-950">
        <button type="button" aria-label={`Visualizar anúncio de ${vehicle.nome}`} className="block w-full h-full cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:-outline-offset-4" onClick={() => onSelect(vehicle)}>
          <VehicleImage
            src={vehicle.imagemPrincipal}
            alt={vehicle.nome}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </button>
        {vehicle.destaque && (
          <span className="pointer-events-none absolute top-3 right-3 z-10 shadow-sm">
            <FeaturedBadge />
          </span>
        )}
      </div>

      {/* Conteúdo do Card */}
      <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
        <div>
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <h3
                onClick={() => onSelect(vehicle)}
                title={vehicle.nome}
                className="min-w-0 break-words font-heading text-lg font-bold leading-snug text-white group-hover:text-cyan-300 transition-colors cursor-pointer"
              >
                {vehicle.nome}
              </h3>
              <p className="mt-0.5 text-xs text-slate-400 line-clamp-1">{vehicle.versao}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {onToggleCompare && <CompareVehicleButton selected={isComparing} onClick={() => onToggleCompare(vehicle.id)} />}
              {onToggleFavorite && <button type="button" onClick={() => onToggleFavorite(vehicle.id)} aria-pressed={Boolean(isFavorite)} aria-label={isFavorite ? 'Remover dos favoritos' : 'Salvar nos favoritos'} className="min-w-11 min-h-11 rounded-full inline-flex items-center justify-center border border-rose-500/40 text-rose-400"><Heart aria-hidden="true" className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} /></button>}
            </div>
          </div>

          <VehicleCardDetails vehicle={vehicle} themeVariant="workspace" />
        </div>

        {/* Preço e Botões */}
        <div className="pt-3 border-t border-slate-800 flex flex-col gap-3">
          <div>
            {vehicle.precoOriginal && (
              <span className="text-[11px] text-slate-500 line-through mr-1.5">
                {formatCurrency(vehicle.precoOriginal)}
              </span>
            )}
            <span className="store-vehicle-price text-2xl font-bold text-cyan-400">
              {formatCurrency(vehicle.preco)}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2">
            <button
              onClick={() => onSelect(vehicle)}
              className="px-3 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white border border-slate-700 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 hover:border-cyan-500/40"
            >
              <span>Visualizar anúncio</span>
              <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
            </button>

          </div>
        </div>
      </div>
    </div>
  );
}

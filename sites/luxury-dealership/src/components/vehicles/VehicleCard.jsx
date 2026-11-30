import { WhatsAppIcon } from '../../../../../packages/merchant-core/src/components/common/WhatsAppIcon.jsx';
import { VehicleCardFacts } from '../../../../../packages/merchant-core/src/components/common/VehicleCardFacts';
import { VehicleCardYearMileage } from '../../../../../packages/merchant-core/src/components/common/VehicleCardYearMileage';
import { VehicleImage } from '../../../../../packages/merchant-core/src/components/common/VehicleImage.jsx';
﻿import React from 'react';
import { ArrowRight, Heart } from 'lucide-react';
import { formatCurrency, formatKm } from '../../utils/formatters';
import { buildVehicleWhatsappLink } from '../../utils/whatsapp';

export function VehicleCard({ vehicle, onSelect, layout = 'grid', index, isFavorite = false, onToggleFavorite }) {
  const editorial = layout === 'editorial';
  const whatsappUrl = buildVehicleWhatsappLink(vehicle);

  return (
    <div data-vehicle-id={vehicle.id} className={`group overflow-hidden ${editorial ? 'rounded-sm bg-[#0c0d14] grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]' : 'rounded-3xl bg-[#0c0d14]/90 border border-white/10 hover:border-amber-500/40 transition-all duration-300 flex flex-col shadow-xl'}`}>
      {/* Imagem com Overlay */}
      <div data-vehicle-photo data-preserve-dark className={`relative overflow-hidden bg-black ${editorial ? 'aspect-[4/3] md:aspect-auto md:min-h-80' : 'aspect-[16/10]'}`}>
        <button type="button" onClick={() => onSelect(vehicle)} aria-label={`Visualizar anúncio de ${vehicle.nome}`} className="block w-full h-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 focus-visible:-outline-offset-4">
        <VehicleImage
          src={vehicle.imagemPrincipal}
          alt={vehicle.nome}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
        </button>

      </div>

      {/* Detalhes do Veículo */}
      <div className={`${editorial ? 'p-5 sm:p-7 lg:p-8' : 'p-5'} min-w-0 flex-1 flex flex-col justify-between space-y-6`}>
        <div>
          {editorial && index && <p className="text-3xl font-light text-amber-300/60 mb-5" aria-hidden="true">{String(index).padStart(2, '0')}</p>}
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-1.5 text-xs text-amber-400/90 uppercase tracking-widest font-semibold">
              <span>{vehicle.marca}</span><span className="text-slate-600">•</span><span>{vehicle.categoria}</span>
              {vehicle.destaque && <span>· Destaque</span>}
            </div>
            {onToggleFavorite && <button type="button" onClick={() => onToggleFavorite(vehicle.id)} aria-pressed={isFavorite} aria-label={isFavorite ? 'Remover dos favoritos' : 'Salvar nos favoritos'} className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full border border-amber-500/40 text-amber-400"><Heart aria-hidden="true" className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} /></button>}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
            <h3 className={`min-w-[9rem] flex-1 font-heading text-white group-hover:text-amber-300 transition-colors ${editorial ? 'text-2xl font-medium leading-tight' : 'text-xl font-bold'}`}><button type="button" onClick={() => onSelect(vehicle)} className="text-left focus-visible:outline focus-visible:outline-amber-300">{vehicle.nome}</button></h3>
            <VehicleCardYearMileage year={vehicle.ano} mileage={formatKm(vehicle.km)} />
          </div>
          <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">{vehicle.versao}</p>

          <VehicleCardFacts vehicle={vehicle} />
        </div>

        {/* Preço e Botões */}
        <div className="pt-4 border-t border-white/10 flex flex-col gap-3">
          <div className={`flex gap-1 ${editorial ? 'flex-col' : 'items-baseline justify-between'}`}>
            <span className="text-[11px] text-slate-400 uppercase tracking-wider">Valor Especial</span>
            <span className="font-heading text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-amber-500">
              {formatCurrency(vehicle.preco)}
            </span>
          </div>

          <div className={`grid gap-2 ${editorial ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <button
              onClick={() => onSelect(vehicle)}
              className="px-3.5 py-2.5 rounded-full bg-white/5 hover:bg-white/10 text-white border border-white/10 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 hover:border-amber-500/40"
            >
              <span>Visualizar anúncio</span>
              <ArrowRight className="w-3.5 h-3.5 text-amber-400" />
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black text-xs font-bold transition-all shadow-md shadow-amber-500/20 flex items-center justify-center gap-1.5"
            >
              <WhatsAppIcon className="w-4 h-4 shrink-0" />
              <span>Tenho interesse</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

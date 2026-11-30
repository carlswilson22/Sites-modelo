import { WhatsAppIcon } from '../../../../../packages/merchant-core/src/components/common/WhatsAppIcon.jsx';
import { VehicleCardFacts } from '../../../../../packages/merchant-core/src/components/common/VehicleCardFacts';
import { VehicleCardYearMileage } from '../../../../../packages/merchant-core/src/components/common/VehicleCardYearMileage';
import { VehicleImage } from '../../../../../packages/merchant-core/src/components/common/VehicleImage.jsx';
﻿import React from 'react';
import { Heart, Scale, ArrowRight } from 'lucide-react';
import { formatCurrency, formatKm } from '../../utils/formatters';
import { buildVehicleWhatsappLink } from '../../utils/whatsapp';

export function VehicleCard({ 
  vehicle, 
  onSelect, 
  isFavorite, 
  onToggleFavorite, 
  isComparing, 
  onToggleCompare
}) {
  const whatsappUrl = buildVehicleWhatsappLink(vehicle);

  return (
    <div data-vehicle-id={vehicle.id} className="group rounded-3xl bg-[#090d16] border border-slate-800 hover:border-cyan-500/40 transition-all duration-300 flex flex-col overflow-hidden shadow-lg hover:shadow-2xl hover:shadow-cyan-950/20 relative">
      {/* Imagem com Overlay */}
      <button type="button" data-vehicle-photo data-preserve-dark aria-label={`Visualizar anúncio de ${vehicle.nome}`} className="relative aspect-[16/10] overflow-hidden bg-slate-950 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:-outline-offset-4" onClick={() => onSelect(vehicle)}>
        <VehicleImage
          src={vehicle.imagemPrincipal}
          alt={vehicle.nome}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
        />

      </button>

      {/* Conteúdo do Card */}
      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs mb-1">
            <span className="text-cyan-400 uppercase tracking-wider font-semibold">{vehicle.marca}{vehicle.destaque ? ' · Destaque' : ''}</span>
            <div className="flex items-center gap-1">
              {onToggleCompare && <button type="button" onClick={() => onToggleCompare(vehicle.id)} aria-pressed={Boolean(isComparing)} aria-label={isComparing ? 'Remover da comparação' : 'Comparar este veículo'} className="min-w-11 min-h-11 rounded-full inline-flex items-center justify-center border border-cyan-500/40 text-cyan-400"><Scale aria-hidden="true" className="w-4 h-4" /></button>}
              {onToggleFavorite && <button type="button" onClick={() => onToggleFavorite(vehicle.id)} aria-pressed={Boolean(isFavorite)} aria-label={isFavorite ? 'Remover dos favoritos' : 'Salvar nos favoritos'} className="min-w-11 min-h-11 rounded-full inline-flex items-center justify-center border border-rose-500/40 text-rose-400"><Heart aria-hidden="true" className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} /></button>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
            <h3
              onClick={() => onSelect(vehicle)}
              className="min-w-[9rem] flex-1 font-heading text-lg font-bold text-white group-hover:text-cyan-300 transition-colors cursor-pointer"
            >
              {vehicle.nome}
            </h3>
            <VehicleCardYearMileage year={vehicle.ano} mileage={formatKm(vehicle.km)} />
          </div>
          <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">{vehicle.versao}</p>

          <VehicleCardFacts vehicle={vehicle} />
        </div>

        {/* Preço e Botões */}
        <div className="pt-3 border-t border-slate-800 flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <div>
              {vehicle.precoOriginal && (
                <span className="text-[11px] text-slate-500 line-through mr-1.5">
                  {formatCurrency(vehicle.precoOriginal)}
                </span>
              )}
              <span className="font-heading text-2xl font-black text-cyan-400">
                {formatCurrency(vehicle.preco)}
              </span>
            </div>
            {vehicle.parcela && (
              <span className="text-xs text-emerald-400 font-bold">
                48x {formatCurrency(vehicle.parcela.valor)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => onSelect(vehicle)}
              className="px-3 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white border border-slate-700 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 hover:border-cyan-500/40"
            >
              <span>Visualizar anúncio</span>
              <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-emerald-400 text-black text-xs font-bold transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-1.5"
            >
              <WhatsAppIcon className="w-5 h-5 shrink-0" />
              <span>Tenho interesse</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

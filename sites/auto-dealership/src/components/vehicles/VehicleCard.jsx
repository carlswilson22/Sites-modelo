import { VehicleCardDetails } from '../../../../../packages/merchant-core/src/components/common/VehicleCardDetails';
import { VehicleImage } from '../../../../../packages/merchant-core/src/components/common/VehicleImage.jsx';
import React, { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { Button } from '../ui/Button';
import { FeaturedBadge } from '../../../../../packages/merchant-core/src/components/common/FeaturedBadge';
import { formatCurrency } from '../../utils/formatters';

export function VehicleCard({ vehicle, onSelect }) {
  const [imgSrc, setImgSrc] = useState(vehicle.imagemPrincipal);
  useEffect(() => setImgSrc(vehicle.imagemPrincipal), [vehicle.imagemPrincipal]);


  return (
    <div data-vehicle-id={vehicle.id} className="group rounded-2xl bg-slate-900/70 border border-slate-800/80 hover:border-blue-500/40 transition-all duration-300 hover:shadow-2xl hover:shadow-blue-950/20 flex flex-col overflow-hidden backdrop-blur-md">
      {/* Container de Imagem */}
      <div data-vehicle-photo data-preserve-dark className="relative aspect-[16/10] overflow-hidden bg-slate-950">
        <button type="button" onClick={() => onSelect(vehicle)} aria-label={`Visualizar anúncio de ${vehicle.nome}`} className="block w-full h-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-300 focus-visible:-outline-offset-4">
        <VehicleImage
          src={imgSrc}
          alt={`${vehicle.nome} ${vehicle.versao}`}
          onError={() => setImgSrc('/images/placeholder-carro.jpg')}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          loading="lazy"
        />
        </button>
        {vehicle.destaque && (
          <span className="pointer-events-none absolute top-3 right-3 z-10 shadow-sm">
            <FeaturedBadge />
          </span>
        )}
      </div>

      {/* Corpo do Card */}
      <div className="p-5 flex-1 flex flex-col justify-between gap-3">
        <div>
          {/* Título (no topo) & Versão */}
          <div className="min-w-0">
            <h3 className="min-w-0 font-heading font-bold text-lg leading-snug text-white group-hover:text-blue-400 transition-colors break-words">
              {vehicle.nome}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400 break-words">{vehicle.versao}</p>
          </div>

          <VehicleCardDetails vehicle={vehicle} themeVariant="classic" />
        </div>

        {/* Bloco de Preços & Ações */}
        <div className="pt-3 border-t border-slate-800/80">
          <div className="mb-3">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 font-medium block">
              Valor à Vista
            </span>
            <span className="store-vehicle-price text-xl font-bold text-blue-400">
              {formatCurrency(vehicle.preco)}
            </span>
          </div>

          {/* Botões de Ação */}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={Eye}
              onClick={() => onSelect(vehicle)}
              className="min-w-[8rem] flex-1 !rounded-full !py-2.5"
            >
              Visualizar anúncio
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

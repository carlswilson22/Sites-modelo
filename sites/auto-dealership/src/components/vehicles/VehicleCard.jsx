import { WhatsAppIcon } from '../../../../../packages/merchant-core/src/components/common/WhatsAppIcon.jsx';
import { vehicleCardFacts } from '../../../../../packages/merchant-core/src/utils/storeExperience';
import { VehicleImage } from '../../../../../packages/merchant-core/src/components/common/VehicleImage.jsx';
import React, { useEffect, useState } from 'react';
import { Eye, Sparkles } from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { formatCurrency, formatKm } from '../../utils/formatters';
import { buildVehicleWhatsappLink } from '../../utils/whatsapp';

export function VehicleCard({ vehicle, onSelect }) {
  const [imgSrc, setImgSrc] = useState(vehicle.imagemPrincipal);
  useEffect(() => setImgSrc(vehicle.imagemPrincipal), [vehicle.imagemPrincipal]);

  const whatsappUrl = buildVehicleWhatsappLink(vehicle);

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
      </div>

      {/* Corpo do Card */}
      <div className="p-5 flex-1 flex flex-col justify-between">
        <div>
          {/* Título & Versão */}
          <div className="mb-3 min-w-0">
            <div className="flex h-6 items-start">
              {vehicle.destaque && <Badge size="xs" icon={Sparkles}>Destaque</Badge>}
            </div>
            <div className="flex min-h-[3rem] flex-wrap items-baseline justify-between gap-x-3 gap-y-2 min-w-0">
              <div className="min-w-0 flex-[1_1_10rem]">
                <h3 className="font-heading font-bold text-lg text-white group-hover:text-blue-400 transition-colors break-words">
                  {vehicle.nome}
                </h3>
                <p className="text-xs text-slate-400 break-words">{vehicle.versao}</p>
              </div>
              <p className="text-xs text-slate-400 whitespace-nowrap">
                <span className="sr-only">Ano: </span>{vehicle.ano || 'Não informado'}
                <span aria-hidden="true"> · </span>
                <span className="sr-only"> Quilometragem: </span>{vehicle.km == null ? 'Não informada' : formatKm(vehicle.km)}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-3 gap-2 mt-3 mb-4 text-xs">
            {vehicleCardFacts(vehicle).filter(fact => fact.value !== 'Não informado').map(fact => (
              <div key={fact.label} className="min-w-0">
                <dt className="text-slate-400">{fact.label}</dt>
                <dd className="mt-1 font-semibold text-slate-100 break-words">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Bloco de Preços & Ações */}
        <div className="pt-3 border-t border-slate-800/80">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-2 mb-3">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-medium block">
                Valor à Vista
              </span>
              <span className="font-heading text-xl font-extrabold text-blue-400">
                {formatCurrency(vehicle.preco)}
              </span>
            </div>

            {vehicle.parcela && (
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">
                  Ou entrada +
                </span>
                <span className="text-xs font-semibold text-blue-400">
                  {vehicle.parcela.vezes}x de {formatCurrency(vehicle.parcela.valor)}
                </span>
              </div>
            )}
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
            <Button
              variant="whatsapp"
              size="sm"
              icon={WhatsAppIcon}
              iconClassName="w-5 h-5 shrink-0"
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-[8rem] flex-1 !rounded-full !py-2.5"
            >
              Tenho interesse
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

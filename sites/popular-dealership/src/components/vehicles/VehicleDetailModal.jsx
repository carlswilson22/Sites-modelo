import { VehicleAdSections } from '../../../../../packages/merchant-core/src/components/common/VehicleAdSections';
import { VehicleAdFacts, VehicleTechnicalSheet, VehicleEquipmentList, VehicleInspectionDetails } from '../../../../../packages/merchant-core/src/components/common/VehicleAdInformation';
import { VehicleAdTools } from '../../../../../packages/merchant-core/src/components/common/VehicleAdTools';
import { VehicleExpandedGallery } from '../../../../../packages/merchant-core/src/components/common/VehicleExpandedGallery';
import { VehicleThumbnails } from '../../../../../packages/merchant-core/src/components/common/VehicleThumbnails';
import { VehicleGalleryControls } from '../../../../../packages/merchant-core/src/components/common/VehicleGalleryControls';
import { VehicleAdServices } from '../../../../../packages/merchant-core/src/components/common/VehicleAdServices';
import { hasVehicle360 } from '../../../../../packages/merchant-core/src/utils/storeExperience';
import { dealershipInfo } from '../../data/dealershipInfo';
import { getVehicleGallery, getVehicle360Images, galleryIndex, validateVehicle360Images } from '../../../../../packages/merchant-core/src/utils/vehicleGallery';
import { VehiclePhotoCredit } from '../../../../../packages/merchant-core/src/components/common/VehiclePhotoCredit';
import { useDialog } from '../../../../../packages/merchant-core/src/components/common/useDialog';
import { isTopDialog } from '../../../../../packages/merchant-core/src/utils/dialogActivity';
import { VehicleImage } from '../../../../../packages/merchant-core/src/components/common/VehicleImage.jsx';
import { WhatsAppIcon } from '../../../../../packages/merchant-core/src/components/common/WhatsAppIcon.jsx';
import React, { useState, useEffect, useMemo } from 'react';
import { X, ClipboardList, ShieldCheck, CheckCircle2, RotateCw, Camera, Calculator, Bell, Heart } from 'lucide-react';
import { Button } from '../ui/Button';
import { Vehicle360Viewer } from './Vehicle360Viewer';
import { TcoCalculatorCard } from './TcoCalculatorCard';
import { formatCurrency, formatKm, calculateFipeDiff } from '../../utils/formatters';
import { buildVehicleWhatsappLink } from '../../utils/whatsapp';

export function VehicleDetailModal({ 
  vehicle, 
  onClose, 
  initialFinancing = false,
  onOpenDossier, 
  onOpenPriceAlert,
  isFavorite,
  onToggleFavorite 
}) {
  const dialogRef = useDialog(onClose);
  const images = useMemo(() => getVehicleGallery(vehicle), [vehicle]);
  const orbitalImages = useMemo(() => hasVehicle360(dealershipInfo) ? getVehicle360Images(vehicle) : [], [vehicle]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const imageIndex = galleryIndex(currentIndex, images.length);

  useEffect(() => {
    setCurrentIndex(previous => galleryIndex(previous, images.length));
  }, [images.length]);

  useEffect(() => {
    if (vehicle) {
      setCurrentIndex(0);
    }
  }, [vehicle]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!isTopDialog(dialogRef.current)) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable], [data-vehicle-tools]')) return;
      if (e.key === 'ArrowRight') handleNextImage();
      if (e.key === 'ArrowLeft') handlePrevImage();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, currentIndex, images.length]);

  if (!vehicle) return null;

  const handleNextImage = () => {
    setCurrentIndex(previous => images.length ? (galleryIndex(previous, images.length) + 1) % images.length : 0);
  };

  const handlePrevImage = () => {
    setCurrentIndex(previous => images.length ? (galleryIndex(previous, images.length) - 1 + images.length) % images.length : 0);
  };

  const whatsappUrl = buildVehicleWhatsappLink(vehicle);
  const currentImage = images[imageIndex] || '/images/placeholder-carro.jpg';
  const fipe = calculateFipeDiff(vehicle.preco, vehicle.fipeReferencia);

  return (
    <div data-vehicle-ad data-vehicle-id={vehicle.id} ref={dialogRef} role="dialog" aria-modal="true" aria-label={vehicle.nome} tabIndex={-1} onClick={event => { if (event.target === event.currentTarget) onClose(); }} className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto bg-black/85 animate-fade-in">
      <div 
        className="relative w-full max-w-3xl bg-slate-900 border border-cyan-500/30 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh_-_1.5rem)] sm:max-h-[calc(100vh_-_3rem)] my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header do Modal */}
        <div className="flex items-center justify-between gap-3 px-3 py-2 sm:px-4 border-b border-slate-800 bg-slate-950/80 sticky top-0 z-20 ">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 font-semibold border border-cyan-500/30">
              Estoque selecionado
            </span>
            {fipe && fipe.isBelow && (
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                {fipe.label}
              </span>
            )}
            <span className="text-xs text-slate-400 font-mono hidden sm:inline">Cód. {vehicle.laudoCautelar?.codigoLaudo}</span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenPriceAlert && onOpenPriceAlert(vehicle)}
              title="Avise-me se o preço cair"
              className="p-2 rounded-full border border-slate-700 bg-slate-800 text-cyan-400 hover:bg-slate-700 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <Bell aria-hidden="true" className="w-4 h-4" />
              <span className="sr-only">Alerta de Preço</span>
            </button>

            <button
              onClick={() => onToggleFavorite && onToggleFavorite(vehicle.id)}
              className={`p-2 rounded-full border transition-colors ${
                isFavorite 
                  ? 'bg-rose-500/20 border-rose-500 text-rose-400' 
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-rose-400'
              }`}
              title="Favoritar veículo"
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
            </button>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center"
              title="Fechar (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Conteúdo com Scroll */}
        <div data-vehicle-ad-scroll className="min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4 space-y-3">
          {/* Topo: Nome, Ano e Preço */}
          <div className="flex flex-col gap-2 pb-3 border-b border-slate-800">
            <div>
              <h2 className="font-heading text-xl sm:text-2xl font-extrabold text-white">
                {vehicle.nome}
              </h2>
              <p className="text-sm text-slate-400">{vehicle.versao}</p>
            </div>

            <div className="text-left">
              <span className="text-xs text-slate-400 block">Preço à vista</span>
              <span className="font-heading text-xl sm:text-2xl font-black text-white">
                {formatCurrency(vehicle.preco)}
              </span>
              {vehicle.parcela && (
                <p className="text-xs text-emerald-400 mt-0.5 font-semibold">
                  ou entrada + 48x de {formatCurrency(vehicle.parcela.valor)}
                </p>
              )}
            </div>
          </div>

          {/* Galeria principal */}
          <div data-vehicle-gallery className="space-y-1.5">
            <div data-gallery-photo data-preserve-dark className="relative w-fit max-w-full mx-auto rounded-2xl overflow-hidden group">
              <VehicleImage
                src={currentImage}
              fetchPriority="high"
                alt={images.length ? `${vehicle.nome} - Foto ${imageIndex + 1}` : `Foto de ${vehicle.nome} indisponível`}
                className="block w-auto h-auto max-w-full max-h-[52dvh] object-contain"
              />

            </div>
            <VehicleGalleryControls count={images.length} index={imageIndex} onPrevious={handlePrevImage} onNext={handleNextImage} />

            <VehiclePhotoCredit src={currentImage} />
            <VehicleThumbnails images={images} imageIndex={imageIndex} onSelect={setCurrentIndex} vehicleName={vehicle.nome} compact />
          </div>

          <VehicleAdFacts items={[
            ['Ano/modelo', vehicle.ano], ['Quilometragem', formatKm(vehicle.km)],
            ['Transmissão', vehicle.cambio], ['Combustível', vehicle.combustivel],
          ]} />

          <VehicleAdSections key={vehicle.id}>
            <VehicleAdServices key={vehicle.id} vehicle={vehicle} dealership={dealershipInfo} storeKey="apexluxury" initialFinancing={initialFinancing} />
            <VehicleAdTools key={`tools-${vehicle.id}`} theme="cyan" tools={[
              { id: 'ficha', label: 'Ficha Técnica Completa', icon: ClipboardList, content: <VehicleTechnicalSheet vehicle={vehicle} /> },
              { id: 'opcionais', label: 'Itens de Série & Opcionais', icon: CheckCircle2, content: <VehicleEquipmentList vehicle={vehicle} /> },
              { id: 'laudo', label: 'Laudo informado pela loja', icon: ShieldCheck, content: <VehicleInspectionDetails vehicle={vehicle} onOpenDossier={onOpenDossier} /> },
              { id: 'tco', label: 'Calculadora TCO', icon: Calculator, keepMounted: true, content: <TcoCalculatorCard vehicle={vehicle} /> },
              { id: 'galeria', label: `Galeria Expandida (${images.length})`, icon: Camera, content: <VehicleExpandedGallery images={images} vehicleName={vehicle.nome} /> },
              ...(hasVehicle360(dealershipInfo) && orbitalImages.length >= 8 && !validateVehicle360Images(orbitalImages) ? [{ id: '360', label: 'Giro 360°', icon: RotateCw, feature: 'vehicle-360', content: <Vehicle360Viewer images={orbitalImages} autoRotate={true} /> }] : []),
            ]} />
          </VehicleAdSections>
        </div>

        {/* Preço e contato sempre acessíveis */}
        <div data-ad-contact className="shrink-0 border-t border-slate-700 bg-slate-950 px-3 py-2 sm:px-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-base font-bold tabular-nums text-white">{formatCurrency(vehicle.preco)}</span>
            <Button
              variant="primary"
              size="md"
              icon={WhatsAppIcon}
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0"
            >
              Tenho interesse
            </Button>
        </div>
      </div>
    </div>
  );
}

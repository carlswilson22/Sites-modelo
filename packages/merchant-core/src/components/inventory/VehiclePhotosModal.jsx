import React, { useState } from 'react';
import {
  Image as ImageIcon, X, Upload, ArrowLeft, ArrowRight, Star, CheckSquare, AlertTriangle, GripVertical
} from 'lucide-react';
import { MerchantModalTransition } from '../common/MerchantModalTransition';
import { VehiclePhotoInspection } from '../common/VehiclePhotoInspection';
import { VehicleImage } from '../common/VehicleImage';
import { isRemote } from '../../services/remote';
import { recommendedPhotoAngles } from '../../utils/inventoryLifecycle';
import { getStoreCapabilities } from '../../utils/storeCapabilities';
import { processVehiclePhotos, blurPlateRegion, MAX_VEHICLE_PHOTOS } from '../../utils/vehiclePhotos';

export function VehiclePhotosModal({
  open,
  vehicle,
  storeKey = '',
  supportsArmoring,
  photos = [],
  setPhotos,
  photoReview,
  setPhotoReview,
  minPhotos = 3,
  tier = 1,
  readingPhotos,
  setReadingPhotos,
  readingPhotosRef,
  photoSession,
  error,
  setError,
  onClose,
  onSave
}) {
  const photoAngles = recommendedPhotoAngles({ supportsArmoring: supportsArmoring ?? getStoreCapabilities(storeKey).supportsArmoring });
  const [dragIndex, setDragIndex] = useState(null);
  const [dropActive, setDropActive] = useState(false);
  const [blurringIndex, setBlurringIndex] = useState(null);
  const [checkedAngles, setCheckedAngles] = useState(() => new Set(
    photoAngles.slice(0, Math.min(photos.length, photoAngles.length)).map(a => a.id)
  ));

  const processFiles = async (files) => {
    if (!files.length || readingPhotosRef.current) return;
    const session = photoSession.current;
    readingPhotosRef.current = true;
    setReadingPhotos(true);
    setError('');
    try {
      const added = await processVehiclePhotos(files, photos.length, () => photoSession.current !== session);
      if (photoSession.current === session) {
        setPhotos(prev => [...new Set([...prev, ...added])]);
      }
    } catch (failure) {
      if (photoSession.current === session) setError(failure.message || 'Não foi possível ler as fotos selecionadas.');
    } finally {
      if (photoSession.current === session) {
        readingPhotosRef.current = false;
        setReadingPhotos(false);
      }
    }
  };

  const handleUploadInput = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await processFiles(files);
  };

  const handleDropFiles = async (e) => {
    e.preventDefault();
    setDropActive(false);
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length) await processFiles(files);
  };

  const setAsCover = (index) => {
    if (index <= 0 || index >= photos.length) return;
    const target = photos[index];
    setPhotos([target, ...photos.filter((_, i) => i !== index)]);
  };

  const blurPlate = async (index) => {
    const source = photos[index];
    if (!source || blurringIndex !== null) return;
    setBlurringIndex(index);
    try {
      const blurred = await blurPlateRegion(source);
      setPhotos(prev => prev.map((url, i) => (i === index ? blurred : url)));
      setError?.('');
    } catch (err) {
      setError?.(err.message || 'Não foi possível aplicar o borrão de placa.');
    } finally {
      setBlurringIndex(null);
    }
  };

  const movePhoto = (index, direction) => {    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= photos.length) return;
    const updated = [...photos];
    const [moved] = updated.splice(index, 1);
    updated.splice(newIndex, 0, moved);
    setPhotos(updated);
  };

  const handleDragReorder = (targetIndex) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    const updated = [...photos];
    const [moved] = updated.splice(dragIndex, 1);
    updated.splice(targetIndex, 0, moved);
    setPhotos(updated);
    setDragIndex(null);
  };

  const toggleAngle = (id) => {
    setCheckedAngles(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const belowMin = photos.length < minPhotos;

  return (
    <MerchantModalTransition open={open}>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75">
          <div data-photo-manager className="bg-[#fffaf0] border border-[#d8bd85] rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-[#4a3413]">
            <div className="p-4 sm:p-5 border-b border-[#e8d5a8] bg-[#fdf3df] flex items-center justify-between">
              <div>
                <h2 className="font-bold text-[#4a3413] text-base sm:text-lg flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-[#7a4a12]" />
                  Fotos do Veículo ({photos.length} / {MAX_VEHICLE_PHOTOS})
                </h2>
                <p className="text-xs text-[#7a5a2e] mt-0.5">{vehicle?.title || vehicle?.nome} • Arraste para reordenar e defina a foto de capa.</p>
              </div>
              <button
                type="button"
                aria-label="Fechar gerenciador de fotos"
                onClick={onClose}
                className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl border border-[#d8bd85] bg-white text-[#6b4310] hover:bg-[#f7e7c6]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
              {error && <p role="alert" className="p-3 rounded-xl border border-rose-300 text-rose-800 bg-rose-50 text-xs">{error}</p>}
              {belowMin && (
                <div role="status" className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Este anúncio possui <strong>{photos.length} foto(s)</strong>, abaixo do mínimo configurado pela loja (<strong>{minPhotos} fotos</strong>) para publicação ideal na vitrine e na Central OLX.
                  </span>
                </div>
              )}

              {/* Área de Upload com clique e drag-and-drop */}
              <div
                onDragOver={e => { e.preventDefault(); setDropActive(true); }}
                onDragLeave={() => setDropActive(false)}
                onDrop={handleDropFiles}
                className={`p-4 rounded-xl border-2 border-dashed flex flex-col sm:flex-row items-center justify-between gap-4 transition ${
                  dropActive ? 'border-[#7a4a12] bg-[#fdf3df]' : 'border-[#d8bd85] bg-white'
                }`}
              >
                <div>
                  <h4 className="text-sm font-bold text-[#4a3413]">Enviar Novas Fotos</h4>
                  <p className="text-xs text-[#7a5a2e] mt-0.5">
                    Arraste e solte imagens aqui ou clique para selecionar (até {MAX_VEHICLE_PHOTOS} fotos otimizadas).
                  </p>
                </div>
                <label className="px-4 py-2.5 rounded-xl bg-[#7a4a12] hover:bg-[#5f3a0e] text-[#fff8ea] font-semibold text-xs flex items-center gap-2 cursor-pointer transition-colors shrink-0">
                  <Upload className="w-4 h-4" />
                  Selecionar Fotos
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    disabled={readingPhotos || photos.length >= MAX_VEHICLE_PHOTOS}
                    onChange={handleUploadInput}
                    className="hidden"
                  />
                </label>
              </div>
              {readingPhotos && <p role="status" className="text-xs text-[#6b4310]">Processando e otimizando fotos selecionadas…</p>}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Grade de miniaturas com reordenação drag-and-drop */}
                <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-3 content-start">
                  {photos.map((url, index) => (
                    <div
                      key={`${url}-${index}`}
                      draggable
                      onDragStart={() => setDragIndex(index)}
                      onDragOver={e => e.preventDefault()}
                      onDrop={() => handleDragReorder(index)}
                      className={`relative rounded-xl overflow-hidden border bg-white group cursor-move ${
                        index === 0 ? 'border-[#7a4a12] ring-2 ring-[#e8d5a8]' : 'border-[#e2cfa4]'
                      }`}
                    >
                      <div className="h-28 w-full bg-[#fdf3df]">
                        <VehicleImage src={url} alt={`Foto ${index + 1}`} className="w-full h-full object-cover" />
                      </div>
                      <span className="absolute top-1.5 right-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white inline-flex items-center gap-0.5">
                        <GripVertical className="w-3 h-3" /> #{index + 1}
                      </span>
                      {index === 0 && (
                        <div className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-[#7a4a12] text-[#fff8ea] font-bold text-[10px] flex items-center gap-1 shadow">
                          <Star className="w-2.5 h-2.5 fill-current" /> Capa
                        </div>
                      )}
                      <div className="p-2 flex flex-wrap items-center justify-between gap-1 bg-white border-t border-[#efe1c4]">
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => movePhoto(index, -1)} disabled={index === 0} title="Mover para frente" className="p-1 rounded bg-[#fdf3df] text-[#6b4310] hover:bg-[#f7e7c6] disabled:opacity-30">
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button type="button" onClick={() => movePhoto(index, 1)} disabled={index === photos.length - 1} title="Mover para trás" className="p-1 rounded bg-[#fdf3df] text-[#6b4310] hover:bg-[#f7e7c6] disabled:opacity-30">
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          {index > 0 && (
                            <button type="button" onClick={() => setAsCover(index)} className="px-2 py-1 rounded bg-[#7a4a12] text-[#fff8ea] text-[10px] font-semibold hover:bg-[#5f3a0e]">
                              Definir como capa
                            </button>
                          )}
                          <button
                            type="button"
                            data-photo-plate-blur
                            onClick={() => blurPlate(index)}
                            disabled={blurringIndex === index}
                            aria-busy={blurringIndex === index || undefined}
                            title="Aplica borrão na região da placa desta foto (configurável pela loja)"
                            className="px-2 py-1 rounded border border-[#d8bd85] bg-white text-[#6b4310] text-[10px] font-semibold hover:bg-[#fdf3df] disabled:opacity-50"
                          >
                            {blurringIndex === index ? 'Aplicando...' : 'Borrão na placa'}
                          </button>
                        </div>
                        <button type="button" onClick={() => setPhotos(prev => prev.filter((_, i) => i !== index))} className="px-2 py-1 rounded bg-rose-50 text-rose-700 text-[10px] font-semibold hover:bg-rose-100">
                          Remover
                        </button>
                      </div>
                    </div>
                  ))}
                  {photos.length === 0 && (
                    <div className="col-span-full py-10 text-center text-xs text-[#8a6a3a] border border-dashed border-[#d8bd85] rounded-xl bg-white">
                      Nenhuma foto adicionada ainda.
                    </div>
                  )}
                </div>

                {/* Roteiro / Checklist Visual de Ângulos Recomendados */}
                <aside aria-label="Roteiro de ângulos recomendados" className="rounded-xl border border-[#e2cfa4] bg-white p-3.5 space-y-2.5 h-fit">
                  <div className="text-xs font-bold uppercase tracking-wide text-[#8a6a3a]">Roteiro de Ângulos</div>
                  <p className="text-[11px] text-[#7a5a2e]">Conferência visual para aumentar a conversão do anúncio:</p>
                  <ul className="space-y-1.5">
                    {photoAngles.map(angle => {
                      const done = checkedAngles.has(angle.id);
                      return (
                        <li key={angle.id}>
                          <label className="flex items-center gap-2 text-xs text-[#4a3413] cursor-pointer">
                            <input type="checkbox" checked={done} onChange={() => toggleAngle(angle.id)} />
                            <span className={done ? 'font-semibold text-[#7a4a12]' : ''}>{angle.label}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </aside>
              </div>

              {tier >= 2 && <VehiclePhotoInspection photos={photos} vehicle={vehicle} note={photoReview} onNoteChange={isRemote ? undefined : setPhotoReview} />}
            </div>

            <div className="p-4 sm:p-5 border-t border-[#e8d5a8] bg-[#fdf3df] flex items-center justify-end gap-3">
              <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-[#d8bd85] bg-white text-[#6b4310] hover:bg-[#f7e7c6] text-xs font-semibold">
                Cancelar
              </button>
              <button type="button" onClick={onSave} disabled={readingPhotos} className="px-5 py-2.5 rounded-xl bg-[#7a4a12] hover:bg-[#5f3a0e] text-[#fff8ea] font-semibold text-xs sm:text-sm flex items-center gap-1.5 disabled:opacity-50">
                <CheckSquare className="w-4 h-4" />
                Salvar Galeria de Fotos
              </button>
            </div>
          </div>
        </div>
      )}
    </MerchantModalTransition>
  );
}

import React, { useRef, useState } from 'react';
import { processVehiclePhotos } from '../../utils/vehiclePhotos';

export function TradeInPhotoInput({ photos, onChange, onProcessingChange, disabled = false }) {
  const busy = useRef(false);
  const [error, setError] = useState('');
  const add = async event => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length || busy.current) return;
    if (photos.length + files.length > 4) { setError('Selecione até 4 fotos do veículo.'); return; }
    busy.current = true; onProcessingChange(true); setError('');
    try { const processed = await processVehiclePhotos(files, photos.length); onChange([...photos, ...processed]); }
    catch (failure) { setError(failure.message || 'Não foi possível processar as fotos.'); }
    finally { busy.current = false; onProcessingChange(false); }
  };
  return <section className="sm:col-span-2 space-y-2 rounded-xl border border-slate-300 bg-white p-4 text-slate-900" aria-label="Fotos para avaliação">
    <h3 className="font-semibold text-sm">Fotos do veículo para avaliação</h3>
    <p className="text-xs text-slate-600">Até 4 fotos JPG, PNG ou WebP. Na demonstração, ficam disponíveis para a loja neste navegador.</p>
    <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-slate-400 px-3 text-sm font-semibold">Selecionar fotos<input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={add} disabled={disabled || photos.length >= 4} className="sr-only" /></label>
    <p className="text-xs text-slate-600">{photos.length} / 4 fotos</p>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    <div className="flex flex-wrap gap-3">{photos.map((photo, index) => <div key={`${index}-${photo.slice(-20)}`} className="w-24"><img src={photo} alt={`Foto ${index + 1} para avaliação`} className="h-16 w-24 rounded-lg object-cover" /><button type="button" disabled={disabled} onClick={() => onChange(photos.filter((_, position) => position !== index))} className="mt-1 text-xs text-rose-700 underline" aria-label={`Remover foto para avaliação ${index + 1}`}>Remover</button></div>)}</div>
  </section>;
}

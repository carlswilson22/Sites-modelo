import React, { useEffect, useRef, useState } from 'react';

function inspectPhoto(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error('Não foi possível abrir esta foto.'));
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Não foi possível analisar a imagem.');
        context.drawImage(image, 0, 0, 64, 64);
        const pixels = context.getImageData(0, 0, 64, 64).data;
        let brightness = 0;
        for (let i = 0; i < pixels.length; i += 4) brightness += .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
        brightness /= pixels.length / 4;
        resolve({ width: image.naturalWidth || image.width, height: image.naturalHeight || image.height, lighting: brightness < 55 ? 'Iluminação baixa; considere outra foto.' : brightness > 220 ? 'Iluminação muito intensa; considere outra foto.' : 'Iluminação média adequada para revisão visual.' });
      } catch { reject(new Error('Não foi possível analisar esta imagem.')); }
    };
    image.src = source;
  });
}

export function VehiclePhotoInspection({ photos = [], note = '', onNoteChange, onSaveNote, storageLabel = 'salva junto ao cadastro' }) {
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const session = useRef(0);
  const previousPhotos = useRef(photos);
  useEffect(() => {
    if (previousPhotos.current.length === photos.length && photos.every((photo, index) => photo === previousPhotos.current[index])) return;
    previousPhotos.current = [...photos]; session.current += 1; setResults([]); setFeedback(''); setBusy(false);
  }, [photos]);
  useEffect(() => () => { session.current += 1; }, []);
  const analyze = async () => {
    const current = ++session.current; setBusy(true); setFeedback('');
    const output = [];
    for (const photo of photos) {
      try { output.push(await inspectPhoto(photo)); }
      catch (failure) { output.push({ error: failure.message }); }
      if (session.current !== current) return;
    }
    setResults(output); setBusy(false);
  };
  const save = async () => {
    setFeedback('');
    try { await onSaveNote(note); setFeedback('Avaliação salva.'); }
    catch (failure) { setFeedback(failure.message || 'Não foi possível salvar a avaliação.'); }
  };
  if (!photos.length) return null;
  return <section data-photo-inspection className="mt-3 space-y-3 rounded-xl border border-slate-300 bg-white p-4 text-slate-900">
    <h3 className="text-sm font-bold">Análise das fotos</h3>
    <p className="text-xs text-slate-600">Verifica dimensões e iluminação. A análise de avarias por IA não está conectada; revise as fotos antes de avaliar o veículo.</p>
    <button type="button" onClick={analyze} disabled={busy} className="min-h-11 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Analisando…' : 'Verificar fotos'}</button>
    <div className="grid gap-3 sm:grid-cols-2">{photos.map((photo, index) => <div key={`${index}-${photo.slice(-20)}`} className="min-w-0 rounded-lg border border-slate-200 p-2"><img src={photo} alt={`Foto ${index + 1} para inspeção`} className="h-32 w-full rounded-lg object-contain bg-slate-100" />{results[index] && <p className="mt-2 text-xs text-slate-700">{results[index].error || `${results[index].width} × ${results[index].height} px · ${results[index].lighting}`}</p>}</div>)}</div>
    {onNoteChange && <label className="block text-sm font-semibold">Observações da avaliação<textarea value={note} onChange={event => onNoteChange(event.target.value)} maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900" /><span className="block text-xs font-normal text-slate-600">Avaliação {storageLabel}.</span></label>}
    {onSaveNote && <button type="button" onClick={save} className="min-h-11 rounded-lg border border-blue-700 px-4 text-sm font-semibold text-blue-700">Salvar avaliação</button>}
    {feedback && <p role="status" className="text-sm text-slate-700">{feedback}</p>}
  </section>;
}

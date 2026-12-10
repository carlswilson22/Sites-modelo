import React, { useEffect, useRef, useState } from 'react';
import { apiClient } from '../../services/apiClient';
import {
  CATEGORY_LABEL, CONDITION_LABEL, CONDITION_TONE, LOW_CONFIDENCE, SEVERITY_LABEL, SEVERITY_TONE,
  boxStyle, countBySeverity, findingsToNote, sortFindings
} from '../../utils/photoInspection';

const MAX_SCAN_PHOTOS = 8;

/** Brilho médio e tamanho da foto (verificação local, sem IA). */
function inspectPhoto(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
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
        resolve({ width: image.naturalWidth || image.width, height: image.naturalHeight || image.height, lighting: brightness < 55 ? 'Iluminação baixa; considere outra foto.' : brightness > 220 ? 'Iluminação muito intensa; considere outra foto.' : 'Iluminação adequada.' });
      } catch { reject(new Error('Não foi possível analisar esta imagem.')); }
    };
    image.src = source;
  });
}

/** Converte a foto (data URL ou endereço do servidor) em JPEG de até 1280 px, pronto para a IA. */
function toScanImage(source) {
  if (/^data:image\/(jpeg|png|webp);base64,/.test(source) && source.length < 2_500_000) return Promise.resolve(source);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onerror = () => reject(new Error('Não foi possível abrir uma das fotos.'));
    image.onload = () => {
      const scale = Math.min(1, 1280 / Math.max(image.naturalWidth || 1, image.naturalHeight || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((image.naturalWidth || 1) * scale));
      canvas.height = Math.max(1, Math.round((image.naturalHeight || 1) * scale));
      const context = canvas.getContext('2d');
      if (!context) return reject(new Error('Não foi possível preparar as fotos.'));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      try { resolve(canvas.toDataURL('image/jpeg', 0.85)); } catch { reject(new Error('Não foi possível preparar as fotos.')); }
    };
    image.src = source;
  });
}

/**
 * Scanner de avarias: verificação local das fotos (tamanho e luz) e análise por IA no servidor da loja,
 * que aponta amassados, riscos, pintura e outros problemas visíveis, com a área marcada em cada foto.
 */
export function VehiclePhotoInspection({ photos = [], note = '', onNoteChange, storageLabel = 'salva junto ao cadastro', vehicle = {} }) {
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [noteAdded, setNoteAdded] = useState(false);
  const session = useRef(0);
  const previousPhotos = useRef(photos);
  useEffect(() => {
    if (previousPhotos.current.length === photos.length && photos.every((photo, index) => photo === previousPhotos.current[index])) return;
    previousPhotos.current = [...photos]; session.current += 1; setResults([]); setBusy(false); setScan(null); setScanning(false); setNoteAdded(false);
  }, [photos]);
  useEffect(() => () => { session.current += 1; }, []);

  const analyze = async () => {
    const current = ++session.current; setBusy(true);
    const output = [];
    for (const photo of photos) {
      try { output.push(await inspectPhoto(photo)); }
      catch (failure) { output.push({ error: failure.message }); }
      if (session.current !== current) return;
    }
    setResults(output); setBusy(false);
  };

  const scanDamage = async () => {
    const current = ++session.current; setScanning(true); setScan(null); setNoteAdded(false);
    try {
      const images = [];
      for (const photo of photos.slice(0, MAX_SCAN_PHOTOS)) images.push(await toScanImage(photo));
      if (session.current !== current) return;
      const result = await apiClient.inspectVehiclePhotos(images, { id: vehicle.id, title: vehicle.title, version: vehicle.version, year: vehicle.year, color: vehicle.color });
      if (session.current !== current) return;
      setScan(result);
    } catch (failure) {
      if (session.current === current) setScan({ status: 'erro', message: failure.message || 'Não foi possível analisar as fotos.' });
    } finally {
      if (session.current === current) setScanning(false);
    }
  };

  const addToNote = () => {
    const text = findingsToNote(scan);
    if (!text || !onNoteChange) return;
    onNoteChange([note.trim(), text].filter(Boolean).join('\n\n').slice(0, 2000));
    setNoteAdded(true);
  };

  if (!photos.length) return null;
  const ok = scan?.status === 'ok';
  const findings = ok ? sortFindings(scan.findings) : [];
  const counts = ok ? countBySeverity(scan.findings) : null;
  return <section data-photo-inspection className="mt-3 space-y-3 rounded-xl border border-slate-300 bg-white p-4 text-slate-900">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-sm font-bold">Scanner de avarias</h3>
        <p className="text-xs text-slate-600">A IA analisa as fotos e aponta amassados, riscos, pintura, vidros, faróis e rodas com problema.{photos.length > MAX_SCAN_PHOTOS ? ` Serão analisadas as ${MAX_SCAN_PHOTOS} primeiras fotos.` : ''}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={scanDamage} disabled={scanning} className="min-h-11 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white disabled:opacity-50">{scanning ? 'Analisando fotos…' : 'Escanear avarias'}</button>
        <button type="button" onClick={analyze} disabled={busy} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-800 disabled:opacity-50">{busy ? 'Verificando…' : 'Verificar luz e tamanho'}</button>
      </div>
    </div>

    {scanning && <p role="status" className="text-sm text-slate-700">Enviando as fotos para análise. Isso costuma levar alguns segundos.</p>}
    {scan && !ok && <p role={scan.status === 'erro' ? 'alert' : 'status'} className="rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-800">{scan.message || 'Não foi possível analisar as fotos.'}</p>}

    {ok && <div className="space-y-3" aria-live="polite">
      <div className={`rounded-lg border p-3 ${CONDITION_TONE[scan.overallCondition] || CONDITION_TONE.inconclusivo}`}>
        <p className="text-sm font-bold">{CONDITION_LABEL[scan.overallCondition] || 'Inconclusivo'} · {scan.findings.length} avaria(s) em {scan.photos} foto(s)</p>
        {scan.findings.length > 0 && <p className="text-xs">Graves: {counts.grave} · Moderadas: {counts.moderada} · Leves: {counts.leve}</p>}
        {scan.summary && <p className="mt-1 text-sm">{scan.summary}</p>}
      </div>
      {findings.length > 0 && <ol className="space-y-2">
        {findings.map((item, index) => <li key={`${item.photo}-${index}`} className="rounded-lg border border-slate-200 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${SEVERITY_TONE[item.severity]?.badge || ''}`}>{SEVERITY_LABEL[item.severity] || item.severity}</span>
            <strong>{CATEGORY_LABEL[item.category] || item.category}</strong>
            <span className="text-slate-600">{item.location} · foto {item.photo}</span>
            <span className="ml-auto text-xs text-slate-500">confiança {Math.round(item.confidence * 100)}%</span>
          </div>
          {item.description && <p className="mt-1 text-slate-700">{item.description}</p>}
          {item.repair && <p className="text-xs text-slate-600">Reparo provável: {item.repair}</p>}
          {item.confidence < LOW_CONFIDENCE && <p className="text-xs font-semibold text-amber-800">Baixa confiança: verifique presencialmente.</p>}
        </li>)}
      </ol>}
      {scan.photoQuality?.filter(item => !item.usable || item.note).map(item => <p key={`q-${item.photo}`} className="text-xs text-slate-600">Foto {item.photo}: {item.note || 'imagem pouco útil para avaliar.'}</p>)}
      <p className="text-xs text-slate-500">{scan.disclaimer}</p>
      {onNoteChange && <button type="button" onClick={addToNote} disabled={noteAdded} className="min-h-11 rounded-lg border border-blue-700 px-4 text-sm font-semibold text-blue-800 disabled:opacity-60">{noteAdded ? 'Adicionado às observações' : 'Adicionar às observações da avaliação'}</button>}
    </div>}

    <div className="grid gap-3 sm:grid-cols-2">{photos.map((photo, index) => {
      const marks = ok ? findings.filter(item => item.photo === index + 1 && boxStyle(item.box)) : [];
      return <figure key={`${index}-${photo.slice(-20)}`} className="min-w-0 rounded-lg border border-slate-200 p-2">
        <div className="relative">
          <img src={photo} alt={`Foto ${index + 1} para inspeção`} className="block h-auto max-h-56 w-full rounded-lg bg-slate-100 object-contain" />
          {marks.map((item, markIndex) => <span key={markIndex} title={`${CATEGORY_LABEL[item.category] || item.category} · ${SEVERITY_LABEL[item.severity] || item.severity}`} style={boxStyle(item.box)} className={`pointer-events-none absolute rounded border-2 ${SEVERITY_TONE[item.severity]?.box || 'border-rose-600'}`} aria-hidden="true" />)}
        </div>
        <figcaption className="mt-2 text-xs text-slate-700">Foto {index + 1}{marks.length ? ` · ${marks.length} área(s) marcada(s)` : ''}{results[index] ? ` · ${results[index].error || `${results[index].width} × ${results[index].height} px · ${results[index].lighting}`}` : ''}</figcaption>
      </figure>;
    })}</div>

    {onNoteChange && <label className="block text-sm font-semibold">Observações da avaliação<textarea value={note} onChange={event => onNoteChange(event.target.value)} maxLength={2000} rows={4} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900" /><span className="block text-xs font-normal text-slate-600">Avaliação {storageLabel}.</span></label>}
  </section>;
}

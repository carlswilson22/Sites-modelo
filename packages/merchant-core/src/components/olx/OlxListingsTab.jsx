import React from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Image as ImageIcon, PauseCircle, RefreshCw, RotateCcw, Search, UploadCloud } from 'lucide-react';
import { VehicleImage } from '../common/VehicleImage';
import { getVehicleGallery } from '../../utils/vehicleGallery';
import {
  OLX_STATUS_FILTERS, listingCompleteness, listingMetrics, listingPriceDivergence, listingStatus, listingStatusLabels,
  vehicleDaysInStock, vehicleId, vehicleKm, vehicleOrigin, vehiclePhotos, vehiclePrice, vehicleTitle, vehicleVersion, vehicleYear,
} from '../../utils/olxListings.js';
import { brl, km as kmText, olxField, olxGhost, olxPrimary, olxSecondary, olxStatusStyle } from './olxTheme.js';

function firstPhoto(vehicle) {
  const fromGallery = getVehicleGallery(vehicle)[0];
  if (fromGallery) return fromGallery;
  const raw = vehicle?.cover_photo || vehicle?.imagemPrincipal || vehicle?.photos?.[0] || vehicle?.imagens?.[0];
  if (typeof raw === 'string') return raw.trim();
  if (raw && typeof raw === 'object' && typeof raw.url === 'string') return raw.url.trim();
  return '';
}

export function OlxListingsTab({
  vehicles, hub, selected, query, statusFilter, onQuery, onStatusFilter, onToggle, onToggleAll,
  onPublish, onUpdate, onPause, onResume, onRetry, onOpenConversations, onBatchPublish, onBatchPause, onBatchPrice,
}) {
  const allSelected = vehicles.length > 0 && vehicles.every(vehicle => selected.includes(vehicleId(vehicle)));
  return <div data-olx-listings className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative min-w-[14rem] flex-1 text-sm font-medium text-[#5b3a12]">
        <span className="sr-only">Buscar veículo</span>
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a9702a]" />
        <input value={query} onChange={event => onQuery(event.target.value)} placeholder="Buscar por modelo, placa, código ou ano" className={`${olxField} mt-0 pl-9`} />
      </label>
      <div role="group" aria-label="Filtrar anúncios por status" className="flex flex-wrap gap-1">
        {OLX_STATUS_FILTERS.map(item => <button key={item.id} type="button" aria-pressed={statusFilter === item.id} onClick={() => onStatusFilter(item.id)}
          className={`min-h-9 rounded-lg border px-2.5 text-xs font-semibold ${statusFilter === item.id ? 'border-[#7a4a12] bg-[#7a4a12] text-[#fff8ea]' : 'border-[#d8bd85] bg-white text-[#6b4310] hover:bg-[#fdf3df]'}`}>{item.label}</button>)}
      </div>
    </div>

    {selected.length > 0 && <div data-olx-batch className="flex flex-wrap items-center gap-2 rounded-xl border border-[#d8bd85] bg-[#fdf3df] px-3 py-2 text-sm text-[#6b4310]">
      <strong>{selected.length} selecionado{selected.length === 1 ? '' : 's'}</strong>
      <button type="button" onClick={onBatchPublish} className={olxGhost}>Publicar selecionados</button>
      <button type="button" onClick={onBatchPrice} className={olxGhost}>Atualizar preços</button>
      <button type="button" onClick={onBatchPause} className={olxGhost}>Pausar selecionados</button>
    </div>}

    <div className="overflow-hidden rounded-2xl border border-[#e8d5a8] bg-white">
      {!vehicles.length && <p className="p-5 text-sm text-[#7a5a2e]">Nenhum veículo encontrado. Cadastre veículos no estoque ou ajuste a busca e os filtros.</p>}
      {vehicles.length > 0 && <div className="flex items-center gap-3 border-b border-[#f0e2c4] px-4 py-2 text-xs font-semibold uppercase text-[#8a6a3a]">
        <input type="checkbox" checked={allSelected} onChange={event => onToggleAll(event.target.checked)} aria-label="Selecionar todos os veículos" />
        <span>{vehicles.length} veículo{vehicles.length === 1 ? '' : 's'} nesta visão</span>
      </div>}
      <ul className="divide-y divide-[#f0e2c4]">{vehicles.map(vehicle => {
        const id = vehicleId(vehicle);
        const listing = hub.listings[id];
        const status = listingStatus(vehicle, listing);
        const { ready, pending } = listingCompleteness(vehicle, hub.settings);
        const divergence = listingPriceDivergence(vehicle, listing);
        const metrics = listingMetrics(listing);
        const photos = vehiclePhotos(vehicle).filter(photo => !String(photo).includes('placeholder')).length;
        const conversations = hub.conversations.filter(item => item.vehicleId === id);
        const unread = conversations.reduce((sum, item) => sum + (Number(item.unread) || 0), 0);
        return <li key={id} data-olx-vehicle={id} className="flex flex-wrap items-center gap-3 p-4">
          <input type="checkbox" checked={selected.includes(id)} onChange={() => onToggle(id)} aria-label={`Selecionar ${vehicleTitle(vehicle)}`} />
          <VehicleImage src={firstPhoto(vehicle)} alt={vehicleTitle(vehicle)} className="h-14 w-20 shrink-0 rounded-lg bg-[#f4ead2] object-cover" />
          <div className="min-w-0 flex-1">
            <strong className="block truncate text-[#4a3413]">{vehicleTitle(vehicle)}</strong>
            <span className="block text-sm text-[#7a5a2e]">
              {brl(vehiclePrice(vehicle))} · {vehicleYear(vehicle) || 'ano —'} · {kmText(vehicleKm(vehicle))} · {vehicleOrigin(vehicle)} · {vehicleDaysInStock(vehicle) === null ? 'Sem data' : `${vehicleDaysInStock(vehicle)} dias em estoque`}
            </span>
            <span className="flex flex-wrap items-center gap-2 text-xs text-[#8a6a3a]">
              <span className="inline-flex items-center gap-1"><ImageIcon aria-hidden="true" className="h-3 w-3" />{photos} foto{photos === 1 ? '' : 's'}</span>
              {divergence.diverged && <span data-olx-divergence className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900">Publicado {brl(divergence.publishedPrice)} · estoque {brl(divergence.stockPrice)}</span>}
              {ready ? <span className="inline-flex items-center gap-1 font-semibold text-[#1f3448]"><CheckCircle2 aria-hidden="true" className="h-3 w-3" />Pronto para publicar</span>
                : <span className="inline-flex items-center gap-1 font-semibold text-[#8d560d]"><AlertTriangle aria-hidden="true" className="h-3 w-3" />{pending.length} pendência{pending.length === 1 ? '' : 's'}</span>}
            </span>
            {listing && status !== 'nao_publicado' && <span className="mt-1 block text-xs text-[#8a6a3a]">
              {metrics.views} visualizações · {metrics.clicks} cliques · {metrics.favorites} favoritos · {metrics.leads} leads
            </span>}
            {status === 'erro' && listing?.error && <span className="mt-1 block text-xs font-semibold text-[#b3261e]">Motivo: {listing.error}</span>}
          </div>
          <span data-olx-status={status} className={`rounded-full px-3 py-1 text-xs font-semibold ${olxStatusStyle[status]}`}>{listingStatusLabels[status]}</span>
          <span className="flex flex-wrap gap-2">
            {status === 'nao_publicado' && <button type="button" onClick={() => onPublish(vehicle)} className={olxPrimary}><UploadCloud aria-hidden="true" className="h-4 w-4" />Publicar na OLX</button>}
            {status === 'publicando' && <span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#d8bd85] bg-[#fdf3df] px-3 text-sm font-semibold text-[#6b4310]"><RefreshCw aria-hidden="true" className="h-4 w-4 animate-spin" />Publicando…</span>}
            {status === 'publicado' && <>
              <button type="button" onClick={() => onUpdate(vehicle)} className={olxSecondary}><RefreshCw aria-hidden="true" className="h-4 w-4" />Atualizar anúncio</button>
              <button type="button" onClick={() => onPause(vehicle)} className={olxSecondary}><PauseCircle aria-hidden="true" className="h-4 w-4" />Pausar</button>
              <button type="button" onClick={() => onOpenConversations(id)} className={olxGhost}>Ver conversas ({unread})</button>
            </>}
            {status === 'desatualizado' && <>
              <span className="inline-flex items-center rounded-lg border border-amber-300 bg-amber-50 px-2 text-xs font-semibold text-amber-900">Preço/dados alterados no estoque</span>
              <button type="button" onClick={() => onUpdate(vehicle)} className={olxPrimary}><RefreshCw aria-hidden="true" className="h-4 w-4" />Sincronizar alterações</button>
            </>}
            {status === 'pausado' && <button type="button" onClick={() => onResume(vehicle)} className={olxSecondary}><RotateCcw aria-hidden="true" className="h-4 w-4" />Reativar</button>}
            {status === 'erro' && <button type="button" onClick={() => onRetry(vehicle)} className={olxPrimary}><RefreshCw aria-hidden="true" className="h-4 w-4" />Ver motivo e tentar novamente</button>}
            {status === 'publicado' && <button type="button" onClick={() => onOpenConversations(id)} className={olxGhost}><ExternalLink aria-hidden="true" className="h-3 w-3" />Ver na OLX</button>}
          </span>
        </li>;
      })}</ul>
    </div>
  </div>;
}

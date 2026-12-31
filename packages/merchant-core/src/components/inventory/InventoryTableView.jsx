import React from 'react';
import { Edit2, Image as ImageIcon, Eye, EyeOff, FileCheck2, AlertTriangle, Lock } from 'lucide-react';
import { VehicleImage } from '../common/VehicleImage';
import {
  LIFECYCLE_STATUS_META,
  OWNERSHIP_LABELS,
  formatVehicleDisplayName,
  warrantyStatus
} from '../../utils/inventoryLifecycle';
import { hasDepositReceipt, vehicleLifecycleStatus, vehicleOwnershipType } from '../../utils/vehicles';

const brl = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export function InventoryTableView({
  vehicles,
  healthById,
  canToggleReceipt = false,
  onEdit,
  onOpenPhotos,
  onTogglePublish,
  onToggleDepositReceipt,
  onOpenAction
}) {
  return (
    <div className="rounded-2xl border border-[#e8d5a8] bg-white overflow-hidden shadow-sm">
      <div role="region" aria-label="Tabela de auditoria do estoque" tabIndex={0} className="overflow-x-auto">
        <table className="min-w-[1160px] w-full text-left text-xs text-[#4a3413]">
          <thead className="bg-[#fdf3df] border-b border-[#e8d5a8] text-[11px] font-bold uppercase tracking-wider text-[#8a6a3a]">
            <tr>
              <th scope="col" className="px-4 py-3">Veículo</th>
              <th scope="col" className="px-3 py-3">Placa / Código</th>
              <th scope="col" className="px-3 py-3">Modalidade</th>
              <th scope="col" className="px-3 py-3">Status</th>
              <th scope="col" className="px-3 py-3">Dias</th>
              <th scope="col" className="px-3 py-3">Anunciado</th>
              <th scope="col" className="px-3 py-3">Custo / Margem est.</th>
              <th scope="col" className="px-3 py-3">Fotos</th>
              <th scope="col" className="px-3 py-3">Vitrine</th>
              <th scope="col" className="px-3 py-3">OLX</th>
              <th scope="col" className="px-3 py-3">Views / Leads</th>
              <th scope="col" className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#efe1c4]">
            {vehicles.map(car => {
              const h = healthById.get(car.id) || {};
              const status = vehicleLifecycleStatus(car);
              const ownership = vehicleOwnershipType(car);
              const statusMeta = LIFECYCLE_STATUS_META[status] || LIFECYCLE_STATUS_META.disponivel;
              const projectedMargin = h.totalCost > 0 ? Number(car.price || 0) - h.totalCost : null;
              return (
                <tr key={car.id} data-inventory-table-row={car.id} className="hover:bg-[#fffaf0]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <VehicleImage src={car.cover_photo || car.imagemPrincipal || '/images/placeholder-carro.jpg'} alt={car.title} className="h-11 w-16 rounded-lg object-cover shrink-0 border border-[#e8d5a8]" />
                      <div>
                        <div className="font-bold text-[#4a3413]">{formatVehicleDisplayName(car)}</div>
                        <div className="text-[11px] text-[#7a5a2e]">{car.version} · {car.year}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    <div className="font-semibold">{car.plate || 'Sem placa'}</div>
                    <div className="text-[11px] text-[#8a6a3a]">{car.internal_code || `EST-${car.id}`}</div>
                  </td>
                  <td className="px-3 py-3 font-semibold">{OWNERSHIP_LABELS[ownership]}</td>
                  <td className="px-3 py-3">
                    <span data-inventory-status={status} className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${statusMeta.badgeClass}`}>
                      {statusMeta.label}
                    </span>
                    {status === 'reservado' && (() => {
                      const receiptDone = hasDepositReceipt(car);
                      const tone = receiptDone
                        ? 'border-[#4a3413] bg-white text-[#4a3413]'
                        : 'border-[#b3261e] bg-[#fdf3df] text-[#b3261e]';
                      if (canToggleReceipt && onToggleDepositReceipt) {
                        return (
                          <button
                            type="button"
                            data-inventory-deposit-receipt
                            data-receipt-state={receiptDone ? 'sim' : 'nao'}
                            onClick={() => onToggleDepositReceipt(car)}
                            className={`mt-1 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${tone}`}
                          >
                            {receiptDone ? <FileCheck2 className="w-3 h-3" aria-hidden="true" /> : <AlertTriangle className="w-3 h-3" aria-hidden="true" />}
                            {receiptDone ? 'Sinal: Com recibo' : 'Sinal: Sem recibo'}
                          </button>
                        );
                      }
                      return (
                        <span
                          data-inventory-deposit-receipt
                          data-receipt-state={receiptDone ? 'sim' : 'nao'}
                          className={`mt-1 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${tone}`}
                        >
                          {receiptDone ? <FileCheck2 className="w-3 h-3" aria-hidden="true" /> : <AlertTriangle className="w-3 h-3" aria-hidden="true" />}
                          {receiptDone ? 'Sinal: Com recibo' : 'Sinal: Sem recibo'}
                        </span>
                      );
                    })()}
                    {status === 'vendido' && (() => {
                      const warranty = warrantyStatus(car);
                      if (!warranty) return null;
                      return (
                        <span
                          data-inventory-warranty
                          data-warranty-state={warranty.expired ? 'encerrada' : 'ativa'}
                          className={`mt-1 block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                            warranty.expired
                              ? 'border-[#d8bd85] bg-[#fdf3df] text-[#6b4310]'
                              : 'border-[#4a3413] bg-white text-[#4a3413]'
                          }`}
                        >
                          Garantia: {warranty.expired ? 'encerrada' : `${warranty.remainingDays} dias`}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="px-3 py-3 tabular-nums font-semibold">
                    {h.missingEntryDate ? <span className="rounded border border-[#d8bd85] bg-[#fdf3df] px-1.5 py-0.5 text-[#6b4310]">Sem data</span> : `${h.days} dias`}
                  </td>
                  <td className="px-3 py-3 tabular-nums font-bold">{brl(car.price)}</td>
                  <td className="px-3 py-3 tabular-nums">
                    {h.totalCost > 0 ? (
                      <>
                        <div>{brl(h.totalCost)}</div>
                        <div className="text-[11px] font-semibold text-[#4a3413]">+{brl(projectedMargin)}</div>
                      </>
                    ) : (
                      <span className={`font-semibold ${ownership === 'proprio' ? 'text-[#b3261e]' : 'text-[#7a5a2e]'}`}>{ownership === 'proprio' ? 'Custo pendente' : 'Terceiros'}</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <button type="button" onClick={() => onOpenPhotos(car)} className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${h.belowMinPhotos ? 'border-[#b3261e] bg-[#fdf3df] text-[#b3261e]' : 'border-[#d8bd85] bg-[#fdf3df] text-[#6b4310]'}`}>
                      Fotos ({h.photos})
                    </button>
                  </td>
                  <td className="px-3 py-3">
                    {(() => {
                      const canPublish = ['disponivel', 'reservado'].includes(status);
                      return (
                        <button
                          type="button"
                          onClick={() => onTogglePublish(car.id)}
                          data-publish-toggle={canPublish ? 'enabled' : 'locked'}
                          title={!canPublish ? `Veículo ${statusMeta.label} fica oculto na vitrine. Altere o status para Disponível para publicar.` : (car.is_published ? 'Publicado na Vitrine (clique para ocultar)' : 'Oculto na Vitrine (clique para publicar)')}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                            !canPublish
                              ? 'border-[#b3261e] bg-[#fdeceb] text-[#b3261e]'
                              : 'border-[#d8bd85] bg-white text-[#5b3a12]'
                          }`}
                        >
                          {!canPublish ? <><Lock className="w-3 h-3 text-[#b3261e]" /> Oculto ({statusMeta.label})</> : car.is_published ? <><Eye className="w-3 h-3 text-[#4a3413]" /> Na vitrine</> : <><EyeOff className="w-3 h-3 text-[#b3261e]" /> Oculto</>}
                        </button>
                      );
                    })()}
                  </td>
                  <td className="px-3 py-3">
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                      h.olxStatus === 'desatualizado' || h.olxStatus === 'erro'
                        ? 'border-[#b3261e] bg-[#fdf3df] text-[#b3261e]'
                        : 'border-[#e8d5a8] bg-[#f4ead2] text-[#6b4310]'
                    }`}>
                      {h.olxStatus === 'publicado' ? 'Publicado' : h.olxStatus === 'desatualizado' ? 'Desatualizado' : h.olxStatus === 'pausado' ? 'Pausado' : h.olxStatus === 'erro' ? 'Erro' : 'Não publicado'}
                    </span>
                  </td>
                  <td className="px-3 py-3 tabular-nums">{h.views} / {h.leadsCount}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button type="button" onClick={() => onEdit(car)} title="Editar Veículo" className="rounded-lg border border-[#d8bd85] bg-white p-1.5 text-[#6b4310] hover:bg-[#fdf3df]">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => onOpenAction('vender', car)} className="rounded-lg bg-[#7a4a12] px-2 py-1 text-[11px] font-semibold text-[#fff8ea] hover:bg-[#5f3a0e]">
                        Vender
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * packages/merchant-core/src/pages/InventoryView.jsx
 * Gestão de Estoque — Fonte única de cadastro, fotos, disponibilidade e ciclo de vida dos veículos.
 */
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Car, Plus, Search, Eye, EyeOff, Image as ImageIcon, Edit2, Clock,
  Download, Layers, LayoutGrid, List, Shield, MoreVertical, ChevronDown,
  AlertTriangle, CheckCircle2, Trash2, Archive, RotateCcw, Copy, ExternalLink, Wallet, Calculator,
  QrCode, FileText, ShieldCheck, FileCheck2, Lock
} from 'lucide-react';
import { storeSync } from '../services/storeSync';
import { isRemote } from '../services/remote';
import { vehiclesRepository } from '../services/vehiclesRepository';
import { financeRepository } from '../services/financeRepository';
import { readOlxHub } from '../services/olxHub';
import { readEvaluations } from '../utils/fipeHistory';
import { analyticsAdapter } from '../services/analyticsAdapter';
import { readGoals } from '../utils/storeMetrics';
import { normalizeOlxSettings } from '../utils/olxSettings';
import { getVehicleGallery } from '../utils/vehicleGallery';
import { useAuth } from '../context/AuthContext';
import { VehicleImage } from '../components/common/VehicleImage';
import { PortalModal } from '../components/common/PortalModal';
import { VehicleForm } from '../components/inventory/VehicleForm';
import { VehiclePhotosModal } from '../components/inventory/VehiclePhotosModal';
import { VehicleQrModal } from '../components/inventory/VehicleQrModal';
import { VehicleTransitionModal } from '../components/inventory/VehicleTransitionModal';
import { InventoryTableView } from '../components/inventory/InventoryTableView';
import {
  hasDepositReceipt,
  isActiveInventory,
  isConsignedStock,
  isOwnStock,
  isPartnerStock,
  isPublishedVehicle,
  toStoreIsoDate,
  vehicleLifecycleStatus,
  vehicleOwnershipType
} from '../utils/vehicles';
import {
  LIFECYCLE_STATUS_META,
  OWNERSHIP_LABELS,
  URGENCY_COLOR,
  buildInventoryCsv,
  buildInventoryExportCsv,
  buildInventoryExportJson,
  computeInventoryKpis,
  formatVehicleDisplayName,
  vehicleHealthSummary,
  vehiclePatioUrl,
  warrantyStatus
} from '../utils/inventoryLifecycle';
import { apiClient } from '../services/apiClient';
import { inventoryCapabilities } from '../utils/inventoryPermissions';
import { encodeQr, qrSvgMarkup } from '../utils/qrCode';
import { buildVehicleQrCardHtml, buildVehicleSpecSheetHtml } from '../utils/vehicleSpecSheet';
import { printDocument } from '../utils/printDocument';
import { buildExportFilename, resolveStoreDisplayName } from '../utils/exportNaming';
import { getStoreCapabilities } from '../utils/storeCapabilities';

const brl = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const selectCls = 'rounded-xl border border-[#e2cfa4] bg-white px-3 py-2 text-xs font-medium text-[#4a3413] focus:border-[#7a4a12] focus:outline-none';

export function InventoryView({ storeKey = 'autoelite', defaultVehicles = [], dealership, tier = 1, onNavigateTo }) {
  const { hasRole } = useAuth();
  // Pacotes e perfis: um recurso fora do pacote não aparece na tela.
  const olxEnabled = tier >= 2;
  const consignmentsEnabled = tier >= 2;
  const fipeEnabled = tier >= 2;
  const marketPricingEnabled = tier >= 3;
  const financialEnabled = tier >= 2;
  const caps = inventoryCapabilities(tier, hasRole('proprietario') ? 'proprietario' : hasRole('gerente') ? 'gerente' : 'atendente');
  const storeCaps = getStoreCapabilities(storeKey);
  const supportsArmoring = storeCaps.supportsArmoring;
  const canManage = caps.canBatch;
  const canSeeCosts = caps.canSeeCosts;
  const storeName = resolveStoreDisplayName(dealership, storeKey);
  const [vehicles, setVehicles] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [leads, setLeads] = useState([]);
  const [olxHub, setOlxHub] = useState(() => readOlxHub(storeKey));
  const [evaluations, setEvaluations] = useState(() => readEvaluations(storeKey));
  const [analyticsSummary, setAnalyticsSummary] = useState(null);

  const [searchTerm, setSearchTerm] = useState(() => {
    try {
      const hint = globalThis.sessionStorage?.getItem(`inventory_focus_${storeKey}`);
      if (hint) {
        globalThis.sessionStorage.removeItem(`inventory_focus_${storeKey}`);
        return hint;
      }
    } catch { /* opcional */ }
    return '';
  });
  const [filterPill, setFilterPill] = useState('todos');
  const [filterVisibility, setFilterVisibility] = useState('todos');
  const [filterOlx, setFilterOlx] = useState('todos');
  const [filterPending, setFilterPending] = useState('todos');
  const [filterArmored, setFilterArmored] = useState(false);
  const [sortBy, setSortBy] = useState('recentes');
  const [viewMode, setViewMode] = useState('grade');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPhotosModalOpen, setIsPhotosModalOpen] = useState(false);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [transitionModal, setTransitionModal] = useState(null);
  const [qrVehicle, setQrVehicle] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [isReadingPhotos, setIsReadingPhotos] = useState(false);
  const photoSession = useRef(0);
  const readingPhotos = useRef(false);
  const formSession = useRef(0);

  const [photosList, setPhotosList] = useState([]);
  const [photoReview, setPhotoReview] = useState('');
  const [batchCsv, setBatchCsv] = useState('');
  const [batchMessage, setBatchMessage] = useState('');

  useEffect(() => () => { photoSession.current += 1; }, []);

  const refreshLinkedSources = () => {
    setExpenses(financeRepository.list(storeKey, 'vehicle'));
    setLeads(storeSync.getLeads(storeKey));
    setOlxHub(readOlxHub(storeKey));
    setEvaluations(readEvaluations(storeKey));
    try {
      setAnalyticsSummary(analyticsAdapter.getSummary?.(storeKey) || null);
    } catch { /* opcional */ }
  };

  useEffect(() => {
    setVehicles(vehiclesRepository.getAll(storeKey, defaultVehicles));
    refreshLinkedSources();

    const unsubStore = storeSync.subscribe(storeKey, (detail) => {
      if (detail.type === 'VEHICLES_UPDATED') {
        setVehicles(detail.vehicles);
        setOlxHub(readOlxHub(storeKey));
      }
      if (detail.type === 'LEADS_UPDATED') setLeads(detail.leads);
      if (detail.type === 'EXPENSES_UPDATED') setExpenses(detail.expenses);
    });
    const unsubFin = financeRepository.subscribe(storeKey, () => {
      setExpenses(financeRepository.list(storeKey, 'vehicle'));
    });
    return () => {
      unsubStore();
      unsubFin();
    };
  }, [storeKey]);

  const goals = useMemo(() => readGoals(storeKey), [storeKey, vehicles]);
  const staleDays = Number(goals.staleDays) > 0 ? Number(goals.staleDays) : 60;
  const olxSettings = useMemo(() => normalizeOlxSettings(olxHub?.settings), [olxHub]);

  const healthById = useMemo(() => {
    const map = new Map();
    for (const vehicle of vehicles) {
      map.set(vehicle.id, vehicleHealthSummary(vehicle, {
        expenses,
        olxHub,
        olxSettings,
        analyticsSummary,
        leads,
        evaluations,
        staleDays
      }));
    }
    return map;
  }, [vehicles, expenses, olxHub, olxSettings, analyticsSummary, leads, evaluations, staleDays]);

  const kpis = useMemo(() => computeInventoryKpis(vehicles, {
    expenses,
    olxHub,
    olxSettings,
    staleDays
  }), [vehicles, expenses, olxHub, olxSettings, staleDays]);

  const pillCounts = useMemo(() => ({
    todos: vehicles.filter(v => vehicleLifecycleStatus(v) !== 'arquivado').length,
    proprio: vehicles.filter(v => isActiveInventory(v) && isOwnStock(v)).length,
    consignado: vehicles.filter(v => isActiveInventory(v) && isConsignedStock(v)).length,
    parceiro: vehicles.filter(v => isActiveInventory(v) && isPartnerStock(v)).length,
    em_preparacao: vehicles.filter(v => vehicleLifecycleStatus(v) === 'em_preparacao').length,
    reservado: vehicles.filter(v => vehicleLifecycleStatus(v) === 'reservado').length,
    vendido: vehicles.filter(v => vehicleLifecycleStatus(v) === 'vendido').length,
    devolvido: vehicles.filter(v => vehicleLifecycleStatus(v) === 'devolvido').length
  }), [vehicles]);

  const filteredVehicles = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const list = vehicles.filter(v => {
      const status = vehicleLifecycleStatus(v);
      const ownership = vehicleOwnershipType(v);
      const h = healthById.get(v.id) || {};

      if (query) {
        const hay = [
          v.title, v.nome, v.marca, v.brand, v.version, v.versao,
          v.color, v.cor, v.year, v.ano, v.plate, v.placa,
          v.chassis, v.chassi, v.renavam, v.internal_code
        ].map(x => String(x || '').toLowerCase());
        if (!hay.some(field => field.includes(query))) return false;
      }

      if (filterPill === 'todos') {
        if (status === 'arquivado') return false;
      } else if (['proprio', 'consignado', 'parceiro'].includes(filterPill)) {
        if (!isActiveInventory(v) || ownership !== filterPill) return false;
      } else if (filterPill === 'disponiveis') {
        if (status !== 'disponivel') return false;
      } else if (filterPill === 'pendencias') {
        if (!h.hasAdPending) return false;
      } else if (filterPill === 'parados') {
        if (!h.isStale) return false;
      } else if (status !== filterPill) {
        return false;
      }

      if (filterVisibility === 'vitrine' && !isPublishedVehicle(v)) return false;
      if (filterVisibility === 'ocultos' && isPublishedVehicle(v)) return false;

      if (filterOlx !== 'todos' && h.olxStatus !== filterOlx) return false;

      if (filterPending === 'fotos' && !h.belowMinPhotos) return false;
      if (filterPending === 'custo' && !h.costPending) return false;
      if (filterPending === 'parados' && !h.isStale) return false;
      if (filterPending === 'sem_data' && !h.missingEntryDate) return false;
      if (filterPending === 'checklist' && !h.checklistIncomplete) return false;

      if (supportsArmoring && filterArmored && !(v.armored || v.blindado)) return false;
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'dias_desc') sorted.sort((a, b) => (healthById.get(b.id)?.days ?? -1) - (healthById.get(a.id)?.days ?? -1));
    else if (sortBy === 'preco_desc') sorted.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    else if (sortBy === 'preco_asc') sorted.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    else if (sortBy === 'km_asc') sorted.sort((a, b) => (Number(a.km) || 0) - (Number(b.km) || 0));
    return sorted;
  }, [vehicles, healthById, searchTerm, filterPill, filterVisibility, filterOlx, filterPending, filterArmored, supportsArmoring, sortBy]);

  const saveVehicle = async (vehicle, options) => {
    try {
      const next = await vehiclesRepository.saveVehicle(storeKey, vehicle, defaultVehicles, options);
      setVehicles(next);
      await launchPreparationCosts(vehicle, next);
      refreshLinkedSources();
      setError('');
      setFeedback('Veículo salvo e sincronizado em todas as abas.');
      return true;
    } catch (failure) {
      setError(failure.message || 'Não foi possível salvar o estoque. Seus dados foram preservados.');
      return false;
    }
  };

  /** Lança no Financeiro por veículo cada custo informado no checklist de preparação. */
  const launchPreparationCosts = async (vehicle, savedList) => {
    const checklist = vehicle?.preparation_checklist || {};
    const saved = (savedList || []).find(item => String(item.id) === String(vehicle.id));
    if (!saved) return;
    const existing = financeRepository.list(storeKey, 'vehicle');
    for (const [key, entry] of Object.entries(checklist)) {
      const amount = Number(entry?.cost) || 0;
      if (!(amount > 0)) continue;
      const already = existing.some(item => String(item.vehicle_id) === String(saved.id) && item.preparation_item === key);
      if (already) continue;
      const todayDate = toStoreIsoDate();
      await financeRepository.save(storeKey, 'vehicle', {
        vehicle_id: saved.id,
        kind: 'custo',
        category: 'preparacao',
        description: `Preparação: ${key}`,
        amount,
        competence_date: todayDate,
        due_date: todayDate,
        status: 'a_pagar',
        preparation_item: key
      });
    }
  };

  const closePhotos = () => {
    photoSession.current += 1;
    readingPhotos.current = false;
    setIsReadingPhotos(false);
    setIsPhotosModalOpen(false);
  };

  const handleOpenEdit = (v = null) => {
    formSession.current += 1;
    setError('');
    setSelectedVehicle(v);
    setIsModalOpen(true);
    setOpenMenuId(null);
  };

  const handleToggleDepositReceipt = async (car) => {
    setOpenMenuId(null);
    const nextValue = !hasDepositReceipt(car);
    try {
      const nextList = await vehiclesRepository.toggleDepositReceipt(storeKey, car, nextValue, defaultVehicles);
      setVehicles(nextList);
      refreshLinkedSources();
      setError('');
      setFeedback(nextValue
        ? 'Recibo de sinal marcado no veículo reservado.'
        : 'Marcação de recibo de sinal removida do veículo reservado.');
    } catch (failure) {
      setError(failure.message || 'Não foi possível atualizar o status do recibo de sinal.');
    }
  };

  const handleTogglePublish = async (id) => {
    try {
      setVehicles(await vehiclesRepository.togglePublished(storeKey, id, defaultVehicles));
      refreshLinkedSources();
      setError('');
    } catch (failure) {
      setError(failure.message || 'Não foi possível alterar a publicação na vitrine.');
    }
  };

  const handleAttemptDelete = async (car) => {
    setOpenMenuId(null);
    if (!hasRole('proprietario', 'gerente')) {
      setError('Apenas Gerente ou Proprietário podem excluir ou arquivar veículos.');
      return;
    }
    const localCheck = vehiclesRepository.canDeleteVehicle(storeKey, car);
    if (localCheck.blocked) {
      setTransitionModal({ action: 'delete_blocked', vehicle: car, reasons: localCheck.reasons });
      return;
    }
    if (!window.confirm(`Deseja excluir definitivamente "${car.title}" do estoque?`)) return;
    try {
      setVehicles(await vehiclesRepository.deleteVehicle(storeKey, car, defaultVehicles));
      refreshLinkedSources();
      setFeedback('Veículo excluído do estoque.');
    } catch (failure) {
      if (failure?.reasons?.length || failure?.status === 409) {
        setTransitionModal({ action: 'delete_blocked', vehicle: car, reasons: failure.reasons || [failure.message] });
      } else {
        setError(failure.message || 'Não foi possível excluir o veículo.');
      }
    }
  };

  const handleOpenPhotos = (v) => {
    photoSession.current += 1;
    readingPhotos.current = false;
    setIsReadingPhotos(false);
    setError('');
    setSelectedVehicle(v);
    setPhotosList(getVehicleGallery(v));
    setPhotoReview(v.photo_review || '');
    setIsPhotosModalOpen(true);
    setOpenMenuId(null);
  };

  const handleSavePhotos = async () => {
    if (readingPhotos.current) return;
    if (selectedVehicle) {
      try {
        const next = await vehiclesRepository.savePhotos(storeKey, selectedVehicle, photosList, photoReview, defaultVehicles, tier);
        setVehicles(next);
        refreshLinkedSources();
        setFeedback('Galeria de fotos atualizada e sincronizada.');
      } catch (failure) {
        setError(failure.message || 'Não foi possível salvar a galeria de fotos.');
        return;
      }
    }
    closePhotos();
  };

  const handleConfirmTransition = async (vehicle, payload) => {
    const next = await vehiclesRepository.transitionStatus(storeKey, vehicle, payload, defaultVehicles);
    setVehicles(next);
    refreshLinkedSources();
    const msg = {
      disponibilizar: 'Veículo marcado como Disponível no estoque.',
      reservar: 'Veículo marcado como Reservado e lembrete criado na Agenda.',
      vender: 'Venda registrada! Estoque, DRE e Central OLX atualizados.',
      devolver: 'Devolução registrada e anúncio pausado na Central OLX.',
      arquivar: 'Veículo arquivado preservando todo o histórico financeiro e de leads.'
    }[payload.action] || 'Status do veículo atualizado.';
    setFeedback(msg);
  };

  const handleExport = (format = 'csv') => {
    if (isRemote) {
      window.open(apiClient.getInventoryExportUrl(), '_blank', 'noopener,noreferrer');
      return;
    }
    const isJson = format === 'json';
    const payload = isJson
      ? buildInventoryExportJson(vehicles, expenses)
      : buildInventoryExportCsv(vehicles, expenses);
    const blob = new Blob([payload], { type: isJson ? 'application/json;charset=utf-8;' : 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildExportFilename({
      dealership,
      storeKey,
      docType: isJson ? 'estoque-contabil' : 'estoque',
      ext: isJson ? 'json' : 'csv'
    });
    link.click();
    URL.revokeObjectURL(url);
    setFeedback(`Exportação contábil ${isJson ? 'JSON' : 'CSV'} gerada.`);
  };

  const handleExportCsv = () => handleExport('csv');

  const handleOpenPatioQr = (car) => {
    const url = vehiclePatioUrl(car, typeof window !== 'undefined' ? window.location.origin : '');
    setOpenMenuId(null);
    if (!url) {
      setError('Este veículo ainda não tem slug público para gerar o QR Code de pátio.');
      return;
    }
    setError('');
    setQrVehicle({ vehicle: car, url });
  };

  const handlePrintQrCard = () => {
    if (!qrVehicle) return;
    try {
      const qrSvg = qrSvgMarkup(encodeQr(qrVehicle.url), {
        size: 132,
        title: `QR Code de pátio de ${formatVehicleDisplayName(qrVehicle.vehicle)}`
      });
      printDocument(
        buildVehicleQrCardHtml(qrVehicle.vehicle, { storeName, publicUrl: qrVehicle.url, qrSvg }),
        { title: 'QR Code de pátio', onError: setError }
      );
      setFeedback('Cartão de QR Code enviado para impressão.');
    } catch (failure) {
      setError(failure.message || 'Não foi possível imprimir o cartão de QR Code.');
    }
  };

  const handleOpenSpecSheet = (car) => {
    setOpenMenuId(null);
    const h = healthById.get(car.id) || {};
    const url = vehiclePatioUrl(car, typeof window !== 'undefined' ? window.location.origin : '');
    try {
      const qrSvg = url
        ? qrSvgMarkup(encodeQr(url), { size: 132, title: `QR Code da ficha de ${formatVehicleDisplayName(car)}` })
        : '';
      printDocument(
        buildVehicleSpecSheetHtml(car, {
          storeName,
          publicUrl: url,
          qrSvg,
          daysInStock: h.missingEntryDate ? null : h.days,
          supportsArmoring
        }),
        { title: 'Ficha técnica', onError: setError }
      );
      setFeedback('Ficha técnica enviada para impressão (sem dados internos de custo).');
    } catch (failure) {
      setError(failure.message || 'Não foi possível gerar a ficha técnica.');
    }
  };

  const handleBatchPublish = async (publishState) => {
    const targets = filteredVehicles.filter(v => isActiveInventory(v) && vehicleLifecycleStatus(v) !== 'em_preparacao');
    for (const v of targets) {
      await vehiclesRepository.saveVehicle(storeKey, { ...v, is_published: publishState ? 1 : 0 }, defaultVehicles);
    }
    setVehicles(vehiclesRepository.getAll(storeKey, defaultVehicles));
    refreshLinkedSources();
    setBatchMessage(`${targets.length} veículo(s) ${publishState ? 'publicado(s) na vitrine' : 'ocultado(s) da vitrine'}.`);
  };

  const toggleKpiFilter = (id) => setFilterPill(prev => (prev === id ? 'todos' : id));

  return (
    <div className="space-y-5 animate-fadeIn text-[#4a3413]">
      {error && !isModalOpen && !isPhotosModalOpen && (
        <p role="alert" className="p-3 rounded-xl border border-rose-300 text-rose-800 bg-rose-50 text-xs sm:text-sm">{error}</p>
      )}
      {feedback && (
        <p role="status" className="p-3 rounded-xl border border-[#d8bd85] text-[#4a3413] bg-[#fdf3df] text-xs sm:text-sm flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-xs font-bold underline">Fechar</button>
        </p>
      )}

      {/* 1. Cabeçalho e Ações no Topo */}
      <div className="flex flex-col gap-4 pb-4 border-b border-[#e8d5a8]">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#4a3413] tracking-tight flex items-center gap-2.5">
            <Car className="w-6 h-6 text-[#7a4a12] shrink-0" />
            Gestão de Estoque
          </h1>
          <p className="text-xs sm:text-sm text-[#7a5a2e] mt-1">
            Gerencie cadastro, fotos, documentação, disponibilidade e publicação dos veículos na vitrine digital{olxEnabled ? ' e na OLX' : ''}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          {caps.canExportAccounting && (
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-[#d8bd85] bg-[#fdf3df] px-3 py-2 text-xs font-semibold text-[#6b4310] hover:bg-[#f7e7c6]"
            >
              <Download className="w-4 h-4 shrink-0" />
              Exportar Estoque (CSV)
            </button>
          )}
          {caps.canExportAccounting && (
            <button
              type="button"
              onClick={() => handleExport('json')}
              className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-[#d8bd85] bg-white px-3 py-2 text-xs font-semibold text-[#6b4310] hover:bg-[#fdf3df]"
            >
              <Download className="w-4 h-4 shrink-0" />
              Exportar Contábil (JSON)
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => { setBatchMessage(''); setIsBatchModalOpen(true); }}
              className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-[#d8bd85] bg-white px-3 py-2 text-xs font-semibold text-[#6b4310] hover:bg-[#fdf3df]"
            >
              <Layers className="w-4 h-4 shrink-0" />
              Importar / Ações em lote
            </button>
          )}
          <button
            type="button"
            onClick={() => handleOpenEdit(null)}
            className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-[#7a4a12] hover:bg-[#5f3a0e] px-4 py-2 text-xs sm:text-sm font-semibold text-[#fff8ea] shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Cadastrar Veículo
          </button>
        </div>
      </div>

      {/* 2. Faixa Compacta de KPIs Clicáveis */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3" aria-label="Indicadores do estoque">
        <button type="button" onClick={() => toggleKpiFilter('disponiveis')} className={`rounded-2xl border bg-white p-3.5 text-left transition hover:bg-[#fffaf0] ${filterPill === 'disponiveis' ? 'border-[#7a4a12] ring-2 ring-[#f3e2b8]' : 'border-[#e8d5a8]'}`}>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#8a6a3a]">Disponíveis</span>
          <div className="mt-1 text-xl font-black tabular-nums text-[#4a3413]">{kpis.availableCount}</div>
          <div className="mt-0.5 text-[11px] text-[#7a5a2e]">{kpis.reservedCount} reserv. · {kpis.preparingCount} prep.</div>
        </button>

        <button type="button" onClick={() => toggleKpiFilter('proprio')} className={`rounded-2xl border bg-white p-3.5 text-left transition hover:bg-[#fffaf0] ${filterPill === 'proprio' ? 'border-[#7a4a12] ring-2 ring-[#f3e2b8]' : 'border-[#e8d5a8]'}`}>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#8a6a3a]">Próprios</span>
          <div className="mt-1 text-xl font-black tabular-nums text-[#4a3413]">{kpis.ownCount}</div>
          <div className="mt-0.5 text-[11px] text-[#7a5a2e]">Varejo {brl(kpis.ownRetailValue)}{canSeeCosts ? ` · Custo ${brl(kpis.ownCostValue)}` : ''}</div>
        </button>

        {consignmentsEnabled && (
          <button type="button" onClick={() => toggleKpiFilter('consignado')} className={`rounded-2xl border bg-white p-3.5 text-left transition hover:bg-[#fffaf0] ${filterPill === 'consignado' ? 'border-[#7a4a12] ring-2 ring-[#f3e2b8]' : 'border-[#e8d5a8]'}`}>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#8a6a3a]">Consignados</span>
            <div className="mt-1 text-xl font-black tabular-nums text-[#4a3413]">{kpis.consignedCount}</div>
            <div className="mt-0.5 text-[11px] text-[#7a5a2e]">GMV {brl(kpis.consignedGmvValue)}</div>
          </button>
        )}

        <button type="button" onClick={() => toggleKpiFilter('parceiro')} className={`rounded-2xl border bg-white p-3.5 text-left transition hover:bg-[#fffaf0] ${filterPill === 'parceiro' ? 'border-[#7a4a12] ring-2 ring-[#f3e2b8]' : 'border-[#e8d5a8]'}`}>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#8a6a3a]">Parceiros</span>
          <div className="mt-1 text-xl font-black tabular-nums text-[#4a3413]">{kpis.partnerCount}</div>
          <div className="mt-0.5 text-[11px] text-[#7a5a2e]">GMV {brl(kpis.partnerGmvValue)}</div>
        </button>

        <button type="button" onClick={() => toggleKpiFilter('parados')} className={`rounded-2xl border bg-white p-3.5 text-left transition hover:bg-[#fffaf0] ${filterPill === 'parados' ? 'border-[#7a4a12] ring-2 ring-[#f3e2b8]' : 'border-[#e8d5a8]'}`}>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#8a6a3a]">Tempo médio real</span>
          <div className="mt-1 text-xl font-black tabular-nums text-[#4a3413]">{kpis.avgDays} dias</div>
          <div className={`mt-0.5 text-[11px] font-semibold ${kpis.staleCount > 0 ? 'text-[#b3261e]' : 'text-[#7a5a2e]'}`}>{kpis.staleCount} parados &gt; {staleDays}d</div>
        </button>

        <button type="button" onClick={() => toggleKpiFilter('pendencias')} className={`rounded-2xl border bg-white p-3.5 text-left transition hover:bg-[#fffaf0] ${filterPill === 'pendencias' ? 'border-[#7a4a12] ring-2 ring-[#f3e2b8]' : 'border-[#e8d5a8]'}`}>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#8a6a3a]">Pendências de anúncio</span>
          <div className={`mt-1 text-xl font-black tabular-nums ${kpis.pendingCount > 0 ? 'text-[#b3261e]' : 'text-[#4a3413]'}`}>{kpis.pendingCount}</div>
          <div className="mt-0.5 text-[11px] text-[#7a5a2e]">Custo, fotos{olxEnabled ? ' ou OLX' : ''}</div>
        </button>
      </div>

      {/* 3. Barra de Busca, Pílulas com Contadores, Filtros e Visão */}
      <div className="space-y-3 rounded-2xl border border-[#e8d5a8] bg-white p-4">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a6a3a]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por modelo, marca, versão, cor, placa, chassi, RENAVAM ou código..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#e2cfa4] bg-[#fffaf0] text-[#4a3413] placeholder-[#8a6a3a] text-xs sm:text-sm focus:outline-none focus:border-[#7a4a12]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Filtrar por visibilidade" value={filterVisibility} onChange={e => setFilterVisibility(e.target.value)} className={selectCls}>
              <option value="todos">Visibilidade: Todas</option>
              <option value="vitrine">Na vitrine</option>
              <option value="ocultos">Ocultos</option>
            </select>
            <select aria-label="Filtrar por publicação OLX" value={filterOlx} onChange={e => setFilterOlx(e.target.value)} className={selectCls} disabled={!olxEnabled}>
              <option value="todos">OLX: Todos</option>
              <option value="publicado">Publicado</option>
              <option value="nao_publicado">Não publicado</option>
              <option value="desatualizado">Desatualizado</option>
              <option value="pausado">Pausado</option>
              <option value="erro">Erro</option>
            </select>
            <select aria-label="Filtrar por pendências" value={filterPending} onChange={e => setFilterPending(e.target.value)} className={selectCls}>
              <option value="todos">Pendências: Todas</option>
              <option value="fotos">Sem fotos mínimas (&lt; {olxSettings.minPhotos})</option>
              <option value="custo">Sem custo lançado</option>
              <option value="sem_data">Sem data de entrada</option>
              <option value="checklist">Checklist incompleto</option>
              <option value="parados">Parados &gt; {staleDays}d</option>
            </select>
            {supportsArmoring && (
              <button
                type="button"
                aria-pressed={filterArmored}
                onClick={() => setFilterArmored(v => !v)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${filterArmored ? 'border-[#7a4a12] bg-[#7a4a12] text-[#fff8ea]' : 'border-[#e2cfa4] bg-white text-[#5b3a12]'}`}
              >
                Blindado
              </button>
            )}
            <select aria-label="Ordenar veículos" value={sortBy} onChange={e => setSortBy(e.target.value)} className={selectCls}>
              <option value="recentes">Ordenar: Mais recentes</option>
              <option value="dias_desc">Mais tempo em pátio</option>
              <option value="preco_desc">Maior preço</option>
              <option value="preco_asc">Menor preço</option>
              <option value="km_asc">Menor km</option>
            </select>

            <div role="group" aria-label="Alternar visualização" className="inline-flex rounded-xl border border-[#e2cfa4] bg-[#fffaf0] p-0.5">
              <button type="button" onClick={() => setViewMode('grade')} className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${viewMode === 'grade' ? 'bg-[#7a4a12] text-[#fff8ea]' : 'text-[#6b4310]'}`}>
                <LayoutGrid className="w-3.5 h-3.5" /> Grade
              </button>
              <button type="button" onClick={() => setViewMode('tabela')} className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${viewMode === 'tabela' ? 'bg-[#7a4a12] text-[#fff8ea]' : 'text-[#6b4310]'}`}>
                <List className="w-3.5 h-3.5" /> Tabela
              </button>
            </div>
          </div>
        </div>

        {/* Pílulas com contadores dinâmicos */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'todos', label: 'Todos', count: pillCounts.todos },
            { id: 'proprio', label: 'Próprios', count: pillCounts.proprio },
            ...(consignmentsEnabled ? [{ id: 'consignado', label: 'Consignados', count: pillCounts.consignado }] : []),
            { id: 'parceiro', label: 'Parceiros', count: pillCounts.parceiro },
            { id: 'em_preparacao', label: 'Em preparação', count: pillCounts.em_preparacao },
            { id: 'reservado', label: 'Reservados', count: pillCounts.reservado },
            { id: 'vendido', label: 'Vendidos', count: pillCounts.vendido },
            { id: 'devolvido', label: 'Devolvidos', count: pillCounts.devolvido }
          ].map(f => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterPill(f.id)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-all ${
                filterPill === f.id
                  ? 'border-[#7a4a12] bg-[#7a4a12] text-[#fff8ea]'
                  : 'border-[#e8d5a8] bg-[#fffaf0] text-[#6b4310] hover:bg-[#fdf3df]'
              }`}
            >
              {f.label} ({f.count})
            </button>
          ))}
        </div>
      </div>

      {/* 4. Listagem em Grade ou Tabela */}
      {viewMode === 'tabela' ? (
        <InventoryTableView
          vehicles={filteredVehicles}
          healthById={healthById}
          canToggleReceipt={caps.canTransitionStatus}
          onEdit={handleOpenEdit}
          onOpenPhotos={handleOpenPhotos}
          onTogglePublish={handleTogglePublish}
          onToggleDepositReceipt={handleToggleDepositReceipt}
          onOpenAction={(action, car) => setTransitionModal({ action, vehicle: car })}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {filteredVehicles.map(car => {
            const h = healthById.get(car.id) || {};
            const status = vehicleLifecycleStatus(car);
            const ownership = vehicleOwnershipType(car);
            const statusMeta = LIFECYCLE_STATUS_META[status] || LIFECYCLE_STATUS_META.disponivel;
            const published = h.published;

            return (
              <div
                key={car.id}
                data-inventory-vehicle-id={car.id}
                className={`rounded-2xl bg-white border transition-all flex flex-col justify-between overflow-visible group shadow-sm ${
                  h.isStale ? 'border-amber-400 ring-1 ring-amber-200' : 'border-[#e8d5a8] hover:border-[#cfa862]'
                }`}
              >
                <div>
                  {/* Topo da Foto com Badges Claros */}
                  <div className="relative h-48 w-full bg-[#fdf3df] overflow-hidden rounded-t-2xl">
                    <VehicleImage
                      src={car.cover_photo || car.imagemPrincipal || '/images/placeholder-carro.jpg'}
                      alt={car.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/25 pointer-events-none" />

                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5 max-w-[66%]">
                      <span data-inventory-status className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider shadow-sm ${statusMeta.badgeClass}`}>
                        {statusMeta.label}
                      </span>

                      <span data-inventory-ownership className="text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider bg-white text-[#4a3413] border border-[#e8d5a8] shadow-sm">
                        {OWNERSHIP_LABELS[ownership] || 'Próprio'}
                      </span>

                      <span data-inventory-age data-age-tone={h.missingEntryDate ? 'sem-data' : h.isStale ? 'vencido' : h.isAttention ? 'atencao' : 'ok'} className={`text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 shadow-sm border ${
                        h.missingEntryDate
                          ? 'bg-[#fdf3df] text-[#6b4310] border-[#d8bd85]'
                          : h.isStale
                            ? 'bg-[#b3261e] text-white border-[#b3261e]'
                            : h.isAttention
                              ? 'bg-[#efe1c4] text-[#4a3413] border-[#d8bd85]'
                              : 'bg-white text-[#4a3413] border-[#e8d5a8]'
                      }`}>
                        <Clock className="w-3 h-3" />
                        {h.missingEntryDate ? 'Sem data' : `${h.days} dias`}
                      </span>
                    </div>

                    {/* Toggle Rotulado de Visibilidade na Vitrine */}
                    {(() => {
                      const canPublish = ['disponivel', 'reservado'].includes(status);
                      return (
                        <button
                          type="button"
                          onClick={() => handleTogglePublish(car.id)}
                          data-publish-toggle={canPublish ? 'enabled' : 'locked'}
                          className={`absolute top-3 right-3 inline-flex min-h-8 items-center gap-1.5 rounded-xl bg-white/95 px-2.5 py-1 text-[11px] font-bold shadow-md border transition-colors ${
                            !canPublish
                              ? 'border-[#b3261e] text-[#b3261e] bg-[#fdeceb] hover:bg-[#fdeceb]'
                              : published
                                ? 'border-[#4a3413] text-[#4a3413] hover:bg-[#fdf3df]'
                                : 'border-[#b3261e] text-[#b3261e] hover:bg-[#fdf3df]'
                          }`}
                          aria-label={!canPublish ? `Oculto na vitrine (${statusMeta.label})` : (published ? 'Ocultar veículo da vitrine' : 'Publicar veículo na vitrine')}
                          aria-pressed={Boolean(published)}
                          title={!canPublish ? `Veículo ${statusMeta.label} fica oculto na vitrine. Altere o status para Disponível em Status / Ações para publicar.` : (published ? 'Publicado na Vitrine (clique para ocultar)' : 'Oculto na Vitrine (clique para publicar)')}
                        >
                          {!canPublish ? <><Lock className="w-3.5 h-3.5" /> Oculto ({statusMeta.label})</> : published ? <><Eye className="w-3.5 h-3.5" /> Na vitrine</> : <><EyeOff className="w-3.5 h-3.5" /> Oculto</>}
                        </button>
                      );
                    })()}
                  </div>

                  {/* Corpo do Card */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-bold text-[#4a3413] text-base leading-snug">{formatVehicleDisplayName(car)}</h3>
                        <p className="text-xs text-[#7a5a2e] truncate">{car.version} • {car.year} · {car.color} · {car.transmission}</p>
                      </div>
                      {supportsArmoring && (car.blindado || car.armored) && (
                        <span className="shrink-0 inline-flex items-center gap-1 rounded-md border border-[#cfa862] bg-[#fdf3df] px-2 py-0.5 text-[10px] font-bold text-[#6b4310]">
                          <Shield className="w-3 h-3" /> Blindado
                        </span>
                      )}
                    </div>

                    <div data-inventory-price-mileage className="flex flex-wrap items-baseline justify-between gap-2 pt-0.5">
                      <div>
                        <span className="store-vehicle-price text-lg font-bold tracking-tight tabular-nums text-[#4a3413]">{brl(car.price)}</span>
                        {h.fipe && (
                          <span className="ml-2 inline-block rounded bg-[#fdf3df] border border-[#e8d5a8] px-1.5 py-0.5 text-[10px] font-semibold text-[#6b4310]">
                            {h.fipe.diffPct >= 0 ? `+${h.fipe.diffPct}%` : `${h.fipe.diffPct}%`} FIPE
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-[#7a5a2e] font-semibold tabular-nums">{Number(car.km || 0).toLocaleString('pt-BR')} km</span>
                    </div>

                    {/* Saúde do Anúncio (OLX · Custo · Views/Leads) */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                      {olxEnabled && (
                        <span data-inventory-olx className={`rounded-md px-2 py-0.5 font-semibold border ${
                          h.olxStatus === 'desatualizado' || h.olxStatus === 'erro'
                            ? 'bg-[#fdf3df] text-[#b3261e] border-[#b3261e]'
                            : 'bg-[#fdf3df] text-[#6b4310] border-[#e8d5a8]'
                        }`}>
                          OLX: {h.olxStatus === 'publicado' ? 'Publicado' : h.olxStatus === 'desatualizado' ? 'Desatualizado' : h.olxStatus === 'pausado' ? 'Pausado' : h.olxStatus === 'erro' ? 'Erro' : 'Não publicado'}
                        </span>
                      )}

                      {ownership === 'proprio' && canSeeCosts && (
                        <span className={`rounded-md px-2 py-0.5 font-semibold border ${h.hasCost ? 'bg-white text-[#4a3413] border-[#e8d5a8]' : 'bg-[#fdf3df] text-[#b3261e] border-[#b3261e]'}`}>
                          Custo: {h.hasCost ? 'OK' : 'Pendente'}
                        </span>
                      )}

                      <span className="rounded-md bg-[#fffaf0] border border-[#e8d5a8] px-2 py-0.5 text-[#5b3a12] font-medium tabular-nums">
                        {h.views} views / {h.leadsCount} leads
                      </span>

                      {status === 'reservado' && (() => {
                        const receiptDone = hasDepositReceipt(car);
                        const receiptTone = receiptDone
                          ? 'border-[#4a3413] bg-white text-[#4a3413]'
                          : 'border-[#b3261e] bg-[#fdf3df] text-[#b3261e]';
                        if (caps.canTransitionStatus) {
                          return (
                            <button
                              type="button"
                              data-inventory-deposit-receipt
                              data-receipt-state={receiptDone ? 'sim' : 'nao'}
                              onClick={() => handleToggleDepositReceipt(car)}
                              title="Clique para marcar ou desmarcar se o recibo de sinal foi emitido"
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold transition-colors hover:bg-[#fdf3df] ${receiptTone}`}
                            >
                              {receiptDone ? <FileCheck2 className="w-3 h-3" aria-hidden="true" /> : <AlertTriangle className="w-3 h-3" aria-hidden="true" />}
                              {receiptDone ? 'Recibo de sinal: Sim' : 'Sem recibo de sinal'}
                            </button>
                          );
                        }
                        return (
                          <span
                            data-inventory-deposit-receipt
                            data-receipt-state={receiptDone ? 'sim' : 'nao'}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${receiptTone}`}
                          >
                            {receiptDone ? <FileCheck2 className="w-3 h-3" aria-hidden="true" /> : <AlertTriangle className="w-3 h-3" aria-hidden="true" />}
                            {receiptDone ? 'Recibo de sinal: Sim' : 'Sem recibo de sinal'}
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
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${
                              warranty.expired
                                ? 'border-[#d8bd85] bg-[#fdf3df] text-[#6b4310]'
                                : 'border-[#4a3413] bg-white text-[#4a3413]'
                            }`}
                          >
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            Garantia: {warranty.expired ? 'encerrada' : `${warranty.remainingDays} dias`}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                {/* Rodapé Acionável */}
                <div className="px-4 py-3 bg-[#fffaf0] border-t border-[#efe1c4] rounded-b-2xl flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenPhotos(car)}
                    className={`text-xs font-semibold flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors ${
                      h.belowMinPhotos
                        ? 'border-[#b3261e] bg-[#fdf3df] text-[#b3261e] hover:bg-[#f7e7c6]'
                        : 'border-[#d8bd85] bg-white text-[#6b4310] hover:bg-[#fdf3df]'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Fotos ({h.photos})</span>
                    {h.belowMinPhotos && <span className="text-[10px] font-bold">· ampliar</span>}
                  </button>

                  <div className="flex items-center gap-1.5 relative">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(car)}
                      className="p-2 rounded-lg border border-[#d8bd85] bg-white text-[#6b4310] hover:bg-[#fdf3df] transition-colors"
                      title="Editar Veículo"
                      aria-label="Editar Veículo"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setOpenMenuId(openMenuId === car.id ? null : car.id)}
                      aria-expanded={openMenuId === car.id}
                      aria-label={`Ações para ${car.title}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#7a4a12] hover:bg-[#5f3a0e] px-2.5 py-1.5 text-xs font-semibold text-[#fff8ea]"
                    >
                      Status / Ações
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>

                    {openMenuId === car.id && (
                      <div role="menu" className="absolute right-0 bottom-11 z-30 w-56 rounded-xl border border-[#d8bd85] bg-white p-1.5 shadow-xl text-xs text-[#4a3413]">
                        {status !== 'disponivel' && caps.canTransitionStatus && (
                          <button type="button" onClick={() => { setOpenMenuId(null); handleConfirmTransition(car, { action: 'disponibilizar' }); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2 font-semibold text-[#4a3413]">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#7a4a12]" /> Marcar como Disponível
                          </button>
                        )}
                        {status === 'reservado' && caps.canTransitionStatus && (
                          <button type="button" onClick={() => handleToggleDepositReceipt(car)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2 font-semibold text-[#4a3413]">
                            <FileCheck2 className="w-3.5 h-3.5 text-[#7a4a12]" />
                            {hasDepositReceipt(car) ? 'Desmarcar recibo de sinal' : 'Marcar recibo de sinal'}
                          </button>
                        )}
                        {status !== 'reservado' && status !== 'vendido' && (
                          <button type="button" onClick={() => { setOpenMenuId(null); setTransitionModal({ action: 'reservar', vehicle: car }); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2">
                            <Clock className="w-3.5 h-3.5 text-[#7a4a12]" /> Marcar como Reservado
                          </button>
                        )}
                        {status !== 'vendido' && (
                          <button type="button" onClick={() => { setOpenMenuId(null); setTransitionModal({ action: 'vender', vehicle: car }); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2 font-semibold text-[#4a3413]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Marcar como Vendido
                          </button>
                        )}
                        {ownership !== 'proprio' && status !== 'devolvido' && (
                          <button type="button" onClick={() => { setOpenMenuId(null); setTransitionModal({ action: 'devolver', vehicle: car }); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2">
                            <RotateCcw className="w-3.5 h-3.5 text-[#7a4a12]" /> Devolver ao dono/parceiro
                          </button>
                        )}
                        <button type="button" onClick={() => handleOpenPatioQr(car)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2">
                          <QrCode className="w-3.5 h-3.5 text-[#7a4a12]" /> QR Code de pátio
                        </button>
                        <button type="button" onClick={() => handleOpenSpecSheet(car)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-[#7a4a12]" /> Ficha técnica (PDF)
                        </button>
                        {onNavigateTo && (
                          <>
                            {financialEnabled && canSeeCosts && (
                              <button type="button" onClick={() => { setOpenMenuId(null); onNavigateTo('financial'); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2">
                                <Wallet className="w-3.5 h-3.5 text-[#7a4a12]" /> Abrir Financeiro
                              </button>
                            )}
                            {olxEnabled && (
                              <button type="button" onClick={() => { setOpenMenuId(null); onNavigateTo('olx'); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2">
                                <ExternalLink className="w-3.5 h-3.5 text-[#7a4a12]" /> Publicar / Atualizar na OLX
                              </button>
                            )}
                            {fipeEnabled && (
                              <button type="button" onClick={() => { setOpenMenuId(null); onNavigateTo(marketPricingEnabled ? 'market_pricing' : 'fipe'); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2">
                                <Calculator className="w-3.5 h-3.5 text-[#7a4a12]" /> Abrir Precificador
                              </button>
                            )}
                          </>
                        )}
                        <button type="button" onClick={async () => { setOpenMenuId(null); await vehiclesRepository.duplicateVehicle(storeKey, car, defaultVehicles); setVehicles(vehiclesRepository.getAll(storeKey, defaultVehicles)); setFeedback('Anúncio duplicado em Em preparação.'); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2">
                          <Copy className="w-3.5 h-3.5 text-[#7a4a12]" /> Duplicar anúncio
                        </button>
                        <div className="my-1 border-t border-[#efe1c4]" />
                        {caps.canArchive && (
                          <button type="button" onClick={() => { setOpenMenuId(null); setTransitionModal({ action: 'arquivar', vehicle: car }); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#fdf3df] flex items-center gap-2">
                            <Archive className="w-3.5 h-3.5 text-[#6b4310]" /> Arquivar / Inativar
                          </button>
                        )}
                        {caps.canDelete && (
                          <button type="button" onClick={() => handleAttemptDelete(car)} className="w-full text-left px-3 py-2 rounded-lg hover:bg-rose-50 text-rose-700 flex items-center gap-2 font-semibold">
                            <Trash2 className="w-3.5 h-3.5" /> Excluir veículo
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filteredVehicles.length === 0 && (
        <div className="py-14 text-center space-y-2 rounded-2xl bg-white border border-dashed border-[#d8bd85]">
          <Car className="w-10 h-10 text-[#8a6a3a] mx-auto opacity-70" />
          <h4 className="text-sm font-bold text-[#4a3413]">Nenhum veículo encontrado</h4>
          <p className="text-xs text-[#7a5a2e]">Ajuste os filtros ou cadastre um novo veículo no estoque.</p>
        </div>
      )}

      {/* Modal Importar / Ações em lote */}
      <PortalModal open={isBatchModalOpen} onClose={() => setIsBatchModalOpen(false)} ariaLabel="Importar e ações em lote" maxWidthClass="max-w-lg">
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#e8d5a8] pb-3">
            <h3 className="font-bold text-base">Importar / Ações em Lote</h3>
            <button type="button" onClick={() => setIsBatchModalOpen(false)} aria-label="Fechar ações em lote" className="rounded-lg border border-[#d8bd85] bg-white px-2.5 py-1 text-xs">Fechar</button>
          </div>
          {batchMessage && <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">{batchMessage}</p>}
          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase text-[#8a6a3a]">Ações sobre os {filteredVehicles.length} veículo(s) filtrados</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => handleBatchPublish(true)} className="rounded-xl bg-[#7a4a12] px-3 py-2 text-xs font-semibold text-[#fff8ea]">Publicar todos na vitrine</button>
              <button type="button" onClick={() => handleBatchPublish(false)} className="rounded-xl border border-[#d8bd85] bg-white px-3 py-2 text-xs font-semibold text-[#6b4310]">Ocultar todos da vitrine</button>
              <button type="button" onClick={handleExportCsv} className="rounded-xl border border-[#d8bd85] bg-[#fdf3df] px-3 py-2 text-xs font-semibold text-[#6b4310]">Baixar CSV completo</button>
            </div>
          </div>
          {isRemote && (
            <div className="space-y-2 border-t border-[#e8d5a8] pt-3">
              <label className="block text-xs font-semibold text-[#5b3a12]">Importar planilha CSV no servidor</label>
              <textarea rows={4} value={batchCsv} onChange={e => setBatchCsv(e.target.value)} className="w-full rounded-xl border border-[#e2cfa4] bg-white p-2.5 text-xs" placeholder="Título;Marca;Ano;Preço;Tipo;Data de entrada..." />
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiClient.importStockCsv?.(batchCsv);
                    setBatchMessage(res?.imported ? `${res.imported} veículo(s) importado(s).` : 'Conferência concluída.');
                  } catch (err) { setBatchMessage(err.message); }
                }}
                className="rounded-xl bg-[#7a4a12] px-4 py-2 text-xs font-semibold text-[#fff8ea]"
              >
                Enviar CSV
              </button>
            </div>
          )}
        </div>
      </PortalModal>

      {isModalOpen && (
        <VehicleForm
          key={`${formSession.current}-${selectedVehicle?.id ?? 'new'}`}
          selectedVehicle={selectedVehicle}
          vehicles={vehicles}
          storeKey={storeKey}
          supportsArmoring={supportsArmoring}
          tier={tier}
          error={error}
          olxPublished={selectedVehicle ? healthById.get(selectedVehicle.id)?.olxStatus === 'publicado' : false}
          canSeeInternal={canSeeCosts}
          onNavigateTo={onNavigateTo}
          onClose={() => setIsModalOpen(false)}
          onSave={saveVehicle}
        />
      )}

      <VehiclePhotosModal
        open={isPhotosModalOpen}
        vehicle={selectedVehicle}
        storeKey={storeKey}
        supportsArmoring={supportsArmoring}
        photos={photosList}
        setPhotos={setPhotosList}
        photoReview={photoReview}
        setPhotoReview={setPhotoReview}
        minPhotos={olxSettings.minPhotos}
        tier={tier}
        readingPhotos={isReadingPhotos}
        setReadingPhotos={setIsReadingPhotos}
        readingPhotosRef={readingPhotos}
        photoSession={photoSession}
        error={error}
        setError={setError}
        onClose={closePhotos}
        onSave={handleSavePhotos}
      />

      <VehicleQrModal
        open={Boolean(qrVehicle)}
        vehicle={qrVehicle?.vehicle}
        url={qrVehicle?.url || ''}
        onClose={() => setQrVehicle(null)}
        onPrint={handlePrintQrCard}
      />

      <VehicleTransitionModal
        modal={transitionModal}
        onClose={() => setTransitionModal(null)}
        onConfirmTransition={handleConfirmTransition}
        onSwitchToArchive={(vehicle) => setTransitionModal({ action: 'arquivar', vehicle })}
      />
    </div>
  );
}

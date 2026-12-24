/**
 * packages/merchant-core/src/pages/ContractsView.jsx
 * Criação, pré-visualização, impressão, compartilhamento WhatsApp e histórico
 * de Termo de Vistoria Simples e Contrato de Compra e Venda.
 */
import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Car,
  ClipboardCheck,
  Eye,
  FileCheck2,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTier } from '../context/TierContext';
import { apiClient } from '../services/apiClient';
import { storeSync } from '../services/storeSync';
import { canAccessMerchantRoute } from '../utils/merchantAccess';
import {
  CONTRACT_DOC_LABELS,
  CONTRACT_STATUS_LABELS,
  emptyContractFormState,
  formatCentsBRL,
  formatDateBR,
  maskBrPhoneInput,
  maskCpfOrCnpjInput
} from '../utils/contractRules';
import { ContractFormWizard } from '../components/contracts/ContractFormWizard';
import { ContractDetailModal } from '../components/contracts/ContractDetailModal';

const DOC_CARDS = [
  {
    type: 'vistoria_simples',
    title: 'Termo de Vistoria Simples',
    desc: 'Checklist detalhado de 8 itens no ato da entrega. Mantém inalterado o status do veículo.',
    restrictedToManagerOwner: false
  },
  {
    type: 'compra_venda',
    title: 'Contrato de Compra e Venda',
    desc: 'Instrumento completo com declarações, prazo de transferência (7 dias) e garantia (90 dias). Atualiza o veículo para Vendido.',
    restrictedToManagerOwner: true
  }
];

function serializeSnapshot(form) {
  return JSON.stringify(form);
}

const ContractWizardHost = memo(forwardRef(function ContractWizardHost({
  storeKey = 'autoelite',
  seller,
  clients,
  vehicles,
  role,
  canAccessStoreTab,
  onNavigateToStore,
  onConfirmEmit,
  onDirtyChange,
  onResetSubmit,
  submitting,
  serverError,
  serverFieldErrors
}, ref) {
  const isAttendant = role === 'atendente';
  const [wizardOpen, setWizardOpen] = useState(false);
  const [formState, setFormState] = useState(() => emptyContractFormState({ documentType: isAttendant ? 'vistoria_simples' : 'compra_venda' }));
  const baselineSnapshotRef = useRef('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const isDirty = useMemo(() => {
    if (!wizardOpen) return false;
    return serializeSnapshot(formState) !== baselineSnapshotRef.current;
  }, [wizardOpen, formState]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!seller || !wizardOpen) return;
    const place = [seller.address_city, seller.address_state].filter(Boolean).join('/');
    if (!place && !seller.address_state) return;
    setFormState(prev => {
      const nextSignature = prev.closing.signaturePlace || place;
      const nextForum = prev.closing.jurisdictionForum || place;
      const nextDelivery = prev.commercial.deliveryLocation || place;
      const nextState = prev.buyer.address.state || seller.address_state || '';
      if (
        nextSignature === prev.closing.signaturePlace &&
        nextForum === prev.closing.jurisdictionForum &&
        nextDelivery === prev.commercial.deliveryLocation &&
        nextState === prev.buyer.address.state
      ) {
        return prev;
      }
      const next = {
        ...prev,
        buyer: { ...prev.buyer, address: { ...prev.buyer.address, state: nextState } },
        commercial: { ...prev.commercial, deliveryLocation: nextDelivery },
        closing: { ...prev.closing, signaturePlace: nextSignature, jurisdictionForum: nextForum }
      };
      if (!isDirty) {
        baselineSnapshotRef.current = serializeSnapshot(next);
      }
      return next;
    });
  }, [seller, wizardOpen, isDirty]);

  const open = useCallback((docType, buyerOverride = null) => {
    const safeType = isAttendant && docType !== 'vistoria_simples' ? 'vistoria_simples' : docType;
    const baseForm = emptyContractFormState({ documentType: safeType, seller: seller || {} });
    if (buyerOverride) {
      baseForm.buyer = { ...baseForm.buyer, ...buyerOverride };
    }
    setFormState(baseForm);
    baselineSnapshotRef.current = serializeSnapshot(baseForm);
    setConfirmDiscardOpen(false);
    onResetSubmit?.();
    setWizardOpen(true);
  }, [isAttendant, seller, onResetSubmit]);

  useImperativeHandle(ref, () => ({ open }), [open]);

  const handleRequestClose = useCallback((dirtyNow) => {
    if (dirtyNow) {
      setConfirmDiscardOpen(true);
      return;
    }
    setWizardOpen(false);
    setConfirmDiscardOpen(false);
  }, []);

  const handleEmit = useCallback(async (payload) => {
    const ok = await onConfirmEmit(payload);
    if (ok) {
      setWizardOpen(false);
      setConfirmDiscardOpen(false);
      baselineSnapshotRef.current = '';
    }
    return ok;
  }, [onConfirmEmit]);

  const handleNavigateToStore = useCallback(() => {
    setWizardOpen(false);
    onNavigateToStore?.('store');
  }, [onNavigateToStore]);

  return (
    <>
      {confirmDiscardOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4">
          <div role="alertdialog" aria-modal="true" aria-label="Alterações não salvas" className="w-full max-w-lg rounded-xl border border-amber-700/60 bg-slate-950 p-4 text-xs sm:text-sm text-amber-200 shadow-2xl">
            <p>Há alterações não emitidas no formulário de contrato. Deseja descartar o rascunho atual?</p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Continuar editando
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscardOpen(false);
                  setWizardOpen(false);
                }}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Descartar rascunho
              </button>
            </div>
          </div>
        </div>
      )}

      <ContractFormWizard
        open={wizardOpen}
        storeKey={storeKey}
        form={formState}
        setForm={setFormState}
        isDirty={isDirty}
        seller={seller}
        clients={clients}
        vehicles={vehicles}
        userRole={role}
        canAccessStoreTab={canAccessStoreTab}
        onNavigateToStore={canAccessStoreTab && onNavigateToStore ? handleNavigateToStore : undefined}
        onRequestClose={handleRequestClose}
        onConfirmEmit={handleEmit}
        submitting={submitting}
        serverError={serverError}
        serverFieldErrors={serverFieldErrors}
      />
    </>
  );
}));

export function ContractsView({
  storeKey = 'autoelite',
  selectedClient = null,
  onClientPrefilled,
  onDirtyChange,
  onNavigateTo,
  vehicles = [],
  defaultVehicles = [],
  dealership = { nome: 'Concessionária' }
}) {
  const { user, role, isDemoMode } = useAuth();
  const { tier } = useTier();
  const effectiveRole = role || 'proprietario';
  const isAttendant = effectiveRole === 'atendente';
  const canManageAll = effectiveRole === 'proprietario' || effectiveRole === 'gerente';
  const canAccessStoreTab = canAccessMerchantRoute('store', tier, effectiveRole);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [seller, setSeller] = useState(null);
  const [clients, setClients] = useState([]);
  const [contracts, setContracts] = useState([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('todos');
  const [statusFilter, setStatusFilter] = useState('todos');

  const wizardRef = useRef(null);
  const dealershipRef = useRef(dealership);
  dealershipRef.current = dealership;

  const effectiveVehicles = useMemo(() => {
    if (Array.isArray(vehicles) && vehicles.length) return vehicles;
    try {
      return storeSync.getVehicles(storeKey, defaultVehicles);
    } catch {
      return [];
    }
  }, [vehicles, storeKey, defaultVehicles, contracts.length]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitFieldErrors, setSubmitFieldErrors] = useState({});

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeDetail, setActiveDetail] = useState(null);
  const [lastVehicleStatusUpdate, setLastVehicleStatusUpdate] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [prefill, list] = await Promise.all([
        apiClient.getContractPrefill(storeKey, dealershipRef.current),
        apiClient.getContracts(storeKey, effectiveRole, { q: searchTerm, type: typeFilter, status: statusFilter })
      ]);
      setSeller(prefill?.seller || null);
      setClients(Array.isArray(prefill?.clients) ? prefill.clients : []);
      setContracts(Array.isArray(list) ? list : []);
    } catch (err) {
      setLoadError(err?.message || 'Não foi possível carregar os contratos da loja.');
      if (!isDemoMode) {
        setContracts([]);
      }
    } finally {
      setLoading(false);
    }
  }, [storeKey, effectiveRole, isDemoMode, searchTerm, typeFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!isDemoMode) return undefined;
    return storeSync.subscribe(storeKey, detail => {
      if (detail.type === 'CONTRACTS_UPDATED' || detail.type === 'CLIENTS_UPDATED') {
        loadData();
      }
    });
  }, [storeKey, isDemoMode, loadData]);

  const openNewWizard = useCallback((docType, buyerOverride = null) => {
    wizardRef.current?.open(docType, buyerOverride);
  }, []);

  const handleResetSubmitState = useCallback(() => {
    setSubmitError('');
    setSubmitFieldErrors({});
  }, []);

  useEffect(() => {
    if (!selectedClient) return;
    const matched = clients.find(c =>
      (selectedClient.id != null && String(c.id) === String(selectedClient.id)) ||
      (selectedClient.phone && String(c.phone).replace(/\D/g, '') === String(selectedClient.phone).replace(/\D/g, ''))
    );
    const buyerPatch = matched
      ? {
          mode: 'existing',
          clientId: matched.id,
          name: matched.name || '',
          cpfCnpj: matched.cpfCnpj || matched.cpfMasked || '',
          phone: matched.phone || '',
          email: matched.email || '',
          rg: matched.rg || '',
          rgIssuer: matched.rgIssuer || '',
          maritalStatus: matched.maritalStatus || '',
          profession: matched.profession || '',
          address: matched.address || emptyContractFormState().buyer.address
        }
      : {
          mode: 'new',
          clientId: '',
          name: selectedClient.name || '',
          cpfCnpj: selectedClient.cpfCnpj || selectedClient.cpfMasked ? maskCpfOrCnpjInput(selectedClient.cpfCnpj || selectedClient.cpfMasked) : '',
          phone: selectedClient.phone ? maskBrPhoneInput(selectedClient.phone) : '',
          email: selectedClient.email || ''
        };

    openNewWizard(isAttendant ? 'vistoria_simples' : 'compra_venda', buyerPatch);
    onClientPrefilled?.();
  }, [selectedClient, clients, isAttendant, openNewWizard, onClientPrefilled]);

  const handleConfirmEmit = async (payload) => {
    setSubmitting(true);
    setSubmitError('');
    setSubmitFieldErrors({});
    try {
      const response = await apiClient.generateContract({
        storeKey,
        actorRole: effectiveRole,
        actorName: user?.name || 'Equipe',
        dealership,
        payload,
        defaultVehicles
      });

      if (!isDemoMode && response?.vehicleStatusUpdate) {
        try { await storeSync.hydrate?.(storeKey); } catch { /* atualização best-effort do cache */ }
      }

      await loadData();

      setLastVehicleStatusUpdate(response?.vehicleStatusUpdate || null);
      setActiveDetail({
        contract: response.contract,
        model: response.model,
        html: response.document?.html || ''
      });
      setDetailModalOpen(true);
      return true;
    } catch (err) {
      setSubmitError(err?.message || 'Não foi possível gerar o documento.');
      setSubmitFieldErrors(err?.errors || {});
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDetail = async (contractRow) => {
    setLastVehicleStatusUpdate(null);
    setDetailModalOpen(true);
    setDetailLoading(true);
    try {
      const detail = await apiClient.getContractDetail(storeKey, effectiveRole, contractRow.id);
      setActiveDetail(detail);
    } catch (err) {
      setActiveDetail(null);
      setLoadError(err?.message || 'Não foi possível carregar este documento.');
      setDetailModalOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCancelContract = async (contractId, reason) => {
    const res = await apiClient.cancelContract(storeKey, effectiveRole, contractId, reason);
    setActiveDetail(prev => prev ? {
      ...prev,
      contract: { ...prev.contract, status: 'cancelado', cancel_reason: reason, cancelled_at: res?.contract?.cancelled_at || new Date().toISOString() }
    } : prev);
    await loadData();
  };

  const visibleContracts = useMemo(() => contracts, [contracts]);

  return (
    <div className="space-y-6" data-contracts-ready={String(!loading && Boolean(seller))}>
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <FileText className="w-6 h-6 text-blue-400" />
            Contratos e Termos
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm mt-1">
            Emissão estruturada de Termo de Vistoria Simples e Contrato de Compra e Venda com sincronização LGPD e estoque.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => openNewWizard(isAttendant ? 'vistoria_simples' : 'compra_venda')}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500 shadow-lg"
          >
            <Plus className="w-4 h-4" />
            Emitir Novo Documento
          </button>
        </div>
      </div>

      {/* Alerta se dados da loja (CNPJ / Razão Social) estiverem ausentes */}
      {seller && !seller.formalReady && (
        <div role="status" className="rounded-xl border border-amber-700/60 bg-amber-950/40 p-4 text-xs sm:text-sm text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-white block">Dados cadastrais da loja incompletos</strong>
              <span>Cadastre Razão Social e CNPJ na aba &quot;Loja&quot; para habilitar a emissão formal de Compra e Venda.</span>
            </div>
          </div>
          {canAccessStoreTab && onNavigateTo && (
            <button
              type="button"
              onClick={() => onNavigateTo('store')}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 shrink-0"
            >
              Completar na aba Loja
            </button>
          )}
        </div>
      )}

      {/* Erro com Tentar novamente */}
      {loadError && (
        <div role="alert" className="rounded-xl border border-rose-700/60 bg-rose-950/40 p-4 text-sm text-rose-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Cards de atalho por tipo */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {DOC_CARDS.map(card => {
          const blockedForRole = card.restrictedToManagerOwner && isAttendant;
          return (
            <div key={card.type} className="rounded-2xl border border-slate-800 bg-slate-900 p-4 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300">
                    {card.type === 'vistoria_simples' ? <ClipboardCheck className="w-4 h-4" /> : <FileCheck2 className="w-4 h-4" />}
                    {card.title}
                  </span>
                  {blockedForRole && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-950/60 border border-amber-700/60 text-amber-300">
                      Gerente / Proprietário
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{card.desc}</p>
              </div>
              <button
                type="button"
                disabled={blockedForRole}
                onClick={() => openNewWizard(card.type)}
                className={`w-full rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                  blockedForRole
                    ? 'border border-slate-800 bg-slate-800/40 text-slate-400 cursor-not-allowed'
                    : 'border border-blue-500/40 bg-blue-600/20 text-blue-200 hover:bg-blue-600 hover:text-white'
                }`}
              >
                {blockedForRole ? 'Restrito a Gerente / Proprietário' : `Iniciar ${card.title}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Histórico de Contratos Emitidos */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Histórico de Contratos Emitidos</h2>
            <p className="text-xs text-slate-400">
              {isAttendant
                ? 'Atendente: exibindo apenas os documentos emitidos pelo seu usuário.'
                : 'Consulte, reimprima, compartilhe via WhatsApp ou registre cancelamento auditado.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                aria-label="Buscar contrato"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Número, cliente ou placa..."
                className="rounded-xl border border-slate-700 bg-slate-950 pl-8 pr-3 py-1.5 text-xs sm:text-sm text-white"
              />
            </div>

            <select
              aria-label="Filtrar por tipo de documento"
              value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs sm:text-sm text-white"
            >
              <option value="todos">Todos os tipos</option>
              <option value="vistoria_simples">Vistoria Simples</option>
              <option value="compra_venda">Compra e Venda</option>
            </select>

            <select
              aria-label="Filtrar por status do contrato"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs sm:text-sm text-white"
            >
              <option value="todos">Todos os status</option>
              <option value="emitido">Emitido</option>
              <option value="cancelado">Cancelado</option>
            </select>
          </div>
        </div>

        {loading && visibleContracts.length === 0 ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Carregando histórico de documentos...</span>
          </div>
        ) : visibleContracts.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-6 text-center space-y-2">
            <Car className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-sm font-medium text-white">Nenhum documento encontrado com os filtros atuais</p>
            <p className="text-xs text-slate-400">Clique em &quot;Emitir Novo Documento&quot; para gerar o primeiro documento da loja.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
            {visibleContracts.map(item => {
              const isCancelled = item.status === 'cancelado';
              const statusLabel = CONTRACT_STATUS_LABELS[item.status] || item.status;
              const typeLabel = CONTRACT_DOC_LABELS[item.type] || item.type;
              return (
                <div key={item.id} className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-300">{item.code}</span>
                      <span className="text-xs font-semibold text-white">{typeLabel}</span>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border ${
                        isCancelled
                          ? 'border-rose-700/60 bg-rose-950/60 text-rose-300'
                          : 'border-emerald-700/60 bg-emerald-950/60 text-emerald-300'
                      }`}>
                        {isCancelled && <XCircle className="w-3 h-3" />}
                        {statusLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 truncate">
                      <strong>Comprador:</strong> {item.buyer_name || '—'} · <strong>Veículo:</strong> {item.vehicle_title || '—'}
                      {item.plate ? ` (${item.plate})` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Emitido em {formatDateBR(item.issued_at || item.created_at)}
                      {item.type !== 'vistoria_simples' && Number(item.total_cents) > 0
                        ? ` · Valor total: ${formatCentsBRL(item.total_cents)}`
                        : ''}
                      {Number(item.deposit_cents) > 0 ? ` · Sinal: ${formatCentsBRL(item.deposit_cents)}` : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenDetail(item)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Visualizar / Imprimir
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ContractWizardHost
        ref={wizardRef}
        storeKey={storeKey}
        seller={seller}
        clients={clients}
        vehicles={effectiveVehicles}
        role={effectiveRole}
        canAccessStoreTab={canAccessStoreTab}
        onNavigateToStore={onNavigateTo}
        onConfirmEmit={handleConfirmEmit}
        onDirtyChange={onDirtyChange}
        onResetSubmit={handleResetSubmitState}
        submitting={submitting}
        serverError={submitError}
        serverFieldErrors={submitFieldErrors}
      />

      <ContractDetailModal
        open={detailModalOpen}
        detail={activeDetail}
        loading={detailLoading}
        canCancel={canManageAll}
        vehicleStatusUpdate={lastVehicleStatusUpdate}
        onClose={() => { setDetailModalOpen(false); setLastVehicleStatusUpdate(null); }}
        onCancelContract={handleCancelContract}
      />
    </div>
  );
}

/**
 * packages/merchant-core/src/components/contracts/ContractFormWizard.jsx
 * Criação e pré-visualização estruturada de contratos em etapa única expansível
 * com formulário dinâmico por tipo, validações inline, máscaras brasileiras
 * e prévia editável em JSX escapado antes da emissão definitiva.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Car,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  Eye,
  FileCheck2,
  FileText,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  User,
  X
} from 'lucide-react';
import { MerchantModalTransition } from '../common/MerchantModalTransition';
import { FormDraftBanner } from '../common/FormDraftBanner';
import { useFormDraft } from '../../hooks/useFormDraft';
import { ContractPreviewPane } from './ContractPreviewPane';
import { STORE_UFS } from '../../utils/storeProfile';
import {
  CONTRACT_DECLARATIONS_CONFIG,
  CONTRACT_DOC_LABELS,
  CONTRACT_INSPECTION_STATUSES,
  CONTRACT_LEGAL_DISCLAIMER,
  DEFAULT_TRANSFER_DEADLINE_DAYS,
  DEFAULT_WARRANTY_DAYS,
  DEFAULT_WARRANTY_MODE,
  PAYMENT_METHODS,
  TRANSFER_COST_OPTIONS,
  WARRANTY_MODES,
  buildStructuredContractModel,
  formatCentsBRL,
  maskBrPhoneInput,
  maskCepInput,
  maskCpfOrCnpjInput,
  maskMoneyInputFromCents,
  normalizeChassis,
  normalizePlate,
  normalizeRenavam,
  validateAndNormalizeContractInput
} from '../../utils/contractRules';

const INPUT_CLASS = 'mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none';

function FieldError({ message }) {
  if (!message) return null;
  return <p role="alert" className="mt-1 text-xs text-rose-300 font-medium">{message}</p>;
}

function splitVehicleTitle(rawTitle = '') {
  const parts = String(rawTitle || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { brand: parts[0] || '', model: parts[0] || '' };
  return { brand: parts[0], model: parts.slice(1).join(' ') };
}

function parseVehicleYears(rawYear) {
  const text = String(rawYear || '').trim();
  const match = text.match(/(\d{4})\s*\/\s*(\d{4})/);
  if (match) return { yearFab: match[1], yearModel: match[2] };
  const single = text.match(/(\d{4})/);
  if (single) return { yearFab: single[1], yearModel: single[1] };
  return { yearFab: '', yearModel: '' };
}

function parseMoneyFieldToCents(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return 0;
  return Number(digits);
}

export function ContractFormWizard({
  open,
  storeKey = 'autoelite',
  form,
  setForm,
  isDirty,
  seller,
  clients = [],
  vehicles = [],
  userRole = 'proprietario',
  canAccessStoreTab = false,
  onNavigateToStore,
  onRequestClose,
  onConfirmEmit,
  submitting = false,
  serverError = '',
  serverFieldErrors = {}
}) {
  const [step, setStep] = useState('form'); // 'form' | 'preview'
  const [clientSearch, setClientSearch] = useState('');
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [localErrors, setLocalErrors] = useState({});
  const [validationBanner, setValidationBanner] = useState('');
  const [normalizedForPreview, setNormalizedForPreview] = useState(null);
  const [baselineSnapshot] = useState(() => form);

  const { hasDraft, quotaWarning, clearDraft, confirmDiscard } = useFormDraft({
    storeKey,
    formId: 'contract_wizard',
    recordId: form?.documentType || 'contrato',
    value: form,
    baseline: baselineSnapshot,
    enabled: Boolean(open),
    onRestore: restored => setForm(prev => ({ ...prev, ...restored }))
  });

  useEffect(() => {
    if (open) {
      setStep('form');
      setLocalErrors({});
      setValidationBanner('');
      setNormalizedForPreview(null);
    }
  }, [open]);

  const isAttendant = userRole === 'atendente';
  const docType = form.documentType;
  const fieldErrors = useMemo(() => ({ ...localErrors, ...serverFieldErrors }), [localErrors, serverFieldErrors]);

  const availableDocTypes = useMemo(() => (
    isAttendant
      ? ['vistoria_simples']
      : ['compra_venda', 'vistoria_simples']
  ), [isAttendant]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(c =>
      String(c.name || '').toLowerCase().includes(q) ||
      String(c.phone || '').toLowerCase().includes(q) ||
      String(c.cpfCnpj || c.cpfMasked || '').toLowerCase().includes(q)
    );
  }, [clients, clientSearch]);

  const filteredVehicles = useMemo(() => {
    const q = vehicleSearch.trim().toLowerCase();
    if (!q) return vehicles;
    return vehicles.filter(v => {
      const text = `${v.id || ''} ${v.title || v.nome || ''} ${v.version || ''} ${v.plate || ''} ${v.year || v.ano || ''}`.toLowerCase();
      return text.includes(q);
    });
  }, [vehicles, vehicleSearch]);

  const balanceCents = Math.max(0, Number(form.commercial.totalCents || 0) - Number(form.commercial.depositCents || 0));

  const updateBuyer = (patch) => {
    setForm(prev => ({ ...prev, buyer: { ...prev.buyer, ...patch } }));
  };

  const updateBuyerAddress = (patch) => {
    setForm(prev => ({
      ...prev,
      buyer: { ...prev.buyer, address: { ...prev.buyer.address, ...patch } }
    }));
  };

  const updateVehicle = (patch) => {
    setForm(prev => ({ ...prev, vehicle: { ...prev.vehicle, ...patch } }));
  };

  const updateCommercial = (patch) => {
    setForm(prev => ({ ...prev, commercial: { ...prev.commercial, ...patch } }));
  };

  const updateClosing = (patch) => {
    setForm(prev => ({ ...prev, closing: { ...prev.closing, ...patch } }));
  };

  const handleSelectClient = (selectedId) => {
    const selected = clients.find(c => String(c.id) === String(selectedId));
    if (!selected) {
      updateBuyer({ clientId: '', mode: 'existing' });
      return;
    }
    updateBuyer({
      mode: 'existing',
      clientId: selected.id,
      name: selected.name || '',
      cpfCnpj: selected.cpfCnpj || selected.cpfMasked || '',
      phone: selected.phone || '',
      email: selected.email || '',
      rg: selected.rg || '',
      rgIssuer: selected.rgIssuer || '',
      maritalStatus: selected.maritalStatus || '',
      profession: selected.profession || '',
      address: {
        zip: selected.address?.zip || '',
        street: selected.address?.street || '',
        number: selected.address?.number || '',
        complement: selected.address?.complement || '',
        neighborhood: selected.address?.neighborhood || '',
        city: selected.address?.city || '',
        state: selected.address?.state || form.buyer.address.state || ''
      }
    });
  };

  const handleSelectStockVehicle = (selectedId) => {
    const v = vehicles.find(item => String(item.id) === String(selectedId));
    if (!v) {
      updateVehicle({ vehicleId: '' });
      return;
    }
    const rawTitle = v.title || v.nome || '';
    const split = splitVehicleTitle(rawTitle);
    const years = parseVehicleYears(v.year ?? v.ano);
    const rawPrice = Number(v.price ?? v.preco ?? 0);
    const priceCents = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice * 100) : 0;

    setForm(prev => ({
      ...prev,
      vehicle: {
        ...prev.vehicle,
        source: 'stock',
        vehicleId: v.id,
        title: rawTitle,
        brand: v.brand || split.brand,
        model: v.model || split.model,
        version: v.version || v.versao || '',
        yearFab: years.yearFab || prev.vehicle.yearFab,
        yearModel: years.yearModel || prev.vehicle.yearModel,
        plate: v.plate ? normalizePlate(v.plate) : prev.vehicle.plate,
        renavam: v.renavam ? normalizeRenavam(v.renavam) : prev.vehicle.renavam,
        chassis: v.chassis ? normalizeChassis(v.chassis) : prev.vehicle.chassis,
        color: v.color || v.cor || '',
        fuel: v.fuel || v.combustivel || '',
        km: v.km !== undefined && v.km !== null ? String(v.km) : prev.vehicle.km
      },
      commercial: {
        ...prev.commercial,
        totalCents: priceCents || prev.commercial.totalCents
      }
    }));
  };

  const handleInspectionItem = (key, patch) => {
    setForm(prev => ({
      ...prev,
      inspection: {
        ...prev.inspection,
        items: prev.inspection.items.map(item => (item.key === key ? { ...item, ...patch } : item))
      }
    }));
  };

  const handleAddWitness = () => {
    const list = form.closing.witnesses || [];
    if (list.length >= 2) return;
    updateClosing({ witnesses: [...list, { name: '', document: '' }] });
  };

  const handleUpdateWitness = (index, patch) => {
    const list = [...(form.closing.witnesses || [])];
    list[index] = { ...list[index], ...patch };
    updateClosing({ witnesses: list });
  };

  const handleRemoveWitness = (index) => {
    updateClosing({ witnesses: (form.closing.witnesses || []).filter((_, i) => i !== index) });
  };

  const handleGoToPreview = (e) => {
    e.preventDefault();
    setLocalErrors({});
    setValidationBanner('');

    const result = validateAndNormalizeContractInput(form, seller);
    if (!result.ok) {
      setLocalErrors(result.fieldErrors);
      setValidationBanner(result.error);
      return;
    }

    setNormalizedForPreview(result.normalized);
    setStep('preview');
  };

  const previewModel = useMemo(() => {
    if (step !== 'preview' || !normalizedForPreview) return null;
    return buildStructuredContractModel(
      { ...normalizedForPreview, clauses: form.clauses || {} },
      { code: 'PRÉVIA' }
    );
  }, [step, normalizedForPreview, form.clauses]);

  const handleConfirmGenerate = async () => {
    const clauseCheck = validateAndNormalizeContractInput(form, seller);
    if (!clauseCheck.ok) {
      setLocalErrors(clauseCheck.fieldErrors);
      setValidationBanner(clauseCheck.error);
      return;
    }
    const ok = await onConfirmEmit(form);
    if (ok !== false) clearDraft();
  };

  const statusUpdateHint = docType === 'recibo_sinal'
    ? 'Ao gerar este Recibo de Sinal vinculado ao estoque, o veículo será marcado automaticamente como Reservado.'
    : docType === 'compra_venda'
      ? 'Ao gerar este Contrato de Compra e Venda vinculado ao estoque, o veículo será marcado automaticamente como Vendido.'
      : 'O Termo de Vistoria Simples preserva inalterado o status comercial do veículo no estoque.';

  return (
    <MerchantModalTransition open={open}>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={step === 'preview' ? 'Pré-visualizar Documento' : 'Emitir Novo Documento'}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm overflow-y-auto print:hidden"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl my-auto">
            {/* Cabeçalho */}
            <div className="p-4 sm:p-5 border-b border-slate-800 bg-slate-900 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-white text-base sm:text-lg flex items-center gap-2">
                  <FileText className="w-5 h-5 text-blue-400" />
                  {step === 'preview' ? 'Pré-visualizar Documento antes de emitir' : 'Emitir Novo Documento'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {step === 'preview'
                    ? 'Revise todos os dados, ajuste cláusulas específicas se necessário e confirme a geração definitiva.'
                    : 'Campos marcados com * são obrigatórios. Todos os dados pessoais são protegidos conforme a LGPD.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStep('form');
                  onRequestClose(isDirty);
                }}
                aria-label="Fechar emissão de documento"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1 bg-slate-950 space-y-5">
              <FormDraftBanner
                hasDraft={hasDraft}
                quotaWarning={quotaWarning}
                onDiscard={() => confirmDiscard(() => { setForm(baselineSnapshot); setLocalErrors({}); setValidationBanner(''); })}
              />
              {(validationBanner || serverError) && (
                <div role="alert" className="rounded-xl border border-rose-700/60 bg-rose-950/40 p-3 text-xs sm:text-sm text-rose-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p>{serverError || validationBanner}</p>
                    {seller && !seller.formalReady && docType !== 'vistoria_simples' && canAccessStoreTab && onNavigateToStore && (
                      <button
                        type="button"
                        onClick={onNavigateToStore}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-500"
                      >
                        Ir para a aba Loja preencher CNPJ e Razão Social
                      </button>
                    )}
                  </div>
                </div>
              )}

              {step === 'preview' ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-blue-700/60 bg-blue-950/40 p-3 text-xs text-blue-200 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>{statusUpdateHint}</span>
                  </div>

                  <ContractPreviewPane
                    model={previewModel}
                    editableClauses={true}
                    clauseOverrides={form.clauses || {}}
                    fieldErrors={fieldErrors}
                    onClauseChange={(key, text) =>
                      setForm(prev => ({ ...prev, clauses: { ...(prev.clauses || {}), [key]: text } }))
                    }
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setStep('form')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Voltar e editar dados
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleConfirmGenerate}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                    >
                      {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCheck2 className="w-4 h-4" />}
                      Gerar Documento
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleGoToPreview} noValidate className="space-y-5">
                  {/* Tipo de Documento */}
                  <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="contract-doc-type" className="text-sm font-bold text-white">
                        Tipo de Documento *
                      </label>
                      {isAttendant && (
                        <span className="text-[11px] text-amber-300 bg-amber-950/40 border border-amber-700/60 px-2.5 py-0.5 rounded-full">
                          Atendente: Termo de Vistoria Simples
                        </span>
                      )}
                    </div>
                    <select
                      id="contract-doc-type"
                      value={docType}
                      onChange={e => setForm(prev => ({
                        ...prev,
                        documentType: e.target.value,
                        commercial: {
                          ...prev.commercial,
                          transferDeadlineDays: prev.commercial.transferDeadlineDays ?? DEFAULT_TRANSFER_DEADLINE_DAYS,
                          warrantyMode: prev.commercial.warrantyMode || DEFAULT_WARRANTY_MODE,
                          warrantyDays: prev.commercial.warrantyDays ?? DEFAULT_WARRANTY_DAYS
                        }
                      }))}
                      className={INPUT_CLASS}
                    >
                      {availableDocTypes.map(t => (
                        <option key={t} value={t}>{CONTRACT_DOC_LABELS[t]}</option>
                      ))}
                    </select>
                    <FieldError message={fieldErrors.documentType} />
                  </section>

                  {/* A) Vendedor (automático da aba Loja) */}
                  <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-blue-400" />
                        A) Vendedor — Dados da Loja (preenchimento automático)
                      </h4>
                      {canAccessStoreTab && onNavigateToStore && (
                        <button
                          type="button"
                          onClick={onNavigateToStore}
                          className="text-xs font-semibold text-blue-400 hover:underline"
                        >
                          Editar na aba Loja
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300 bg-slate-800/40 border border-slate-800 rounded-lg p-3">
                      <p><strong>Razão social:</strong> {seller?.legal_name || <span className="text-rose-300">Não informada</span>}</p>
                      <p><strong>CNPJ:</strong> {seller?.cnpj || <span className="text-rose-300">Não informado</span>}</p>
                      <p><strong>Nome fantasia:</strong> {seller?.trade_name || seller?.store_name || '—'}</p>
                      <p><strong>Representante:</strong> {seller?.responsible_name || 'Não informado'}</p>
                      <p className="sm:col-span-2">
                        <strong>Endereço:</strong>{' '}
                        {[seller?.address_street, seller?.address_number, seller?.address_neighborhood, [seller?.address_city, seller?.address_state].filter(Boolean).join('/')].filter(Boolean).join(', ') || 'Endereço não informado na aba Loja'}
                      </p>
                    </div>
                    {!seller?.formalReady && docType !== 'vistoria_simples' && (
                      <p role="alert" className="text-xs text-amber-300">
                        Para emitir Compra e Venda, cadastre a Razão Social e um CNPJ válido na aba &quot;Loja&quot;.
                      </p>
                    )}
                  </section>

                  {/* B) Comprador */}
                  <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <User className="w-4 h-4 text-blue-400" />
                        B) Comprador — Dados do Cliente
                      </h4>
                      <div className="inline-flex rounded-lg border border-slate-700 p-0.5 bg-slate-950">
                        <button
                          type="button"
                          onClick={() => updateBuyer({ mode: 'existing' })}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium ${form.buyer.mode === 'existing' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'}`}
                        >
                          Selecionar cliente já cadastrado
                        </button>
                        <button
                          type="button"
                          onClick={() => updateBuyer({ mode: 'new', clientId: '' })}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium ${form.buyer.mode === 'new' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'}`}
                        >
                          Cadastrar novo cliente
                        </button>
                      </div>
                    </div>

                    {form.buyer.mode === 'existing' && (
                      <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-800/40 p-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="block text-xs text-slate-300">
                            Buscar cliente na carteira
                            <div className="relative mt-1">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                              <input
                                type="search"
                                value={clientSearch}
                                onChange={e => setClientSearch(e.target.value)}
                                placeholder="Nome, telefone ou CPF/CNPJ..."
                                className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-8 pr-3 py-2 text-sm text-white"
                              />
                            </div>
                          </label>
                          <label className="block text-xs text-slate-300">
                            Cliente cadastrado *
                            <select
                              value={form.buyer.clientId}
                              onChange={e => handleSelectClient(e.target.value)}
                              className={INPUT_CLASS}
                            >
                              <option value="">Selecione um cliente cadastrado...</option>
                              {filteredClients.map(c => (
                                <option key={c.id} value={c.id}>
                                  {c.name} {c.cpfCnpj ? `· ${c.cpfCnpj}` : ''} {c.phone ? `· ${c.phone}` : ''}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <FieldError message={fieldErrors['buyer.clientId']} />
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <label className="block text-xs text-slate-300 sm:col-span-2">
                        {form.buyer.mode === 'new' ? 'Nome do cliente *' : 'Nome completo / Razão social *'}
                        <input
                          type="text"
                          required
                          value={form.buyer.name}
                          onChange={e => updateBuyer({ name: e.target.value })}
                          placeholder="Nome completo ou razão social"
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['buyer.name']} />
                      </label>

                      <label className="block text-xs text-slate-300">
                        CPF ou CNPJ *
                        <input
                          type="text"
                          required
                          value={form.buyer.cpfCnpj}
                          onChange={e => updateBuyer({ cpfCnpj: maskCpfOrCnpjInput(e.target.value) })}
                          placeholder="000.000.000-00 ou 00.000.000/0000-00"
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['buyer.cpfCnpj']} />
                      </label>

                      <label className="block text-xs text-slate-300">
                        Telefone / WhatsApp *
                        <input
                          type="tel"
                          required
                          value={form.buyer.phone}
                          onChange={e => updateBuyer({ phone: maskBrPhoneInput(e.target.value) })}
                          placeholder="(61) 99999-0000"
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['buyer.phone']} />
                      </label>

                      <label className="block text-xs text-slate-300">
                        E-mail
                        <input
                          type="email"
                          value={form.buyer.email}
                          onChange={e => updateBuyer({ email: e.target.value })}
                          placeholder="cliente@email.com.br"
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['buyer.email']} />
                      </label>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="block text-xs text-slate-300">
                          RG
                          <input
                            type="text"
                            value={form.buyer.rg}
                            onChange={e => updateBuyer({ rg: e.target.value })}
                            className={INPUT_CLASS}
                          />
                        </label>
                        <label className="block text-xs text-slate-300">
                          Órgão emissor
                          <input
                            type="text"
                            value={form.buyer.rgIssuer}
                            onChange={e => updateBuyer({ rgIssuer: e.target.value })}
                            placeholder="SSP/DF"
                            className={INPUT_CLASS}
                          />
                        </label>
                      </div>

                      <label className="block text-xs text-slate-300">
                        Estado civil
                        <input
                          type="text"
                          value={form.buyer.maritalStatus}
                          onChange={e => updateBuyer({ maritalStatus: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </label>

                      <label className="block text-xs text-slate-300">
                        Profissão
                        <input
                          type="text"
                          value={form.buyer.profession}
                          onChange={e => updateBuyer({ profession: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </label>
                    </div>

                    <div className="pt-2 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <label className="block text-xs text-slate-300">
                        CEP *
                        <input
                          type="text"
                          required
                          value={form.buyer.address.zip}
                          onChange={e => updateBuyerAddress({ zip: maskCepInput(e.target.value) })}
                          placeholder="00000-000"
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['buyer.address.zip']} />
                      </label>
                      <label className="block text-xs text-slate-300 sm:col-span-2">
                        Logradouro *
                        <input
                          type="text"
                          required
                          value={form.buyer.address.street}
                          onChange={e => updateBuyerAddress({ street: e.target.value })}
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['buyer.address.street']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Número *
                        <input
                          type="text"
                          required
                          value={form.buyer.address.number}
                          onChange={e => updateBuyerAddress({ number: e.target.value })}
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['buyer.address.number']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Complemento
                        <input
                          type="text"
                          value={form.buyer.address.complement}
                          onChange={e => updateBuyerAddress({ complement: e.target.value })}
                          className={INPUT_CLASS}
                        />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Bairro *
                        <input
                          type="text"
                          required
                          value={form.buyer.address.neighborhood}
                          onChange={e => updateBuyerAddress({ neighborhood: e.target.value })}
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['buyer.address.neighborhood']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Cidade *
                        <input
                          type="text"
                          required
                          value={form.buyer.address.city}
                          onChange={e => updateBuyerAddress({ city: e.target.value })}
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['buyer.address.city']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        UF *
                        <select
                          required
                          value={form.buyer.address.state}
                          onChange={e => updateBuyerAddress({ state: e.target.value })}
                          className={INPUT_CLASS}
                        >
                          <option value="">UF...</option>
                          {STORE_UFS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
                        </select>
                        <FieldError message={fieldErrors['buyer.address.state']} />
                      </label>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Ao gerar o contrato, todos os dados do comprador serão gravados/atualizados na carteira de clientes da loja com cifragem LGPD.
                    </p>
                  </section>

                  {/* C) Veículo */}
                  <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <Car className="w-4 h-4 text-blue-400" />
                        C) Veículo
                      </h4>
                      <div className="inline-flex rounded-lg border border-slate-700 p-0.5 bg-slate-950">
                        <button
                          type="button"
                          onClick={() => updateVehicle({ source: 'stock' })}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium ${form.vehicle.source === 'stock' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'}`}
                        >
                          Veículo do estoque
                        </button>
                        <button
                          type="button"
                          onClick={() => updateVehicle({ source: 'manual', vehicleId: '' })}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium ${form.vehicle.source === 'manual' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'}`}
                        >
                          Preenchimento manual (fora do estoque)
                        </button>
                      </div>
                    </div>

                    {form.vehicle.source === 'stock' ? (
                      <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-800/40 p-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="block text-xs text-slate-300">
                            Filtrar estoque (modelo, placa ou código)
                            <div className="relative mt-1">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                              <input
                                type="search"
                                value={vehicleSearch}
                                onChange={e => setVehicleSearch(e.target.value)}
                                placeholder="Ex.: Corolla, ABC1D23, #1..."
                                className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-8 pr-3 py-2 text-sm text-white"
                              />
                            </div>
                          </label>
                          <label className="block text-xs text-slate-300">
                            Veículo do estoque *
                            <select
                              value={form.vehicle.vehicleId}
                              onChange={e => handleSelectStockVehicle(e.target.value)}
                              className={INPUT_CLASS}
                            >
                              <option value="">Selecione um veículo do estoque...</option>
                              {filteredVehicles.map(v => {
                                const isSold = v.status === 'vendido';
                                const disabled = isSold && docType !== 'vistoria_simples';
                                const label = `${v.title || v.nome} (${v.year || v.ano || ''})${v.plate ? ` · ${v.plate}` : ''} — ${v.status || 'disponivel'}`;
                                return (
                                  <option key={v.id} value={v.id} disabled={disabled}>
                                    {label}{disabled ? ' (indisponível)' : ''}
                                  </option>
                                );
                              })}
                            </select>
                          </label>
                        </div>
                        <FieldError message={fieldErrors['vehicle.vehicleId']} />
                      </div>
                    ) : (
                      <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-700/60 rounded-lg px-3 py-2">
                        Modo manual: o veículo informado não está vinculado ao estoque atual, portanto nenhum status de estoque será alterado na emissão.
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <label className="block text-xs text-slate-300">
                        Marca *
                        <input type="text" required value={form.vehicle.brand} onChange={e => updateVehicle({ brand: e.target.value })} className={INPUT_CLASS} />
                        <FieldError message={fieldErrors['vehicle.brand']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Modelo *
                        <input type="text" required value={form.vehicle.model} onChange={e => updateVehicle({ model: e.target.value })} className={INPUT_CLASS} />
                        <FieldError message={fieldErrors['vehicle.model']} />
                      </label>
                      <label className="block text-xs text-slate-300 sm:col-span-2">
                        Versão
                        <input type="text" value={form.vehicle.version} onChange={e => updateVehicle({ version: e.target.value })} className={INPUT_CLASS} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Ano fabricação *
                        <input type="number" required value={form.vehicle.yearFab} onChange={e => updateVehicle({ yearFab: e.target.value })} className={INPUT_CLASS} />
                        <FieldError message={fieldErrors['vehicle.yearFab']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Ano modelo *
                        <input type="number" required value={form.vehicle.yearModel} onChange={e => updateVehicle({ yearModel: e.target.value })} className={INPUT_CLASS} />
                        <FieldError message={fieldErrors['vehicle.yearModel']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Placa *
                        <input
                          type="text"
                          required
                          value={form.vehicle.plate}
                          onChange={e => updateVehicle({ plate: normalizePlate(e.target.value) })}
                          placeholder="ABC1D23 ou ABC1234"
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['vehicle.plate']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        RENAVAM (11 dígitos) *
                        <input
                          type="text"
                          required
                          value={form.vehicle.renavam}
                          onChange={e => updateVehicle({ renavam: normalizeRenavam(e.target.value) })}
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['vehicle.renavam']} />
                      </label>
                      <label className="block text-xs text-slate-300 sm:col-span-2">
                        Chassi / VIN (17 caracteres sem I, O, Q) *
                        <input
                          type="text"
                          required
                          value={form.vehicle.chassis}
                          onChange={e => updateVehicle({ chassis: normalizeChassis(e.target.value) })}
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['vehicle.chassis']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Cor *
                        <input type="text" required value={form.vehicle.color} onChange={e => updateVehicle({ color: e.target.value })} className={INPUT_CLASS} />
                        <FieldError message={fieldErrors['vehicle.color']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Combustível *
                        <input type="text" required value={form.vehicle.fuel} onChange={e => updateVehicle({ fuel: e.target.value })} className={INPUT_CLASS} />
                        <FieldError message={fieldErrors['vehicle.fuel']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Quilometragem atual (km) *
                        <input type="number" min={0} required value={form.vehicle.km} onChange={e => updateVehicle({ km: e.target.value })} className={INPUT_CLASS} />
                        <FieldError message={fieldErrors['vehicle.km']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Número de chaves entregues *
                        <input type="number" min={0} max={10} required value={form.vehicle.keysCount} onChange={e => updateVehicle({ keysCount: e.target.value })} className={INPUT_CLASS} />
                        <FieldError message={fieldErrors['vehicle.keysCount']} />
                      </label>
                    </div>
                  </section>

                  {/* D) Situação do Veículo & Vistoria (dinâmico por Tipo) */}
                  {(docType === 'compra_venda' || docType === 'vistoria_simples') && (
                    <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-4">
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <ClipboardCheck className="w-4 h-4 text-blue-400" />
                        D) Situação do Veículo e Vistoria
                      </h4>

                      {docType === 'compra_venda' && (
                        <div className="space-y-3">
                          <p className="text-xs text-slate-300 font-semibold">Declarações obrigatórias do vendedor:</p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {CONTRACT_DECLARATIONS_CONFIG.map(cfg => {
                              const statusKey = `${cfg.key}Status`;
                              const noteKey = `${cfg.key}Note`;
                              const hasIssue = form.declarations[statusKey] === cfg.issueValue;
                              return (
                                <div key={cfg.key} className="rounded-lg border border-slate-800 bg-slate-800/40 p-3 space-y-2">
                                  <label className="block text-xs font-medium text-slate-200">
                                    {cfg.label} *
                                    <select
                                      value={form.declarations[statusKey]}
                                      onChange={e => setForm(prev => ({
                                        ...prev,
                                        declarations: { ...prev.declarations, [statusKey]: e.target.value }
                                      }))}
                                      className={INPUT_CLASS}
                                    >
                                      <option value={cfg.clearValue}>{cfg.clearLabel}</option>
                                      <option value={cfg.issueValue}>{cfg.issueLabel}</option>
                                    </select>
                                  </label>
                                  {hasIssue && (
                                    <label className="block text-xs text-slate-300">
                                      Detalhar observação *
                                      <input
                                        type="text"
                                        required
                                        value={form.declarations[noteKey]}
                                        onChange={e => setForm(prev => ({
                                          ...prev,
                                          declarations: { ...prev.declarations, [noteKey]: e.target.value }
                                        }))}
                                        className={INPUT_CLASS}
                                      />
                                      <FieldError message={fieldErrors[`declarations.${noteKey}`]} />
                                    </label>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          <label className="inline-flex items-center gap-2 text-xs text-slate-200 font-medium cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={Boolean(form.inspection.attachToSale)}
                              onChange={e => setForm(prev => ({
                                ...prev,
                                inspection: { ...prev.inspection, attachToSale: e.target.checked }
                              }))}
                            />
                            Anexar Termo de Vistoria / Checklist de Entrega a este contrato
                          </label>
                        </div>
                      )}

                      {(docType === 'vistoria_simples' || form.inspection.attachToSale) && (
                        <div className="space-y-3 pt-2 border-t border-slate-800">
                          <p className="text-xs text-slate-300 font-semibold">Checklist de vistoria e entrega:</p>
                          <div className="space-y-2">
                            {form.inspection.items.map(item => (
                              <div key={item.key} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start rounded-lg border border-slate-800 bg-slate-800/40 p-2.5">
                                <div className="md:col-span-5 text-xs font-medium text-white pt-1">
                                  {item.label} *
                                </div>
                                <div className="md:col-span-3">
                                  <select
                                    aria-label={`Situação de ${item.label}`}
                                    value={item.status}
                                    onChange={e => handleInspectionItem(item.key, { status: e.target.value })}
                                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                                  >
                                    {CONTRACT_INSPECTION_STATUSES.map(opt => (
                                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                                    ))}
                                  </select>
                                </div>
                                <div className="md:col-span-4">
                                  <input
                                    type="text"
                                    aria-label={`Observação de ${item.label}`}
                                    value={item.note}
                                    onChange={e => handleInspectionItem(item.key, { note: e.target.value })}
                                    placeholder={item.status === 'ressalva' ? 'Descreva a ressalva (obrigatório)...' : 'Observação opcional'}
                                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                                  />
                                  <FieldError message={fieldErrors[`inspection.items.${item.key}.note`]} />
                                </div>
                              </div>
                            ))}
                          </div>
                          <label className="block text-xs text-slate-300">
                            Observações gerais de avarias ou entrega
                            <textarea
                              rows={3}
                              value={form.inspection.generalNotes}
                              onChange={e => setForm(prev => ({
                                ...prev,
                                inspection: { ...prev.inspection, generalNotes: e.target.value }
                              }))}
                              className={INPUT_CLASS}
                            />
                            <FieldError message={fieldErrors['inspection.generalNotes']} />
                          </label>
                        </div>
                      )}
                    </section>
                  )}

                  {/* E) Condições Comerciais */}
                  <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <DollarSign className="w-4 h-4 text-blue-400" />
                      E) Condições Comerciais
                    </h4>

                    {docType === 'vistoria_simples' ? (
                      <p className="text-xs text-slate-300 bg-slate-800/40 border border-slate-800 rounded-lg p-3">
                        O Termo de Vistoria Simples não exige valor comercial e mantém o status atual do veículo no estoque.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <label className="block text-xs text-slate-300">
                            Valor total da operação (R$) *
                            <input
                              type="text"
                              required
                              inputMode="numeric"
                              value={maskMoneyInputFromCents(form.commercial.totalCents)}
                              onChange={e => updateCommercial({ totalCents: parseMoneyFieldToCents(e.target.value) })}
                              className={INPUT_CLASS}
                            />
                            <FieldError message={fieldErrors['commercial.totalCents']} />
                          </label>

                          <label className="block text-xs text-slate-300">
                            {docType === 'recibo_sinal' ? 'Valor do sinal / entrada (R$) *' : 'Sinal / entrada (R$)'}
                            <input
                              type="text"
                              inputMode="numeric"
                              value={maskMoneyInputFromCents(form.commercial.depositCents)}
                              onChange={e => updateCommercial({ depositCents: parseMoneyFieldToCents(e.target.value) })}
                              className={INPUT_CLASS}
                            />
                            <FieldError message={fieldErrors['commercial.depositCents']} />
                          </label>

                          <div className="rounded-xl border border-slate-800 bg-slate-800/40 px-3 py-2 flex flex-col justify-center">
                            <span className="text-[11px] text-slate-400">Saldo restante calculado</span>
                            <strong className="text-sm text-white">{formatCentsBRL(balanceCents)}</strong>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <label className="block text-xs text-slate-300">
                            {docType === 'recibo_sinal' ? 'Data do pagamento do sinal *' : 'Data do sinal'}
                            <input
                              type="date"
                              value={form.commercial.depositDate}
                              onChange={e => updateCommercial({ depositDate: e.target.value })}
                              className={INPUT_CLASS}
                            />
                            <FieldError message={fieldErrors['commercial.depositDate']} />
                          </label>

                          <label className="block text-xs text-slate-300">
                            {docType === 'recibo_sinal' ? 'Prazo limite / quitação do saldo *' : 'Vencimento do saldo'}
                            <input
                              type="date"
                              value={form.commercial.balanceDueDate}
                              onChange={e => updateCommercial({ balanceDueDate: e.target.value })}
                              className={INPUT_CLASS}
                            />
                            <FieldError message={fieldErrors['commercial.balanceDueDate']} />
                          </label>

                          <label className="block text-xs text-slate-300">
                            Forma de pagamento *
                            <select
                              value={form.commercial.paymentMethod}
                              onChange={e => updateCommercial({ paymentMethod: e.target.value })}
                              className={INPUT_CLASS}
                            >
                              {PAYMENT_METHODS.map(opt => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                            </select>
                            <FieldError message={fieldErrors['commercial.paymentMethod']} />
                          </label>
                        </div>

                        {form.commercial.paymentMethod === 'financiamento' && (
                          <label className="block text-xs text-slate-300">
                            Nome da instituição financeira *
                            <input
                              type="text"
                              required
                              value={form.commercial.financeInstitution}
                              onChange={e => updateCommercial({ financeInstitution: e.target.value })}
                              placeholder="Ex.: Banco Itaú / Santander Financiamentos"
                              className={INPUT_CLASS}
                            />
                            <FieldError message={fieldErrors['commercial.financeInstitution']} />
                          </label>
                        )}

                        {form.commercial.paymentMethod === 'veiculo_troca' && (
                          <label className="block text-xs text-slate-300">
                            Dados do veículo dado na troca *
                            <input
                              type="text"
                              required
                              value={form.commercial.tradeInDescription}
                              onChange={e => updateCommercial({ tradeInDescription: e.target.value })}
                              placeholder="Modelo, ano, placa e valor acordado na troca"
                              className={INPUT_CLASS}
                            />
                            <FieldError message={fieldErrors['commercial.tradeInDescription']} />
                          </label>
                        )}

                        <label className="block text-xs text-slate-300">
                          {docType === 'recibo_sinal' ? 'Condições para quitação do saldo ou devolução do sinal *' : 'Observações de pagamento'}
                          <input
                            type="text"
                            value={form.commercial.paymentNotes}
                            onChange={e => updateCommercial({ paymentNotes: e.target.value })}
                            placeholder="Ex.: Saldo quitado via transferência antes da retirada"
                            className={INPUT_CLASS}
                          />
                          <FieldError message={fieldErrors['commercial.paymentNotes']} />
                        </label>

                        {docType === 'compra_venda' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
                            <label className="block text-xs text-slate-300">
                              Despesas de transferência *
                              <select
                                value={form.commercial.transferCostResponsibility}
                                onChange={e => updateCommercial({ transferCostResponsibility: e.target.value })}
                                className={INPUT_CLASS}
                              >
                                {TRANSFER_COST_OPTIONS.map(opt => (
                                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                              </select>
                            </label>

                            <label className="block text-xs text-slate-300">
                              Prazo transferência (dias corridos) *
                              <input
                                type="number"
                                min={0}
                                max={365}
                                required
                                value={form.commercial.transferDeadlineDays}
                                onChange={e => updateCommercial({ transferDeadlineDays: e.target.value })}
                                className={INPUT_CLASS}
                              />
                              <span className="block text-[10px] text-slate-400 mt-0.5">
                                Sugerido em {DEFAULT_TRANSFER_DEADLINE_DAYS} dias (editável; conferir normas do Detran/UF).
                              </span>
                              <FieldError message={fieldErrors['commercial.transferDeadlineDays']} />
                            </label>

                            <label className="block text-xs text-slate-300">
                              Modalidade de garantia *
                              <select
                                value={form.commercial.warrantyMode}
                                onChange={e => updateCommercial({
                                  warrantyMode: e.target.value,
                                  warrantyDays: e.target.value === 'sem_garantia' ? 0 : (form.commercial.warrantyDays || DEFAULT_WARRANTY_DAYS)
                                })}
                                className={INPUT_CLASS}
                              >
                                {WARRANTY_MODES.map(opt => (
                                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                              </select>
                            </label>

                            {form.commercial.warrantyMode !== 'sem_garantia' && (
                              <>
                                <label className="block text-xs text-slate-300">
                                  Prazo da garantia (dias) *
                                  <input
                                    type="number"
                                    min={1}
                                    max={1825}
                                    value={form.commercial.warrantyDays}
                                    onChange={e => updateCommercial({ warrantyDays: e.target.value })}
                                    className={INPUT_CLASS}
                                  />
                                  <FieldError message={fieldErrors['commercial.warrantyDays']} />
                                </label>
                                <label className="block text-xs text-slate-300">
                                  Limite de km da garantia (opcional)
                                  <input
                                    type="number"
                                    min={1}
                                    value={form.commercial.warrantyKmLimit}
                                    onChange={e => updateCommercial({ warrantyKmLimit: e.target.value })}
                                    placeholder="Ex.: 5000"
                                    className={INPUT_CLASS}
                                  />
                                </label>
                              </>
                            )}

                            <label className="block text-xs text-slate-300">
                              Data de entrega
                              <input
                                type="date"
                                value={form.commercial.deliveryDate}
                                onChange={e => updateCommercial({ deliveryDate: e.target.value })}
                                className={INPUT_CLASS}
                              />
                            </label>

                            <label className="block text-xs text-slate-300 sm:col-span-2">
                              Local de entrega
                              <input
                                type="text"
                                value={form.commercial.deliveryLocation}
                                onChange={e => updateCommercial({ deliveryLocation: e.target.value })}
                                className={INPUT_CLASS}
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="rounded-lg border border-blue-700/60 bg-blue-950/40 px-3 py-2 text-xs text-blue-200 space-y-1">
                      <p>{statusUpdateHint}</p>
                      {docType === 'recibo_sinal' && (
                        <p className="text-amber-200 font-medium">
                          Atendimento presencial: qualquer parte do processo do Sinal (negociação, recebimento, conferência e assinatura) deve ser feita pessoalmente entre o vendedor e o cliente.
                        </p>
                      )}
                    </div>
                  </section>

                  {/* F) Fechamento e Formalização */}
                  <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-white">F) Fechamento e Formalização</h4>
                      {(form.closing.witnesses || []).length < 2 && (
                        <button
                          type="button"
                          onClick={handleAddWitness}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Adicionar testemunha
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block text-xs text-slate-300">
                        Data da assinatura *
                        <input
                          type="date"
                          required
                          value={form.closing.signatureDate}
                          onChange={e => updateClosing({ signatureDate: e.target.value })}
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['closing.signatureDate']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        Local da assinatura *
                        <input
                          type="text"
                          required
                          value={form.closing.signaturePlace}
                          onChange={e => updateClosing({ signaturePlace: e.target.value })}
                          placeholder="Cidade/UF"
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['closing.signaturePlace']} />
                      </label>
                      <label className="block text-xs text-slate-300">
                        {docType === 'vistoria_simples' ? 'Foro de eleição' : 'Foro de eleição *'}
                        <input
                          type="text"
                          required={docType !== 'vistoria_simples'}
                          value={form.closing.jurisdictionForum}
                          onChange={e => updateClosing({ jurisdictionForum: e.target.value })}
                          placeholder="Comarca/UF"
                          className={INPUT_CLASS}
                        />
                        <FieldError message={fieldErrors['closing.jurisdictionForum']} />
                      </label>
                    </div>

                    {(form.closing.witnesses || []).map((w, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-lg border border-slate-800 bg-slate-800/40 p-2.5">
                        <label className="sm:col-span-6 text-xs text-slate-300">
                          Nome da testemunha {idx + 1} *
                          <input
                            type="text"
                            value={w.name}
                            onChange={e => handleUpdateWitness(idx, { name: e.target.value })}
                            className={INPUT_CLASS}
                          />
                          <FieldError message={fieldErrors[`closing.witnesses.${idx}.name`]} />
                        </label>
                        <label className="sm:col-span-5 text-xs text-slate-300">
                          CPF ou RG da testemunha *
                          <input
                            type="text"
                            value={w.document}
                            onChange={e => handleUpdateWitness(idx, { document: e.target.value })}
                            className={INPUT_CLASS}
                          />
                          <FieldError message={fieldErrors[`closing.witnesses.${idx}.document`]} />
                        </label>
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handleRemoveWitness(idx)}
                            aria-label={`Remover testemunha ${idx + 1}`}
                            className="p-2 rounded-lg text-rose-300 hover:bg-rose-950/40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}

                    <div className="rounded-lg border border-amber-700/60 bg-amber-950/40 p-3 text-xs text-amber-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>{CONTRACT_LEGAL_DISCLAIMER}</span>
                    </div>
                  </section>

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => onRequestClose(isDirty)}
                      className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
                    >
                      <Eye className="w-4 h-4" />
                      Pré-visualizar Documento
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </MerchantModalTransition>
  );
}

/**
 * packages/merchant-core/src/pages/ConsignmentsView.jsx
 * Gestão de Consignação Completa (Nível 3 - A1) em cinco abas: partes, veículo e
 * vistoria, comercial e repasse, jurídico e custódia, encerramento e assinaturas.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FileText, Plus, Printer, X } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { isDemoMode } from '../services/demoConfig';
import { useDialog } from '../components/common/useDialog';
import { MerchantModalTransition } from '../components/common/MerchantModalTransition';
import { printDocument } from '../utils/printDocument';
import {
  STORE_UFS,
  maskBrPhoneInput,
  maskCepInput,
  maskCnpjInput,
  maskCpfInput,
  maskCpfOrCnpjInput
} from '../utils/contractRules';
import {
  CONSIGNMENT_FIELD_TABS,
  CONSIGNMENT_RENEWAL_MODES,
  DISCOUNT_AUTH_RULES,
  END_OF_TERM_OPTIONS,
  PAYMENT_METHOD_OPTIONS,
  PREPARATION_CHARGE_RULES,
  TRADE_SETTLEMENT_RULES,
  buildDemoConsignmentForm,
  buildEmptyConsignmentForm,
  calculateConsignmentEndDate,
  calculateConsignmentSettlement,
  validateAndNormalizeConsignmentInput
} from '../utils/consignments';

const showExampleFill = isDemoMode || Boolean(import.meta.env?.DEV);
const INPUT_CLASS = 'w-full min-w-0 min-h-12 leading-6 bg-slate-800/80 border border-slate-700 rounded-xl px-3.5 py-2 text-base text-slate-100 focus:outline-none focus:border-emerald-500';
const LABEL_CLASS = 'block text-sm leading-5 font-medium text-slate-300 mb-2';
const TAB_LABELS = ['Partes', 'Veículo e vistoria', 'Comercial e repasse', 'Jurídico e custódia', 'Encerramento e assinaturas'];

function FieldError({ id, message }) {
  if (!message) return null;
  return <p id={id} role="alert" className="mt-1 text-xs text-rose-300 font-medium">{message}</p>;
}

function TextField({ id, label, value, onChange, error, hint, type = 'text', placeholder, inputMode, mask, ...rest }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>{label}</label>
      <input
        id={id}
        name={id}
        type={type}
        value={value ?? ''}
        placeholder={placeholder}
        inputMode={inputMode}
        onChange={event => onChange(mask ? mask(event.target.value) : event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={INPUT_CLASS}
        {...rest}
      />
      {hint && !error && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function SelectField({ id, label, value, onChange, options, error, hint, ariaLabel, children }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>{label}</label>
      <select
        id={id}
        name={id}
        aria-label={ariaLabel}
        value={value ?? ''}
        onChange={event => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={INPUT_CLASS}
      >
        {children || options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
      {hint && !error && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function TextAreaField({ id, label, value, onChange, error, hint, rows = 3 }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>{label}</label>
      <textarea
        id={id}
        name={id}
        rows={rows}
        value={value ?? ''}
        onChange={event => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={INPUT_CLASS}
      />
      {hint && !error && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function CheckboxField({ id, label, checked, onChange, error }) {
  return (
    <div>
      <label htmlFor={id} className="flex items-start gap-2 text-sm text-slate-300">
        <input
          id={id}
          name={id}
          type="checkbox"
          checked={Boolean(checked)}
          onChange={event => onChange(event.target.checked)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-800 text-emerald-500 focus:ring-emerald-500"
        />
        <span>{label}</span>
      </label>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function RadioGroup({ id, label, value, onChange, options, error }) {
  return (
    <fieldset>
      <legend className={LABEL_CLASS}>{label}</legend>
      <div className="space-y-2">
        {options.map(option => (
          <label key={option.id} htmlFor={`${id}-${option.id}`} className="flex items-start gap-2 text-sm text-slate-300">
            <input
              id={`${id}-${option.id}`}
              name={id}
              type="radio"
              value={option.id}
              checked={value === option.id}
              onChange={() => onChange(option.id)}
              className="mt-0.5 h-4 w-4 border-slate-600 bg-slate-800 text-emerald-500 focus:ring-emerald-500"
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </fieldset>
  );
}

function ConsignmentDialog({ onClose, children }) {
  const ref = useDialog(onClose);
  return <div ref={ref} role="dialog" aria-modal="true" aria-label="Nova consignação" tabIndex={-1} onClick={event => { if (event.target === event.currentTarget) onClose(); }} className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"><div className="bg-slate-900 border border-slate-700 rounded-2xl w-full min-w-0 max-w-4xl max-h-[92dvh] overflow-y-auto shadow-2xl p-4 sm:p-6">{children}</div></div>;
}

export function ConsignmentsView({ storeKey = 'apexluxury', vehicles = [], dealership = {} }) {
  const [consignments, setConsignments] = useState([]);
  const [alerts, setAlerts] = useState({ uncontractedVehicles: [], expiringConsignments: [] });
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [store, setStore] = useState({});
  const [form, setForm] = useState(() => buildEmptyConsignmentForm(null));
  const [fieldErrors, setFieldErrors] = useState({});
  const [activeTab, setActiveTab] = useState(0);
  const [lastContract, setLastContract] = useState(null);
  const dealershipRef = useRef(dealership);
  dealershipRef.current = dealership;

  useEffect(() => {
    loadData();
  }, [storeKey, vehicles]);

  useEffect(() => {
    if (!isModalOpen) return undefined;
    let active = true;
    apiClient.getConsignmentPrefill(storeKey, dealershipRef.current)
      .then(result => { if (active) setStore(result?.store || {}); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [isModalOpen, storeKey]);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [list, alertData] = await Promise.all([
        apiClient.getConsignments(storeKey, vehicles),
        apiClient.getConsignmentAlerts(storeKey, vehicles)
      ]);
      setConsignments(list || []);
      setAlerts(alertData || { uncontractedVehicles: [], expiringConsignments: [] });
    } catch (failure) { setError(failure.message); } finally {
      setLoading(false);
    }
  };

  const formatBrl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const update = (field, value) => setForm(previous => ({ ...previous, [field]: value }));

  const selectedVehicle = useMemo(
    () => vehicles.find(item => String(item.id) === String(form.vehicle_id)) || null,
    [vehicles, form.vehicle_id]
  );

  const projection = useMemo(() => {
    const price = Number(form.advertised_price);
    const value = Number(form.remuneration_value);
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(value) || value <= 0) return null;
    return calculateConsignmentSettlement({
      vehiclePrice: price,
      remunerationType: form.remuneration_type,
      remunerationValue: value,
      minRemuneration: Number(form.min_remuneration) || 0,
      serviceFee: Number(form.preparation_fee) || 0,
      dailyStorageFee: Number(form.daily_storage_fee) || 0,
      daysInStock: 0,
      advancedExpenses: Number(form.advanced_expenses) || 0,
      contractEnd: form.contract_end,
      storageGraceDays: Number(form.storage_grace_days) || 0,
      referenceDate: form.contract_start,
      chargeStorageOnlyAfterGrace: true,
      preparationChargeRule: form.preparation_charge_rule
    });
  }, [form.advertised_price, form.remuneration_type, form.remuneration_value, form.min_remuneration, form.preparation_fee, form.daily_storage_fee, form.advanced_expenses, form.contract_end, form.storage_grace_days, form.contract_start, form.preparation_charge_rule]);

  const tabForErrors = (errors = {}) => {
    const field = Object.keys(errors)[0];
    if (!field) return 0;
    return CONSIGNMENT_FIELD_TABS[field] ?? 0;
  };

  const tabHasError = index => Object.keys(fieldErrors).some(field => (CONSIGNMENT_FIELD_TABS[field] ?? 0) === index);

  const openModal = () => {
    setForm(buildEmptyConsignmentForm(null));
    setFieldErrors({});
    setError('');
    setActiveTab(0);
    setIsModalOpen(true);
  };

  const closeModal = () => setIsModalOpen(false);

  const handlePersonType = (personType) => setForm(previous => ({ ...previous, person_type: personType, owner_document: '' }));

  const handleVehicleChange = (vehicleId) => {
    const vehicle = vehicles.find(item => String(item.id) === String(vehicleId)) || null;
    const base = buildEmptyConsignmentForm(vehicle);
    const keys = ['vehicle_brand_model', 'vehicle_year', 'vehicle_plate', 'vehicle_renavam', 'vehicle_chassis', 'vehicle_color', 'vehicle_km', 'advertised_price', 'min_sale_price'];
    setForm(previous => ({
      ...previous,
      vehicle_id: String(vehicleId),
      ...Object.fromEntries(keys.map(key => [key, base[key] !== '' && base[key] !== undefined ? base[key] : previous[key]]))
    }));
  };

  const handleContractStart = (start) => setForm(previous => ({ ...previous, contract_start: start, contract_end: calculateConsignmentEndDate(start, 30) }));

  const handleRemunerationType = (type) => setForm(previous => ({ ...previous, remuneration_type: type, remuneration_value: '' }));

  const togglePaymentMethod = (methodId) => setForm(previous => {
    const list = Array.isArray(previous.accepted_payment_methods) ? previous.accepted_payment_methods : [];
    return { ...previous, accepted_payment_methods: list.includes(methodId) ? list.filter(item => item !== methodId) : [...list, methodId] };
  });

  const fillExample = () => {
    const vehicle = selectedVehicle || vehicles[0] || null;
    setForm(buildDemoConsignmentForm(vehicle));
    setFieldErrors({});
    setError('');
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const validation = validateAndNormalizeConsignmentInput(form, { store, vehicle: selectedVehicle, requireCompleteStore: !isDemoMode });
      if (!validation.valid) {
        setFieldErrors(validation.errorsByField);
        setError(validation.errorList[0]);
        setActiveTab(tabForErrors(validation.errorsByField));
        return;
      }
      const result = await apiClient.saveConsignment(form, storeKey, vehicles, dealershipRef.current);
      setFieldErrors({});
      setIsModalOpen(false);
      setFeedback(`${result.message}`);
      setLastContract({ code: result.contract_code, html: result.html });
      try { printDocument(result.html, { title: `Contrato de Consignação ${result.contract_code}`, onError: setError }); }
      catch (failure) { setError(failure.message); }
      await loadData();
    } catch (failure) {
      if (failure.errors) {
        setFieldErrors(failure.errors);
        setActiveTab(tabForErrors(failure.errors));
      }
      setError(failure.message);
    } finally { setSaving(false); }
  };

  const handlePrintLast = () => {
    if (!lastContract) return;
    try { printDocument(lastContract.html, { title: `Contrato de Consignação ${lastContract.code}`, onError: setError }); }
    catch (failure) { setError(failure.message); }
  };

  return (
    <div className="min-w-0 w-full space-y-6 leading-relaxed">
      {error && !isModalOpen && <p role="alert" className="p-4 rounded-xl bg-rose-950 text-rose-200">{error}</p>}
      {feedback && <p role="status" className="p-4 rounded-xl bg-emerald-950 text-emerald-200">{feedback}</p>}
      {lastContract && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-xl bg-emerald-950 text-emerald-200">
          <p role="status" className="text-sm font-medium">Contrato {lastContract.code} gerado</p>
          <button
            type="button"
            onClick={handlePrintLast}
            className="shrink-0 min-h-11 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-semibold rounded-xl text-sm whitespace-nowrap transition-colors"
          >
            <Printer className="w-4 h-4" />
            Imprimir / Salvar PDF do contrato
          </button>
        </div>
      )}
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-100">Consignação</h1>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Gestão de veículos de terceiros, controle de diárias, contratos de guarda e repasse aos consignantes.
          </p>
        </div>
        <button
          onClick={openModal}
          className="shrink-0 min-h-11 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-semibold rounded-xl text-sm whitespace-nowrap transition-colors shadow-lg shadow-emerald-500/20"
        >
          <Plus className="w-4 h-4" />
          Nova Consignação
        </button>
      </div>

      {/* Banner de Alertas (A1: Aviso de consignados sem contrato ou vencendo) */}
      {(alerts.uncontractedVehicles?.length > 0 || alerts.expiringConsignments?.length > 0) && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
            <AlertTriangle className="w-5 h-5 flex-shrink-0" />
            Alertas Operacionais de Consignação
          </div>
          {alerts.uncontractedVehicles?.map(v => (
            <div key={v.id} className="text-xs text-amber-200/90 pl-7">
              • Veículo em pátio marcado como consignado <strong>sem contrato formal registrado</strong>: {v.title} ({formatBrl(v.price)}).
            </div>
          ))}
          {alerts.expiringConsignments?.map(c => (
            <div key={c.id} className="text-xs text-amber-200/90 pl-7">
              • Contrato de consignação com prazo expirado ou prestes a vencer: {c.vehicle_title} (Dono: {c.owner_name}).
            </div>
          ))}
        </div>
      )}

      {/* Tabela de Consignações */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl overflow-hidden shadow-xl backdrop-blur-md">
        <div role="region" aria-label="Consignações registradas" tabIndex={0} className="max-w-full overflow-x-auto overscroll-x-contain focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
          <table className="min-w-[1120px] w-full table-fixed text-left text-sm leading-5 text-slate-300">
            <colgroup><col className="w-[210px]" /><col className="w-[180px]" /><col className="w-[190px]" /><col className="w-[130px]" /><col className="w-[130px]" /><col className="w-[150px]" /><col className="w-[150px]" /></colgroup>
            <thead className="bg-slate-800/60 text-sm font-semibold text-slate-300 border-b border-slate-800">
              <tr>
                <th scope="col" className="px-5 py-3.5">Veículo</th>
                <th scope="col" className="px-4 py-4">Consignante</th>
                <th scope="col" className="px-5 py-3.5">Modalidade</th>
                <th scope="col" className="px-4 py-4">Diárias acumuladas</th>
                <th scope="col" className="px-4 py-4">Comissão da loja</th>
                <th scope="col" className="px-4 py-4">Repasse líquido</th>
                <th scope="col" className="px-5 py-3.5">Vigência</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan="7" className="px-5 py-8 text-center text-slate-400">
                    Carregando contratos de consignação...
                  </td>
                </tr>
              ) : consignments.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-5 py-8 text-center text-slate-500">
                    Nenhum veículo em consignação registrado no momento.
                  </td>
                </tr>
              ) : (
                consignments.map(c => (
                  <tr key={c.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="px-5 py-4">
                      <div className="font-semibold break-words text-slate-200">{c.vehicle_title}</div>
                      <div className="text-sm tabular-nums text-slate-300 mt-1">{formatBrl(c.vehicle_price)}</div><div className="text-xs text-slate-400 mt-1">{c.days_in_stock} dias em estoque</div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="text-slate-200 font-medium break-words">{c.owner_name}</div>
                      <div className="text-xs tabular-nums text-slate-400 mt-1">Documento: {c.owner_cpf_masked}</div>
                      {c.contract_code && <div className="text-xs tabular-nums text-slate-400 mt-1">{c.contract_code}</div>}
                    </td>
                    <td className="px-5 py-4">
                      <div className="space-y-1"><span className="block font-medium text-slate-200">{c.remuneration_type === 'percentual' ? `${c.remuneration_value}% sobre a venda` : 'Valor líquido fixo (overprice)'}</span><span className="block text-xs text-slate-400 tabular-nums">{c.remuneration_type === 'percentual' ? `Mínimo de ${formatBrl(c.min_remuneration)}` : formatBrl(c.remuneration_value)}</span></div>
                    </td>
                    <td className="px-4 py-4 tabular-nums text-sm whitespace-nowrap">
                      <div>{formatBrl(c.settlement?.totalStorageFee)}</div>
                      <div className="text-xs text-slate-400 mt-1">{formatBrl(c.daily_storage_fee)}/dia</div>
                    </td>
                    <td className="px-4 py-4 tabular-nums text-emerald-400 font-semibold whitespace-nowrap">
                      {formatBrl(c.settlement?.storeCommission)}
                    </td>
                    <td className="px-4 py-4 tabular-nums text-slate-200 font-semibold whitespace-nowrap">
                      {formatBrl(c.settlement?.ownerNetPayout)}
                    </td>
                    <td className="px-5 py-4 text-xs">
                      <div className="text-slate-300 tabular-nums">Até {new Date(`${String(c.contract_end).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR')}</div>
                      {c.expiry?.isExpired ? (
                        <span className="text-red-400 font-semibold">Vencido</span>
                      ) : (
                        <span className="text-slate-400">{c.expiry?.daysRemaining} dias restantes</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Nova Consignação */}
      <MerchantModalTransition open={isModalOpen}>{isModalOpen && (
        <ConsignmentDialog onClose={closeModal}>
            <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-5">
              <h3 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                <FileText className="w-5 h-5 text-emerald-400" />
                Nova consignação
              </h3>
              <button
                type="button"
                aria-label="Fechar nova consignação"
                onClick={closeModal}
                className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-full bg-slate-800 text-slate-300 hover:text-white transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} noValidate className="space-y-4">
              {error && <p role="alert" className="p-3 rounded-xl bg-rose-950 text-rose-200 text-sm">{error}</p>}
              {fieldErrors.store && fieldErrors.store !== error && <p role="alert" className="p-3 rounded-xl bg-rose-950 text-rose-200 text-sm">{fieldErrors.store}</p>}
              {showExampleFill && <button type="button" onClick={fillExample} className="min-h-11 text-sm text-emerald-200 underline underline-offset-4">Preencher dados de exemplo</button>}

              <div role="tablist" aria-label="Etapas da consignação" className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
                {TAB_LABELS.map((label, index) => (
                  <button
                    key={label}
                    type="button"
                    role="tab"
                    id={`consignment-tab-${index}`}
                    aria-selected={activeTab === index}
                    aria-controls={`consignment-panel-${index}`}
                    onClick={() => setActiveTab(index)}
                    className={`min-h-11 inline-flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold transition-colors ${activeTab === index ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                  >
                    {label}
                    {tabHasError(index) && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-rose-400" />}
                  </button>
                ))}
              </div>

              <div role="tabpanel" id="consignment-panel-0" aria-labelledby="consignment-tab-0" hidden={activeTab !== 0} className="space-y-5">
                <div className="flex flex-wrap gap-2">
                  <button type="button" aria-pressed={form.person_type === 'pf'} onClick={() => handlePersonType('pf')} className={`min-h-11 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${form.person_type === 'pf' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>Pessoa Física</button>
                  <button type="button" aria-pressed={form.person_type === 'pj'} onClick={() => handlePersonType('pj')} className={`min-h-11 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${form.person_type === 'pj' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>Pessoa Jurídica</button>
                </div>
                <FieldError id="person_type-error" message={fieldErrors.person_type} />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <TextField id="owner_name" label={form.person_type === 'pj' ? 'Razão Social' : 'Nome completo'} value={form.owner_name} onChange={value => update('owner_name', value)} error={fieldErrors.owner_name} placeholder={form.person_type === 'pj' ? 'Razão social da empresa' : 'Nome completo do consignante'} />
                  {form.person_type === 'pj' ? (
                    <TextField id="owner_document" label="CNPJ" value={form.owner_document} onChange={value => update('owner_document', value)} error={fieldErrors.owner_document} mask={maskCnpjInput} inputMode="numeric" placeholder="00.000.000/0000-00" />
                  ) : (
                    <TextField id="owner_document" label="CPF" value={form.owner_document} onChange={value => update('owner_document', value)} error={fieldErrors.owner_document} mask={maskCpfInput} inputMode="numeric" placeholder="000.000.000-00" />
                  )}
                  {form.person_type === 'pf' ? (
                    <>
                      <TextField id="owner_rg" label="RG" value={form.owner_rg} onChange={value => update('owner_rg', value)} error={fieldErrors.owner_rg} placeholder="00.000.000-0" />
                      <TextField id="owner_rg_issuer" label="Órgão emissor" value={form.owner_rg_issuer} onChange={value => update('owner_rg_issuer', value)} error={fieldErrors.owner_rg_issuer} placeholder="SSP/SP" />
                    </>
                  ) : (
                    <>
                      <TextField id="legal_rep_name" label="Nome do representante legal" value={form.legal_rep_name} onChange={value => update('legal_rep_name', value)} error={fieldErrors.legal_rep_name} placeholder="Nome completo do representante" />
                      <TextField id="legal_rep_cpf" label="CPF do representante legal" value={form.legal_rep_cpf} onChange={value => update('legal_rep_cpf', value)} error={fieldErrors.legal_rep_cpf} mask={maskCpfInput} inputMode="numeric" placeholder="000.000.000-00" />
                    </>
                  )}
                  <TextField id="owner_phone" label="Telefone / WhatsApp" value={form.owner_phone} onChange={value => update('owner_phone', value)} error={fieldErrors.owner_phone} mask={maskBrPhoneInput} inputMode="tel" placeholder="(11) 90000-0000" />
                  <TextField id="owner_email" label="E-mail" type="email" value={form.owner_email} onChange={value => update('owner_email', value)} error={fieldErrors.owner_email} placeholder="consignante@exemplo.com.br" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <TextField id="address_zip" label="CEP" value={form.address_zip} onChange={value => update('address_zip', value)} error={fieldErrors.address_zip} mask={maskCepInput} inputMode="numeric" placeholder="00000-000" />
                  <TextField id="address_street" label="Logradouro" value={form.address_street} onChange={value => update('address_street', value)} error={fieldErrors.address_street} placeholder="Rua, avenida ou alameda" />
                  <TextField id="address_number" label="Número" value={form.address_number} onChange={value => update('address_number', value)} error={fieldErrors.address_number} placeholder="123" />
                  <TextField id="address_complement" label="Complemento" value={form.address_complement} onChange={value => update('address_complement', value)} error={fieldErrors.address_complement} placeholder="Apto, bloco ou conjunto" />
                  <TextField id="address_neighborhood" label="Bairro" value={form.address_neighborhood} onChange={value => update('address_neighborhood', value)} error={fieldErrors.address_neighborhood} placeholder="Bairro" />
                  <TextField id="address_city" label="Cidade" value={form.address_city} onChange={value => update('address_city', value)} error={fieldErrors.address_city} placeholder="Cidade" />
                  <SelectField id="address_state" label="UF" value={form.address_state} onChange={value => update('address_state', value)} error={fieldErrors.address_state} options={STORE_UFS.map(uf => ({ id: uf, label: uf }))} />
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-1">
                  <p className="text-sm font-semibold text-slate-200">Consignatária (Loja)</p>
                  <p className="text-xs text-slate-300"><strong>Razão Social:</strong> {store.legal_name || store.trade_name || store.store_name || 'Não informada'}</p>
                  <p className="text-xs text-slate-300"><strong>CNPJ:</strong> {store.cnpj || 'Não informado'}</p>
                  <p className="text-xs text-slate-300"><strong>Endereço:</strong> {store.address || 'Não informado'}</p>
                  <p className="text-xs text-slate-300"><strong>Responsável legal:</strong> {store.responsible_name || 'Não informado'}</p>
                  {!store.formalReady && (
                    <p role="alert" className="mt-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                      Complete Razão Social e CNPJ na aba Loja
                    </p>
                  )}
                </div>
              </div>

              <div role="tabpanel" id="consignment-panel-1" aria-labelledby="consignment-tab-1" hidden={activeTab !== 1} className="space-y-5">
                <SelectField id="vehicle_id" label="Veículo em estoque" ariaLabel="Veículo em consignação" value={form.vehicle_id} onChange={handleVehicleChange} error={fieldErrors.vehicle_id}>
                  <option value="">Selecione um veículo</option>
                  {vehicles.map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.title || vehicle.nome} · {vehicle.year || vehicle.ano}</option>)}
                </SelectField>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <TextField id="vehicle_brand_model" label="Marca / Modelo" value={form.vehicle_brand_model} onChange={value => update('vehicle_brand_model', value)} error={fieldErrors.vehicle_brand_model} placeholder="Marca e modelo" />
                  <TextField id="vehicle_year" label="Ano fab./modelo" value={form.vehicle_year} onChange={value => update('vehicle_year', value)} error={fieldErrors.vehicle_year} placeholder="2023/2024" />
                  <TextField id="vehicle_plate" label="Placa" value={form.vehicle_plate} onChange={value => update('vehicle_plate', value.toUpperCase())} error={fieldErrors.vehicle_plate} placeholder="ABC1D23" />
                  <TextField id="vehicle_renavam" label="RENAVAM" value={form.vehicle_renavam} onChange={value => update('vehicle_renavam', value)} error={fieldErrors.vehicle_renavam} inputMode="numeric" placeholder="00000000000" />
                  <TextField id="vehicle_chassis" label="Chassi" value={form.vehicle_chassis} onChange={value => update('vehicle_chassis', value.toUpperCase())} error={fieldErrors.vehicle_chassis} placeholder="9BRB33BE6P1000001" />
                  <TextField id="vehicle_color" label="Cor" value={form.vehicle_color} onChange={value => update('vehicle_color', value)} error={fieldErrors.vehicle_color} placeholder="Cor do veículo" />
                  <TextField id="vehicle_km" label="Quilometragem (km)" type="number" min="0" step="1" value={form.vehicle_km} onChange={value => update('vehicle_km', value)} error={fieldErrors.vehicle_km} placeholder="0" />
                </div>

                <div className="space-y-3">
                  <p className="text-sm font-medium text-slate-300">Checklist de entrada</p>
                  <CheckboxField id="has_spare_key" label="Chave reserva" checked={form.has_spare_key} onChange={value => update('has_spare_key', value)} />
                  <CheckboxField id="has_manual" label="Manual do proprietário" checked={form.has_manual} onChange={value => update('has_manual', value)} />
                  <CheckboxField id="has_spare_tire_jack" label="Estepe/Macaco" checked={form.has_spare_tire_jack} onChange={value => update('has_spare_tire_jack', value)} />
                  <CheckboxField id="has_inspection_report" label="Laudo cautelar aprovado" checked={form.has_inspection_report} onChange={value => update('has_inspection_report', value)} />
                </div>

                <TextAreaField id="inspection_notes" label="Observações de conservação / avarias pré-existentes" value={form.inspection_notes} onChange={value => update('inspection_notes', value)} error={fieldErrors.inspection_notes} rows={4} />
              </div>

              <div role="tabpanel" id="consignment-panel-2" aria-labelledby="consignment-tab-2" hidden={activeTab !== 2} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <TextField id="contract_start" label="Início da vigência" type="date" value={form.contract_start} onChange={handleContractStart} error={fieldErrors.contract_start} />
                  <TextField id="contract_end" label="Término da vigência" type="date" value={form.contract_end} onChange={value => update('contract_end', value)} error={fieldErrors.contract_end} hint="Prazo padrão de 30 dias" />
                  <SelectField id="renewal_mode" label="Renovação" value={form.renewal_mode} onChange={value => update('renewal_mode', value)} error={fieldErrors.renewal_mode} options={CONSIGNMENT_RENEWAL_MODES} />
                  <SelectField id="discount_auth_rule" label="Responsável por autorizar descontos" value={form.discount_auth_rule} onChange={value => update('discount_auth_rule', value)} error={fieldErrors.discount_auth_rule} options={DISCOUNT_AUTH_RULES} />
                  <TextField id="advertised_price" label="Preço de Venda Anunciado (R$)" type="number" min="0" step="0.01" value={form.advertised_price} onChange={value => update('advertised_price', value)} error={fieldErrors.advertised_price} placeholder="0,00" />
                  <TextField id="min_sale_price" label="Piso Mínimo de Negociação (R$)" type="number" min="0" step="0.01" value={form.min_sale_price} onChange={value => update('min_sale_price', value)} error={fieldErrors.min_sale_price} placeholder="0,00" />
                </div>

                <div className="space-y-3">
                  <p className="text-sm font-medium text-slate-300">Formas de pagamento aceitas</p>
                  {PAYMENT_METHOD_OPTIONS.map(option => (
                    <CheckboxField
                      key={option.id}
                      id={`accepted_payment_methods-${option.id}`}
                      label={option.label}
                      checked={(form.accepted_payment_methods || []).includes(option.id)}
                      onChange={() => togglePaymentMethod(option.id)}
                    />
                  ))}
                  <FieldError id="accepted_payment_methods-error" message={fieldErrors.accepted_payment_methods} />
                  {(form.accepted_payment_methods || []).includes('troca') && (
                    <SelectField id="trade_settlement_rule" label="Liquidação ao consignante com veículo na troca" value={form.trade_settlement_rule} onChange={value => update('trade_settlement_rule', value)} error={fieldErrors.trade_settlement_rule} options={TRADE_SETTLEMENT_RULES} />
                  )}
                </div>

                <div className="space-y-3">
                  <p className="text-sm font-medium text-slate-300">Tipo de remuneração</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" aria-pressed={form.remuneration_type === 'valor_liquido'} onClick={() => handleRemunerationType('valor_liquido')} className={`min-h-11 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${form.remuneration_type === 'valor_liquido' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>Valor Líquido Fixo (Overprice)</button>
                    <button type="button" aria-pressed={form.remuneration_type === 'percentual'} onClick={() => handleRemunerationType('percentual')} className={`min-h-11 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${form.remuneration_type === 'percentual' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>Percentual de Comissão (%)</button>
                  </div>
                  <FieldError id="remuneration_type-error" message={fieldErrors.remuneration_type} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {form.remuneration_type === 'valor_liquido' ? (
                      <TextField id="remuneration_value" label="Valor Líquido ao Consignante (R$)" type="number" min="0" step="0.01" value={form.remuneration_value} onChange={value => update('remuneration_value', value)} error={fieldErrors.remuneration_value} hint="mínimo R$ 5.000,00 e menor que o preço anunciado" />
                    ) : (
                      <>
                        <TextField id="remuneration_value" label="Percentual de Comissão (%)" type="number" min="0" step="0.1" value={form.remuneration_value} onChange={value => update('remuneration_value', value)} error={fieldErrors.remuneration_value} placeholder="0" />
                        <TextField id="min_remuneration" label="Comissão Mínima Garantida (R$)" type="number" min="0" step="0.01" value={form.min_remuneration} onChange={value => update('min_remuneration', value)} error={fieldErrors.min_remuneration} placeholder="0,00" />
                      </>
                    )}
                  </div>
                  {projection && (
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-300 space-y-1">
                      <p className="text-sm font-semibold text-slate-200">Projeção do repasse</p>
                      <p className="tabular-nums">Comissão da loja: {formatBrl(projection.storeCommission)}</p>
                      <p className="tabular-nums">Repasse projetado: {formatBrl(projection.ownerNetPayout)}</p>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <TextField id="daily_storage_fee" label="Diária de guarda (R$/dia)" type="number" min="0" step="0.01" value={form.daily_storage_fee} onChange={value => update('daily_storage_fee', value)} error={fieldErrors.daily_storage_fee} placeholder="0,00" />
                  <TextField id="storage_grace_days" label="Carência para retirada após vencimento/aviso (dias)" type="number" min="0" step="1" value={form.storage_grace_days} onChange={value => update('storage_grace_days', value)} error={fieldErrors.storage_grace_days} placeholder="5" />
                </div>
                <p className="text-xs text-slate-400">
                  A diária NÃO é cobrada durante a vigência ativa de exposição; incide somente após o término da vigência ou da solicitação de retirada, vencida a carência.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <TextField id="preparation_fee" label="Taxa de preparação/higienização (R$)" type="number" min="0" step="0.01" value={form.preparation_fee} onChange={value => update('preparation_fee', value)} error={fieldErrors.preparation_fee} placeholder="0,00" />
                  <TextField id="preparation_scope" label="Escopo do serviço" value={form.preparation_scope} onChange={value => update('preparation_scope', value)} error={fieldErrors.preparation_scope} placeholder="Serviços incluídos na taxa" />
                </div>
                <SelectField id="preparation_charge_rule" label="Regra de cobrança da taxa de preparação" value={form.preparation_charge_rule} onChange={value => update('preparation_charge_rule', value)} error={fieldErrors.preparation_charge_rule} options={PREPARATION_CHARGE_RULES} />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <TextField id="payout_deadline_days" label="Prazo de repasse (dias úteis)" type="number" min="0" step="1" value={form.payout_deadline_days} onChange={value => update('payout_deadline_days', value)} error={fieldErrors.payout_deadline_days} placeholder="5" />
                  <TextField id="payout_trigger_milestone" label="Marco inicial do repasse" value={form.payout_trigger_milestone} onChange={value => update('payout_trigger_milestone', value)} error={fieldErrors.payout_trigger_milestone} placeholder="Marco inicial do prazo" />
                  <TextField id="payout_late_penalty_pct" label="Multa por atraso (%)" type="number" min="0" step="0.01" value={form.payout_late_penalty_pct} onChange={value => update('payout_late_penalty_pct', value)} error={fieldErrors.payout_late_penalty_pct} placeholder="2" />
                  <TextField id="payout_late_interest_pct" label="Juros de mora ao mês (%)" type="number" min="0" step="0.01" value={form.payout_late_interest_pct} onChange={value => update('payout_late_interest_pct', value)} error={fieldErrors.payout_late_interest_pct} hint="pro rata" placeholder="1" />
                  <TextField id="advanced_expenses" label="Despesas adiantadas (R$)" type="number" min="0" step="0.01" value={form.advanced_expenses} onChange={value => update('advanced_expenses', value)} error={fieldErrors.advanced_expenses} placeholder="0,00" />
                </div>
                <p className="text-xs text-slate-400">
                  Repasse obrigatoriamente à vista; vedado o parcelamento unilateral pela loja, salvo acordo escrito.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <TextField id="bank_name" label="Banco" value={form.bank_name} onChange={value => update('bank_name', value)} error={fieldErrors.bank_name} placeholder="Banco e código" />
                  <TextField id="bank_branch" label="Agência" value={form.bank_branch} onChange={value => update('bank_branch', value)} error={fieldErrors.bank_branch} placeholder="0000-0" />
                  <TextField id="bank_account" label="Conta" value={form.bank_account} onChange={value => update('bank_account', value)} error={fieldErrors.bank_account} placeholder="00000-0" />
                  <SelectField id="bank_account_type" label="Tipo de conta" value={form.bank_account_type} onChange={value => update('bank_account_type', value)} error={fieldErrors.bank_account_type} options={[{ id: 'corrente', label: 'Corrente' }, { id: 'poupanca', label: 'Poupança' }]} />
                  <TextField id="pix_key" label="Chave PIX" value={form.pix_key} onChange={value => update('pix_key', value)} error={fieldErrors.pix_key} placeholder="CPF, e-mail, telefone ou chave aleatória" />
                  <TextField id="bank_holder_document" label="CPF/CNPJ do titular da conta" value={form.bank_holder_document} onChange={value => update('bank_holder_document', value)} error={fieldErrors.bank_holder_document} mask={maskCpfOrCnpjInput} inputMode="numeric" hint="Deve ser idêntico ao documento do consignante (antifraude)" placeholder="000.000.000-00" />
                </div>
              </div>

              <div role="tabpanel" id="consignment-panel-3" aria-labelledby="consignment-tab-3" hidden={activeTab !== 3} className="space-y-5">
                <CheckboxField id="ownership_eviction_declared" label="Declaro ser legítimo proprietário do veículo e responder pela evicção e origem lícita" checked={form.ownership_eviction_declared} onChange={value => update('ownership_eviction_declared', value)} error={fieldErrors.ownership_eviction_declared} />

                <RadioGroup id="encumbrance_status" label="Situação do veículo" value={form.encumbrance_status} onChange={value => update('encumbrance_status', value)} error={fieldErrors.encumbrance_status} options={[{ id: 'livre', label: 'Livre e desembaraçado' }, { id: 'alienado', label: 'Alienado / Com gravame' }]} />

                {form.encumbrance_status === 'alienado' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <TextField id="encumbrance_bank" label="Instituição financeira" value={form.encumbrance_bank} onChange={value => update('encumbrance_bank', value)} error={fieldErrors.encumbrance_bank} placeholder="Banco detentor do gravame" />
                    <TextField id="encumbrance_balance" label="Saldo de quitação (R$)" type="number" min="0" step="0.01" value={form.encumbrance_balance} onChange={value => update('encumbrance_balance', value)} error={fieldErrors.encumbrance_balance} placeholder="0,00" />
                  </div>
                )}

                <p className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-300">
                  IPVA, multas e licenciamento anteriores à venda são de responsabilidade do consignante, podendo ser abatidos do repasse; os posteriores à venda cabem ao comprador/loja.
                </p>

                <TextAreaField id="custody_insurance_coverage" label="Seguro / guarda" value={form.custody_insurance_coverage} onChange={value => update('custody_insurance_coverage', value)} error={fieldErrors.custody_insurance_coverage} rows={3} />
                <TextAreaField id="test_drive_rule" label="Regra de test-drive" value={form.test_drive_rule} onChange={value => update('test_drive_rule', value)} error={fieldErrors.test_drive_rule} rows={3} />

                <p className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-300">
                  A loja responde por multas e infrações ocorridas durante o período de guarda do veículo.
                </p>

                <p className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-xs text-slate-300">
                  Documentação exigida: CRV/CRLV-e atualizado, procuração específica ou ATPV-e.
                </p>

                <TextField id="detran_notice_days" label="Prazo para comunicação de venda ao Detran (dias)" type="number" min="1" step="1" value={form.detran_notice_days} onChange={value => update('detran_notice_days', value)} error={fieldErrors.detran_notice_days} placeholder="30" />
              </div>

              <div role="tabpanel" id="consignment-panel-4" aria-labelledby="consignment-tab-4" hidden={activeTab !== 4} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <TextField id="early_withdrawal_notice_hours" label="Aviso prévio para retirada antecipada (horas)" type="number" min="12" step="1" value={form.early_withdrawal_notice_hours} onChange={value => update('early_withdrawal_notice_hours', value)} error={fieldErrors.early_withdrawal_notice_hours} placeholder="72" />
                </div>
                <p className="text-xs text-slate-400">
                  Na retirada antecipada, o consignante reembolsa à loja somente as despesas comprovadas já realizadas, conforme a regra de cobrança da taxa de preparação.
                </p>

                <RadioGroup id="end_of_term_option" label="Opção ao fim da vigência" value={form.end_of_term_option} onChange={value => update('end_of_term_option', value)} error={fieldErrors.end_of_term_option} options={END_OF_TERM_OPTIONS} />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <TextField id="witness1_name" label="Testemunha 1 — nome" value={form.witness1_name} onChange={value => update('witness1_name', value)} error={fieldErrors.witness1_name} placeholder="Nome completo" />
                  <TextField id="witness1_cpf" label="Testemunha 1 — CPF" value={form.witness1_cpf} onChange={value => update('witness1_cpf', value)} error={fieldErrors.witness1_cpf} mask={maskCpfInput} inputMode="numeric" placeholder="000.000.000-00" />
                  <TextField id="witness2_name" label="Testemunha 2 — nome" value={form.witness2_name} onChange={value => update('witness2_name', value)} error={fieldErrors.witness2_name} placeholder="Nome completo" />
                  <TextField id="witness2_cpf" label="Testemunha 2 — CPF" value={form.witness2_cpf} onChange={value => update('witness2_cpf', value)} error={fieldErrors.witness2_cpf} mask={maskCpfInput} inputMode="numeric" placeholder="000.000.000-00" />
                </div>
              </div>

              <div className="pt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800">
                <div className="flex flex-wrap gap-3">
                  <button type="button" onClick={() => setActiveTab(previous => Math.max(0, previous - 1))} disabled={activeTab === 0} className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-semibold rounded-xl transition-colors disabled:opacity-50">Anterior</button>
                  <button type="button" onClick={() => setActiveTab(previous => Math.min(TAB_LABELS.length - 1, previous + 1))} disabled={activeTab === TAB_LABELS.length - 1} className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-semibold rounded-xl transition-colors disabled:opacity-50">Próxima</button>
                </div>
                <div className="flex flex-wrap justify-end gap-3">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-semibold rounded-xl transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-sm font-semibold rounded-xl transition-colors"
                  >
                    {saving ? 'Registrando...' : 'Registrar Consignação'}
                  </button>
                </div>
              </div>
            </form>
        </ConsignmentDialog>
      )}</MerchantModalTransition>
    </div>
  );
}

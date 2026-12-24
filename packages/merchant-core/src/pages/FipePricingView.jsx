import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Link2, Settings2, Tags } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTier } from '../context/TierContext';
import { canAccessMerchantRoute } from '../utils/merchantAccess';
import { formatRealInput, parseRealInput } from '../utils/realInput';
import {
  ADJUSTMENT_GROUPS, AUCTION_ALERT, EVALUATION_MODES, applyAdjustments, buildClientProposal,
  clientProposalText, emptyEvaluation, evaluateFipeProposal, formatBrl, toNumber
} from '../utils/fipeEvaluation';
import { deleteEvaluation, expireEvaluations, filterEvaluations, saveEvaluation, updateEvaluationStatus } from '../utils/fipeHistory';
import { buildFipeProposalPdfBlob } from '../utils/pdfReport';
import { buildExportFilename, resolveStoreDisplayName } from '../utils/exportNaming';
import { resolveThemeVariant } from '../utils/storeCapabilities';
import { downloadBlob } from '../utils/storyArt.js';
import { getDaysInStock } from '../utils/vehicles';
import { useFormDraft } from '../hooks/useFormDraft';
import { FormDraftBanner } from '../components/common/FormDraftBanner';
import { PortalModal } from '../components/common/PortalModal';
import { fipeProvider } from '../services/fipeProvider';
import { FipeProposalCard } from '../components/fipe/FipeProposalCard';
import { FipeHistoryTable } from '../components/fipe/FipeHistoryTable';
import { card, field, hint as hintCls, label as labelCls, primary, secondary, sectionTitle, subCard } from '../components/fipe/fipeTheme';

const readJson = key => {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
};

const PAYMENT_OPTIONS = [
  'À vista (PIX / TED)',
  'Entrada + Financiamento bancário',
  'Veículo na troca + Saldo à vista',
  'Carta de crédito / Consórcio',
  'A combinar na loja'
];

function MoneyField({ label, value, onChange, required, hint, ariaLabel }) {
  return <label className={labelCls}>{label}{required ? ' *' : ''}
    <input inputMode="decimal" aria-label={ariaLabel || label} className={field} placeholder="R$ 0,00" value={value}
      onChange={event => { const formatted = formatRealInput(event.target.value); if (formatted !== null) onChange(formatted); }} />
    {hint && <span className={hintCls}>{hint}</span>}
  </label>;
}

function PercentField({ label, value, onChange, hint, ariaLabel }) {
  return <label className={labelCls}>{label}
    <input inputMode="decimal" aria-label={ariaLabel || label} className={field} placeholder="0,00" value={value}
      onChange={event => onChange(event.target.value.replace(/[^\d.,]/g, '').slice(0, 7))} />
    {hint && <span className={hintCls}>{hint}</span>}
  </label>;
}

function TextField({ label, value, onChange, placeholder, list, ariaLabel }) {
  return <label className={labelCls}>{label}
    <input aria-label={ariaLabel || label} className={field} placeholder={placeholder} value={value} list={list} onChange={event => onChange(event.target.value)} />
  </label>;
}

export function FipePricingView({ storeKey = 'autoelite', vehicles = [], dealership = {}, onNavigateTo }) {
  const { role, hasRole } = useAuth();
  const { tier } = useTier();
  const canViewInternal = hasRole(['gerente']);
  const canCompareMarket = canAccessMerchantRoute('market_pricing', tier, role);
  const storeName = resolveStoreDisplayName(dealership, storeKey);
  const themeVariant = resolveThemeVariant(storeKey);

  const [baseline] = useState(emptyEvaluation);
  const [evaluation, setEvaluation] = useState(emptyEvaluation);
  const [view, setView] = useState(() => (canViewInternal ? 'interna' : 'cliente'));
  const [detail, setDetail] = useState('rapido');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [records, setRecords] = useState(() => expireEvaluations(storeKey));
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [showParams, setShowParams] = useState(false);

  const draft = useFormDraft({
    storeKey,
    formId: 'fipe_evaluation',
    recordId: editingId || 'novo',
    value: evaluation,
    baseline,
    onRestore: restored => setEvaluation({ ...emptyEvaluation(), ...restored, vehicle: { ...emptyEvaluation().vehicle, ...(restored.vehicle || {}) }, owner: { ...emptyEvaluation().owner, ...(restored.owner || {}) }, costs: { ...emptyEvaluation().costs, ...(restored.costs || {}) } })
  });

  useEffect(() => {
    if (!canViewInternal && view === 'interna') setView('cliente');
  }, [canViewInternal, view]);

  const provider = fipeProvider.describe();
  const activeModeMeta = EVALUATION_MODES.find(item => item.id === evaluation.mode) || EVALUATION_MODES[0];

  const storeParams = useMemo(() => {
    const dre = readJson(`dre_params_${storeKey}`) || {};
    const market = readJson(`market_pricing_params_${storeKey}`) || {};
    const policy = dre.commissionPolicy || {};
    return {
      commissionPercent: policy.model === 'percentual_venda' ? String(policy.ratePercent ?? '') : '',
      taxPercent: String(dre.taxRates?.salesTaxPercent ?? ''),
      capitalMonthlyRatePercent: String(market.monthlyCapitalRatePercent ?? ''),
      desiredMarginPercent: String(market.desiredMarginPercent ?? ''),
      closingDiscountPercent: String(market.averageClosingDiscountPercent ?? ''),
      adjustmentImpacts: market.adjustmentImpacts || {}
    };
  }, [storeKey, showParams]);

  const catalog = useMemo(() => (vehicles || []).map(vehicle => {
    const brand = String(vehicle.marca || vehicle.brand || (vehicle.nome || vehicle.title || '').split(' ')[0] || '').trim();
    const full = String(vehicle.nome || vehicle.title || '').trim();
    const model = full.toLowerCase().startsWith(brand.toLowerCase()) ? full.slice(brand.length).trim() : full;
    return {
      id: vehicle.id,
      brand,
      model,
      version: String(vehicle.versao || vehicle.version || '').trim(),
      year: String(vehicle.ano || vehicle.year || '').trim(),
      plate: String(vehicle.plate || vehicle.placa || '').trim(),
      km: String(vehicle.km ?? '').trim(),
      price: Number(vehicle.price ?? vehicle.preco) || 0,
      fipe: Number(vehicle.fipe_reference_price ?? vehicle.fipeReferencia) || 0,
      days: getDaysInStock(vehicle)
    };
  }).filter(item => item.brand && item.model), [vehicles]);
  const brands = useMemo(() => [...new Set(catalog.map(item => item.brand))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [catalog]);
  const models = useMemo(() => [...new Set(catalog.filter(item => item.brand.toLowerCase() === evaluation.vehicle.brand.toLowerCase()).map(item => item.model))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [catalog, evaluation.vehicle.brand]);

  const patch = (group, key, value) => {
    setSaved('');
    setEvaluation(current => group
      ? { ...current, [group]: { ...current[group], [key]: value } }
      : { ...current, [key]: value });
  };

  const handleModeChange = nextMode => {
    setSaved('');
    setEvaluation(current => {
      const next = { ...current, mode: nextMode };
      if (nextMode === 'consignacao' && !next.consignmentFeePct) {
        next.consignmentFeePct = current.targetMarginPct || storeParams.desiredMarginPercent || '8';
      }
      if (nextMode === 'estoque' && !next.giroDiscountPct) {
        next.giroDiscountPct = storeParams.closingDiscountPercent || '4';
      }
      return next;
    });
  };

  const selectStockVehicle = vehicleId => {
    const selected = (vehicles || []).find(v => String(v.id) === String(vehicleId));
    patch(null, 'stockVehicleId', vehicleId);
    if (!selected) return;
    const brand = String(selected.marca || selected.brand || (selected.nome || selected.title || '').split(' ')[0] || '').trim();
    const full = String(selected.nome || selected.title || '').trim();
    const model = full.toLowerCase().startsWith(brand.toLowerCase()) ? full.slice(brand.length).trim() : full;
    const years = String(selected.ano || selected.year || '').split('/');
    const price = Number(selected.price ?? selected.preco) || 0;
    const fipe = Number(selected.fipe_reference_price ?? selected.fipeReferencia) || price;
    const days = getDaysInStock(selected);
    setEvaluation(current => ({
      ...current,
      stockVehicleId: String(selected.id),
      fipePrice: fipe > 0 ? formatRealInput(String(Math.round(fipe * 100))) : current.fipePrice,
      salePrice: price > 0 ? formatRealInput(String(Math.round(price * 100))) : current.salePrice,
      vehicle: {
        ...current.vehicle,
        brand: brand || current.vehicle.brand,
        model: model || current.vehicle.model,
        version: String(selected.version || selected.versao || current.vehicle.version || ''),
        yearManufacture: years[0] || current.vehicle.yearManufacture,
        yearModel: years[1] || years[0] || current.vehicle.yearModel,
        plate: String(selected.plate || selected.placa || current.vehicle.plate || ''),
        km: String(selected.km ?? current.vehicle.km ?? '')
      },
      costs: {
        ...current.costs,
        expectedDaysInStock: days !== null ? String(days) : current.costs.expectedDaysInStock
      }
    }));
  };

  const salePriceValue = evaluation.salePrice === '' ? evaluation.fipePrice : evaluation.salePrice;
  const adjusted = useMemo(() => applyAdjustments(parseRealInput(evaluation.fipePrice) ?? 0, evaluation.adjustments, storeParams.adjustmentImpacts), [evaluation.fipePrice, evaluation.adjustments, storeParams.adjustmentImpacts]);

  const result = useMemo(() => {
    try {
      setError('');
      if (!evaluation.fipePrice) return null;
      return evaluateFipeProposal({
        mode: evaluation.mode,
        fipePrice: parseRealInput(evaluation.fipePrice),
        salePrice: parseRealInput(salePriceValue),
        targetMarginPct: evaluation.targetMarginPct || (evaluation.mode === 'consignacao' ? (evaluation.consignmentFeePct || '8') : evaluation.mode === 'estoque' ? '8' : ''),
        minMarginPct: evaluation.minMarginPct,
        negotiationSlackPct: evaluation.negotiationSlackPct,
        askingPrice: evaluation.askingPrice,
        consignmentFeePct: evaluation.consignmentFeePct,
        consignmentFloor: evaluation.consignmentFloor,
        investedCost: evaluation.investedCost,
        giroDiscountPct: evaluation.giroDiscountPct,
        debts: parseRealInput(evaluation.debts) ?? 0,
        costs: {
          ...evaluation.costs,
          preparation: parseRealInput(evaluation.costs.preparation) ?? 0,
          documentation: parseRealInput(evaluation.costs.documentation) ?? 0,
          warrantyMarketing: parseRealInput(evaluation.costs.warrantyMarketing) ?? 0,
          otherCosts: parseRealInput(evaluation.costs.otherCosts) ?? 0
        }
      });
    } catch (failure) {
      setError(failure.message);
      return null;
    }
  }, [evaluation, salePriceValue]);

  const proposal = useMemo(() => {
    if (!result) return null;
    return buildClientProposal(evaluation, result, { storeName });
  }, [result, evaluation, storeName]);

  const refresh = () => setRecords(expireEvaluations(storeKey));

  const handleSave = () => {
    if (!result || !proposal) return;
    const record = {
      id: editingId || `fipe-${Date.now()}`,
      createdAt: new Date().toISOString(),
      expiresAt: proposal.expiresAt,
      status: editingId ? (records.find(item => item.id === editingId)?.status || 'apresentada') : 'apresentada',
      mode: evaluation.mode,
      vehicle: proposal.vehicle,
      owner: evaluation.owner,
      appraiser: evaluation.owner.appraiser,
      fipePrice: result.fipePrice,
      maxPurchasePrice: result.maxPurchasePrice,
      netProposal: result.netProposal,
      evaluation,
      result
    };
    saveEvaluation(storeKey, record);
    setEditingId(record.id);
    draft.clearDraft();
    refresh();
    setSaved(`Avaliação salva no histórico (${record.vehicle.description || 'veículo'}).`);
  };

  const handleCopy = async () => {
    if (!proposal) return;
    const text = clientProposalText(proposal);
    try {
      await navigator.clipboard.writeText(text);
      setSaved('Proposta do cliente copiada para a área de transferência.');
    } catch {
      setSaved('Não foi possível copiar automaticamente. Selecione o texto da Visão Cliente.');
    }
  };

  const handlePdf = () => {
    if (!proposal) return;
    try {
      const blob = buildFipeProposalPdfBlob({ proposal, storeName, themeVariant });
      const filename = buildExportFilename({ dealership, storeKey, docType: 'proposta-fipe', ext: 'pdf' });
      downloadBlob(blob, filename);
      setSaved(`PDF da proposta do cliente gerado (${filename}).`);
    } catch (failure) {
      setSaved(failure.message || 'Não foi possível gerar o PDF da proposta.');
    }
  };

  const handleConvert = () => {
    if (!result) return;
    handleSave();
    const target = evaluation.mode === 'consignacao' ? 'consignments' : 'inventory';
    if (typeof onNavigateTo === 'function') onNavigateTo(target);
    setSaved(`Avaliação convertida: abrindo ${target === 'consignments' ? 'Contrato de Consignação' : 'Estoque'} com os dados preenchidos.`);
  };

  const handleCompare = () => {
    if (!result || !canCompareMarket) return;
    try {
      localStorage.setItem(`market_pricing_handoff_${storeKey}`, JSON.stringify({
        brand: evaluation.vehicle.brand,
        model: evaluation.vehicle.model,
        version: evaluation.vehicle.version,
        year: evaluation.vehicle.yearModel || evaluation.vehicle.yearManufacture,
        km: evaluation.vehicle.km,
        fipePrice: evaluation.fipePrice,
        fipeMonth: evaluation.fipeMonth,
        preparation: evaluation.costs.preparation,
        documentation: evaluation.costs.documentation,
        expectedDaysInStock: evaluation.costs.expectedDaysInStock,
        capitalMonthlyRatePercent: evaluation.costs.capitalMonthlyRatePercent,
        desiredMarginPercent: evaluation.targetMarginPct
      }));
    } catch { /* handoff é opcional */ }
    if (typeof onNavigateTo === 'function') onNavigateTo('market_pricing');
  };

  const applyStoreParams = () => {
    setEvaluation(current => ({
      ...current,
      targetMarginPct: current.targetMarginPct || storeParams.desiredMarginPercent,
      costs: {
        ...current.costs,
        sellerCommissionValue: current.costs.sellerCommissionValue || storeParams.commissionPercent,
        taxesPercent: current.costs.taxesPercent || storeParams.taxPercent,
        capitalMonthlyRatePercent: current.costs.capitalMonthlyRatePercent || storeParams.capitalMonthlyRatePercent
      }
    }));
    setShowParams(false);
    setSaved('Parâmetros da loja aplicados aos custos desta avaliação.');
  };

  const reopen = record => {
    setEvaluation({ ...emptyEvaluation(), ...record.evaluation });
    setEditingId(record.id);
    if (canViewInternal) setView('interna');
    setSaved(`Avaliação ${record.code} reaberta para edição.`);
  };

  const openClientProposal = record => {
    setEvaluation({ ...emptyEvaluation(), ...record.evaluation });
    setEditingId(record.id);
    setView('cliente');
    setSaved(`Proposta do cliente da avaliação ${record.code}.`);
  };

  const removeRecord = record => {
    deleteEvaluation(storeKey, record.id);
    if (editingId === record.id) setEditingId(null);
    refresh();
    setSaved(`Avaliação ${record.code} excluída do histórico.`);
  };

  const convertRecord = record => {
    updateEvaluationStatus(storeKey, record.id, 'convertida');
    refresh();
    if (typeof onNavigateTo === 'function') onNavigateTo(record.mode === 'consignacao' ? 'consignments' : 'inventory');
  };

  const visibleRecords = filterEvaluations(records, { search, status: statusFilter });
  const auctionAlert = evaluation.adjustments?.alerts === 'leilao' || evaluation.adjustments?.alerts === 'sinistro';

  return <div className="space-y-6 animate-fadeIn" data-fipe-evaluation>
    <div className="border-b border-[#e8d5a8] pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-[#3f2d10] sm:text-2xl"><Tags aria-hidden="true" className="h-6 w-6 text-[#7a4a12]" />Avaliação &amp; Proposta FIPE</h1>
        <span data-fipe-mode-badge className="rounded-full border border-[#d8bd85] bg-[#fdf3df] px-2.5 py-0.5 text-xs font-semibold text-[#6b4310]">
          {activeModeMeta.badge}
        </span>
      </div>
      <p className="mt-1 text-sm text-[#7a5a2e]" data-fipe-mode-guidance>{activeModeMeta.guidance}</p>

      <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-end" data-fipe-toolbar>
        <label className="block text-xs font-semibold uppercase tracking-wide text-[#8a6a3a] sm:w-64">Modo
          <select aria-label="Modo de avaliação" value={evaluation.mode} onChange={event => handleModeChange(event.target.value)} className={`${field} mt-1 w-full`}>
            {EVALUATION_MODES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        {canCompareMarket && (
          <button type="button" onClick={handleCompare} className={`${secondary} shrink-0`}><Link2 className="h-4 w-4" />Comparar no Precificador de Mercado</button>
        )}
        <button type="button" onClick={() => setShowParams(true)} className={`${secondary} shrink-0`}><Settings2 className="h-4 w-4" />Parâmetros da Loja</button>
      </div>
    </div>

    <FormDraftBanner
      hasDraft={draft.hasDraft}
      quotaWarning={draft.quotaWarning}
      onDiscard={() => draft.discardDraft(() => { setEvaluation(emptyEvaluation()); setEditingId(null); setSaved('Rascunho descartado.'); })}
    />

    <div className="grid gap-6 lg:grid-cols-2">
      <section className={`${card} space-y-5`}>
        <h2 className={sectionTitle}>Veículo e custos</h2>

        {evaluation.mode === 'estoque' && (
          <div className={subCard} data-fipe-stock-picker>
            <label className={labelCls}>Selecionar veículo do estoque para reavaliar
              <select aria-label="Veículo do estoque para reavaliar" value={evaluation.stockVehicleId || ''} onChange={e => selectStockVehicle(e.target.value)} className={field}>
                <option value="">Preencher manualmente ou escolher do estoque…</option>
                {catalog.map(item => (
                  <option key={item.id} value={String(item.id)}>
                    {item.brand} {item.model} {item.year ? `· ${item.year}` : ''} {item.plate ? `(${item.plate})` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className={subCard}>
          <h3 className="text-sm font-bold text-[#4a3413]">A) Identificação do veículo e cliente</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <TextField label="Marca" ariaLabel="Marca" value={evaluation.vehicle.brand} onChange={value => patch('vehicle', 'brand', value)} list="fipe-brands" placeholder="Ex.: BMW" />
            <TextField label="Modelo" ariaLabel="Modelo" value={evaluation.vehicle.model} onChange={value => patch('vehicle', 'model', value)} list="fipe-models" placeholder="Ex.: M4 Competition" />
            <datalist id="fipe-brands">{brands.map(item => <option key={item} value={item} />)}</datalist>
            <datalist id="fipe-models">{models.map(item => <option key={item} value={item} />)}</datalist>
            <TextField label="Versão" ariaLabel="Versão" value={evaluation.vehicle.version} onChange={value => patch('vehicle', 'version', value)} />
            <TextField label="Cor" ariaLabel="Cor" value={evaluation.vehicle.color} onChange={value => patch('vehicle', 'color', value)} />
            <TextField label="Ano fabricação" ariaLabel="Ano fabricação" value={evaluation.vehicle.yearManufacture} onChange={value => patch('vehicle', 'yearManufacture', value)} placeholder="2024" />
            <TextField label="Ano modelo" ariaLabel="Ano modelo" value={evaluation.vehicle.yearModel} onChange={value => patch('vehicle', 'yearModel', value)} placeholder="2024" />
            <TextField label="Câmbio" ariaLabel="Câmbio" value={evaluation.vehicle.transmission} onChange={value => patch('vehicle', 'transmission', value)} placeholder="Automático" />
            <TextField label="Combustível" ariaLabel="Combustível" value={evaluation.vehicle.fuel} onChange={value => patch('vehicle', 'fuel', value)} placeholder="Gasolina" />
            <TextField label="Placa (opcional)" ariaLabel="Placa" value={evaluation.vehicle.plate} onChange={value => patch('vehicle', 'plate', value.toUpperCase())} />
            <TextField label="Quilometragem atual (km)" ariaLabel="Quilometragem atual" value={evaluation.vehicle.km} onChange={value => patch('vehicle', 'km', value.replace(/\D/g, ''))} placeholder="45.000" />
            <TextField label="Nome do proprietário / cliente" ariaLabel="Nome do proprietário" value={evaluation.owner.name} onChange={value => patch('owner', 'name', value)} />
            <TextField label="Telefone / WhatsApp" ariaLabel="Telefone do cliente" value={evaluation.owner.phone} onChange={value => patch('owner', 'phone', value)} />
            <TextField label="Avaliador / vendedor responsável" ariaLabel="Avaliador responsável" value={evaluation.owner.appraiser} onChange={value => patch('owner', 'appraiser', value)} />
            {evaluation.mode === 'captacao' && (
              <MoneyField label="Valor pedido pelo cliente (R$)" ariaLabel="Valor pedido pelo cliente" value={evaluation.askingPrice} onChange={value => patch(null, 'askingPrice', value)} hint="Opcional: compara com o teto da loja." />
            )}
          </div>
        </div>

        <div className={subCard}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#4a3413]">B) Referência FIPE e ajustes de venda</h3>
            <span className="rounded-full border border-[#d8bd85] bg-[#fdf3df] px-2 py-0.5 text-xs font-semibold text-[#6b4310]" data-fipe-provider>{provider.badge}</span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <MoneyField label="Valor FIPE informado (R$)" ariaLabel="Valor FIPE informado" required value={evaluation.fipePrice} onChange={value => patch(null, 'fipePrice', value)} />
            <TextField label="Mês de referência FIPE" ariaLabel="Mês de referência FIPE" value={evaluation.fipeMonth} onChange={value => patch(null, 'fipeMonth', value)} placeholder="MM/AAAA" />
            <TextField label="Código FIPE (opcional)" ariaLabel="Código FIPE" value={evaluation.fipeCode} onChange={value => patch(null, 'fipeCode', value)} />
            <MoneyField label="Preço sugerido de venda na loja (R$)" ariaLabel="Preço sugerido de venda" value={salePriceValue} onChange={value => patch(null, 'salePrice', value)} hint="Espelha a FIPE até você editar." />
          </div>
          <p className={hintCls}>Referência digitada manualmente: esta tela não consulta a FIPE automaticamente.</p>
          <div className="mt-3 space-y-2">
            {ADJUSTMENT_GROUPS.map(group => <fieldset key={group.id} className="rounded-xl border border-[#efe1c4] bg-[#fffdf7] p-3">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-[#8a6a3a]">{group.label}</legend>
              <div className="flex flex-wrap gap-3">
                {group.options.map(option => <label key={option.id} className="flex items-center gap-2 text-sm text-[#5b3a12]">
                  <input type="radio" name={`fipe-${group.id}`} checked={evaluation.adjustments?.[group.id] === option.id}
                    onChange={() => setEvaluation(current => ({ ...current, adjustments: { ...current.adjustments, [group.id]: option.id } }))} />
                  {option.label}
                  {storeParams.adjustmentImpacts?.[option.id] ? <span className="text-xs text-[#8a6a3a]">({storeParams.adjustmentImpacts[option.id]}%)</span> : null}
                </label>)}
                <button type="button" onClick={() => setEvaluation(current => ({ ...current, adjustments: { ...current.adjustments, [group.id]: '' } }))} className="text-xs font-semibold text-[#7a4a12] underline">Limpar</button>
              </div>
            </fieldset>)}
          </div>
          {adjusted.applied.length > 0 && <p className="mt-2 text-xs text-[#7a5a2e]">Ajustes aplicados: {adjusted.applied.map(item => `${item.impact > 0 ? '+' : ''}${item.impact}%`).join(' · ')} → referência ajustada {formatBrl(adjusted.price)}</p>}
          {auctionAlert && <p role="alert" className="mt-2 rounded-xl border border-[#b3261e] bg-[#fdeceb] px-3 py-2 text-xs font-semibold text-[#b3261e]">{AUCTION_ALERT}</p>}
          {evaluation.mode !== 'consignacao' && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <TextField label="Dias esperados em estoque" ariaLabel="Dias esperados em estoque" value={evaluation.costs.expectedDaysInStock} onChange={value => patch('costs', 'expectedDaysInStock', value.replace(/\D/g, ''))} placeholder="60" />
            </div>
          )}
        </div>

        <div className={subCard}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#4a3413]">C) Custos, condições comerciais e margens</h3>
            <div role="tablist" aria-label="Nível de detalhe dos custos" className="flex rounded-xl border border-[#d8bd85] bg-[#fdf3df] p-1">
              <button type="button" role="tab" aria-selected={detail === 'rapido'} onClick={() => setDetail('rapido')} className={`min-h-8 rounded-lg px-3 text-xs font-bold ${detail === 'rapido' ? 'bg-[#7a4a12] text-[#fff8ea]' : 'text-[#6b4310]'}`}>Modo Rápido</button>
              <button type="button" role="tab" aria-selected={detail === 'detalhado'} onClick={() => setDetail('detalhado')} className={`min-h-8 rounded-lg px-3 text-xs font-bold ${detail === 'detalhado' ? 'bg-[#7a4a12] text-[#fff8ea]' : 'text-[#6b4310]'}`}>Modo Detalhado</button>
            </div>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <MoneyField label="Preparação e reparos (R$)" ariaLabel="Preparação e reparos" value={evaluation.costs.preparation} onChange={value => patch('costs', 'preparation', value)} />
            <MoneyField label="Outros custos previstos (R$)" ariaLabel="Outros custos previstos" value={evaluation.costs.otherCosts} onChange={value => patch('costs', 'otherCosts', value)} hint="Laudo, despachante e pequenos serviços." />
            {evaluation.mode !== 'estoque' && (
              <MoneyField label="Débitos a descontar do dono (R$)" ariaLabel="Débitos a descontar do dono" value={evaluation.debts} onChange={value => patch(null, 'debts', value)} hint="IPVA, multas, licenciamento e financiamento." />
            )}
            {evaluation.mode === 'consignacao' && <>
              <PercentField label="Comissão / Taxa de consignação (%)" ariaLabel="Taxa de consignação" value={evaluation.consignmentFeePct} onChange={value => patch(null, 'consignmentFeePct', value)} />
              <MoneyField label="Piso líquido autorizado pelo dono (R$)" ariaLabel="Piso líquido autorizado pelo dono" value={evaluation.consignmentFloor} onChange={value => patch(null, 'consignmentFloor', value)} />
            </>}
            {evaluation.mode === 'estoque' && <>
              <MoneyField label="Custo investido no estoque (R$)" ariaLabel="Custo investido no estoque" value={evaluation.investedCost} onChange={value => patch(null, 'investedCost', value)} />
              <PercentField label="Desconto de giro sugerido (%)" ariaLabel="Desconto de giro sugerido" value={evaluation.giroDiscountPct} onChange={value => patch(null, 'giroDiscountPct', value)} />
            </>}
            {detail === 'detalhado' && <>
              <MoneyField label="Laudo cautelar e documentação (R$)" ariaLabel="Laudo cautelar e documentação" value={evaluation.costs.documentation} onChange={value => patch('costs', 'documentation', value)} />
              <PercentField label="Comissão do vendedor (%)" ariaLabel="Comissão do vendedor" value={evaluation.costs.sellerCommissionMode === 'percent' ? evaluation.costs.sellerCommissionValue : ''} onChange={value => { patch('costs', 'sellerCommissionMode', 'percent'); patch('costs', 'sellerCommissionValue', value); }} hint="Puxada da política do DRE & Comissionamento." />
              <MoneyField label="Garantia, anúncios e portais (R$)" ariaLabel="Garantia e anúncios" value={evaluation.costs.warrantyMarketing} onChange={value => patch('costs', 'warrantyMarketing', value)} />
              <PercentField label="Impostos estimados sobre a venda (%)" ariaLabel="Impostos estimados sobre a venda" value={evaluation.costs.taxesPercent} onChange={value => patch('costs', 'taxesPercent', value)} />
              {evaluation.mode !== 'consignacao' && (
                <PercentField label="Custo do capital parado (% ao mês)" ariaLabel="Custo do capital parado" value={evaluation.costs.capitalMonthlyRatePercent} onChange={value => patch('costs', 'capitalMonthlyRatePercent', value)} hint="Aplicado sobre o valor investido no veículo." />
              )}
            </>}
            <PercentField label="Margem alvo sobre a venda (%)" ariaLabel="Margem alvo sobre a venda" value={evaluation.targetMarginPct} onChange={value => patch(null, 'targetMarginPct', value)} hint="Percentual sobre o preço de venda." />
            {evaluation.mode === 'captacao' && <>
              <PercentField label="Margem mínima / piso (%)" ariaLabel="Margem mínima" value={evaluation.minMarginPct} onChange={value => patch(null, 'minMarginPct', value)} hint="Opcional: define o teto máximo absoluto." />
              <PercentField label="Folga de negociação para proposta inicial (%)" ariaLabel="Folga de negociação" value={evaluation.negotiationSlackPct} onChange={value => patch(null, 'negotiationSlackPct', value)} hint="Abre a conversa abaixo do valor alvo." />
            </>}
          </div>

          <div className="mt-4 grid gap-3 border-t border-[#efe1c4] pt-4 sm:grid-cols-2" data-fipe-commercial-terms>
            <label className={labelCls}>Condição de pagamento (para Visão Cliente)
              <select aria-label="Condição de pagamento" value={evaluation.paymentCondition} onChange={e => patch(null, 'paymentCondition', e.target.value)} className={field}>
                {PAYMENT_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
              </select>
            </label>
            <TextField label="Validade da proposta (dias)" ariaLabel="Validade da proposta" value={evaluation.validityDays} onChange={value => patch(null, 'validityDays', value.replace(/\D/g, ''))} placeholder="7" />
            <TextField label="Resumo de entrada / parcelas" ariaLabel="Resumo de entrada e parcelas" value={evaluation.installmentSummary} onChange={value => patch(null, 'installmentSummary', value)} placeholder="Ex.: Entrada R$ 30.000 + 48x" />
            <TextField label="Avaliação da troca (se houver)" ariaLabel="Avaliação da troca" value={evaluation.tradeInSummary} onChange={value => patch(null, 'tradeInSummary', value)} placeholder="Ex.: Civic 2020 avaliado em R$ 82.000" />
            <label className={`${labelCls} sm:col-span-2`}>Observações comerciais para o cliente
              <textarea rows={2} maxLength={400} aria-label="Observações comerciais para o cliente" value={evaluation.clientNotes} onChange={e => patch(null, 'clientNotes', e.target.value)} className={field} placeholder="Texto exibido na Visão Cliente, WhatsApp e PDF." />
            </label>
            {canViewInternal && (
              <label className={`${labelCls} sm:col-span-2`}>Comentários internos (restrito à gerência/proprietário)
                <textarea rows={2} maxLength={400} aria-label="Comentários internos da avaliação" value={evaluation.internalNotes} onChange={e => patch(null, 'internalNotes', e.target.value)} className={field} placeholder="Anotação interna de piso/risco — nunca aparece na Visão Cliente." />
              </label>
            )}
          </div>
        </div>
      </section>

      <div className="space-y-4">
        {error && <p role="alert" className="rounded-xl border border-[#b3261e] bg-[#fdeceb] px-4 py-3 text-sm font-semibold text-[#b3261e]">{error}</p>}
        <FipeProposalCard
          result={result}
          evaluation={evaluation}
          proposal={proposal}
          view={view}
          onViewChange={setView}
          canViewInternal={canViewInternal}
          onSave={handleSave}
          onCopy={handleCopy}
          onPdf={handlePdf}
          onConvert={handleConvert}
          saved={saved}
        />
      </div>
    </div>

    <FipeHistoryTable records={visibleRecords} search={search} onSearch={setSearch} status={statusFilter} onStatus={setStatusFilter}
      onReopen={reopen} onClientProposal={openClientProposal} onConvert={convertRecord} onDelete={removeRecord} />

    <p className="text-xs text-[#8a6a3a]">A DRE gerencial e esta proposta não substituem parecer contábil, auditoria nem apuração fiscal oficial. Regras fiscais e trabalhistas devem ser validadas pelo contador e pelo advogado da loja.</p>

    <PortalModal open={showParams} onClose={() => setShowParams(false)} ariaLabel="Parâmetros da Loja">
      <div className="flex items-start justify-between gap-4 border-b border-[#f0e2c4] p-5">
        <div><h2 className="text-lg font-bold text-[#4a3413]">Parâmetros da Loja</h2><p className="text-xs text-[#8a6a3a]">Lidos das abas DRE &amp; Comissionamento e Precificador de Mercado.</p></div>
        <button type="button" onClick={() => setShowParams(false)} aria-label="Fechar" className="rounded-lg p-2 text-[#6b4310] hover:bg-[#f7e7c6]">×</button>
      </div>
      <div className="space-y-2 p-5 text-sm" data-fipe-store-params>
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">Comissão vigente (DRE)</span><strong>{storeParams.commissionPercent ? `${storeParams.commissionPercent}%` : 'não configurada'}</strong></p>
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">Impostos sobre vendas (DRE)</span><strong>{storeParams.taxPercent ? `${storeParams.taxPercent}%` : 'não configurado'}</strong></p>
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">Capital parado ao mês</span><strong>{storeParams.capitalMonthlyRatePercent ? `${storeParams.capitalMonthlyRatePercent}%` : 'não configurado'}</strong></p>
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">Margem desejada padrão</span><strong>{storeParams.desiredMarginPercent ? `${storeParams.desiredMarginPercent}%` : 'não configurada'}</strong></p>
        <p className="flex justify-between gap-2"><span className="text-[#7a5a2e]">Desconto médio de fechamento</span><strong>{storeParams.closingDiscountPercent ? `${storeParams.closingDiscountPercent}%` : 'não configurado'}</strong></p>
      </div>
      <div className="flex justify-end gap-2 border-t border-[#f0e2c4] p-5">
        <button type="button" onClick={() => setShowParams(false)} className={secondary}>Cancelar</button>
        <button type="button" onClick={applyStoreParams} className={primary}><Calculator className="h-4 w-4" />Aplicar aos custos</button>
      </div>
    </PortalModal>
  </div>;
}

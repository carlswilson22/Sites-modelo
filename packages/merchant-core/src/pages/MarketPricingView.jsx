import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Plus, Trash2, Save, Car } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { parseRealInput } from '../utils/realInput';
import { useFormDraft } from '../hooks/useFormDraft';
import { FormDraftBanner } from '../components/common/FormDraftBanner';

const money = value => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const percentText = value => `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const field = 'mt-1 w-full rounded-xl border border-[#e2cfa4] bg-white px-3 py-2.5 text-sm text-[#4a3413] outline-none focus:border-[#a9702a] focus:ring-2 focus:ring-[#e8d5a8]';
const card = 'rounded-2xl border border-[#e8d5a8] bg-[#fffaf0] p-5';
const primary = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#7a4a12] px-4 text-sm font-bold text-[#fff8ea] transition hover:bg-[#5f3a0e] disabled:opacity-50';
const secondary = 'inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#d8bd85] bg-[#fdf3df] px-3 text-sm font-semibold text-[#6b4310] hover:bg-[#f7e7c6]';

const digits = value => String(value ?? '').replace(/\D/g, '');
const centsToNumber = value => (value === '' || value === null || value === undefined ? '' : Number(value) / 100);
const numberFromCents = value => (value === '' ? 0 : Number(value) / 100);
const percentValue = value => (value === '' ? 0 : Number(String(value).replace(',', '.')));

const emptyReference = () => ({ source: '', price: '', version: '', year: '', km: '', region: '', collectedAt: '', daysListed: '', link: '', includeManually: null });
const emptyVehicle = () => ({ brand: '', model: '', version: '', year: '', km: '', transmission: '', condition: '', region: '' });
const emptyParams = () => ({ desiredMarginPercent: '', averageClosingDiscountPercent: '', monthlyCapitalRatePercent: '', auctioneerCommissionPercent: '', icmsPercent: '', fipeAlertLimitPercent: '' });
const emptyCosts = () => ({ preparation: '', documentation: '', sellerCommissionMode: 'brl', sellerCommissionValue: '', warranty: '', marketing: '' });
const emptyPassage = () => ({ enabled: false, type: 'financeira', damageLevel: '', discountPercent: '' });
const emptyPurchase = () => ({ enabled: false, commissionPercent: '', icmsPercent: '', yardFee: '', freight: '', taxes: '', repairReserve: '', repairReserveMode: 'sum', extraDocumentation: '', contingencyMode: 'brl', contingencyValue: '', gainTaxPercent: '', fipeAlertLimitPercent: '' });

function MoneyField({ label, value, onChange, required }) {
  return <label className="block text-sm font-medium text-[#5b3a12]">{label}{required ? ' *' : ''}
    <input inputMode="numeric" className={field} placeholder="R$ 0,00" value={value === '' ? '' : money(Number(value) / 100)} onChange={event => onChange(digits(event.target.value).slice(0, 12))} />
  </label>;
}

function KmField({ label, value, onChange, required }) {
  return <label className="block text-sm font-medium text-[#5b3a12]">{label}{required ? ' *' : ''}
    <input inputMode="numeric" className={field} placeholder="0" value={value === '' ? '' : Number(value).toLocaleString('pt-BR')} onChange={event => onChange(digits(event.target.value).slice(0, 7))} />
  </label>;
}

function PercentField({ label, value, onChange, hint }) {
  return <label className="block text-sm font-medium text-[#5b3a12]">{label}
    <input inputMode="decimal" className={field} placeholder="0,00" value={value} onChange={event => onChange(event.target.value.replace(/[^\d.,]/g, '').slice(0, 7))} />
    {hint && <span className="mt-1 block text-xs font-normal text-[#8a6a3a]">{hint}</span>}
  </label>;
}

function TextField({ label, value, onChange, required, placeholder, type = 'text' }) {
  return <label className="block text-sm font-medium text-[#5b3a12]">{label}{required ? ' *' : ''}
    <input type={type} className={field} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} />
  </label>;
}

export function MarketPricingView({ storeKey = 'loja', vehicles = [] }) {
  const storageKey = `market_pricing_params_${storeKey}`;
  const [params, setParams] = useState(() => {
    try {
      const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(storageKey);
      return saved ? { ...emptyParams(), ...JSON.parse(saved) } : emptyParams();
    } catch { return emptyParams(); }
  });
  const [vehicle, setVehicle] = useState(emptyVehicle);
  const [fipePrice, setFipePrice] = useState('');
  const [fipeMonth, setFipeMonth] = useState('');
  const [askingPrice, setAskingPrice] = useState('');
  const [expectedDaysInStock, setExpectedDaysInStock] = useState('');
  const [saleBase, setSaleBase] = useState('median');
  const [costs, setCosts] = useState(emptyCosts);
  const [passage, setPassage] = useState(emptyPassage);
  const [purchase, setPurchase] = useState(emptyPurchase);
  const [references, setReferences] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const draftBaseline = useMemo(() => ({
    vehicle: emptyVehicle(),
    fipePrice: '',
    fipeMonth: '',
    askingPrice: '',
    expectedDaysInStock: '',
    saleBase: 'median',
    costs: emptyCosts(),
    passage: emptyPassage(),
    purchase: emptyPurchase(),
    references: []
  }), []);
  const draftState = useMemo(() => ({
    vehicle, fipePrice, fipeMonth, askingPrice, expectedDaysInStock, saleBase, costs, passage, purchase, references
  }), [vehicle, fipePrice, fipeMonth, askingPrice, expectedDaysInStock, saleBase, costs, passage, purchase, references]);

  const { hasDraft, quotaWarning, confirmDiscard } = useFormDraft({
    storeKey,
    formId: 'market_pricing',
    recordId: 'novo',
    value: draftState,
    baseline: draftBaseline,
    onRestore: restored => {
      if (restored.vehicle) setVehicle({ ...emptyVehicle(), ...restored.vehicle });
      if (restored.fipePrice !== undefined) setFipePrice(restored.fipePrice);
      if (restored.fipeMonth !== undefined) setFipeMonth(restored.fipeMonth);
      if (restored.askingPrice !== undefined) setAskingPrice(restored.askingPrice);
      if (restored.expectedDaysInStock !== undefined) setExpectedDaysInStock(restored.expectedDaysInStock);
      if (restored.saleBase) setSaleBase(restored.saleBase);
      if (restored.costs) setCosts({ ...emptyCosts(), ...restored.costs });
      if (restored.passage) setPassage({ ...emptyPassage(), ...restored.passage });
      if (restored.purchase) setPurchase({ ...emptyPurchase(), ...restored.purchase });
      if (Array.isArray(restored.references)) setReferences(restored.references);
    }
  });

  const discardMarketDraft = () => confirmDiscard(() => {
    setVehicle(emptyVehicle());
    setFipePrice('');
    setFipeMonth('');
    setAskingPrice('');
    setExpectedDaysInStock('');
    setSaleBase('median');
    setCosts(emptyCosts());
    setPassage(emptyPassage());
    setPurchase(emptyPurchase());
    setReferences([]);
    setResult(null);
  });

  useEffect(() => {
    const handoffKey = `market_pricing_handoff_${storeKey}`;
    let payload = null;
    try { payload = JSON.parse(localStorage.getItem(handoffKey) || 'null'); } catch { payload = null; }
    if (!payload) return;
    try { localStorage.removeItem(handoffKey); } catch { /* handoff é opcional */ }
    const toCents = value => {
      const parsed = parseRealInput(value);
      return parsed === null ? '' : String(Math.round(parsed * 100));
    };
    setVehicle(current => ({ ...current, brand: payload.brand || current.brand, model: payload.model || current.model, version: payload.version || current.version, year: payload.year || current.year, km: digits(payload.km) }));
    if (payload.fipePrice) setFipePrice(toCents(payload.fipePrice));
    if (payload.fipeMonth) setFipeMonth(payload.fipeMonth);
    if (payload.expectedDaysInStock) setExpectedDaysInStock(String(payload.expectedDaysInStock));
    setCosts(current => ({ ...current, preparation: toCents(payload.preparation) || current.preparation, documentation: toCents(payload.documentation) || current.documentation }));
    setParams(current => ({ ...current, desiredMarginPercent: payload.desiredMarginPercent || current.desiredMarginPercent, monthlyCapitalRatePercent: payload.capitalMonthlyRatePercent || current.capitalMonthlyRatePercent }));
    setNotice('Dados importados da Avaliação & Proposta FIPE.');
  }, [storeKey]);

  const soldDaysSuggestion = useMemo(() => {
    const values = (vehicles || [])
      .map(item => Number(item?.days_in_stock ?? item?.daysInStock))
      .filter(value => Number.isFinite(value) && value > 0);
    if (!values.length) return null;
    return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  }, [vehicles]);

  const reset = () => { setResult(null); setError(''); setNotice(''); };
  const updateParam = (key, value) => { reset(); setParams(previous => ({ ...previous, [key]: value })); };
  const updateCost = (key, value) => { reset(); setCosts(previous => ({ ...previous, [key]: value })); };
  const updateVehicle = (key, value) => { reset(); setVehicle(previous => ({ ...previous, [key]: value })); };
  const updateReference = (index, key, value) => { reset(); setReferences(previous => previous.map((item, position) => position === index ? { ...item, [key]: value } : item)); };

  const importVehicle = event => {
    const selected = (vehicles || []).find(item => String(item?.id) === event.target.value);
    if (!selected) return;
    reset();
    setVehicle({
      brand: selected.brand || selected.marca || '',
      model: selected.model || selected.title || selected.nome || '',
      version: selected.version || '',
      year: String(selected.year || selected.ano || ''),
      km: digits(selected.km),
      transmission: selected.transmission || selected.cambio || '',
      condition: selected.condition || selected.conservacao || '',
      region: selected.region || selected.city || ''
    });
  };

  const saveParams = () => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(params));
      setNotice('Parâmetros salvos para esta loja.');
    } catch { setError('Não foi possível salvar os parâmetros nesta loja.'); }
  };

  const buildPayload = (referenceList = references) => ({
    vehicle: { ...vehicle, km: vehicle.km === '' ? '' : Number(vehicle.km) },
    fipePrice: centsToNumber(fipePrice),
    fipeMonth,
    askingPrice: centsToNumber(askingPrice),
    expectedDaysInStock: expectedDaysInStock === '' ? 0 : Number(expectedDaysInStock),
    saleBase,
    params: {
      desiredMarginPercent: params.desiredMarginPercent,
      averageClosingDiscountPercent: params.averageClosingDiscountPercent,
      monthlyCapitalRatePercent: params.monthlyCapitalRatePercent,
      auctioneerCommissionPercent: params.auctioneerCommissionPercent,
      icmsPercent: params.icmsPercent,
      fipeAlertLimitPercent: params.fipeAlertLimitPercent
    },
    costs: {
      preparation: numberFromCents(costs.preparation),
      documentation: numberFromCents(costs.documentation),
      sellerCommissionMode: costs.sellerCommissionMode,
      sellerCommissionValue: costs.sellerCommissionMode === 'percent' ? percentValue(costs.sellerCommissionValue) : numberFromCents(costs.sellerCommissionValue),
      warranty: numberFromCents(costs.warranty),
      marketing: numberFromCents(costs.marketing),
      capitalBase: costs.capitalBase ? numberFromCents(costs.capitalBase) : 0
    },
    auctionPassage: { ...passage, discountPercent: passage.enabled ? passage.discountPercent : '' },
    auctionPurchase: {
      ...purchase,
      commissionPercent: purchase.commissionPercent === '' ? '' : percentValue(purchase.commissionPercent),
      icmsPercent: purchase.icmsPercent === '' ? '' : percentValue(purchase.icmsPercent),
      yardFee: numberFromCents(purchase.yardFee),
      freight: numberFromCents(purchase.freight),
      taxes: numberFromCents(purchase.taxes),
      repairReserve: numberFromCents(purchase.repairReserve),
      extraDocumentation: numberFromCents(purchase.extraDocumentation),
      contingencyValue: purchase.contingencyMode === 'percent' ? percentValue(purchase.contingencyValue) : numberFromCents(purchase.contingencyValue),
      gainTaxPercent: percentValue(purchase.gainTaxPercent),
      fipeAlertLimitPercent: purchase.fipeAlertLimitPercent === '' ? '' : percentValue(purchase.fipeAlertLimitPercent)
    },
    references: referenceList.map(item => ({
      source: item.source,
      price: centsToNumber(item.price),
      version: item.version,
      year: item.year,
      km: item.km === '' ? '' : Number(item.km),
      region: item.region,
      collectedAt: item.collectedAt,
      daysListed: item.daysListed === '' ? '' : Number(item.daysListed),
      link: item.link,
      includeManually: item.includeManually
    }))
  });

  const runCalculate = async payload => {
    setLoading(true); setError(''); setNotice('');
    try {
      setResult(await apiClient.calculateMarketPricing(payload));
    } catch (failure) {
      setResult(null);
      setError(failure?.message || 'Não foi possível calcular.');
    } finally { setLoading(false); }
  };

  const calculate = event => { event.preventDefault(); return runCalculate(buildPayload()); };

  const setReferenceInclusion = (index, includeManually) => {
    const next = references.map((item, position) => position === index ? { ...item, includeManually } : item);
    setReferences(next);
    if (result) runCalculate(buildPayload(next));
  };

  const row = (name, value) => <div className="flex flex-wrap justify-between gap-2 border-b border-[#f0e2c4] py-2"><dt>{name}</dt><dd className="font-semibold text-[#4a3413]">{value}</dd></div>;

  return <div className="space-y-6 bg-[#fdf6e7] p-1 text-[#4a3413]">
    <div>
      <h1 className="text-2xl font-bold">Precificador de mercado e leilão</h1>
      <p className="mt-1 text-sm text-[#7a5a2e]">Referências informadas manualmente pela loja. Nenhuma consulta externa é feita e nenhum valor vem preenchido.</p>
    </div>
    <FormDraftBanner hasDraft={hasDraft} quotaWarning={quotaWarning} onDiscard={discardMarketDraft} />
    <form onSubmit={calculate} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.75fr)]">
      <div className="space-y-5">
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">Veículo avaliado</h2>
            <label className="text-xs font-semibold text-[#6b4310]">Importar do estoque
              <select className="ml-2 rounded-lg border border-[#d8bd85] bg-white px-2 py-1.5 text-xs font-medium text-[#4a3413]" defaultValue="" onChange={importVehicle}>
                <option value="">Selecione um veículo</option>
                {(vehicles || []).map(item => <option key={item.id} value={item.id}>{item.title || item.nome || item.model || `Veículo ${item.id}`}</option>)}
              </select>
            </label>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <TextField label="Marca" value={vehicle.brand} onChange={value => updateVehicle('brand', value)} />
            <TextField label="Modelo" value={vehicle.model} onChange={value => updateVehicle('model', value)} />
            <TextField label="Versão" value={vehicle.version} onChange={value => updateVehicle('version', value)} />
            <TextField label="Ano-modelo" value={vehicle.year} onChange={value => updateVehicle('year', value)} placeholder="2020/2021" />
            <KmField label="Quilometragem" value={vehicle.km} onChange={value => updateVehicle('km', value)} />
            <TextField label="Câmbio" value={vehicle.transmission} onChange={value => updateVehicle('transmission', value)} placeholder="Automático" />
            <TextField label="Conservação" value={vehicle.condition} onChange={value => updateVehicle('condition', value)} placeholder="Bom, regular, com detalhes" />
            <TextField label="Região do veículo" value={vehicle.region} onChange={value => updateVehicle('region', value)} placeholder="Cidade/UF" />
          </div>
          <p className="mt-3 text-xs text-[#8a6a3a]">A avaliação não é gravada como veículo do estoque.</p>
        </section>

        <section className={card}>
          <h2 className="font-bold">Referências e prazos</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <MoneyField label="Valor FIPE (R$)" value={fipePrice} onChange={value => { reset(); setFipePrice(value); }} />
            <TextField label="Mês de referência da FIPE" value={fipeMonth} onChange={value => { reset(); setFipeMonth(value); }} placeholder="MM/AAAA" />
            <MoneyField label="Preço pedido pelo vendedor (R$)" value={askingPrice} onChange={value => { reset(); setAskingPrice(value); }} />
            <label className="block text-sm font-medium text-[#5b3a12]">Prazo esperado em estoque (dias)
              <input inputMode="numeric" className={field} placeholder="0" value={expectedDaysInStock} onChange={event => { reset(); setExpectedDaysInStock(digits(event.target.value).slice(0, 4)); }} />
              <span className="mt-1 flex flex-wrap items-center gap-2 text-xs font-normal text-[#8a6a3a]">
                {soldDaysSuggestion === null ? 'Sem histórico de dias em estoque nas vendas da loja.' : `Sugestão pelo histórico de vendas: ${soldDaysSuggestion} dias.`}
                {soldDaysSuggestion !== null && <button type="button" className="rounded-md border border-[#d8bd85] px-2 py-0.5 font-semibold text-[#6b4310]" onClick={() => { reset(); setExpectedDaysInStock(String(soldDaysSuggestion)); }}>Usar sugestão</button>}
              </span>
            </label>
            <label className="block text-sm font-medium text-[#5b3a12]">Base de venda
              <select className={field} value={saleBase} onChange={event => { reset(); setSaleBase(event.target.value); }}>
                <option value="median">Mediana das referências</option>
                <option value="weighted">Média ponderada por semelhança</option>
              </select>
            </label>
          </div>
          {Number(expectedDaysInStock) > 60 && <p className="mt-3 rounded-xl border border-[#e8d5a8] bg-[#fdf3df] p-3 text-xs text-[#6b4310]">Acima de 60 dias em estoque: sugestão de revisão de 1% a 2% no preço a cada 15 dias sem contato qualificado.</p>}
        </section>

        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold">Referências de mercado</h2>
              <p className="text-xs text-[#8a6a3a]">Cada referência exige preço, versão, ano-modelo, km, região, data de coleta e dias de anúncio.</p>
            </div>
            <button type="button" className={secondary} onClick={() => { reset(); setReferences(previous => [...previous, emptyReference()]); }}><Plus className="h-4 w-4" />Adicionar referência</button>
          </div>
          <div className="mt-4 space-y-4">
            {references.length === 0 && <p className="rounded-xl border border-dashed border-[#e2cfa4] p-4 text-sm text-[#8a6a3a]">Nenhuma referência adicionada. Informe ao menos uma para calcular.</p>}
            {references.map((item, index) => <fieldset key={index} className="rounded-xl border border-[#e8d5a8] bg-white p-4">
              <legend className="px-1 text-sm font-semibold text-[#6b4310]">Referência {index + 1}</legend>
              <div className="mb-3 flex justify-end">
                <button type="button" aria-label={`Remover referência ${index + 1}`} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#e2cfa4] px-2 text-xs font-semibold text-[#8a3a1a]" onClick={() => { reset(); setReferences(previous => previous.filter((_, position) => position !== index)); }}><Trash2 className="h-3.5 w-3.5" />Remover</button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Fonte / identificação" value={item.source} onChange={value => updateReference(index, 'source', value)} placeholder="Loja ou portal e cidade" />
                <MoneyField label="Preço anunciado" required value={item.price} onChange={value => updateReference(index, 'price', value)} />
                <TextField label="Versão" required value={item.version} onChange={value => updateReference(index, 'version', value)} />
                <TextField label="Ano-modelo" required value={item.year} onChange={value => updateReference(index, 'year', value)} placeholder="2020/2021" />
                <KmField label="Quilometragem" required value={item.km} onChange={value => updateReference(index, 'km', value)} />
                <TextField label="Região / cidade" required value={item.region} onChange={value => updateReference(index, 'region', value)} placeholder="Cidade/UF" />
                <TextField label="Data de coleta" required type="date" value={item.collectedAt} onChange={value => updateReference(index, 'collectedAt', value)} />
                <label className="block text-sm font-medium text-[#5b3a12]">Tempo de anúncio (dias) *
                  <input inputMode="numeric" className={field} placeholder="0" value={item.daysListed} onChange={event => updateReference(index, 'daysListed', digits(event.target.value).slice(0, 4))} />
                </label>
                <div className="sm:col-span-2">
                  <TextField label="Link do anúncio (opcional, apenas https://)" value={item.link} onChange={value => updateReference(index, 'link', value)} placeholder="https://" />
                </div>
              </div>
              {item.includeManually !== null && <button type="button" className="mt-3 text-xs font-semibold text-[#6b4310] underline" onClick={() => setReferenceInclusion(index, null)}>Voltar à decisão automática</button>}
            </fieldset>)}
          </div>
        </section>

        <section className={card}>
          <h2 className="font-bold">Parâmetros da loja</h2>
          <p className="text-xs text-[#8a6a3a]">Configuração por loja, salva apenas quando você clicar em salvar.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <PercentField label="Margem desejada sobre a venda (%)" value={params.desiredMarginPercent} onChange={value => updateParam('desiredMarginPercent', value)} />
            <PercentField label="Desconto médio de fechamento (%)" value={params.averageClosingDiscountPercent} onChange={value => updateParam('averageClosingDiscountPercent', value)} />
            <PercentField label="Taxa mensal de capital (%)" value={params.monthlyCapitalRatePercent} onChange={value => updateParam('monthlyCapitalRatePercent', value)} />
            <div>
              <PercentField label="Comissão do leiloeiro sugerida (%)" value={params.auctioneerCommissionPercent} onChange={value => updateParam('auctioneerCommissionPercent', value)} hint="Usada quando o bloco de lance estiver sem comissão informada." />
              <button type="button" className="mt-1 text-xs font-semibold text-[#6b4310] underline" onClick={() => { updateParam('auctioneerCommissionPercent', '5'); setPurchase(previous => ({ ...previous, commissionPercent: '5' })); }}>Sugerir 5%</button>
            </div>
            <PercentField label="ICMS do leilão sugerido (%)" value={params.icmsPercent} onChange={value => updateParam('icmsPercent', value)} hint="Aplicado quando o bloco de lance estiver sem ICMS informado." />
            <PercentField label="Limite de alerta sobre a FIPE (%)" value={params.fipeAlertLimitPercent} onChange={value => updateParam('fipeAlertLimitPercent', value)} hint="Percentual da FIPE usado apenas como alerta visual do lance." />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" className={secondary} onClick={saveParams}><Save className="h-4 w-4" />Salvar parâmetros da loja</button>
            {notice && <span className="text-xs font-semibold text-[#2f6b3a]">{notice}</span>}
          </div>
        </section>

        <section className={card}>
          <h2 className="font-bold">Custos gerais</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <MoneyField label="Preparação" value={costs.preparation} onChange={value => updateCost('preparation', value)} />
            <MoneyField label="Documentação e transferência" value={costs.documentation} onChange={value => updateCost('documentation', value)} />
            <label className="block text-sm font-medium text-[#5b3a12]">Comissão do vendedor
              <div className="mt-1 flex gap-2">
                <select className="rounded-xl border border-[#e2cfa4] bg-white px-2 text-sm text-[#4a3413]" value={costs.sellerCommissionMode} onChange={event => updateCost('sellerCommissionMode', event.target.value)}>
                  <option value="brl">R$</option>
                  <option value="percent">%</option>
                </select>
                <input inputMode="numeric" className={field} placeholder={costs.sellerCommissionMode === 'percent' ? '0,00' : 'R$ 0,00'} value={costs.sellerCommissionMode === 'percent' ? costs.sellerCommissionValue : (costs.sellerCommissionValue === '' ? '' : money(Number(costs.sellerCommissionValue) / 100))} onChange={event => updateCost('sellerCommissionValue', costs.sellerCommissionMode === 'percent' ? event.target.value.replace(/[^\d.,]/g, '').slice(0, 7) : digits(event.target.value).slice(0, 12))} />
              </div>
            </label>
            <MoneyField label="Garantia e pós-venda" value={costs.warranty} onChange={value => updateCost('warranty', value)} />
            <MoneyField label="Anúncio e marketing" value={costs.marketing} onChange={value => updateCost('marketing', value)} />
          </div>
          <p className="mt-3 text-xs text-[#8a6a3a]">Custo de capital parado = taxa mensal x dias em estoque / 30 x base de compra estimada. A base é o teto de compra calculado sem o próprio custo de capital, salvo se você informar outra base.</p>
          <div className="mt-3 max-w-xs">
            <MoneyField label="Base do custo de capital (opcional)" value={costs.capitalBase || ''} onChange={value => updateCost('capitalBase', value)} />
          </div>
        </section>

        <details className={card} open={passage.enabled}>
          <summary className="cursor-pointer font-bold">Passagem por leilão</summary>
          <label className="mt-3 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={passage.enabled} onChange={event => { reset(); setPassage(previous => ({ ...previous, enabled: event.target.checked })); }} />Veículo com passagem por leilão</label>
          {passage.enabled && <div className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-[#5b3a12]">Tipo de leilão
                <select className={field} value={passage.type} onChange={event => { reset(); setPassage(previous => ({ ...previous, type: event.target.value })); }}>
                  <option value="financeira">Financeira</option>
                  <option value="seguradora">Seguradora</option>
                  <option value="montadora">Montadora</option>
                  <option value="judicial">Judicial</option>
                </select>
              </label>
              <TextField label="Classificação de dano / nível (opcional)" value={passage.damageLevel} onChange={value => { reset(); setPassage(previous => ({ ...previous, damageLevel: value })); }} />
              <PercentField label="Deságio de leilão (%)" value={passage.discountPercent} onChange={value => { reset(); setPassage(previous => ({ ...previous, discountPercent: value })); }} hint="Obrigatório para calcular com histórico de leilão; zero explícito é aceito." />
            </div>
            <p className="rounded-xl border border-[#e8d5a8] bg-[#fdf3df] p-3 text-xs text-[#6b4310]">Vendas baseadas em comparáveis de leilão, não na FIPE cheia. Há menor liquidez na troca, possíveis restrições e custo maior de seguro. Consulte um advogado sobre a declaração no contrato.</p>
          </div>}
        </details>

        <details className={card} open={purchase.enabled}>
          <summary className="cursor-pointer font-bold">Compra em leilão</summary>
          <label className="mt-3 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={purchase.enabled} onChange={event => { reset(); setPurchase(previous => ({ ...previous, enabled: event.target.checked })); }} />Calcular lance máximo</label>
          {purchase.enabled && <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <PercentField label="Comissão do leiloeiro (%)" value={purchase.commissionPercent} onChange={value => { reset(); setPurchase(previous => ({ ...previous, commissionPercent: value })); }} />
            <PercentField label="ICMS (%)" value={purchase.icmsPercent} onChange={value => { reset(); setPurchase(previous => ({ ...previous, icmsPercent: value })); }} />
            <MoneyField label="Pátio e taxa administrativa" value={purchase.yardFee} onChange={value => { reset(); setPurchase(previous => ({ ...previous, yardFee: value })); }} />
            <MoneyField label="Frete e guincho" value={purchase.freight} onChange={value => { reset(); setPurchase(previous => ({ ...previous, freight: value })); }} />
            <MoneyField label="IPVA e multas" value={purchase.taxes} onChange={value => { reset(); setPurchase(previous => ({ ...previous, taxes: value })); }} />
            <MoneyField label="Documentação adicional" value={purchase.extraDocumentation} onChange={value => { reset(); setPurchase(previous => ({ ...previous, extraDocumentation: value })); }} />
            <MoneyField label="Reserva de reparo" value={purchase.repairReserve} onChange={value => { reset(); setPurchase(previous => ({ ...previous, repairReserve: value })); }} />
            <label className="block text-sm font-medium text-[#5b3a12]">Reserva de reparo
              <select className={field} value={purchase.repairReserveMode} onChange={event => { reset(); setPurchase(previous => ({ ...previous, repairReserveMode: event.target.value })); }}>
                <option value="sum">Soma à preparação</option>
                <option value="replace">Substitui a preparação</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-[#5b3a12]">Margem de imprevistos
              <div className="mt-1 flex gap-2">
                <select className="rounded-xl border border-[#e2cfa4] bg-white px-2 text-sm text-[#4a3413]" value={purchase.contingencyMode} onChange={event => { reset(); setPurchase(previous => ({ ...previous, contingencyMode: event.target.value })); }}>
                  <option value="brl">R$</option>
                  <option value="percent">%</option>
                </select>
                <input inputMode="numeric" className={field} placeholder={purchase.contingencyMode === 'percent' ? '0,00' : 'R$ 0,00'} value={purchase.contingencyMode === 'percent' ? purchase.contingencyValue : (purchase.contingencyValue === '' ? '' : money(Number(purchase.contingencyValue) / 100))} onChange={event => { reset(); setPurchase(previous => ({ ...previous, contingencyValue: purchase.contingencyMode === 'percent' ? event.target.value.replace(/[^\d.,]/g, '').slice(0, 7) : digits(event.target.value).slice(0, 12) })); }} />
              </div>
            </label>
            <PercentField label="Imposto sobre ganho (opcional, %)" value={purchase.gainTaxPercent} onChange={value => { reset(); setPurchase(previous => ({ ...previous, gainTaxPercent: value })); }} />
            <PercentField label="Limite de alerta sobre a FIPE (%)" value={purchase.fipeAlertLimitPercent} onChange={value => { reset(); setPurchase(previous => ({ ...previous, fipeAlertLimitPercent: value })); }} />
          </div>}
        </details>

        {error && <p role="alert" className="rounded-xl border border-[#e0b4a0] bg-[#fdeee6] p-3 text-sm font-semibold text-[#8a3a1a]">{error}</p>}
        <button disabled={loading} type="submit" className={`${primary} w-full`}><Calculator aria-hidden="true" className="h-4 w-4" />{loading ? 'Calculando...' : purchase.enabled ? 'Calcular lance máximo' : 'Calcular'}</button>
      </div>

      <section aria-live="polite" className="h-fit space-y-4 lg:sticky lg:top-4">
        <div className={card}>
          <h2 className="font-bold">Resultado da avaliação</h2>
          {result ? <>
            <div className="mt-3 rounded-xl border border-[#e8d5a8] bg-[#fdf3df] p-4">
              <p className="text-xs font-semibold text-[#6b4310]">Preço de venda alvo</p>
              <p className="text-2xl font-bold text-[#4a3413]">{money(result.saleTarget)}</p>
              <p className="text-xs text-[#8a6a3a]">{result.stats.min === null ? 'Sem referências válidas' : `Mínimo ${money(result.stats.min)} · Mediana ${money(result.stats.median)} · Máximo ${money(result.stats.max)}`}</p>
            </div>
            <dl className="mt-3 text-sm text-[#7a5a2e]">
              {row('Teto de compra com margem', money(result.ceiling))}
              {row('Ponto de equilíbrio', money(result.breakEven))}
              {result.maxBid !== null && row('Lance máximo', money(result.maxBid))}
              {row('Lucro líquido estimado', money(result.netProfit))}
              {row('Margem sobre a venda', percentText(result.marginOnSalePercent))}
              {row('ROI sobre o investimento total', percentText(result.roiPercent))}
              {result.askingDifference !== null && row('Preço pedido vs teto', money(result.askingDifference))}
              {row('Referências válidas', `${result.stats.validCount} de ${result.stats.totalCount}`)}
              {row('Custos totais', money(result.totalCosts))}
            </dl>
            {result.alerts.length > 0 && <ul className="mt-3 space-y-2">{result.alerts.map((alert, index) => <li key={index} className={`rounded-xl border p-3 text-xs font-semibold ${alert.level === 'danger' ? 'border-[#e0b4a0] bg-[#fdeee6] text-[#8a3a1a]' : alert.level === 'warning' ? 'border-[#e8c98a] bg-[#fdf3df] text-[#7a4a12]' : 'border-[#e8d5a8] bg-[#fffaf0] text-[#6b4310]'}`}>{alert.message}</li>)}</ul>}
            <details className="mt-4 rounded-xl border border-[#e8d5a8] bg-white p-3">
              <summary className="cursor-pointer text-sm font-bold text-[#6b4310]">Memória de cálculo</summary>
              <dl className="mt-2 text-xs text-[#7a5a2e]">{result.memory.map((item, index) => <div key={index} className="flex flex-wrap justify-between gap-2 border-b border-[#f0e2c4] py-1.5"><dt>{item.label}<span className="block text-[10px] text-[#a08655]">{item.detail}</span></dt><dd className="font-semibold text-[#4a3413]">{item.value === null ? '—' : money(item.value)}</dd></div>)}</dl>
            </details>
            <details className="mt-3 rounded-xl border border-[#e8d5a8] bg-white p-3">
              <summary className="cursor-pointer text-sm font-bold text-[#6b4310]">Pesos e referências</summary>
              <ul className="mt-2 space-y-2 text-xs text-[#7a5a2e]">{result.references.map((item, index) => <li key={index} className="rounded-lg border border-[#f0e2c4] p-2">
                <p className="font-semibold text-[#4a3413]">{item.source || `Referência ${index + 1}`} · {money(item.price)}</p>
                <p>Peso {percentText(item.weightPercent)} · semelhança versão {item.similarity.version} · ano {item.similarity.year} · km {item.similarity.km} · região {item.similarity.region}</p>
                {item.reason && <p className="text-[#8a3a1a]">{item.reason}</p>}
                <div className="mt-1 flex gap-2">
                  <button type="button" className="rounded-md border border-[#d8bd85] px-2 py-0.5 font-semibold text-[#6b4310]" onClick={() => setReferenceInclusion(index, true)}>Incluir</button>
                  <button type="button" className="rounded-md border border-[#d8bd85] px-2 py-0.5 font-semibold text-[#6b4310]" onClick={() => setReferenceInclusion(index, false)}>Excluir</button>
                </div>
              </li>)}</ul>
            </details>
            <p className="mt-3 text-xs text-[#8a6a3a]">Parâmetros são configuração da loja, as referências são manuais e este resultado não é aconselhamento jurídico nem contábil.</p>
          </> : <p className="mt-3 text-sm text-[#7a5a2e]">Preencha os dados e clique em calcular para ver o teto de compra, o ponto de equilíbrio e a memória de cálculo.</p>}
        </div>
        <div className={card}>
          <h2 className="flex items-center gap-2 font-bold"><Car className="h-4 w-4" />Resumo do veículo</h2>
          <p className="mt-2 text-sm text-[#7a5a2e]">{[vehicle.brand, vehicle.model, vehicle.version].filter(Boolean).join(' ') || 'Veículo não informado'}</p>
          <p className="text-xs text-[#8a6a3a]">{[vehicle.year, vehicle.km === '' ? '' : `${Number(vehicle.km).toLocaleString('pt-BR')} km`, vehicle.transmission, vehicle.condition].filter(Boolean).join(' · ') || 'Sem ano, km, câmbio ou conservação'}</p>
        </div>
      </section>
    </form>
  </div>;
}

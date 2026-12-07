import React, { useRef, useState } from 'react';
import { Calculator, Plus, Trash2 } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { marketAnalysisDetails } from '../utils/marketAnalysisDetails';

const money = value => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const field = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900';
const initial = { fipePrice: 138000, regionalLiquidity: 'media', hasAuctionRecord: false, buyAtAuction: false, auctionDiscountPercent: 18, preparationCost: 2500, desiredMarginPercent: 12, auctionCommission: 5, auctionFees: 0, transportCost: 0 };

export function MarketPricingView() {
  const [inputs, setInputs] = useState(initial);
  const [competitors, setCompetitors] = useState([{ title: 'Referência A', price: 142000, year: '', km: '', link: '' }, { title: 'Referência B', price: 139500, year: '', km: '', link: '' }]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const revision = useRef(0);
  const changed = () => { revision.current += 1; setResult(null); setError(''); };
  const update = (key, value) => { changed(); setInputs(previous => ({ ...previous, [key]: value })); };
  const updateCompetitor = (index, key, value) => { changed(); setCompetitors(previous => previous.map((item, i) => i === index ? { ...item, [key]: value } : item)); };
  const calculate = async event => {
    event.preventDefault();
    const current = revision.current; setLoading(true); setError('');
    try {
      for (const item of competitors) {
        if (!Number.isFinite(Number(item.price)) || Number(item.price) <= 0) throw new Error('Informe um preço positivo para cada referência ou remova-a.');
        if (item.km !== '' && (!Number.isFinite(Number(item.km)) || Number(item.km) < 0)) throw new Error('Informe uma quilometragem válida para cada referência.');
        if (item.link) { let url; try { url = new URL(item.link); } catch { throw new Error('Informe um link válido para a referência.'); } if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Use links HTTP ou HTTPS nas referências.'); }
      }
      const costs = inputs.buyAtAuction ? { auctionCommission: inputs.auctionCommission, auctionFees: inputs.auctionFees, transportCost: inputs.transportCost } : {};
      marketAnalysisDetails({ maxBuyPrice: 0, fipePrice: 0, avgCompetitorPrice: 0, auctionDeduction: 0, suggestedSalePrice: 0, competitorsList: [] }, costs);
      const calculated = await apiClient.calculateMarketPricing({ ...inputs, manualCompetitors: competitors.map(item => ({ ...item, price: Number(item.price), km: item.km === '' ? '' : Number(item.km) })) });
      if (current === revision.current) setResult({ calculation: calculated, details: marketAnalysisDetails(calculated, costs) });
    } catch (failure) { if (current === revision.current) setError(failure.message || 'Não foi possível calcular.'); }
    finally { setLoading(false); }
  };
  const label = (title, key, options = {}) => <label className="block text-sm font-medium text-slate-700">{title}<input className={field} type="number" required min="0" max={options.max} step={options.step || 'any'} value={inputs[key]} onChange={event => update(key, event.target.value)} /></label>;
  const row = (name, value) => <div className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-2"><dt>{name}</dt><dd className="font-semibold text-slate-900">{value}</dd></div>;
  return <div className="space-y-6 text-slate-900">
    <div><h1 className="text-2xl font-bold">Precificador de mercado e leilão</h1><p className="mt-1 text-sm text-slate-600">Compare referências informadas pela loja e estime a venda, o teto de compra e o lance máximo.</p></div>
    <form onSubmit={calculate} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
      <div className="space-y-5">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Referência e custos</h2><div className="grid gap-4 sm:grid-cols-2">{label('Valor de referência informado (R$)', 'fipePrice')}{label('Preparação e reparos (R$)', 'preparationCost')}{label('Margem desejada sobre a venda (%)', 'desiredMarginPercent', { max: 100 })}<label className="block text-sm font-medium text-slate-700">Liquidez regional<select className={field} value={inputs.regionalLiquidity} onChange={event => update('regionalLiquidity', event.target.value)}><option value="alta">Alta (+2%)</option><option value="media">Média (0%)</option><option value="baixa">Baixa (-4%)</option></select></label></div>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={inputs.hasAuctionRecord} onChange={event => update('hasAuctionRecord', event.target.checked)} />Veículo com passagem por leilão</label>
          {inputs.hasAuctionRecord && label('Ajuste por histórico de leilão (%)', 'auctionDiscountPercent', { max: 100 })}
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={inputs.buyAtAuction} onChange={event => update('buyAtAuction', event.target.checked)} />Calcular lance para compra em leilão</label>
          {inputs.buyAtAuction && <div className="grid gap-4 rounded-xl bg-amber-50 p-4 sm:grid-cols-2">{label('Comissão sobre o lance (%)', 'auctionCommission', { max: 100 })}{label('Taxas do leilão (R$)', 'auctionFees')}{label('Transporte e retirada (R$)', 'transportCost')}</div>}
        </section>
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-bold">Referências de mercado</h2><p className="text-xs text-slate-600">Preços e links informados manualmente; nenhuma consulta externa é feita.</p></div><button type="button" onClick={() => { changed(); setCompetitors(previous => [...previous, { title: '', price: '', year: '', km: '', link: '' }]); }} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold"><Plus className="h-4 w-4" />Adicionar referência</button></div>
          {competitors.map((item, index) => <fieldset key={index} className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-2"><legend className="px-1 text-sm font-semibold">Referência {index + 1}</legend>{[['Identificação','title','text'],['Preço (R$)','price','number'],['Ano','year','text'],['Quilometragem','km','number'],['Link do anúncio','link','url']].map(([title,key,type]) => <label key={key} className="text-xs font-medium text-slate-700">{title}<input type={type} min={type === 'number' ? '0' : undefined} className={field} value={item[key]} onChange={event => updateCompetitor(index, key, event.target.value)} /></label>)}<button type="button" aria-label={`Remover referência ${index + 1}`} onClick={() => { changed(); setCompetitors(previous => previous.filter((_, i) => i !== index)); }} className="inline-flex min-h-11 items-center gap-1 self-end text-sm font-semibold text-rose-700"><Trash2 className="h-4 w-4" />Remover</button></fieldset>)}
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}<button disabled={loading} type="submit" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-50"><Calculator aria-hidden="true" className="h-4 w-4" />{loading ? 'Calculando…' : 'Ponderar e Calcular Teto de Compra'}</button>
        </section>
      </div>
      <section aria-live="polite" className="h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Resultado da avaliação</h2>{result ? <>
        <div className="rounded-xl bg-blue-50 p-4"><p className="text-xs font-semibold text-blue-800">Teto sugerido de compra</p><p className="text-2xl font-bold text-blue-900">{money(result.calculation.maxBuyPrice)}</p><p className="text-xs text-slate-600">Considera preparação e margem desejada.</p></div>
        <dl className="text-sm text-slate-600">{row('Venda estimada', money(result.calculation.suggestedSalePrice))}{row('Referência informada', money(result.calculation.fipePrice))}{row('Referências utilizadas', result.calculation.competitorsCount)}{result.calculation.competitorsCount > 0 && <>{row('Média das referências', money(result.calculation.avgCompetitorPrice))}{row('Menor / maior preço', `${money(result.details.min)} / ${money(result.details.max)}`)}{row('Mediana', money(result.details.median))}</>}{row('Base ponderada', money(result.details.weightedBase))}{row('Ajuste de leilão', money(-result.calculation.auctionDeduction))}{row('Ajuste de liquidez', money(result.details.liquidityAdjustment))}{row('Diferença para a referência', money(result.details.differenceToReference))}{row('Preparação', money(result.calculation.preparationCost))}{row('Lucro bruto alvo', money(result.calculation.targetProfit))}</dl>
        {inputs.buyAtAuction && <div className="rounded-xl bg-amber-50 p-4 text-sm"><h3 className="font-bold">Estimativa do lance máximo</h3><p className="mt-1 text-xl font-bold">{money(result.details.maxBid)}</p>{result.details.exceedsBudget && <p className="mt-2 text-xs font-semibold text-rose-700">As taxas e o transporte já superam o teto de compra informado.</p>}<p className="mt-2 text-xs text-slate-700">Teto de compra menos taxas de {money(result.details.fees)} e transporte de {money(result.details.transport)}, dividido por 1 + comissão de {result.details.commission}%. Arredondamento ilustrativo.</p></div>}
        <p className="text-xs text-slate-600">Com referências, a base usa 70% da média informada e 30% do valor de referência; sem elas, usa somente o valor de referência. Ajustes e custos são estimativas, sujeitos à conferência da loja.</p>
      </> : <p className="text-sm text-slate-600">Informe os dados e calcule para ver os detalhes.</p>}</section>
    </form>
  </div>;
}

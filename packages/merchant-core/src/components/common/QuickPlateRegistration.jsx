import React, { useId, useState } from 'react';
import { Search, Sparkles, ShieldCheck } from 'lucide-react';
import { applyPlateSample, findVehicleByPlate, isValidPlate, lookupDemoPlate, normalizePlate } from '../../utils/plateLookup';
import { apiClient } from '../../services/apiClient';

export function QuickPlateRegistration({ formData, setFormData, vehicles, isRemote }) {
  const inputId = useId();
  const [plate, setPlate] = useState('');
  const [sample, setSample] = useState(null);
  const [message, setMessage] = useState('');
  const [official, setOfficial] = useState(null);
  const [officialBusy, setOfficialBusy] = useState(false);
  const applied = sample && formData.plate === sample.plate;

  const consultOfficial = async () => {
    if (!isValidPlate(plate)) {
      setOfficial({ status: 'invalida', message: 'Informe uma placa válida, como ABC1234 ou BRA2E19.' });
      return;
    }
    setOfficialBusy(true);
    try {
      const result = await apiClient.lookupVehicleByPlate(plate);
      setOfficial(result);
    } finally {
      setOfficialBusy(false);
    }
  };

  const consult = () => {
    setSample(null);
    if (!isValidPlate(plate)) {
      setMessage('Informe uma placa válida, como ABC1234 ou BRA2E19.');
      return;
    }
    const found = lookupDemoPlate(plate);
    if (!found) {
      setMessage('Nenhuma amostra para esta placa. Experimente ABC1234 ou BRA2E19, ou cadastre manualmente.');
      return;
    }
    setMessage('');
    setSample(found);
  };

  const apply = () => {
    if (findVehicleByPlate(vehicles, sample.plate)) {
      setMessage('Esta placa já está cadastrada no estoque.');
      return;
    }
    setMessage('');
    setFormData(current => applyPlateSample(current, sample));
  };

  return (
    <section data-plate-lookup aria-label="Cadastro rápido via placa" className="rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:p-5 space-y-4 text-slate-900">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-blue-600 p-2 text-white"><Sparkles className="h-4 w-4" aria-hidden="true" /></span>
        <div><h3 className="font-bold text-sm">Cadastro rápido via placa</h3><p className="text-xs text-slate-600 mt-1">Experimente o preenchimento com placas de demonstração, sem consulta a bases oficiais.</p></div>
      </div>
      {isRemote ? <p className="text-sm text-slate-700">A consulta por placa está indisponível neste ambiente.</p> : <>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1">
            <label htmlFor={inputId} className="block text-xs font-medium text-slate-700 mb-1">Placa de exemplo</label>
            <input id={inputId} value={plate} onChange={event => { setPlate(event.target.value.toUpperCase()); setSample(null); setMessage(''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); consult(); } }} maxLength={10} placeholder="ABC1234" autoComplete="off" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <button type="button" onClick={consult} className="self-end inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"><Search className="h-4 w-4" aria-hidden="true" /> Consultar placa</button>
        </div>
        <div data-plate-official className="rounded-xl border border-slate-300 bg-white p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-700">Consulta na base oficial (Senatran/Serpro)</p>
            <button type="button" onClick={consultOfficial} disabled={officialBusy} aria-busy={officialBusy || undefined} className="inline-flex items-center gap-2 rounded-lg border border-slate-400 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> {officialBusy ? 'Consultando...' : 'Consultar na base oficial'}
            </button>
          </div>
          {official && (
            <p role="status" className={`text-xs ${official.status === 'ok' ? 'text-slate-800' : 'text-amber-800'}`}>
              {official.status === 'nao_configurado'
                ? 'Integração não configurada: a consulta oficial (Senatran/Serpro) aguarda autorização TAAD e contrato. Preencha os dados manualmente — nada foi simulado.'
                : official.status === 'ok'
                  ? `Consulta oficial concluída para ${official.plate}.`
                  : official.message || 'Não foi possível consultar a placa agora.'}
            </p>
          )}
        </div>
        <p className="text-xs text-slate-600">Placas de demonstração: ABC1234 e BRA2E19.</p>
        {formData.plate && <p className="text-xs font-semibold text-slate-700">Placa vinculada ao cadastro: {normalizePlate(formData.plate)}</p>}
        {message && <p role="alert" className="text-sm text-rose-700">{message}</p>}
        {sample && <div data-plate-result className="space-y-3 border-t border-blue-200 pt-4">
          <p className="text-xs font-semibold text-slate-700">Consulta demonstrativa · situações simuladas</p>
          <div className="flex flex-wrap gap-2 text-xs text-slate-700">
            <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1">Roubo/furto: {sample.checks.theft}</span>
            <span className={`rounded-full border px-2.5 py-1 ${sample.checks.restrictions === 'Nenhuma pendência' ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>Restrições: {sample.checks.restrictions}</span>
            <span className="rounded-full border border-slate-300 bg-white px-2.5 py-1">Leilão: {sample.checks.auction}</span>
          </div>
          <p className="text-xs font-semibold text-slate-700">{sample.title} · {sample.year}</p>
          <p className="text-xs text-slate-600">Preencher substitui os dados de identificação e especificações. O preço é aplicado separadamente.</p>
          <button type="button" onClick={apply} className="rounded-lg border border-blue-500 bg-white px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100">Preencher dados do veículo</button>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-white p-3">
            <div><p className="text-xs text-slate-600">Preço de referência para demonstração</p><p className="font-bold text-sm">{sample.referencePrice.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p></div>
            <button type="button" disabled={!applied} onClick={() => setFormData(current => current.plate === sample.plate ? { ...current, price: sample.referencePrice } : current)} className="rounded-lg border border-emerald-500 px-3 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-emerald-50">Aplicar preço ao anúncio</button>
          </div>
          {applied && <p className="text-xs text-slate-700">Dados preenchidos. Confira e edite os campos antes de salvar.</p>}
        </div>}
      </>}
    </section>
  );
}

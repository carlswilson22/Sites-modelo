import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Cloud, Database, DollarSign, Download, Lock, Plus, Search, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { financeRepository } from '../services/financeRepository';
import { FinanceEntryForm, blankEntry } from '../components/finance/FinanceEntryForm.jsx';
import { FinanceLedgerTable } from '../components/finance/FinanceLedgerTable.jsx';
import { FinanceStoreExpensesTab } from '../components/finance/FinanceStoreExpensesTab.jsx';
import { FinanceSummaryCards } from '../components/finance/FinanceSummaryCards.jsx';
import {
  FINANCE_CATEGORIES, formatBrl, formatCount, parseAmount, summarizeVehicleLedger, toCsv
} from '../utils/financeLedger.js';
import { buildExportFilename, resolveStoreDisplayName, storeIsoDate } from '../utils/exportNaming.js';
import {
  finCard, finField, finGhost, finMuted, finPrimary, finSecondary, finSubCard, finTabActive, finTabIdle
} from '../components/finance/financeTheme.js';

const readJson = key => {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
};
const displayDate = value => (/^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value).split('-').reverse().join('/') : '—');
const STATUS_LABEL = { disponivel: 'Em estoque', reservado: 'Reservado', vendido: 'Vendido', devolvido: 'Devolvido' };

export function FinancialView({ storeKey = 'autoelite', vehicles = [], dealership = {} }) {
  const { hasRole } = useAuth();
  if (!hasRole(['proprietario'])) return <div className="mx-auto my-12 max-w-lg space-y-3 rounded-2xl border border-rose-300 bg-rose-50 p-8 text-center">
    <Lock className="mx-auto h-10 w-10 text-rose-500" />
    <h2 className="text-lg font-bold text-rose-900">Acesso restrito ao proprietário</h2>
    <p className="text-sm text-rose-800">Custos de aquisição e resultados financeiros são acessíveis apenas pelo proprietário da loja.</p>
  </div>;
  return <FinancialWorkspace key={storeKey} storeKey={storeKey} vehicles={vehicles} dealership={dealership} />;
}

function FinancialWorkspace({ storeKey, vehicles, dealership }) {
  const [tab, setTab] = useState('veiculo');
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [vehicleEntries, setVehicleEntries] = useState([]);
  const [storeEntries, setStoreEntries] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const isRemote = financeRepository.isRemote();

  const filteredVehicles = useMemo(() => vehicles.filter(vehicle => {
    const term = search.trim().toLowerCase();
    const status = String(vehicle.status || 'disponivel').toLowerCase();
    if (statusFilter !== 'todos' && status !== statusFilter) return false;
    if (!term) return true;
    return `${vehicle.title || vehicle.nome} ${vehicle.plate || ''} ${vehicle.id}`.toLowerCase().includes(term);
  }), [vehicles, search, statusFilter]);

  const currentVehicle = filteredVehicles.find(vehicle => String(vehicle.id) === selectedId) || filteredVehicles[0] || null;
  const consigned = ['consignado', 'consignacao'].includes(String(currentVehicle?.ownership_type || currentVehicle?.tipo || '').toLowerCase());

  const params = useMemo(() => {
    const dre = readJson(`dre_params_${storeKey}`) || {};
    const market = readJson(`market_pricing_params_${storeKey}`) || {};
    const policy = dre.commissionPolicy || {};
    return {
      commissionRatePercent: policy.model === 'percentual_venda' ? parseAmount(policy.ratePercent) : 0,
      salesTaxPercent: parseAmount(dre.taxRates?.salesTaxPercent),
      monthlyCapitalRatePercent: parseAmount(market.monthlyCapitalRatePercent)
    };
  }, [storeKey]);

  const budget = useMemo(() => {
    const records = readJson(`fipe_evaluations_${storeKey}`);
    if (!Array.isArray(records) || !currentVehicle) return null;
    const plate = String(currentVehicle.plate || '').toLowerCase();
    const model = String(currentVehicle.title || currentVehicle.nome || '').toLowerCase();
    const match = records.find(item => (plate && String(item.vehicle?.plate || '').toLowerCase() === plate)
      || (model && String(item.vehicle?.model || '').toLowerCase() && model.includes(String(item.vehicle.model).toLowerCase())));
    const value = parseAmount(match?.costs?.preparation ?? match?.result?.preparation);
    return value > 0 ? value : null;
  }, [storeKey, currentVehicle]);

  const summary = useMemo(() => summarizeVehicleLedger({ vehicle: currentVehicle, entries: vehicleEntries, params }), [currentVehicle, vehicleEntries, params]);

  useEffect(() => {
    let active = true;
    if (isRemote) {
      if (!currentVehicle?.id) {
        setVehicleEntries([]);
        return () => { active = false; };
      }
      financeRepository.listVehicle(storeKey, currentVehicle.id)
        .then(records => { if (active) { setVehicleEntries(records); setError(''); } })
        .catch(failure => { if (active) setError(failure.message || 'Não foi possível carregar os lançamentos.'); });
      return () => { active = false; };
    }
    try {
      setVehicleEntries(financeRepository.list(storeKey, 'vehicle'));
      setStoreEntries(financeRepository.list(storeKey, 'store'));
      setError('');
    } catch (failure) { setError(failure.message); }
    return financeRepository.subscribe(storeKey, ({ scope, records }) => {
      if (scope === 'vehicle') setVehicleEntries(records);
      if (scope === 'store') setStoreEntries(records);
    });
  }, [storeKey, isRemote, currentVehicle?.id]);

  useEffect(() => { setShowForm(false); setEditing(null); setFeedback(''); }, [currentVehicle?.id]);

  const reload = async () => {
    if (isRemote && currentVehicle?.id) {
      setVehicleEntries(await financeRepository.listVehicle(storeKey, currentVehicle.id));
      return;
    }
    setVehicleEntries(financeRepository.list(storeKey, 'vehicle'));
    setStoreEntries(financeRepository.list(storeKey, 'store'));
  };

  const saveEntry = async (payload, id, scope = 'vehicle') => {
    setSaving(true);
    try {
      const record = { ...payload, id: id || undefined, vehicle_id: scope === 'store' ? null : currentVehicle?.id };
      await financeRepository.save(storeKey, scope, record);
      if (scope === 'store' && payload.recurring && payload.status === 'pago') {
        const [y, m, d] = String(payload.competence_date || storeIsoDate()).split('-').map(Number);
        const nextUtc = new Date(Date.UTC(y, m, d));
        const nextIso = storeIsoDate(nextUtc);
        await financeRepository.save(storeKey, 'store', {
          ...record, id: undefined, status: 'a_pagar', payment_date: '', payment_method: '',
          due_date: nextIso, competence_date: nextIso
        });
      }
      await reload();
      setError(''); setFeedback(id ? 'Lançamento atualizado.' : 'Lançamento registrado.');
      setShowForm(false); setEditing(null);
    } catch (failure) { setError(failure.message); throw failure; }
    finally { setSaving(false); }
  };

  const removeEntry = async (item, scope = 'vehicle') => {
    const reason = window.prompt(`Motivo da exclusão de "${item.description}" (registrado na trilha de auditoria):`, '');
    if (reason === null) return;
    if (!reason.trim()) { setError('Informe o motivo da exclusão para manter a trilha de auditoria.'); return; }
    try {
      await financeRepository.remove(storeKey, scope, item.id);
      await reload();
      setError(''); setFeedback(`Lançamento excluído. Motivo registrado: ${reason.trim()}`);
    } catch (failure) { setError(failure.message); }
  };

  const markPaid = async item => {
    try {
      await financeRepository.save(storeKey, item.vehicle_id ? 'vehicle' : 'store', {
        ...item, status: 'pago', payment_date: storeIsoDate(), payment_method: item.payment_method || 'PIX'
      });
      await reload();
      setError(''); setFeedback('Lançamento marcado como pago.');
    } catch (failure) { setError(failure.message); }
  };

  const exportBackup = () => {
    const blob = new Blob([financeRepository.exportBackup(storeKey)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = buildExportFilename({ dealership, storeKey, docType: 'backup-tecnico-financeiro', ext: 'json' });
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const importBackup = file => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const total = financeRepository.importBackup(storeKey, String(reader.result));
        reload();
        setError(''); setFeedback(`${formatCount(total, 'lançamento importado', 'lançamentos importados')}.`);
      } catch (failure) { setError(failure.message); }
    };
    reader.readAsText(file);
  };

  const exportDossier = () => {
    const storeName = resolveStoreDisplayName(dealership, storeKey);
    const activeEntries = tab === 'loja' ? storeEntries : summary.entries;
    const rows = [
      ['Loja', storeName, '', '', '', '', ''],
      ...(tab === 'veiculo' && currentVehicle ? [['Veículo', currentVehicle.title || currentVehicle.nome || '', currentVehicle.plate || '', '', '', '', '']] : []),
      ...activeEntries.map(item => [
        displayDate(item.competence_date), FINANCE_CATEGORIES[item.category]?.label || item.category,
        item.description, item.vendor, item.status, item.responsibility === 'repasse' ? 'Abater do repasse' : 'Loja', item.amount
      ])
    ];
    const csv = toCsv(rows, ['Competência', 'Categoria', 'Descrição', 'Fornecedor', 'Status', 'Responsabilidade', 'Valor (R$)']);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = buildExportFilename({
      dealership,
      storeKey,
      docType: tab === 'loja' ? 'despesas-loja' : `financeiro-veiculo-${currentVehicle?.id || 'loja'}`,
      ext: 'csv'
    });
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return <div className="space-y-4" data-finance-view>
    <div className="flex flex-col justify-between gap-3 border-b border-[#e8d5a8] pb-4 sm:flex-row sm:items-center">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-[#4a3413]"><DollarSign className="h-6 w-6 text-[#7a4a12]" />Financeiro por veículo</h1>
        <p className={`mt-1 text-sm ${finMuted}`}>Custos por veículo e despesas fixas da loja, integrados ao plano de contas da DRE.</p>
      </div>
      <button type="button" disabled={tab === 'veiculo' && !currentVehicle} onClick={() => { setEditing(null); setShowForm(true); setError(''); setFeedback(''); }} className={finPrimary}><Plus className="h-4 w-4" />Novo lançamento</button>
    </div>

    <div className={`flex flex-col gap-2 rounded-xl border p-3 text-sm ${isRemote ? 'border-[#d8bd85] bg-[#fffaf0] text-[#4a3413]' : 'border-amber-300 bg-amber-50 text-amber-900'}`} data-finance-mode={isRemote ? 'cloud' : 'local'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">{isRemote ? <Cloud className="h-4 w-4" /> : <Database className="h-4 w-4" />}
          {isRemote ? 'Sincronizado na nuvem.' : 'Modo local (salvo apenas neste navegador) — dados não são sincronizados entre dispositivos; faça backup antes de limpar o cache.'}
        </span>
        {!isRemote && <span className="flex flex-wrap gap-2">
          <button type="button" onClick={exportBackup} className={finSecondary}><Download className="h-4 w-4" />Backup técnico do sistema (JSON — salvar)</button>
          <label className={`${finSecondary} cursor-pointer`}><Upload className="h-4 w-4" />Restaurar backup técnico (JSON)
            <input type="file" accept="application/json" className="hidden" onChange={event => importBackup(event.target.files?.[0])} />
          </label>
        </span>}
      </div>
      {!isRemote && (
        <p className="text-xs opacity-90">
          Formato técnico para restaurar os dados salvos neste navegador (não destinado ao Excel). Para relatórios legíveis, use Exportar Planilha ou PDF.
        </p>
      )}
    </div>

    {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {feedback && <p role="status" className="text-sm font-semibold text-[#7a4a12]">{feedback}</p>}

    <div role="tablist" aria-label="Financeiro" className="flex flex-wrap gap-2">
      {[{ id: 'veiculo', label: 'Por Veículo' }, { id: 'loja', label: 'Despesas da Loja (Fixas)' }].map(item => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id}
        onClick={() => { setTab(item.id); setShowForm(false); setEditing(null); }}
        className={`min-h-11 rounded-xl border px-4 text-sm font-bold ${tab === item.id ? finTabActive : finTabIdle}`}>{item.label}</button>)}
    </div>

    {tab === 'loja' ? <FinanceStoreExpensesTab storeKey={storeKey} entries={storeEntries} saving={saving}
      onSave={(payload, id) => saveEntry(payload, id, 'store')} onDelete={item => removeEntry(item, 'store')}
      onPay={markPaid} onExport={exportDossier} />
      : !currentVehicle ? <div className={`${finCard} text-sm ${finMuted}`}>Cadastre um veículo no estoque para começar a registrar custos.</div>
      : <div className="space-y-4">
        <section className={finCard}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-sm font-medium text-[#5b3a12]">Buscar veículo
              <span className="relative mt-1 block"><Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#8a6a3a]" />
                <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Modelo, marca, placa ou código" className={`${finField} pl-9`} /></span>
            </label>
            <label className="text-sm font-medium text-[#5b3a12]">Status
              <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className={finField}>
                {[['todos', 'Todos'], ['disponivel', 'Em estoque'], ['reservado', 'Reservado'], ['vendido', 'Vendido'], ['devolvido', 'Devolvido']].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-[#5b3a12]">Veículo
              <select value={String(currentVehicle.id)} onChange={event => setSelectedId(event.target.value)} className={finField}>
                {filteredVehicles.map(vehicle => <option key={vehicle.id} value={String(vehicle.id)}>{vehicle.title || vehicle.nome} — {STATUS_LABEL[String(vehicle.status || 'disponivel').toLowerCase()] || vehicle.status}</option>)}
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 rounded-xl border border-[#efe1c4] bg-[#fffaf0] p-3 text-xs text-[#6b4310]" data-finance-vehicle-meta>
            <span><strong>Ano/Modelo:</strong> {currentVehicle.ano || currentVehicle.year || '—'}</span>
            <span><strong>Placa/ID:</strong> {currentVehicle.plate || currentVehicle.id}</span>
            <span><strong>Tipo:</strong> {consigned ? 'Consignado' : 'Próprio'}</span>
            <span><strong>Status:</strong> {STATUS_LABEL[String(currentVehicle.status || 'disponivel').toLowerCase()] || currentVehicle.status}</span>
            <span><strong>Entrada:</strong> {displayDate(currentVehicle.createdAt?.slice(0, 10))}</span>
            <span className={summary.days > 60 ? 'font-bold text-rose-700' : summary.days > 45 ? 'font-bold text-amber-700' : ''}><strong>Dias em estoque:</strong> {summary.days}</span>
            <span><strong>Orçamento previsto:</strong> {budget === null ? '—' : formatBrl(budget)}</span>
          </div>
        </section>

        <FinanceSummaryCards vehicle={currentVehicle} summary={summary} budget={budget}
          onLaunchAcquisition={() => { setEditing({ ...blankEntry('vehicle'), kind: 'aquisicao', category: 'aquisicao', description: 'Aquisição do veículo' }); setShowForm(true); }} />

        {showForm && <section className={finCard} data-finance-form>
          <h2 className="mb-3 text-lg font-semibold text-[#4a3413]">{editing ? 'Editar lançamento' : 'Novo lançamento'}</h2>
          <FinanceEntryForm storeKey={storeKey} recordId={editing?.id ?? 'novo'} scope="vehicle" vehicleId={currentVehicle.id} consigned={consigned}
            initial={editing ? { ...blankEntry('vehicle'), ...editing, notes: editing.notes || '', amount: formatBrl(editing.amount).replace('R$', '').trim() } : blankEntry('vehicle')}
            onSubmit={payload => saveEntry(payload, editing?.id ?? null, 'vehicle')}
            onCancel={() => { setShowForm(false); setEditing(null); }} saving={saving} />
        </section>}

        <FinanceLedgerTable scope="vehicle" entries={summary.entries} onExport={exportDossier}
          onEdit={item => { setEditing(item); setShowForm(true); }}
          onPay={markPaid} onDuplicate={item => saveEntry({ ...item, id: undefined, description: `${item.description} (cópia)` }, null, 'vehicle')}
          onDelete={item => removeEntry(item, 'vehicle')} />
      </div>}
  </div>;
}

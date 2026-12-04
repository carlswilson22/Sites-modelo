/**
 * packages/merchant-core/src/pages/ClientsView.jsx
 * CRM de clientes (pacote Expert, contrato Anexo II): cadastro, busca e histórico de cada cliente da loja,
 * reunindo os contatos (leads) e os contratos ligados a ele. CPF sempre mascarado na tela (LGPD).
 * Exclusão e exportação de dados do titular ficam em Auditoria e LGPD.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { storeSync } from '../services/storeSync';
import { maskCPF } from '../utils/masking';
import { clientHistory, normalizeClientInput, searchClients } from '../utils/clients';

const emptyForm = { id: null, name: '', phone: '', email: '', notes: '' };
const readSafe = (storeKey, collection) => { try { return storeSync.getRecords(storeKey, collection); } catch { return []; } };

export function ClientsView({ storeKey }) {
  const [clients, setClients] = useState(() => readSafe(storeKey, 'clients'));
  const [contracts, setContracts] = useState(() => readSafe(storeKey, 'contracts'));
  const [leads, setLeads] = useState(() => { try { return storeSync.getLeads(storeKey); } catch { return []; } });
  const [term, setTerm] = useState('');
  const [form, setForm] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => storeSync.subscribe(storeKey, detail => {
    if (detail.type === 'CLIENTS_UPDATED') setClients(detail.clients);
    if (detail.type === 'CONTRACTS_UPDATED') setContracts(detail.contracts);
    if (detail.type === 'LEADS_UPDATED') setLeads(detail.leads);
  }), [storeKey]);

  const visible = useMemo(() => searchClients(clients, term), [clients, term]);
  const selected = clients.find(client => client.id === selectedId) || null;
  const history = useMemo(() => (selected ? clientHistory(selected, { leads, contracts }) : null), [selected, leads, contracts]);

  const save = event => {
    event.preventDefault();
    const result = normalizeClientInput(form, clients);
    if (result.error) { setError(result.error); return; }
    try {
      const previous = clients.find(client => client.id === form.id) || {};
      const records = storeSync.saveRecord(storeKey, 'clients', { ...previous, ...result.client });
      setClients(records);
      setSelectedId(records[0].id);
      setForm(null);
      setError('');
      setFeedback(form.id ? 'Cadastro atualizado.' : 'Cliente cadastrado.');
    } catch {
      setError('Não foi possível salvar o cliente neste navegador.');
    }
  };

  const field = 'mt-1 w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-slate-900';
  return <section aria-labelledby="clients-title" className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 id="clients-title" className="text-2xl font-bold text-slate-900">Clientes</h1>
        <p className="text-sm text-slate-600">{clients.length} cliente(s). Contatos e contratos aparecem no histórico de cada um.</p>
      </div>
      <button type="button" onClick={() => { setForm({ ...emptyForm }); setError(''); setFeedback(''); }} className="min-h-11 rounded-xl bg-blue-600 px-4 font-semibold text-white">Novo cliente</button>
    </header>

    {feedback && <p role="status" className="text-sm text-emerald-700">{feedback}</p>}
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}

    {form && <form onSubmit={save} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2" aria-label={form.id ? 'Editar cliente' : 'Novo cliente'}>
      <label className="text-sm text-slate-700">Nome *<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={field} /></label>
      <label className="text-sm text-slate-700">Telefone com DDD *<input required value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} className={field} inputMode="tel" /></label>
      <label className="text-sm text-slate-700">E-mail<input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className={field} /></label>
      <label className="text-sm text-slate-700 sm:col-span-2">Observações<textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className={`${field} min-h-20 py-2`} maxLength={1000} /></label>
      <p className="text-xs text-slate-500 sm:col-span-2">CPF e endereço são pedidos na emissão do contrato e ficam mascarados na tela.</p>
      <div className="flex gap-3 sm:col-span-2">
        <button type="submit" className="min-h-11 rounded-xl bg-blue-600 px-4 font-semibold text-white">Salvar</button>
        <button type="button" onClick={() => setForm(null)} className="min-h-11 rounded-xl border border-slate-300 px-4 text-slate-700">Cancelar</button>
      </div>
    </form>}

    <label className="block text-sm text-slate-700">Buscar por nome, telefone ou e-mail
      <input type="search" value={term} onChange={e => setTerm(e.target.value)} className={field} placeholder="Ex.: Maria ou 61 9..." />
    </label>

    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <ul className="space-y-2" aria-label="Lista de clientes">
        {visible.length === 0 && <li className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">{clients.length ? 'Nenhum cliente encontrado.' : 'Nenhum cliente ainda. Eles também são criados ao emitir um contrato.'}</li>}
        {visible.map(client => <li key={client.id}>
          <button type="button" aria-pressed={client.id === selectedId} onClick={() => setSelectedId(client.id)} className={`w-full min-h-11 rounded-xl border p-3 text-left ${client.id === selectedId ? 'border-blue-600 bg-blue-50' : 'border-slate-200 bg-white hover:border-slate-400'}`}>
            <span className="block font-semibold text-slate-900">{client.name}</span>
            <span className="block text-sm text-slate-600">{[client.phone, client.email].filter(Boolean).join(' · ')}</span>
          </button>
        </li>)}
      </ul>

      {selected && history && <article aria-labelledby="client-detail" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="client-detail" className="text-xl font-bold text-slate-900">{selected.name}</h2>
            <p className="text-sm text-slate-600">{[selected.phone, selected.email, selected.cpfMasked ? `CPF ${maskCPF(selected.cpfMasked)}` : ''].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" onClick={() => setForm({ id: selected.id, name: selected.name || '', phone: selected.phone || '', email: selected.email || '', notes: selected.notes || '' })} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm text-slate-700">Editar</button>
        </div>
        {selected.notes && <p className="text-sm text-slate-700">{selected.notes}</p>}
        <div>
          <h3 className="font-semibold text-slate-900">Contatos ({history.leads.length})</h3>
          {history.leads.length ? <ul className="mt-2 space-y-1 text-sm text-slate-700">{history.leads.map(lead => <li key={lead.id}>{lead.vehicleTitle || lead.vehicle_title || 'Contato geral'} · {lead.status || 'novo'}</li>)}</ul> : <p className="text-sm text-slate-500">Nenhum contato com este telefone ou e-mail.</p>}
        </div>
        <div>
          <h3 className="font-semibold text-slate-900">Contratos ({history.contracts.length})</h3>
          {history.contracts.length ? <ul className="mt-2 space-y-1 text-sm text-slate-700">{history.contracts.map(contract => <li key={contract.id}>{contract.code} · {contract.typeLabel} · {contract.vehicleTitle} · {contract.date}</li>)}</ul> : <p className="text-sm text-slate-500">Nenhum contrato emitido.</p>}
        </div>
      </article>}
    </div>
  </section>;
}

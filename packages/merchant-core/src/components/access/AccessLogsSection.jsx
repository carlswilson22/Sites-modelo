import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, History } from 'lucide-react';
import { EVENT_LABELS, formatAccessDateTime } from '../../utils/accessControl';

export function AccessLogsSection({ logsData, users, onQueryLogs, loadingLogs }) {
  const [action, setAction] = useState('');
  const [userId, setUserId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const items = logsData?.items || [];
  const page = logsData?.page || 1;
  const totalPages = logsData?.totalPages || 1;
  const allowedActions = logsData?.filters?.allowedActions || Object.entries(EVENT_LABELS).map(([code, label]) => ({ code, label }));

  const runFilter = (nextPage = 1) => {
    onQueryLogs({
      page: nextPage,
      limit: 20,
      ...(action ? { action } : {}),
      ...(userId ? { userId } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {})
    });
  };

  const clearFilters = () => {
    setAction('');
    setUserId('');
    setFrom('');
    setTo('');
    onQueryLogs({ page: 1, limit: 20 });
  };

  return (
    <section aria-labelledby="access-logs-heading" className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <History className="w-5 h-5 text-blue-400" aria-hidden="true" />
          <h2 id="access-logs-heading" className="text-lg font-bold text-white">Histórico de acessos e eventos de segurança</h2>
        </div>
        <p className="text-sm text-slate-300">
          Visível exclusivamente ao Proprietário (somente leitura). Registra logins, falhas, bloqueios, expirações por inatividade, trocas de senha e alterações de contas.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <select
          aria-label="Filtrar histórico por usuário"
          value={userId}
          onChange={e => setUserId(e.target.value)}
          className="min-h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
        >
          <option value="">Todos os usuários</option>
          {users.map(u => (
            <option key={u.id} value={String(u.id)}>{u.name}</option>
          ))}
        </select>

        <select
          aria-label="Filtrar histórico por tipo de evento"
          value={action}
          onChange={e => setAction(e.target.value)}
          className="min-h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
        >
          <option value="">Todos os eventos</option>
          {allowedActions.map(item => (
            <option key={item.code} value={item.code}>{item.label}</option>
          ))}
        </select>

        <input
          type="date"
          aria-label="Data inicial"
          value={from}
          onChange={e => setFrom(e.target.value)}
          className="min-h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
        />

        <input
          type="date"
          aria-label="Data final"
          value={to}
          onChange={e => setTo(e.target.value)}
          className="min-h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
        />

        <div className="flex gap-2">
          <button
            type="button"
            disabled={loadingLogs}
            onClick={() => runFilter(1)}
            className="flex-1 min-h-10 rounded-xl bg-blue-600 hover:bg-blue-500 px-3 text-xs font-semibold text-white"
          >
            Filtrar
          </button>
          <button
            type="button"
            disabled={loadingLogs}
            onClick={clearFilters}
            className="min-h-10 rounded-xl border border-slate-700 hover:bg-slate-800 px-3 text-xs text-slate-300"
          >
            Limpar
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-slate-400 py-4 text-center">Nenhum evento encontrado para o período e filtros selecionados.</p>
      ) : (
        <div className="space-y-2.5">
          {items.map(item => (
            <div key={item.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-slate-100">{item.actionLabel || EVENT_LABELS[item.action] || item.action}</strong>
                <span className="text-slate-400">{formatAccessDateTime(item.createdAt)}</span>
              </div>
              <p className="text-slate-300">
                Ator: <strong>{item.userName}</strong> ({item.userRole}) • IP mascarado: <code>{item.maskedIp}</code>
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between pt-2 text-xs text-slate-300">
        <span>Total: {logsData?.total || 0} registro(s) • Página {page} de {totalPages}</span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1 || loadingLogs}
            onClick={() => runFilter(page - 1)}
            className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 disabled:opacity-45"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Anterior
          </button>
          <button
            type="button"
            disabled={page >= totalPages || loadingLogs}
            onClick={() => runFilter(page + 1)}
            className="min-h-9 inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 disabled:opacity-45"
          >
            Próxima
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

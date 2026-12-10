import React, { useState } from 'react';
import { Clock, Laptop, LogOut, ShieldOff } from 'lucide-react';
import { ROLE_LABELS, formatAccessDateTime, formatIdleCountdown } from '../../utils/accessControl';

export function AccessSessionsSection({
  actorRole,
  sessions,
  onRevokeSession,
  onRevokeOthers
}) {
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const scopeHint = actorRole === 'proprietario'
    ? 'Você visualiza e pode encerrar suas próprias sessões e as de todos os usuários da loja.'
    : actorRole === 'gerente'
      ? 'Você visualiza e gerencia suas próprias sessões e as de Gerentes e Atendentes.'
      : 'Você visualiza e gerencia apenas suas próprias sessões ativas.';

  const hasOtherOwnSessions = sessions.some(s => !s.isCurrent);

  const handleRevoke = async session => {
    const label = session.isCurrent
      ? 'Esta é a sua sessão atual. Encerrá-la fará logout imediato neste dispositivo. Continuar?'
      : `Encerrar a sessão de ${session.userName} (${session.deviceLabel})?`;
    if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(label)) return;
    setFeedback(null);
    setBusyId(session.id);
    try {
      const res = await onRevokeSession(session.id);
      setFeedback({ type: 'success', text: res?.message || 'Sessão encerrada.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Não foi possível encerrar a sessão.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeOthers = async () => {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function' &&
      !window.confirm('Encerrar todas as outras sessões da sua conta mantendo apenas esta sessão atual?')) return;
    setFeedback(null);
    setBusyId('revoke-others');
    try {
      const res = await onRevokeOthers();
      setFeedback({ type: 'success', text: res?.message || 'Outras sessões encerradas.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Não foi possível encerrar as outras sessões.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="access-sessions-heading" className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Laptop className="w-5 h-5 text-blue-400" aria-hidden="true" />
            <h2 id="access-sessions-heading" className="text-lg font-bold text-white">Sessões ativas e dispositivos conectados</h2>
          </div>
          <p className="text-sm text-slate-300">{scopeHint}</p>
        </div>

        <button
          type="button"
          disabled={!hasOtherOwnSessions || busyId === 'revoke-others'}
          onClick={handleRevokeOthers}
          className="min-h-10 inline-flex items-center gap-2 rounded-xl border border-rose-700/60 bg-rose-950/40 hover:bg-rose-900/50 disabled:opacity-45 px-4 py-2 text-xs font-semibold text-rose-200 shrink-0"
        >
          <ShieldOff className="w-4 h-4" aria-hidden="true" />
          Encerrar todas as outras sessões
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border p-3 text-sm ${
            feedback.type === 'error'
              ? 'border-rose-500/50 bg-rose-950/50 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {sessions.length === 0 ? (
        <p className="text-sm text-slate-400 py-3">Nenhuma sessão ativa encontrada neste escopo.</p>
      ) : (
        <div className="space-y-3">
          {sessions.map(session => (
            <div
              key={session.id}
              data-session-row={session.id}
              className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-white">{session.deviceLabel}</strong>
                  {session.isCurrent && (
                    <span className="rounded-full border border-blue-500/50 bg-blue-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-blue-200">
                      Sessão atual
                    </span>
                  )}
                  {actorRole !== 'atendente' && (
                    <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] text-slate-300">
                      {session.userName} ({ROLE_LABELS[session.userRole] || session.userRole})
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300">
                  IP mascarado: <code className="text-slate-200">{session.maskedIp}</code> • Início: {formatAccessDateTime(session.createdAt)} • Última atividade: {formatAccessDateTime(session.lastSeenAt)}
                </p>
                <p className="text-[11px] text-amber-300 inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  Expira em {formatIdleCountdown(session.idleRemainingSeconds)} se permanecer ociosa
                </p>
              </div>

              <button
                type="button"
                disabled={busyId === session.id}
                onClick={() => handleRevoke(session)}
                className="min-h-9 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-rose-200 shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Encerrar sessão
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

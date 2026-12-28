/**
 * packages/merchant-core/src/pages/AccessView.jsx
 * Aba "Acessos" do Painel do Lojista (módulo Core access_control, sempre ativo).
 * Reutilizada pelos 3 visuais sem alterar nem expor dados no site público.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Clock, KeyRound, Lock, RefreshCw, ShieldCheck, Table2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiClient } from '../services/apiClient';
import {
  ROLE_LABELS,
  buildDemoPermissionMatrix,
  formatAccessDateTime,
  validateStrongPassword
} from '../utils/accessControl';
import { ProvisionalPasswordModal } from '../components/access/ProvisionalPasswordModal';
import { AccessUsersSection } from '../components/access/AccessUsersSection';
import { AccessSessionsSection } from '../components/access/AccessSessionsSection';
import { AccessLogsSection } from '../components/access/AccessLogsSection';

export function AccessView({ storeKey = 'default', onDirtyChange }) {
  const { user, role, isDemoMode, logout, markPasswordChanged } = useAuth();
  const isOwner = role === 'proprietario';
  const canManageUsers = role === 'proprietario' || role === 'gerente';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [overview, setOverview] = useState(null);
  const [usersData, setUsersData] = useState({ users: [], capacity: null, manageableRoles: ['gerente', 'atendente'] });
  const [sessions, setSessions] = useState([]);
  const [logsData, setLogsData] = useState(null);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [provisionalModal, setProvisionalModal] = useState(null);
  const [ownPwd, setOwnPwd] = useState({ current: '', next: '', confirm: '', revokeOthers: true });
  const [pwdStatus, setPwdStatus] = useState(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const ov = await apiClient.getAccessOverview(storeKey, user);
      setOverview(ov);

      if (canManageUsers) {
        const sessRes = await apiClient.getAccessSessions(storeKey, user);
        setSessions(sessRes?.sessions || []);
        const uRes = await apiClient.getAccessUsers(storeKey, user);
        setUsersData(uRes);
      } else {
        setSessions([]);
        setUsersData({ users: [], capacity: null, manageableRoles: [] });
      }

      if (isOwner) {
        const lRes = await apiClient.getAccessLogs(storeKey, user, { page: 1, limit: 20 });
        setLogsData(lRes);
      } else {
        setLogsData(null);
      }
    } catch (err) {
      setError(err?.message || 'Não foi possível carregar os dados de acessos e sessões.');
    } finally {
      setLoading(false);
    }
  }, [storeKey, user, canManageUsers, isOwner]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleOwnPasswordSubmit = async event => {
    event.preventDefault();
    setPwdStatus(null);
    if (!ownPwd.current) {
      setPwdStatus({ type: 'error', text: 'Informe sua senha atual.' });
      return;
    }
    const weak = validateStrongPassword(ownPwd.next, 10);
    if (weak) {
      setPwdStatus({ type: 'error', text: weak });
      return;
    }
    if (ownPwd.next !== ownPwd.confirm) {
      setPwdStatus({ type: 'error', text: 'A confirmação da nova senha não confere.' });
      return;
    }
    if (ownPwd.next === ownPwd.current) {
      setPwdStatus({ type: 'error', text: 'A nova senha deve ser diferente da atual.' });
      return;
    }

    setSavingPwd(true);
    try {
      const res = await apiClient.changePassword(
        ownPwd.current,
        ownPwd.next,
        ownPwd.confirm,
        ownPwd.revokeOthers,
        storeKey,
        user
      );
      markPasswordChanged();
      setOwnPwd({ current: '', next: '', confirm: '', revokeOthers: true });
      onDirtyChange?.(false);
      setPwdStatus({ type: 'success', text: res?.message || 'Sua senha foi alterada com sucesso.' });
      await loadAll();
    } catch (err) {
      setPwdStatus({ type: 'error', text: err?.message || 'Não foi possível alterar a sua senha.' });
    } finally {
      setSavingPwd(false);
    }
  };

  const handleCreateUser = async payload => {
    const res = await apiClient.createAccessUser(storeKey, user, payload);
    setProvisionalModal({
      title: 'Usuário criado com senha provisória',
      userName: res.user.name,
      userEmail: res.user.email,
      temporaryPassword: res.temporaryPassword
    });
    await loadAll();
    return res;
  };

  const handleUpdateUser = async (userId, payload) => {
    const res = await apiClient.updateAccessUser(storeKey, user, userId, payload);
    await loadAll();
    return res;
  };

  const handleResetPassword = async userId => {
    const res = await apiClient.resetAccessUserPassword(storeKey, user, userId);
    setProvisionalModal({
      title: 'Nova senha provisória gerada',
      userName: res.user.name,
      userEmail: res.user.email,
      temporaryPassword: res.temporaryPassword
    });
    await loadAll();
    return res;
  };

  const handleRevokeSession = async sessionId => {
    const res = await apiClient.revokeAccessSession(storeKey, user, sessionId);
    if (res?.revokedCurrent) {
      await logout();
      return res;
    }
    await loadAll();
    return res;
  };

  const handleRevokeOthers = async () => {
    const res = await apiClient.revokeOtherAccessSessions(storeKey, user);
    await loadAll();
    return res;
  };

  const handleQueryLogs = async filters => {
    setLoadingLogs(true);
    try {
      const res = await apiClient.getAccessLogs(storeKey, user, filters);
      setLogsData(res);
    } catch (err) {
      setError(err?.message || 'Não foi possível atualizar o histórico de acessos.');
    } finally {
      setLoadingLogs(false);
    }
  };

  const account = overview?.account || user || {};
  const matrix = canManageUsers ? (overview?.permissionMatrix || buildDemoPermissionMatrix()) : [];

  return (
    <div className="space-y-6 text-slate-100">
      <ProvisionalPasswordModal modal={provisionalModal} onClose={() => setProvisionalModal(null)} />

      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-6 h-6 text-blue-400" aria-hidden="true" />
            <h1 className="text-2xl font-bold text-white">Acessos</h1>
            {isDemoMode && (
              <span className="rounded-full border border-blue-500/40 bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-medium text-blue-200">
                Demonstração
              </span>
            )}
          </div>
          <p className="text-sm text-slate-300">
            {canManageUsers
              ? 'Controle de equipe, troca de senha, sessões ativas e transparência de permissões do painel da loja.'
              : 'Dados da sua conta e alteração de senha do painel da loja.'}
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={loadAll}
          className="min-h-10 inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 self-start"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Atualizar
        </button>
      </header>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-500/50 bg-rose-950/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadAll}
            className="min-h-10 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-semibold text-white shrink-0"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {loading && !overview ? (
        <div role="status" className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-300">
          Carregando configurações de acesso e sessões…
        </div>
      ) : (
        <>
          {/* Minha conta e segurança pessoal (todos os perfis) */}
          <section aria-labelledby="access-my-account-heading" className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" aria-hidden="true" />
                  <h2 id="access-my-account-heading" className="text-lg font-bold text-white">Minha conta e segurança pessoal</h2>
                </div>
                <p className="text-sm text-slate-300">
                  Conectado como <strong>{account.name}</strong> ({account.email}) • Perfil: <strong>{ROLE_LABELS[account.role] || account.role}</strong> • Último acesso: {formatAccessDateTime(account.lastLoginAt)}
                </p>
              </div>

              <div className="rounded-xl border border-amber-500/40 bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-200 inline-flex items-center gap-2 self-start">
                <Clock className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                <span>Sessão encerra automaticamente após <strong>10 minutos</strong> de inatividade.</span>
              </div>
            </div>

            {pwdStatus && (
              <div
                role={pwdStatus.type === 'error' ? 'alert' : 'status'}
                className={`rounded-xl border p-3.5 text-sm ${
                  pwdStatus.type === 'error'
                    ? 'border-rose-500/50 bg-rose-950/50 text-rose-200'
                    : 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                }`}
              >
                {pwdStatus.text}
              </div>
            )}

            <form onSubmit={handleOwnPasswordSubmit} className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Lock className="w-4 h-4 text-blue-400" aria-hidden="true" />
                <span>Alterar minha senha</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="block space-y-1 text-xs">
                  <span className="text-slate-300 font-medium">Senha atual</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={ownPwd.current}
                    onChange={e => { setOwnPwd(p => ({ ...p, current: e.target.value })); onDirtyChange?.(true); }}
                    className="w-full min-h-10 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-300 font-medium">Nova senha</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={ownPwd.next}
                    onChange={e => { setOwnPwd(p => ({ ...p, next: e.target.value })); onDirtyChange?.(true); }}
                    className="w-full min-h-10 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-300 font-medium">Confirmar nova senha</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={ownPwd.confirm}
                    onChange={e => { setOwnPwd(p => ({ ...p, confirm: e.target.value })); onDirtyChange?.(true); }}
                    className="w-full min-h-10 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white"
                  />
                </label>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ownPwd.revokeOthers}
                    onChange={e => setOwnPwd(p => ({ ...p, revokeOthers: e.target.checked }))}
                  />
                  <span>Encerrar automaticamente todas as outras sessões após alterar a senha</span>
                </label>

                <button
                  type="submit"
                  disabled={savingPwd}
                  className="min-h-10 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-5 py-2 text-xs font-semibold text-white"
                >
                  {savingPwd ? 'Alterando senha…' : 'Salvar nova senha'}
                </button>
              </div>
            </form>
          </section>

          {/* Usuários do painel (somente proprietário e gerente) */}
          {canManageUsers && (
            <AccessUsersSection
              actor={user}
              users={usersData.users || []}
              capacity={usersData.capacity}
              manageableRoles={usersData.manageableRoles || ['gerente', 'atendente']}
              onCreateUser={handleCreateUser}
              onUpdateUser={handleUpdateUser}
              onResetPassword={handleResetPassword}
              onFormDirtyChange={onDirtyChange}
            />
          )}

          {/* Sessões ativas e dispositivos conectados (somente proprietário e gerente) */}
          {canManageUsers && (
            <AccessSessionsSection
              actorRole={role}
              sessions={sessions}
              onRevokeSession={handleRevokeSession}
              onRevokeOthers={handleRevokeOthers}
            />
          )}

          {/* Histórico de acessos e segurança (exclusivo proprietário) */}
          {isOwner && (
            <AccessLogsSection
              logsData={logsData}
              users={usersData.users || []}
              onQueryLogs={handleQueryLogs}
              loadingLogs={loadingLogs}
            />
          )}

          {/* Matriz de permissões por perfil (somente leitura; exclusivo proprietário e gerente) */}
          {canManageUsers && (
          <section aria-labelledby="access-matrix-heading" className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <Table2 className="w-5 h-5 text-blue-400" aria-hidden="true" />
                <h2 id="access-matrix-heading" className="text-lg font-bold text-white">Matriz de permissões por perfil (somente leitura)</h2>
              </div>
              <p className="text-sm text-slate-300">
                Regras aplicadas pelo servidor: até <strong>30 usuários ativos</strong> por loja, expiração automática após <strong>10 minutos</strong> de inatividade e bloqueio de contas com senha provisória até a troca.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-4 font-semibold">Área / Recurso</th>
                    <th className="py-2.5 px-3 font-semibold text-amber-300">Proprietário</th>
                    <th className="py-2.5 px-3 font-semibold text-blue-300">Gerente</th>
                    <th className="py-2.5 pl-3 font-semibold text-slate-200">Atendente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {matrix.map(row => (
                    <tr key={row.area} className="align-top">
                      <td className="py-3 pr-4">
                        <strong className="block text-slate-100">{row.area}</strong>
                        <span className="text-slate-400">{row.description}</span>
                      </td>
                      <td className="py-3 px-3 text-slate-200">{row.proprietario}</td>
                      <td className="py-3 px-3 text-slate-300">{row.gerente}</td>
                      <td className="py-3 pl-3 text-slate-400">{row.atendente}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          )}
        </>
      )}
    </div>
  );
}

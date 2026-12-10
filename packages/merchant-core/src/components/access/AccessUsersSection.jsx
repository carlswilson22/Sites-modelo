import React, { useMemo, useState } from 'react';
import { Ban, CheckCircle2, KeyRound, Pencil, Plus, Search, Shield, UserCheck, Users } from 'lucide-react';
import {
  MAX_ACTIVE_USERS,
  ROLE_LABELS,
  formatAccessDateTime,
  isValidEmailInput,
  validateStrongPassword,
  validateUserNameInput
} from '../../utils/accessControl';

const ROLE_BADGE = {
  proprietario: 'bg-amber-950/60 text-amber-300 border-amber-700/60',
  gerente: 'bg-blue-950/60 text-blue-300 border-blue-700/60',
  atendente: 'bg-slate-800 text-slate-200 border-slate-700'
};

function userStatusMeta(user) {
  if (!user.active) return { label: 'Desativado', className: 'bg-rose-950/60 text-rose-300 border-rose-700/60' };
  if (user.mustChangePassword) return { label: 'Provisório (aguarda troca)', className: 'bg-amber-950/60 text-amber-300 border-amber-700/60' };
  return { label: 'Ativo', className: 'bg-emerald-950/60 text-emerald-300 border-emerald-700/60' };
}

export function AccessUsersSection({
  actor,
  users,
  capacity,
  manageableRoles,
  onCreateUser,
  onUpdateUser,
  onResetPassword,
  onFormDirtyChange
}) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [formMode, setFormMode] = useState(null); // null | 'create' | 'edit'
  const [editingUser, setEditingUser] = useState(null);
  const [formData, setFormData] = useState({ name: '', email: '', role: 'atendente', autoPassword: true, password: '' });
  const [formError, setFormError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [actionFeedback, setActionFeedback] = useState(null);

  const activeCount = capacity?.activeCount ?? users.filter(u => u.active).length;
  const maxActive = capacity?.maxActiveUsers ?? MAX_ACTIVE_USERS;
  const atLimit = activeCount >= maxActive;

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter(u => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter === 'inactive' && u.active) return false;
      if (statusFilter === 'active' && (!u.active || u.mustChangePassword)) return false;
      if (statusFilter === 'provisional' && (!u.active || !u.mustChangePassword)) return false;
      if (q && !u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  const openCreate = () => {
    setActionFeedback(null);
    setFormError('');
    setEditingUser(null);
    setFormData({
      name: '',
      email: '',
      role: manageableRoles.includes('atendente') ? 'atendente' : manageableRoles[0],
      autoPassword: true,
      password: ''
    });
    setFormMode('create');
    onFormDirtyChange?.(false);
  };

  const openEdit = row => {
    setActionFeedback(null);
    setFormError('');
    setEditingUser(row);
    setFormData({ name: row.name, email: row.email, role: row.role, autoPassword: true, password: '' });
    setFormMode('edit');
    onFormDirtyChange?.(false);
  };

  const closeForm = () => {
    setFormMode(null);
    setEditingUser(null);
    setFormError('');
    onFormDirtyChange?.(false);
  };

  const handleField = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    onFormDirtyChange?.(true);
  };

  const handleSubmitForm = async event => {
    event.preventDefault();
    setFormError('');
    const nameErr = validateUserNameInput(formData.name);
    if (nameErr) { setFormError(nameErr); return; }
    if (!isValidEmailInput(formData.email)) { setFormError('Informe um e-mail válido.'); return; }
    if (formMode === 'create' && !formData.autoPassword) {
      const weak = validateStrongPassword(formData.password, 10);
      if (weak) { setFormError(weak); return; }
    }

    setBusyId(formMode === 'edit' ? editingUser.id : 'create');
    try {
      if (formMode === 'create') {
        await onCreateUser({
          name: formData.name.trim(),
          email: formData.email.trim().toLowerCase(),
          role: formData.role,
          ...(formData.autoPassword ? {} : { password: formData.password })
        });
        closeForm();
      } else if (formMode === 'edit' && editingUser) {
        const payload = {
          name: formData.name.trim(),
          email: formData.email.trim().toLowerCase(),
          version: editingUser.version,
          ...(editingUser.id === actor?.id ? {} : { role: formData.role })
        };
        const res = await onUpdateUser(editingUser.id, payload);
        setActionFeedback({ type: 'success', text: res?.message || 'Usuário atualizado.' });
        closeForm();
      }
    } catch (err) {
      setFormError(err?.message || 'Não foi possível salvar os dados do usuário.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async row => {
    const activating = !row.active;
    const msg = activating
      ? `Deseja reativar a conta de ${row.name} (${row.email})?`
      : `Deseja desativar ${row.name}? Todas as sessões ativas deste colaborador serão encerradas imediatamente.`;
    if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(msg)) return;
    setActionFeedback(null);
    setBusyId(row.id);
    try {
      const res = await onUpdateUser(row.id, { active: activating, version: row.version });
      setActionFeedback({ type: 'success', text: res?.message || 'Status do usuário atualizado.' });
    } catch (err) {
      setActionFeedback({ type: 'error', text: err?.message || 'Não foi possível alterar o status.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleReset = async row => {
    const msg = `Gerar nova senha provisória para ${row.name}? Todas as sessões ativas desse usuário serão encerradas e ele precisará trocar a senha no próximo acesso.`;
    if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(msg)) return;
    setActionFeedback(null);
    setBusyId(row.id);
    try {
      await onResetPassword(row.id);
    } catch (err) {
      setActionFeedback({ type: 'error', text: err?.message || 'Não foi possível redefinir a senha.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="access-users-heading" className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-blue-400" aria-hidden="true" />
            <h2 id="access-users-heading" className="text-lg font-bold text-white">Usuários do painel</h2>
          </div>
          <p className="text-sm text-slate-300">
            {actor?.role === 'gerente'
              ? 'Você visualiza toda a equipe e gerencia exclusivamente contas de Gerente e Atendente.'
              : 'Crie contas com senha provisória de exibição única, altere perfis e desative acessos sem perder o histórico.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs space-y-1 min-w-[190px]">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">Capacidade da loja</span>
              <strong data-testid="users-capacity-counter" className={atLimit ? 'text-rose-300' : 'text-emerald-300'}>
                {activeCount} / {maxActive} usuários ativos
              </strong>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden" aria-hidden="true">
              <div
                className={`h-full transition-all ${atLimit ? 'bg-rose-500' : 'bg-blue-500'}`}
                style={{ width: `${Math.min(100, Math.round((activeCount / maxActive) * 100))}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            disabled={atLimit}
            onClick={openCreate}
            className="min-h-11 inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2.5 text-sm font-semibold text-white"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Novo usuário
          </button>
        </div>
      </div>

      {atLimit && (
        <div role="status" className="rounded-xl border border-amber-500/40 bg-amber-950/40 p-3.5 text-xs text-amber-200">
          Limite máximo de <strong>{maxActive} usuários ativos</strong> atingido. Desative uma conta existente para liberar vaga antes de criar ou reativar outro acesso.
        </div>
      )}

      {actionFeedback && (
        <div
          role={actionFeedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border p-3.5 text-sm ${
            actionFeedback.type === 'error'
              ? 'border-rose-500/50 bg-rose-950/50 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
          }`}
        >
          {actionFeedback.text}
        </div>
      )}

      {formMode && (
        <form onSubmit={handleSubmitForm} className="rounded-xl border border-blue-500/30 bg-slate-950/80 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">
              {formMode === 'create' ? 'Cadastrar novo usuário' : `Editar usuário: ${editingUser?.name}`}
            </h3>
            <button type="button" onClick={closeForm} className="text-xs text-slate-400 hover:text-white underline">
              Cancelar
            </button>
          </div>

          {formError && (
            <div role="alert" className="rounded-lg border border-rose-500/50 bg-rose-950/60 p-3 text-xs text-rose-200">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block space-y-1 text-xs">
              <span className="text-slate-300 font-medium">Nome completo</span>
              <input
                type="text"
                required
                value={formData.name}
                onChange={e => handleField('name', e.target.value)}
                className="w-full min-h-10 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-300 font-medium">E-mail de acesso</span>
              <input
                type="email"
                required
                value={formData.email}
                onChange={e => handleField('email', e.target.value)}
                className="w-full min-h-10 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-300 font-medium">Perfil</span>
              <select
                value={formData.role}
                disabled={formMode === 'edit' && editingUser?.id === actor?.id}
                onChange={e => handleField('role', e.target.value)}
                className="w-full min-h-10 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white disabled:opacity-60"
              >
                {manageableRoles.map(role => (
                  <option key={role} value={role}>{ROLE_LABELS[role] || role}</option>
                ))}
              </select>
            </label>
          </div>

          {formMode === 'create' && (
            <div className="space-y-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.autoPassword}
                  onChange={e => handleField('autoPassword', e.target.checked)}
                />
                <span>Gerar senha provisória forte automaticamente no servidor (recomendado)</span>
              </label>

              {!formData.autoPassword && (
                <label className="block space-y-1 text-xs max-w-md">
                  <span className="text-slate-300 font-medium">Senha provisória inicial (mín. 10 chars, maiúscula, minúscula e número)</span>
                  <input
                    type="password"
                    required
                    value={formData.password}
                    onChange={e => handleField('password', e.target.value)}
                    className="w-full min-h-10 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-white"
                  />
                </label>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={closeForm}
              className="min-h-10 rounded-xl border border-slate-700 px-4 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busyId !== null}
              className="min-h-10 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-5 text-xs font-semibold text-white"
            >
              {busyId !== null ? 'Salvando…' : formMode === 'create' ? 'Criar usuário e gerar senha' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      )}

      {/* Filtros */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="relative block">
          <span className="sr-only">Buscar usuário por nome ou e-mail</span>
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por nome ou e-mail..."
            className="w-full min-h-10 rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 text-sm text-white"
          />
        </label>

        <select
          aria-label="Filtrar por perfil"
          value={roleFilter}
          onChange={e => setRoleFilter(e.target.value)}
          className="min-h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white"
        >
          <option value="">Todos os perfis</option>
          <option value="proprietario">Proprietário</option>
          <option value="gerente">Gerente</option>
          <option value="atendente">Atendente</option>
        </select>

        <select
          aria-label="Filtrar por status"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="min-h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white"
        >
          <option value="">Todos os status</option>
          <option value="active">Ativo</option>
          <option value="provisional">Provisório (aguarda troca)</option>
          <option value="inactive">Desativado</option>
        </select>
      </div>

      {/* Lista responsiva */}
      {filteredUsers.length === 0 ? (
        <p className="text-sm text-slate-400 py-4 text-center">Nenhum usuário encontrado para os filtros informados.</p>
      ) : (
        <div className="space-y-3">
          {filteredUsers.map(row => {
            const status = userStatusMeta(row);
            const isSelf = Number(row.id) === Number(actor?.id);
            const protectedOwner = actor?.role === 'gerente' && row.role === 'proprietario';
            return (
              <div
                key={row.id}
                data-user-row={row.email}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm text-white truncate">{row.name}</strong>
                    {isSelf && (
                      <span className="rounded-full border border-emerald-700/60 bg-emerald-950/60 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                        Você
                      </span>
                    )}
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${ROLE_BADGE[row.role] || ROLE_BADGE.atendente}`}>
                      {ROLE_LABELS[row.role] || row.role}
                    </span>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${status.className}`}>
                      {status.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 break-all">{row.email}</p>
                  <p className="text-[11px] text-slate-400">
                    Criado em {formatAccessDateTime(row.createdAt)} • Último acesso: {formatAccessDateTime(row.lastLoginAt)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {protectedOwner ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-400">
                      <Shield className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                      Protegido (Proprietário)
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        className="min-h-9 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        Editar
                      </button>

                      {!isSelf && row.active && (
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => handleReset(row)}
                          className="min-h-9 inline-flex items-center gap-1.5 rounded-lg border border-amber-700/60 bg-amber-950/40 hover:bg-amber-900/50 px-3 py-1.5 text-xs font-medium text-amber-200"
                        >
                          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                          Redefinir senha
                        </button>
                      )}

                      {!isSelf && (
                        <button
                          type="button"
                          disabled={busyId === row.id || (!row.active && atLimit)}
                          onClick={() => handleToggleActive(row)}
                          className={`min-h-9 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-45 ${
                            row.active
                              ? 'border-rose-700/60 bg-rose-950/40 hover:bg-rose-900/50 text-rose-200'
                              : 'border-emerald-700/60 bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-200'
                          }`}
                        >
                          {row.active ? <Ban className="w-3.5 h-3.5" aria-hidden="true" /> : <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />}
                          {row.active ? 'Desativar' : 'Reativar'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/**
 * packages/merchant-core/src/components/common/ProvisionalPasswordGate.jsx
 * Tela obrigatória para contas com senha provisória (mustChangePassword = true)
 * concluírem a troca antes de acessar qualquer funcionalidade do painel.
 */
import React, { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { validateStrongPassword } from '../../utils/accessControl';
import { accountFocus, getAccountTheme } from './accountThemes';

export function ProvisionalPasswordGate({ storeKey, dealership }) {
  const { user, logout, markPasswordChanged } = useAuth();
  const theme = getAccountTheme(storeKey);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async event => {
    event.preventDefault();
    setError('');
    if (!currentPassword) {
      setError('Informe a senha provisória atual.');
      return;
    }
    const weak = validateStrongPassword(newPassword, 10);
    if (weak) {
      setError(weak);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('A confirmação da nova senha não confere.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('A nova senha deve ser diferente da senha provisória.');
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.changePassword(currentPassword, newPassword, confirmPassword, revokeOthers, storeKey, user);
      markPasswordChanged();
    } catch (err) {
      setError(err?.message || 'Não foi possível concluir a troca da senha provisória.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div data-account-theme={theme.variant} className="min-h-screen bg-slate-950 p-5 text-white flex items-center justify-center">
      <section data-account-card className={`w-full max-w-[520px] border p-6 sm:p-8 space-y-6 ${theme.card}`}>
        <div className="space-y-2">
          <p className={`text-xs uppercase tracking-widest ${theme.accent}`}>
            {dealership?.nome || 'Painel da loja'}
          </p>
          <div className="flex items-center gap-3">
            <KeyRound className="w-6 h-6 text-amber-400 shrink-0" aria-hidden="true" />
            <h1 className={`text-xl sm:text-2xl ${theme.heading}`}>Troca obrigatória de senha</h1>
          </div>
          <p className="text-sm text-slate-300 leading-6">
            Olá, <strong>{user?.name}</strong>. Sua conta está com uma senha provisória e o acesso às demais abas do painel só será liberado após definir uma nova senha pessoal.
          </p>
        </div>

        <div className="rounded-xl border border-slate-700 bg-slate-900/70 p-3.5 text-xs text-slate-300 space-y-1">
          <p className="font-semibold text-slate-100 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            Requisitos da nova senha:
          </p>
          <p>Entre 10 e 128 caracteres, com letras maiúsculas, minúsculas e números, sem espaços.</p>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-500/50 bg-rose-950/60 p-3.5 text-sm text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1.5 text-sm">
            <span className="text-slate-200 font-medium">Senha provisória atual</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              className={`w-full min-h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-white ${accountFocus} ${theme.focus}`}
            />
          </label>

          <label className="block space-y-1.5 text-sm">
            <span className="text-slate-200 font-medium">Nova senha</span>
            <input
              type="password"
              required
              autoComplete="new-password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              className={`w-full min-h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-white ${accountFocus} ${theme.focus}`}
            />
          </label>

          <label className="block space-y-1.5 text-sm">
            <span className="text-slate-200 font-medium">Confirmar nova senha</span>
            <input
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              className={`w-full min-h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-white ${accountFocus} ${theme.focus}`}
            />
          </label>

          <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={revokeOthers}
              onChange={e => setRevokeOthers(e.target.checked)}
              className="mt-0.5 rounded border-slate-600"
            />
            <span>Encerrar automaticamente outras sessões conectadas após definir a nova senha.</span>
          </label>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-11 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white transition-colors"
            >
              {submitting ? 'Salvando nova senha…' : 'Definir senha e entrar no painel'}
            </button>
            <button
              type="button"
              onClick={logout}
              className="min-h-11 rounded-xl border border-slate-700 hover:bg-slate-800 px-4 py-2.5 text-sm text-slate-300"
            >
              Sair
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

import React from 'react';
import { AccountLoginForm } from '../components/common/AccountLoginForm';
import { accountFocus, getAccountTheme } from '../components/common/accountThemes';
import { useAuth } from '../context/AuthContext';

export function LoginView({ onLoginSuccess, onCancel, storeKey, storeName = 'Loja', modelName, staffOnly = true, initialMode = 'login', resetToken = '' }) {
  const theme = getAccountTheme(storeKey);
  const { idleNotice, clearIdleNotice } = useAuth();
  const heading = initialMode === 'reset' ? 'Defina sua nova senha' : staffOnly ? 'Acesso da equipe' : 'Acesse sua conta';
  return <div data-account-theme={theme.variant} className="min-h-screen bg-slate-950 p-5 text-white flex items-center justify-center"><section data-account-card className={`w-full max-w-[480px] border p-6 sm:p-8 space-y-6 ${theme.card}`}>
    <div><p className={`text-xs uppercase tracking-widest ${theme.accent}`}>{storeName}{modelName && <span data-model-attribution className="mt-1 block normal-case tracking-normal">Powered By {modelName}</span>}</p><h1 className={`mt-3 text-2xl ${theme.heading}`}>{heading}</h1></div>
    {idleNotice && (
      <div role="alert" className="rounded-xl border border-amber-500/50 bg-amber-950/60 p-3.5 text-sm text-amber-200 flex items-start justify-between gap-3">
        <span>{idleNotice}</span>
        <button type="button" onClick={clearIdleNotice} className="text-xs underline shrink-0 text-amber-100">Fechar</button>
      </div>
    )}
    <AccountLoginForm staffOnly={staffOnly} theme={theme} onSuccess={onLoginSuccess} initialMode={initialMode} resetToken={resetToken} />
    {onCancel && <button type="button" onClick={onCancel} className={`min-h-11 text-sm underline ${theme.accent} ${accountFocus} ${theme.focus}`}>Voltar para a vitrine</button>}
  </section></div>;
}

/**
 * packages/merchant-core/src/components/layout/MerchantNavbar.jsx
 * Barra superior do Painel do Lojista.
 */
import React from 'react';
import { ShieldCheck, LogOut, ExternalLink, Menu } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';


export function MerchantNavbar({ onToggleMobileMenu, mobileMenuOpen, storeName = 'Loja', modelName, onExitToSite }) {
  const { user, logout, isDemoMode, switchDemoRole } = useAuth();
  const getRoleLabel = (role) => {
    if (role === 'proprietario') return 'Proprietário';
    if (role === 'gerente') return 'Gerente';
    return 'Atendente';
  };

  return (
    <header className="min-h-16 bg-white border-b border-slate-200 px-4 sm:px-6 py-2 flex flex-wrap sm:flex-nowrap gap-2 items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="lg:hidden min-w-11 min-h-11 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Abrir menu de navegação"
          aria-expanded={mobileMenuOpen}
          aria-controls="merchant-navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-bold text-slate-900 text-sm sm:text-base tracking-tight">{storeName}</span>
              {modelName && <span data-model-attribution className="text-xs font-semibold text-slate-600">Powered By {modelName}</span>}
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">Painel de Gestão da Concessionária</p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 sm:gap-4">

        {/* Perfil autenticado da equipe */}
        <div className="flex items-center">
          {isDemoMode && user?.demo ? <label className="flex items-center">
            <span className="sr-only">Perfil de acesso</span>
            <select
              value={user.role}
              onChange={event => switchDemoRole(event.target.value)}
              aria-label="Perfil de acesso"
              className="min-h-11 w-36 rounded-md border border-slate-600 bg-slate-950 px-2 text-sm font-medium text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <option value="proprietario">Proprietário</option>
              <option value="gerente">Gerente</option>
              <option value="atendente">Atendente</option>
            </select>
          </label> : <div className="flex flex-col bg-slate-900/90 border border-slate-700/80 rounded-xl px-2.5 py-1 text-right">
            <span className="text-xs font-semibold text-slate-200">{user?.name || 'Lojista'}</span>
            <span className="text-[10px] text-slate-400 capitalize">{getRoleLabel(user?.role)}</span>
          </div>}

        </div>

        {/* Botão de Retornar ao Site Público */}
        {onExitToSite && (
          <button
            type="button"
            onClick={onExitToSite}
            aria-label="Ver vitrine da loja"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 transition-colors"
            title="Visualizar Site da Loja"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Ver Vitrine</span>
          </button>
        )}

        {/* Botão de Sair */}
        <button
          type="button"
          onClick={logout}
          className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
          title="Encerrar Sessão"
          aria-label="Encerrar Sessão"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}


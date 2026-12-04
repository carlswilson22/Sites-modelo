import React, { useEffect, useId, useState } from 'react';
import { Heart, Menu, X } from 'lucide-react';
import { SiteAccountControls } from './SiteAccountControls';
import './storeInteractions.css';

export function SiteHeader({ currentPage, onNavigate, links, name, modelName, Logo, variant = 'classic', favoritesEnabled = false, favoritesCount = 0, favoritesActive = false }) {
  const [open, setOpen] = useState(false);
  const navigationId = useId();
  const editorial = variant === 'editorial';
  const workspace = variant === 'workspace';

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  const navigate = page => { setOpen(false); onNavigate(page); };
  return <header style={{ backgroundColor: 'var(--store-header)', borderBottom: '1px solid var(--store-border)' }} className={`sticky top-0 z-40 ${editorial ? 'bg-[#050508]/95' : 'bg-slate-950/95'} backdrop-blur-xl ${currentPage === 'sobre-contato' ? '' : 'shadow-lg'}`}>
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center gap-2 sm:gap-4 min-h-16 py-2">
        <a href="../" className="shrink-0 text-xs sm:text-sm text-slate-300 hover:text-white underline underline-offset-4 min-h-11 inline-flex items-center">Modelos</a>
        <button type="button" aria-label={`${name}${modelName ? ` Powered By ${modelName}` : ''}: início`} onClick={() => navigate('home')} className="min-w-0 max-w-full rounded-lg text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300">
          {Logo ? <Logo size="sm" theme="dark" name={name} modelName={modelName} showIcon={false} /> : <span className="text-lg font-bold text-white">{name}{modelName && <span data-model-attribution className="block text-xs">Powered By {modelName}</span>}</span>}
        </button>
        <div className="ml-auto shrink-0"><SiteAccountControls onNavigate={navigate} editorial={editorial} /></div>
        <button type="button" aria-label={open ? 'Fechar menu' : 'Abrir menu'} aria-expanded={open} aria-controls={navigationId} onClick={() => setOpen(value => !value)} className="md:hidden min-w-11 min-h-11 inline-flex items-center justify-center rounded-xl text-white hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
          {open ? <X aria-hidden="true" className="w-5 h-5" /> : <Menu aria-hidden="true" className="w-5 h-5" />}
        </button>
      </div>
      <nav id={navigationId} aria-label="Navegação principal" data-open={open} className="store-mobile-navigation">
        <div className={`flex flex-col md:flex-row md:items-center ${editorial ? 'md:justify-center' : ''} gap-1 pb-3 md:pb-2 max-h-[calc(100dvh-8rem)] overscroll-contain md:max-h-none md:overflow-visible`}>
        {links.map(link => <div key={link.id} className="flex min-w-0 items-center gap-1">
        <button type="button" aria-current={currentPage === link.id ? 'page' : undefined} style={currentPage === link.id ? { backgroundColor: 'var(--store-action)', color: '#fff', borderColor: 'var(--store-action)' } : undefined} onClick={() => navigate(link.id)} className={`min-w-0 min-h-11 flex-1 md:flex-none px-3 sm:px-4 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${editorial ? `border-l-2 md:border-l-0 md:border-b-2 ${currentPage === link.id ? 'border-amber-200 text-amber-200' : 'border-transparent text-slate-300 hover:text-white'}` : workspace ? `rounded-lg ${currentPage === link.id ? 'bg-cyan-300 text-slate-950' : 'text-slate-300 hover:bg-slate-800'}` : `rounded-xl ${currentPage === link.id ? 'bg-blue-600 text-white' : 'text-slate-200 hover:bg-slate-800'}`}`}>
          {link.label}{link.count > 0 && <span className="ml-2 text-xs">{link.count}</span>}
        </button>
        {link.id === 'sobre-contato' && favoritesEnabled && <button type="button" aria-label="Ver carros favoritos" aria-current={favoritesActive ? 'page' : undefined} title="Ver carros favoritos" data-favorites-count={favoritesCount} onClick={() => navigate('favoritos')} style={favoritesActive ? { backgroundColor: 'var(--store-action)', color: '#fff' } : { color: 'var(--store-accent)' }} className="relative shrink-0 min-w-11 min-h-11 rounded-xl inline-flex items-center justify-center hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900"><Heart aria-hidden="true" className="w-5 h-5" /><span aria-hidden="true" style={{ backgroundColor: 'var(--store-action)', color: '#fff' }} className="absolute top-0 right-0 min-w-4 px-1 rounded-full text-[10px] leading-4 font-bold">{favoritesCount}</span></button>}
        </div>)}
        </div>
      </nav>
    </div>
  </header>;
}

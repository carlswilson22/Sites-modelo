import React from 'react';
import { ShieldCheck } from 'lucide-react';

export function StoreLogo({ name, modelName, size = 'md', theme = 'dark', showIcon = true, className = '', onClick }) {
  return <span onClick={onClick} className={`inline-flex max-w-full items-center gap-2 font-bold tracking-tight ${size === 'sm' ? 'text-base sm:text-lg' : 'text-xl sm:text-2xl'} ${theme === 'light' ? 'text-slate-900' : 'text-white'} ${className}`}>
    {showIcon && <ShieldCheck aria-hidden="true" className="w-7 h-7 text-blue-400 shrink-0" />}
    <span className="flex min-w-0 flex-col items-start text-left">
      <span>{name}</span>
      {modelName && <span data-model-attribution className="text-[10px] sm:text-xs font-semibold leading-tight tracking-normal" style={{ color: 'var(--store-accent)' }}>Powered By {modelName}</span>}
    </span>
  </span>;
}

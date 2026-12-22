import React from 'react';
import { AlertTriangle, CheckCircle2, Link2, RefreshCw, Settings, ShieldCheck, Unplug } from 'lucide-react';
import { OLX_HEALTH_LABELS } from '../../utils/olxSettings.js';
import { olxCard, olxPrimary, olxSecondary, time } from './olxTheme.js';

export function OlxEnvironmentBanner({ official, connected }) {
  if (official && connected) {
    return <p className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
      <strong>Conta OLX oficial autenticada.</strong> Publicações e mensagens usam a API homologada (OAuth 2.0 + Webhooks).
    </p>;
  }
  return <p className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
    <strong>Modo Simulação / Homologação</strong> — publicações e mensagens não são enviadas à OLX real; nada é enviado à OLX e os dados ficam só neste navegador.
    A operação oficial exige credenciais e homologação na API do Grupo OLX.
  </p>;
}

const healthStyle = {
  conectado: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  token_expirando: 'border-amber-300 bg-amber-50 text-amber-900',
  reautenticacao: 'border-rose-300 bg-rose-50 text-rose-800',
  erro: 'border-rose-300 bg-rose-50 text-rose-800',
};

export function OlxConnectionCard({ hub, listedCount, unread, health, onConnect, onSync, onSettings, onDisconnect, canDisconnect = true }) {
  const quota = Number(hub.settings?.adQuota) || 0;
  return <div data-olx-connection className={`${olxCard} flex flex-wrap items-center gap-4`}>
    <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${hub.connected ? 'bg-emerald-100 text-emerald-700' : 'bg-[#f4ead2] text-[#8a6a3a]'}`}>
      {hub.connected ? <CheckCircle2 aria-hidden="true" className="h-6 w-6" /> : <Link2 aria-hidden="true" className="h-6 w-6" />}
    </span>
    <div className="min-w-0 flex-1">
      {hub.connected ? <>
        <strong className="block text-[#4a3413]">Conectado: {hub.account?.name}</strong>
        <span className="text-sm text-[#7a5a2e]">
          Anúncios ativos: {listedCount} / {quota} · Última sincronização {time(hub.lastSyncAt) || '—'} · Mensagens não lidas: {unread}
        </span>
        <span data-olx-health={health} className={`ml-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${healthStyle[health] || healthStyle.conectado}`}>
          <ShieldCheck aria-hidden="true" className="h-3 w-3" />{OLX_HEALTH_LABELS[health] || OLX_HEALTH_LABELS.conectado}
        </span>
      </> : <>
        <strong className="block text-[#4a3413]">Conta OLX não conectada</strong>
        <span className="text-sm text-[#7a5a2e]">Conecte a conta profissional da loja para publicar o estoque e receber as conversas aqui.</span>
      </>}
    </div>
    <div className="flex flex-wrap gap-2">
      {hub.connected ? <>
        <button type="button" onClick={onSync} className={olxSecondary}><RefreshCw aria-hidden="true" className="h-4 w-4" />Sincronizar agora</button>
        <button type="button" onClick={onSettings} className={olxSecondary}><Settings aria-hidden="true" className="h-4 w-4" />Configurações e Logs</button>
        {canDisconnect && <button type="button" onClick={onDisconnect} className={olxSecondary}><Unplug aria-hidden="true" className="h-4 w-4" />Desconectar</button>}
      </> : <button type="button" onClick={onConnect} className={olxPrimary}><Link2 aria-hidden="true" className="h-4 w-4" />Conectar conta profissional OLX</button>}
    </div>
    {hub.connected && health !== 'conectado' && <p className="flex w-full items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
      <AlertTriangle aria-hidden="true" className="h-4 w-4" />A conexão precisa de atenção: reautentique a conta para manter publicações e mensagens.
    </p>}
  </div>;
}

/**
 * packages/merchant-core/src/pages/AuditLgpdView.jsx
 * Governança e ferramentas de apoio à LGPD para todos os modelos.
 * Acesso exclusivo para o Proprietário. Exportação primária em PDF diagramado + JSON técnico de portabilidade.
 */
import React, { useState, useEffect } from 'react';
import { ShieldAlert, Download, UserX, Clock, FileText, FileSpreadsheet } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { isDemoMode } from '../services/demoConfig';
import { useAuth } from '../context/AuthContext';
import { useTier } from '../context/TierContext';
import { downloadBlob } from '../utils/storyArt.js';
import { buildLgpdPdfBlob } from '../utils/pdfReport.js';
import { buildExportFilename, resolveStoreDisplayName, storeDateTimeBr } from '../utils/exportNaming.js';
import { getStoreCapabilities } from '../utils/storeCapabilities.js';

function displayValue(value) {
  const clean = String(value ?? '').trim();
  return clean || 'Não informado';
}

export function AuditLgpdView({ storeKey = 'apexluxury', dealership = {} }) {
  const { user } = useAuth();
  const { tier } = useTier();
  const [logs, setLogs] = useState([]);
  const [clientIdToExport, setClientIdToExport] = useState(isDemoMode ? '1' : '');
  const [exportResult, setExportResult] = useState(null);
  const [anonFeedback, setAnonFeedback] = useState(null);
  const [exportNotice, setExportNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const storeName = resolveStoreDisplayName(dealership, storeKey);
  const themeVariant = getStoreCapabilities(storeKey).variant;
  const showConsignments = tier >= 2;

  useEffect(() => {
    loadLogs();
  }, [storeKey]);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const data = await apiClient.getAuditLogs(storeKey);
      setLogs(data || []);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  };

  const downloadPdfForReport = (report, clientId) => {
    const protocol = `LGPD-${clientId}-${Date.now().toString(36).toUpperCase()}`;
    const blob = buildLgpdPdfBlob({
      report,
      storeName,
      themeVariant,
      actorName: user?.name || user?.email || 'Proprietário',
      protocol,
      showConsignments
    });
    const filename = buildExportFilename({
      dealership,
      storeKey,
      docType: `lgpd-titular-${clientId}`,
      ext: 'pdf'
    });
    downloadBlob(blob, filename);
    setExportNotice(`Relatório LGPD em PDF (${filename}) gerado e baixado.`);
  };

  const handleExportLgpd = async (e) => {
    e.preventDefault();
    if (!clientIdToExport) return;
    setError('');
    setAnonFeedback(null);
    setExportNotice('');
    try {
      const res = await apiClient.exportLgpdData(clientIdToExport, storeKey);
      setExportResult(res);
      downloadPdfForReport(res, clientIdToExport);
      await loadLogs();
    } catch (failure) {
      setError(failure.message);
    }
  };

  const handleDownloadJson = () => {
    if (!exportResult) return;
    const filename = buildExportFilename({
      dealership,
      storeKey,
      docType: `lgpd-portabilidade-${clientIdToExport || 'titular'}`,
      ext: 'json'
    });
    downloadBlob(new Blob([JSON.stringify(exportResult, null, 2)], { type: 'application/json;charset=utf-8' }), filename);
    setExportNotice(`Arquivo técnico de portabilidade JSON (${filename}) baixado.`);
  };

  const handleAnonymize = async () => {
    if (!clientIdToExport) return;
    if (!window.confirm(isDemoMode
      ? 'Anonimizar o cliente de exemplo? Depois, exporte os dados novamente para comparar o resultado.'
      : 'Atenção: a anonimização é irreversível. Ela apaga os dados pessoais do titular no cadastro, contatos, conta no site e pedidos de troca. Contratos já emitidos e a trilha de auditoria são mantidos pelo prazo legal. Deseja continuar?')) {
      return;
    }
    setError('');
    setExportNotice('');
    try {
      const res = await apiClient.anonymizeLgpd(clientIdToExport, storeKey);
      setAnonFeedback(res);
      setExportResult(null);
      await loadLogs();
    } catch (failure) {
      setError(failure.message);
    }
  };

  const titular = exportResult?.titular || {};
  const contacts = Array.isArray(exportResult?.contatos_comerciais) ? exportResult.contatos_comerciais : [];
  const vehicles = Array.isArray(exportResult?.veiculos_vinculados) ? exportResult.veiculos_vinculados : [];
  const consignments = showConsignments && Array.isArray(exportResult?.consignacoes_vinculadas) ? exportResult.consignacoes_vinculadas : [];
  const contracts = Array.isArray(exportResult?.contratos_vinculados) ? exportResult.contratos_vinculados : [];
  const auditItems = Array.isArray(exportResult?.trilha_auditoria) ? exportResult.trilha_auditoria : [];

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="p-4 rounded-xl bg-rose-950 text-rose-200">{error}</p>}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Governança, Auditoria &amp; LGPD</h1>
          <p className="text-sm text-slate-400 mt-1">
            Histórico de ações da equipe no sistema e apoio ao atendimento de solicitações de titulares. Ferramentas de apoio: a conformidade com a LGPD depende também dos processos e da política da loja.
          </p>
        </div>
      </div>

      {/* Seção LGPD: Atendimento aos Direitos do Titular */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 shadow-xl backdrop-blur-md space-y-4">
        <div className="flex items-center gap-2 text-blue-400">
          <ShieldAlert className="w-5 h-5" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-100">Portal de Atendimento aos Direitos do Titular (Art. 18 LGPD)</h3>
        </div>
        <p className="text-xs text-slate-400">
          {isDemoMode
            ? 'Use o cliente de exemplo 1 para consultar os dados, gerar o relatório oficial em PDF (ou JSON técnico de portabilidade) e testar a anonimização.'
            : 'Localize o cliente pelo código para consultar os dados pessoais, gerar o PDF legível ao titular e atender solicitações de anonimização.'}
        </p>

        <form onSubmit={handleExportLgpd} className="flex flex-col sm:flex-row gap-3">
          <input
            type="number"
            aria-label="Cliente para exportação"
            required
            value={clientIdToExport}
            onChange={e => setClientIdToExport(e.target.value)}
            placeholder="Informe o ID do Cliente (ex: 1)"
            className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-colors"
          >
            <Download className="w-4 h-4" />
            Exportar Dados em PDF (Art. 18, II)
          </button>
          <button
            type="button"
            onClick={handleAnonymize}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 text-xs font-bold rounded-xl border border-rose-500/40 transition-colors"
          >
            <UserX className="w-4 h-4" />
            Anonimizar Titular (Art. 18, IV e VI)
          </button>
        </form>

        {exportNotice && (
          <p role="status" className="p-3 bg-blue-950/40 border border-blue-700/60 rounded-xl text-xs text-blue-200">
            {exportNotice}
          </p>
        )}

        {anonFeedback && (
          <div className="p-3 bg-blue-950/40 border border-blue-700/60 rounded-xl text-xs text-blue-200">
            <p>{anonFeedback.message}</p>
            {anonFeedback.mantidos && <p className="mt-1 text-slate-300">{anonFeedback.mantidos}</p>}
          </div>
        )}

        {exportResult && (
          <div data-lgpd-report-summary className="p-4 sm:p-5 bg-slate-950/60 rounded-xl border border-slate-700 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-400" />
                  Relatório do Titular — {storeName}
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Consultado em {exportResult.exportado_em ? storeDateTimeBr(exportResult.exportado_em) : 'agora'} · Situação: {exportResult.anonimizado ? 'Anonimizado' : 'Ativo'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadPdfForReport(exportResult, clientIdToExport)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <Download className="w-3.5 h-3.5" />
                  Baixar Relatório em PDF
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Baixar JSON técnico (portabilidade)
                </button>
              </div>
            </div>

            {/* 1. Dados Cadastrais do Titular */}
            <section className="space-y-2">
              <h5 className="text-xs font-bold uppercase tracking-wider text-blue-300">1. Dados Cadastrais do Titular</h5>
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {[
                  ['Nome completo', displayValue(titular.nome || titular.name)],
                  ['CPF / CNPJ', displayValue(titular.cpf_masked || titular.cpf_completo)],
                  ['Telefone / WhatsApp', displayValue(titular.telefone || titular.phone)],
                  ['E-mail', displayValue(titular.email)],
                  ['Endereço', displayValue(titular.endereco || titular.address)],
                  ['Cadastro', titular.cadastrado_em ? storeDateTimeBr(titular.cadastrado_em) : 'Não informado']
                ].map(([label, val]) => (
                  <div key={label} className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                    <dt className="text-[10px] uppercase tracking-wide text-slate-400">{label}</dt>
                    <dd className="mt-0.5 font-semibold text-slate-100 break-words">{val}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* 2. Contatos / Leads */}
            <section className="space-y-1.5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-blue-300">2. Contatos e Atendimentos ({contacts.length})</h5>
              {contacts.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum contato comercial registrado para este titular.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {contacts.map((c, idx) => (
                    <li key={c.id || idx} className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 flex flex-wrap justify-between gap-2">
                      <span className="font-medium text-slate-200">{displayValue(c.message || c.vehicle_title || c.source)}</span>
                      <span className="text-slate-400">{c.created_at ? storeDateTimeBr(c.created_at) : 'Sem data'} · {displayValue(c.status)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 3. Veículos / Consignações */}
            <section className="space-y-1.5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-blue-300">
                3. {showConsignments ? 'Veículos, Reservas, Compras e Consignações' : 'Veículos de Interesse, Reservas e Compras'} ({vehicles.length + consignments.length})
              </h5>
              {vehicles.length + consignments.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum veículo vinculado a este titular.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {vehicles.map((v, idx) => (
                    <li key={`v-${v.id || idx}`} className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 flex justify-between gap-2">
                      <span className="font-medium text-slate-200">{displayValue(v.title || v.nome)} ({displayValue(v.plate)})</span>
                      <span className="text-slate-400">{displayValue(v.status)}</span>
                    </li>
                  ))}
                  {consignments.map((c, idx) => (
                    <li key={`c-${c.id || idx}`} className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 flex justify-between gap-2">
                      <span className="font-medium text-slate-200">Consignação {displayValue(c.contract_code)} · {displayValue(c.vehicle_title)}</span>
                      <span className="text-slate-400">{displayValue(c.status)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 4. Contratos / Termos */}
            <section className="space-y-1.5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-blue-300">4. Contratos e Termos Emitidos ({contracts.length})</h5>
              {contracts.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum contrato ou termo emitido para este titular.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {contracts.map((item, idx) => (
                    <li key={item.id || idx} className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 flex justify-between gap-2">
                      <span className="font-medium text-slate-200">{displayValue(item.code)} · {displayValue(item.type)}</span>
                      <span className="text-slate-400">{displayValue(item.status)} · {item.created_at ? storeDateTimeBr(item.created_at) : 'Sem data'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 5. Consentimento & Trilha */}
            <section className="space-y-1.5">
              <h5 className="text-xs font-bold uppercase tracking-wider text-blue-300">5. Consentimento, Base e Trilha de Auditoria ({auditItems.length})</h5>
              <p className="text-xs text-slate-300">{displayValue(exportResult.observacao)}</p>
              {auditItems.length > 0 && (
                <ul className="space-y-1 text-xs">
                  {auditItems.slice(0, 8).map((item, idx) => (
                    <li key={item.id || idx} className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-1.5 flex justify-between gap-2">
                      <span className="text-slate-200">{displayValue(item.action_label || item.action)} · {displayValue(item.entity_label || item.entity)}</span>
                      <span className="text-slate-400">{item.created_at ? storeDateTimeBr(item.created_at) : 'Sem data'}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] text-slate-400 pt-1">
                Documento informativo de apoio ao Art. 18 da LGPD. Recomenda-se revisão jurídica antes do envio formal ao titular.
              </p>
            </section>
          </div>
        )}
      </div>

      {/* Trilha de Auditoria (Audit Logs) */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-2xl overflow-hidden shadow-xl backdrop-blur-md">
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-blue-400" />
            <h3 className="text-base font-bold text-slate-100">Trilha de Auditoria e Eventos de Segurança</h3>
          </div>
          <span className="text-xs text-slate-400 font-mono">Últimas 100 ações registradas</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-300">
            <thead className="bg-slate-800/60 text-xs uppercase tracking-wider text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-5 py-3">Data / Hora</th>
                <th className="px-5 py-3">Usuário</th>
                <th className="px-5 py-3">Papel</th>
                <th className="px-5 py-3">Ação Executada</th>
                <th className="px-5 py-3">Entidade Afetada</th>
                <th className="px-5 py-3">IP Origem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan="6" className="px-5 py-8 text-center text-slate-400">
                    Carregando registros de auditoria...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-5 py-8 text-center text-slate-500">
                    Nenhum evento registrado ainda.
                  </td>
                </tr>
              ) : (
                logs.map(l => (
                  <tr key={l.id} className="hover:bg-slate-800/30 transition-colors text-xs font-mono">
                    <td className="px-5 py-3 text-slate-400">{new Date(String(l.created_at).includes('T') ? l.created_at : `${String(l.created_at).replace(' ', 'T')}Z`).toLocaleString('pt-BR')}</td>
                    <td className="px-5 py-3 font-sans font-medium text-slate-200">{l.user_name || 'Sistema'}</td>
                    <td className="px-5 py-3">
                      <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-slate-800 border border-slate-700 text-slate-300">
                        {l.user_role}
                      </span>
                    </td>
                    <td className="px-5 py-3 font-bold text-blue-400">{l.action}</td>
                    <td className="px-5 py-3 text-slate-300">{l.entity} #{l.entity_id}</td>
                    <td className="px-5 py-3 text-slate-500">{l.ip_address || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

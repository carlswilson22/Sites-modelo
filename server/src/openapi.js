/**
 * server/src/openapi.js
 * Contrato da API padronizada (o mesmo para todos os clientes e planos).
 * A lista abaixo dá caminho e resumo; acesso, perfis e módulo vêm SEMPRE da política central (policy.js),
 * para que contrato e servidor não divirjam. Gere o arquivo com `npm run openapi`.
 */
import { POLICY, findPolicy } from './policy.js';

export const CONTRACT_VERSION = '1.0.0-rascunho';

// [método, caminho, tag, resumo]
export const OPERATIONS = [
  ['GET', '/api/health', 'Sistema', 'Saúde da instalação e plano ativo'],

  ['POST', '/api/auth/login', 'Equipe', 'Entrar (equipe)'],
  ['POST', '/api/auth/logout', 'Equipe', 'Sair (equipe)'],
  ['POST', '/api/auth/recover', 'Equipe', 'Pedir recuperação de senha'],
  ['POST', '/api/auth/reset', 'Equipe', 'Redefinir senha com token'],
  ['GET', '/api/auth/me', 'Equipe', 'Usuário da sessão'],
  ['POST', '/api/auth/change-password', 'Equipe', 'Trocar senha'],

  ['GET', '/api/vehicles', 'Vitrine', 'Estoque público'],
  ['GET', '/api/vehicles/lookup', 'Estoque', 'Consultar veículo pela placa (fonte oficial) com a FIPE da tabela manual'],
  ['GET', '/api/vehicles/{idOrSlug}', 'Vitrine', 'Anúncio por id ou slug'],
  ['POST', '/api/leads', 'Vitrine', 'Enviar contato/proposta'],
  ['POST', '/api/track', 'Vitrine', 'Registrar evento do site'],
  ['GET', '/api/settings/public', 'Vitrine', 'Marca, contatos e módulos ativos da loja'],
  ['POST', '/api/financing/calculate', 'Vitrine', 'Simulação local de financiamento'],
  ['POST', '/api/trade-ins', 'Vitrine', 'Pedido de avaliação de troca'],
  ['GET', '/media/{path}', 'Vitrine', 'Arquivo de mídia'],

  ['POST', '/api/customers/register', 'Clientes do site', 'Criar conta'],
  ['POST', '/api/customers/login', 'Clientes do site', 'Entrar'],
  ['POST', '/api/customers/logout', 'Clientes do site', 'Sair'],
  ['GET', '/api/customers/me', 'Clientes do site', 'Conta da sessão'],
  ['GET', '/api/customers/favorites', 'Clientes do site', 'Listar favoritos'],
  ['PUT', '/api/customers/favorites/{vehicleId}', 'Clientes do site', 'Favoritar'],
  ['DELETE', '/api/customers/favorites/{vehicleId}', 'Clientes do site', 'Desfavoritar'],
  ['POST', '/api/price-alerts', 'Clientes do site', 'Avise-me se o preço cair'],

  ['GET', '/api/dashboard/summary', 'Painel', 'Indicadores do início'],
  ['GET', '/api/usage', 'Painel', 'Consumo da franquia'],
  ['GET', '/api/vehicles/export', 'Estoque', 'Exportar estoque em CSV'],
  ['POST', '/api/vehicles', 'Estoque', 'Cadastrar veículo'],
  ['POST', '/api/vehicles/import', 'Estoque', 'Importar estoque'],
  ['PUT', '/api/vehicles/{id}', 'Estoque', 'Editar veículo'],
  ['POST', '/api/vehicles/{id}/transition', 'Estoque', 'Executar transição de status (reservar, vender, devolver, arquivar)'],
  ['DELETE', '/api/vehicles/{id}', 'Estoque', 'Remover veículo (bloqueado se houver histórico)'],
  ['POST', '/api/vehicles/{id}/photos', 'Estoque', 'Adicionar foto por URL'],
  ['POST', '/api/vehicles/{id}/media', 'Estoque', 'Enviar mídia'],
  ['PATCH', '/api/vehicles/{id}/media/{mediaId}', 'Estoque', 'Ordenar/capa da mídia'],
  ['DELETE', '/api/vehicles/{id}/media/{mediaId}', 'Estoque', 'Remover mídia'],
  ['GET', '/api/vehicles/{id}/costs', 'Estoque', 'Custos de uso (TCO)'],
  ['POST', '/api/vehicles/{id}/costs', 'Estoque', 'Gravar custos de uso (TCO)'],
  ['GET', '/api/tier3/portals/export', 'Estoque', 'Exportar catálogo (CSV/JSON)'],

  ['GET', '/api/leads', 'CRM', 'Listar contatos'],
  ['DELETE', '/api/leads/{id}', 'CRM', 'Excluir contato'],
  ['PATCH', '/api/leads/{id}/status', 'CRM', 'Mudar etapa do contato'],
  ['POST', '/api/leads/{id}/timeline', 'CRM', 'Registrar histórico do contato'],
  ['GET', '/api/reminders', 'CRM', 'Listar lembretes/agenda'],
  ['POST', '/api/reminders', 'CRM', 'Criar lembrete'],
  ['PUT', '/api/reminders/{id}', 'CRM', 'Editar lembrete'],
  ['DELETE', '/api/reminders/{id}', 'CRM', 'Remover lembrete'],
  ['GET', '/api/clients', 'CRM', 'Listar clientes'],
  ['POST', '/api/clients', 'CRM', 'Cadastrar cliente'],

  ['GET', '/api/contracts/prefill', 'Contratos', 'Carregar dados da loja e carteira de clientes para emissão'],
  ['GET', '/api/contracts', 'Contratos', 'Listar documentos emitidos (escopo do perfil)'],
  ['GET', '/api/contracts/{id}', 'Contratos', 'Consultar detalhes e conteúdo completo do contrato'],
  ['POST', '/api/contracts/generate', 'Contratos', 'Validar e emitir contrato, recibo de sinal ou vistoria'],
  ['POST', '/api/contracts/{id}/cancel', 'Contratos', 'Cancelar contrato emitido mantendo registro e auditoria'],
  ['POST', '/api/tier3/contracts/advanced', 'Contratos', 'Emitir contrato avançado/aditivo'],
  ['GET', '/api/tier3/consignments', 'Consignação', 'Listar consignações'],
  ['GET', '/api/tier3/consignments/prefill', 'Consignação', 'Pré-carregar dados cadastrais da loja para consignação'],
  ['GET', '/api/tier3/consignments/{id}', 'Consignação', 'Consultar detalhes e minuta completa da consignação'],
  ['GET', '/api/tier3/consignments/alerts', 'Consignação', 'Alertas de vencimento e carência'],
  ['POST', '/api/tier3/consignments', 'Consignação', 'Criar consignação'],
  ['POST', '/api/tier3/consignments/status', 'Consignação', 'Mudar status da consignação'],

  ['GET', '/api/fipe/lookup', 'Precificação', 'Consultar FIPE'],
  ['POST', '/api/fipe/calculate-margin', 'Precificação', 'Calcular margem sobre FIPE'],
  ['GET', '/api/fipe/references', 'Precificação', 'Listar a tabela FIPE manual da loja'],
  ['POST', '/api/fipe/references', 'Precificação', 'Cadastrar ou atualizar referência FIPE manual'],
  ['DELETE', '/api/fipe/references/{id}', 'Precificação', 'Remover referência FIPE manual'],
  ['POST', '/api/tier3/market-pricing', 'Precificação', 'Precificador de mercado'],

  ['GET', '/api/financial/vehicles/{id}', 'Financeiro', 'Resultado por veículo'],
  ['POST', '/api/financial/expenses', 'Financeiro', 'Lançar despesa'],
  ['GET', '/api/tier3/financial/full', 'Financeiro', 'DRE e comissões'],
  ['GET', '/api/dashboard/analytics', 'Métricas', 'Métricas do site'],
  ['GET', '/api/dashboard/funnel', 'Métricas', 'Funil de vendas'],
  ['GET', '/api/tier3/funnel', 'Métricas', 'Funil e giro'],

  ['POST', '/api/ai/description', 'IA', 'Rascunho de descrição do anúncio'],
  ['POST', '/api/ai/photo-inspection', 'IA', 'Scanner de avarias nas fotos do veículo'],
  ['GET', '/api/tier3/stories/templates', 'Stories', 'Modelos de Stories'],
  ['GET', '/api/tier3/instagram/status', 'Stories', 'Situação da conta Instagram'],
  ['GET', '/api/tier3/instagram/history', 'Stories', 'Histórico de publicações'],
  ['POST', '/api/tier3/instagram/queue', 'Stories', 'Publicar Story'],

  ['GET', '/api/settings', 'Configuração', 'Configuração da loja'],
  ['PUT', '/api/settings', 'Configuração', 'Alterar configuração e marca'],
  ['GET', '/api/store/profile', 'Loja', 'Consultar perfil completo e mídias da loja'],
  ['PUT', '/api/store/profile', 'Loja', 'Atualizar perfil e dados cadastrais da loja'],
  ['GET', '/api/store/media/{id}', 'Loja', 'Baixar mídia autenticada da aba Loja'],
  ['POST', '/api/store/media', 'Loja', 'Enviar logo, ícone, capa ou foto da loja'],
  ['PATCH', '/api/store/media/{id}', 'Loja', 'Atualizar texto alternativo ou ordem da mídia da loja'],
  ['DELETE', '/api/store/media/{id}', 'Loja', 'Remover mídia da aba Loja'],
  ['GET', '/api/store/billing', 'Loja', 'Consultar plano, mensalidade detalhada e faturas (exclusivo do proprietário)'],
  ['PUT', '/api/provider/store/billing', 'Fornecedor', 'Configurar valores do pacote, avulsos, vencimento e status da cobrança'],
  ['POST', '/api/provider/store/invoices', 'Fornecedor', 'Registrar fatura da loja'],
  ['PATCH', '/api/provider/store/invoices/{id}', 'Fornecedor', 'Atualizar fatura da loja'],
  ['GET', '/api/users', 'Configuração', 'Listar equipe'],
  ['POST', '/api/users', 'Configuração', 'Cadastrar membro da equipe'],
  ['PATCH', '/api/users/{id}', 'Configuração', 'Alterar/desligar membro'],
  ['GET', '/api/access/overview', 'Acessos', 'Dados da conta logada, política de timeout e matriz de permissões'],
  ['GET', '/api/access/users', 'Acessos', 'Listar usuários da loja e ocupação das 30 vagas ativas'],
  ['POST', '/api/access/users', 'Acessos', 'Criar usuário com senha provisória de exibição única'],
  ['PATCH', '/api/access/users/{id}', 'Acessos', 'Editar dados, perfil ou status de usuário respeitando a hierarquia'],
  ['POST', '/api/access/users/{id}/reset-password', 'Acessos', 'Redefinir senha provisória e revogar sessões do usuário'],
  ['GET', '/api/access/sessions', 'Acessos', 'Listar sessões ativas dentro do escopo do perfil'],
  ['DELETE', '/api/access/sessions/{sessionId}', 'Acessos', 'Encerrar sessão ativa específica'],
  ['POST', '/api/access/sessions/revoke-others', 'Acessos', 'Encerrar todas as outras sessões da conta conectada'],
  ['GET', '/api/access/logs', 'Acessos', 'Consultar histórico de acessos e eventos de segurança (exclusivo proprietário)'],

  ['GET', '/api/tier3/audit', 'Auditoria e LGPD', 'Registro de auditoria'],
  ['GET', '/api/tier3/lgpd/export/{id}', 'Auditoria e LGPD', 'Exportar dados do titular'],
  ['POST', '/api/tier3/lgpd/anonymize/{id}', 'Auditoria e LGPD', 'Anonimizar titular']
];

const SAMPLE = { idOrSlug: 'toyota-corolla-2023-1', path: 'vehicles/1/foto.webp' };
/** Caminho concreto de exemplo, usado para casar a operação com a política. */
export const samplePath = template => template.replace(/\{(\w+)\}/g, (_, name) => SAMPLE[name] || '1');

const ROLE_LABEL = { proprietario: 'proprietário', gerente: 'gerente', atendente: 'atendente' };

function describeAccess(rule) {
  if (rule.access === 'public') return 'Pública.';
  if (rule.access === 'customer') return 'Cliente do site autenticado.';
  if (rule.access === 'provider') return 'Empresa fornecedora (chave ADMIN_API_KEY no cabeçalho x-admin-key).';
  if (!rule.roles) return 'Equipe autenticada (todos os perfis).';
  const roles = ['proprietario', ...rule.roles].map(role => ROLE_LABEL[role] || role);
  return `Equipe autenticada: ${roles.join(', ')}.`;
}

export function buildSpec() {
  const paths = {};
  for (const [method, template, tag, summary] of OPERATIONS) {
    const rule = findPolicy(method, samplePath(template));
    if (!rule) throw new Error(`Operação sem regra na política central: ${method} ${template}`);
    const params = [...template.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
      name, in: 'path', required: true, schema: { type: name === 'id' || name.endsWith('Id') ? 'integer' : 'string' }
    }));
    const securityScheme = rule.access === 'customer'
      ? 'customerSession'
      : rule.access === 'provider'
        ? 'providerAdminKey'
        : 'staffSession';
    const operation = {
      tags: [tag],
      summary,
      description: describeAccess(rule) + (rule.module ? ` Exige o módulo \`${rule.module}\`.` : ''),
      'x-access': rule.access,
      'x-roles': rule.access === 'staff' ? ['proprietario', ...(rule.roles || ['gerente', 'atendente'])] : [],
      ...(rule.module ? { 'x-module': rule.module } : {}),
      ...(params.length ? { parameters: params } : {}),
      ...(rule.access === 'public' ? {} : { security: [{ [securityScheme]: [] }] }),
      responses: {
        200: { description: 'Sucesso.' },
        ...(rule.access === 'public' || rule.access === 'provider' ? {} : { 401: { description: 'Sem sessão válida.' } }),
        ...(rule.roles || rule.access === 'provider' ? { 403: { description: rule.access === 'provider' ? 'Chave do fornecedor ausente ou inválida.' : 'Perfil sem permissão.' } } : {}),
        404: { description: rule.module ? 'Não encontrado ou módulo não contratado.' : 'Não encontrado.' }
      }
    };
    paths[template] ||= {};
    paths[template][method.toLowerCase()] = operation;
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'API padronizada das lojas de veículos',
      version: CONTRACT_VERSION,
      description: 'Contrato único para todos os clientes e planos. Gerado de server/src/openapi.js e server/src/policy.js. Rascunho pendente de aprovação.'
    },
    servers: [{ url: 'https://api.{dominio}', variables: { dominio: { default: 'loja.com.br' } } }],
    components: {
      securitySchemes: {
        staffSession: { type: 'http', scheme: 'bearer', description: 'Sessão da equipe (cookie HttpOnly ou Authorization).' },
        customerSession: { type: 'http', scheme: 'bearer', description: 'Sessão do cliente do site.' },
        providerAdminKey: { type: 'apiKey', in: 'header', name: 'x-admin-key', description: 'Chave exclusiva da empresa fornecedora (ADMIN_API_KEY).' }
      }
    },
    paths
  };
}

/** Regras da política que nenhuma operação do contrato cobre. */
export function uncoveredPolicyRules() {
  return POLICY.filter(([verb, pattern]) => !OPERATIONS.some(([method, template]) => method === verb && pattern.test(samplePath(template))))
    .map(([verb, pattern]) => `${verb} ${pattern}`);
}

// Emissor YAML mínimo (o contrato só usa objetos, listas, textos, números e booleanos).
const scalar = value => {
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(String(value));
};
export function toYaml(value, indent = 0) {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    if (!value.length) return ' []';
    return value.map(item => (item && typeof item === 'object' && !Array.isArray(item)
      ? `\n${pad}-${toYaml(item, indent + 2).replace(/^\n\s*/, ' ')}`
      : `\n${pad}- ${scalar(item)}`)).join('');
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value);
    if (!entries.length) return ' {}';
    return entries.map(([key, item]) => {
      const name = /^[A-Za-z_][\w-]*$/.test(key) ? key : JSON.stringify(key);
      return item && typeof item === 'object' ? `\n${pad}${name}:${toYaml(item, indent + 2)}` : `\n${pad}${name}: ${scalar(item)}`;
    }).join('');
  }
  return ` ${scalar(value)}`;
}

export const renderSpec = () => `# Gerado por \`npm run openapi\`. Não edite à mão: altere server/src/openapi.js ou server/src/policy.js.${toYaml(buildSpec())}\n`;

/**
 * server/src/policy.js
 * Política central de acesso: NEGAR POR PADRÃO. Toda rota /api precisa estar nesta tabela.
 * access: 'public' | 'staff' (equipe autenticada) | 'customer' (cliente do site autenticado)
 * roles: cargos permitidos (o proprietário sempre passa). module: módulo exigido na instalação.
 */
const GP = ['gerente'];   // gerente (e proprietário)
const OWNER = [];         // só proprietário

export const POLICY = [
  // Públicas
  ['GET', /^\/api\/health$/, { access: 'public' }],
  ['POST', /^\/api\/auth\/(login|logout|recover|reset)$/, { access: 'public' }],
  ['GET', /^\/api\/auth\/me$/, { access: 'staff' }],
  ['POST', /^\/api\/auth\/change-password$/, { access: 'staff' }],
  // Consulta por placa e exportação: antes da regra pública de /api/vehicles/:slug, senão seriam lidos como slug.
  ['GET', /^\/api\/vehicles\/lookup$/, { access: 'staff', module: 'inventory' }],
  ['GET', /^\/api\/vehicles\/export$/, { access: 'staff', module: 'inventory' }],
  ['GET', /^\/api\/vehicles(\/[\w-]+)?$/, { access: 'public' }],
  ['POST', /^\/api\/leads$/, { access: 'public' }],
  ['POST', /^\/api\/track$/, { access: 'public' }],
  ['GET', /^\/api\/settings\/public$/, { access: 'public' }],
  ['POST', /^\/api\/financing\/calculate$/, { access: 'public' }],
  ['POST', /^\/api\/trade-ins$/, { access: 'public', module: 'trade_in' }],
  ['GET', /^\/media\//, { access: 'public' }],

  // Clientes do site
  ['POST', /^\/api\/customers\/(register|login|logout)$/, { access: 'public', module: 'customers' }],
  ['GET', /^\/api\/customers\/me$/, { access: 'customer' }],
  ['GET', /^\/api\/customers\/favorites$/, { access: 'customer', module: 'favorites' }],
  ['PUT', /^\/api\/customers\/favorites\/\d+$/, { access: 'customer', module: 'favorites' }],
  ['DELETE', /^\/api\/customers\/favorites\/\d+$/, { access: 'customer', module: 'favorites' }],
  ['POST', /^\/api\/price-alerts$/, { access: 'customer', module: 'price_alert' }],

  // Painel: núcleo (todas as edições)
  ['GET', /^\/api\/dashboard\/summary$/, { access: 'staff', module: 'dashboard' }],
  ['POST', /^\/api\/vehicles$/, { access: 'staff', module: 'inventory' }],
  ['POST', /^\/api\/vehicles\/import$/, { access: 'staff', roles: GP, module: 'inventory' }],
  ['PUT', /^\/api\/vehicles\/\d+$/, { access: 'staff', module: 'inventory' }],
  ['POST', /^\/api\/vehicles\/\d+\/transition$/, { access: 'staff', module: 'inventory' }],
  ['DELETE', /^\/api\/vehicles\/\d+$/, { access: 'staff', roles: GP, module: 'inventory' }],
  ['POST', /^\/api\/vehicles\/\d+\/photos$/, { access: 'staff', module: 'inventory' }],
  ['POST', /^\/api\/vehicles\/\d+\/media$/, { access: 'staff', module: 'inventory' }],
  ['PATCH', /^\/api\/vehicles\/\d+\/media\/\d+$/, { access: 'staff', module: 'inventory' }],
  ['DELETE', /^\/api\/vehicles\/\d+\/media\/\d+$/, { access: 'staff', module: 'inventory' }],
  ['GET', /^\/api\/leads$/, { access: 'staff', module: 'leads' }],
  ['DELETE', /^\/api\/leads\/\d+$/, { access: 'staff', module: 'leads' }],
  ['GET', /^\/api\/reminders$/, { access: 'staff', module: 'leads' }],
  ['POST', /^\/api\/reminders$/, { access: 'staff', module: 'leads' }],
  ['PUT', /^\/api\/reminders\/\d+$/, { access: 'staff', module: 'leads' }],
  ['DELETE', /^\/api\/reminders\/\d+$/, { access: 'staff', module: 'leads' }],
  ['PATCH', /^\/api\/leads\/\d+\/status$/, { access: 'staff', module: 'leads' }],
  ['POST', /^\/api\/leads\/\d+\/timeline$/, { access: 'staff', module: 'leads' }],
  ['GET', /^\/api\/contracts\/prefill$/, { access: 'staff', module: 'contracts' }],
  ['GET', /^\/api\/contracts$/, { access: 'staff', module: 'contracts' }],
  ['GET', /^\/api\/contracts\/\d+$/, { access: 'staff', module: 'contracts' }],
  ['POST', /^\/api\/contracts\/generate$/, { access: 'staff', module: 'contracts' }],
  ['POST', /^\/api\/contracts\/\d+\/cancel$/, { access: 'staff', roles: GP, module: 'contracts' }],
  ['GET', /^\/api\/settings$/, { access: 'staff', roles: OWNER, module: 'settings' }],
  ['PUT', /^\/api\/settings$/, { access: 'staff', roles: OWNER, module: 'settings' }],
  ['GET', /^\/api\/store\/profile$/, { access: 'staff', module: 'store_profile' }],
  ['PUT', /^\/api\/store\/profile$/, { access: 'staff', roles: GP, module: 'store_profile' }],
  ['GET', /^\/api\/store\/media\/\d+$/, { access: 'staff', module: 'store_profile' }],
  ['POST', /^\/api\/store\/media$/, { access: 'staff', roles: GP, module: 'store_profile' }],
  ['PATCH', /^\/api\/store\/media\/\d+$/, { access: 'staff', roles: GP, module: 'store_profile' }],
  ['DELETE', /^\/api\/store\/media\/\d+$/, { access: 'staff', roles: GP, module: 'store_profile' }],
  ['GET', /^\/api\/store\/billing$/, { access: 'staff', roles: OWNER, module: 'store_profile' }],
  ['PUT', /^\/api\/provider\/store\/billing$/, { access: 'provider', module: 'store_profile' }],
  ['POST', /^\/api\/provider\/store\/invoices$/, { access: 'provider', module: 'store_profile' }],
  ['PATCH', /^\/api\/provider\/store\/invoices\/\d+$/, { access: 'provider', module: 'store_profile' }],
  ['GET', /^\/api\/users$/, { access: 'staff', roles: OWNER, module: 'users' }],
  ['POST', /^\/api\/users$/, { access: 'staff', roles: OWNER, module: 'users' }],
  ['PATCH', /^\/api\/users\/\d+$/, { access: 'staff', roles: OWNER, module: 'users' }],
  ['GET', /^\/api\/access\/overview$/, { access: 'staff', module: 'access_control' }],
  ['GET', /^\/api\/access\/users$/, { access: 'staff', roles: GP, module: 'access_control' }],
  ['POST', /^\/api\/access\/users$/, { access: 'staff', roles: GP, module: 'access_control' }],
  ['PATCH', /^\/api\/access\/users\/\d+$/, { access: 'staff', roles: GP, module: 'access_control' }],
  ['POST', /^\/api\/access\/users\/\d+\/reset-password$/, { access: 'staff', roles: GP, module: 'access_control' }],
  ['GET', /^\/api\/access\/sessions$/, { access: 'staff', module: 'access_control' }],
  ['DELETE', /^\/api\/access\/sessions\/[A-Za-z0-9-]+$/, { access: 'staff', module: 'access_control' }],
  ['POST', /^\/api\/access\/sessions\/revoke-others$/, { access: 'staff', module: 'access_control' }],
  ['GET', /^\/api\/access\/logs$/, { access: 'staff', roles: OWNER, module: 'access_control' }],
  ['GET', /^\/api\/usage$/, { access: 'staff', roles: GP, module: 'dashboard' }],

  // Gestão da loja (pacote 2)
  ['POST', /^\/api\/ai\/description$/, { access: 'staff', module: 'ai' }],
  ['POST', /^\/api\/ai\/photo-inspection$/, { access: 'staff', module: 'ai' }],
  ['GET', /^\/api\/vehicles\/\d+\/costs$/, { access: 'staff', module: 'inventory' }],
  ['POST', /^\/api\/vehicles\/\d+\/costs$/, { access: 'staff', module: 'inventory' }],
  ['GET', /^\/api\/clients$/, { access: 'staff', module: 'clients' }],
  ['POST', /^\/api\/clients$/, { access: 'staff', module: 'clients' }],
  ['GET', /^\/api\/fipe\/lookup$/, { access: 'staff', module: 'fipe' }],
  ['POST', /^\/api\/fipe\/calculate-margin$/, { access: 'staff', module: 'fipe' }],
  // Tabela FIPE manual: todos consultam; só gerente e proprietário alteram.
  ['GET', /^\/api\/fipe\/references$/, { access: 'staff', module: 'fipe' }],
  ['POST', /^\/api\/fipe\/references$/, { access: 'staff', roles: GP, module: 'fipe' }],
  ['DELETE', /^\/api\/fipe\/references\/\d+$/, { access: 'staff', roles: GP, module: 'fipe' }],
  ['GET', /^\/api\/financial\/vehicles\/\d+$/, { access: 'staff', roles: OWNER, module: 'financial' }],
  ['POST', /^\/api\/financial\/expenses$/, { access: 'staff', roles: OWNER, module: 'financial' }],
  ['GET', /^\/api\/dashboard\/analytics$/, { access: 'staff', roles: GP, module: 'analytics' }],

  // Gestão completa (pacote 3)
  ['GET', /^\/api\/dashboard\/funnel$/, { access: 'staff', roles: GP, module: 'funnel' }],
  ['GET', /^\/api\/tier3\/consignments(\/prefill|\/alerts|\/\d+)?$/, { access: 'staff', roles: GP, module: 'consignments' }],
  ['POST', /^\/api\/tier3\/consignments(\/status)?$/, { access: 'staff', roles: GP, module: 'consignments' }],
  ['POST', /^\/api\/tier3\/contracts\/advanced$/, { access: 'staff', roles: GP, module: 'contracts_adv' }],
  ['GET', /^\/api\/tier3\/financial\/full$/, { access: 'staff', roles: OWNER, module: 'financial_full' }],
  ['POST', /^\/api\/tier3\/market-pricing$/, { access: 'staff', module: 'market_pricing' }],
  ['GET', /^\/api\/tier3\/funnel$/, { access: 'staff', roles: GP, module: 'funnel' }],
  ['GET', /^\/api\/tier3\/stories\/templates$/, { access: 'staff', module: 'stories' }],
  ['GET', /^\/api\/tier3\/instagram\/(status|history)$/, { access: 'staff', module: 'stories' }],
  ['POST', /^\/api\/tier3\/instagram\/queue$/, { access: 'staff', roles: GP, module: 'stories' }],
  ['GET', /^\/api\/tier3\/audit$/, { access: 'staff', roles: OWNER, module: 'audit_lgpd' }],
  ['GET', /^\/api\/tier3\/lgpd\/export\/\d+$/, { access: 'staff', roles: OWNER, module: 'audit_lgpd' }],
  ['POST', /^\/api\/tier3\/lgpd\/anonymize\/\d+$/, { access: 'staff', roles: OWNER, module: 'audit_lgpd' }],
  ['GET', /^\/api\/tier3\/portals\/export$/, { access: 'staff', roles: GP, module: 'inventory' }]
];

export function findPolicy(method, pathname) {
  const normalized = method === 'HEAD' ? 'GET' : method;
  for (const [verb, pattern, rule] of POLICY) {
    if (verb === normalized && pattern.test(pathname)) return rule;
  }
  return null;
}

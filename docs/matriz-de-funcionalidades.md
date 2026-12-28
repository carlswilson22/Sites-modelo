# Matriz de modelos e permissões

Atualizada em **04/12/2026**. Descreve a configuração
demonstrada; a seleção contratual será feita na [base técnica](base-para-contratacao.md).

**Decisão de 04/12/2026:** qualquer visual pode ser usado com qualquer pacote. O visual define o
layout; os recursos do site e do painel seguem o pacote, configurado por instalação em
`VITE_STORE_TIER` (`packages/merchant-core/src/utils/storePlan.js`). O pacote no nome de cada
modelo é só a referência. Recurso de vitrine do pacote que ainda não existe no visual escolhido
entra na OS com data prevista (contrato v6, item 2.1).

## Site público

| Recurso | Enterprise Basic (1) | Enterprise Expert (2) | Enterprise Premium (3) | Condição atual |
| --- | --- | --- | --- | --- |
| Vídeo, inicial, estoque, destaques e Sobre Nós e Contato | Sim | Sim | Sim | Conteúdo ilustrativo, apresentação própria |
| Anúncio, galeria principal, ficha e navegação entre veículos | Sim | Sim | Sim | Fotos cadastradas no anúncio |
| Proposta e conversa com a loja | Sim | Sim | Sim | Demonstração somente no mesmo navegador; sem API de mensagens |
| Cadastro e login de cliente | Sim | Sim | Sim | Conta local neste navegador |
| Financiamento no anúncio com três condições ilustrativas | Sim | Sim | Sim | Sem login; sem consulta/aprovação bancária |
| Solicitação de visita ou test drive | Sim | Sim | Sim | Pedido local na demonstração; sujeito à confirmação da loja |
| Serviços com visita e test drive | Sim | Sim | Sim | Solicitação de horário para confirmação pela loja |
| Financiamento independente e formulário de troca | Não | Sim | Sim | Referências manuais e registro de interesse |
| Favoritos | Não | Sim | Sim | Visitante ou conta local por loja |
| Comparação de dois a três veículos | Não | Sim | Sim | Pública, sem login |
| TCO | Não | Sim | Sim | Estimativas, sem consulta externa |
| Interesse em condição de preço | Não | Sim | Não (ainda não existe no visual editorial) | Ao baixar o preço até o valor pedido, o alerta dispara: aparece no painel com mensagem pronta de WhatsApp (demonstração) e o cliente recebe e-mail (sistema real) |
| Consultor virtual em tela própria | Não | Sim | Não (ainda não existe no visual editorial) | Respostas programadas, sem IA externa |

## Módulos do painel

**T** = atendente; **G** = gerente; **P** = proprietário. Os perfis indicam
acesso à rota no frontend, desde que a edição inclua o módulo.

| Rota / módulo | Enterprise Basic | Enterprise Expert | Enterprise Premium | Perfis | Operação na demonstração |
| --- | --- | --- | --- | --- | --- |
| `dashboard` — Início e indicadores | Sim | Sim | Sim | T/G/P | KPIs operacionais para todos; gerente (Tier 2+) vê margem bruta e capital imobilizado; proprietário (Tier 3) vê resultado DRE líquido |
| `inventory` — Estoque | Sim | Sim | Sim | T/G/P (excluir/arquivar G/P) | Repositório único (`vehiclesRepository`), grade/tabela, CSV (G/P), galeria avançada, transições (`reservado` com flag **Recibo de Sinal**, `vendido`, `devolvido`, `arquivar`), `data_entrada` em `America/Sao_Paulo`, sem campos/filtros de blindagem |
| Cadastro rápido por placa no estoque | Sim | Sim | Sim | T/G/P | Placas de demonstração; sem consulta oficial ou FIPE |
| `leads` — Contatos e propostas | Sim | Sim | Sim | T/G/P | Situações, observações, histórico, conversa local e exclusão confirmada |
| Scanner de avarias nas fotos | Não | Sim | Sim | T/G/P | IA de visão (Gemini) no servidor aponta amassados, riscos, pintura, vidros, faróis e rodas, com a área marcada na foto; exige o módulo de IA e conta na franquia. Na demonstração estática só verifica luz e tamanho |
| `olx` — Central OLX: conexão e anúncios do estoque | Não | Sim | Sim | T/G/P | Publicar, atualizar preço/fotos e pausar; simulado no navegador, não conecta à OLX |
| Central OLX: chat com compradores no painel | Não | Não | Sim | T/G/P | Conversa nova vira lead (origem OLX); primeira resposta conta no tempo de resposta; simulado |
| `agenda` — Agenda e próximas ações | Sim | Sim | Sim | T/G/P | Lembretes, pedidos e acompanhamento de contatos |
| `financing` — Financiamento | Sim | Sim | Sim | T/G/P | Estimativa com taxa manual |
| `contracts` — Contratos e termos | Sim | Sim | Sim | T (Sinal/Vistoria e próprios); G/P (Compra e Venda, todos e cancelar) | 3 tipos (Recibo de Sinal presencial com via impressa, Vistoria Simples 8 itens, Compra e Venda com 4 declarações); vendedor via aba Loja; padrões 7 dias transferência / 90 dias motor e câmbio; prévia JSX escapada; impressão `@media print`; WhatsApp sem PII (oculto no Sinal); atualização automática do estoque e cliente cifrado (`aes-256-gcm`) |
| `fipe` — Precificador FIPE | Não | Sim | Sim | T/G/P | Seleção do estoque, referência manual, custos e margem |
| `financial` — Financeiro e margens | Não | Sim | Sim | P | Gastos locais; resultado realizado exige valor de venda |
| `analytics` — Métricas do site | Não | Sim | Sim | G/P | Eventos do navegador, 7/30/90 dias |
| `consignments` — Consignação | Não | Sim | Sim | G/P | Dados e cálculos persistidos localmente; disponível nos Tiers 2 e 3 |
| `financial_full` — DRE e comissões | Não | Não | Sim | P | Calculado com estoque, vendas e gastos da loja; extratos em CSV e PDF nativo |
| `market_pricing` — Mercado e leilão | Não | Não | Sim | T/G/P | Entradas manuais e cálculo |
| `funnel` — Funil e giro | Não | Sim | Sim | G/P | Calculado com os contatos e o estoque, incluindo o tempo médio de primeira resposta |
| `stories` — Estúdio de Stories | Não | Não | Sim | T/G/P | PNG e publicação fictícia local |
| `audit_lgpd` — Auditoria e LGPD | Sim | Sim | Sim | P | Clientes de exemplo, sem cobertura de todas as bases |
| `store_profile` (`store`) — Aba **Loja** (dados gerais e mídias) | Sim | Sim | Sim | T/G/P (leitura); G/P (edição geral); P (cadastrais) | Modo demo isolado por loja em `localStorage`; modo real em SQLite (migração 010) e imagens WebP sem EXIF (SVG proibido) |
| Seção **Plano, mensalidade e faturas** dentro da aba **Loja** | Sim | Sim | Sim | P (somente leitura) | Exclusivo do proprietário; escrita restrita ao fornecedor (`ADMIN_API_KEY` / CLI `billing.js`); site público intocado nesta etapa |
| `access_control` (`access`) — Aba **Acessos** (minha conta e senha) | Sim | Sim | Sim | T/G/P | Expiração deslizante em 10 min de inatividade (servidor e front-end); atendente vê apenas minha conta e alteração de senha; seção de sessões ativas exibida apenas para Gerente e Proprietário |
| Seção **Matriz de permissões por perfil** dentro da aba **Acessos** | Sim | Sim | Sim | G/P (somente leitura) | Visível apenas para Proprietário e Gerente; atendente não acessa a matriz (nem via `/api/access/overview`) |
| Seção **Usuários do painel** (máx. 30 ativos) dentro da aba **Acessos** | Sim | Sim | Sim | P (todos os perfis) / G (apenas G e T) | Senha provisória única (`mustChangePassword` com bloqueio obrigatório até troca); anti-lockout do último Proprietário ativo |
| Seção **Histórico de acessos e segurança** dentro da aba **Acessos** | Sim | Sim | Sim | P (somente leitura) | Paginado e filtrável em `audit_logs` (logins, falhas, bloqueios, expirações, trocas de senha e revogações); IPs mascarados |

| Perfil | Enterprise Basic | Enterprise Expert | Enterprise Premium |
| --- | --- | --- | --- |
| Atendente | 6 | 8 | 10 |
| Gerente | 6 | 10 | 13 |
| Proprietário | 7 | 12 | 16 |

*(Obs. 09/12/2026: com os módulos Core `store_profile` — aba **Loja** — e `access_control` — aba **Acessos** — cada perfil soma +2 rotas disponíveis em todos os pacotes, respeitando no servidor e na tela o escopo exclusivo do Proprietário para valores/faturas e histórico de segurança, e a hierarquia do Gerente sobre Gerentes e Atendentes.)*

Visitante/cliente não têm painel. Excluir veículo exige gerente/proprietário.
Contratos reutilizam clientes existentes ou os cadastram/sincronizam durante a emissão (CPF/CNPJ, RG e endereço estruturado cifrados em `aes-256-gcm`); os contatos permitem iniciar um contrato. Não há aba separada de Clientes (CRM).
Contratos de Compra e Venda, cancelamentos e contratos avançados são restritos a gerente/proprietário (atendente emite Recibo de Sinal e Vistoria Simples e consulta apenas os próprios documentos). Emissão formal exige Razão Social e CNPJ preenchidos na aba **Loja** e atualiza o status do veículo na mesma transação (`reservado` para Sinal, `vendido` para Compra e Venda e inalterado na Vistoria).

## Tela e autorização em servidor

Fonte: `packages/merchant-core/src/utils/merchantAccess.js`. No modo local,
as regras estão no navegador e não protegem dados reais. Não há segregação
comprovada de acesso somente a leads atribuídos; não oferecer essa garantia.

O servidor separado possui autenticação, verificações de nível e de cargo em
rotas específicas. Financiamento e contratos básicos são permitidos no nível 1,
embora implementados em `tier2Routes.js`. O prefixo da URL não define sozinho
a autorização.

O Estúdio abre para os três perfis no frontend; publicação real na API exige
gerente/proprietário. Auditoria, exportação e anonimização exigem proprietário
na política do servidor para os três modelos. Simulação local não comprova essas autorizações. Homologar
cada operação e acesso por requisição direta no servidor da futura instalação.

## Serviços não ativados na publicação

Autenticação central de clientes, recuperação por e-mail, aprovação bancária,
FIPE atualizada, IA generativa conectada, Web Push, Instagram real e envio direto
a portais não estão operacionais na demonstração. Não há auditoria imutável
certificada ou conformidade LGPD garantida. Veja [integrações](manuais-de-integracao.md)
e [segurança/privacidade](politica-de-seguranca-lgpd.md).

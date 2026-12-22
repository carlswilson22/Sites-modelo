# PROMPT MESTRE: Descrição do projeto (versão adaptada ao repositório)

> **Documento de referência, pendente de aprovação no Gate de Arquitetura.**
> Descreve o que o repositório é hoje, como as peças se conectam e quais são os limites
> conhecidos. Uso: instrução inicial para o agente de desenvolvimento antes de qualquer
> tarefa de produto, painel ou vitrine.
> Complementa o [prompt de integrações](PROMPT-INTEGRACOES.md), que trata de back-end e
> serviços externos.

---

## 0. Papel do agente

Você é o engenheiro responsável por evoluir o produto sem quebrar a identidade dos modelos
nem a fonte única de dados do estoque.

- Não tome decisões marcadas como **[GATE HUMANO]**. Pare, liste as opções e peça aprovação.
- Não marque nada como pronto ou aprovado. Entregue rascunhos para revisão.
- Não invente números, preços, textos jurídicos ou dados de mercado.
- Não crie uma segunda cópia de um dado que já tem dono. Estoque, contatos, finanças e
  contratos têm um repositório cada; duplicar estado é regressão.
- Toda alteração de interface precisa ser conferida no preview, nos três modelos, antes de
  ser declarada concluída.

---

## 1. Visão geral do produto

O repositório entrega um **portal de apresentação** e **três modelos de site para lojas de
veículos**, cada um com vitrine pública e painel do lojista. A publicação atual é uma
demonstração estática no GitHub Pages, com dados no navegador. O servidor Node/SQLite do
repositório não é executado pelo Pages; ele existe para a operação real, com escopo ainda
a contratar.

| Peça | O que é | Onde vive |
| --- | --- | --- |
| Portal | Escolha do modelo, comparação de pacotes e acesso às demonstrações | `sites/portal` |
| Modelo 1 — Enterprise Basic | Vitrine direta, azul, busca na abertura | `sites/auto-dealership` |
| Modelo 2 — Enterprise Expert | Vitrine panorâmica, cinza azulado, comparação e favoritos | `sites/popular-dealership` |
| Modelo 3 — Enterprise Premium | Showroom editorial, âmbar, fotografia ampla | `sites/luxury-dealership` |
| Núcleo compartilhado | Painel do lojista, vitrine, utilitários e serviços usados pelos três modelos | `packages/merchant-core` |
| Servidor | API Node 22 sobre `node:http`, SQLite por instalação | `server` |
| Astro guardado | `sites/loja` e `sites/painel`, sem uso na apresentação oficial | `sites/loja`, `sites/painel` |

O monorepo é `sites-modelos-monorepo` v1.0.0, com workspaces em `sites/*`. O pacote
`packages/merchant-core` não é um workspace npm: é consumido por caminho relativo pelos
três sites.

---

## 2. Arquitetura do repositório

### 2.1 Camadas

```
sites/portal            → hub de modelos
sites/<modelo>          → vitrine pública (Vite + React)
packages/merchant-core  → painel do lojista + lógica compartilhada
server/                 → API, banco, política, migrações
contracts/openapi.yaml  → contrato gerado da política central
scripts/                → build, verificações e harness de runtime
docs/                   → documentação operacional e contratual
```

### 2.2 Núcleo compartilhado

`packages/merchant-core/src` concentra o que os três modelos usam:

| Pasta | Conteúdo |
| --- | --- |
| `pages/` | 23 telas, incluindo `DashboardView`, `InventoryView`, `LeadsView`, `AgendaView`, `ContractsCenter`, `FullFinancialView`, `SalesFunnelView`, `OlxHubView`, `AnalyticsView` |
| `components/` | Layout do painel, componentes de estoque, financeiro, contratos e comuns |
| `utils/` | 66 módulos puros: `vehicles`, `inventoryLifecycle`, `storeMetrics`, `leadsCrm`, `agendaCrm`, `dreStatement`, `salesFunnel`, `olxListings`, `merchantAccess` |
| `services/` | 18 módulos de estado e integração: `vehiclesRepository`, `storeSync`, `storeSyncRemote`, `apiClient`, `olxHub`, `financeRepository`, `reminders` |
| `styles/` | `store-themes.css` (vitrines) e `merchant-light.css` (painel) |

### 2.3 Servidor

Node 22, `node:http` sem framework, SQLite por instalação.

| Pasta | Conteúdo |
| --- | --- |
| `server/src/routes/` | 17 arquivos de rota: `auth`, `inventory`, `lead`, `contract`, `customer`, `dashboard`, `media`, `reminder`, `settings`, `site`, `storeProfile`, `tier2`, `tier3`, `user`, `access`, `vehicleData`, `util` |
| `server/src/services/` | 28 serviços: contratos, consignação, financeiro, FIPE, mídia, uso, backup, adaptadores externos |
| `server/src/database/migrations/` | 13 migrações numeradas (002 a 014), com backup automático |
| `server/src/policy.js` | Política central que nega por padrão |
| `server/src/modules.js` | Pacotes e módulos avulsos, fonte única da verdade |

---

## 3. Modelos visuais e planos

### 3.1 Regra principal

Qualquer visual pode ser usado com qualquer pacote. O visual define o layout; os recursos
seguem o pacote, configurado por instalação em `VITE_STORE_TIER`
(`packages/merchant-core/src/utils/storePlan.js`). O pacote no nome de cada modelo é apenas
a referência comercial.

### 3.2 Pacotes e módulos

Definidos em `server/src/modules.js`:

| Pacote | Tier | Módulos |
| --- | --- | --- |
| Basic | 1 | `dashboard`, `inventory`, `leads`, `financing`, `contracts`, `users`, `settings`, `customers`, `audit_lgpd`, `store_profile`, `access_control` |
| Expert | 2 | Basic + `clients`, `fipe`, `financial`, `analytics`, `trade_in`, `services`, `favorites`, `funnel`, `compare`, `tco`, `dossier`, `price_alert`, `virtual_consultant` |
| Premium | 3 | Expert + `consignments`, `contracts_adv`, `financial_full`, `market_pricing`, `stories` |

`ai` é avulso puro: não pertence a nenhum pacote. `CORE_MODULES` fica sempre ativo, porque
sem ele a loja perde painel ou acesso.

### 3.3 Identidade visual

| Modelo | `data-merchant-theme` | Cor de ação | Texto de valor | Destaque de gráfico |
| --- | --- | --- | --- | --- |
| Enterprise Basic | `classic` | `#1759b5` | `#10243e` | `#5b94e6` |
| Enterprise Expert | `workspace` | `#285a76` | `#1d303e` | `#6897b2` |
| Enterprise Premium | `editorial` | `#8d560d` | `#4a3413` | `#c9a227` |

Os temas das vitrines ficam em `store-themes.css`; o painel lê o `variant` do modelo em
`components/common/accountThemes.js` e aplica as regras de `merchant-light.css`.

**Regra de duas cores no painel.** Cada painel usa apenas dois tons: a cor de ação do modelo
e o vermelho de urgência `#b3261e` para SLA vencido e contadores de atenção. Textos
secundários usam a variante clara do próprio tom de ação; o branco aparece só sobre badges
preenchidos. Não existe terceira cor informativa nos indicadores.

**Botões de WhatsApp.** Seguem a cor de ação do modelo, com hover próprio, nos três temas.
O verde fixo `#0f7a52` foi removido do painel.

---

## 4. Painel do lojista

### 4.1 Perfis e permissões

Três perfis: `proprietario`, `gerente`, `atendente`. A tabela de rotas está em
`packages/merchant-core/src/utils/merchantAccess.js` e é aplicada por
`canAccessMerchantRoute(routeId, tier, role)`.

| Rota | Tier | Perfis |
| --- | --- | --- |
| `dashboard`, `inventory`, `leads`, `agenda`, `store`, `access` | 1 | todos |
| `financing`, `contracts` | 1 | gerente, atendente |
| `fipe`, `olx`, `funnel` | 2 | conforme perfil |
| `financial`, `financial_full`, `audit_lgpd` | 2 e 3 | proprietário |
| `analytics`, `consignments`, `contracts_adv` | 2 e 3 | gerente |
| `market_pricing`, `stories` | 3 | conforme perfil |

O proprietário acessa tudo o que o tier libera. A regra nega por padrão: rota sem entrada na
tabela não abre.

### 4.2 Módulos operacionais

- **Painel de Controle:** período global (hoje, semana, mês, ano, 12 meses, personalizado),
  metas por loja em `store_dashboard_goals_<storeKey>`, exportação CSV e PDF, atenção do dia
  e contatos em atendimento.
- **Gestão de Estoque:** cadastro mestre, detalhado na seção 5.
- **Contatos e propostas:** etapas exclusivas, SLA de primeira resposta, histórico, propostas
  com trava de margem e pós-venda.
- **Agenda e próximas ações:** lembretes, SLA configurável, conflitos de visita, fuso
  `America/Sao_Paulo`, exportação `.ics`.
- **Contratos e termos:** recibo de sinal, termo de vistoria simples e compra e venda, com
  prévia, impressão, histórico e atualização do estoque.
- **Central OLX:** conta simulada, anúncios do estoque, chat que gera lead, marcação de
  anúncio desatualizado quando o preço muda.
- **Financeiro por veículo:** razão por veículo, despesas fixas da loja, integração com a DRE.
- **DRE & Comissionamento:** capital próprio separado de consignado e parceiro, comissões por
  vendedor.
- **Funil de Vendas & Giro:** etapas, conversão, tempo de primeira resposta e alertas de giro.
- **Métricas do Site:** eventos internos de página, anúncio e WhatsApp, sem Google Analytics.
- **Precificador FIPE e precificador de mercado:** avaliação, proposta e comparação.

---

## 5. Gestão de Estoque — fonte única do veículo

### 5.1 Repositório mestre

`packages/merchant-core/src/services/vehiclesRepository.js` é o cadastro único. Cadastro,
edição, fotos, reserva, venda e devolução propagam em tempo real para Painel de Controle,
DRE & Comissionamento, Financeiro por veículo, Central OLX, Funil de Vendas & Giro, Contatos
e propostas, Agenda e Métricas do site. Não existe cópia paralela do veículo.

### 5.2 Idade do estoque

`data_entrada` é obrigatória no cadastro. Os dias em pátio saem de `getDaysInStock`
(`packages/merchant-core/src/utils/vehicles.js`), no fuso `America/Sao_Paulo`. O mesmo número
aparece no estoque, no Funil e no Painel. Veículo legado sem data mostra o selo `Sem data`,
nunca `0 dias`.

### 5.3 Modalidade e capital

Só veículos `Próprio` entram no capital imobilizado e no custo do estoque próprio da DRE.
`Consignado` e `Parceiro` aparecem separados, com GMV de terceiros, e não somam capital
próprio.

### 5.4 Leitura da tela

Faixa de KPIs clicável (disponíveis, próprios, consignados, parceiros, tempo médio real com
parados acima da meta e pendências de anúncio), busca por modelo, marca, versão, cor, ano,
placa, chassi, RENAVAM ou código interno, pílulas com contadores por modalidade e situação,
filtros de visibilidade, publicação OLX, pendências, blindado e ordenação, e alternância
entre grade de cards e tabela de auditoria.

### 5.5 Ciclo de vida

| Transição | Exige | Efeito |
| --- | --- | --- |
| `Reservado` | contato, validade, sinal | alerta na Agenda ao vencer |
| `Vendido` | data, valor, comprador, vendedor, pagamento | pausa na OLX, sai do estoque ativo, entra em vendidos e na DRE |
| `Devolvido` | data e motivo | sai da vitrine, pausa na OLX, não entra como venda |
| Arquivar | motivo | mantém histórico sem excluir |

Exclusão definitiva é bloqueada quando há custo, proposta, contrato, contato ou venda; a
interface oferece arquivar ou alterar status.

### 5.6 Fotos

Upload múltiplo com reordenação, capa explícita e roteiro de ângulos. O mínimo de fotos é
configurável pela loja e o card sinaliza galeria incompleta antes de publicar na vitrine ou
na OLX.

---

## 6. Dados e persistência

### 6.1 Modo demonstração

Tudo fica no navegador, separado por loja. Chaves principais:

| Chave | Conteúdo |
| --- | --- |
| `store_vehicles_<loja>` | estoque |
| `store_leads_<loja>` | contatos e propostas |
| `store_sales` | vendas fechadas |
| `store_dashboard_goals_<loja>` | metas do painel |
| `store_tool_samples_<loja>` | amostras das ferramentas avançadas |
| `store_access_<loja>` | contas e sessões da equipe |

Não há sincronização entre dispositivos. Limpar o cache apaga os dados; o backup JSON do
Financeiro por veículo é a saída prevista.

### 6.2 Modo servidor

SQLite por instalação, com `DATA_DIR`, `DATABASE_PATH` e `DATA_ENCRYPTION_KEY`. Dados
sensíveis são cifrados com AES-256-GCM e chave por instalação. Migrações numeradas fazem
backup automático antes de aplicar.

---

## 7. Servidor e API

- Política central que nega por padrão, com perfis e módulos por flag.
- Contrato `contracts/openapi.yaml` gerado da política por `npm run openapi`, com verificação
  em `npm run openapi:check`.
- Franquia de consumo em `usage_events`, por instalação.
- Logs estruturados com `installation_id` e `request_id`, sem corpo, query ou dados pessoais.
- Adaptadores externos respondem `nao_configurado` sem chave e `erro` em falha. Nunca fingem
  sucesso.

Integrações e decisões pendentes estão no [prompt de integrações](PROMPT-INTEGRACOES.md).

---

## 8. Verificações e CI

| Comando | Cobertura | Situação em 21/12/2026 |
| --- | --- | --- |
| `npm run test:merchant` | 286 testes de núcleo, painel e utilitários | 286/286 |
| `npm run test:server` | 165 testes de API, política, migrações e isolamento | 165/165 |
| `npm run check:ui` | 6 grupos: `market_pricing`, `funnel`, `stories`, `audit_lgpd`, `store`, `access` | OK |
| `npm run check:runtime` | 40 verificações em jsdom sobre o `dist` | 40/40 |
| `npm run build` | portal, três modelos e artefatos | exit 0 |

O `check:runtime` cobre os três modelos em cenários `normal`, `edited-demo`, `motion`,
`legacy-media`, `no-media`, `invalid-storage`, `invalid-favorites`, `legacy-favorites`,
`lan-http`, `legacy-staff`, `invalid-account` e `staff-entry`, além de agenda, acessos por
perfil, favoritos e comparação. Aceita filtro por `CHECK_RUNTIME_ONLY`.

O workflow `Deploy to GitHub Pages` (`.github/workflows/deploy.yml`) roda validação de fonte,
build, `check:runtime` e publicação. O `ci.yml` cobre contrato OpenAPI, testes do servidor,
isolamento entre instalações e varredura de segredos; o `codeql.yml` faz SAST.

**Regra de validação.** Antes de qualquer push: `TZ=UTC npm run test:merchant`,
`npm run test:server`, `npm run check:ui`, `npm run build` e `npm run check:runtime`. O fuso
UTC é obrigatório porque a CI roda em UTC e o produto usa `America/Sao_Paulo`.

---

## 9. Decisões

| # | Decisão | Situação |
| --- | --- | --- |
| P1 | Back-end único e padronizado; planos diferem só em módulos ligados e na marca do front | Aprovada em 04/12/2026 |
| P2 | Qualquer visual com qualquer pacote (`VITE_STORE_TIER`); recursos seguem o pacote | Aprovada em 04/12/2026 |
| P3 | Uma instalação por cliente, com SQLite e chave de cifragem próprios | Aprovada em 04/12/2026 |
| P4 | Estoque como fonte única, com `vehiclesRepository` e `getDaysInStock` | Implementada em 18/12/2026 |
| P5 | Só `Próprio` entra no capital imobilizado da DRE | Implementada em 18/12/2026 |
| P6 | Painel com duas cores por modelo e WhatsApp na cor de ação | Implementada em 21/12/2026 |
| P7 | Publicação oficial são os protótipos Vite; Astro fica guardado | Vigente |

---

## 10. Fora de escopo até aprovação

- Raspagem de portais de anúncio.
- Assinatura eletrônica integrada.
- Consulta de crédito ou score.
- Acesso direto a Senatran ou Detran sem autorização.
- Sincronização entre dispositivos no modo demonstração.
- Back-end por cliente, fork ou código específico de loja.

---

## 11. Ordem de execução

1. **Documentação e contrato:** manter `docs/` e `contracts/openapi.yaml` alinhados ao código.
2. **Estoque:** concluir a tela de consulta por placa e a autorização da Senatran.
3. **CRM:** levar os leads da vitrine para a API nos três modelos, saindo do `localStorage`.
4. **Contratos e consignação:** PDF no servidor, fluxo gov.br, upload do assinado.
5. **Financeiro:** DRE, comissões, funil e giro só com dados reais.
6. **Auditoria e LGPD:** completar cobertura.
7. *(Fase 2)* Meta/WhatsApp e financiamento multibanco.
8. *(Fase 3)* Instagram Stories, IA e precificador de mercado.

Cada etapa termina com o Definition of Done assinado por um humano.

---

## 12. Formato de entrega

Plano curto · código com testes · `contracts/openapi.yaml` atualizado quando houver rota nova ·
verificação no preview nos três modelos · checklist do DoD como rascunho · lista de decisões
**[GATE HUMANO]**.

---

## Anexo: estado do repositório em 21/12/2026

| Item | Situação |
| --- | --- |
| Último commit | `ff29ff8` — `docs: registra gestao de estoque como fonte unica e tokens de tema do painel` |
| Actions | run 162 em `ff29ff8`: success |
| Testes | 286 merchant, 165 server, `check:ui` OK, 40 runtime |
| Build | exit 0 |
| Árvore de trabalho | limpa, exceto `.abacusai/` e `sites/painel/.astro/`, que não são versionados por decisão do responsável |
| Pendências conhecidas | aviso de Node 20 nos actions da CI (não bloqueante); avisos de tamanho de chunk no build (não bloqueante); divergência de definição entre "SLA vencido" do Painel e "sem 1ª resposta" do Funil |

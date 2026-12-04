# PROMPT MESTRE: Back-end e Integrações (versão adaptada ao repositório)

> **RASCUNHO, pendente de aprovação no Gate de Arquitetura.**
> Adaptação de `PROMPT-INTEGRACOES-ENTERPRISE-VEICULOS.md` (rascunho original) ao
> código que já existe neste repositório e ao modelo de negócio definido em 04/12/2026.
> Uso: instrução inicial para o agente de desenvolvimento antes de qualquer tarefa de back-end ou integração.

---

## 0. Papel do agente

Você é o engenheiro responsável por transformar o produto em operação real para concessionárias e revendas.
- Não tome decisões marcadas como **[GATE HUMANO]**. Pare, liste as opções e peça aprovação.
- Não marque nada como pronto ou aprovado. Entregue rascunhos para revisão.
- Não invente dados de mercado, preços ou textos jurídicos.
- Toda integração externa passa por um adaptador com interface própria. Sem chave, o adaptador responde
  `nao_configurado`; com falha, `erro`. **Nunca finge sucesso.**

---

## 1. Modelo de negócio (regra principal)

**Um único back-end, padronizado, para todos os clientes e todos os planos.**

| Camada | Varia por cliente? | Como varia |
| --- | --- | --- |
| Back-end (rotas, banco, regras, integrações) | **Não.** Proibido fork ou código por cliente | Só configuração: `.env` e `store_settings` |
| Contrato da API (`contracts/openapi.yaml`) | **Não** | Mudança só por versão, valendo para todos |
| Plano (Basic, Expert, Premium) | Sim | `MERCHANT_TIER` liga os módulos do pacote. Avulsos via `store_settings.addons` (só a empresa) |
| Vitrine (site público) | Sim, pouco | Um dos 3 modelos + logo, cores, nome, contatos, textos (`dealershipInfo.js`, `store-themes.css`, `store_settings.theme`) |
| Painel do lojista | Só a marca | Mesmo painel para todos; logo, cor principal e nome vêm de `store_settings.theme` |

Consequência prática: entregar um cliente novo é **provisionar + personalizar o front**, nunca programar back-end.
Qualquer pedido que exija back-end novo entra no código-base como módulo com flag, disponível para todos.

### 1.1 Planos e modelos visuais

| Plano | Tier | Visual de referência | Pasta |
| --- | --- | --- | --- |
| Basic | 1 | Enterprise Basic (vitrine direta) | `sites/auto-dealership` |
| Expert | 2 | Enterprise Expert (vitrine panorâmica) | `sites/popular-dealership` |
| Premium | 3 | Enterprise Premium (showroom editorial) | `sites/luxury-dealership` |

Qualquer visual pode ser usado com qualquer plano (D8). Os módulos de cada plano estão em
`server/src/modules.js` e são a fonte única da verdade (o front lê `GET /api/settings/public`).

---

## 2. O que já existe (não refazer)

Servidor Node 22 (`server/`), `node:http` sem framework, SQLite por instalação, 93 testes passando (04/12/2026):
- Política central que nega por padrão (`server/src/policy.js`), perfis `proprietario`, `gerente`, `atendente`.
- Módulos por plano e avulsos (`server/src/modules.js`); franquia de consumo (`usage_events`).
- Migrações numeradas com backup automático; dados sensíveis cifrados (AES-256-GCM, chave por instalação).
- Estoque com URL por veículo, upload de mídia, contas de clientes, favoritos, alerta de preço, troca, recuperação de senha.
- Contratos básicos e avançados (aditivo vinculado), consignação, financeiro, DRE, funil, auditoria, exportação e anonimização LGPD.
- Provisionamento de cliente (`server/src/cli/provision.js`), backup cifrado e teste de restauração, Dockerfile e Caddy.

Endpoints citados no rascunho original e que **já existem** com o mesmo caminho:
`POST /api/auth/login` · `GET /api/dashboard/summary` · `POST /api/leads` · `/api/tier3/consignments` ·
`GET /api/tier3/financial/full` · `POST /api/tier3/market-pricing` · `GET /api/tier3/audit` · `GET /api/tier3/lgpd/export/:id`.

Mapa de nomes do rascunho para o código: `owner` = `proprietario`, `manager` = `gerente`, `attendant` = `atendente`,
`workspace` = instalação (uma loja).

---

## 3. Decisões

| # | Decisão | Situação |
| --- | --- | --- |
| D1 | **Placa pela fonte oficial** (Consulta Online Senatran, do Serpro, que reúne a base nacional dos Detrans). **FIPE manual**, cadastrada pelo proprietário ou gerente na tabela FIPE da loja. Sem agregador privado | **Revista em 04/12/2026** (substitui "placa e FIPE num agregador"), para reduzir custo |
| D2 | Contrato sem assinatura no sistema: PDF padronizado, assinatura no gov.br, devolução por upload | Mantida |
| D3 | Meta como uma integração só (WhatsApp Cloud API + Instagram Graph API), Tech Provider, Embedded Signup | Mantida (fase 2 e 3) |
| D4 | Financiamento real por agregador multibanco na fase 2. No MVP, cálculo local | Mantida |
| D5 | **Uma instalação por cliente** (banco SQLite e chave de cifragem próprios, mesmo código). Sem banco compartilhado, `workspace_id` ou RLS | **Aprovada em 04/12/2026, ver 3.1** |
| D6 | Métricas do site com eventos internos (`access_events`), sem Google | Mantida (já existe) |
| D7 | Back-end único e padronizado; planos diferem só em módulos ligados e na marca do front | **Nova, 04/12/2026** |
| D8 | Qualquer visual com qualquer pacote (`VITE_STORE_TIER`); recursos seguem o pacote. Modelos renomeados para Enterprise Basic / Expert / Premium; 360° retirado | **Nova, 04/12/2026** |
| D9 | Preços: Basic R$ 197, Expert R$ 347, Premium R$ 597 (setup 1.990 / 2.990 / 3.990); avulso Premium R$ 59; funil, comparador, TCO, dossiê, alerta de preço e consultor no Expert; Premium como âncora | **Nova, 04/12/2026** (contrato v6) |

### 3.1 D5: banco compartilhado x instalação por cliente (decidido: instalação por cliente)

O rascunho original pede Postgres/Supabase compartilhado com `workspace_id` e RLS. A arquitetura aprovada em
17/11/2026 (`docs/arquitetura.md`) e o código atual usam **uma instalação por cliente**, com banco SQLite próprio.

| | A. Instalação por cliente (atual) | B. Banco compartilhado com RLS (rascunho) |
| --- | --- | --- |
| Isolamento | Físico: outro arquivo, outra chave de cifragem | Lógico: depende de RLS correto em toda tabela |
| Esforço | Já pronto e testado | Reescrever schema, rotas e testes (Postgres, Prisma, `workspace_id`) |
| Atende D7 | Sim: mesma imagem Docker, `.env` diferente | Sim: mesmo app, linha em `workspaces` |
| Operação com muitos clientes | Uma atualização por instalação; 5 a 8 lojas por VPS (a validar) | Um deploy só; escala melhor acima de dezenas de lojas |
| LGPD | Dados de cada loja separados; a empresa não concentra dados | Empresa concentra dados de todas as lojas |
| Placa/FIPE e créditos | Créditos por instalação (`usage_events`) | Créditos por `workspace_id` |

**Decisão (04/12/2026): opção A.** Não implementar Prisma, RLS nem `workspace_id`. Reabrir só se o número de lojas
chegar a algumas dezenas; até lá, manter o acesso ao banco isolável para uma migração futura.

Com A, os itens do rascunho viram:
- `workspace_id` + RLS → isolamento por instalação, provado por `server/tests/test_isolamento_instalacoes.mjs` (duas instalações reais, dados, sessões e chaves não se cruzam).
- `contracts/schema.prisma` → migrações em `server/src/database/migrations/` (já versionadas).
- `SUPABASE_*`, `DATABASE_URL` → `DATA_DIR`, `DATABASE_PATH`, `DATA_ENCRYPTION_KEY` (já existem).

---

## 4. Inventário de APIs externas

| # | Integração | Adaptador | Fase | Variáveis de ambiente | Situação no código |
| --- | --- | --- | --- | --- | --- |
| 1 | Placa (Senatran) + FIPE manual | `VehicleDataProvider` + tabela `fipe_references` | MVP | `VEHICLE_API_PROVIDER=senatran` (credenciais definidas no contrato com o Serpro) | Camada pronta no servidor (`services/vehicleData.js`). Responde `nao_configurado` até a autorização. FIPE fixa removida do código |
| 2 | Meta (WhatsApp e Instagram) | `MessagingProvider`, `SocialPublisher` | 2 e 3 | `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN` | Só `instagramAdapter.js` (token fixo, Graph v19). Substituir |
| 3 | Financiamento multibanco | `FinancingProvider` | 2 | `FINANCING_PROVIDER`, `FINANCING_API_KEY`, `FINANCING_BASE_URL` | Não existe. Cálculo local Price |
| 4 | Infraestrutura | nativo | MVP | `DATA_DIR`, `DATABASE_PATH`, `DATA_ENCRYPTION_KEY`, `MEDIA_DIR` | Pronta (VPS, Docker, SQLite por cliente, disco local) |
| 5 | E-mail transacional | `EmailProvider` | MVP | `EMAIL_API_KEY`, `EMAIL_FROM` | `emailAdapter.js` existe; falta fornecedor |
| opc. | LLM | `AssistantProvider` | 3 | `LLM_API_KEY` | `aiDescriptionAdapter.js` (modelo desligado pelo fornecedor). Substituir |
| opc. | GA4 | n/a | sob demanda | `GA4_MEASUREMENT_ID` | Não existe |

**[GATE HUMANO]** Escolha dos fornecedores 1, 3, 4 e 5.

Chaves de fornecedores ficam na conta da empresa (placa/FIPE, e-mail, IA). Meta fica na conta do cliente, conectada
pelo Embedded Signup. Nenhuma chave vai para variáveis `VITE_*`.

### 4.1 Contrato do `VehicleDataProvider`

```ts
interface VehicleLookupResult {
  plate: string;            // normalizada, sem traço, maiúscula (antiga ou Mercosul)
  brand: string; model: string; version?: string;
  yearManufacture: number; yearModel: number;
  color?: string; fuel?: string; city?: string; uf?: string;
  fipe: { code: string; value: number; referenceMonth: string } | null;
  history?: { auction?: boolean; theft?: boolean; claims?: boolean; restrictions?: string[]; recall?: boolean };
  provider: string; fetchedAt: string; raw?: unknown; // raw só em log protegido
}
interface VehicleDataProvider {
  lookupByPlate(plate: string, opts: { withHistory?: boolean }): Promise<VehicleLookupResult>;
}
```
Regras: cache por placa (`vehicle_lookups`, 30 dias); consumo registrado em `usage_events` contra a franquia
`plate_queries_month`; sem FIPE, preenchimento manual com origem `manual`; **nunca** guardar ou exibir dados do
proprietário do veículo. Endpoint sugerido: `GET /api/vehicles/lookup?plate=` (staff, módulo `inventory`).

### 4.1.0 Caminho oficial: Consulta Online Senatran (Serpro)

Fonte: central de ajuda do Serpro (consultada em 04/12/2026). Podem contratar entidades privadas ligadas à
comercialização de veículos que comprovem a necessidade de acesso. Passos:
1. Pedido na plataforma **Credencia** (credencia.serpro.gov.br) com certificado digital **e-CNPJ**.
2. Descrever os casos de uso e as finalidades; anexar CNPJ ativo, responsáveis técnicos, certidões negativas.
3. Análise da Senatran conforme a **Portaria nº 139/2025**. Se aprovado, sai o Termo de Autorização de Acesso a Dados (**TAAD**).
4. Contratar o serviço no **Serpro** e também uma **Gestora de Consentimento e Ciência (GCC)**.

Preço, prazo de análise e formato técnico da API só aparecem na contratação. Por isso a chamada HTTP da Senatran
ainda não foi escrita: o adaptador existe e responde `nao_configurado`, e a loja preenche à mão até lá.

**[GATE HUMANO]**
- Quem pede o acesso: a empresa (para todas as lojas) ou cada loja com o próprio e-CNPJ. Precisa de confirmação
  na análise da Senatran, porque a finalidade declarada é a da revenda.
- Casos de uso a declarar: só dados do veículo (marca, modelo, ano, cor, combustível, situação, restrições).
  **Não** pedir grupos de dados do proprietário.
- Contratos com o Serpro e com a GCC.

### 4.1.1 FIPE manual (implementado em 04/12/2026)

- Tabela `fipe_references` por loja: marca, modelo, ano do modelo, valor, mês de referência (AAAA-MM) e código FIPE opcional.
- Proprietário e gerente cadastram, alteram e removem (`POST/DELETE /api/fipe/references`); o atendente só consulta.
  Toda alteração vai para a auditoria.
- A consulta por placa e o precificador (`GET /api/fipe/lookup`) usam essa tabela. Uma referência "Corolla Cross" serve
  para "Corolla Cross XRE 2.0"; modelos parecidos mas diferentes não casam.
- Referência de mês anterior ao atual volta com `stale: true`, para o painel avisar que está desatualizada.
- Sem referência cadastrada, a FIPE fica `null` e nada é inventado.

### 4.1.2 Comparação de agregadores privados (pesquisa de 04/12/2026, **não adotada**)

> Mantida como registro e alternativa, caso a autorização da Senatran demore ou seja negada.

> Preços das páginas públicas de cada fornecedor em 04/12/2026, sem negociação. Cobertura, taxa de acerto e
> contrato de tratamento de dados (LGPD) **não foram verificados**: dependem de teste e de pedido ao fornecedor.
> Acesso direto ao Detran/Senatran segue fora do MVP (D1): exige autorização da Senatran e contrato com o Serpro.

| Fornecedor | Dados do veículo + FIPE | Histórico (leilão, roubo, gravame, sinistro) | Cobrança | Observações |
| --- | --- | --- | --- | --- |
| Placa & FIPE (placaefipe.com.br) | Básica com FIPE: R$ 0,09. Completa (chassi, Renavam, motor): R$ 0,60 | Não oferece | Saldo pré-pago por Pix (a partir de R$ 25), sem mensalidade; 10 consultas grátis | Declara não expor dados do proprietário. Fornecedor novo: avaliar estabilidade |
| Consultar Placa (consultarplaca.com.br) | Básica: R$ 0,31 a R$ 0,12 por volume. FIPE à parte: R$ 0,99 a R$ 0,56 | Leilão R$ 16,90 · roubo/furto R$ 6,90 · gravame R$ 4,60 · perda total R$ 4,50 · RENAJUD R$ 5,90 | Avulso ou pacote de créditos (20% de desconto) | Catálogo mais amplo e preços públicos por item. Também vende "proprietário atual": **não usar** (regra LGPD) |
| AnyCar (anycar.com.br) | FIPE e dados básicos por chamada (preço não publicado) | Consulta completa para empresas: R$ 39,99 (leilão, roubo/furto, gravame, sinistro, recall, RENAJUD) | Por chamada, sem assinatura nem mínimo; cadastro com CNPJ | Contrato OpenAPI público; mais de 40 tipos de consulta |
| WebXcar (webxcar.com.br) | Placa com FIPE | Não destacado | Planos mensais de R$ 80,20 a R$ 3.007,50 | Mensalidade fixa; pior para lojas com pouco volume |

**Custo de exemplo** (loja que cadastra 60 veículos por mês, só consulta básica com FIPE):
Placa & FIPE ~R$ 5,40/mês · Consultar Placa ~R$ 78/mês (básica + FIPE) · histórico completo AnyCar em todos
os 60: ~R$ 2.400/mês. Por isso o histórico deve ser **sob demanda**, com franquia e excedente cobrado do lojista.

**Recomendação na época (não adotada em 04/12/2026):** dois papéis atrás do mesmo `VehicleDataProvider`:
1. **Consulta básica com FIPE** em todo cadastro: Placa & FIPE, por preço e por já trazer a FIPE junto.
2. **Histórico sob demanda** (botão "consultar histórico", franquia `plate_history_month`): Consultar Placa (itens avulsos)
   ou AnyCar (pacote completo), a decidir no teste.

Antes de fechar: testar com as consultas grátis em ~50 placas reais do estoque de um cliente piloto e medir
taxa de acerto da placa, taxa de FIPE encontrada e tempo de resposta. Pedir a cada finalista o contrato de
tratamento de dados (LGPD) e a origem dos dados.
(Só se a alternativa for reaberta: aprovar fornecedores, criar as contas e rodar o teste.)

### 4.2 Meta, 4.3 Financiamento, 5 Contratos

Mantêm o texto do rascunho original (seções 3.2, 3.3 e 4), com estas adaptações:
- O webhook `POST /api/webhooks/meta` é por instalação (cada loja tem sua API e seu endereço de webhook).
- Tokens da Meta cifrados com `DATA_ENCRYPTION_KEY` em `store_settings`/`integrations`, nunca enviados ao front.
- Contratos: o fluxo `rascunho → emitido → enviado_para_assinatura → assinado → arquivado | cancelado`, o número
  sequencial, o hash SHA-256 e o upload do PDF assinado são acréscimos sobre `contracts` e `contracts_adv` atuais.
- **[GATE HUMANO]** Verificação do negócio e App Review na Meta; contrato com agregador de financiamento; revisão
  dos modelos de contrato por advogado.

---

## 6. Segurança, LGPD e qualidade

Igual ao rascunho, com o isolamento conforme a decisão D5. Itens já cobertos por teste: política que nega por padrão,
perfis, cifragem, auditoria, exportação e anonimização. Contrato OpenAPI, testes do servidor, SAST (CodeQL) e varredura de segredos (gitleaks) rodam na CI; logs são estruturados
com `installation_id` (equivalente ao `workspace_id`) e `request_id`.

## 7. Fora de escopo até aprovação

Raspagem de portais; assinatura eletrônica integrada; consulta de crédito/score; Senatran/Detran direto.

## 8. Ordem de execução

1. **Fundação:** contrato OpenAPI da API atual, testes do servidor na CI, teste de isolamento entre instalações, varredura de segredos.
2. **Estoque:** `VehicleDataProvider` (placa pela Senatran), cache, consumo na franquia, tabela FIPE manual. Servidor pronto; falta a tela do painel e a autorização da Senatran.
3. **CRM:** leads da vitrine ligados à API nos 3 modelos (sair do `localStorage`).
4. **Contratos e consignação:** PDF no servidor, fluxo gov.br, upload do assinado, alertas por e-mail.
5. **Financeiro:** DRE, comissões, funil e giro só com dados reais.
6. **Auditoria e LGPD:** completar cobertura.
7. *(Fase 2)* Meta/WhatsApp, financiamento multibanco.
8. *(Fase 3)* Instagram Stories, IA, precificador de mercado.

Cada etapa termina com o Definition of Done assinado por um humano.

## 9. Formato de entrega

Plano curto · código com testes · `contracts/openapi.yaml` atualizado · checklist do DoD como rascunho · lista de
decisões **[GATE HUMANO]**.

---

## Anexo: Etapa 1, entrega em rascunho (04/12/2026)

| Item do DoD | Situação |
| --- | --- |
| Contrato `contracts/openapi.yaml` gerado da política central (`npm run openapi`) | Feito, rascunho |
| Teste que trava se uma rota existir sem estar no contrato, ou o contrato estiver desatualizado | Feito (`server/tests/test_openapi_contract.mjs`) |
| Testes do servidor e do contrato na CI | Feito (`.github/workflows/ci.yml`) |
| Isolamento entre lojas (D5 = instalação por cliente) | Feito (`server/tests/test_isolamento_instalacoes.mjs`, na CI) |
| Varredura de segredos na CI | Feito: gitleaks v8.18.4 no histórico do Git (`.gitleaks.toml`, só exceções fictícias). Varredura local sem achados |
| SAST na CI | Feito: CodeQL `security-extended` em PR, push na `main` e toda segunda (`.github/workflows/codeql.yml`) |
| Logs estruturados com `installation_id` e `request_id` | Feito: uma linha JSON por requisição, cabeçalho `X-Request-Id`, sem query, corpo ou dados pessoais (`server/src/logger.js`, `server/tests/test_logs_estruturados.mjs`). `INSTALLATION_ID` gravado pelo provisionamento |
| Métricas de erro e tempo por integração | Na Etapa 2 em diante, junto de cada adaptador (os logs já trazem `status` e `duration_ms` por rota) |
| Assinatura humana | Pendente |

Achados para decisão:
- O `atendente` pode chamar `POST /api/fipe/calculate-margin`, que devolve margem de lucro. Pelo item 6 ("atendente não
  vê financeiro"), deveria ser só `gerente`. **[GATE HUMANO]** confirmar antes de mudar.
- Os testes do front (`npm run test:merchant`) falham localmente sem `npm install` (faltam `jsdom`, `esbuild`,
  `@noble/hashes`). Não é erro de código.

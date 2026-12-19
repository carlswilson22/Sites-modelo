# Arquitetura do sistema para concessionárias

**Status:** proposta para aprovação (Fase 2). Não é compromisso contratual.
**Data:** 17/11/2026.
**Base:** estudo do repositório Sites-modelo (commit `3f3961d`) e pesquisa de APIs da Fase 1.

## 1. Decisões já tomadas

| Tema | Decisão |
| --- | --- |
| Modelo de implantação | Uma instalação por cliente, a partir de **um único código-base** |
| O que varia por cliente | Somente o front-end (identidade visual, conteúdo) e a configuração |
| O que nunca varia | O código do back-end. **Proibido fazer fork do back-end por cliente** |
| Hospedagem | Hostinger, em uma conta única da empresa (VPS) |
| Wix | Descartado |
| Contas de terceiros | Infraestrutura comum e IA na conta da empresa. Domínio, Meta/Instagram, WhatsApp e Google na conta do cliente |
| Cobrança de IA e consultas pagas | Franquia mensal incluída mais excedente repassado |
| Monitoramento | Painel central da empresa, com métricas agregadas de todas as instalações |

## 2. Visão geral

```
                     Hostinger (conta da empresa)
 ┌─────────────────────────────────────────────────────────────┐
 │ VPS                                                         │
 │  Caddy (HTTPS automático, roteia por domínio)               │
 │   ├─ cliente-a.com.br      → Front A (site)                 │
 │   ├─ api.cliente-a.com.br  → API (instância A) + SQLite A   │
 │   ├─ cliente-b.com.br      → Front B (site)                 │
 │   ├─ api.cliente-b.com.br  → API (instância B) + SQLite B   │
 │   └─ painel.empresa.com.br → Torre de controle (métricas)   │
 └─────────────────────────────────────────────────────────────┘
        │ backup diário             ▲ heartbeat e métricas
        ▼                           │ (sem dados pessoais)
  Armazenamento externo        cada instância envia
```

Cada cliente tem:
- uma instância da API, com **banco próprio** e **segredos próprios**;
- um front-end próprio, com a identidade visual dele;
- um painel do lojista, igual para todos, com logo e cores do cliente.

## 3. Estrutura do código-base

Hoje o `merchant-core` mistura lógica de negócio e telas React, e o servidor importa arquivos desse pacote. O alvo é separar em pacotes com responsabilidade única:

| Pacote | Conteúdo | Origem |
| --- | --- | --- |
| `apps/api` | Servidor, rotas, banco, segurança, integrações | `server/` |
| `packages/domain` | Regras puras: financiamento, precificação, consignação, comissão, contratos, exportação | `merchant-core/src/utils` |
| `packages/api-client` | SDK tipado que o front usa para falar com a API | `apiClient.js`, sem o modo demo híbrido |
| `apps/panel` | Painel do lojista, com tema por variáveis (logo e cores) | `merchant-core/src/pages` e `components` |
| `templates/storefront` | Modelos de site (os 3 atuais, evoluídos), copiados para um repositório por cliente | `sites/*` |
| `apps/control-tower` | Painel interno de monitoramento | novo |
| `tools/provision` | Script que cria uma nova instalação de cliente | novo |

**Contrato entre front e back:** uma especificação OpenAPI versionada (`/api/v1`). O SDK é gerado a partir dela, o que impede o front de depender de detalhes internos.

## 4. Back-end

### 4.1 Tecnologia recomendada

| Item | Recomendação | Motivo |
| --- | --- | --- |
| Linguagem | Node.js (versão LTS ativa) | Já usada, a equipe conhece |
| Framework | Fastify | Validação de entrada, rate limit, CORS e cabeçalhos de segurança prontos. Hoje há `http` puro, sem validação |
| Banco | SQLite, um arquivo por cliente, via `better-sqlite3` | O volume de uma concessionária é pequeno. Backup e entrega ao cliente são simples. O `node:sqlite` embutido ainda é experimental |
| Migrações | Arquivos SQL numerados, aplicados na inicialização, com backup antes | Hoje o schema é `CREATE IF NOT EXISTS` e não evolui com segurança |
| Acesso ao banco | Camada de repositórios | Isola o SQL e permite migrar para Postgres no futuro |
| Validação | Esquemas por rota (JSON Schema ou Zod) | Hoje não há validação |
| Testes | Testes de API em banco em memória, mais testes de contrato OpenAPI | Os 32 testes atuais viram a base |

**Alternativa:** Postgres (por exemplo Supabase). Só compensa se virar multi-tenant ou se o volume crescer. Não recomendo agora.

### 4.2 Módulos e flags

O tier 1/2/3 corresponde aos pacotes **Basic, Expert e Premium**, com conteúdo fixo. Sobre qualquer pacote, a empresa pode ativar **módulos avulsos** por cliente (`store_settings.addons`), sem criar modelo novo nem alterar o código. A IA não faz parte de nenhum pacote e é sempre avulsa. O proprietário da loja não consegue ativar módulos: só a empresa, com a chave `ADMIN_API_KEY`.

Exemplo de configuração por cliente (tabela `store_settings`, editável no painel pelo proprietário e por você):

```json
{
  "store": { "name": "...", "cnpj": "...", "whatsapp": "...", "hours": {} },
  "package": "basic",
  "addons": ["compare", "tco", "ai"],
  "quotas": { "ai_calls_month": 200, "plate_queries_month": 20 },
  "integrations": { "ai": "on", "email": "on", "instagram": "off" }
}
```

### 4.3 Autenticação e acesso

- Dois grupos de contas: equipe (proprietário, gerente, atendente) e clientes do site. Hoje só existe a equipe no banco.
- Sessão salva só o **hash** do token (hoje o token puro é a chave da tabela).
- Cookie `HttpOnly`, `Secure` e `SameSite=Lax`. Front e API no mesmo domínio raiz (`www.` e `api.`), o que evita problemas de cookie entre sites.
- CORS com lista de origens permitidas, vinda da configuração. Hoje reflete qualquer origem.
- Recuperação de senha por e-mail, com link de uso único e prazo curto.
- Rate limit em login, cadastro, recuperação e no envio público de leads.
- Cadastro e desligamento de funcionários pelo proprietário.
- Verificação de cargo em **todas** as rotas, via política central (hoje é feita rota a rota, e algumas ficaram sem).

### 4.4 Dados: o que muda no schema

O banco atual cobre cerca da metade do que o front usa. Acréscimos necessários:

| Necessidade | Novas estruturas |
| --- | --- |
| Veículo completo | Opcionais, destaque, preço original, tags, ficha técnica |
| Mídia | Tabela de mídia (foto, capa e ordem; metadados antigos preservados) com arquivo no servidor |
| Laudo e dossiê | Campos estruturados com a origem registrada (`informado_pela_loja`) |
| Leads | Mensagem, responsável e histórico. Origens alinhadas com o front |
| Clientes do site | Contas de cliente, favoritos, alerta de preço, avaliação de troca |
| Configuração | `store_settings` e `integrations` (tokens cifrados) |
| Métricas | Eventos de acesso (página, anúncio aberto, clique no WhatsApp) no servidor |
| Consumo | `usage_events` (IA, consultas pagas) para a franquia |
| Auditoria | Cobertura de todas as ações sensíveis |

### 4.5 Dados reais, sem números inventados

As rotas de funil, DRE, analytics e relatório bancário passam a calcular **somente a partir dos dados da loja**. Quando não há dado suficiente, respondem "sem dados". Os valores fixos (receita de R$ 580 mil, índice "A+") são removidos. Em demonstração, os dados fictícios vêm do **seed**, nunca do código das rotas.

### 4.6 Mídia

- Upload pela API, com validação de tipo e tamanho.
- Geração automática de versões otimizadas (miniatura, tamanho médio e grande, em WebP).
- Armazenamento no disco do VPS no início, atrás de uma interface `StorageAdapter`. Troca para Cloudflare R2 sem mexer no resto.

## 5. Integrações

Todas passam por adaptadores com a mesma regra: **ou funciona de verdade, ou informa `não configurado` ou `erro`. Nunca finge sucesso.**

| Adaptador | Fornecedor | Situação inicial | Observações |
| --- | --- | --- | --- |
| FIPE | API de terceiros (fipe.online / Parallelum) | Ligado | Cache mensal no banco. Entrada manual como alternativa |
| E-mail | Resend ou Brevo | Ligado | Domínio do cliente verificado (SPF e DKIM) |
| IA | Provedor a escolher (Claude, Gemini ou OpenAI) | Ligado, com franquia | Só gera rascunho. O prompt recebe apenas campos preenchidos e proíbe afirmar laudo, perícia ou crédito sem dado. Registra consumo |
| Placa e histórico | Fornecedor pago por consulta | Desligado | Adicional, com franquia |
| WhatsApp | Link `wa.me` | Ligado | Sem API |
| Instagram | Meta Graph API | Desligado | Conta do cliente. Adicional futuro |
| WhatsApp Cloud API | Meta | Desligado | Conta do cliente. Adicional futuro |
| Portais | Arquivo CSV/XML | Exportação manual | Integração direta só com aprovação do portal |

O modelo de IA fica em configuração. O `gemini-1.5-flash` atual já foi desligado pelo fornecedor, e a falha é escondida por um texto de reserva com afirmações inventadas. Esse comportamento será removido.

## 6. Franquia e repasse

Quando a franquia do mês acaba, o sistema avisa o proprietário e continua operando, cobrando o excedente, ou bloqueia o recurso. A escolha fica no contrato.

| Etapa | Comportamento |
| --- | --- |
| Uso normal | Consome a franquia incluída na mensalidade |
| 80% da franquia | Aviso no painel e por e-mail ao proprietário |
| 100% | Excedente passa a ser registrado, ou o recurso fica bloqueado |
| Fechamento do mês | Relatório de consumo na Torre de controle para você faturar |

**Decisão aprovada (17/11/2026):** ao esgotar a franquia, o sistema **continua funcionando** e o excedente é cobrado.

Escolhi franquia mais excedente (e não valor fixo por uso) porque dá ao cliente uma mensalidade previsível e protege sua margem quando o uso explode.

## 7. Front-end

### 7.1 Site público

| Ponto | Situação atual | Direção |
| --- | --- | --- |
| Página por veículo | O anúncio abre em **modal**, sem endereço próprio | Cada veículo ganha URL própria (`/carros/marca-modelo-ano-id`), com título, descrição e dados estruturados do Google (`Vehicle`) |
| Renderização | Aplicação de página única (SPA) | Renderização no servidor ou pré-renderização, para o Google e as redes sociais lerem o estoque |
| Dados | `localStorage` | Sempre a API, pelo SDK |
| Identidade visual | Três modelos prontos | Template por cliente, com tokens (cores, fontes, logo) e seções configuráveis |

Concessionária vive de busca no Google e de link compartilhado no WhatsApp. O modelo atual, sem URL por veículo, não atende isso.

> **Atualização de 19/11/2026:** o produto passa a ser os próprios protótipos (`sites/auto-dealership`, `sites/luxury-dealership`, `sites/popular-dealership`), ligados ao servidor em modo real (`VITE_MERCHANT_DEMO=false`). Os apps Astro `sites/loja` e `sites/painel` ficam guardados, sem uso e sem novos investimentos. Onde este documento os trata como o front do produto, vale a nota acima.

**Escolha da base do site: Astro (decidido em 17/11/2026 após teste; substituída em 19/11/2026, veja a nota acima).** Mesma página de veículo, 300 requisições: Astro 88 MB de memória e 1,4 ms (mediana); Next.js 154 MB e 4,1 ms. Ambos entregam título e dados estruturados do Google.
- **Opção A (escolhida):** Astro com renderização no servidor e componentes React reaproveitados. Leve em memória, o que importa para várias instalações no mesmo VPS.
- **Opção B:** Next.js. Mais conhecido, mais pesado por instância.

Recomendo um protótipo curto de uma página de veículo nas duas opções antes de fechar.

### 7.2 Painel do lojista

Um painel único para todos os clientes, com **tema por cliente** (logo, cor principal, nome). Os módulos aparecem conforme a lista habilitada. Não há um painel diferente por cliente.

### 7.3 Demonstração de vendas

**Aprovado em 17/11/2026.** A demonstração deixa de ser uma cópia com `localStorage` e passa a ser uma **instalação real** com dados fictícios (`DEMO=true`), reiniciada todo dia. Isso elimina o código duplo (modo demo x modo API), e o cliente vê o produto de verdade. O portal continua como vitrine.

## 8. Implantação na Hostinger

| Item | Decisão |
| --- | --- |
| Produto | VPS Linux (a partir do KVM 1), em uma conta da empresa |
| Isolamento | Um contêiner Docker por instalação, com seu banco, segredos e limite de memória |
| Proxy | Caddy, com HTTPS automático por domínio |
| Capacidade | Estimativa de 5 a 8 clientes pequenos por KVM 1. **A validar em teste de carga** |
| Crescimento | Novo VPS quando o anterior passar de uns 70% de uso |
| Segredos | Arquivo `.env` por cliente, fora do repositório, com chave de cifragem **diferente por cliente** |
| Segurança do servidor | Chaves SSH, firewall, atualizações automáticas e `fail2ban`. Responsabilidade da empresa |

O VPS é uma máquina sem gerenciamento. Atualização do sistema operacional, firewall e backups são trabalho nosso e devem estar no preço da mensalidade.

### 8.1 Provisionamento de um novo cliente

Um script cria, em minutos: pasta, banco, segredos, contêineres, rota do Caddy e usuário proprietário inicial, com troca de senha obrigatória. Em produção, **o seed fictício não roda**.

### 8.2 Atualizações

- Uma versão única do sistema, com número de versão.
- A atualização roda primeiro em um cliente piloto e na demonstração, depois nos demais.
- Cada atualização faz backup antes de migrar o banco e permite voltar atrás.

### 8.3 Backup

| Item | Regra |
| --- | --- |
| Banco | Cópia consistente do SQLite todo dia, mais replicação contínua (Litestream) para armazenamento externo |
| Mídia | Cópia incremental diária |
| Retenção | A definir no contrato |
| Teste | Restauração testada periodicamente, com registro |

## 9. Torre de controle

É o painel interno da empresa para ver todas as instalações em um só lugar.

| Mostra | Exemplo |
| --- | --- |
| Saúde | Online ou fora do ar, versão instalada, último backup, espaço em disco |
| Uso comercial | Leads por dia, acessos ao site, cliques no WhatsApp, veículos publicados |
| Consumo | IA e consultas pagas contra a franquia |
| Erros | Taxa de erro e últimos incidentes |

**Regra de privacidade:** cada instalação envia à Torre apenas **números agregados**, nunca nome, telefone ou mensagem de lead. Os dados pessoais ficam na instalação de cada cliente. Se a empresa precisar ver um lead para dar suporte, usa um **acesso de suporte autorizado pelo cliente e registrado em auditoria**. Isso mantém a empresa fora do papel de quem concentra dados pessoais de todas as lojas, o que evita um risco de LGPD e simplifica o contrato.

Ferramentas sugeridas: Uptime Kuma para disponibilidade, e a Torre própria para as métricas de negócio.

## 10. Segurança: correções obrigatórias

Itens encontrados no estudo e que entram como requisito de qualquer instalação real:

1. Remover a chave de cifragem padrão. Falhar ao iniciar se `DATA_ENCRYPTION_KEY` não estiver definida.
2. Não executar seed em produção. Nenhuma conta com senha conhecida.
3. CORS com lista de origens. Cookie com `Secure`.
4. Limite de tamanho de corpo e validação de entrada em todas as rotas.
5. Rate limit em rotas públicas (leads, cadastro, recuperação) e correção da leitura de IP atrás do proxy.
6. Token de sessão salvo apenas como hash. Corrigir a comparação de data de expiração.
7. Autenticação e cargo exigidos em todas as rotas sensíveis (clientes, exportação LGPD, FIPE, custos).
8. Consentimento LGPD registrado com texto, data e versão, em vez de um valor fixo.
9. CNPJ e nome da loja lidos da configuração, não do código.
10. Atualização regular de dependências e verificação automática de vulnerabilidades.

## 11. Fora do escopo desta arquitetura

Assinatura eletrônica, pagamento on-line, aplicativo móvel, integração direta com bancos e publicação direta em portais. Podem virar adicionais depois, cada um com escopo próprio.

## 12. Ordem de implementação proposta

**Andamento (17/11/2026):** M1 e M2 concluídos no servidor, com 71 testes passando. Entregue: segurança base, migrações numeradas com backup automático, política central que nega por padrão, módulos por flag (a loja não consegue liberar módulos sozinha), configuração da loja, gestão da equipe, estoque completo com URL por veículo, upload de fotos e armazenamento legado, contas de clientes, favoritos, recuperação de senha, troca, métricas reais, franquia de consumo e comando de criação do proprietário. **Ainda não iniciados:** M0 (reorganizar em pacotes e OpenAPI), M3 (e-mail em homologação real), M4 (FIPE real e provedor de IA), M5 (site em Astro e painel) e M6 (provisionamento, backup externo, Torre de controle).

| Etapa | Entrega | Pronto quando |
| --- | --- | --- |
| M0 | Reorganizar o repositório em pacotes e criar a especificação OpenAPI | Testes atuais passando na nova estrutura |
| M1 | Segurança base (seção 10) e migrações | Todos os itens com teste |
| M2 | Novo schema, módulos por flag, configuração da loja, upload de mídia | Estoque completo cadastrado e lido pela API |
| M3 | Contas de cliente, recuperação de senha, e-mail | Fluxo completo com e-mail real em homologação |
| M4 | Integrações (FIPE, IA com franquia, consumo) | Consumo registrado e franquia aplicada |
| M5 | Template de site com URL por veículo, conectado ao SDK, e painel com tema | Um cliente piloto com dados reais |
| M6 | Provisionamento, backup, Torre de controle, demonstração real | Segundo cliente criado em menos de um dia, restauração testada |

## 13. Decisões em aberto

1. ~~Base do site~~ Decidido: Astro.
2. Confirmar SQLite por cliente com `better-sqlite3`.
3. Provedor de IA e de e-mail.
4. Onde guardar os backups externos.
5. ~~Regra de excedente~~ Decidido: o sistema continua e o excedente é cobrado.
6. Faixa de preço dos pacotes de módulos (decisão comercial, fora deste documento).

## 14. Riscos

| Risco | Mitigação |
| --- | --- |
| Muitos clientes em um VPS e uma falha derrubar vários | Limite de memória por contêiner, monitoramento, divisão por VPS |
| Cliente pedir mudança que exija alterar o back-end | Toda mudança entra no código-base como módulo com flag. Nunca um fork |
| Suporte e manutenção consumirem mais horas que o previsto | Preço da mensalidade baseado em horas, com escopo de suporte no contrato |
| Dado pessoal vazar por erro de configuração | Segredos por cliente, auditoria, testes de acesso por cargo |
| Dependência de uma única conta de hospedagem | Backup externo e script de provisionamento que recria tudo em outro provedor |

---

## 15. Atualização (09/12/2026): Aba "Loja" (Módulo Core `store_profile` e Migração 010)

- **Escopo e módulo Core:** o módulo `store_profile` foi adicionado a `CORE_MODULES` e `BASIC` em `server/src/modules.js`, garantindo a presença da aba **"Loja"** em todos os pacotes (1 Basic, 2 Expert e 3 Premium) e nos três visuais (`auto-dealership`, `popular-dealership`, `luxury-dealership`).
- **Modelagem (Migração `010_store_profile.js`):** quatro tabelas dedicadas com integridade referencial, restrições `CHECK` e controle otimista de concorrência (`version`):
  - `store_profile` (linha única `id = 1`): identidade, descrição curta, razão social, nome fantasia, CNPJ, `responsible_name_encrypted` (cifrado com `AES-256-GCM`; CPF não é coletado), contato, endereço estruturado, link do Google Maps, horários (`business_hours_json`), redes sociais (`social_links_json`), texto institucional e até 8 diferenciais.
  - `store_media`: imagens nos slots únicos `logo`, `favicon`, `cover` e galeria (`gallery`, até 6 fotos) com `alt_text`, armazenadas via `storage.js` sob a chave `store/<uuid>.<ext>` e servidas exclusivamente de forma autenticada em `GET /api/store/media/:id`.
  - `store_billing` (linha única `id = 1`): valores em centavos inteiros (`package_amount_cents`, `addon_prices_json`, `adjustments_json`), vencimento, forma de pagamento, status (`em_dia`, `em_atraso`, `nao_informado`), canal do fornecedor e data da atualização pelo fornecedor.
  - `store_invoices`: histórico somente leitura de faturas (`reference_month`, `amount_cents`, `due_date`, `status`, `paid_at`, `notes`).
- **Rotas, permissões e procedimento do fornecedor:**
  - `GET /api/store/profile` e `GET /api/store/media/:id`: toda a equipe (`proprietario`, `gerente`, `atendente`).
  - `PUT /api/store/profile`, `POST /api/store/media`, `PATCH /api/store/media/:id`, `DELETE /api/store/media/:id`: `proprietario` e `gerente` (atendente recebe `403`). Apenas `proprietario` pode alterar campos cadastrais (`legal_name`, `trade_name`, `cnpj`, `responsible_name`); se `gerente` alterá-los, recebe `403`.
  - `GET /api/store/billing`: **exclusivo do `proprietario`** (`gerente` e `atendente` recebem `403`). Total mensal e detalhamento por pacote/avulsos/ajustes são calculados no servidor; valores ausentes retornam `null` e exibem `"Valor não informado"`. Não gera cobrança nem boleto.
  - **Procedimento exclusivo da empresa fornecedora:** escrita via `PUT /api/provider/store/billing`, `POST /api/provider/store/invoices`, `PATCH /api/provider/store/invoices/:id` (protegidos por `access: 'provider'` + cabeçalho `x-admin-key` validado com `ADMIN_API_KEY` em tempo constante; negado a qualquer usuário da loja) ou via CLI `node --env-file=.env server/src/cli/billing.js` (`show`, `billing`, `invoice-add`, `invoice-update`). Todas as alterações gravam em `audit_logs` com ator `fornecedor` e sem expor valores sensíveis.
- **Segurança de imagens e mapa:**
  - Conversão automática para **WebP** via `<canvas>` no navegador (removendo metadados EXIF/GPS), validação por *magic bytes* no servidor (`detectImage`: somente WebP, PNG e JPEG) e **proibição estrita de SVG**.
  - Mapa incorporado exibido em conjunto com endereço formatado e link `"Abrir no Google Maps"` (`rel="noopener noreferrer"`), com `<iframe>` restrito a URLs HTTPS oficiais do Google Maps, `sandbox="allow-scripts allow-same-origin"` e `referrerPolicy="no-referrer"`.
- **Site público intocado e exposição futura controlada (pós-venda):**
  - Durante a fase de demonstração comercial, **nenhuma rota pública retorna dados da aba "Loja"** e nenhum arquivo em `sites/*` é alimentado por `store_profile` ou `store_billing`.
  - Após a venda para cliente real, uma etapa futura poderá criar um endpoint público somente leitura expondo exclusivamente um subconjunto explícito não sensível (`store_name`, `short_description`, `whatsapp`, `phone`, `email`, endereço comercial, link de mapa, horários, redes sociais, `about_text`, `differentials` e mídias da loja), mantendo **terminantemente excluídos** `legal_name`, `cnpj`, `responsible_name_encrypted`, `store_billing`, `store_invoices` e metadados internos.

---

## 16. Atualização (09/12/2026): Aba "Acessos" (Módulo Core `access_control` e Migração 011)

- **Escopo e módulo Core:** o módulo `access_control` foi adicionado a `CORE_MODULES` e `BASIC` em `server/src/modules.js`, mantendo a aba **"Acessos"** ativa em todos os pacotes (1, 2 e 3) e nos três visuais (`auto-dealership`, `popular-dealership`, `luxury-dealership`), posicionada em `Operação diária` logo após **"Loja"** (`packages/merchant-core/src/components/layout/MerchantSidebar.jsx`).
- **Modelagem e migração (`011_access_control.js`):**
  - `users`: recebe `last_login_at` e `version` (controle de concorrência otimista com resposta `409` em edição simultânea).
  - `sessions`: recebe `last_seen_at` (preenchido com `COALESCE(created_at, CURRENT_TIMESTAMP)` na migração), `revoked_at` e `revoked_reason`.
  - `login_failures`: tabela dedicada para bloqueio temporário progressivo contra força bruta (`failed_attempts`, `first_failed_at`, `locked_until`), excluída de `server/src/cli/export.js`.
  - Índices adicionais em `sessions` e `audit_logs` para consultas e paginação eficientes; `backup.js` e `restore-test.js` validados com a versão `011`.
- **Rotas, hierarquia e invariantes de segurança (`server/src/policy.js` e `server/src/routes/accessRoutes.js`):**
  - **Visibilidade geral e matriz (`GET /api/access/overview`):** acessível a `proprietario`, `gerente` e `atendente`; entrega dados resumidos da conta e regra de inatividade de 10 minutos para todos, e entrega a matriz de permissões derivada de `policy.js` exclusivamente para `proprietario` e `gerente` (`atendente` não visualiza a matriz).
  - **Gestão de usuários (`GET/POST/PATCH /api/access/users` e `POST /api/access/users/:id/reset-password`):** permitida para `proprietario` e `gerente` (`atendente` recebe `403`):
    - **Limite rígido de 30 usuários ativos por loja** (`active = 1`; contas desativadas liberam vaga; a 31ª criação ou reativação retorna `409`).
    - **Hierarquia do Gerente:** visualiza toda a equipe, mas só cria, edita, ativa/desativa e redefine senha provisória de `gerente` e `atendente`; qualquer tentativa sobre `proprietario` (criar, promover, editar, desativar ou redefinir senha) retorna `403`.
    - **Anti-lockout e auto-proteção:** bloqueado no servidor desativar ou rebaixar o último `proprietario` ativo ou alterar/desativar a própria conta (`400`).
    - **Revogação imediata:** desativação, alteração de perfil ou redefinição de senha revoga instantaneamente todas as sessões ativas do alvo (`revoked_at`).
  - **Sessões ativas (`GET /api/access/sessions`, `DELETE /api/access/sessions/:sessionId`, `POST /api/access/sessions/revoke-others`):** `atendente` vê e encerra apenas suas próprias sessões; `gerente` vê e encerra suas próprias sessões e de `gerente`/`atendente` (recebe `403` ao tentar em sessão de `proprietario`); `proprietario` gerencia qualquer sessão da loja. Exibe `User-Agent` sanitizado, IP mascarado (`maskIp`) e contagem regressiva dos 10 minutos, sem nunca expor tokens.
  - **Histórico de acessos (`GET /api/access/logs`):** **exclusivo do `proprietario`** (`gerente` e `atendente` recebem `403`), com paginação e filtros por usuário, tipo de evento e período, mascarando IPs e redigindo chaves sensíveis.
- **Timeout deslizante de 10 minutos e ciclo de vida de senha provisória:**
  - Em cada requisição autenticada (`server/src/middlewares/authMiddleware.js`), o servidor verifica `now - last_seen_at > 10 * 60 * 1000` (configurável por `SESSION_IDLE_MS` em testes); se excedido, revoga a sessão com `revoked_reason = 'inactivity_timeout'`, registra `SESSAO_EXPIRADA_INATIVIDADE` em `audit_logs` e retorna `401` (`SESSION_IDLE_EXPIRED`); caso válida, renova `last_seen_at`. No front-end (`AuthContext.jsx`), o monitor de ociosidade e a captura de `401` encerram a sessão exibindo aviso claro no login.
  - Contas criadas ou com senha redefinida recebem senha provisória forte exibida uma única vez (`ProvisionalPasswordModal`), gravada apenas como hash `scrypt` (`must_change_password = 1`), bloqueadas no servidor (`403` em `app.js`) e na interface (`ProvisionalPasswordGate`) até concluírem a troca no primeiro acesso.
- **Site público intocado e evolução futura:** nenhum arquivo em `sites/*` foi alterado e nenhuma rota pública de usuários, perfis ou sessões foi criada. Como evolução futura pós-venda (fora do escopo atual), poderá ser adicionado segundo fator (2FA TOTP) por aplicativo autenticador sem impacto nas rotas públicas da vitrine.

---

## 17. Atualização (15/12/2026): Reestruturação de Contratos e Termos (Migração 012)

- **Módulo Core e desacoplamento (`contracts`):** o módulo `contracts` permanece ativo em todos os pacotes (Basic, Expert e Premium) e nos três visuais (`auto-dealership`, `popular-dealership`, `luxury-dealership`). As regras compartilhadas residem em [contractRules.js](file:///C:/Users/Usuario/Downloads/site-principal/packages/merchant-core/src/utils/contractRules.js) (reexportado por `contracts.js` e `server/src/services/contractGenerator.js`), evitando duplicação entre front-end e servidor.
- **Modelagem e migração (`012_contracts_restructure.js`):**
  - `contracts`: recriada de forma idempotente preservando dados e termos aditivos (`parent_contract_id`), tornando `vehicle_id` opcional (`ON DELETE SET NULL`) para suportar veículos manuais fora do estoque. Acrescenta `snapshot_encrypted` (`aes-256-gcm` com retrato imutável de vendedor, comprador, testemunhas, veículo, declarações, vistoria, condições comerciais, cláusulas e texto final), `total_cents`, `deposit_cents` (inteiros em centavos), `buyer_name`, `vehicle_title`, `plate`, `issued_at`, `cancelled_at`, `cancelled_by` e `cancel_reason`.
  - `clients`: estendida com `document_type` (`cpf`/`cnpj`), `rg_encrypted` e `details_encrypted` (`aes-256-gcm` para órgão emissor, estado civil, profissão e endereço estruturado), mantendo `cpf_encrypted` e `address_encrypted` compatíveis com `export.js`, `restore-test.js` e rotas LGPD.
- **Três tipos de documento, padrões comerciais e fluxo na tela:**
  - Suporta **`recibo_sinal`** (Recibo de Sinal / Arras — todo o processo de negociação, recebimento, conferência e entrega/assinatura ocorre **presencialmente entre vendedor e cliente**, sem pagamento nem compartilhamento remoto via WhatsApp), **`vistoria_simples`** (Termo de Vistoria Simples com checklist de 8 itens) e **`compra_venda`** (Contrato de Compra e Venda completo com 4 declarações do vendedor e checklist opcional anexável).
  - Padrões pré-preenchidos editáveis em cada documento: prazo de transferência de propriedade sugerido de **`7` dias corridos** (com aviso jurídico sobre variação normativa dos Detrans estaduais) e garantia contratual para usados sugerida de **`90` dias para motor e câmbio** (`motor_cambio`), substituível por garantia completa ou venda sem garantia adicional.
  - Vendedor preenchido automaticamente a partir de `store_profile` (aba **"Loja"**), bloqueando emissão formal (`409` `STORE_PROFILE_INCOMPLETE`) quando Razão Social ou CNPJ estiverem ausentes.
  - Corrige os 7 problemas anteriores da interface em `ContractsView.jsx`: seletor único de veículo do estoque (bloqueando veículos já `vendido` para venda/sinal) + opção manual; validação estrita de valor total `> 0` (exceto vistoria); validação inline por campo em pt-BR; rótulo claro `"Nome do cliente *"` ao cadastrar novo cliente; sincronização completa da carteira de clientes em `clients`; formulário dinâmico por tipo; etapa obrigatória de **Pré-visualização** antes da emissão, renderizada em JSX escapado (sem `dangerouslySetInnerHTML`), com impressão limpa (`@media print`) e compartilhamento via `https://wa.me/` sem dados pessoais sensíveis.
- **Sincronização transacional e atualização automática do estoque (`server/src/services/contractService.js` e `contractDemoStore.js`):**
  - Na mesma transação SQLite (`BEGIN ... COMMIT`) e no `localStorage` do modo demonstração: cria/atualiza o cliente na carteira e atualiza automaticamente o status do veículo do estoque vinculado (`recibo_sinal` → `reservado`; `compra_venda` → `vendido` com `sale_price` e `sold_at`; `vistoria_simples` → mantém status atual). Veículos já `vendido` retornam `409` (`VEHICLE_ALREADY_SOLD`).
- **Rotas, RBAC e site público intocado (`server/src/policy.js` e `server/src/routes/contractRoutes.js`):**
  - Rotas protegidas declaradas na política central: `GET /api/contracts/prefill`, `GET /api/contracts`, `GET /api/contracts/:id`, `POST /api/contracts/generate` e `POST /api/contracts/:id/cancel` (`roles: ['gerente']` + proprietário).
  - `atendente` pode pré-visualizar/emitir apenas `recibo_sinal` e `vistoria_simples` e consultar apenas seus próprios documentos (`403` em `compra_venda`, documentos de terceiros e cancelamento); `gerente` e `proprietario` operam todos os tipos, histórico completo e cancelamento auditado. Contas provisórias (`mustChangePassword`) continuam bloqueadas (`403`). Nenhuma rota pública foi criada e `sites/*` permaneceu intocado.

---

## 18. Atualização (18/12/2026): Reestruturação da Gestão de Estoque (Migração 014)

- **Fonte única de dados e cálculo de idade (`vehiclesRepository` e `getDaysInStock`):**
  - O estoque passou a operar sobre um repositório unificado (`packages/merchant-core/src/services/vehiclesRepository.js` + `storeSync.js` + `apiClient.js`), propagando cadastros, edições, fotos, reservas, vendas e devoluções em tempo real para Painel de Controle, DRE & Comissionamento, Financeiro por veículo, Central OLX (`syncVehicleChangeToOlx`), Funil de Vendas & Giro, Contatos e propostas, Agenda e Métricas do site.
  - Os dias em estoque são calculados por uma função compartilhada (`getDaysInStock` em `packages/merchant-core/src/utils/vehicles.js`) no fuso `America/Sao_Paulo` usando `entry_date` (`data_entrada` obrigatória no cadastro); veículos legados sem `entry_date` exibem o selo `"Sem data"` em vez de `0 dias`.
- **Separação entre Estoque Próprio, Consignado e Parceiro na DRE:**
  - Helpers compartilhados (`isOwnStock`, `isConsignedStock`, `isPartnerStock`, `isActiveInventory`) garantem que apenas veículos `proprio` componham `ESTOQUE PRÓPRIO` e capital próprio na `DRE & Comissionamento` (`dreStatement.js` / `FullFinancialView.jsx`) e nos indicadores de varejo próprio (`DashboardView.jsx`), mantendo `consignado` e `parceiro` segregados em seus próprios blocos de GMV/operação sob gestão.
- **Modelagem e migração (`014_vehicles_inventory_restructure.js`):**
  - Estende `vehicles` preservando todas as chaves estrangeiras existentes com `entry_date`, `internal_code`, `plate`, `chassis`, `renavam`, `lifecycle_status` (`disponivel`, `em_preparacao`, `reservado`, `vendido`, `devolvido`, `arquivado`), `acquisition_origin`, `min_price`, `fipe_reference_month`, `armored`, `armored_data`, `inspection_checklist`, `partner_data`, `consignment_summary`, `internal_docs_encrypted` (`AES-256-GCM`), `reservation_data`, `sale_data`, `returned_at`, `return_reason`, `archived_at` e `archive_reason`.
- **Rotas, integridade referencial e site público preservado (`server/src/policy.js` e `server/src/routes/inventoryRoutes.js`):**
  - Novas rotas autenticadas declaradas na política central: `GET /api/vehicles/export` (CSV estruturado para a equipe) e `POST /api/vehicles/:id/transition` (transições guiadas `reservar`, `vender`, `devolver`, `arquivar`, `disponibilizar`, `preparar`).
  - `DELETE /api/vehicles/:id` (restrito a `gerente`/`proprietario`) verifica histórico vinculado em `vehicle_expenses`, `leads`, `contracts`, `consignments` ou venda fechada, retornando `409` quando presente e orientando o uso de `arquivar` ou alteração de status.
  - Endpoints públicos (`GET /api/vehicles` e `GET /api/vehicles/:idOuSlug`) continuam filtrados por `PUBLIC_COLUMNS` e ocultam veículos não publicados, `em_preparacao`, `vendido`, `devolvido` e `arquivado`, sem expor `min_price`, `plate`, `chassis`, `renavam`, `internal_docs`, `days_in_stock` ou modalidade de propriedade.



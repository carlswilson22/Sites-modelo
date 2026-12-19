# Segurança e privacidade — medidas existentes e limites

Atualizado em **17/11/2026**, referência `3f3961d`.
Este documento descreve a implementação examinada e pontos para preparar a
instalação do cliente. **Não é certificação de conformidade LGPD, auditoria
independente de segurança ou política de privacidade final da loja.**

## Demonstração publicada

GitHub Pages serve arquivos estáticos. Contas de teste e permissões estão no
JavaScript; os dados de estoque, contatos, CRM, documentos e amostras ficam no
navegador. Não usar a demonstração para dados pessoais ou operações reais.

- Cadastro público cria cliente; painel é reservado aos perfis de equipe na
  interface. Isso não constitui uma barreira de autorização em servidor.
- Senhas cadastradas localmente são derivadas com scrypt e salt; nome, e-mail,
  documentos e outros registros locais não recebem criptografia integral.
- Sessões demonstrativas duram quatro horas em `sessionStorage`; registros
  persistentes usam `localStorage`. Limpar o navegador pode apagá-los.
- Separação por chave de loja/conta organiza os dados locais, mas não substitui
  isolamento de infraestrutura ou controle de acesso de produção.
- O seletor de cargo aparece somente para funcionário autenticado no modo demo;
  precisa permanecer indisponível em uma instalação operacional.

## Mecanismos presentes no servidor separado

O servidor não está hospedado no GitHub Pages. As medidas abaixo descrevem seu
código e não devem ser atribuídas à publicação estática.

| Mecanismo | Implementação examinada | Limite |
| --- | --- | --- |
| Senhas | scrypt com salt aleatório e comparação usando `timingSafeEqual` | Não garante ausência de vulnerabilidades em todo o fluxo |
| Sessões | Tokens de 32 bytes aleatórios, registros no SQLite e prazo de 24 horas | Revisar implantação, revogação e proteção do token; a API também retorna token no JSON |
| Cookie | `HttpOnly`, `SameSite=Strict`, `Max-Age=86400` | O código atual não adiciona `Secure`; ajustar para HTTPS de produção |
| Tentativas de login | Limite em memória por combinação IP/e-mail, janela de 15 minutos | Não é proteção distribuída nem controle de todo o tráfego |
| Permissões | Autenticação e verificações de nível/cargo em rotas específicas | Homologar cada endpoint e ação; menu oculto não basta |
| Cifragem | AES-256-GCM para campos específicos de CPF/endereço de clientes e CPF/dados bancários de consignantes | Não cifra todo o banco, todo dado pessoal ou os registros locais do frontend |
| Mascaramento | Helpers e respostas de algumas rotas mascaram CPF/dados bancários | Exportações e outras rotas podem decifrar; revisar finalidade/permissão por operação |
| Sanitização | Utilitário `sanitizeLogData` filtra certas chaves quando chamado | Não é aplicado universalmente; não garante ausência de dados pessoais em logs |
| Auditoria | Registros em tabelas e trilhas locais de amostra | Não há armazenamento imutável ou prova criptográfica de integridade da trilha |

`DATA_ENCRYPTION_KEY` é a variável efetivamente usada para cifragem. O código
possui uma chave padrão de desenvolvimento; ela precisa ser substituída por
segredo exclusivo antes de dados reais. Definir armazenamento, recuperação e
rotação da chave, considerando a leitura dos dados já cifrados. Não copiar a
chave padrão para contrato, documentação comercial ou ambiente de produção.

O seed gera exemplos e contas; a inicialização de produção precisa ser ajustada.
CORS atualmente reflete a origem da requisição e o leitor de JSON não impõe
limite explícito de tamanho. Esses pontos exigem revisão antes da operação real,
conforme o [guia de implantação](manuais-de-integracao.md).

## Exportação e anonimização

No Enterprise demonstrativo, essas ações operam sobre **clientes de exemplo**
e geram arquivo/trilha local. Não abrangem automaticamente cadastro público,
CRM, contatos, documentos, publicações ou cópias já exportadas.

No servidor há rotas de exportação e alteração de campos do cliente. Auditoria
e anonimização verificam o cargo de proprietário; a exportação de titular
verifica sessão, mas não impõe essa mesma restrição de cargo. Essa diferença
precisa ser corrigida/homologada na implantação antes de tratar dados reais.
A existência das rotas não comprova cobertura de todas as informações
relacionadas ao titular ou irreversibilidade da anonimização. Documentos,
contatos, integrações e backups precisam ser inventariados e tratados conforme
a finalidade e as obrigações aplicáveis.

Não prometer apagamento total automático, atendimento integral de todos os
direitos por um botão ou um prazo legal de retenção único para todos os dados.

## Definições para a futura operação

As decisões sobre finalidade, necessidade, base legal, agentes de tratamento,
direitos do titular e medidas de segurança devem considerar a operação real.
A LGPD prevê esses princípios e responsabilidades; papéis de controlador e
operador dependem das atividades exercidas. Referências oficiais:
[LGPD — texto atualizado](https://www2.camara.leg.br/legin/fed/lei/2018/lei-13709-14-agosto-2018-787077-normaatualizada-pl.html)
e [guia da ANPD sobre agentes de tratamento](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-para-definicoes-dos-agentes-de-tratamento-de-dados-pessoais-e-do-encarregado).

Para a preparação contratual, registrar como **A definir**:

- Responsabilidades da loja, desenvolvedor, hospedagem e fornecedores.
- Inventário de dados, finalidades, bases de tratamento e avisos de privacidade.
- Canal de titulares, identificação do solicitante e procedimento de atendimento.
- Perfis, concessão/revogação de acesso e revisão periódica de permissões.
- Prazos de retenção por categoria, critérios de eliminação e exceções aplicáveis.
- Tratamento de dados enviados ao WhatsApp, serviços de IA e demais terceiros.
- Processo de incidente, responsáveis, registros e comunicações aplicáveis.
- Monitoramento, atualizações e verificações de segurança na implantação.

O campo `consent_lgpd` gravado pela API não prova, por si só, uma coleta válida
de consentimento. Definir o fluxo de transparência e a base adequada a cada
finalidade; não confundir um valor no banco com conformidade da operação.

## Backup, disponibilidade e retenção

Não há rotina automatizada de backup, restauração testada, disponibilidade
contratada ou expurgo periódico comprovados nesta implementação. O arquivo
SQLite depende de armazenamento persistente e proteção da infraestrutura.

Frequência, retenção, responsáveis, cópias fora do ambiente principal e teste de
restauração serão definidos. Separar bancos por loja pode ser uma opção de
implantação, mas não existe isolamento absoluto garantido apenas pelo uso de SQLite.
Não atribuir prazos de seis meses ou cinco anos indistintamente à auditoria,
contratos e cadastros sem análise do dado e da obrigação aplicável.

## Minutas e documentação da loja

Contratos, recibos e termos gerados no painel são minutas referenciais, sem
assinatura eletrônica integrada. Conteúdo, condições comerciais, garantias e
uso pretendido precisam de revisão adequada ao negócio antes da assinatura.
O desenvolvimento de modelos jurídicos personalizados e o apoio especializado
serão delimitados na contratação; não estão presumidos por este documento.

A [base para contratação](base-para-contratacao.md) organiza essas definições.
Referências oficiais consultadas em 17/11/2026; esta revisão acima registra o diagnóstico inicial.

---

## Atualização técnica (09/12/2026): Controles de acesso, sessões e auditoria (`access_control` — Migração 011)

Sem alterar o registro histórico acima, os mecanismos abaixo passaram a integrar o código-base do servidor (`server/`) e do painel (`packages/merchant-core/`):

- **Política central e segregação de perfis:** todas as rotas da aba **"Acessos"** estão declaradas em `server/src/policy.js` (módulo Core `access_control`, sem nenhuma rota pública). Contas `must_change_password = 1` ficam bloqueadas pelo servidor (`403`) e pelo `ProvisionalPasswordGate` no front-end até concluírem a troca obrigatória de senha.
- **Expiração deslizante de 10 minutos (`last_seen_at`):** `authMiddleware.js` invalida sessões com mais de 10 minutos sem atividade (`revoked_reason = 'inactivity_timeout'`), audita `SESSAO_EXPIRADA_INATIVIDADE` e retorna `401` (`SESSION_IDLE_EXPIRED`), sincronizado com o monitor de ociosidade em `AuthContext.jsx`.
- **Anti-escalonamento, anti-lockout e limite por loja:** criação e reativação de usuários respeitam teto rígido de **30 usuários ativos**; `gerente` é impedido (`403`) de criar, editar, promover, desativar, redefinir senha ou encerrar sessão de `proprietario`, e de consultar o histórico completo (`GET /api/access/logs`); é bloqueada a remoção ou rebaixamento do último proprietário ativo e a auto-desativação/auto-alteração de cargo.
- **Força bruta, política de senhas e auditoria:** senhas exigem 10 a 128 caracteres com maiúsculas, minúsculas e números, sem espaços ou caracteres de controle, gravadas apenas com hash `scrypt` e comparadas via `timingSafeEqual`. Tentativas falhas alimentam `login_failures` (bloqueio temporário progressivo + resposta uniforme anti-enumeração). Eventos de login, falhas, bloqueios, logout, expiração, troca/redefinição de senha, revogação de sessão e alterações de usuário gravam em `audit_logs` sem armazenar senhas, hashes ou tokens; IPs e `User-Agent` são mascarados/sanitizados na exibição.
- **Backups e exportações:** `login_failures`, `sessions`, `password_resets` e `access_logs` ficam excluídos de `server/src/cli/export.js`, enquanto `backup.js` e `restore-test.js` operam integralmente com bancos na migração `011`.

---

## Atualização técnica (15/12/2026): Cifragem de contratos e dados do comprador (`contracts` — Migração 012)

- **Cifragem em repouso (`aes-256-gcm`):** CPF/CNPJ, RG, endereço completo estruturado, profissão/estado civil em `clients` (`cpf_encrypted`, `rg_encrypted`, `address_encrypted`, `details_encrypted`) e todo o retrato imutável de contratos emitidos (`contracts.snapshot_encrypted`, contendo vendedor, comprador e eventuais testemunhas) são cifrados antes da gravação em SQLite. Consultas SQL usam exclusivamente *prepared statements* parametrizados.
- **Minimização em logs, URLs e listagens:**
  - `GET /api/contracts` e `audit_logs` registram apenas metadados operacionais não sensíveis (código do contrato, tipo, IDs e mudança automática de status do veículo) — **nunca** gravam CPF/CNPJ, RG, e-mail, telefone ou endereço do comprador. `sanitizeLogData` em `server/src/security/crypto.js` também mascara chaves relacionadas (`cnpj`, `renavam`, `chassi`, `rg`, `endereco`, `snapshot`, `testemunha`).
  - O compartilhamento por **WhatsApp** (`https://wa.me/`) fica disponível apenas para resumo não sensível de `compra_venda` e `vistoria_simples` (loja, número/tipo do contrato, veículo e valor/data), nunca expondo CPF, RG ou endereço na URL. Para `recibo_sinal`, qualquer etapa do processo de Sinal é presencial entre vendedor e cliente, sem botão nem envio via WhatsApp.
- **Segurança contra XSS, segregação por perfil e retenção LGPD:**
  - Todos os campos de entrada e cláusulas ajustadas rejeitam tags HTML (`<...>`), `javascript:` e caracteres de controle no front-end e no servidor; a pré-visualização usa apenas JSX escapado (zero `dangerouslySetInnerHTML`), e a impressão utiliza documento escapado isolado em `iframe sandbox` com `@media print`.
  - O acesso ao histórico completo e ao cancelamento auditado é restrito a `gerente` e `proprietario` (`atendente` vê apenas seus próprios documentos e é bloqueado em `compra_venda`). Rotas `/api/tier3/lgpd/export/:id` e `/api/tier3/lgpd/anonymize/:id` contemplam também `rg_encrypted` e `details_encrypted`, preservando contratos emitidos sob guarda legal (art. 16 da LGPD).
  - `server/src/cli/restore-test.js` passou a validar também a contagem de `contracts` e a abertura de `snapshot_encrypted` pela `DATA_ENCRYPTION_KEY`.
- **Orientação jurídica:** modelos e prazos exibidos no contrato (como `7` dias para transferência de propriedade e comunicação ao Detran) mantêm campo editável e exibem aviso explícito recomendando revisão jurídica prévia por advogado ou despachante.

---

## Atualização técnica (18/12/2026): Proteção de dados e ciclo de vida na Gestão de Estoque (Migração 014)

- **Sigilo de anexos e dados internos (`internal_docs_encrypted`):** referências internas de documentos dos veículos (CRLV-e, laudo cautelar, nota fiscal/contrato de entrada e certificado de blindagem) são cifradas em repouso com `AES-256-GCM` na coluna `internal_docs_encrypted` da tabela `vehicles` e descriptografadas apenas para `proprietario` e `gerente` autenticados (`server/src/routes/inventoryRoutes.js`).
- **Isolamento da vitrine pública:** `PUBLIC_COLUMNS` impede a saída de `plate`, `chassis`, `renavam`, `min_price`, `partner_data`, `consignment_summary`, `reservation_data`, `sale_data`, `internal_docs` e `days_in_stock` nas rotas públicas (`GET /api/vehicles` e `GET /api/vehicles/:idOuSlug`), e oculta veículos fora de exibição (`!is_published`, `em_preparacao`, `vendido`, `devolvido`, `arquivado`).
- **Preservação de integridade e trilha auditável:** a exclusão definitiva (`DELETE /api/vehicles/:id`, restrita a `proprietario` e `gerente`) é bloqueada com status `409` quando existem lançamentos financeiros (`vehicle_expenses`), contatos (`leads`), contratos (`contracts`), consignações (`consignments`) ou venda concluída, direcionando para arquivamento com registro em `audit_logs`. Transições de status (`POST /api/vehicles/:id/transition`), exportação CSV e alterações de preço mantêm registro de auditoria sem exposição de dados sensíveis em logs.


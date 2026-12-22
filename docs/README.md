# Documentação do projeto

Atualização: **21/12/2026**. Referência de implementação desta revisão:
[`ff29ff8`](https://github.com/carlswilson22/Sites-modelo/commit/ff29ff8ee251a4ea1fc83bbbfbac3a41468bd228).
As alterações desta revisão são documentais.

## Preparação do contrato

Comece pela [Base para contratação](base-para-contratacao.md). Ela reúne os
campos a decidir, os limites atuais e os critérios para preparar o anexo técnico.
**Ainda não há modelo contratado nem condições comerciais acordadas.**
Estes arquivos registram o produto demonstrado; não formalizam uma contratação.

| Documento | Finalidade |
| --- | --- |
| [Base para contratação](base-para-contratacao.md) | Preparar escopo, responsabilidades, entrega e aceite, com campos em aberto |
| [Funcionalidades dos modelos](funcionalidades-dos-modelos.md) | Inventário atual das telas e operações, com limites da demonstração |
| [Matriz de funcionalidades](matriz-de-funcionalidades.md) | Comparar modelos e permissões da equipe |
| [Modelos visuais](modelos-visuais.md) | Descrever as três propostas de apresentação |
| [Segurança e privacidade](politica-de-seguranca-lgpd.md) | Separar mecanismos existentes de requisitos para operação real |
| [Integrações](manuais-de-integracao.md) | Identificar dependências e trabalhos necessários para ativar serviços externos |
| [Prompt mestre de integrações](PROMPT-INTEGRACOES.md) | Rascunho: back-end único, APIs externas, ordem de execução e decisões pendentes |
| [Prompt mestre do projeto](PROMPT-PROJETO.md) | Descrição detalhada do produto, arquitetura, painel, estoque, verificações e decisões |
| [Contrato da API](../contracts/openapi.yaml) | OpenAPI gerado da política central (`npm run openapi`) |

Ao preparar o contrato, registre a versão/commit dos anexos selecionados.
Mudanças futuras no repositório precisam ser avaliadas antes de alterar o
escopo acordado. Documentos operacionais e históricos não devem ser anexados
automaticamente como compromissos de entrega.

## Operação e conferência

- [Desenvolvimento local](desenvolvimento-local.md): comandos e limites das verificações.
- [Acessos de demonstração](painel-demonstracao.md): contas de teste e armazenamento local.
- [Módulos do painel](painel-modulos.md): comportamento e roteiro de conferência.
- [Experiência dos anúncios](experiencia-anuncios.md): organização, navegação e desempenho.
- [Mídia do catálogo](media/README.md): fotos ilustrativas e uso dos créditos.
- [NOTICE](../NOTICE): atribuições de terceiros, incluindo licença MIT reproduzida.
- [Revisão de 11/11/2026](revisao-sistema-2026-11-11.md): registro histórico, com atualização de situação no início.

As contas de teste são apenas para apresentação. Não transportar essas contas,
as chaves de exemplo ou os dados fictícios para a instalação de um cliente.

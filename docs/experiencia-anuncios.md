# Experiência dos anúncios e informações da loja

Atualizada em **07/12/2026**.

## Organização do anúncio

Os três modelos usam conteúdo compacto em ordem vertical:

1. Identificação do veículo, foto principal e miniaturas.
2. Outros anúncios navegáveis sem fechar o veículo atual.
3. Resumo de ano, quilometragem, câmbio e combustível.
4. Proposta e financiamento em linhas expansíveis.
5. Informações adicionais e ferramentas da edição; cada conteúdo aparece
   imediatamente abaixo do botão correspondente.
6. Rodapé com preço e acesso à proposta no site.

As seções adicionais começam fechadas. Abrir atendimento, financiamento ou
ferramenta fecha a seção anteriormente aberta. A expansão leva ao conteúdo;
fechar ou clicar novamente devolve foco e rolagem à linha correspondente,
respeitando movimento reduzido. Trocar de seção não deve devolver o usuário
indevidamente à seção anterior.

As imagens cadastradas aparecem na galeria principal, sem uma segunda galeria.
O anúncio não exibe o laudo informado pela loja. As propostas criam uma conversa
no painel em **Contatos e propostas**, sem login para o visitante. A seção
**Enviar proposta** reúne a conversa e uma aba de **Visita ou test drive**;
as solicitações de horário também aparecem na agenda do lojista. No GitHub
Pages, a conversa é uma demonstração em `localStorage`: site e painel precisam
estar na mesma origem e no mesmo navegador; não há entrega entre aparelhos.
No modo conectado, o chat permanece indisponível até existir uma API de mensagens.
Financiamento também pode ser simulado sem login. O
comparador nos modelos Expert e Premium pode abrir um dos anúncios.
Financiamento e TCO preservam valores ao recolher. Cada galeria usa as imagens cadastradas para o veículo escolhido.

Financiamento tem três condições com taxas ilustrativas, entrada, prazo e resumo
com saldo financiado e parcela estimada; a parcela é revelada após o envio dos
dados de contato com consentimento;
detalhamento de custos começa recolhido. Taxa manual fica no simulador
independente e no painel. Não há aprovação ou contratação bancária.

Expert e Premium oferecem TCO. O Expert também permite registrar interesse em condição de preço; essa opção não dispara notificações automáticas.

## Catálogo e informações da loja

Cards mostram combustível, motor e potência além de ano, quilometragem e preço,
conforme os dados disponíveis. O acesso é **Visualizar anúncio**; a proposta
fica dentro do anúncio. As iniciais exibem somente veículos em destaque,
publicados e não vendidos. O catálogo completo fica na página de estoque.

Indicadores genéricos de carros entregues, perícia, pré-análise de crédito e
quantidade disponível foram retirados das iniciais.

**Sobre Nós e Contato** reúne apresentação, história, transparência/confiança,
foto ilustrativa e dados da loja. Contatos ficam em um bloco, com rodapé
compacto nessa página. Sem faixa vazia adicional ou divisórias entre seções.
A composição varia por modelo. A antiga rota `visitas` leva à página
institucional. As opções de visita e test drive no anúncio registram solicitações
na agenda demonstrativa.

## Medidas de desempenho e navegação

- Galeria inicial com altura contida e miniaturas compactas; fotos distantes
  da faixa visível carregam ao se aproximarem dela.
- Imagem principal prioritária; decodificação assíncrona das imagens.
- Chat e ferramentas carregados sob demanda.
- Simulador fechado não monta inicialmente seus controles; preserva estado
  depois da primeira abertura.
- Vídeo da inicial suspende atualizações com diálogos abertos e respeita
  preferência por movimento reduzido.
- Sem desfoque de tela inteira no anúncio. Diálogos sobrepostos conservam
  bloqueio de rolagem até o último fechar; somente o superior captura Tab.

Essas medidas reduzem montagem e trabalho de renderização. Não representam
meta de tempo de carregamento ou fluidez medida em todos os dispositivos.

## Conferência manual

Em computador e celular, para cada modelo:

1. Abrir veículos diferentes e conferir capa, miniaturas e setas da galeria principal.
2. Trocar entre ficha, chat e simulador; conferir uma seção aberta por vez e
   retorno ao botão correto ao fechar.
3. Simular sem login, alternar condição, entrada e prazo; recolher
   e reabrir para conferir a conservação dos valores e do veículo.
4. Enviar proposta no anúncio e responder em **Contatos e propostas** no painel
   aberto no mesmo navegador; voltar ao anúncio e conferir a resposta.
5. No Expert e no Premium, repetir com TCO e comparador; no Expert, conferir a condição de preço.
6. Conferir a página institucional e a ausência de contatos duplicados.

Testes de estrutura e execução cobrem fluxos específicos. Alinhamento,
legibilidade, fluidez e desempenho em aparelho real exigem inspeção manual,
conforme as condições de homologação que forem acordadas.

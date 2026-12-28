# Funcionalidades atuais dos três modelos

Atualizado em **03/12/2026**. Inventário da demonstração;
para preparar o contrato, selecione os itens na [base técnica](base-para-contratacao.md).
Os módulos administrativos são cumulativos; as propostas visuais são distintas.

## Base dos três modelos

- Inicial com vídeo e até seis veículos publicados e não vendidos, priorizando
  destaques. Havendo menos veículos, aparecem somente os disponíveis.
- Estoque, destaques e Sobre Nós e Contato; busca, filtros e ordenação conforme
  o modelo; tipografia Inter e adaptação para computador/celular.
- Anúncio compacto com galeria, miniaturas, preço, ano, quilometragem, câmbio e
  combustível. Informações adicionais em seções verticais expansíveis; apenas
  uma seção de ferramenta, atendimento ou financiamento aberta por vez.
- A galeria principal reúne as fotos cadastradas; ficha técnica e opcionais
  permanecem em seções próprias. Outros anúncios podem ser abertos na mesma janela.
- Propostas pelo anúncio geram uma conversa em **Contatos e propostas** no painel.
  Na demonstração estática, as mensagens ficam no mesmo navegador e não são
  transmitidas entre dispositivos; a API de mensagens ainda não está implementada.
- Financiamento no anúncio, sem exigir login: **Condição A, Condição B e Condição C**
  (nomes e taxas configuráveis pela loja), com taxas ilustrativas de 1,42%, 1,45% e 1,49% ao mês. Entrada
  entre 0% e 80%, atalhos 20%/30%/50% e prazos 12/24/36/48/60 meses. Tabela
  Price para parcela, juros e total. Sem IOF, tarifas, seguros ou CET; sem
  consulta/aprovação de crédito ou vínculo comercial com instituição financeira.
- Contato institucional e solicitações de visita ou test drive: nome e WhatsApp,
  registrados localmente na demonstração. Horários são pedidos sujeitos à confirmação.
  No GitHub Pages não há envio de e-mail ou compartilhamento entre dispositivos.
- Login único de cliente ou equipe, reconhecido pelas credenciais. Cadastro
  público cria somente cliente. Painel apenas para equipe autenticada.
- Contas e dados demonstrativos no navegador, separados por loja. Senhas
  cadastradas usam hash scrypt com salt. Sem sincronização entre dispositivos;
  não constitui autenticação de produção para dados reais.

Veja a [experiência dos anúncios](experiencia-anuncios.md) para navegação,
conservação dos campos e carregamento sob demanda.

## Modelo 1 — Enterprise Basic

Vitrine direta em azul, busca na abertura, veículos em grade e apresentação objetiva. O estoque permite buscar por texto e categoria e ordenar por destaque, preço, ano ou quilometragem. Atendimento e financiamento ficam no anúncio.

O painel oferece início e indicadores, gestão de estoque e fotos, cadastro demonstrativo por placa, contatos e propostas, agenda e próximas ações, simulador de financiamento, contratos e termos e auditoria/LGPD. A gestão de estoque é a fonte única do veículo: cadastro, fotos, disponibilidade e ciclo de vida alimentam as demais abas pelo repositório compartilhado. As permissões variam conforme o perfil; consulte a matriz abaixo.

## Modelo 2 — Enterprise Expert

Vitrine panorâmica em tons cinza azulados, com veículos de valor médio, filtros, favoritos, comparação, calculadora TCO, atendimento e interesse em condição de preço. O painel acrescenta precificador, financeiro e métricas ao Basic. O cadastro por placa usa as amostras `ABC1234` e `BRA2E19`, com situações simuladas e sem consulta oficial.

- A comparação aceita dois ou três veículos e apresenta preço, quilometragem, histórico informado e ficha técnica.
- O TCO estima combustível, seguro, IPVA e revisões a partir de premissas ajustáveis; não consulta cotações externas.
- O pedido de condição de preço registra contato e valor desejado; não monitora preços nem envia notificações automáticas.
- A avaliação de troca registra o interesse e os dados informados, sem calcular oferta automática.
- O precificador usa marca, modelo, ano, referência informada, custos de preparação e margem, sem consulta FIPE atualizada.
- O financeiro registra gastos por veículo; as métricas contam eventos deste navegador, sem consolidar visitantes ou dispositivos.

Nos modelos Expert e Premium, a equipe anexa fotos no cadastro ou na galeria do veículo e usa o **Scanner de avarias**: a IA de visão no servidor da loja (Gemini) aponta amassados, riscos, pintura, ferrugem, vidros, faróis e rodas com problema, com gravidade, confiança e a área marcada na foto, e o resultado pode ir para as observações da avaliação. Exige o módulo de IA contratado; cada foto conta uma geração na franquia. É apoio à avaliação e não substitui vistoria cautelar. Na demonstração estática (sem servidor), só há a verificação local de luz e tamanho.

## Modelo 3 — Enterprise Premium

Showroom editorial em tons âmbar, com veículos de maior valor, fotos amplas e abertura cinematográfica. A vitrine oferece favoritos, comparação, calculadora TCO, financiamento, troca e atendimento. O painel inclui as funções do Expert, o cadastro demonstrativo por placa e as ferramentas avançadas abaixo. A **Central OLX** simula a conta conectada, os anúncios do estoque e o chat com compradores: cada conversa vira lead no funil e é respondida no próprio painel. Os dados ficam somente neste navegador; não há conexão real com a OLX.

10. **Consignação:** consignante, comissão, taxas, diárias, vigência,
    prazo e cálculo de repasse; gravação local na demonstração.
11. **Contratos e termos (unificado):** disponíveis em Contratos e termos (Recibo de Sinal
    presencial com marcação automática no estoque, Termo de Vistoria Simples e Contrato de Compra e Venda).
12. **DRE e comissões:** demonstrativos e relatório bancário calculados sobre o estoque, vendas
    e lançamentos financeiros da loja (exclusivo do proprietário; gerente visualiza margem bruta
    e capital imobilizado no Painel de Controle).
13. **Precificador de mercado e leilão:** referência e concorrentes manuais,
    leilão, liquidez, preparação e margem; cálculo compartilhado com servidor.
    Não pesquisa mercado ou leilões automaticamente. Exibe faixa e mediana dos preços informados, ajustes e estimativa de lance máximo considerando comissão, taxas e transporte.
14. **Funil de vendas e giro:** etapas, conversão, resposta e estoque parado
    calculados sobre os contatos e o estoque da loja.
15. **Estúdio de Stories:** estoque da loja, três layouts, preço/enquadramento
    e PNG 1080 × 1920. Publicação fictícia local, histórico e arte salva;
    não publica no Instagram real.
16. **Gestão de estoque uniforme nos 3 modelos:** sem opções/filtros de blindagem e com opção de
    marcar/desmarcar **Recibo de Sinal** em veículos reservados.
Consignações, contratos, publicações e ações sobre titulares de exemplo
são persistidas por loja no navegador. Limpar os dados pode removê-las.
As [integrações](manuais-de-integracao.md) detalham servidor e pendências.

## Perfis e disponibilidade

| Perfil | Enterprise Basic | Enterprise Expert | Enterprise Premium |
| --- | --- | --- | --- |
| Visitante/cliente | Sem painel | Sem painel | Sem painel |
| Atendente | 6 módulos | 7 módulos | 9 módulos |
| Gerente | 6 módulos | 8 módulos | 12 módulos |
| Proprietário | 7 módulos | 10 módulos | 15 módulos |

A [matriz](matriz-de-funcionalidades.md) define as permissões por módulo. A
contagem representa rotas do painel, não integrações conectadas. Trocar cargo
no painel é exclusivo da demonstração para funcionários já autenticados.

## Referências da implementação

- `sites/*/src/App.jsx` e `pages/HomePage.jsx`: páginas e apresentação.
- `packages/merchant-core/src/utils/merchantAccess.js`: edição e cargo.
- `packages/merchant-core/src/services/apiClient.js`: modo local e API.
- `packages/merchant-core/src/components/common/VehicleAdSections.jsx`: seções.
- `packages/merchant-core/src/data/financingBanks.js`: bancos/taxas ilustrativos.

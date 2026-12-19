# Identidade dos modelos

Cada modelo tem uma identidade própria e fixa. O portal apresenta as opções;
após a escolha, a loja contratada mantém a estrutura e a identidade do modelo.
Nome, logotipo, contatos, veículos e conteúdo da loja podem ser substituídos
na implantação, sem transformar um modelo em outro.

**Decisão de 04/12/2026:** qualquer visual pode ser usado com qualquer pacote. O visual define o
layout; os recursos do site e do painel seguem o pacote, configurado por instalação em
`VITE_STORE_TIER` (`packages/merchant-core/src/utils/storePlan.js`). O pacote no nome de cada
modelo é só a referência. Recurso de vitrine do pacote que ainda não existe no visual escolhido
entra na OS com data prevista (contrato v6, item 2.1).

| Modelo | Identidade | Cores | Estrutura principal |
| --- | --- | --- | --- |
| Enterprise Basic | Direta e acessível | Azul vivo, cabeçalho azul-claro e fundo azul suave | Busca na abertura, imagem ao lado e veículos em grade. |
| Enterprise Premium | Editorial e contemplativa | Dourado, cabeçalho âmbar e fundo claro em tom de champanhe | Abertura cinematográfica, títulos com serifa e seleção em cartões horizontais. |
| Enterprise Expert | Contemporânea e orientada à comparação | Cinza azulado, cabeçalho claro e fundo suave | Abertura panorâmica e ferramentas de escolha, favoritos e comparação. |

Os temas das vitrines ficam em `packages/merchant-core/src/styles/store-themes.css`.
As imagens e os vídeos da abertura mantêm contraste próprio. Componentes
compartilhados, como financiamento e atendimento, devem conservar o fluxo
comum e respeitar a identidade da vitrine em que aparecem. O painel do
lojista é uma área de trabalho compartilhada e preserva suas permissões por
modelo e perfil.

## Painel do lojista — tokens por modelo

O painel é o mesmo nos três modelos, mas adota a paleta da vitrine em que está
instalado. O atributo `data-merchant-theme` recebe o `variant` do modelo
(`packages/merchant-core/src/components/common/accountThemes.js`) e as regras
ficam em `packages/merchant-core/src/styles/merchant-light.css`.

| Modelo | `data-merchant-theme` | Cor de ação | Texto de valor | Destaque de gráfico |
| --- | --- | --- | --- | --- |
| Enterprise Basic | `classic` | `#1759b5` | `#10243e` | `#5b94e6` |
| Enterprise Expert | `workspace` | `#285a76` | `#1d303e` | `#6897b2` |
| Enterprise Premium | `editorial` | `#8d560d` | `#4a3413` | `#c9a227` |

**Regra de duas cores.** Cada painel usa apenas dois tons: a cor de ação do
modelo e o vermelho de urgência (`#b3261e`) para SLA vencido e contadores de
atenção. Textos secundários usam a variante clara do próprio tom de ação, e o
branco aparece só sobre badges preenchidos. Os indicadores do Painel de
Controle seguem essa regra; não há terceira cor informativa.

**Botões de WhatsApp.** Seguem a cor de ação do modelo, com hover próprio, e
não mantêm o verde fixo. A regra vale para os três temas, incluindo o
`editorial`, que antes ficava de fora do remapeamento.

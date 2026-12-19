# Módulos do painel — operação e conferência

Atualizado em **19/12/2026**.
A distribuição de edição/cargo está na [matriz](matriz-de-funcionalidades.md).
Este roteiro é operacional; o escopo contratual ainda será selecionado.

## Base: estoque, contatos, financiamento e contratos

Os três modelos têm estoque, contatos com histórico, simulador e minutas
básicas. Atendente, gerente e proprietário acessam esses módulos; exclusão de
veículo exige gerente/proprietário. Alterações do estoque local alimentam a
vitrine da loja no mesmo navegador.

Contatos guardam situação, observações e datas. A seleção acompanha alterações
em outras abas e fecha se o contato for removido. Atualizações não substituem
dados inválidos; falhas de salvamento mantêm o atendimento aberto.

Contratos básicos usam veículo do estoque, dados informados e emissor
compartilhado com a API. Há compra/venda, sinal e vistoria, com prévia, impressão
e histórico por loja. Vistoria deixa itens para conferência, sem aprovação
automática. Alterar manualmente o comprador remove o vínculo anterior.

O simulador do painel usa taxa manual. O anúncio usa seleção de três bancos
ilustrativos sem exigir login. Ambos estimam parcelas; não aprovam crédito. As
rotas de financiamento e contratos básicos do servidor também admitem nível 1,
embora estejam no arquivo de rotas de nível 2.

## Gestão de Estoque — fonte única do veículo

A aba **Gestão de Estoque** é o cadastro mestre: cadastro, fotos, documentação,
disponibilidade e publicação. Tudo o que muda ali chega às demais abas pelo
repositório único `packages/merchant-core/src/services/vehiclesRepository.js`,
sem cópia paralela: Painel de Controle, DRE & Comissionamento, Financeiro por
veículo, Central OLX, Funil de Vendas & Giro, Contatos e propostas, Agenda e
Métricas do site.

**Idade do estoque.** `data_entrada` é obrigatória no cadastro e os dias em
pátio saem de uma função compartilhada, `getDaysInStock`, no fuso
`America/Sao_Paulo`. O mesmo número aparece no estoque, no Funil e no Painel.
Veículo legado sem data mostra o selo `Sem data`, nunca `0 dias`.

**Modalidade e capital.** Só veículos `Próprio` entram no capital imobilizado e
no custo do estoque próprio da DRE. `Consignado` e `Parceiro` aparecem
separados, com GMV de terceiros, e não somam capital próprio.

**Leitura da tela.** Faixa de KPIs clicável (disponíveis, próprios,
consignados, parceiros, tempo médio real com parados acima da meta e
pendências de anúncio), busca por modelo, marca, versão, cor, ano, placa,
chassi, RENAVAM ou código interno, pílulas com contadores por modalidade e
situação, filtros de visibilidade, publicação OLX, pendências, blindado e
ordenação, e alternância entre grade de cards e tabela de auditoria.

**Ciclo de vida.** `Reservado` pede contato, validade e sinal e mantém alerta na
Agenda; `Vendido` pede data, valor, comprador, vendedor e condição de pagamento,
pausa o anúncio na Central OLX e move o veículo para vendidos; `Devolvido`
registra data e motivo, tira da vitrine e pausa na OLX sem entrar como venda na
DRE. Exclusão definitiva é bloqueada quando há custo, proposta, contrato,
contato ou venda, oferecendo arquivar/inativar com motivo.

**Fotos.** Upload múltiplo com reordenação, capa explícita e roteiro de ângulos;
o mínimo de fotos é configurável pela loja e o card sinaliza galeria incompleta
antes de publicar na vitrine ou na OLX.

## Agenda e Auditoria

Nos três modelos, a agenda permite gerenciar lembretes independentes e próximas ações dos contatos sem sair da tela. Os lembretes ficam no navegador na demonstração ou no banco do servidor quando conectado. Não há aviso automático para cada lembrete. Auditoria e LGPD ficam disponíveis ao proprietário, com ações de exemplo no modo demonstrativo; a cobertura não inclui todas as bases.

## Financeiro por veículo — modelos 2 e 3

Exclusivo do proprietário; permite cadastrar, editar e remover aquisição/outros
gastos. Valores calculados em centavos e persistidos por loja/veículo. Sem
compra registrada, não apresenta um resultado de margem como se fosse completo.

Preço anunciado serve para estimativa. Resultado realizado exige veículo
vendido e valor efetivo em `actual_sale_price`, `sold_price` ou `actualSalePrice`.
A interface ainda não oferece cadastro desse valor. Não apresentar como
conciliação contábil completa. Falhas de armazenamento preservam o formulário.

## Métricas — modelos 2 e 3

Para gerente/proprietário. Registra página, anúncio aberto e ação de WhatsApp,
com filtros de 7/30/90 dias e ranking. Guarda até 10 mil eventos dos últimos
90 dias, por loja, no navegador usado. Eventos contêm tipo, página, identificador
do veículo e data; não copiam mensagem, nome ou telefone.

Cada abertura de um anúncio é uma visualização, inclusive reaberturas feitas pela própria equipe; o número não representa a quantidade de anúncios do veículo. O total de cliques no WhatsApp inclui contatos gerais, enquanto a tabela reúne apenas os cliques associados a um veículo, sem comprovar o envio de mensagem. Não são visitantes únicos nem tráfego consolidado. Falha de métrica opcional
não impede navegação. Os clientes são cadastrados ou reutilizados na emissão
de contratos; o precificador usa seleção do estoque e referência manual.

## Ferramentas Enterprise

- Consignações: dados persistidos e cálculo de comissão, diárias e repasse.
- Contratos avançados: acessíveis dentro de Contratos e termos para gerente e
  proprietário, com minutas, numeração e aditivos vinculados.
- Mercado/leilão: cálculo com concorrentes e demais parâmetros manuais.
- Stories: escolha do estoque, três layouts, PNG, publicação fictícia local e
  histórico cuja ação **Ver publicação** abre a arte/legenda salva.
- Exportação de catálogo: arquivo CSV local, sem envio direto a portais.
- DRE/comissões e funil/giro: relatórios com números de exemplo, sem consolidar
  automaticamente estoque, gastos e contatos locais.

As amostras avançadas ficam em `store_tool_samples_<loja>`. A simulação não
comprova integração em produção. Para operações avançadas fora do modo demo,
as chamadas `toolApi` exigem resposta da API e propagam erro, sem substituir
falha por sucesso local. Outros relatórios ainda têm respostas de exemplo;
conferir cada fluxo antes de ativar uma instalação real.

## Roteiro manual

1. Entrar com cada perfil e conferir menu, rotas e ações conforme a matriz.
2. Cadastrar/editar/publicar um veículo e conferir vitrine e galeria. Na Gestão
   de Estoque, conferir dias em pátio iguais aos do Painel e do Funil, alternar
   grade/tabela, testar reserva, venda e devolução, e confirmar o bloqueio de
   exclusão com histórico.
3. Registrar contato, mudar situação/anotar; reabrir e conferir histórico.
4. Como atendente, simular financiamento e emitir os três documentos básicos;
   conferir prévia, impressão e histórico. Confirmar o veículo correto.
5. Como proprietário dos modelos 2/3, lançar aquisição/gasto; alternar veículo,
   recarregar e conferir valores. Consultar métricas após navegar pela vitrine.
6. No Enterprise, salvar consignação, emitir minuta/aditivo, calcular preço,
   gerar Story e reabrir publicação salva. Conferir persistência após recarregar.
7. Exportar/anonimizar somente um cliente de exemplo e conferir a trilha;
   distinguir esse conjunto dos cadastros reais de CRM/contas locais.

A persistência central e serviços externos exigem trabalho descrito em
[integrações](manuais-de-integracao.md). Comandos de verificação estão em
[desenvolvimento local](desenvolvimento-local.md); acessos em
[demonstração](painel-demonstracao.md).

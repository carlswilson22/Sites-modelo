# Sites-modelo — portal e modelos de sites para lojas de veículos

Repositório do portal de apresentação e dos modelos **Enterprise Basic**, **Enterprise Expert** e **Enterprise Premium**.

A publicação atual é uma demonstração estática, com dados locais no navegador.
O servidor Node/SQLite existente no repositório não é executado pelo GitHub Pages.
A implantação de uma loja com dados reais precisa ter seu escopo definido.

- [Documentação organizada](docs/README.md)
- [Descrição detalhada do projeto](docs/PROMPT-PROJETO.md)
- [Base técnica para o futuro contrato](docs/base-para-contratacao.md)
- [Funcionalidades atuais de cada modelo](docs/funcionalidades-dos-modelos.md)
- [Módulos do painel e Gestão de Estoque](docs/painel-modulos.md)
- [Desenvolvimento e verificações](docs/desenvolvimento-local.md)
- [Atribuições e licenças de terceiros](NOTICE)

Para iniciar, instale as dependências com Node.js 22 e `npm install`, execute
`npm run dev` e abra `http://localhost:5173/Sites-modelo/`.

## Acessos de demonstração dos modelos

As mesmas contas de equipe funcionam nos três modelos, tanto no portal local
quanto na [demonstração publicada](https://carlswilson22.github.io/Sites-modelo/).
No portal, escolha **Ver demonstração** no modelo desejado para abrir o site.
No site, selecione **Entrar** e informe uma das contas da equipe abaixo:

| Perfil | E-mail | Senha |
| --- | --- | --- |
| Proprietário | `proprietario@demo.invalid` | `Demonstracao@2026` |
| Gerente | `gerente@demo.invalid` | `Demonstracao@2026` |
| Atendente | `atendente@demo.invalid` | `Demonstracao@2026` |

Cada perfil apresenta as ferramentas permitidas para ele e para o modelo
selecionado. As sessões e os dados da demonstração são separados por loja no
navegador. O acesso de cliente não abre o painel da equipe.

O mesmo formulário aceita a conta de cliente `cliente@demo.invalid` / `Cliente@2026`
e permite criar contas de cliente. O login é opcional para navegar e usar as
funcionalidades públicas. As credenciais acima são apenas para demonstração.

## Identificação da loja e do modelo

Nas demonstrações, o nome da loja (`nome`) e a identificação após **Powered By**
(`modelo`) são definidos separadamente no arquivo `src/data/dealershipInfo.js`
de cada site: `auto-dealership`, `luxury-dealership` e `popular-dealership`.
Esses dados aparecem no cabeçalho da vitrine e no acesso e painel da equipe.

## Ver a loja completa rodando (stack Astro guardada)

> Atenção: `npm run demo` ainda sobe os apps Astro (`sites/loja` e `sites/painel`), que estão guardados sem uso. A apresentação oficial são os protótipos: `npm run dev`. O `demo` será reescrito para servir os protótipos em modo real.

```
npm install
npm run demo                 # pacote Premium
npm run demo -- --tier 2     # Expert (1 = Basic)
npm run demo -- --color "#0f6cbd" --name "Minha Loja" --open
```

Sobe a API, o site público e o painel com dados fictícios e fotos de exemplo, e mostra os endereços e os logins.
Os dados ficam só na memória: ao parar (Ctrl+C) tudo some. Na primeira vez, o site e o painel são compilados sozinhos.

Este ambiente usa **outras contas**, diferentes das contas dos três modelos:

| Perfil | E-mail | Senha |
| --- | --- | --- |
| Proprietário | `proprietario@lojaexemplo.com.br` | `Admin@123456` |
| Gerente | `gerente@lojaexemplo.com.br` | `Admin@123456` |
| Atendente | `atendente@lojaexemplo.com.br` | `Admin@123456` |
| Cliente da loja | `cliente@exemplo.com` | `Senha1234` |

Comandos de teste: `npm run test:loja`, `npm run test:painel`, `npm run test:merchant` e `npm run test:server`. O último isola o banco e os arquivos de mídia dos testes em armazenamento temporário.

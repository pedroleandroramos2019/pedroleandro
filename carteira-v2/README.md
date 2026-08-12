# Carteira Aurora — nova identidade visual do app de patrimônio pessoal

Esta pasta é uma **segunda versão, visualmente independente**, do app "Carteira"
(originalmente em [`carteira-digital-pub`](https://github.com/pedroleandroramos2019/carteira-digital-pub)).
Mesmas funcionalidades — reserva de emergência, metas de investimento, renda
variável, cripto, fluxo de caixa, simulador e conteúdo educativo — só que com um
design novo, inspirado em apps de carteira digital e investimentos (cartão de
saldo em destaque, cores vivas, tipografia geométrica).

App 100% local: sem servidor, sem login, sem nuvem — os dados ficam num arquivo
JSON no seu próprio computador (versão Electron) ou no navegador (versão web/PWA).

## O que mudou em relação à versão original

- **Hero em forma de cartão** — o bloco de patrimônio agora tem gradiente vivo
  (violeta → azul-violeta) e leitura de "cartão físico", em vez do bloco sólido
  grafite anterior.
- **Paleta e tema padrão** — fundo lavanda claro / grafite-violeta no escuro,
  acento roxo (`roxo`, `#7C4DFF`) como tema padrão em vez do azul.
- **Tipografia** — títulos e rótulos em [Sora](https://fonts.google.com/specimen/Sora)
  (geométrica, bold), no lugar da serifada Fraunces. Números continuam em Inter
  tabular, sem mudança (legibilidade financeira).
- **Cantos mais arredondados** (cards 20px, inputs 13px) e botões primários em
  gradiente.
- Nenhuma mudança de lógica/cálculo/dados: é o mesmo motor (`30-state.js`,
  `40-persist.js`, `50-ui.js`) da versão original, só a camada visual (CSS +
  tokens de tema) foi redesenhada.
- Chaves de armazenamento local (`localStorage`) e nome de cache do service
  worker foram renomeados (`carteira_aurora_*`) para não colidir com a versão
  original caso as duas sejam abertas no mesmo navegador/origem.

## Como rodar em desenvolvimento

```bash
cd carteira-v2
npm install
npm start
```

Se o binário do Electron não baixar no `npm install` (rede instável), rode
`node node_modules/electron/install.js` e tente de novo.

## Como gerar o instalador (.exe)

```bash
npm run build
```

O instalador NSIS sai em `dist/Carteira Aurora Setup <versão>.exe`.

## Testes

```bash
npm run test:storage   # camada de dados: escrita atômica, backups, recuperação de corrupção
npm run smoke          # abre o app de verdade, confere render + gravação em disco + suíte embutida
```

A suíte embutida também roda no navegador: sirva a pasta `src/renderer` e abra
`carteira.html?test` (resultado no console).

## Versão standalone (arquivo único)

```bash
python3 scripts/gerar-standalone.py
```

Gera `standalone/CarteiraAurora.html` — um único arquivo HTML sem dependências
locais, para compartilhar por e-mail/WhatsApp/pen-drive. Cada pessoa que abrir
tem seus próprios dados, salvos no `localStorage` do navegador dela.

## Arquitetura

Igual à versão original — ver
[`carteira-digital-pub`](https://github.com/pedroleandroramos2019/carteira-digital-pub)
para o detalhamento de `src/main` (Electron) e `src/renderer/js` (camadas
`10-config` → `60-app`). Só `src/renderer/css/carteira.css` e os tokens de tema
em `20-utils.js`/`30-state.js` foram alterados nesta versão.

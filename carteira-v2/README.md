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
- **Paleta categórica nova** — objetivos, tipos de ativo e categorias de gasto usavam
  uma escala de cinza (`ESCALA_CINZA`); agora usam `PALETA_AURORA`, com cores de
  luminância média que se leem tanto no claro quanto no escuro.
- A matemática do dinheiro não mudou: é o mesmo motor (`30-state.js`,
  `40-persist.js`, `50-ui.js`) da versão original, com os mesmos 53 testes embutidos.
- Chaves de armazenamento local (`localStorage`/IndexedDB) e nome de cache do service
  worker foram renomeados (`carteira_aurora_*`) para não colidir com a versão
  original caso as duas sejam abertas no mesmo navegador/origem.

## Correções feitas nesta versão

Encontradas na revisão do app (algumas herdadas da versão original):

| # | Problema | Correção |
|---|----------|----------|
| 1 | Na 1ª visita pelo navegador, a página **recarregava sozinha**: o `clients.claim()` do service worker dispara `controllerchange` mesmo sem SW anterior, e o handler recarregava. | Só recarrega quando havia um controller antes — ou seja, quando um SW novo de fato substitui o antigo. |
| 2 | Rótulo **"da meta" cortado** dentro dos anéis de progresso: `.minis .mi span` (12,5px) vinha depois de `.ring .rc span` (9px) com a mesma especificidade e vazava para dentro do anel. | Regra restrita a filho direto (`.minis .mi > span`), sem vazar para componentes aninhados. |
| 3 | **Cores fixas de tema claro** em ~20 pontos do JS/CSS (`#fff`/`#000` como base de `color-mix`, grade dos gráficos `#F2F4F7`, trilha dos anéis `#EEF1F5`/`#EDF0F4`, gradiente `#18181B`, barra de abas mobile `rgba(250,250,250,.92)`). No modo escuro isso deixava donuts lavados, chips esbranquiçados e a barra inferior branca. | Todas trocadas por tokens de tema (`var(--surface)`, `var(--ink)`, `var(--well)`, `var(--line)`, `var(--warn)`). |
| 4 | Paleta de categorias em escala de cinza: os tons baixos (`#242429`) **sumiam** contra a superfície do modo escuro. | Substituída pela `PALETA_AURORA`, legível nos dois temas. |
| 5 | Chaves de `localStorage`/IndexedDB ainda **compartilhadas** com o app original (`carteira_pin_hash`, `carteira_fsdb`, `carteira_lastbackup`, caches de cotação): no mesmo navegador, o PIN de um valia no outro e o backup em claro de um podia ser apagado pelo outro. | Todas passaram a ter o prefixo `carteira_aurora_`. |
| 6 | `electron-updater` ativo **sem nenhum feed de release** configurado: em build empacotado falharia por falta de `app-update.yml` e registraria erro a cada abertura, sem nunca entregar atualização. | Auto-update desligado nesta versão (dependência removida). Os ganchos do preload/renderer seguem inertes; o README explica como religar. |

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

O instalador NSIS sai em `dist/Carteira Aurora Setup <versão>.exe` — instalador
assistido (permite escolher a pasta) que cria atalho na área de trabalho.

Gerando **a partir do Linux** (cross-build): além do `npm install`, é preciso ter o
`wine` no PATH — o electron-builder usa um `makensis` nativo, mas ainda chama o wine
no passo final de montagem do instalador. No Ubuntu:

```bash
apt-get install -y --no-install-recommends wine64
ln -sf /usr/lib/wine/wine64 /usr/local/bin/wine   # o pacote não instala o nome "wine"
```

Sem o wine o build vai até o fim do empacotamento e falha no NSIS com
`wine process failed ENOENT`, deixando em `dist/` um `.exe` de ~180 KB que é só um
stub inútil — confira sempre se o instalador final tem dezenas de MB.

O app **não é assinado digitalmente**. Na primeira execução o Windows SmartScreen
mostra "O Windows protegeu o computador"; é preciso clicar em **Mais informações →
Executar assim mesmo**.

O `"publish": null` no `build` do package.json é obrigatório e não é decorativo: sem
ele o electron-builder tenta gerar o `latest.yml` de auto-update no fim do build e
morre com `Cannot read properties of null (reading 'provider')` — **depois** de já ter
escrito o instalador, o que faz o `npm run build` sair com erro mesmo tendo produzido
um `.exe` válido.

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

## Onde ficam os dados

`%APPDATA%\Carteira Aurora\dados\` (o Electron usa o `productName` do package.json
como nome da pasta) — pasta **própria**, separada da versão original:

- `carteira.json` — o estado (ou um envelope cifrado, se a criptografia estiver ativa)
- `backups\carteira-<data>.json` — até 5 cópias rotativas, no máximo 1 por hora
- `carteira.corrompido-<data>.json` — se o principal corromper, ele é preservado aqui
  e o app restaura sozinho o backup mais novo legível

## Arquitetura

Igual à versão original — ver
[`carteira-digital-pub`](https://github.com/pedroleandroramos2019/carteira-digital-pub)
para o detalhamento de `src/main` (Electron) e `src/renderer/js` (camadas
`10-config` → `60-app`). Nesta versão mudaram apenas:

- `src/renderer/css/carteira.css` — paleta, tipografia, raios, hero-cartão
- `10-config.js` — `PALETA_AURORA` e as chaves `carteira_aurora_*`
- `20-utils.js` / `30-state.js` — tema padrão `roxo`
- `50-ui.js` — cores fixas de tema claro trocadas por tokens (ver tabela de correções)
- `src/main/main.js` — auto-update removido

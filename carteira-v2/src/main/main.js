/* Processo main: janela, ciclo de vida e IPC de persistência.
   Toda a lógica de arquivo mora em storage.js; aqui só orquestração. */
"use strict";
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require("electron");
const path = require("path");
const os = require("os");
const { Storage } = require("./storage");
const { autoUpdater } = require("electron-updater");

// sem menu nativo: autoHideMenuBar só esconde visualmente, mas Alt ainda revelava
// Reload/Toggle DevTools do menu padrão do Electron — ruído desnecessário num app fechado
Menu.setApplicationMenu(null);

const SMOKE = process.argv.includes("--smoke");
if (SMOKE) {
  // smoke test não pode tocar os dados reais do usuário
  console.log("userData real seria:", app.getPath("userData"));
  app.setPath("userData", path.join(os.tmpdir(), "carteira-smoke-" + Date.now()));
}

let storage = null;
let win = null;

function criarJanela() {
  win = new BrowserWindow({
    width: 1240,
    height: 840,
    minWidth: 880,
    minHeight: 600,
    autoHideMenuBar: true,
    backgroundColor: "#F5F3FC",
    icon: path.join(__dirname, "..", "..", "assets", "icon.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // fechar a janela espera o renderer descarregar o estado pendente (save() é assíncrono via IPC —
  // sem isso, uma edição feita no instante do fechamento poderia se perder). Timeout curto p/ nunca travar o fechar.
  let fechando = false;
  win.on("close", e => {
    if (fechando) return;
    e.preventDefault();
    fechando = true;
    Promise.race([
      win.webContents.executeJavaScript("window.__flushState ? window.__flushState() : null", true).catch(() => {}),
      new Promise(r => setTimeout(r, 1500)),
    ]).then(() => { if (!win.isDestroyed()) win.destroy(); });
  });

  // links externos (se algum dia existirem) abrem no navegador do sistema, nunca dentro do app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  // navegação só dentro dos arquivos do próprio app
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith("file://")) e.preventDefault();
  });

  // o app não usa câmera/mic/geolocalização/notificação nativa — negar tudo por padrão
  // fecha a superfície default-permissiva do Electron mesmo sem uso atual dessas APIs
  win.webContents.session.setPermissionRequestHandler((wc, permission, callback) => callback(false));
  win.webContents.session.setPermissionCheckHandler(() => false);

  // abre direto no app: a 1ª execução cai no onboarding embutido (nome + tema) do próprio carteira.html;
  // a tela de entrada (index.html) fica para a versão navegador, onde cada visita escolhe nome/tema.
  win.loadFile(path.join(__dirname, "..", "renderer", "carteira.html"));
}

/* ---- IPC: única porta de acesso do renderer ao disco ---- */
ipcMain.handle("state:load", () => storage.load());
ipcMain.handle("state:save", (e, raw) => storage.save(raw));
ipcMain.handle("state:clear", () => storage.clear());
ipcMain.handle("state:backup-now", () => storage.backupNow());

/* ---- auto-update: busca releases públicas no GitHub, baixa em segundo plano e só troca
   quando o usuário confirmar (nunca reinicia sozinho no meio do uso) ----
   Só roda em build empacotado — em dev/--smoke não há app-update.yml e a checagem falharia à toa. */
ipcMain.on("update:instalar", () => autoUpdater.quitAndInstall());
function configurarAutoUpdate() {
  if (!app.isPackaged || SMOKE) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-downloaded", info => {
    if (win && !win.isDestroyed()) win.webContents.send("update:pronto", info.version);
  });
  autoUpdater.on("error", err => console.error("[update] falhou:", err.message)); // rede indisponível não pode travar o app
  autoUpdater.checkForUpdates().catch(() => {});
}

// instância única: reabrir o app só foca a janela existente (evita duas janelas gravando o mesmo arquivo).
// O gate precisa vir ANTES do whenReady — sem ele, a 2ª instância abriria uma janela por um instante antes do quit.
const instanciaUnica = SMOKE || app.requestSingleInstanceLock();
if (!instanciaUnica) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(() => {
    storage = new Storage(app.getPath("userData"));
    criarJanela();
    configurarAutoUpdate();

    if (SMOKE) rodarSmoke();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) criarJanela();
    });
  });

  app.on("window-all-closed", () => app.quit());
}

/* ---- modo --smoke: carrega o app, observa o console e sai com código 0/1 ----
   Usado por `npm run smoke` para verificar o app de ponta a ponta sem interação. */
function rodarSmoke() {
  const erros = [];
  win.webContents.on("console-message", (e, ...args) => {
    const level = e.level !== undefined ? e.level : args[0];
    const message = e.message !== undefined ? e.message : args[1];
    if (level === "error" || level === 3) erros.push(message);
    else console.log("[renderer]", message);
  });
  win.webContents.on("did-finish-load", async () => {
    try {
      // dá tempo do boot assíncrono terminar, então checa se o app renderizou e salvou
      await new Promise(r => setTimeout(r, 1800));
      const check = await win.webContents.executeJavaScript(`(async () => {
        const view = document.getElementById("view");
        const okRender = !!view && view.children.length > 0;
        const okState = typeof state === "object" && state && Array.isArray(state.areas);
        const okNative = !!window.carteiraNative;
        const load = await window.carteiraNative.loadState();
        const okDisco = load.ok && !!load.raw; // iniciarApp() persiste o estado no boot
        const t = typeof runTests === "function" ? runTests() : { pass: 0, fail: -1 };
        return { okRender, okState, okNative, okDisco, tests: t };
      })()`);
      const falhas = [];
      if (!check.okNative) falhas.push("preload não expôs carteiraNative");
      if (!check.okRender) falhas.push("interface não renderizou");
      if (!check.okState) falhas.push("state não inicializou");
      if (!check.okDisco) falhas.push("estado não foi gravado em disco");
      if (check.tests.fail !== 0) falhas.push(`suíte embutida: ${check.tests.fail} falha(s)`);
      if (erros.length) falhas.push("erros no console: " + erros.join(" | "));
      if (falhas.length) {
        console.error("SMOKE FAIL:\n - " + falhas.join("\n - "));
        app.exit(1);
      } else {
        console.log(`SMOKE OK — render ok, estado ok, disco ok, testes embutidos: ${check.tests.pass} passaram`);
        win.close(); // sai pelo caminho normal de fechamento — exercita o flush-ao-fechar (se ele travar, o smoke trava junto e denuncia)
      }
    } catch (e) {
      console.error("SMOKE FAIL (exceção):", e.message);
      app.exit(1);
    }
  });
}

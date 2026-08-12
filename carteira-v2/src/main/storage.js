/* Camada de dados do processo main.
   Guarda o estado do app em <userData>/dados/carteira.json com:
   - escrita atômica: grava num .tmp e renomeia por cima (rename é atômico no mesmo volume,
     então uma queda no meio da gravação nunca deixa o arquivo principal pela metade);
   - backups rotativos: cópia datada em dados/backups/ antes de sobrescrever (máx. BACKUP_MAX,
     no máximo 1 por BACKUP_INTERVALO_MS para as 5 cópias cobrirem um período útil, não 5 segundos);
   - recuperação: se o carteira.json estiver corrompido, tenta os backups do mais novo ao mais velho. */
"use strict";
const fs = require("fs");
const path = require("path");

const BACKUP_MAX = 5;
const BACKUP_INTERVALO_MS = 60 * 60 * 1000; // 1h entre backups automáticos

class Storage {
  constructor(baseDir) {
    this.dir = path.join(baseDir, "dados");
    this.file = path.join(this.dir, "carteira.json");
    this.bakDir = path.join(this.dir, "backups");
    fs.mkdirSync(this.bakDir, { recursive: true });
  }

  /* ---- leitura ---- */
  load() {
    if (!fs.existsSync(this.file)) return { ok: true, raw: null };
    let raw = null;
    try {
      raw = fs.readFileSync(this.file, "utf8");
      JSON.parse(raw); // só valida a sintaxe; o conteúdo passa pelo migrate() no renderer
      return { ok: true, raw };
    } catch (e) {
      return this._recuperar(raw, e);
    }
  }

  _recuperar(rawCorrompido, erro) {
    // preserva o arquivo corrompido para perícia manual antes de qualquer coisa
    try {
      if (rawCorrompido != null)
        fs.writeFileSync(path.join(this.dir, "carteira.corrompido-" + stamp() + ".json"), rawCorrompido);
    } catch (e) { /* melhor esforço */ }
    for (const b of this._backups()) { // mais novo primeiro
      try {
        const raw = fs.readFileSync(b, "utf8");
        JSON.parse(raw);
        return { ok: true, raw, recoveredFrom: path.basename(b) };
      } catch (e) { /* tenta o próximo */ }
    }
    return { ok: false, raw: null, error: String((erro && erro.message) || erro) };
  }

  /* ---- gravação ---- */
  save(raw) {
    if (typeof raw !== "string" || !raw.trim()) return { ok: false, error: "conteúdo vazio" };
    let obj;
    try { obj = JSON.parse(raw); } catch (e) {
      return { ok: false, error: "JSON inválido — gravação recusada" }; // nunca persistir lixo
    }
    try {
      this._backupSeNecessario();
      const tmp = this.file + ".tmp";
      fs.writeFileSync(tmp, raw);
      fs.renameSync(tmp, this.file); // troca atômica
      // criptografia ativada agora → remove backups antigos em texto puro (mesma garantia da versão navegador)
      if (obj && obj.__enc) this._purgarBackupsEmClaro();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  }

  /* backup imediato, ignorando o intervalo — usado antes de operações que substituem o estado
     inteiro (importar .json, zerar dados), onde a defasagem de até 1h do backup automático doeria */
  backupNow() {
    try { this._backup(); return { ok: true }; }
    catch (e) { return { ok: false, error: String(e.message || e) }; }
  }

  clear() {
    try {
      if (fs.existsSync(this.file)) {
        this._backup(); // sempre guarda uma última cópia antes de apagar
        fs.rmSync(this.file);
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  }

  /* ---- backups ---- */
  _backups() {
    try {
      return fs.readdirSync(this.bakDir)
        .filter(f => /^carteira-.*\.json$/.test(f))
        .sort().reverse()
        .map(f => path.join(this.bakDir, f));
    } catch (e) { return []; }
  }

  _backupSeNecessario() {
    if (!fs.existsSync(this.file)) return;
    const ultimo = this._backups()[0];
    if (ultimo && Date.now() - fs.statSync(ultimo).mtimeMs < BACKUP_INTERVALO_MS) return;
    this._backup();
  }

  _backup() {
    if (!fs.existsSync(this.file)) return;
    fs.copyFileSync(this.file, path.join(this.bakDir, "carteira-" + stamp() + ".json"));
    for (const velho of this._backups().slice(BACKUP_MAX)) {
      try { fs.rmSync(velho); } catch (e) { /* melhor esforço */ }
    }
  }

  _purgarBackupsEmClaro() {
    for (const b of this._backups()) {
      try {
        const o = JSON.parse(fs.readFileSync(b, "utf8"));
        if (!o.__enc) fs.rmSync(b);
      } catch (e) { /* ilegível: deixa quieto */ }
    }
  }
}

function stamp() {
  // resolução de milissegundos: dois backups no mesmo segundo não podem colidir de nome
  // (colisão sobrescreveria o backup anterior em vez de criar um novo)
  return new Date().toISOString().replace(/[:.]/g, "-").replace(/Z$/, "");
}

module.exports = { Storage };

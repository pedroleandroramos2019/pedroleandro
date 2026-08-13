/* Teste da camada de dados (Node puro, sem Electron): escrita atômica, backups
   rotativos, recuperação de corrupção e purga de backups em claro após criptografar.
   Rodar com: npm run test:storage */
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const assert = require("assert");
const { Storage } = require("../src/main/storage");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "carteira-test-"));
let pass = 0;
const t = (nome, fn) => {
  try { fn(); pass++; console.log("  ✓ " + nome); }
  catch (e) { console.error("  ✗ " + nome + " — " + e.message); process.exitCode = 1; }
};

const doc = v => JSON.stringify({ version: 5, valor: v });

console.log("storage.test.js — dir temporário: " + tmp);

const s = new Storage(tmp);

t("load sem arquivo → raw null", () => {
  const r = s.load();
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.raw, null);
});

t("save grava e load lê de volta", () => {
  assert.strictEqual(s.save(doc(1)).ok, true);
  assert.strictEqual(s.load().raw, doc(1));
});

t("save recusa JSON inválido (nunca persiste lixo)", () => {
  const r = s.save("{quebrado");
  assert.strictEqual(r.ok, false);
  assert.strictEqual(s.load().raw, doc(1)); // conteúdo anterior intacto
});

t("save recusa conteúdo vazio", () => {
  assert.strictEqual(s.save("").ok, false);
  assert.strictEqual(s.save(null).ok, false);
});

t("escrita atômica: não sobra .tmp após save", () => {
  s.save(doc(2));
  assert.ok(!fs.existsSync(s.file + ".tmp"));
  assert.strictEqual(s.load().raw, doc(2));
});

t("backup criado na primeira sobrescrita", () => {
  assert.ok(s._backups().length >= 1);
});

t("backups respeitam o intervalo (não é 1 por save)", () => {
  const antes = s._backups().length;
  for (let i = 3; i < 10; i++) s.save(doc(i));
  assert.strictEqual(s._backups().length, antes); // salvou 7x em 1s → nenhum backup novo
});

t("rotação mantém no máximo 5 backups", () => {
  // força backups datados distintos direto no diretório
  for (let i = 0; i < 8; i++)
    fs.writeFileSync(path.join(s.bakDir, `carteira-2020-01-0${i + 1}T00-00-00.json`), doc(100 + i));
  s._backup(); // dispara rotação
  assert.ok(s._backups().length <= 5, "tem " + s._backups().length);
});

t("corrupção do principal → recupera do backup mais novo", () => {
  const s2 = new Storage(fs.mkdtempSync(path.join(os.tmpdir(), "carteira-test-")));
  s2.save(doc(1));
  s2._backup();                                   // garante um backup válido
  fs.writeFileSync(s2.file, "###corrompido###");  // simula corrupção
  const r = s2.load();
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.raw, doc(1));
  assert.ok(r.recoveredFrom, "deveria indicar de qual backup veio");
  // o arquivo corrompido foi preservado para perícia
  assert.ok(fs.readdirSync(s2.dir).some(f => f.startsWith("carteira.corrompido-")));
});

t("corrupção sem backup legível → ok:false", () => {
  const s3 = new Storage(fs.mkdtempSync(path.join(os.tmpdir(), "carteira-test-")));
  fs.writeFileSync(s3.file, "###corrompido###");
  const r = s3.load();
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.raw, null);
});

t("salvar envelope cifrado purga backups em texto puro", () => {
  const s4 = new Storage(fs.mkdtempSync(path.join(os.tmpdir(), "carteira-test-")));
  s4.save(doc(1));
  s4._backup();                                   // backup em claro
  assert.ok(s4._backups().length >= 1);
  s4.save(JSON.stringify({ __enc: 1, salt: "x", iv: "y", ct: "z" }));
  const emClaro = s4._backups().filter(b => {
    try { return !JSON.parse(fs.readFileSync(b, "utf8")).__enc; } catch (e) { return false; }
  });
  assert.strictEqual(emClaro.length, 0);
});

t("backupNow força backup mesmo dentro do intervalo", () => {
  const s6 = new Storage(fs.mkdtempSync(path.join(os.tmpdir(), "carteira-test-")));
  s6.save(doc(1));
  s6.save(doc(2)); // cria o 1º backup (rotação normal)
  const antes = s6._backups().length;
  assert.strictEqual(s6.backupNow().ok, true); // segundos depois — o automático pularia
  assert.strictEqual(s6._backups().length, antes + 1);
});

t("clear apaga o principal mas guarda backup final", () => {
  const s5 = new Storage(fs.mkdtempSync(path.join(os.tmpdir(), "carteira-test-")));
  s5.save(doc(9));
  assert.strictEqual(s5.clear().ok, true);
  assert.ok(!fs.existsSync(s5.file));
  assert.ok(s5._backups().length >= 1);           // última cópia preservada
  assert.strictEqual(s5.load().raw, null);        // load volta limpo
});

console.log(process.exitCode ? "FALHOU" : `OK — ${pass} testes passaram`);

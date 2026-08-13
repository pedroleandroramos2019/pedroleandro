/* Persistência: save/load (arquivo via Electron ou localStorage), backups, import OFX/CSV, PIN e criptografia. */
"use strict";
/* ---------- adaptador de gravação ----------
   No app desktop (Electron), o estado vai para arquivo em disco com escrita atômica e backups
   rotativos (src/main/storage.js). No navegador, cai no localStorage como sempre.
   Tudo que persiste o documento principal passa por persistRaw() — é o único ponto de troca. */
const NATIVO = (typeof window !== "undefined" && window.carteiraNative) || null;
const ROTULO_SALVO = NATIVO ? "Salvo em disco" : "Salvo localmente";
let rawInicial = null;   // estado bruto lido uma única vez no boot (arquivo no Electron, localStorage no navegador)
async function persistRaw(raw){
  if(NATIVO){
    const r = await NATIVO.saveState(raw);
    if(!r || !r.ok) throw new Error((r && r.error) || "falha ao gravar em disco");
    return;
  }
  localStorage.setItem(LS_KEY, raw);
}
async function apagarPersistido(){
  if(NATIVO){ try{ await NATIVO.clearState(); }catch(e){} }
  try{ localStorage.removeItem(LS_KEY); }catch(e){}
}
async function lerRawPersistido(){
  if(NATIVO){ try{ const r=await NATIVO.loadState(); return (r&&r.ok)?r.raw:null; }catch(e){ return null; } }
  try{ return localStorage.getItem(LS_KEY); }catch(e){ return null; }
}
/* backup forçado antes de substituir o estado inteiro (importar/zerar/abrir arquivo).
   Fire-and-forget é seguro: o IPC é FIFO, então o backup é processado antes do save() seguinte. */
function backupAntesDeSubstituir(){
  if(NATIVO){ try{ NATIVO.backupNow().catch(()=>{}); }catch(e){} }
}
/* chamado pelo processo main ao fechar a janela: garante que o estado em memória chegou ao disco
   antes do app encerrar (rede de segurança — cada save() já grava na hora).
   CRÍTICO: só grava depois de iniciarApp() — antes disso `state` é o default vazio, e gravar
   na tela de senha/PIN sobrescreveria os dados reais (ou o envelope cifrado) com uma carteira zerada. */
let appIniciado=false;
if(NATIVO) window.__flushState = async ()=>{
  try{
    if(!appIniciado) return;
    const json=JSON.stringify(state);
    await persistRaw(cryptoKey ? JSON.stringify(await cifrarEstado(json)) : json);
  }catch(e){ /* melhor esforço — o save() normal é a via principal */ }
};
/* ---------- persistência ---------- */
/* snapshot mensal de patrimônio: upsert do mês corrente a cada save().
   Meses passados ficam "congelados" no último valor que tiveram enquanto eram o mês corrente. */
function updateSnapshot(){
  const mes=curMonth();
  const total=reservaCalc().atual+investCalc().atual+criptoCalc().atual+riscoCalc().atual;
  const i=state.snapshots.findIndex(s=>s.mes===mes);
  if(i>=0) state.snapshots[i].total=total; else state.snapshots.push({mes,total});
  state.snapshots.sort((a,b)=>a.mes<b.mes?-1:1);
}
function save(){
  updateSnapshot();
  const json=JSON.stringify(state);
  if(cryptoKey){ persistirCifrado(json); }                       // criptografia ativa → grava envelope cifrado
  else{
    persistRaw(json)
      .then(()=>{ flashSaved(); if(!NATIVO) idbBackup(json); })   // no Electron o backup rotativo é feito pelo main
      .catch(()=>toast(NATIVO
        ? "Não consegui gravar o arquivo de dados no disco (espaço ou permissão?) — seus dados mais recentes podem se perder ao fechar o app."
        : "Não consegui salvar localmente (armazenamento cheio ou bloqueado) — seus dados mais recentes podem se perder ao fechar a página.","err"));
  }
  if(fileHandle){ clearTimeout(saveTimer); saveTimer=setTimeout(writeFile,400); }
}
async function writeFile(){
  saveTimer=null;
  try{
    const w=await fileHandle.createWritable();
    await w.write(JSON.stringify(state,null,2));
    await w.close();
    setStore("file","Salvo no arquivo");
  }catch(e){ setStore("saved","Só localmente"); toast("Não consegui gravar no arquivo — dados seguem salvos localmente.","err"); }
}
function flushFile(){ if(fileHandle&&saveTimer){ clearTimeout(saveTimer); saveTimer=null; writeFile(); } }

/* ---------- lembrar o arquivo conectado entre sessões (IndexedDB guarda o FileSystemFileHandle) ---------- */
const FS_DB="carteira_aurora_fsdb", FS_STORE="handles", FS_KEY="arquivo", BK_STORE="backup", BK_KEY="last";
function idbOpen(){
  return new Promise((resolve,reject)=>{
    if(!window.indexedDB){ reject(new Error("sem indexedDB")); return; }
    const r=indexedDB.open(FS_DB,2);   // v2 acrescenta o store de backup automático (item 4)
    r.onupgradeneeded=()=>{ const db=r.result;
      if(!db.objectStoreNames.contains(FS_STORE)) db.createObjectStore(FS_STORE);
      if(!db.objectStoreNames.contains(BK_STORE)) db.createObjectStore(BK_STORE);
    };
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
  });
}
async function idbSetHandle(h){
  try{ const db=await idbOpen(); await new Promise((res,rej)=>{
    const tx=db.transaction(FS_STORE,"readwrite"); tx.objectStore(FS_STORE).put(h,FS_KEY);
    tx.oncomplete=res; tx.onerror=()=>rej(tx.error); }); }catch(e){}
}
async function idbGetHandle(){
  try{ const db=await idbOpen(); return await new Promise((res,rej)=>{
    const tx=db.transaction(FS_STORE,"readonly"); const rq=tx.objectStore(FS_STORE).get(FS_KEY);
    rq.onsuccess=()=>res(rq.result||null); rq.onerror=()=>rej(rq.error); }); }catch(e){ return null; }
}
async function idbClearHandle(){
  try{ const db=await idbOpen(); await new Promise((res,rej)=>{
    const tx=db.transaction(FS_STORE,"readwrite"); tx.objectStore(FS_STORE).delete(FS_KEY);
    tx.oncomplete=res; tx.onerror=()=>rej(tx.error); }); }catch(e){}
}
/* backup automático silencioso em IndexedDB — 2ª via de recuperação se o localStorage for limpo/corrompido.
   Grava só texto em claro; com criptografia ativa, respeitamos a escolha e NÃO copiamos em claro (item 4). */
let ultimoBackupIDB=0;
async function idbBackup(json){
  if(cryptoKey) return;
  const agora=Date.now();
  if(agora-ultimoBackupIDB<120000) return;   // no máximo 1x a cada 2 min
  ultimoBackupIDB=agora;
  try{ const db=await idbOpen(); await new Promise((res,rej)=>{
    const tx=db.transaction(BK_STORE,"readwrite"); tx.objectStore(BK_STORE).put({ts:agora,json},BK_KEY);
    tx.oncomplete=res; tx.onerror=()=>rej(tx.error); }); }catch(e){}
}
async function idbGetBackup(){
  try{ const db=await idbOpen(); return await new Promise((res,rej)=>{
    const tx=db.transaction(BK_STORE,"readonly"); const rq=tx.objectStore(BK_STORE).get(BK_KEY);
    rq.onsuccess=()=>res(rq.result||null); rq.onerror=()=>rej(rq.error); }); }catch(e){ return null; }
}
/* apaga o backup em claro — CRÍTICO: sem isso, uma cópia em texto puro sobreviveria a ativar a criptografia,
   ao "zerar dados" e ao wipe de senha esquecida, furando a garantia de sigilo (regressão do item 4). */
async function idbClearBackup(){
  ultimoBackupIDB=Date.now();   // evita que um save() logo em seguida recrie o backup em claro
  try{ const db=await idbOpen(); await new Promise((res,rej)=>{
    const tx=db.transaction(BK_STORE,"readwrite"); tx.objectStore(BK_STORE).delete(BK_KEY);
    tx.oncomplete=res; tx.onerror=()=>rej(tx.error); }); }catch(e){}
}
/* oferece restaurar o backup automático quando o app abre sem dados (localStorage limpo/corrompido) — item 4 */
async function tentarRestaurarBackup(){
  const bk=await idbGetBackup();
  if(!bk||!bk.json) return false;
  let obj=null; try{ obj=JSON.parse(bk.json); }catch(e){ return false; }
  const cand=migrate(obj);
  const temAlgo=cand.reserva.aportes.length||cand.lancamentos.length||cand.areas.some(a=>a.ativos.length)||cand.criptos.length||cand.riscos.length;
  if(!temAlgo) return false;
  const quando=bk.ts? new Date(bk.ts).toLocaleString("pt-BR") : "data desconhecida";
  toast(`Encontrei um backup automático deste dispositivo (${quando}). Restaurar?`,"",{label:"Restaurar",fn:()=>{
    state=cand; save(); render(); toast("Backup restaurado.","ok");
  }});
  return true;
}
/* na abertura do app, tenta retomar o autosave em arquivo sem novo diálogo (permissão já concedida),
   ou oferece reconectar com 1 clique se o navegador exige confirmação de novo. */
async function tentarReconectarArquivo(){
  const h=await idbGetHandle();
  if(!h||!h.queryPermission) return;
  try{
    const perm=await h.queryPermission({mode:"readwrite"});
    if(perm==="granted"){ fileHandle=h; setStore("file","Salvo no arquivo"); return; }
    if(perm==="prompt"){
      toast("Você tinha um arquivo conectado para salvar automaticamente.","",{label:"Reconectar",fn:async()=>{
        try{
          const p2=await h.requestPermission({mode:"readwrite"});
          if(p2==="granted"){ fileHandle=h; setStore("file","Salvo no arquivo"); toast("Arquivo reconectado — salvamento automático ativo.","ok"); }
          else toast("Permissão negada — os dados seguem salvos localmente.","err");
        }catch(e){ toast("Não consegui reconectar ao arquivo.","err"); }
      }});
    }
  }catch(e){}
}
window.addEventListener("pagehide",flushFile);
document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="hidden") flushFile(); });
/* outra aba salvou dados novos — recarrega em memória p/ não sobrescrever silenciosamente ao salvar aqui */
window.addEventListener("storage",e=>{
  if(e.key!==LS_KEY||e.newValue==null) return;
  const env=lerEnvelope(e.newValue);
  if(env){                                    // outra aba gravou cifrado — só dá p/ ler se esta aba tem a chave
    if(!cryptoKey) return;
    decifrarEnvelope(env,cryptoKey).then(obj=>{ state=migrate(obj); render(); toast("Dados atualizados a partir de outra aba aberta.","ok"); }).catch(()=>{});
    return;
  }
  try{ state=migrate(JSON.parse(e.newValue)); render(); toast("Dados atualizados a partir de outra aba aberta.","ok"); }catch(err){}
});

function loadLocal(){
  const raw=rawInicial;   // lido no boot: arquivo (Electron) ou localStorage (navegador)
  if(raw){
    try{ state=migrate(JSON.parse(raw)); return true; }
    catch(e){ state=defaultState(); toast("Os dados salvos neste navegador estavam corrompidos e foram reiniciados. Se você tem um backup .json, importe-o pelo menu Dados.","err"); return false; }
  }
  state=defaultState(); return false;
}
async function connectFile(create){
  if(!window.showSaveFilePicker){ toast("Seu navegador não suporta salvar em arquivo direto. Use Chrome ou Edge (ou Baixar .json).","err"); return; }
  try{
    if(create){
      fileHandle=await window.showSaveFilePicker({suggestedName:"carteira.json",
        types:[{description:"JSON",accept:{"application/json":[".json"]}}]});
      await writeFile();
    }else{
      const [h]=await window.showOpenFilePicker({types:[{description:"JSON",accept:{"application/json":[".json"]}}]});
      const f=await h.getFile(); const txt=await f.text();
      let incoming=null;
      if(txt.trim()){
        try{ incoming=migrate(JSON.parse(txt)); }
        catch(e){ toast("Arquivo inválido — nada foi alterado.","err"); return; }
      }
      if(incoming){
        if(!(await confirmDialog("Carregar os dados deste arquivo? (o conteúdo atual será substituído)",{confirmLabel:"Carregar"}))) return;
        backupAntesDeSubstituir();
        state=incoming;
      }
      fileHandle=h; save();
    }
    setStore("file","Salvo no arquivo"); render();
    idbSetHandle(fileHandle);
    toast("Arquivo conectado — salvamento automático ativo (também nas próximas vezes que abrir este app aqui).","ok");
  }catch(e){ if(e.name!=="AbortError") toast("Operação cancelada ou falhou.","err"); }
}
function download(){
  const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob);
  a.download="carteira-"+iso(today())+".json"; a.click(); URL.revokeObjectURL(a.href);
  marcarBackup();
}
/* ---------- exportar extrato como CSV (Excel/Sheets, locale pt-BR: separador ";") ---------- */
function csvCampo(v){ const s=String(v??""); return /[",;\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; }
function exportCSV(){
  const linhas=state.lancamentos.slice().sort((a,b)=>a.data<b.data?-1:a.data>b.data?1:0)
    .map(l=>[fmtDate(l.data), l.tipo==="entrada"?"Entrada":"Saída", l.categoria||"", fmtMoney(num(l.valor)), l.descricao||""]);
  if(!linhas.length){ toast("Não há lançamentos no Fluxo para exportar ainda.","err"); return; }
  const csv=[["Data","Tipo","Categoria","Valor (R$)","Descrição"],...linhas].map(r=>r.map(csvCampo).join(";")).join("\r\n");
  const blob=new Blob(["﻿"+csv],{type:"text/csv;charset=utf-8"});   // BOM p/ acentos abrirem certo no Excel
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob);
  a.download="extrato-"+iso(today())+".csv"; a.click(); URL.revokeObjectURL(a.href);
  marcarBackup();
}
/* ============================================================
   IMPORTAR EXTRATO BANCÁRIO (OFX / CSV) — reduz a digitação manual
   Cada banco exporta OFX (padrão) ou CSV. Parseamos localmente, sem servidor.
   Saída padronizada: {fitid, data:"YYYY-MM-DD", valor:>0, tipo:"entrada"|"saida", descricao}
============================================================ */
function isoDeData(s){
  s=String(s||"").trim();
  /* valida a faixa ano/mês/dia antes de aceitar — sem isso, uma conta/FITID de 8+ dígitos vira "data" (item 12) */
  const okYMD=(y,mo,d)=>y>=1900&&y<=2099&&mo>=1&&mo<=12&&d>=1&&d<=31;
  if(/^\d{4}-\d{2}-\d{2}/.test(s)){ const y=+s.slice(0,4),mo=+s.slice(5,7),d=+s.slice(8,10); return okYMD(y,mo,d)?s.slice(0,10):null; }
  const m8=s.match(/^(\d{4})(\d{2})(\d{2})/);   // OFX DTPOSTED: YYYYMMDD[HHMMSS]
  if(m8){ const y=+m8[1],mo=+m8[2],d=+m8[3]; return okYMD(y,mo,d)?`${m8[1]}-${m8[2]}-${m8[3]}`:null; }
  let m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);   // DD/MM/AAAA ou DD/MM/AA
  if(m){ let[_,d,mo,y]=m; if(y.length===2) y="20"+y; if(!okYMD(+y,+mo,+d)) return null;
    return `${y}-${String(mo).padStart(2,"0")}-${String(d).padStart(2,"0")}`; }
  return null;
}
function ofxCampo(bloco,tag){ const m=bloco.match(new RegExp("<"+tag+">([^<\\r\\n]*)","i")); return m?m[1].trim():""; }
function parseOFX(txt){
  const out=[], blocos=txt.split(/<STMTTRN>/i).slice(1), ocorr={};
  blocos.forEach(b=>{
    const raw=b.split(/<\/STMTTRN>/i)[0];
    const data=isoDeData(ofxCampo(raw,"DTPOSTED"));
    const amt=parseBRL(ofxCampo(raw,"TRNAMT"));   // parseBRL trata "-89.90" e "1.234,56" sem truncar (item 13)
    if(!data||!isFinite(amt)||amt===0) return;
    const desc=cleanStr(ofxCampo(raw,"MEMO")||ofxCampo(raw,"NAME"),120)||"(sem descrição)";
    let fitid=cleanStr(ofxCampo(raw,"FITID"),64);
    if(!fitid){   // sem FITID: índice de ocorrência p/ não colapsar 2 transações idênticas no mesmo dia (item 14)
      const base=`ofx:${data}:${Math.round(amt*100)}:${desc.slice(0,20)}`;
      const k=(ocorr[base]=(ocorr[base]||0)+1); fitid= k>1?`${base}#${k}`:base;
    }
    out.push({fitid, data, valor:Math.abs(amt), tipo:amt<0?"saida":"entrada", descricao:desc});
  });
  return out;
}
/* CSV genérico (formato varia por banco): detecta separador, e por linha acha a data, o valor (R$) e a
   descrição (maior campo de texto). Sem FITID no CSV → gera chave sintética p/ dedup. */
function parseLinhaCSV(linha,sep){
  const campos=[]; let cur="",dentro=false;
  for(let i=0;i<linha.length;i++){ const c=linha[i];
    if(c==='"'){ if(dentro&&linha[i+1]==='"'){ cur+='"'; i++; } else dentro=!dentro; }
    else if(c===sep&&!dentro){ campos.push(cur); cur=""; }
    else cur+=c;
  }
  campos.push(cur); return campos.map(s=>s.trim());
}
function parseCSVextrato(txt){
  const linhas=txt.split(/\r?\n/).filter(l=>l.trim());
  if(!linhas.length) return [];
  const amostra=linhas.find(l=>/\d/.test(l))||linhas[0];
  const sep=[";","\t",","].sort((a,b)=>(amostra.split(b).length-amostra.split(a).length))[0];
  const out=[], ocorr={};
  linhas.forEach(l=>{
    const campos=parseLinhaCSV(l,sep);
    let data=null; for(const c of campos){ const d=isoDeData(c); if(d){ data=d; break; } }
    if(!data) return;   // linha sem data → cabeçalho/rodapé
    let valor=null, idxValor=-1;
    for(let i=0;i<campos.length;i++){ const c=campos[i];
      if(/\d/.test(c)&&/^[\s\-+R$]*[\d.,]+[\s\-+DC]*$/i.test(c.trim())&&!isoDeData(c)){ const v=parseBRL(c); if(v!==0){ valor=v; idxValor=i;
        if(/\bD\b|-/.test(c)&&v>0) valor=-v; break; } }
    }
    if(valor===null) return;
    const textos=campos.filter((c,i)=>i!==idxValor&&!isoDeData(c)&&c&&!/^[\d.,\s\-+R$DC]*$/i.test(c));
    const desc=cleanStr(textos.sort((a,b)=>b.length-a.length)[0]||"(sem descrição)",120);
    const base=`csv:${data}:${Math.round(valor*100)}:${desc.slice(0,20)}`;
    const k=(ocorr[base]=(ocorr[base]||0)+1);   // idem OFX: repetições legítimas ganham sufixo #n (item 14)
    out.push({fitid: k>1?`${base}#${k}`:base, data,
      valor:Math.abs(valor), tipo:valor<0?"saida":"entrada", descricao:desc});
  });
  return out;
}
/* aplica a primeira regra cujo texto aparece na descrição (case-insensitive) */
function aplicarRegras(descricao){
  const d=String(descricao||"").toLowerCase();
  const r=state.regras.find(r=>r.contem&&d.includes(r.contem));
  return r?r.categoria:null;
}
/* lê o arquivo tolerando encoding: tenta UTF-8; se vier caractere inválido, relê como Windows-1252 (comum em banco BR) */
async function lerTextoFlex(file){
  const buf=await file.arrayBuffer();
  let txt=new TextDecoder("utf-8",{fatal:false}).decode(buf);
  if(txt.includes("�")){ try{ txt=new TextDecoder("windows-1252").decode(buf); }catch(e){} }
  return txt;
}
let importPend=[], importDup=0, importOpener=null;
async function importarExtratoArquivo(file){
  let txt="";
  try{ txt=await lerTextoFlex(file); }catch(e){ toast("Não consegui ler o arquivo.","err"); return; }
  const trans = /<STMTTRN>/i.test(txt) ? parseOFX(txt) : parseCSVextrato(txt);
  if(!trans.length){ toast("Não encontrei transações nesse arquivo. Esperado um extrato OFX ou CSV do banco.","err"); return; }
  const jaImportados=new Set(state.lancamentos.map(l=>l.fitid).filter(Boolean));
  const vistosNoArquivo=new Set();
  const novos=trans.filter(t=>{ if(jaImportados.has(t.fitid)||vistosNoArquivo.has(t.fitid)) return false; vistosNoArquivo.add(t.fitid); return true; });
  const dup=trans.length-novos.length;
  if(!novos.length){ toast(`Todas as ${trans.length} transações desse extrato já tinham sido importadas.`,"ok"); return; }
  importPend=novos.map(t=>({...t, sel:true, categoria: t.tipo==="saida" ? (aplicarRegras(t.descricao)||"Outros") : null}));
  importDup=dup;
  mostrarPreviewImport(dup);
}
function mostrarPreviewImport(dup){
  const el=$("#importModal");
  const abrindo = el.style.display==="none" || el.style.display==="";   // só na abertura (não no re-render de "marcar todas")
  if(abrindo) importOpener=document.activeElement;                       // guarda quem abriu p/ devolver o foco (item 31)
  el.style.display="flex";
  const cats=catNomes();
  const linhas=importPend.map((t,i)=>`<tr class="${t.sel?'':'off'}" data-improw="${i}">
    <td><input type="checkbox" data-imp="sel" data-i="${i}" ${t.sel?'checked':''} style="width:auto;height:auto"></td>
    <td class="num">${fmtDate(t.data)}</td>
    <td class="desc-c" title="${esc(t.descricao)}">${esc(t.descricao)}</td>
    <td class="num" style="text-align:right;white-space:nowrap;color:${t.tipo==='entrada'?'var(--accent-strong)':'var(--ink)'}">${t.tipo==='entrada'?'+':'−'}${brl(t.valor)}</td>
    <td>${t.tipo==='saida'?`<select data-imp="cat" data-i="${i}">${cats.map(c=>`<option ${c===t.categoria?'selected':''}>${esc(c)}</option>`).join("")}</select>`:'<span class="muted">entrada</span>'}</td>
  </tr>`).join("");
  const nSel=importPend.filter(t=>t.sel).length;
  el.innerHTML=`<div class="import-card">
    <div class="ih">
      <div class="k">${icon('download')} Importar extrato bancário</div>
      <div class="sub mt" style="margin-top:6px">${importPend.length} transação(ões) nova(s)${dup?` · ${dup} já importada(s), ignorada(s)`:''}. Revise as categorias das saídas e confirme.</div>
    </div>
    <div class="ib"><table class="imp-tab">
      <thead><tr><th></th><th>Data</th><th>Descrição</th><th style="text-align:right">Valor</th><th>Categoria</th></tr></thead>
      <tbody>${linhas}</tbody>
    </table></div>
    <div class="if">
      <button class="btn ghost sm" data-imp="none">Desmarcar todas</button>
      <button class="btn ghost sm" data-imp="all">Marcar todas</button>
      <div style="flex:1"></div>
      <button class="btn ghost" data-imp="cancel">Cancelar</button>
      <button class="btn gold" data-imp="ok">Importar <span id="impCount">${nSel}</span></button>
    </div>
  </div>`;
  if(abrindo){ const f=el.querySelector("button,select,input"); if(f){ try{f.focus();}catch(e){} } }   // foca 1º controle ao abrir (item 31)
}
function atualizarContadorImport(){ const c=$("#impCount"); if(c) c.textContent=importPend.filter(t=>t.sel).length; }
function fecharImport(){ const el=$("#importModal"); el.style.display="none"; el.innerHTML=""; importPend=[];
  if(importOpener&&importOpener.focus){ try{importOpener.focus();}catch(e){} } importOpener=null;   // devolve o foco a quem abriu (item 31)
}
function confirmarImport(){
  const sel=importPend.filter(t=>t.sel);
  if(!sel.length){ toast("Nenhuma transação selecionada.","err"); return; }
  sel.forEach(t=>{
    state.lancamentos.push({id:uid(),tipo:t.tipo,data:t.data,valor:t.valor,
      categoria:t.tipo==="saida"?(catExiste(t.categoria)?t.categoria:"Outros"):null,
      descricao:t.descricao, fitid:t.fitid, origemRecorrente:null});
  });
  const ultimaData=sel.map(t=>t.data).sort().pop();
  ui.mes=monthKey(ultimaData); ui.tab="fluxo";
  const n=sel.length;
  fecharImport(); save(); render();
  toast(`${n} lançamento(s) importado(s) do extrato.`,"ok");
}
/* interações do modal de import (checkboxes, selects de categoria, botões) */
document.addEventListener("change",e=>{
  const el=e.target.closest("[data-imp]"); if(!el) return;
  const i=+el.dataset.i, t=el.dataset.imp;
  if(t==="sel"&&importPend[i]){ importPend[i].sel=el.checked;
    const tr=el.closest("tr"); if(tr) tr.classList.toggle("off",!el.checked); atualizarContadorImport(); }
  else if(t==="cat"&&importPend[i]){ importPend[i].categoria=el.value; }
});
document.addEventListener("click",e=>{
  const el=e.target.closest("[data-imp]"); if(!el) return;
  const t=el.dataset.imp;
  if(t==="ok") confirmarImport();
  else if(t==="cancel") fecharImport();
  else if(t==="all"||t==="none"){ const v=t==="all"; importPend.forEach(x=>x.sel=v); mostrarPreviewImport(importDup); }
});
/* clicar no backdrop (fora do card) fecha o modal de importação — convenção usual (item 32) */
$("#importModal").addEventListener("click",e=>{ if(e.target.id==="importModal") fecharImport(); });
/* Escape fecha o overlay aberto (importação ou diálogo); Tab fica preso dentro dele (item 31) */
document.addEventListener("keydown",e=>{
  const im=$("#importModal"), impAberto=im&&im.style.display==="flex";
  const dm=$("#dialogModal"), dlgAberto=dm&&dm.style.display==="flex";
  const ativo = dlgAberto ? dm : (impAberto ? im : null);
  if(e.key==="Escape"){
    if(dlgAberto){ fecharDialog(null); return; }
    if(impAberto){ fecharImport(); return; }
    const mp=$("#menuPanel"); if(mp&&mp.classList.contains("open")){ mp.classList.remove("open"); }
  } else if(e.key==="Tab" && ativo){
    const foc=[...ativo.querySelectorAll("button,select,input,[tabindex]")].filter(x=>!x.disabled && x.offsetParent!==null);
    if(foc.length){ const first=foc[0], last=foc[foc.length-1];
      if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); }
    }
  }
});
/* ---------- lembrete de backup ---------- */
const BACKUP_KEY="carteira_aurora_lastbackup";
const BACKUP_DIAS_AVISO=14;
function marcarBackup(){ try{ localStorage.setItem(BACKUP_KEY, iso(today())); }catch(e){} }
function diasDesdeBackup(){
  let last=null; try{ last=localStorage.getItem(BACKUP_KEY); }catch(e){}
  return last ? -daysUntil(last) : null;
}
function temDadosRelevantes(){
  return state.reserva.aportes.length>0 || state.lancamentos.length>0 || state.areas.some(a=>a.ativos.length>0);
}
function lembrarBackupSeNecessario(){
  if(!temDadosRelevantes()) return;
  const d=diasDesdeBackup();
  const acao={label:"Baixar agora",fn:download};
  if(d===null) toast(NATIVO
    ? "Seus dados ficam só neste computador. Baixe uma cópia de backup pelo menu Dados para guardar em outro lugar."
    : "Seus dados existem só neste navegador. Baixe uma cópia de backup pelo menu Dados.","",acao);
  else if(d>=BACKUP_DIAS_AVISO) toast(`Já se passaram ${d} dias desde o último backup — considere baixar uma cópia atualizada.`,"",acao);
}
function importFile(file){
  const r=new FileReader();
  r.onload=async()=>{ try{
      const novo=migrate(JSON.parse(r.result));   // valida ANTES do backup/substituição — arquivo inválido não muda nada
      if(!(await confirmDialog("Importar este arquivo vai substituir todos os dados atuais da carteira (um backup do estado atual é feito antes, pelo menu Dados). Continuar?",{confirmLabel:"Importar"}))) return;
      backupAntesDeSubstituir();
      state=novo; save(); render(); toast("Dados importados.","ok"); }
    catch(e){ toast("Arquivo inválido.","err"); } };
  r.readAsText(file);
}

/* ---------- trava por PIN local ----------
   Proteção leve contra "olhares" no dispositivo — NÃO é criptografia real dos dados (que continuam
   em texto puro no localStorage). O hash SHA-256 fica separado do estado financeiro e sobrevive a um
   "Zerar todos os dados". Desbloqueio vale só para a aba atual (sessionStorage), pedindo de novo em nova aba/sessão. */
const PIN_KEY="carteira_aurora_pin_hash", PIN_SALT_KEY="carteira_aurora_pin_salt", UNLOCK_KEY="carteira_aurora_unlocked";
async function sha256Hex(str){
  const buf=await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
/* salt por instalação: sem ele, um PIN de 4 dígitos cai a listas pré-computadas. Gerado na 1ª definição (item 2). */
function pinSalt(){
  try{ let s=localStorage.getItem(PIN_SALT_KEY);
    if(!s){ s=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,"0")).join(""); localStorage.setItem(PIN_SALT_KEY,s); }
    return s;
  }catch(e){ return ""; }
}
function pinDefinido(){ try{ return !!localStorage.getItem(PIN_KEY); }catch(e){ return false; } }
async function definirPin(pin){ try{ localStorage.setItem(PIN_KEY, await sha256Hex(pinSalt()+":"+pin)); }catch(e){} }
async function conferirPin(pin){
  try{
    const stored=localStorage.getItem(PIN_KEY); if(!stored) return false;
    const salt=localStorage.getItem(PIN_SALT_KEY);
    if(salt) return stored===await sha256Hex(salt+":"+pin);
    // legado (PIN salvo antes do salt): confere sem salt e, batendo, re-hasheia com salt (upgrade transparente)
    if(stored===await sha256Hex(pin)){ await definirPin(pin); return true; }
    return false;
  }catch(e){ return false; }
}
function removerPin(){ try{ localStorage.removeItem(PIN_KEY); localStorage.removeItem(PIN_SALT_KEY); }catch(e){} }
function pinDesbloqueadoNestaAba(){ try{ return sessionStorage.getItem(UNLOCK_KEY)==="1"; }catch(e){ return false; } }
function marcarDesbloqueado(){ try{ sessionStorage.setItem(UNLOCK_KEY,"1"); }catch(e){} }
function atualizarBadgePin(){ const el=$("#pinSub"); if(el) el.textContent = pinDefinido() ? "ativado" : "desativado"; }
let lockTries=0, lockUntil=0;   // limite de tentativas de PIN na sessão (item 2)
function mostrarTelaBloqueio(){
  const el=$("#lockScreen");
  el.style.display="flex";
  el.innerHTML=`<div class="ov-icon">${icon('shield',26)}</div>
    <div class="ov-title">Carteira bloqueada</div>
    <div class="ov-sub">Digite seu PIN para continuar. Isso protege só contra olhares neste dispositivo — não é uma senha forte.</div>
    <form id="lockForm" class="ov-form">
      <input id="lockInp" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN" class="ov-inp">
      <button class="btn gold ov-btn" type="submit">Entrar</button>
    </form>
    <div id="lockErro" class="ov-err"></div>
    <button id="lockEsqueci" type="button" class="ov-link">Esqueci o PIN</button>`;
  $("#lockForm").addEventListener("submit", async e=>{
    e.preventDefault();
    const agora=Date.now();
    if(agora<lockUntil){ $("#lockErro").textContent=`Muitas tentativas — aguarde ${Math.ceil((lockUntil-agora)/1000)}s.`; return; }
    const v=$("#lockInp").value;
    if(await conferirPin(v)){ lockTries=0; marcarDesbloqueado(); el.style.display="none"; el.innerHTML=""; iniciarApp(); }
    else{
      lockTries++;
      if(lockTries>=5){ lockUntil=Date.now()+30000; lockTries=0; $("#lockErro").textContent="Muitas tentativas — aguarde 30s antes de tentar de novo."; }
      else $("#lockErro").textContent=`PIN incorreto. (${5-lockTries} antes da pausa)`;
      $("#lockInp").value=""; $("#lockInp").focus();
    }
  });
  $("#lockEsqueci").addEventListener("click", async()=>{
    if(await confirmDialog("Remover a trava de PIN? Seus dados financeiros não são apagados — só a trava de acesso (o PIN em si não pode ser recuperado).",{confirmLabel:"Remover"})){
      removerPin(); el.style.display="none"; el.innerHTML=""; iniciarApp();
    }
  });
  $("#lockInp").focus();
}

/* ---------- criptografia em repouso (opt-in) ----------
   AES-256-GCM com chave derivada da senha por PBKDF2 (SHA-256, 600k iterações). Cifra a cópia guardada
   no localStorage (envelope {__enc, salt, iv, ct}). A senha NUNCA é armazenada; a chave fica só em memória
   (CryptoKey não-extraível) enquanto a aba está aberta. Escopo: protege a cópia deste navegador — o arquivo
   .json conectado e os backups baixados continuam legíveis (via de recuperação). Esquecer a senha = sem volta. */
let cryptoKey=null, encSalt=null, encIter=0, saveChain=Promise.resolve();
function criptoDisponivel(){ return !!(window.crypto&&crypto.subtle&&window.isSecureContext); }
function lerEnvelope(raw){ try{ const o=JSON.parse(raw); return (o&&o.__enc)?o:null; }catch(e){ return null; } }
function b64(u8){ let s=""; for(let i=0;i<u8.length;i+=0x8000) s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000)); return btoa(s); }
function unb64(str){ return Uint8Array.from(atob(str), c=>c.charCodeAt(0)); }
async function derivarChave(senha,salt,iter){
  const base=await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), {name:"PBKDF2"}, false, ["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2", salt, iterations:iter, hash:"SHA-256"}, base,
    {name:"AES-GCM", length:256}, false, ["encrypt","decrypt"]);
}
async function cifrarEstado(json){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:"AES-GCM", iv}, cryptoKey, new TextEncoder().encode(json));
  return {__enc:1, alg:"AES-GCM", kdf:"PBKDF2", it:encIter, salt:b64(encSalt), iv:b64(iv), ct:b64(new Uint8Array(ct))};
}
async function decifrarEnvelope(env,chave){
  const pt=await crypto.subtle.decrypt({name:"AES-GCM", iv:unb64(env.iv)}, chave, unb64(env.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
/* grava cifrado, serializando as escritas (a última reflete o estado mais recente) */
function persistirCifrado(json){
  saveChain=saveChain.then(async ()=>{
    try{ await persistRaw(JSON.stringify(await cifrarEstado(json))); flashSaved(); }
    catch(e){ toast("Falha ao salvar de forma criptografada — baixe um backup .json para não perder dados.","err"); }
  });
}
function atualizarBadgeCripto(){ const el=$("#criptoSub"); if(el) el.textContent = cryptoKey ? "ativada" : "desativada"; }
async function gerenciarCripto(){
  if(!criptoDisponivel()){ toast("Criptografia indisponível aqui. Use Chrome/Edge (ou abra via https).","err"); return; }
  if(!cryptoKey){
    if(!(await confirmDialog("Ativar criptografia dos dados guardados neste navegador?\n\n⚠ ATENÇÃO: se você esquecer a senha, NÃO há como recuperar os dados — nem você, nem eu, nem ninguém. Guarde a senha em local seguro e mantenha um backup .json (que fica legível).",{danger:true,confirmLabel:"Ativar"}))) return;
    const p1=await promptDialog("Crie uma senha (mínimo 6 caracteres):",{inputTipo:"password",placeholder:"senha"}); if(p1==null) return;
    if(p1.length<6){ toast("Senha muito curta — use ao menos 6 caracteres.","err"); return; }
    if((await promptDialog("Repita a senha para confirmar:",{inputTipo:"password",placeholder:"senha"}))!==p1){ toast("As senhas não coincidem — nada foi alterado.","err"); return; }
    if(fileHandle && !(await confirmDialog("Você tem um arquivo .json conectado (salvamento automático). A criptografia protege só a cópia deste navegador — o arquivo conectado continua legível. Deseja continuar mesmo assim?"))) return;
    const salt=crypto.getRandomValues(new Uint8Array(16)), it=600000;   // ≥600k conforme OWASP (item 6); envelopes antigos guardam seu próprio "it" e continuam abrindo
    try{ cryptoKey=await derivarChave(p1,salt,it); encSalt=salt; encIter=it; }
    catch(e){ cryptoKey=null; toast("Não consegui ativar a criptografia.","err"); return; }
    save(); atualizarBadgeCripto();
    idbClearBackup();   // remove o backup automático em texto puro deixado antes de cifrar (item 4 / regressão corrigida)
    toast("Criptografia ativada. A senha será pedida ao abrir o app numa aba ou sessão nova.","ok");
  } else {
    const atual=await promptDialog("Digite a senha atual:",{inputTipo:"password",placeholder:"senha atual"}); if(atual==null) return;
    let ok=false;
    try{ const env=lerEnvelope(await lerRawPersistido());   // lê do arquivo (Electron) ou localStorage — nunca assumir onde está
      if(env){ await decifrarEnvelope(env, await derivarChave(atual, unb64(env.salt), env.it||250000)); ok=true; } else ok=true; }
    catch(e){ ok=false; }
    if(!ok){ toast("Senha incorreta.","err"); return; }
    const nova=await promptDialog("Nova senha (deixe em branco para DESATIVAR a criptografia):",{inputTipo:"password",placeholder:"nova senha (opcional)"}); if(nova==null) return;
    if(nova.trim()===""){
      if(!(await confirmDialog("Desativar a criptografia? Os dados voltarão a ficar em texto puro neste navegador.",{danger:true,confirmLabel:"Desativar"}))) return;
      cryptoKey=null; encSalt=null; encIter=0; save(); atualizarBadgeCripto(); toast("Criptografia desativada.","ok");
    } else if(nova.length<6){ toast("Senha muito curta — use ao menos 6 caracteres.","err"); }
    else {
      const salt=crypto.getRandomValues(new Uint8Array(16)), it=600000;   // ≥600k conforme OWASP (item 6); envelopes antigos guardam seu próprio "it" e continuam abrindo
      try{ cryptoKey=await derivarChave(nova,salt,it); encSalt=salt; encIter=it; }
      catch(e){ toast("Falha ao trocar a senha.","err"); return; }
      save(); atualizarBadgeCripto(); toast("Senha alterada.","ok");
    }
  }
}
/* tela de abertura quando os dados estão cifrados: pede a senha, decifra e só então inicia o app */
function mostrarTelaDescriptografar(env){
  const el=$("#lockScreen");
  el.style.display="flex";
  el.innerHTML=`<div class="ov-icon">${icon('shield',26)}</div>
    <div class="ov-title">Carteira criptografada</div>
    <div class="ov-sub">Digite sua senha para descriptografar os dados deste navegador.</div>
    <form id="decForm" class="ov-form">
      <input id="decInp" type="password" autocomplete="off" placeholder="senha" class="ov-inp wide">
      <button class="btn gold ov-btn" type="submit">Abrir</button>
    </form>
    <div id="decErro" class="ov-err"></div>
    <button id="decEsqueci" type="button" class="ov-link">Esqueci a senha</button>`;
  if(!criptoDisponivel()){ $("#decErro").textContent="Este navegador não suporta a criptografia usada. Abra no Chrome/Edge."; }
  $("#decForm").addEventListener("submit", async e=>{
    e.preventDefault();
    const senha=$("#decInp").value;
    $("#decErro").textContent="Abrindo…";
    try{
      const chave=await derivarChave(senha, unb64(env.salt), env.it||250000);
      const obj=await decifrarEnvelope(env,chave);
      state=migrate(obj); cryptoKey=chave; encSalt=unb64(env.salt); encIter=env.it||250000;
      marcarDesbloqueado(); el.style.display="none"; el.innerHTML=""; iniciarApp(true);
    }catch(err){ $("#decErro").textContent="Senha incorreta."; $("#decInp").value=""; $("#decInp").focus(); }
  });
  $("#decEsqueci").addEventListener("click", async()=>{
    if(await confirmDialog("Não há como recuperar os dados sem a senha — nem eu consigo. Posso apagar tudo e começar do zero (você poderá importar um backup .json depois, se tiver). Apagar agora?",{danger:true,confirmLabel:"Apagar tudo"})){
      state=defaultState(); cryptoKey=null; encSalt=null; encIter=0;
      apagarPersistido();
      idbClearBackup();   // apaga também qualquer backup em claro herdado de antes da criptografia
      el.style.display="none"; el.innerHTML=""; iniciarApp(true);
    }
  });
  $("#decInp").focus();
}


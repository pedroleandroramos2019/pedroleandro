/* Boot: tela cheia, inicialização, boas-vindas e suíte de testes (?test). */
"use strict";
/* ---------- tela cheia (equivalente ao F11) ---------- */
const ICONE_FS_ENTRAR='<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>';
const ICONE_FS_SAIR='<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>';
function atualizarBotaoTelaCheia(){
  const b=document.getElementById("fsBtn"); if(!b) return;
  const ativa=!!document.fullscreenElement;
  b.title = ativa?"Sair da tela cheia (Esc)":"Tela cheia (F11)";
  const svg=b.querySelector("svg"); if(svg) svg.innerHTML = ativa?ICONE_FS_SAIR:ICONE_FS_ENTRAR;
}
function alternarTelaCheia(){
  try{
    if(!document.fullscreenElement) document.documentElement.requestFullscreen().catch(()=>{});
    else document.exitFullscreen && document.exitFullscreen();
  }catch(e){}
}
document.getElementById("fsBtn")?.addEventListener("click", alternarTelaCheia);
document.addEventListener("fullscreenchange", atualizarBotaoTelaCheia);

/* ---------- claro/escuro: preferência do usuário somente (não faz parte do state financeiro/sincronizado) ---------- */
const ICONE_TEMA_SOL='<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
const ICONE_TEMA_LUA='<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>';
function atualizarBotaoTema(){
  const b=document.getElementById("themeBtn"); if(!b) return;
  const escuro=document.documentElement.getAttribute("data-theme")==="dark";
  b.title = escuro?"Modo claro":"Modo escuro";
  const svg=b.querySelector("svg"); if(svg) svg.innerHTML = escuro?ICONE_TEMA_SOL:ICONE_TEMA_LUA;
}
function alternarModoTema(){
  const escuroAtual=document.documentElement.getAttribute("data-theme")==="dark";
  const novo=escuroAtual?"light":"dark";
  document.documentElement.setAttribute("data-theme", novo);
  try{ localStorage.setItem(TEMA_MODO_KEY, novo); }catch(e){}
  atualizarBotaoTema();
}
document.getElementById("themeBtn")?.addEventListener("click", ()=>{ alternarModoTema(); haptic(); });
atualizarBotaoTema();
/* segue o SO em tempo real só enquanto o usuário nunca escolheu manualmente (nenhuma chave salva) */
try{
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", e=>{
    if(localStorage.getItem(TEMA_MODO_KEY)) return;
    document.documentElement.setAttribute("data-theme", e.matches?"dark":"light");
    atualizarBotaoTema();
  });
}catch(e){}
/* melhor esforço: entra em tela cheia já na 1ª interação do usuário (navegadores exigem um gesto — não dá pra abrir sozinho).
   No app desktop não faz sentido (a janela já é do tamanho que o usuário quer) — só no navegador. */
// dentro do app instalado (standalone) a barra de status já cobre isso — não força tela cheia por cima dela
if(!NATIVO && !window.matchMedia("(display-mode: standalone)").matches) document.addEventListener("pointerdown", function primeiraInteracaoTelaCheia(){
  document.removeEventListener("pointerdown", primeiraInteracaoTelaCheia);
  if(!document.fullscreenElement){ try{ document.documentElement.requestFullscreen().catch(()=>{}); }catch(e){} }
}, {once:true});

/* ---------- PWA: service worker (offline + atualização) ----------
   Só registra em http(s): no Electron (NATIVO) o carregamento é por file://, onde SW não se aplica. */
function avisarAtualizacaoDisponivel(worker){
  toast("Nova versão do app disponível.","",{label:"Atualizar",fn:()=>{
    worker.postMessage("SKIP_WAITING");
  }});
}
/* ---------- auto-update do app instalado (Electron): main já baixou, só falta reiniciar ---------- */
if(NATIVO && NATIVO.onUpdatePronto){
  NATIVO.onUpdatePronto(versao=>{
    toast(`Nova versão (${versao}) baixada.`,"",{label:"Reiniciar agora",fn:()=>NATIVO.instalarAtualizacao()});
  });
}

if(!NATIVO && "serviceWorker" in navigator && location.protocol.startsWith("http")){
  window.addEventListener("load", async ()=>{
    try{
      const reg = await navigator.serviceWorker.register("sw.js");
      if(reg.waiting) avisarAtualizacaoDisponivel(reg.waiting);
      reg.addEventListener("updatefound", ()=>{
        const novo = reg.installing;
        if(!novo) return;
        novo.addEventListener("statechange", ()=>{
          if(novo.state==="installed" && navigator.serviceWorker.controller) avisarAtualizacaoDisponivel(novo);
        });
      });
      /* Só recarrega quando um SW NOVO substitui um antigo (o usuário clicou "Atualizar").
         Na 1ª visita não há controller e o clients.claim() do activate dispara controllerchange
         sozinho — recarregar ali fazia a página piscar/reiniciar sem motivo logo na abertura. */
      const tinhaControllerAntes = !!navigator.serviceWorker.controller;
      let recarregando=false;
      navigator.serviceWorker.addEventListener("controllerchange", ()=>{
        if(!tinhaControllerAntes || recarregando) return;
        recarregando=true;
        location.reload();
      });
    }catch(e){ /* offline no 1º load ou navegador sem suporte — app continua funcionando normalmente */ }
  });
}

/* ---------- init ---------- */
function iniciarApp(jaCarregado){
  let carregou=true;
  if(!jaCarregado) carregou=loadLocal();         // no fluxo cifrado, o state já foi decifrado antes de chamar aqui
  appIniciado=true;                              // libera o flush-ao-fechar (antes disso, gravar sobrescreveria dados reais com o default)
  aplicarParametrosURL();                          // ?nome=/?tema= da tela de entrada (só na 1ª abertura)
  applyTheme(state.tema);                           // aplica o tema antes do 1º render (sem flash)
  try{ ui.privado=localStorage.getItem(PV_KEY)==="1"; }catch(e){}
  carregarTaxasCache();
  carregarMercadoCache();
  updateSnapshot();
  if(cryptoKey){ persistirCifrado(JSON.stringify(state)); idbClearBackup(); }   // app abriu cifrado → purga qualquer backup em claro herdado
  else{ persistRaw(JSON.stringify(state)).catch(()=>{}); }
  setStore("saved", cryptoKey?"Salvo (criptografado)":ROTULO_SALVO);
  render();
  atualizarBadgeTaxas();
  atualizarBadgePin();
  atualizarBadgeCripto();
  renderTemaPicker();
  atualizarTaxasBCB(false);
  atualizarCotacoesCripto(false);
  atualizarCotacoesRisco(false);
  tentarReconectarArquivo().then(()=>{ if(fileHandle) render(); });
  setTimeout(lembrarBackupSeNecessario,4000);   // atraso p/ não brigar com toast de "dados corrompidos" no load
  // sem dados no load (localStorage limpo/corrompido): oferece restaurar o backup automático antes das boas-vindas (item 4)
  if(!jaCarregado && !carregou) tentarRestaurarBackup().then(ofereceu=>{ if(!ofereceu) mostrarBoasVindasSeNecessario(); });
  else mostrarBoasVindasSeNecessario();          // 1ª visita a este arquivo: tela de boas-vindas + aviso de privacidade
  // cripto/risco: recotação periódica enquanto a aba estiver aberta, p/ o valor não ficar desatualizado numa sessão longa
  setInterval(()=>{
    if(document.hidden) return;
    if(state.criptos.length) atualizarCotacoesCripto(false);
    if(state.riscos.length) atualizarCotacoesRisco(false);
  }, 3*60*1000);
}
/* ---------- boas-vindas / privacidade (só na 1ª visita a este arquivo) ---------- */
const WELCOME_KEY = LS_KEY + "_welcome";
function boasVindasVistas(){ try{ return localStorage.getItem(WELCOME_KEY)==="1"; }catch(e){ return false; } }
function mostrarBoasVindasSeNecessario(){ if(!boasVindasVistas()) mostrarBoasVindas(); }
function mostrarBoasVindas(){
  const el=$("#welcomeScreen"); if(!el) return;
  // fundo escuro sólido — sem gradiente/orbes/glow, na mesma linguagem plana do app
  el.style.background="var(--dark)";
  el.style.display="flex";
  const marcarVista=()=>{ try{localStorage.setItem(WELCOME_KEY,"1");}catch(e){} };
  const fechar=()=>{ marcarVista(); el.style.display="none"; el.innerHTML=""; };

  // 1ª vez SEM nome definido (ex.: abriu carteira.html direto, sem passar pela tela de entrada):
  // faz o onboarding aqui mesmo — nome + tema — para o fluxo funcionar por qualquer porta de entrada.
  if(!state.dono){
    el.innerHTML=`
      <div class="ov-icon lg">${icon('wallet',34)}</div>
      <div class="ov-title lg">Vamos começar do zero</div>
      <div class="ov-sub lg">Diga seu nome e escolha uma cor — dá pra mudar tudo depois. Sua carteira começa vazia, só sua.</div>
      <div style="width:100%;max-width:320px;margin-top:22px;text-align:left">
        <label for="obNome" class="ov-field-label">Seu nome</label>
        <input id="obNome" type="text" maxlength="40" autocomplete="off" placeholder="Nome ou apelido" class="ov-name-inp" />
        <div class="ov-field-label" style="margin:20px 0 10px">Tema de cor</div>
        <div id="obTemas" class="ov-tema-row"></div>
      </div>
      <button id="welcomeOk" class="btn gold" style="height:48px;margin-top:24px;padding:0 34px;font-size:14px">Criar minha carteira</button>`;
    const box=el.querySelector("#obTemas");
    let escolhido = THEMES[state.tema]?state.tema:TEMA_PADRAO;
    const pinta=()=>{ box.innerHTML=Object.keys(THEMES).map(id=>{
      const t=THEMES[id], on=escolhido===id;
      const check=on?`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`:"";
      return `<button type="button" data-tema="${id}" title="${t.nome}" aria-label="Tema ${t.nome}" class="ov-tema-dot" style="background:${t.accent};box-shadow:${on?'0 0 0 3px var(--dark),0 0 0 5px '+t.accent:'0 0 0 1px rgba(255,255,255,.15)'}">${check}</button>`;
    }).join(""); };
    pinta();
    box.addEventListener("click",e=>{ const b=e.target.closest("[data-tema]"); if(!b) return; escolhido=b.dataset.tema; applyTheme(escolhido); pinta(); });
    const inp=el.querySelector("#obNome"); inp.focus();
    const concluir=()=>{
      state.dono=cleanStr(inp.value,40);
      state.tema=THEMES[escolhido]?escolhido:TEMA_PADRAO;
      applyTheme(state.tema);
      save(); render(); renderTemaPicker();
      fechar();
    };
    inp.addEventListener("keydown",e=>{ if(e.key==="Enter") concluir(); });
    el.querySelector("#welcomeOk").addEventListener("click",concluir);
    return;
  }

  // já tem nome (veio da tela de entrada com ?nome=) → apenas saúda
  el.innerHTML=`
    <div class="ov-icon lg" style="width:76px;height:76px">${icon('wallet',36)}</div>
    <div class="ov-title lg" style="font-size:26px">Olá, ${esc(state.dono)} 👋</div>
    <div class="ov-sub lg" style="font-size:13.5px">Sua carteira começa vazia — reserva, investimentos e fluxo de caixa num só lugar, 100% no seu dispositivo.</div>
    <button id="welcomeOk" class="btn gold" style="height:46px;margin-top:16px;padding:0 30px;font-size:14px">Começar</button>`;
  const btn=$("#welcomeOk"); btn.addEventListener("click",fechar); btn.focus();
}
(async function boot(){
  // única leitura do estado bruto: arquivo em disco (Electron) ou localStorage (navegador)
  try{
    if(NATIVO){
      const r=await NATIVO.loadState();
      rawInicial = (r && r.ok) ? r.raw : null;
      if(r && r.recoveredFrom)
        setTimeout(()=>toast(`O arquivo de dados estava corrompido — restaurei automaticamente o backup ${r.recoveredFrom}.`,"err"),800);
      else if(r && !r.ok)
        setTimeout(()=>toast("O arquivo de dados estava corrompido e nenhum backup era legível — começando do zero. Se você tem um backup .json, importe-o pelo menu Dados.","err"),800);
    } else {
      rawInicial=localStorage.getItem(LS_KEY);
    }
  }catch(e){ rawInicial=null; }
  let env=null;
  try{ env=lerEnvelope(rawInicial); }catch(e){}
  if(env){ mostrarTelaDescriptografar(env); return; }             // dados cifrados → pede senha antes de tudo
  if(pinDefinido() && !pinDesbloqueadoNestaAba()) mostrarTelaBloqueio();
  else iniciarApp(false);
})();

/* ============================================================
   TESTES — rede de segurança da matemática do dinheiro e do migrate().
   Rodam só com ?test na URL (ex.: index.html?test) e reportam no console.
   Não tocam localStorage nem o arquivo conectado; restauram o state ao fim.
============================================================ */
function runTests(){
  let pass=0, fail=0; const results=[];
  const near=(a,b,eps=0.02)=>Math.abs(a-b)<=eps;
  const t=(nome,cond)=>{ if(cond) pass++; else { fail++; results.push("✗ "+nome); } };
  const bkp=JSON.stringify(state);

  // parseBRL
  t("parseBRL 1.234,56", near(parseBRL("1.234,56"),1234.56));
  t("parseBRL 1.000 = mil", near(parseBRL("1.000"),1000));
  t("parseBRL negativo", near(parseBRL("-50,00"),-50));
  t("parseBRL com R$", near(parseBRL("R$ 2.500,90"),2500.90));
  t("parseBRL vazio = 0", parseBRL("")===0);

  // datas de extrato
  t("isoDeData OFX", isoDeData("20260708120000")==="2026-07-08");
  t("isoDeData DD/MM/AAAA", isoDeData("08/07/2026")==="2026-07-08");
  t("isoDeData ISO", isoDeData("2026-07-08")==="2026-07-08");
  t("isoDeData DD/MM/AA", isoDeData("08/07/26")==="2026-07-08");
  t("isoDeData inválida = null", isoDeData("xyz")===null);

  // IR regressivo
  t("IR ≤180d = 22,5%", aliquotaIR(100)===22.5);
  t("IR ≤360d = 20%", aliquotaIR(300)===20);
  t("IR ≤720d = 17,5%", aliquotaIR(700)===17.5);
  t("IR >720d = 15%", aliquotaIR(1000)===15);

  // retorno anualizado (CAGR) de posições cripto/risco
  t("retornoAnualizado sem data = null", retornoAnualizado(10,null)===null);
  t("retornoAnualizado recente (<1 mês) = null", retornoAnualizado(5, iso(new Date(Date.now()-10*86400000)))===null);
  t("retornoAnualizado 1 ano, +10% total ≈ +10% a.a.", near(retornoAnualizado(10, iso(new Date(Date.now()-365*86400000))),10,0.5));
  t("retornoAnualizado 6 meses, +21% total ≈ +46% a.a.", near(retornoAnualizado(21, iso(new Date(Date.now()-182*86400000))),46.4,2));

  // parseOFX
  const ofx="<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260705<TRNAMT>-89.90<FITID>ABC1<MEMO>NETFLIX</STMTTRN>"
    +"<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260701<TRNAMT>3000.00<FITID>ABC2<MEMO>SALARIO</STMTTRN></OFX>";
  const po=parseOFX(ofx);
  t("OFX parseia 2 transações", po.length===2);
  t("OFX saída (débito)", po[0].tipo==="saida"&&near(po[0].valor,89.90)&&po[0].fitid==="ABC1"&&po[0].data==="2026-07-05");
  t("OFX entrada (crédito)", po[1].tipo==="entrada"&&near(po[1].valor,3000));

  // parseCSV
  const csv="Data;Valor;Descrição\n05/07/2026;-89,90;NETFLIX\n01/07/2026;3.000,00;SALARIO";
  const pc=parseCSVextrato(csv);
  t("CSV ignora cabeçalho, 2 linhas", pc.length===2);
  t("CSV classifica saída", (pc.find(x=>x.descricao==="NETFLIX")||{}).tipo==="saida");
  t("CSV classifica entrada", (pc.find(x=>x.descricao==="SALARIO")||{}).tipo==="entrada");

  // motor de regras
  state.regras=[{contem:"netflix",categoria:"Assinaturas"}];
  t("regra casa por substring", aplicarRegras("Compra NETFLIX.COM")==="Assinaturas");
  t("regra sem match = null", aplicarRegras("Padaria do Zé")===null);
  state=migrate(JSON.parse(bkp));

  // migrate: sanitização + novos campos + idempotência
  const s2=migrate({version:99,
    categorias:[{nome:"Lazer",cor:"nope",essencial:true}],
    lancamentos:[{tipo:"saida",valor:10,categoria:"Inexistente",descricao:"a\nb",fitid:"F1"}]});
  t("migrate garante Outros", s2.categorias.some(c=>c.nome==="Outros"));
  t("migrate cor inválida → hex", /^#[0-9a-fA-F]{6}$/.test(s2.categorias[0].cor));
  t("migrate categoria inexistente → Outros", s2.lancamentos[0].categoria==="Outros");
  t("migrate preserva fitid", s2.lancamentos[0].fitid==="F1");
  t("migrate tira quebra de linha", !s2.lancamentos[0].descricao.includes("\n"));
  t("migrate seta versão atual", s2.version===STATE_VERSION);
  t("migrate idempotente", JSON.stringify(migrate(s2))===JSON.stringify(s2));

  // FGC: agrupa por emissor, ignora Tesouro, sinaliza excedente
  state=migrate({areas:[{id:"a1",nome:"A",ativos:[
    {id:"x1",tipo:"CDB",valor:200000,taxa:0,emissor:"Banco Z",data:iso(today())},
    {id:"x2",tipo:"CDB",valor:100000,taxa:0,emissor:"Banco Z",data:iso(today())},
    {id:"x3",tipo:"Tesouro Selic",valor:500000,taxa:0,data:iso(today())}
  ]}]});
  const fg=fgcExposicao();
  t("FGC agrupa por emissor", fg.lista.length===1&&fg.lista[0].emissor==="Banco Z");
  t("FGC soma R$300k no emissor", near(fg.lista[0].total,300000,1));
  t("FGC sinaliza excedente >250k", fg.excedentes.length===1);
  t("FGC ignora Tesouro", near(fg.totalFGC,300000,1));
  state=migrate(JSON.parse(bkp));

  // juros compostos / simulador (item 33): 1000 a ~12,6825% a.a. (=1%/mês) por 12 meses ⇒ 1126,83; sem aporte
  const sim1=simular(12.6825,false,1000,0,12);
  t("simular juro composto 12m", near(sim1.bruto,1126.83,0.5));
  t("simular sem aporte: aplicado=vi", near(sim1.aplicado,1000));
  t("simular isento não cobra IR", simular(10,true,1000,0,12).ir===0);
  t("simular cobra IR quando não isento", simular(10,false,1000,0,12).ir>0);

  // arredondamento de parcelas: soma exata, resíduo na última
  const pz=splitParcelas(100,3);
  t("splitParcelas 3x soma 100", near(pz.reduce((s,x)=>s+x,0),100));
  t("splitParcelas 3x = 33.33/33.33/33.34", pz.length===3 && near(pz[0],33.33) && near(pz[2],33.34));

  // dedup de import: 2 saídas idênticas no mesmo dia NÃO colapsam
  const csvDup="Data;Valor;Descrição\n05/07/2026;-50,00;PIX JOAO\n05/07/2026;-50,00;PIX JOAO";
  const pcd=parseCSVextrato(csvDup);
  t("CSV mantém 2 repetições idênticas", pcd.length===2);
  t("CSV dá fitids distintos p/ repetições", pcd.length===2 && pcd[0].fitid!==pcd[1].fitid);
  // OFX com valor "1.234,56" não é truncado p/ 1,23
  const ofx2="<OFX><STMTTRN><DTPOSTED>20260705<TRNAMT>1.234,56<FITID>Z9<MEMO>DEP</STMTTRN></OFX>";
  t("OFX valor 1.234,56 → 1234.56", near((parseOFX(ofx2)[0]||{}).valor,1234.56));
  // número longo (conta/FITID) não vira data
  t("isoDeData rejeita 99999999", isoDeData("99999999")===null);
  t("isoDeData rejeita mês inválido", isoDeData("20261399")===null);

  // aba Mercado: renderiza sem erro mesmo sem nenhum dado ainda buscado (estado inicial)
  const mercadoBkp=mercado;
  mercado={ts:null,cripto:[],acoes:[],erro:false,carregando:false};
  t("viewMercado sem dados ainda mostra vazio, não quebra", typeof viewMercado()==="string" && viewMercado().includes("Sem dados ainda"));
  mercado={ts:new Date().toISOString(),erro:false,carregando:false,
    cripto:[{simbolo:"BTC",nome:"Bitcoin",preco:340000,var24h:2.4}],
    acoes:[{ticker:"PETR4",nome:"Petrobras",preco:38.2,var24h:-1.1}]};
  const vm=viewMercado();
  t("viewMercado lista cripto e ação buscadas", vm.includes("Bitcoin") && vm.includes("PETR4"));
  t("viewMercado marca queda com classe neg", vm.includes('delta pv num neg'));
  t("viewMercado marca alta sem classe neg", /delta pv num">\+2[,.]4%/.test(vm));
  mercado=mercadoBkp;

  // criptografia: round-trip AES-256-GCM + PBKDF2 (assíncrono e isolado — não toca o estado global; loga à parte)
  if(criptoDisponivel()) (async()=>{
    try{
      const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
      const k=await derivarChave("senha-teste",salt,1000);
      const ct=await crypto.subtle.encrypt({name:"AES-GCM",iv},k,new TextEncoder().encode(JSON.stringify({ok:42})));
      const back=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv},k,ct)));
      const okc=back&&back.ok===42;
      console.log("%c"+(okc?"✓":"✗")+" cripto round-trip (AES-256-GCM + PBKDF2)","color:"+(okc?"#12A150":"#c0392b")+";font-weight:bold");
    }catch(e){ console.log("%c✗ cripto round-trip (erro)","color:#c0392b",e); }
  })();

  // claro/escuro: alterna e restaura o atributo + a chave salva (teste não deve deixar residuo)
  {
    const attrAntes=document.documentElement.getAttribute("data-theme");
    const salvoAntes=localStorage.getItem(TEMA_MODO_KEY);
    alternarModoTema();
    const trocou=document.documentElement.getAttribute("data-theme")!==attrAntes;
    alternarModoTema();
    const voltou=document.documentElement.getAttribute("data-theme")===attrAntes;
    t("tema: alternarModoTema troca e volta", trocou && voltou);
    if(salvoAntes===null) localStorage.removeItem(TEMA_MODO_KEY); else localStorage.setItem(TEMA_MODO_KEY, salvoAntes);
  }

  // diálogo customizado (substitui confirm()/prompt() nativos): round-trip via DOM real.
  // abrirDialog() renderiza de forma síncrona (o innerHTML é escrito dentro do executor da
  // Promise, antes dela retornar), então o clique/Escape simulado não precisa esperar nada.
  (async()=>{
    try{
      const okConfirm=confirmDialog("teste");
      $('#dialogModal [data-dlg="ok"]').click();
      const r1=await okConfirm;
      const cancelConfirm=confirmDialog("teste");
      $('#dialogModal [data-dlg="cancel"]').click();
      const r2=await cancelConfirm;
      const okPrompt=promptDialog("teste",{placeholder:"x"});
      $("#dialogInp").value="valor-teste";
      $('#dialogModal [data-dlg="ok"]').click();
      const r3=await okPrompt;
      const cancelPrompt=promptDialog("teste");
      document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}));
      const r4=await cancelPrompt;
      const okc = r1===true && r2===false && r3==="valor-teste" && r4===null && $("#dialogModal").style.display==="none";
      console.log("%c"+(okc?"✓":"✗")+" diálogo custom: confirm ok/cancel, prompt valor/Escape ("+JSON.stringify({r1,r2,r3,r4})+")","color:"+(okc?"#12A150":"#c0392b")+";font-weight:bold");
    }catch(e){ console.log("%c✗ diálogo custom (erro)","color:#c0392b",e); }
  })();

  console.log("%cCarteira — testes: "+pass+" ok, "+fail+" falhas",
    "color:"+(fail?"#c0392b":"#12A150")+";font-weight:bold;font-size:13px");
  if(results.length) console.log(results.join("\n"));
  return {pass,fail};
}
if(/[?&]test\b/.test(location.search)) setTimeout(runTests,300);

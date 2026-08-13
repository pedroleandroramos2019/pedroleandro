/* Estado: shape do documento, defaults e migrate() — toda entrada externa passa por aqui. */
"use strict";
/* ---------- estado ---------- */
function defaultState(){
  return {
    version:STATE_VERSION,
    dono:"",           // nome de quem usa a carteira (aparece discreto no topo); vem da tela de entrada, editável no hero
    tema:"roxo",       // tema de cor escolhido — aplicado em runtime por applyTheme()
    reserva:{ nome:"Reserva de emergência", meta:20000, aportes:[] },
    areas:[],          // começa sem metas de exemplo — o usuário cria os próprios objetivos na aba Investimentos
    lancamentos:[],
    snapshots:[],     // [{mes:"2026-07", total: 12345.67}] — histórico de patrimônio, atualizado a cada save()
    orcamentos:{},     // {categoria: limiteMensal}
    recorrentes:[],    // [{id,tipo,valor,categoria,descricao,dia}] — modelos de lançamento recorrente
    categorias:[       // totalmente editável pelo usuário; "Outros" é o fallback e não pode ser removido/renomeado
      {nome:"Faculdade",cor:PALETA_AURORA[0],essencial:true},
      {nome:"Alimentação",cor:PALETA_AURORA[1],essencial:true},
      {nome:"Transporte",cor:PALETA_AURORA[2],essencial:true},
      {nome:"Saúde",cor:PALETA_AURORA[3],essencial:true},
      {nome:"Assinaturas",cor:PALETA_AURORA[4],essencial:false},
      {nome:"Outros",cor:"#8a90a0",essencial:false},
    ],
    regras:[],         // [{contem, categoria}] — categorização automática de extratos importados (motor de regras)
    criptos:[],        // [{id,simbolo,coinId,qtd,precoCompra,data,precoAtual,atualizadoEm}] — cotação ao vivo via CoinGecko
    riscos:[]          // [{id,ticker,tipo,qtd,precoCompra,data,precoAtual,atualizadoEm}] — ações/FIIs, cotação ao vivo via brapi.dev
  };
}
const cleanDate=(d,fb)=>ISO_RE.test(String(d||""))?String(d).slice(0,10):fb;
const cleanId=v=>/^[a-z0-9_-]{1,40}$/i.test(String(v||""))?String(v):uid();
const cleanStr=(v,max=120)=>String(v??"").replace(/[\r\n\t\x00-\x1F\x7F]+/g," ").trim().slice(0,max);
const MES_RE=/^\d{4}-\d{2}$/;
/* ---------- criptomoedas: lista curada (cobre as mais líquidas) — símbolo → id CoinGecko ---------- */
const CRIPTO_MOEDAS = [
  {s:"BTC",n:"Bitcoin",id:"bitcoin"}, {s:"ETH",n:"Ethereum",id:"ethereum"},
  {s:"BNB",n:"BNB",id:"binancecoin"}, {s:"SOL",n:"Solana",id:"solana"},
  {s:"XRP",n:"XRP",id:"ripple"}, {s:"ADA",n:"Cardano",id:"cardano"},
  {s:"DOGE",n:"Dogecoin",id:"dogecoin"}, {s:"TRX",n:"TRON",id:"tron"},
  {s:"TON",n:"Toncoin",id:"the-open-network"}, {s:"DOT",n:"Polkadot",id:"polkadot"},
  {s:"MATIC",n:"Polygon",id:"matic-network"}, {s:"LTC",n:"Litecoin",id:"litecoin"},
  {s:"AVAX",n:"Avalanche",id:"avalanche-2"}, {s:"LINK",n:"Chainlink",id:"chainlink"},
  {s:"SHIB",n:"Shiba Inu",id:"shiba-inu"}, {s:"XLM",n:"Stellar",id:"stellar"},
  {s:"USDT",n:"Tether",id:"tether"}, {s:"USDC",n:"USD Coin",id:"usd-coin"},
];
const CRIPTO_POR_SIMBOLO = Object.fromEntries(CRIPTO_MOEDAS.map(c=>[c.s,c]));
const CRIPTO_POR_ID = Object.fromEntries(CRIPTO_MOEDAS.map(c=>[c.id,c]));
const TIPO_RISCO = ["Ação","FII","ETF","BDR","Fundo multimercado","Outro"];
const STATE_VERSION = 5;
function migrate(s){
  const d=defaultState(); s=(s&&typeof s==="object")?s:{};
  const fromVersion = Number.isFinite(s.version) ? s.version : 0;   // 0 = state anterior a qualquer versão versionada
  const out=defaultState();
  out.dono=cleanStr(s.dono,40);
  out.tema=THEMES[s.tema]?s.tema:"roxo";
  const rIn=(s.reserva&&typeof s.reserva==="object")?s.reserva:{};
  out.reserva.nome=cleanStr(rIn.nome||out.reserva.nome,60);
  out.reserva.meta=num(rIn.meta??out.reserva.meta);
  out.reserva.aportes=Array.isArray(rIn.aportes)? rIn.aportes.map(a=>({
    id:cleanId(a&&a.id), data:cleanDate(a&&a.data,iso(today())), valor:num(a&&a.valor),
    nome:cleanStr(a&&a.nome,60) })) : [];
  // áreas (metas de investimento): totalmente dinâmicas — o usuário pode criar/renomear/excluir livremente.
  // Áreas com id batendo em uma das 4 originais preservam nome/cor padrão quando o dado salvo estiver ausente/inválido.
  const areasIn=(Array.isArray(s.areas)&&s.areas.length)?s.areas:d.areas;
  out.areas=[];
  areasIn.forEach(cur=>{
    if(!cur||typeof cur!=="object") return;
    const defMatch=d.areas.find(x=>x.id===cur.id);
    const corValida=/^(#[0-9a-fA-F]{6}|var\(--[\w-]+\))$/.test(String(cur.cor||""));
    out.areas.push({
      id:cleanId(cur.id), nome:cleanStr(cur.nome,40)||(defMatch?defMatch.nome:"Meta"),
      cor: corValida?cur.cor:(defMatch?defMatch.cor:proxCorArea(out.areas.map(a=>a.cor))),
      meta:Math.max(0,num(cur.meta??(defMatch?defMatch.meta:0))),
      data:cleanDate(cur.data,defMatch?defMatch.data:iso(addMonths(today(),12))),
      ativos:Array.isArray(cur.ativos)? cur.ativos.map(x=>({
        id:cleanId(x&&x.id), tipo:ATIVOS.includes(x&&x.tipo)?x.tipo:cleanStr(x&&x.tipo,30)||"CDB",
        nome:cleanStr(x&&x.nome,40), valor:Math.max(0,num(x&&x.valor)),
        taxa:Math.max(0,num(x&&x.taxa)),           /* % a.a. efetiva ≥0; v1 não tinha → 0 (espelha a trava da UI) */
        emissor:cleanStr(x&&x.emissor,40),         /* banco/instituição emissora — usado no cálculo de exposição ao FGC */
        data:cleanDate(x&&x.data,iso(today())) })) : []
    });
  });
  if(!out.areas.length) out.areas=d.areas.map(a=>({...a,ativos:[]}));
  // categorias: totalmente dinâmicas; "Outros" é sempre garantida (fallback usado em todo o app)
  out.categorias=(Array.isArray(s.categorias)&&s.categorias.length? s.categorias : d.categorias)
    .filter(c=>c&&typeof c==="object")
    .map(c=>({ nome:cleanStr(c.nome,30), cor:/^#[0-9a-fA-F]{6}$/.test(String(c.cor||""))?c.cor:"#8a90a0", essencial:!!c.essencial }))
    .filter(c=>c.nome);
  { const vistos=new Set(); out.categorias=out.categorias.filter(c=>vistos.has(c.nome)?false:(vistos.add(c.nome),true)); }
  if(!out.categorias.some(c=>c.nome==="Outros")) out.categorias.push({nome:"Outros",cor:"#8a90a0",essencial:false});
  const catList=out.categorias.map(c=>c.nome);
  out.lancamentos=Array.isArray(s.lancamentos)? s.lancamentos.map(l=>{
    const tipo=(l&&l.tipo)==="entrada"?"entrada":"saida";
    return { id:cleanId(l&&l.id), tipo, data:cleanDate(l&&l.data,iso(today())), valor:num(l&&l.valor),
      categoria:tipo==="saida"?(catList.includes(l&&l.categoria)?l.categoria:"Outros"):null,
      descricao:cleanStr(l&&l.descricao,200),
      fitid:(l&&l.fitid)?cleanStr(l.fitid,64):null,          /* id único da transação no extrato do banco (dedup de import) */
      origemRecorrente:(l&&l.origemRecorrente)?cleanId(l.origemRecorrente):null };
  }) : [];
  out.snapshots=Array.isArray(s.snapshots)? s.snapshots
    .filter(x=>x&&MES_RE.test(String(x.mes||"")))
    .map(x=>({mes:String(x.mes), total:num(x.total)})) : [];
  out.orcamentos={};
  catList.forEach(c=>{ out.orcamentos[c]=Math.max(0, num(s.orcamentos&&s.orcamentos[c])); });
  out.recorrentes=Array.isArray(s.recorrentes)? s.recorrentes.map(r=>({
    id:cleanId(r&&r.id), tipo:(r&&r.tipo)==="entrada"?"entrada":"saida", valor:num(r&&r.valor),
    categoria:catList.includes(r&&r.categoria)?r.categoria:"Outros",
    descricao:cleanStr(r&&r.descricao,200),
    dia:Math.min(28,Math.max(1,Math.round(num(r&&r.dia))||1)) })) : [];
  // regras de categorização automática de extratos importados (v4)
  out.regras=Array.isArray(s.regras)? s.regras.map(r=>({
    contem:cleanStr(r&&r.contem,60).toLowerCase(),
    categoria:catList.includes(r&&r.categoria)?r.categoria:"Outros" })).filter(r=>r.contem) : [];
  { const vistos=new Set(); out.regras=out.regras.filter(r=>vistos.has(r.contem)?false:(vistos.add(r.contem),true)); }
  // criptomoedas: cotação atual é sempre recalculada via API — nunca confiar num valor salvo suspeito
  out.criptos=Array.isArray(s.criptos)? s.criptos.map(x=>{
    const simb=(x&&x.simbolo||"").toUpperCase();
    const moeda=CRIPTO_POR_SIMBOLO[simb];
    return { id:cleanId(x&&x.id), simbolo:moeda?moeda.s:"BTC", coinId:moeda?moeda.id:"bitcoin",
      qtd:Math.max(0,num(x&&x.qtd)), precoCompra:Math.max(0,num(x&&x.precoCompra)),
      data:cleanDate(x&&x.data,iso(today())),
      precoAtual:Math.max(0,num(x&&x.precoAtual))||null, atualizadoEm:(x&&x.atualizadoEm)||null };
  }).filter(x=>x.qtd>0) : [];
  // ações/FIIs/ETFs de risco: ticker livre (B3 tem milhares); cotação também é sempre buscada ao vivo
  out.riscos=Array.isArray(s.riscos)? s.riscos.map(x=>({
    id:cleanId(x&&x.id), ticker:cleanStr(x&&x.ticker,12).toUpperCase(),
    tipo:TIPO_RISCO.includes(x&&x.tipo)?x.tipo:"Ação",
    qtd:Math.max(0,num(x&&x.qtd)), precoCompra:Math.max(0,num(x&&x.precoCompra)),
    data:cleanDate(x&&x.data,iso(today())),
    precoAtual:Math.max(0,num(x&&x.precoAtual))||null, atualizadoEm:(x&&x.atualizadoEm)||null
  })).filter(x=>x.ticker&&x.qtd>0) : [];
  // NOTA (item 10): migrate() hoje é puramente DEFENSIVO/sanitizador — NÃO há ramificação real por versão ainda.
  // Funciona porque toda mudança de schema até aqui foi aditiva/tolerante (taxa v1→v2, nome do aporte/ativo v2→v3,
  // emissor/fitid/regras v3→v4, criptos/riscos v4→v5). Uma mudança QUEBRANTE no futuro (renomear/remover campo,
  // trocar tipo) precisa de um branch explícito aqui, usando `fromVersion` p/ transformar o dado antigo ANTES de sanitizar:
  //   if(fromVersion < 6){ /* ex.: converter campos da v5 p/ o formato v6 */ }
  out.version = STATE_VERSION;
  return out;
}

let state = defaultState();
let ui = { tab:"reserva", mes:curMonth(), fTipo:"todos", fCat:"todas", busca:"", buscaR:"", buscaI:"", fluxoView:"cat",
           rvView:"cripto",                 /* aba "Renda variável": sub-visão cripto|risco (item 20) */
           privado:false, formAberto:{},
           /* parâmetros do simulador (efêmeros — não persistem); null = usar taxa ao vivo do BCB */
           sim:{ tipo:"Tesouro Selic", vi:1000, pm:100, prazo:2, unidade:"anos",
                 taxaSelic:null, taxaPre:null, ipca:null, taxaReal:6, pctCDI:100, pctLCI:90, pctFundo:100, adm:0.3 } };
let fileHandle=null, saveTimer=null;


/* Configuração e cotações: constantes do app, taxas BCB, preços cripto (CoinGecko) e ações/FIIs (brapi). */
/* ============================================================
   Carteira — app local de patrimônio pessoal.
   Salvamento em JSON (File System Access) + localStorage.
   Sem servidor, sem dependências. Abra em Chrome/Edge.
============================================================ */
"use strict";

/* aplica claro/escuro antes de qualquer outra coisa (1ª linha executada) — evita flash de tela clara
   se o usuário já escolheu escuro; CSP bloqueia script inline no <head>, então o mais cedo possível
   é aqui, no topo do 1º <script src> do body. */
const TEMA_MODO_KEY="carteira_aurora_modo";
(function(){
  try{
    const salvo=localStorage.getItem(TEMA_MODO_KEY);
    const sistemaEscuro=window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.setAttribute("data-theme", salvo || (sistemaEscuro?"dark":"light"));
  }catch(e){}
})();

const LS_KEY = "carteira_aurora_v1";
const PV_KEY = "carteira_aurora_priv";
const ATIVOS = ["Tesouro Selic","Tesouro IPCA+","CDB","LCI/LCA","Poupança","Fundos DI/RF"];
const EPS_CENTAVOS = 0.005;        // abaixo disso, tratar rendimento/imposto como zero na exibição
const TAXA_ALERTA_LIMIAR = 40;     // % a.a. acima do qual avisamos "confira essa taxa" (provável erro de digitação)
const RITMO_DIA_MIN = 3;           // dia mínimo do mês para projetar ritmo de gasto (antes disso é cedo demais)
const RITMO_FOLGA_PCT = 1.05;      // 5% de folga antes de avisar estouro projetado de orçamento
// taxas-placeholder (% a.a. efetiva) — fallback até a 1ª busca no Banco Central; sempre editáveis
const TAXA_SUGERIDA = {"Tesouro Selic":13.5,"Tesouro IPCA+":11.5,"CDB":13.5,"LCI/LCA":12,"Poupança":7.5,"Fundos DI/RF":12.5};

/* ---------- fetch com timeout + retry/backoff: todas as buscas de cotação passam por aqui ----------
   Sem isso, uma API lenta (comum no free tier do brapi.dev) deixa a UI esperando indefinidamente sem
   feedback; com retry, uma falha isolada de rede não vira erro visível ao usuário. */
async function fetchJSON(url, {timeout=8000, tentativas=2}={}){
  let erro;
  for(let i=0;i<=tentativas;i++){
    const ctrl=new AbortController();
    const t=setTimeout(()=>ctrl.abort(), timeout);
    try{
      const r=await fetch(url,{signal:ctrl.signal});
      clearTimeout(t);
      if(!r.ok) throw new Error("http "+r.status);
      return await r.json();
    }catch(e){
      clearTimeout(t);
      erro = e.name==="AbortError" ? new Error("tempo esgotado") : e;
      if(i<tentativas) await new Promise(res=>setTimeout(res, 400*Math.pow(2,i)));
    }
  }
  throw erro;
}

/* ---------- taxas ao vivo (Banco Central — API SGS, dados públicos) ----------
   Só ajusta a SUGESTÃO para novos ativos; taxas de ativos já cadastrados nunca mudam sozinhas. */
const TAXAS_CACHE_KEY="carteira_aurora_taxas_bcb";
let taxasBCB={ts:null, selic:null, cdi:null, ipca12:null, erro:false};
function aplicarTaxas(t){
  if(t.selic!=null){
    TAXA_SUGERIDA["Tesouro Selic"]=t.selic;
    TAXA_SUGERIDA["Poupança"]= t.selic<=8.5 ? +(t.selic*0.7).toFixed(2) : +((Math.pow(1.005,12)-1)*100).toFixed(2);
  }
  if(t.cdi!=null){
    TAXA_SUGERIDA["CDB"]=t.cdi;
    TAXA_SUGERIDA["Fundos DI/RF"]=t.cdi;
    TAXA_SUGERIDA["LCI/LCA"]=+(t.cdi*0.9).toFixed(2);
  }
  if(t.ipca12!=null){
    TAXA_SUGERIDA["Tesouro IPCA+"]=+(t.ipca12+6).toFixed(2);   /* IPCA 12m + spread médio histórico — aproximado */
  }
}
async function fetchSerieBCB(codigo){
  const j=await fetchJSON(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados/ultimos/1?formato=json`);
  const v=j&&j[0]&&num(j[0].valor);
  if(!isFinite(v)||v<=0) throw new Error("dado inválido");
  return v;
}
function atualizarBadgeTaxas(){
  const el=document.getElementById("taxasSub"); if(!el) return;
  if(!taxasBCB.ts){ el.textContent=taxasBCB.erro?"falhou — usando padrão":"nunca atualizado"; return; }
  const d=new Date(taxasBCB.ts);
  el.textContent=`Selic ${fmtPct(taxasBCB.selic)}% · ${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}`;
}
async function atualizarTaxasBCB(manual){
  try{
    const [selic,cdi,ipca12]=await Promise.all([
      fetchSerieBCB(1178).catch(()=>fetchSerieBCB(432)),   // Selic acumulada anualizada; cai para a meta do Copom se indisponível
      fetchSerieBCB(4389),                                  // CDI acumulado anualizado
      fetchSerieBCB(13522),                                 // IPCA acumulado 12 meses
    ]);
    taxasBCB={ts:new Date().toISOString(),selic,cdi,ipca12,erro:false};
    aplicarTaxas(taxasBCB);
    try{ localStorage.setItem(TAXAS_CACHE_KEY, JSON.stringify(taxasBCB)); }catch(e){}
    atualizarBadgeTaxas(); render();
    if(manual) toast("Taxas atualizadas com dados do Banco Central.","ok");
  }catch(e){
    taxasBCB.erro=true; atualizarBadgeTaxas();
    if(manual) toast("Não consegui buscar as taxas agora — verifique sua conexão.","err");
  }
}
function carregarTaxasCache(){
  try{
    const raw=localStorage.getItem(TAXAS_CACHE_KEY);
    if(raw){ const c=JSON.parse(raw); if(c&&typeof c==="object"){ taxasBCB={...taxasBCB,...c}; aplicarTaxas(taxasBCB); } }
  }catch(e){}
}

/* ---------- cotações ao vivo: cripto (CoinGecko) e ações/FIIs (brapi.dev) ----------
   Ambas são APIs públicas gratuitas, sem chave. Se a busca falhar (rede/limite de taxa), os preços
   ficam no último valor conhecido — nunca trava a tela nem apaga dado do usuário. */
let cotacoesStatus={cripto:{ts:null,erro:false,carregando:false}, risco:{ts:null,erro:false,carregando:false}};
async function atualizarCotacoesCripto(manual){
  const ids=[...new Set(state.criptos.map(c=>c.coinId))];
  if(!ids.length){ if(manual) toast("Adicione uma moeda para buscar a cotação.","err"); return; }
  cotacoesStatus.cripto.carregando=true;
  render();
  try{
    const j=await fetchJSON(`https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(",")}&vs_currencies=brl`);
    const agora=new Date().toISOString();
    let n=0;
    state.criptos.forEach(c=>{
      const p=j[c.coinId]&&j[c.coinId].brl;
      if(isFinite(p)&&p>0){ c.precoAtual=p; c.atualizadoEm=agora; n++; }
    });
    cotacoesStatus.cripto={ts:agora,erro:n===0,carregando:false};
    save(); render();
    if(manual) toast(n?`Cotação de ${n} moeda(s) atualizada.`:"Não consegui obter cotação agora.", n?"ok":"err");
  }catch(e){
    cotacoesStatus.cripto={ts:cotacoesStatus.cripto.ts,erro:true,carregando:false};
    render();
    if(manual) toast("Não consegui buscar cotações agora — verifique sua conexão.","err");
  }
}
async function atualizarCotacoesRisco(manual){
  const tickers=[...new Set(state.riscos.map(r=>r.ticker))];
  if(!tickers.length){ if(manual) toast("Adicione um ativo para buscar a cotação.","err"); return; }
  cotacoesStatus.risco.carregando=true;
  render();
  try{
    const j=await fetchJSON(`https://brapi.dev/api/quote/${tickers.join(",")}`);
    const porTicker={};
    (j.results||[]).forEach(x=>{ if(isFinite(x.regularMarketPrice)&&x.regularMarketPrice>0) porTicker[x.symbol]=x.regularMarketPrice; });
    const agora=new Date().toISOString();
    let n=0;
    state.riscos.forEach(x=>{
      const p=porTicker[x.ticker];
      if(p){ x.precoAtual=p; x.atualizadoEm=agora; n++; }
    });
    cotacoesStatus.risco={ts:agora,erro:n===0,carregando:false};
    save(); render();
    if(manual) toast(n?`Cotação de ${n} ativo(s) atualizada.`:"Não consegui obter cotação agora — atualize o preço manualmente.", n?"ok":"err");
  }catch(e){
    cotacoesStatus.risco={ts:cotacoesStatus.risco.ts,erro:true,carregando:false};
    render();
    if(manual) toast("Não consegui buscar cotações agora — atualize o preço manualmente.","err");
  }
}
/* ---------- Mercado: vitrine do que está em alta agora (não são posições do usuário) ----------
   Cripto: top 12 por valor de mercado via CoinGecko — dinâmico, não precisa de lista curada.
   Ações/FIIs: lista curada de tickers líquidos da B3 via brapi.dev — mesmo motivo da lista de cripto
   do cadastro (a B3 tem milhares de tickers, não dá pra enumerar); aqui é só vitrine, sem afetar o
   portfólio do usuário nem as próprias posições dele. */
const MERCADO_CACHE_KEY="carteira_aurora_mercado_cache";
const MERCADO_TICKERS=["PETR4","VALE3","ITUB4","BBDC4","ABEV3","WEGE3","B3SA3","BOVA11","MGLU3","HGLG11"];
let mercado={ts:null, cripto:[], acoes:[], erro:false, carregando:false};
function carregarMercadoCache(){
  try{
    const raw=localStorage.getItem(MERCADO_CACHE_KEY);
    if(raw){ const c=JSON.parse(raw); if(c&&typeof c==="object") mercado={...mercado,...c,carregando:false}; }
  }catch(e){}
}
function mercadoDesatualizado(){
  return !mercado.ts || (Date.now()-new Date(mercado.ts).getTime())>24*60*60*1000;   // 1 dia
}
async function atualizarMercado(manual){
  mercado.carregando=true; render();
  try{
    const [cg,br]=await Promise.all([
      fetchJSON(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=brl&order=market_cap_desc&per_page=12&page=1&price_change_percentage=24h`),
      fetchJSON(`https://brapi.dev/api/quote/${MERCADO_TICKERS.join(",")}`),
    ]);
    const cripto=(Array.isArray(cg)?cg:[]).map(c=>({
      simbolo:String(c.symbol||"").toUpperCase(), nome:c.name||c.symbol,
      preco:num(c.current_price), var24h:num(c.price_change_percentage_24h),
    })).filter(c=>c.preco>0);
    const acoes=(br&&Array.isArray(br.results)?br.results:[]).map(x=>({
      ticker:x.symbol, nome:x.longName||x.shortName||x.symbol,
      preco:num(x.regularMarketPrice), var24h:num(x.regularMarketChangePercent),
    })).filter(a=>a.preco>0);
    mercado={ts:new Date().toISOString(), cripto, acoes, erro:(!cripto.length&&!acoes.length), carregando:false};
    try{ localStorage.setItem(MERCADO_CACHE_KEY, JSON.stringify(mercado)); }catch(e){}
    render();
    if(manual) toast(mercado.erro?"Não consegui buscar dados de mercado agora.":"Mercado atualizado.", mercado.erro?"err":"ok");
  }catch(e){
    mercado={...mercado, carregando:false, erro:true};
    render();
    if(manual) toast("Não consegui buscar dados de mercado agora — verifique sua conexão.","err");
  }
}
function tempoDesde(iso){
  if(!iso) return "nunca atualizado";
  const min=Math.round((Date.now()-new Date(iso).getTime())/60000);
  if(min<1) return "agora mesmo";
  if(min<60) return `há ${min} min`;
  const h=Math.round(min/60);
  if(h<24) return `há ${h}h`;
  return `há ${Math.round(h/24)}d`;
}

/* ---------- cálculo de posições marcadas a mercado (cripto/risco): sem juros compostos,
   valor atual = quantidade × cotação (última conhecida, cai para o preço de compra se nunca buscada) ---------- */
function posMercadoCalc(x){
  const preco=x.precoAtual||x.precoCompra;
  const aplicado=x.qtd*x.precoCompra;
  const atual=x.qtd*preco;
  return {aplicado,atual,rend:atual-aplicado,temCotacao:!!x.precoAtual};
}
/* agregador genérico de posições marcadas a mercado — cripto e risco só diferem na lista de origem (item 9) */
function agregarMercado(lista){
  const pos=lista.map(x=>({x,...posMercadoCalc(x)}));
  const atual=pos.reduce((s,p)=>s+p.atual,0), aplicado=pos.reduce((s,p)=>s+p.aplicado,0);
  const rend=atual-aplicado, rendPct=aplicado>0?rend/aplicado*100:0;
  return {pos,atual,aplicado,rend,rendPct};
}
function criptoCalc(){ return agregarMercado(state.criptos); }
function riscoCalc(){ return agregarMercado(state.riscos); }
const SIGLA = {"Tesouro Selic":"TS","Tesouro IPCA+":"IP+","CDB":"CDB","LCI/LCA":"LCI","Poupança":"POU","Fundos DI/RF":"FDI"};
/* paleta monocromática — cada "cor" é um tom de cinza/preto (nada de arco-íris), na linha do redesign minimalista */
/* Paleta categórica do Aurora (objetivos, tipos de ativo, categorias de gasto).
   A versão anterior era uma escala de cinza: no tema escuro os tons baixos (#242429) sumiam
   contra a superfície (#1B1530). Estas cores são de luminância média e saturadas, então mantêm
   contraste tanto sobre branco quanto sobre o grafite-violeta do modo escuro.
   A 1ª é o acento da marca — o gráfico "abre" na cor da identidade. */
const PALETA_AURORA=["#7C4DFF","#00B8D9","#F5A524","#12A150","#F31260","#B15CFF","#0072F5","#C4841D"];
const TIPO_COR={"Tesouro Selic":PALETA_AURORA[0],"Tesouro IPCA+":PALETA_AURORA[1],"CDB":PALETA_AURORA[2],"LCI/LCA":PALETA_AURORA[3],"Poupança":PALETA_AURORA[4],"Fundos DI/RF":PALETA_AURORA[5]};
/* ---------- categorias de despesa: totalmente editáveis pelo usuário (nome/cor/essencial) ----------
   "Outros" é a categoria de fallback e não pode ser renomeada nem removida. */
const CAT_PALETA=PALETA_AURORA;
function catNomes(){ return state.categorias.map(c=>c.nome); }
function catCor(nome){ const c=state.categorias.find(c=>c.nome===nome); return c?c.cor:"#8a90a0"; }
function catEssencial(nome){ const c=state.categorias.find(c=>c.nome===nome); return c?!!c.essencial:false; }
function catExiste(nome){ return state.categorias.some(c=>c.nome===nome); }
function proxCor(existentes){ const usadas=new Set(existentes); return CAT_PALETA.find(c=>!usadas.has(c))||CAT_PALETA[existentes.length%CAT_PALETA.length]; }

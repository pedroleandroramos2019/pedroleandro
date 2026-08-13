/* Utilitários e cálculo: temas, ícones, datas/moeda, matemática de juros e progresso por área. */
"use strict";
/* ---------- metas de investimento (áreas): idem, totalmente editáveis ---------- */
const AREA_PALETA=PALETA_AURORA;
function proxCorArea(existentes){ const usadas=new Set(existentes); return AREA_PALETA.find(c=>!usadas.has(c))||AREA_PALETA[existentes.length%AREA_PALETA.length]; }

/* ---------- temas de cor (aplicados em runtime; a paleta base do app é neutra + 1 acento) ----------
   Cada tema troca só o "acento" (var(--accent*)); o resto da UI é cinza/branco e não muda. */
const THEMES = {
  azul:    {accent:"#2563EB",strong:"#1D4ED8",soft:"#E8EFFE",hero:"#7EA8FF",rgb:"37,99,235",  border:"#CBDBFB",nome:"Azul"},
  verde:   {accent:"#12A150",strong:"#0E8A44",soft:"#E9F6EF",hero:"#5FE39A",rgb:"18,161,80",  border:"#D6EEE0",nome:"Verde"},
  rosa:    {accent:"#D6336C",strong:"#B02359",soft:"#FBEAF0",hero:"#FF8FB3",rgb:"214,51,108", border:"#F5CFDD",nome:"Rosa"},
  roxo:    {accent:"#7C4DFF",strong:"#6837E0",soft:"#EFE9FF",hero:"#B79CFF",rgb:"124,77,255", border:"#DDD0FF",nome:"Roxo"},
  laranja: {accent:"#E8590C",strong:"#C74A08",soft:"#FDECE0",hero:"#FFA36B",rgb:"232,89,12",  border:"#F8D6BF",nome:"Laranja"},
  turquesa:{accent:"#0CA6A6",strong:"#0A8A8A",soft:"#E3F6F6",hero:"#5FE0DF",rgb:"12,166,166", border:"#C4EBEB",nome:"Turquesa"},
  grafite: {accent:"#52525B",strong:"#3F3F46",soft:"#EDEDEF",hero:"#A1A1AA",rgb:"82,82,91",   border:"#DEDEE1",nome:"Grafite"},
};
const TEMA_PADRAO = "roxo";
function applyTheme(id){
  const t = THEMES[id] || THEMES[TEMA_PADRAO], r = document.documentElement.style;
  r.setProperty("--accent",t.accent); r.setProperty("--accent-strong",t.strong);
  r.setProperty("--accent-soft",t.soft); r.setProperty("--accent-hero",t.hero);
  r.setProperty("--accent-rgb",t.rgb); r.setProperty("--accent-border",t.border);
}
/* ---------- toque nativo: vibração curta em ações-chave (trocar aba, salvar, adicionar) ----------
   Suportado em Android/Chrome; iOS Safari não implementa Vibration API — falha silenciosa (degradação graciosa),
   sem quebrar nem avisar o usuário, já que é só um reforço tátil opcional. */
function haptic(ms=8){
  try{ if(navigator.vibrate) navigator.vibrate(ms); }catch(e){}
}
function renderTemaPicker(){
  const box=document.getElementById("temaSwatches"); if(!box) return;
  box.innerHTML=Object.keys(THEMES).map(id=>{
    const t=THEMES[id], on=state.tema===id;
    const check=on?`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`:"";
    return `<button type="button" class="tema-sw${on?' on':''}" data-tema="${id}" title="${t.nome}" aria-label="Tema ${t.nome}" style="background:${t.accent}">${check}</button>`;
  }).join("");
}
/* lê ?nome= e ?tema= (vindos da tela de entrada) na 1ª abertura; depois limpa a URL */
function aplicarParametrosURL(){
  try{
    const p=new URLSearchParams(location.search);
    const nome=p.get("nome"), tema=p.get("tema");
    if(nome==null && tema==null) return;
    let mudou=false;
    if(nome!=null && !state.dono){ state.dono=cleanStr(nome,40); mudou=true; }   // não sobrescreve um nome já definido
    if(tema!=null && THEMES[tema]){ state.tema=tema; mudou=true; }
    if(history&&history.replaceState) history.replaceState(null,"",location.pathname+location.hash);
    if(mudou) save();
  }catch(e){}
}

/* ---------- ícones ---------- */
const I = {
  shield:'<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  target:'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  trend:'<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>',
  pie:'<path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"/><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/>',
  rows:'<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M21 9H3"/><path d="M21 15H3"/>',
  calendar:'<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  bulb:'<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  plus:'<path d="M5 12h14"/><path d="M12 5v14"/>',
  x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  inbox:'<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  arrowR:'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  arrowDown:'<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  chevL:'<path d="m15 18-6-6 6-6"/>',
  chevR:'<path d="m9 18 6-6-6-6"/>',
  wallet:'<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:'<path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>',
  download:'<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
  book:'<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"/>',
  calc:'<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/>',
  alert:'<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  check:'<path d="M20 6 9 17l-5-5"/>',
  globe:'<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
};
const icon=(n,s=15)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]||''}</svg>`;

/* ---------- utils ---------- */
const $  = (s,r=document)=>r.querySelector(s);
const uid = ()=> Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);
const brl = n => (isFinite(n)?n:0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const brl0 = n => (isFinite(n)?n:0).toLocaleString("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:0});
const esc = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
/* atributos comuns de um input inline-edit (id+data-edit+data-id[+data-area]) — evita repetir o mesmo
   padrão em posRow/histRows/areaCard; o restante do input (class/type/style/value) fica no chamador. */
const ieAttrs=(prefix,editType,id,area)=>`id="ed-${prefix}-${esc(id)}" data-edit="${editType}"${area?` data-area="${esc(area)}"`:''} data-id="${esc(id)}"`;
const today = ()=> new Date();
const ISO_RE=/^\d{4}-\d{2}-\d{2}$/;
function localDate(s){ if(s instanceof Date) return s; const p=String(s).slice(0,10).split("-").map(Number); return new Date(p[0],(p[1]||1)-1,p[2]||1); }
const iso = d => { const x=localDate(d),z=n=>String(n).padStart(2,"0"); return x.getFullYear()+"-"+z(x.getMonth()+1)+"-"+z(x.getDate()); };
const fmtDate = s => localDate(s).toLocaleDateString("pt-BR");
const monthKey = d => iso(d).slice(0,7);
const curMonth = ()=> monthKey(today());
function monthLabel(k){const[y,m]=k.split("-");return new Date(+y,+m-1,1).toLocaleDateString("pt-BR",{month:"short",year:"numeric"}).replace(".","");}
function mesAno(s){ return localDate(s).toLocaleDateString("pt-BR",{month:"short",year:"2-digit"}).replace(".",""); }
function daysUntil(d){ const t=today(); t.setHours(0,0,0,0); return Math.round((localDate(d)-t)/86400000); }
/* retorno anualizado (CAGR) de uma posição — não anualiza com menos de ~1 mês de histórico
   (retorno curto extrapolado pro ano vira ruído, ex: 2% em 3 dias "viraria" milhares de % a.a.) */
function retornoAnualizado(rendPct,dataCompra){
  if(!dataCompra) return null;
  const anos=-daysUntil(dataCompra)/365.25;
  if(anos<0.08) return null;
  const fator=1+rendPct/100;
  if(fator<=0) return -100;
  return (Math.pow(fator,1/anos)-1)*100;
}
function monthsUntil(d){ const t=today(),x=localDate(d); return (x.getFullYear()-t.getFullYear())*12+(x.getMonth()-t.getMonth()); }
function addMonths(d,n){
  const x=new Date(d.getTime()), day=x.getDate();
  x.setDate(1); x.setMonth(x.getMonth()+Math.round(n));
  const dim=new Date(x.getFullYear(),x.getMonth()+1,0).getDate();
  x.setDate(Math.min(day,dim)); return x;
}
function num(v){ const n=typeof v==="number"?v:parseFloat(String(v).replace(",",".")); return isFinite(n)?n:0; }
const fmtMoney = n => (isFinite(n)?n:0).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtPct = n => (isFinite(n)?n:0).toLocaleString("pt-BR",{maximumFractionDigits:1});
const brlBig = n => {
  const v=isFinite(n)?n:0, s=fmtMoney(Math.abs(v)), i=s.lastIndexOf(",");
  return `<span class="cur">${v<0?"−":""}R$</span>${s.slice(0,i)}<span class="cents">${s.slice(i)}</span>`;
};
const brlK = n => n>=1e6 ? (n/1e6).toLocaleString("pt-BR",{maximumFractionDigits:1})+"M"
              : n>=1000 ? (n/1000).toLocaleString("pt-BR",{maximumFractionDigits:1})+"k"
              : String(Math.round(n));
function parseBRL(v){
  if(typeof v==="number") return isFinite(v)?v:0;
  let s=String(v).replace(/[^0-9.,-]/g,"");
  if(!s||s==="-") return 0;
  const neg=s.startsWith("-"); s=s.replace(/-/g,"");
  if(s.includes(",")){ s=s.replace(/\./g,"").replace(",","."); }
  else if(/^\d{1,3}(\.\d{3})+$/.test(s)){ s=s.replace(/\./g,""); }
  const n=parseFloat(s);
  return isFinite(n)?(neg?-n:n):0;
}
/* divide um valor em N parcelas de 2 casas, jogando o resíduo do arredondamento na última (soma sempre exata) */
function splitParcelas(valor,parcelas){
  const vp=+(valor/parcelas).toFixed(2);
  const resto=+(valor-vp*parcelas).toFixed(2);
  return Array.from({length:parcelas},(_,k)=> k===parcelas-1 ? +(vp+resto).toFixed(2) : vp);
}

/* ---------- juros: tudo derivado, nunca persistido ----------
   valorAtual = aplicado × (1+taxa/100)^(diasCorridos/365)
   Projeção BRUTA com a taxa informada pelo usuário (sem IR/IOF/marcação). */
function ativoCalc(x){
  const hoje=localDate(iso(today())), aplic=localDate(x.data);
  const dias=Math.max(0,Math.floor((hoje-aplic)/86400000));
  const futuro=aplic>hoje;
  const taxa=Math.max(0,num(x.taxa));
  const aplicado=num(x.valor);
  const atual=aplicado*Math.pow(1+taxa/100,dias/365);
  return {aplicado,taxa,dias,futuro,atual,rend:atual-aplicado};
}
/* IR regressivo sobre o rendimento (renda fixa) + IOF (<30 dias). LCI/LCA e Poupança são isentas.
   Fundos DI/RF têm come-cotas na vida real — aqui aproximados pela tabela regressiva. */
const IOF_TABELA=[96,93,90,86,83,80,76,73,70,66,63,60,56,53,50,46,43,40,36,33,30,26,23,20,16,13,10,6,3,0]; // % do rendimento, dia 1..30
const TIPO_ISENTO={"LCI/LCA":true,"Poupança":true};
const aliquotaIR=dias=> dias<=180?22.5: dias<=360?20: dias<=720?17.5: 15;
/* FGC: garante CDB, LCI/LCA e Poupança até R$ 250 mil por CPF por instituição (teto global R$ 1 mi / 4 anos).
   Tesouro = risco soberano (sem FGC, sem teto). Fundos = patrimônio segregado (sem FGC). */
const FGC_TIPOS={"CDB":true,"LCI/LCA":true,"Poupança":true};
const FGC_LIMITE=250000, FGC_TETO_GLOBAL=1000000;
const cobreFGC=tipo=>!!FGC_TIPOS[tipo];
function liquidoAtivo(x,p){
  const isento=!!TIPO_ISENTO[x.tipo];
  if(isento||p.rend<=0) return {liquido:p.atual, ir:0, iof:0, aliq:isento?null:aliquotaIR(p.dias), isento};
  const iof= p.dias<30 ? p.rend*(IOF_TABELA[Math.max(0,p.dias-1)]||0)/100 : 0;
  const aliq=aliquotaIR(p.dias);
  const ir=(p.rend-iof)*aliq/100;
  return {liquido:p.atual-iof-ir, ir, iof, aliq, isento};
}
function areaCalc(a){
  const pos=a.ativos.map(x=>({x,...ativoCalc(x)}));
  const sub=pos.reduce((s,p)=>s+p.atual,0);
  const liquido=pos.reduce((s,p)=>s+liquidoAtivo(p.x,p).liquido,0);
  const aplicado=pos.reduce((s,p)=>s+p.aplicado,0);
  const rend=sub-aplicado;
  const pct=a.meta>0?sub/a.meta*100:0;
  const dias=daysUntil(a.data);
  const vencida=dias<0;
  const falta=Math.max(0,a.meta-sub);
  const n=Math.max(0,monthsUntil(a.data));
  // FV na data-alvo: cada ativo cresce à própria taxa
  const FV=pos.reduce((s,p)=>{ const im=Math.pow(1+p.taxa/100,1/12)-1; return s+p.atual*Math.pow(1+im,n); },0);
  // taxa média mensal ponderada pelo valor atual (p/ anuidade dos aportes futuros)
  const imed= sub>0? pos.reduce((s,p)=>s+(Math.pow(1+p.taxa/100,1/12)-1)*p.atual,0)/sub : 0;
  let mensal=null, jurosCobrem=false;
  if(falta<=0){ mensal=0; }
  else if(vencida){ mensal=null; }
  else if(n===0){ mensal=falta; }
  else if(FV>=a.meta){ mensal=0; jurosCobrem=true; }
  else if(imed<=0){ mensal=(a.meta-FV)/n; }
  else { mensal=(a.meta-FV)*imed/(Math.pow(1+imed,n)-1); }
  return {pos,sub,liquido,aplicado,rend,pct,dias,vencida,falta,n,FV,imed,mensal,jurosCobrem};
}
function investCalc(){
  const areas=state.areas.map(a=>({a,...areaCalc(a)}));
  const atual=areas.reduce((s,x)=>s+x.sub,0);
  const liquido=areas.reduce((s,x)=>s+x.liquido,0);
  const aplicado=areas.reduce((s,x)=>s+x.aplicado,0);
  const rend=atual-aplicado;
  const rendPct=aplicado>0?rend/aplicado*100:0;
  const metaTotal=state.areas.reduce((s,a)=>s+num(a.meta),0);
  return {areas,atual,liquido,aplicado,rend,rendPct,metaTotal};
}


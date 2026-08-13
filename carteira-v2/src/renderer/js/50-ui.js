/* Interface: render de todas as abas, componentes, gráficos e eventos. */
"use strict";
/* ---------- status / toast ---------- */
function setStore(cls,lbl){ const el=$("#store"); el.className="store "+cls; $("#storeLbl").textContent=lbl; }
let flashT=null;
function flashSaved(){
  const el=$("#store"); if(el.classList.contains("file")) return;
  el.classList.add("saved"); clearTimeout(flashT);
  flashT=setTimeout(()=>el.classList.remove("saved"),900);
}
let toastT=null, toastActionFn=null;
/* action: função (botão "Desfazer") ou {label,fn} p/ rótulo customizado (ex.: "Baixar agora") */
function toast(msg,type,action){
  const t=$("#toast");
  const fn = typeof action==="function" ? action : (action&&action.fn)||null;
  const label = (action&&action.label) || "Desfazer";
  toastActionFn=fn;
  t.innerHTML=esc(msg)+(fn?` <button type="button" class="btn sm ghost" id="toastActionBtn" style="margin-left:6px;padding:4px 11px;flex:none">${esc(label)}</button>`:"");
  t.className="toast show"+(type?" "+type:"");
  clearTimeout(toastT);
  toastT=setTimeout(()=>{ t.classList.remove("show"); toastActionFn=null; },fn?6000:3200);
}
document.addEventListener("click",e=>{
  if(e.target.id!=="toastActionBtn"||!toastActionFn) return;
  const fn=toastActionFn; toastActionFn=null;
  clearTimeout(toastT); $("#toast").classList.remove("show");
  fn();
});

/* ---------- diálogo customizado (substitui confirm()/prompt() nativos do navegador) ----------
   Promise-based, mesmo padrão de uso: confirmDialog resolve true/false; promptDialog resolve a
   string digitada ou null se cancelado (idêntico ao contrato do prompt() nativo, então os callers
   só trocam a chamada síncrona por um await). Único diálogo por vez — reaproveita #dialogModal. */
let dialogResolve=null, dialogOpener=null;
function fecharDialog(valor){
  const el=$("#dialogModal");
  el.style.display="none"; el.innerHTML="";
  if(dialogOpener&&dialogOpener.focus){ try{dialogOpener.focus();}catch(e){} }
  dialogOpener=null;
  const r=dialogResolve; dialogResolve=null;
  if(r) r(valor);
}
function abrirDialog({titulo,corpo,tipo,inputTipo,inputmode,placeholder,confirmLabel,cancelLabel,danger}){
  return new Promise(resolve=>{
    dialogResolve=resolve;
    dialogOpener=document.activeElement;
    const el=$("#dialogModal");
    const temInput=tipo==="prompt";
    el.style.display="flex";
    el.innerHTML=`<div class="dialog-card">
      <div class="dh">
        ${titulo?`<div class="k">${esc(titulo)}</div>`:""}
        <div class="sub" style="${titulo?'margin-top:6px':''}">${esc(corpo)}</div>
      </div>
      ${temInput?`<div class="db"><input id="dialogInp" type="${inputTipo||'text'}" ${inputmode?`inputmode="${inputmode}"`:""} autocomplete="off" placeholder="${esc(placeholder||'')}"></div>`:""}
      <div class="df">
        <button type="button" class="btn ghost" data-dlg="cancel">${esc(cancelLabel||'Cancelar')}</button>
        <button type="button" class="btn ${danger?'danger-solid':'gold'}" data-dlg="ok">${esc(confirmLabel||(temInput?'Confirmar':'Sim'))}</button>
      </div>
    </div>`;
    const inp=$("#dialogInp");
    const submit=()=>fecharDialog(temInput?(inp?inp.value:""):true);
    el.querySelector('[data-dlg="ok"]').addEventListener("click",submit);
    el.querySelector('[data-dlg="cancel"]').addEventListener("click",()=>fecharDialog(temInput?null:false));
    if(inp){ inp.addEventListener("keydown",e=>{ if(e.key==="Enter"){ e.preventDefault(); submit(); } }); inp.focus(); }
    else { const f=el.querySelector('[data-dlg="ok"]'); if(f) f.focus(); }
  });
}
function confirmDialog(msg,opts){ return abrirDialog(Object.assign({corpo:msg,tipo:"confirm"},opts)); }
function promptDialog(msg,opts){ return abrirDialog(Object.assign({corpo:msg,tipo:"prompt"},opts)); }
$("#dialogModal").addEventListener("click",e=>{ if(e.target.id==="dialogModal") fecharDialog(null); });

/* ============================================================
   RENDER — preserva foco, formulários em andamento e scroll
============================================================ */
function snapForms(){
  const m={};
  document.querySelectorAll("form[data-form]").forEach(f=>{
    const key=f.dataset.form+":"+(f.dataset.area||"");
    [...f.elements].forEach(el=>{ if(el.name) m[key+":"+el.name]=el.value; });
  });
  return m;
}
function restoreForms(m){
  document.querySelectorAll("form[data-form]").forEach(f=>{
    const key=f.dataset.form+":"+(f.dataset.area||"");
    [...f.elements].forEach(el=>{ const v=m[key+":"+el.name]; if(el.name&&v!=null) el.value=v; });
  });
  syncCatField();
}
function syncCatField(){
  const lt=$("#lancTipo"), cf=$("#catField"), pf=$("#parcelasField");
  const isSaida=lt&&lt.value==="saida";
  if(lt&&cf) cf.style.display=isSaida?"":"none";
  if(lt&&pf) pf.style.display=isSaida?"":"none";
}
const VIEWS={reserva:viewReserva, invest:viewInvest, variavel:viewVariavel, mercado:viewMercado,
             aprenda:viewAprenda, simula:viewSimula, fluxo:viewFluxo};
/* estado de fallback quando um viewX() lança: nunca deixa a tela em branco num app financeiro (item 30) */
function fallbackView(err){
  return `<div class="grid"><section class="card col-12">
    <div class="k">${icon('shield')} Algo deu errado ao montar esta tela</div>
    <div class="sub mt">Seus dados <b>não</b> foram perdidos — apenas a exibição falhou. Baixe um backup por segurança e recarregue a página.</div>
    <div class="mt" style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn gold" data-act="baixar">${icon('download',13)} Baixar backup .json</button>
      <button class="btn" data-act="recarregar">Recarregar página</button>
    </div>
    <div class="fnote">Detalhe técnico: ${esc(String((err&&err.message)||err||"erro desconhecido"))}</div>
  </section></div>`;
}
function render(){
  const ae=document.activeElement, fId=ae&&ae.id, selS=ae&&ae.selectionStart, selE=ae&&ae.selectionEnd;
  const forms=snapForms();
  const scrolls=[...document.querySelectorAll(".scroll")].map(el=>el.scrollTop);
  document.querySelectorAll("#tabs button, #tabbar button").forEach(b=>{
    const on=b.dataset.tab===ui.tab;
    b.classList.toggle("active",on);
    b.setAttribute("aria-current", on?"page":"false");
  });
  document.body.classList.toggle("privado",ui.privado);
  const v=$("#view");
  // inclui a sub-visão da aba "Renda variável": trocar Cripto⇄Ações conta como troca de tela (não herda o scroll da outra)
  const sig=ui.tab+(ui.tab==="variavel"?":"+ui.rvView:"");
  const changed=v.dataset.tab!==sig;
  v.dataset.tab=sig;
  let ok=true;
  try{
    v.innerHTML=(VIEWS[ui.tab]||viewFluxo)();
  }catch(err){
    ok=false; console.error("Falha ao renderizar a aba",ui.tab,err);
    v.innerHTML=fallbackView(err);
    toast("Não consegui montar esta tela — baixe um backup e recarregue.","err");
  }
  v.classList.toggle("enter",changed);
  if(ok && !changed){
    restoreForms(forms);
    [...document.querySelectorAll(".scroll")].forEach((el,i)=>{ if(scrolls[i]!=null) el.scrollTop=scrolls[i]; });
  } else if(ok){
    syncCatField(); animateHeroValue(); animateCountUps();
    // 1ª entrada na aba Mercado (ou cache velho): busca sozinho, sem precisar clicar "Atualizar"
    if(changed && ui.tab==="mercado" && !mercado.carregando && mercadoDesatualizado()) atualizarMercado(false);
  }
  if(ok && fId){ const el=document.getElementById(fId); if(el){ try{ el.focus({preventScroll:true}); if(selS!=null&&el.setSelectionRange) el.setSelectionRange(selS,selE);}catch(e){} } }
}
function animateHeroValue(){
  const el=document.querySelector(".patri .valor[data-cu]");
  if(!el) return;
  const target=parseFloat(el.dataset.cu);
  if(!isFinite(target)) return;
  if(matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden){ el.innerHTML=brlBig(target); return; }
  const dur=850, t0=performance.now();
  let done=false;
  const finish=()=>{ if(done) return; done=true; el.innerHTML=brlBig(target); };
  setTimeout(finish,dur+250);           // rede de segurança: rAF pausa em abas em segundo plano
  (function step(t){
    if(done) return;
    const p=Math.min(1,(t-t0)/dur), e=1-Math.pow(1-p,3);
    el.innerHTML=brlBig(target*e);
    if(p<1) requestAnimationFrame(step); else finish();
  })(t0);
}
/* mesmo efeito do hero, generalizado p/ valores de cards (reserva/objetivos/resumo de investimentos) —
   roda ao entrar numa tela nova (troca de aba), contando de 0 até o valor atual */
function animateCountUps(){
  if(matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return;
  document.querySelectorAll("[data-cu-id]").forEach(el=>{
    const target=parseFloat(el.dataset.cu);
    if(!isFinite(target)) return;
    const dur=650, t0=performance.now();
    let done=false;
    const finish=()=>{ if(done) return; done=true; el.textContent=brl(target); };
    setTimeout(finish,dur+250);
    (function step(t){
      if(done) return;
      const p=Math.min(1,(t-t0)/dur), e=1-Math.pow(1-p,3);
      el.textContent=brl(target*e);
      if(p<1) requestAnimationFrame(step); else finish();
    })(t0);
  });
}

/* ---------- componentes ---------- */
/* metas já celebradas nesta sessão (evita repetir a animação de check a cada re-render/troca de aba) */
const _metaCelebrada = new Set();
function ring(pct,color,size=88,mini=false,id=null){
  const p=Math.max(0,Math.min(100,pct));
  const done=p>=100;
  const c=done?"var(--green)":color;
  const ang=(-90+p/100*360)*Math.PI/180;
  const tipX=(44+38*Math.cos(ang)).toFixed(2), tipY=(44+38*Math.sin(ang)).toFixed(2);
  const tip= (p>1.5&&!done)? `<circle cx="${tipX}" cy="${tipY}" r="4.4" fill="${c}" stroke="var(--surface)" stroke-width="2"/>` : '';
  let celebra=false;
  if(id){ if(done){ celebra=!_metaCelebrada.has(id); _metaCelebrada.add(id); } else _metaCelebrada.delete(id); }
  const check=`<svg class="check${celebra?' pop':''}" viewBox="0 0 24 24" width="${mini?14:20}" height="${mini?14:20}" fill="none" stroke="var(--accent-strong)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5 9.5 18 20 6"/></svg>`;
  return `<div class="ring ${mini?'mini':''}" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 88 88">
      <circle cx="44" cy="44" r="38" fill="none" stroke="var(--well)" stroke-width="8"/>
      <circle class="prog" cx="44" cy="44" r="38" fill="none" stroke="${c}" stroke-width="8"
        stroke-linecap="round" pathLength="100" stroke-dasharray="100"
        stroke-dashoffset="${(100-p).toFixed(2)}" transform="rotate(-90 44 44)"/>
      ${tip}
    </svg>
    <div class="rc">${done?check:`<b style="color:${c}" class="pv num">${Math.round(p)}%</b><span>da meta</span>`}</div>
  </div>`;
}
function emptyState(title,hint){
  return `<div class="empty">${icon('inbox',22)}<b>${esc(title)}</b><span>${esc(hint)}</span></div>`;
}
function chipRend(rend,aplicado,heroStyle=true){
  if(aplicado<=0) return `<span class="chip-rend neutro">sem base de custo</span>`;
  const pct=rend/aplicado*100, up=rend>=0;
  return `<span class="chip-rend ${up?'':'down'}"><svg width="12" height="12" viewBox="0 0 12 12"><path d="${up?'M6 2l4 5H2z':'M6 10L2 5h8z'}" fill="currentColor"/></svg><span class="pv num">${up?'+':'−'}${brl(Math.abs(rend))} (${fmtPct(Math.abs(pct))}%)</span></span>`;
}
/* faixa Patrimônio no topo (todas as abas) */
function patrimonio(cfg){
  const rc=reservaCalc(), ic=investCalc(), cc=criptoCalc(), sc=riscoCalc();
  const total=rc.atual+ic.atual+cc.atual+sc.atual;
  return `<section class="patri">
    <button class="olho" data-act="privacidade" aria-label="${ui.privado?'Mostrar valores':'Ocultar valores'}" title="${ui.privado?'Mostrar valores':'Ocultar valores'}">${icon(ui.privado?'eyeOff':'eye',17)}</button>
    <span class="dono-chip"><input class="dono-edit" data-edit="dono-nome" value="${esc(state.dono||'')}" placeholder="Seu nome" maxlength="40" aria-label="Seu nome" title="Clique para editar seu nome" style="width:${Math.max(104,(state.dono||'Seu nome').length*7.2+40)}px"></span>
    <div class="lbl">${esc(cfg.label)}</div>
    <div class="valor num pv" data-cu="${cfg.valor}">${brlBig(cfg.valor)}</div>
    <div class="linha">${cfg.chip||""}<span class="meta-info">atualizado ${fmtDate(iso(today()))}</span>${heroSparkline()}</div>
    <div class="sub-info">Patrimônio total (reserva + investimentos + cripto + risco): <b class="pv num">${brl(total)}</b>${cfg.extra?` · ${cfg.extra}`:""}</div>
  </section>`;
}
/* sparkline do patrimônio (snapshots mensais) — mini-tendência no hero, padrão de dashboard financeiro */
function heroSparkline(){
  const s=[...state.snapshots].sort((a,b)=>a.mes<b.mes?-1:1).slice(-12);
  if(s.length<2) return "";
  const W=128,H=38,P=4;
  const vs=s.map(x=>x.total), mn=Math.min(...vs), mx=Math.max(...vs), rng=(mx-mn)||1;
  const X=i=>P+i/(s.length-1)*(W-2*P);
  const Y=v=>P+(1-(v-mn)/rng)*(H-2*P);
  const pts=s.map((x,i)=>`${X(i).toFixed(1)},${Y(x.total).toFixed(1)}`);
  const line="M"+pts.join(" L");
  const area=line+` L${X(s.length-1).toFixed(1)},${(H-P).toFixed(1)} L${X(0).toFixed(1)},${(H-P).toFixed(1)} Z`;
  const up=vs[vs.length-1]>=vs[0];
  const col=up?"var(--accent-hero)":"rgba(255,255,255,.5)";
  const lx=X(s.length-1).toFixed(1), ly=Y(vs[vs.length-1]).toFixed(1);
  return `<div class="hero-spark" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <defs><linearGradient id="hsg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${col}" stop-opacity=".30"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#hsg)"/>
    <path d="${line}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${lx}" cy="${ly}" r="2.8" fill="${col}"/></svg></div>`;
}
function acoes(primLabel,primIcon){
  return `<div class="acoes">
    <button class="acao primaria" data-act="focar-form"><span class="circ">${icon(primIcon,22)}</span><span>${primLabel}</span></button>
    <button class="acao" data-act="privacidade"><span class="circ">${icon(ui.privado?'eyeOff':'eye',21)}</span><span>${ui.privado?'Mostrar':'Ocultar'}</span></button>
    <button class="acao" data-act="baixar"><span class="circ">${icon('download',21)}</span><span>Backup</span></button>
  </div>`;
}
let gradSeq=0;
function donutChart(segments, centerSub){
  const cx=86, cy=86, R=66, SW=17, C=2*Math.PI*R;
  const segs=segments.filter(s=>s.val>0).sort((a,b)=>b.val-a.val);
  const total=segs.reduce((s,x)=>s+x.val,0);
  const single=segs.length===1;
  const gap= segs.length>1 ? Math.min(9, C/segs.length*0.14) : 0;
  const u="dn"+(gradSeq++);
  let off=0; const defs=[], arcs=[];
  segs.forEach((s,i)=>{
    const gid=u+"g"+i;
    /* clareia contra a SUPERFÍCIE do tema, não contra branco fixo: no modo escuro misturar com #fff
       lavava o segmento e o gráfico saía esbranquiçado, fora da identidade */
    defs.push(`<linearGradient id="${gid}" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" style="stop-color:color-mix(in srgb, ${s.color} 72%, var(--surface))"/>
      <stop offset="1" style="stop-color:${s.color}"/></linearGradient>`);
    const full=s.val/total*C, len=Math.max(2, full-gap);
    arcs.push(`<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="url(#${gid})" stroke-width="${SW}"
      stroke-linecap="${single?'butt':'round'}" stroke-dasharray="${len.toFixed(2)} ${(C-len).toFixed(2)}"
      stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"/>`);
    off+=full;
  });
  const legend=segs.map(s=>{
    const pct=s.val/total*100;
    return `<div class="li">
      <span class="ini" style="background:color-mix(in srgb,${s.color} 18%,var(--surface));color:color-mix(in srgb,${s.color} 80%,var(--ink))">${esc(s.label.slice(0,2).toUpperCase())}</span>
      <div class="li-mid"><span class="nm">${esc(s.label)}</span>
        <span class="li-bar"><i style="width:${Math.max(3,pct).toFixed(1)}%;background:linear-gradient(90deg,color-mix(in srgb,${s.color} 62%,var(--surface)),${s.color})"></i></span></div>
      <span class="vv"><b class="pv num">${brl(s.val)}</b><span>${pct.toFixed(0)}%</span></span>
    </div>`;
  }).join("");
  return `<div class="donut-wrap">
    <div class="donut"><svg viewBox="0 0 172 172">
      <defs>${defs.join("")}
        <filter id="${u}sh" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="3.5" flood-color="rgba(16,24,40,.18)"/></filter></defs>
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="var(--well)" stroke-width="${SW}"/>
      <g filter="url(#${u}sh)">${arcs.join("")}</g></svg>
      <div class="center">${total>0
        ? `<b class="pv num" style="font-size:${Math.max(13,Math.min(22,150/brl0(total).length)).toFixed(1)}px">${brl0(total)}</b><span>${esc(centerSub)}</span>${segs.length>1?`<span class="cnt2">${segs.length} categorias</span>`:``}`
        : `<b style="color:var(--faint)">—</b><span>${esc(centerSub)}</span>`}</div></div>
    <div class="legend">${legend||emptyState("Sem dados no período","Registre valores para ver a distribuição.")}</div>
  </div>`;
}
/* gráfico claro da evolução da reserva */
function reservaAreaChart(c){
  const meta=state.reserva.meta||0;
  if(!c.ap.length) return emptyState("Registre aportes para ver a evolução","Cada aporte vira um ponto no gráfico, com projeção até a meta.");
  const W=620,H=200,L=46,Rp=14,T=18,B=28;
  let cum=0; const pts=c.ap.map(a=>{ cum+=num(a.valor); return {t:localDate(a.data).getTime(), v:cum}; });
  const nowT=localDate(iso(today())).getTime();
  if(nowT>pts[pts.length-1].t) pts.push({t:nowT, v:cum});
  const cur=cum;
  const proj=(c.projecao && c.falta>0)? {t:localDate(iso(c.projecao)).getTime(), v:meta} : null;
  const t0=pts[0].t, t1=proj? proj.t : pts[pts.length-1].t, span=Math.max(1,t1-t0);
  const vMax=Math.max(meta,cur)*1.12 || 1;
  const X=t=> L+(t-t0)/span*(W-L-Rp);
  const Y=v=> T+(1-v/vMax)*(H-T-B);
  const line=pts.map((p,i)=>`${i?'L':'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ");
  const area=`${line} L${X(pts[pts.length-1].t).toFixed(1)},${Y(0).toFixed(1)} L${X(pts[0].t).toFixed(1)},${Y(0).toFixed(1)} Z`;
  const dots=pts.map(p=>`<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="2.6" fill="var(--accent)"/>`).join("");
  const lastR=pts[pts.length-1];
  const halo=`<circle cx="${X(lastR.t).toFixed(1)}" cy="${Y(lastR.v).toFixed(1)}" r="4" fill="none" stroke="rgba(var(--accent-rgb),.5)" stroke-width="1.4"/>
    <circle cx="${X(lastR.t).toFixed(1)}" cy="${Y(lastR.v).toFixed(1)}" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>`;
  const projLine= proj? `<path d="M${X(nowT).toFixed(1)},${Y(cur).toFixed(1)} L${X(proj.t).toFixed(1)},${Y(proj.v).toFixed(1)}"
      stroke="var(--faint)" stroke-width="1.6" stroke-dasharray="4 4" fill="none"/>
      <circle cx="${X(proj.t).toFixed(1)}" cy="${Y(proj.v).toFixed(1)}" r="3.2" fill="var(--surface)" stroke="var(--faint)" stroke-width="1.5"/>`:'';
  const gy=Y(meta);
  const gridV= meta>0? [0,meta/2,meta] : [0];
  const grid=gridV.map(v=>`<line x1="${L}" y1="${Y(v).toFixed(1)}" x2="${W-Rp}" y2="${Y(v).toFixed(1)}"
      stroke="var(--line)" stroke-width="1"/><text x="${L-7}" y="${(Y(v)+3.5).toFixed(1)}" text-anchor="end"
      font-size="11" font-weight="600" fill="var(--faint)">${brlK(v)}</text>`).join("");
  const goalPill= meta>0? `<rect x="${W-Rp-118}" y="${(gy-22).toFixed(1)}" width="118" height="17" rx="8.5" fill="var(--accent-soft)"/>
      <text x="${W-Rp-59}" y="${(gy-10).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700"
      fill="var(--accent-strong)">meta ${brl0(meta)}</text>`:'';
  const xl0=mesAno(iso(new Date(t0)));
  const xlN=mesAno(iso(today()));
  const xlP= proj? mesAno(iso(c.projecao)):'';
  return `<div class="chartwrap"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="gres" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--accent)" stop-opacity=".16"/>
      <stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    ${grid}
    <path d="${area}" fill="url(#gres)"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${projLine}${dots}${halo}${goalPill}
    </svg>
    <div class="chart-x" style="padding:0 4px 0 ${L}px"><span>${xl0}</span><span>${xlN} · hoje</span>${xlP?`<span style="color:var(--accent-strong)">${xlP}</span>`:''}</div>
  </div>`;
}

/* projeção linear simples do patrimônio p/ os próximos meses, a partir da variação média recente
   (até 3 deltas entre snapshots consecutivos) — não considera eventos pontuais, é só uma tendência */
function patrimonioProjecao(snaps){
  if(snaps.length<2) return [];
  const n=Math.min(3,snaps.length-1);
  const recentes=snaps.slice(-1-n);
  let deltaSum=0;
  for(let i=1;i<recentes.length;i++) deltaSum+=recentes[i].total-recentes[i-1].total;
  const avgDelta=deltaSum/(recentes.length-1);
  const last=snaps[snaps.length-1];
  const out=[];
  for(let k=1;k<=3;k++){
    const d=addMonths(localDate(last.mes+"-01"),k);
    out.push({mes:monthKey(d), total:last.total+avgDelta*k});
  }
  return out;
}
/* gráfico da evolução do patrimônio total (reserva+investimentos), a partir dos snapshots mensais */
function patrimonioAreaChart(){
  const snaps=[...state.snapshots].sort((a,b)=>a.mes<b.mes?-1:1);
  if(snaps.length<2) return emptyState("Histórico em construção","O patrimônio do mês é registrado automaticamente a cada alteração — volte no próximo mês para ver a curva.");
  const proj=patrimonioProjecao(snaps);
  const W=620,H=200,L=52,Rp=14,T=18,B=28;
  const pts=snaps.map(s=>({t:localDate(s.mes+"-01").getTime(), v:s.total, mes:s.mes}));
  const projPts=proj.map(p=>({t:localDate(p.mes+"-01").getTime(), v:p.total, mes:p.mes}));
  const t0=pts[0].t, t1=(projPts.length?projPts[projPts.length-1]:pts[pts.length-1]).t, span=Math.max(1,t1-t0);
  const vs=[...pts,...projPts].map(p=>p.v);
  const vMax=Math.max(...vs)*1.12||1, vMin=Math.min(0,Math.min(...vs));
  const X=t=> L+(t-t0)/span*(W-L-Rp);
  const Y=v=> T+(1-(v-vMin)/((vMax-vMin)||1))*(H-T-B);
  const line=pts.map((p,i)=>`${i?'L':'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ");
  const area=`${line} L${X(pts[pts.length-1].t).toFixed(1)},${Y(vMin).toFixed(1)} L${X(pts[0].t).toFixed(1)},${Y(vMin).toFixed(1)} Z`;
  const dots=pts.map(p=>`<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="2.6" fill="var(--dark-2)"/>`).join("");
  const last=pts[pts.length-1];
  const halo=`<circle cx="${X(last.t).toFixed(1)}" cy="${Y(last.v).toFixed(1)}" r="4" fill="none" stroke="rgba(24,24,27,.4)" stroke-width="1.4"/>
    <circle cx="${X(last.t).toFixed(1)}" cy="${Y(last.v).toFixed(1)}" r="4" fill="var(--dark-2)" stroke="var(--surface)" stroke-width="2"/>`;
  let projLine="", projDots="";
  if(projPts.length){
    const chain=[last,...projPts];
    projLine=`<path d="${chain.map((p,i)=>`${i?'L':'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join(" ")}"
      stroke="var(--faint)" stroke-width="1.6" stroke-dasharray="4 4" fill="none"/>`;
    projDots=projPts.map(p=>`<circle cx="${X(p.t).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="3.2" fill="var(--surface)" stroke="var(--faint)" stroke-width="1.5"/>`).join("");
  }
  const gridV=[vMin,(vMin+vMax)/2,vMax];
  const grid=gridV.map(v=>`<line x1="${L}" y1="${Y(v).toFixed(1)}" x2="${W-Rp}" y2="${Y(v).toFixed(1)}"
      stroke="var(--line)" stroke-width="1"/><text x="${L-7}" y="${(Y(v)+3.5).toFixed(1)}" text-anchor="end"
      font-size="11" font-weight="600" fill="var(--faint)">${brlK(v)}</text>`).join("");
  return `<div class="chartwrap"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="gpat" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--ink)" stop-opacity=".14"/>
      <stop offset="1" stop-color="var(--ink)" stop-opacity="0"/></linearGradient></defs>
    ${grid}
    <path d="${area}" fill="url(#gpat)"/>
    <path d="${line}" fill="none" stroke="var(--dark-2)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${projLine}${projDots}${dots}${halo}
    </svg>
    <div class="chart-x" style="padding:0 4px 0 ${L}px"><span>${monthLabel(pts[0].mes)}</span><span>${monthLabel(last.mes)} · hoje</span>${projPts.length?`<span style="color:var(--faint)">${monthLabel(projPts[projPts.length-1].mes)} (projeção)</span>`:""}</div>
  </div>`;
}

/* ===================== RESERVA ===================== */
function reservaCalc(){
  const r=state.reserva;
  const ap=[...r.aportes].sort((a,b)=>a.data<b.data?-1:1);
  const atual=ap.reduce((s,a)=>s+num(a.valor),0);
  const pct=r.meta>0?atual/r.meta*100:0;
  let ritmo=0, meses=1;
  if(ap.length){
    const first=localDate(ap[0].data), now=today();
    meses=Math.max(1,(now.getFullYear()-first.getFullYear())*12+(now.getMonth()-first.getMonth())+1);
    ritmo=atual/meses;
  }
  const falta=Math.max(0,r.meta-atual);
  let projecao=null, mesesFalta=null;
  if(ritmo>0 && falta>0){ mesesFalta=Math.ceil(falta/ritmo); projecao=addMonths(today(),mesesFalta); }
  return {ap,atual,pct,ritmo,meses,falta,projecao,mesesFalta};
}
/* fundo de emergência: reserva ideal = média mensal de despesas ESSENCIAIS × meses de cobertura */
function reservaIdealCalc(){
  const porMes={};
  state.lancamentos.forEach(l=>{
    if(l.tipo!=="saida") return;
    const cat=catExiste(l.categoria)?l.categoria:"Outros";
    if(!catEssencial(cat)) return;
    const m=monthKey(l.data); porMes[m]=(porMes[m]||0)+num(l.valor);
  });
  const meses=Object.keys(porMes).sort().slice(-6);          // até 6 meses mais recentes com gastos essenciais
  const n=meses.length;
  const mediaEssencial= n? meses.reduce((s,m)=>s+porMes[m],0)/n : 0;
  const atual=reservaCalc().atual;
  const mesesCobertos= mediaEssencial>0? atual/mediaEssencial : null;
  return {mediaEssencial,n,mesesCobertos,atual,alvos:{3:mediaEssencial*3,6:mediaEssencial*6,12:mediaEssencial*12}};
}
function reservaIdealCard(){
  const ri=reservaIdealCalc();
  if(ri.n===0){
    return `<section class="card col-12">
      <div class="k">${icon('shield')} Reserva ideal — fundo de emergência</div>
      <div class="mt">${emptyState("Ainda sem gastos essenciais para calcular","Registre despesas de alimentação, transporte, saúde ou faculdade na aba Fluxo — a reserva ideal é calculada a partir da sua média mensal.")}</div>
    </section>`;
  }
  const mc=ri.mesesCobertos||0;
  const cor= mc>=6?'var(--green)': mc>=3?'var(--carro)':'var(--red)';
  const rotulo= mc>=6?'reserva confortável': mc>=3?'reserva razoável':'reserva baixa';
  const fill=Math.min(100, mc/12*100);
  const alvo=n=>`<button class="alvo ${Math.abs(state.reserva.meta-ri.alvos[n])<1?'atual':''}" data-act="set-reserva-meta" data-valor="${ri.alvos[n].toFixed(2)}">
    <div class="am-t">${n} meses de cobertura</div><div class="am-v pv num">${brl0(ri.alvos[n])}</div></button>`;
  return `<section class="card col-12">
    <div class="k">${icon('shield')} Reserva ideal — fundo de emergência</div>
    <div class="sub mt">Suas despesas essenciais somam em média <b class="pv num">${brl(ri.mediaEssencial)}/mês</b> (base: ${ri.n} ${ri.n===1?'mês':'meses'} com gastos). O ideal é cobrir de 3 a 6 meses.</div>
    <div class="cov-bar"><i style="width:${fill.toFixed(1)}%;background:${cor}"></i></div>
    <div class="cov-ticks"><span style="left:25%;transform:translateX(-50%)">3m</span><span style="left:50%;transform:translateX(-50%)">6m</span><span style="right:0">12m</span></div>
    <div class="row" style="margin-top:6px">
      <span class="sub">Sua reserva cobre hoje</span>
      <span style="font-weight:750;color:${cor}"><span class="pv num">${mc.toFixed(1)}</span> ${(mc>=0.95&&mc<1.05)?'mês':'meses'} · ${rotulo}</span>
    </div>
    <div class="alvos">${alvo(3)}${alvo(6)}${alvo(12)}</div>
    <div class="fnote">Clique num alvo para definir sua meta. Essenciais = Alimentação, Transporte, Saúde e Faculdade (Assinaturas e Outros ficam de fora). Base: média dos até 6 meses mais recentes com gastos.</div>
  </section>`;
}
/* alocação do patrimônio inteiro entre classes de risco — "onde está meu dinheiro", em linguagem de iniciante */
function alocacaoCard(){
  const rc=reservaCalc(), ic=investCalc(), cc=criptoCalc(), sc=riscoCalc();
  const cls=[
    {label:"Reserva de emergência",     cor:"var(--accent)", val:rc.atual, rk:"segurança máxima"},
    {label:"Investimentos (objetivos)", cor:"var(--dim)",    val:ic.atual, rk:"renda fixa · baixo risco"},
    {label:"Cripto",                    cor:"var(--warn)",   val:cc.atual, rk:"risco alto"},
    {label:"Ações & FIIs",              cor:"var(--neg)",    val:sc.atual, rk:"risco alto"},
  ];
  const total=cls.reduce((s,c)=>s+c.val,0);
  if(total<=0){
    return `<section class="card col-12">
      <div class="k">${icon('pie')} Alocação do patrimônio</div>
      <div class="mt">${emptyState("Sem patrimônio para distribuir ainda","Registre um aporte na reserva ou um ativo em Investimentos / Renda variável — aqui você verá como seu dinheiro se divide entre segurança e risco.")}</div>
    </section>`;
  }
  const bar=cls.filter(c=>c.val>0)
    .map(c=>`<i style="width:${(c.val/total*100).toFixed(2)}%;background:${c.cor}" title="${esc(c.label)}: ${brl(c.val)}"></i>`).join("");
  const legend=cls.map(c=>{
    const pct=c.val/total*100;
    return `<div class="alloc-li"><span class="sw" style="background:${c.cor}"></span>
      <div><div class="nm">${esc(c.label)}</div><div class="rk">${esc(c.rk)}</div></div>
      <div class="vv"><b class="pv num">${brl(c.val)}</b><span class="num">${pct.toFixed(pct>0&&pct<10?1:0)}%</span></div></div>`;
  }).join("");
  return `<section class="card col-12">
    <div class="k">${icon('pie')} Alocação do patrimônio <span class="cnt">${brl0(total)}</span></div>
    <div class="sub mt">Como seu dinheiro está dividido entre <b>segurança</b> e <b>risco</b>. Não existe uma divisão "certa" única — mas quem está começando costuma priorizar a reserva e manter a renda variável como uma fatia pequena.</div>
    <div class="alloc-bar">${bar}</div>
    <div class="alloc-legend">${legend}</div>
    ${alocacaoRead(rc,ic,cc,sc,total)}
  </section>`;
}
/* leitura em linguagem simples: escolhe o alerta mais importante para um iniciante (educacional, não recomendação de compra/venda) */
function alocacaoRead(rc,ic,cc,sc,total){
  const risco=cc.atual+sc.atual, riscoPct=risco/total*100;
  const ri=reservaIdealCalc();
  const wrap=(tone,ic_,txt)=>`<div class="alloc-read ${tone}">${icon(ic_,16)}<div>${txt}</div></div>`;
  // 1. tem dinheiro em risco alto mas nenhuma reserva
  if(risco>0 && rc.atual<=0)
    return wrap("neg","alert",`Você tem <b>${brl(risco)}</b> em renda variável (risco alto), mas ainda não montou a reserva de emergência. O passo 1 de todo investidor é a reserva — sem ela, um imprevisto força a vender ativos na pior hora.`);
  // 2. concentração alta em risco
  if(riscoPct>=25)
    return wrap("warn","alert",`A renda variável (cripto + ações) já é <b>${riscoPct.toFixed(0)}%</b> do seu patrimônio. Para quem está começando é uma fatia grande — muitos educadores sugerem manter o risco alto pequeno (costuma-se citar até ~10–20%) e o restante em segurança e renda fixa.`);
  // 3. reserva ainda abaixo do mínimo recomendado
  if(ri.mesesCobertos!=null && ri.mesesCobertos<3){
    const mc=ri.mesesCobertos, un=(mc>=0.95&&mc<1.05)?'mês':'meses';
    return wrap("warn","shield",`Sua reserva cobre <b>${mc.toFixed(1)} ${un}</b> de gastos essenciais — o ideal são de 3 a 6. Reforçar a reserva antes de aumentar o risco deixa a base mais firme.`);
  }
  // 4. estrutura saudável
  return wrap("ok","check",`Boa base: a maior parte do seu patrimônio está em segurança e baixo risco, com a renda variável como uma fatia menor. É a estrutura que costuma ser recomendada para quem começa.`);
}

function viewReserva(){
  const c=reservaCalc(), r=state.reserva;
  const done=r.meta>0 && c.falta<=0;
  const buscaR=(ui.buscaR||"").trim().toLowerCase();
  const apFiltrados=buscaR? c.ap.filter(a=>(a.nome||"").toLowerCase().includes(buscaR)) : c.ap;
  const apRev=[...apFiltrados].reverse();
  const apOculto=Math.max(0,apRev.length-aporteLimite);
  const apShown=apOculto>0?apRev.slice(0,aporteLimite):apRev;
  return patrimonio({
    label:esc(r.nome),
    valor:c.atual,
    chip:`<span class="pill" style="background:rgba(255,255,255,.12);color:rgba(255,255,255,.85)">${c.pct.toFixed(0)}% da meta</span>`,
    extra:c.ritmo>0?`ritmo <b class="pv num">${brl(c.ritmo)}</b>/mês`:""
  })
  + acoes("Aportar","plus")
  + `<div class="grid">
    <section class="card col-5">
      <div class="goal">
        ${ring(c.pct,"var(--accent)",88,false,"reserva")}
        <div>
          <div class="k"><span style="width:8px;height:8px;border-radius:50%;background:var(--accent)"></span><input class="inline-edit" data-edit="reserva-nome" value="${esc(r.nome)}" maxlength="60" title="Clique para renomear a reserva" aria-label="Nome da reserva" style="font:inherit;color:inherit;width:${Math.max(130,r.nome.length*7.6+16)}px"></div>
          <div class="mt" style="margin-top:6px;font-size:14px" class="num">
            <b class="pv num" style="font-size:16px"><span data-cu-id="reserva-atual" data-cu="${c.atual}">${brl(c.atual)}</span></b>
            <span class="muted">de R$ </span><input id="reservaMeta" class="inline-edit money" data-edit="reserva-meta" value="${fmtMoney(r.meta)}" style="width:110px" inputmode="decimal"/>
          </div>
          <div class="pills">
            ${done?`<span class="badge in">meta atingida ✓</span>`
              :`<span class="pill pv">Faltam ${brl(c.falta)}</span>${c.projecao?`<span class="pill">até ${mesAno(iso(c.projecao))} no ritmo atual</span>`:""}`}
          </div>
        </div>
      </div>
      <div class="hr"></div>
      <div class="metrics" style="margin:0">
        <div class="metric"><span class="l">Ritmo médio/mês</span><span class="v pos pv num">${brl(c.ritmo)}</span></div>
        <div class="metric"><span class="l">Aportes</span><span class="v num">${c.ap.length}</span></div>
      </div>
      <div class="fnote">${done?'Meta batida — considere elevar a meta ou direcionar novos aportes aos investimentos.'
        : c.projecao? `Mantendo ${brl(c.ritmo)}/mês você conclui em ${c.mesesFalta} ${c.mesesFalta===1?'mês':'meses'}.`
        : 'Registre aportes para estimar ritmo e data de conclusão.'}</div>
    </section>

    <section class="card col-7">
      <div class="k">${icon('trend')} Evolução da reserva</div>
      <div class="mt">${reservaAreaChart(c)}</div>
    </section>

    ${alocacaoCard()}

    ${reservaIdealCard()}

    <section class="card col-5" id="form-card">
      <div class="k">${icon('plus')} Novo aporte</div>
      <form class="line mt" data-form="aporte">
        <div class="field"><label class="f">Data</label><input type="date" name="data" value="${iso(today())}" required></div>
        <div class="field grow"><label class="f">Valor</label>
          <div class="ingroup"><span>R$</span><input class="money" type="text" inputmode="decimal" name="valor" placeholder="0,00" required></div></div>
        <div class="field grow"><label class="f">Descrição (opc.)</label><input name="descricao" placeholder="ex: 13º salário"></div>
        <button class="btn gold" type="submit">${icon('plus',13)} Aportar</button>
      </form>
      <div class="fnote">Valor negativo registra um resgate. Dá pra renomear cada registro depois, clicando no nome na lista.</div>
    </section>

    <section class="card col-7 pad0">
      <div style="padding:18px 20px 6px">
        <div class="k">${icon('rows')} Aportes<span class="cnt">${apFiltrados.length}${buscaR?` de ${c.ap.length}`:''} ${apFiltrados.length===1?'registro':'registros'}</span></div>
        ${c.ap.length>4?`<input data-edit="busca-r" class="busca-inp mt" value="${esc(ui.buscaR||"")}" placeholder="buscar por nome…" style="width:100%;margin-top:10px">`:''}
      </div>
      <div class="scroll" style="max-height:320px">
        ${apFiltrados.length? apShown.map(a=>{
          const neg=num(a.valor)<0;
          return `<div class="ext-row">
            <span class="icone" style="background:${neg?'var(--red-soft)':'var(--green-soft)'};color:${neg?'var(--red)':'var(--green)'}">${icon(neg?'arrowR':'arrowDown',16)}</span>
            <div><input class="desc inline-edit" ${ieAttrs('apn','aporte-nome',a.id)} value="${esc(a.nome||'')}" placeholder="${neg?'Resgate':'Aporte'}">
              <div class="sub2"><input type="date" ${ieAttrs('apd','aporte-data',a.id)} value="${esc(a.data)}"></div></div>
            <div class="valor-l"><input class="pv num ${neg?'':'entrada'}" ${ieAttrs('apv','aporte-valor',a.id)} inputmode="decimal" value="${fmtMoney(num(a.valor))}"></div>
            <button class="del" data-del="aporte" data-id="${esc(a.id)}" aria-label="Remover aporte" title="Remover">${icon('x',12)}</button>
          </div>`;}).join("") + (apOculto>0?`<button class="add-pos" data-act="mais-aportes">${icon('arrowDown',13)} Carregar mais ${apOculto} aporte${apOculto===1?'':'s'}</button>`:'')
          : buscaR? emptyState("Nada encontrado","Nenhum aporte corresponde à busca.")
          : emptyState("Nenhum aporte ainda","Use o formulário ao lado para registrar o primeiro.")}
      </div>
    </section>
  </div>`;
}

/* ===================== INVESTIMENTOS ===================== */
function countdownBadge(dias){
  if(dias<0) return `<span class="badge out">vencida há ${Math.abs(dias)}d</span>`;
  if(dias===0) return `<span class="badge warn">é hoje</span>`;
  const m=Math.floor(dias/30);
  const txt=`${dias}d${m>0?` · ≈${m} ${m===1?'mês':'meses'}`:''}`;
  return dias<90? `<span class="badge warn">${txt}</span>` : `<span class="pill num">${txt}</span>`;
}
/* linha "líquido" sob o valor do ativo: quanto sobra hoje após IR (tabela regressiva) e IOF (<30 dias) */
function liqRow(p){
  if(p.futuro||p.taxa<=0||p.rend<=EPS_CENTAVOS) return "";
  const q=liquidoAtivo(p.x,p);
  if(q.isento) return `<div style="font-size:11px;color:var(--faint)">isento de IR</div>`;
  return `<div class="pv num est" style="font-size:11px;color:var(--faint)" title="Estimativa: IR ${fmtPct(q.aliq)}% sobre o rendimento${q.iof>0?' + IOF (menos de 30 dias)':''} se resgatar hoje — não considera custódia/marcação a mercado">≈ líq. ${brl(q.liquido)} · IR ${fmtPct(q.aliq)}%${q.iof>0?' +IOF':''}</div>`;
}
function posRow(a,p){
  const x=p.x;
  const taxaAlerta=p.taxa>TAXA_ALERTA_LIMIAR?' alerta" title="Taxa acima de 40% a.a. — confira':'';
  return `<div class="pos-row">
    <span class="avatar" style="background:color-mix(in srgb,${a.cor} 13%,var(--surface));color:color-mix(in srgb,${a.cor} 72%,var(--ink))">${SIGLA[x.tipo]||esc(String(x.tipo).slice(0,3).toUpperCase())}</span>
    <div>
      <div class="nome">${esc(x.tipo)} ·
        <input class="inline-edit" ${ieAttrs('avn','ativo-nome',x.id,a.id)} value="${esc(x.nome||'')}" placeholder="apelido opcional" style="font-weight:500;color:var(--dim);width:120px;font-size:13px">
      </div>
      <div class="detalhe">
        R$&nbsp;<input ${ieAttrs('ava','ativo-valor',x.id,a.id)} inputmode="decimal" value="${fmtMoney(p.aplicado)}" style="width:78px" class="pv" title="Valor NA DATA da aplicação">
        aplicados ·
        <input ${ieAttrs('avt','ativo-taxa',x.id,a.id)} inputmode="decimal" value="${fmtPct(p.taxa)}" style="width:38px;text-align:right" class="${taxaAlerta}">% a.a. ·
        desde <input type="date" ${ieAttrs('avd','ativo-data',x.id,a.id)} value="${esc(x.data)}" style="width:118px">
        ${cobreFGC(x.tipo)?` · <input ${ieAttrs('ave','ativo-emissor',x.id,a.id)} value="${esc(x.emissor||'')}" placeholder="emissor (p/ FGC)" style="width:120px" title="Banco emissor — usado no controle do limite de R$ 250 mil do FGC">`:''}
      </div>
    </div>
    <div class="dir">
      <div class="atual pv num">${brl(p.atual)}</div>
      ${p.futuro?`<span class="badge warn">aplicação futura</span>`
        : p.taxa>0?`<div class="delta pv num ${p.rend<0?'neg':''}">+${brl(p.rend)} · ${p.aplicado>0?fmtPct(p.rend/p.aplicado*100):0}%</div>`
        : `<div class="delta" style="color:var(--faint)">sem taxa</div>`}
      ${liqRow(p)}
    </div>
    <button class="del" data-del="ativo" data-area="${esc(a.id)}" data-id="${esc(x.id)}" aria-label="Remover ativo" title="Remover">${icon('x',12)}</button>
  </div>`;
}
function areaCard(a,c,full,idx,total){
  const aberto=!!ui.formAberto[a.id];
  const buscaI=(ui.buscaI||"").trim().toLowerCase();
  const posFiltrados=buscaI? c.pos.filter(p=>(p.x.nome||"").toLowerCase().includes(buscaI)||(p.x.tipo||"").toLowerCase().includes(buscaI)) : c.pos;
  return `<section class="card ${full?'col-12':'col-6'} pad0">
    <div style="padding:18px 20px 0">
      <div class="row"><div class="k"><span style="width:8px;height:8px;border-radius:50%;background:${a.cor};flex:none"></span>
          <input class="inline-edit" data-edit="area-nome" data-id="${esc(a.id)}" value="${esc(a.nome)}" style="font-size:15px;font-weight:700;width:${Math.max(74,a.nome.length*9.5+12)}px"></div>
        <div style="display:flex;align-items:center;gap:4px">${countdownBadge(c.dias)}${reorderBtns('area-move',a.id,idx,total)}<button data-del="area" data-id="${esc(a.id)}" aria-label="Remover objetivo" title="Remover objetivo" style="border:0;background:none;cursor:pointer;color:var(--faint);padding:4px;display:inline-flex;border-radius:8px">${icon('x',13)}</button></div></div>
      <div class="goal mt">
        ${ring(c.pct,a.cor,88,false,"area-"+a.id)}
        <div>
          <div style="font-size:14px"><b class="pv num" style="font-size:16px"><span data-cu-id="area-${esc(a.id)}-sub" data-cu="${c.sub}">${brl(c.sub)}</span></b>
            <span class="muted">de R$ </span><input class="inline-edit money" ${ieAttrs('am','area-meta',a.id)} value="${fmtMoney(a.meta)}" style="width:100px" inputmode="decimal">
            <span class="muted">até </span><input type="date" class="inline-edit" ${ieAttrs('ad','area-data',a.id)} value="${esc(a.data)}" style="width:128px">
          </div>
          <div class="pills">
            ${c.rend>EPS_CENTAVOS?`<span class="badge in pv num">+${brl(c.rend)} de juros</span>`:""}
            ${c.jurosCobrem?`<span class="badge in">juros projetados cobrem a meta ✓</span>`
              : c.mensal===null?`<span class="badge out">meta vencida — ajuste a data</span>`
              : c.mensal>0?`<span class="pill pv num">${brl(c.mensal)}/mês p/ meta</span>`
              : c.falta<=0?`<span class="badge in">meta atingida ✓</span>`:""}
            ${c.falta>0?`<span class="pill pv num">Faltam ${brl(c.falta)}</span>`:""}
          </div>
        </div>
      </div>
    </div>
    <div class="mt" style="margin-top:12px">
      ${posFiltrados.length? posFiltrados.map(p=>posRow(a,p)).join("")
        : buscaI&&c.pos.length? emptyState("Nada encontrado","Nenhum ativo desta área corresponde à busca.")
        : emptyState("Sem ativos nesta área","Adicione o primeiro para começar a acompanhar os juros.")}
    </div>
    ${aberto?`<div class="form-ativo">
      <form class="line" data-form="ativo" data-area="${esc(a.id)}">
        <div class="field"><label class="f">Tipo</label>
          <select name="tipo" data-taxa-sync>${ATIVOS.map(t=>`<option>${t}</option>`).join("")}</select></div>
        <div class="field" style="max-width:110px"><label class="f">Apelido (opc.)</label><input name="nome" placeholder="ex: CDB liquidez"></div>
        <div class="field" style="max-width:120px"><label class="f">Emissor (opc.)</label><input name="emissor" placeholder="ex: Banco Inter" title="Instituição emissora — usada no controle do limite do FGC"></div>
        <div class="field" style="max-width:130px"><label class="f">Valor aplicado</label>
          <div class="ingroup"><span>R$</span><input class="money" type="text" inputmode="decimal" name="valor" placeholder="0,00" required></div></div>
        <div class="field" style="max-width:96px"><label class="f">Taxa % a.a.</label>
          <input name="taxa" inputmode="decimal" value="${fmtPct(TAXA_SUGERIDA[ATIVOS[0]])}" title="Taxa efetiva anual estimada — bruta"></div>
        <div class="field"><label class="f">Aplicado em</label><input type="date" name="data" value="${iso(today())}"></div>
        <button class="btn gold sm" type="submit">${icon('plus',13)} Adicionar</button>
      </form>
      <div class="fnote">Taxa efetiva % a.a. estimada (ex.: CDB 105% do CDI ≈ 14,2). Para IPCA+, informe a taxa cheia (real + inflação esperada).</div>
    </div>`
    :`<button class="add-pos" data-act="abrir-form" data-area="${esc(a.id)}">${icon('plus',14)} Adicionar ativo</button>`}
  </section>`;
}
/* soma o valor atual de todos os ativos agrupado por TIPO (Tesouro Selic, CDB…), não por objetivo */
function composicaoPorTipo(){
  const porTipo={};
  state.areas.forEach(a=>a.ativos.forEach(x=>{ const p=ativoCalc(x); porTipo[x.tipo]=(porTipo[x.tipo]||0)+p.atual; }));
  return porTipo;
}
/* exposição ao FGC: soma o valor atual dos ativos cobertos (CDB/LCI-LCA/Poupança) por emissor */
function fgcExposicao(){
  const porEmissor={};
  state.areas.forEach(a=>a.ativos.forEach(x=>{
    if(!cobreFGC(x.tipo)) return;
    const atual=ativoCalc(x).atual;
    const key=(x.emissor&&x.emissor.trim())?x.emissor.trim():"";
    if(!porEmissor[key]) porEmissor[key]={emissor:key,total:0,n:0};
    porEmissor[key].total+=atual; porEmissor[key].n++;
  }));
  const lista=Object.values(porEmissor).sort((a,b)=>b.total-a.total);
  const totalFGC=lista.reduce((s,e)=>s+e.total,0);
  const excedentes=lista.filter(e=>e.emissor&&e.total>FGC_LIMITE);
  return {lista,totalFGC,excedentes};
}
function cardFGC(){
  const f=fgcExposicao();
  if(!f.lista.length) return "";
  const linha=e=>{
    const over=e.emissor&&e.total>FGC_LIMITE;
    const pct=Math.min(100,e.total/FGC_LIMITE*100);
    const nome=e.emissor||"(emissor não informado)";
    return `<div class="orc-row">
      <div class="orc-top">
        <span class="orc-nome">${esc(nome)}${e.emissor?'':' <span class="badge warn">informe p/ acompanhar</span>'}</span>
        <span class="orc-val"><b class="pv num ${over?'neg':''}">${brl(e.total)}</b> de ${brl0(FGC_LIMITE)}</span>
      </div>
      <div class="orc-bar"><i style="width:${pct.toFixed(1)}%;background:${over?'var(--neg)':'var(--accent)'}"></i></div>
      ${over?`<div class="orc-over">acima do limite do FGC em ${brl(e.total-FGC_LIMITE)} — o excedente neste emissor fica sem garantia</div>`:''}
    </div>`;
  };
  return `<section class="card col-12">
    <div class="row"><div class="k">${icon('shield')} Cobertura do FGC</div>
      ${f.excedentes.length?`<span class="badge out">${f.excedentes.length} emissor(es) acima do limite</span>`:`<span class="badge in">dentro do limite</span>`}</div>
    <div class="sub mt" style="margin-top:6px">O FGC garante até <b>${brl0(FGC_LIMITE)}</b> por CPF em cada instituição (CDB, LCI/LCA e Poupança). Concentrar mais que isso num banco deixa o excedente sem garantia se ele quebrar.</div>
    <div class="mt">${f.lista.map(linha).join("")}</div>
    ${f.totalFGC>FGC_TETO_GLOBAL?`<div class="orc-over" style="margin-top:8px">Sua soma coberta pelo FGC passou de ${brl0(FGC_TETO_GLOBAL)} — atenção ao teto global de R$ 1 mi por CPF a cada 4 anos.</div>`:''}
    <div class="fnote">Tesouro Direto (risco soberano) e fundos (patrimônio segregado) não entram nesta conta. Informe o emissor de cada CDB/LCI/LCA nos cards abaixo para o cálculo ficar completo.</div>
  </section>`;
}
function formNovaArea(){
  return `<section class="card col-12" style="padding:16px 20px">
    <div class="k" style="font-size:13px;margin-bottom:10px">${icon('plus')} Novo objetivo de investimento</div>
    <form class="line" data-form="nova-area">
      <div class="field grow"><label class="f">Nome</label><input name="nome" placeholder="ex: Viagem, Reforma…" maxlength="40" required></div>
      <div class="field" style="max-width:140px"><label class="f">Meta (opc.)</label>
        <div class="ingroup"><span>R$</span><input class="money" name="meta" inputmode="decimal" placeholder="0,00"></div></div>
      <div class="field"><label class="f">Data-alvo (opc.)</label><input type="date" name="data"></div>
      <button class="btn tonal sm" type="submit">${icon('plus',12)} Adicionar objetivo</button>
    </form>
  </section>`;
}
function viewInvest(){
  const ic=investCalc();
  return patrimonio({
    label:"Patrimônio investido",
    valor:ic.atual,
    chip:chipRend(ic.rend,ic.aplicado),
    extra:`${ic.areas.length} objetivo${ic.areas.length===1?'':'s'} · ${brl0(ic.metaTotal)} em metas`
  })
  + acoes("Novo ativo","plus")
  + `<div class="grid">
    <div class="col-12" style="display:flex;justify-content:flex-end">
      <input data-edit="busca-i" class="busca-inp" value="${esc(ui.buscaI||"")}" placeholder="buscar ativo por nome ou tipo…" style="width:100%;max-width:260px">
    </div>
    <section class="card col-6">
      <div class="k">${icon('pie')} Composição por objetivo</div>
      <div class="mt">${donutChart(ic.areas.map(x=>({label:x.a.nome,color:x.a.cor,val:x.sub})),"investido")}</div>
    </section>
    <section class="card col-6">
      <div class="k">${icon('pie')} Diversificação por tipo de ativo</div>
      <div class="mt">${donutChart(Object.entries(composicaoPorTipo()).map(([tipo,val])=>({label:tipo,color:TIPO_COR[tipo]||"#8a90a0",val})),"investido")}</div>
    </section>
    <section class="card col-12">
      <div class="k">${icon('target')} Progresso dos objetivos</div>
      <div class="minis mt" style="margin-top:20px">
        ${ic.areas.map(x=>`<div class="mi">${ring(x.pct,x.a.cor,64,true,"area-"+x.a.id+"-mini")}<span>${esc(x.a.nome)}</span></div>`).join("")}
      </div>
      <div class="hr"></div>
      <div class="metrics" style="margin:0">
        <div class="metric"><span class="l">Total aplicado</span><span class="v pv num"><span data-cu-id="inv-aplicado" data-cu="${ic.aplicado}">${brl(ic.aplicado)}</span></span></div>
        <div class="metric"><span class="l">Juros acumulados</span><span class="v pos pv num">+<span data-cu-id="inv-rend" data-cu="${ic.rend}">${brl(ic.rend)}</span> (${fmtPct(ic.rendPct)}%)</span></div>
        <div class="metric"><span class="l">Líquido se resgatar hoje</span><span class="v pv num est" title="Estimativa: IR pela tabela regressiva + IOF (<30 dias). Não considera custódia B3, marcação a mercado nem come-cotas exato.">≈ <span data-cu-id="inv-liquido" data-cu="${ic.liquido}">${brl(ic.liquido)}</span></span></div>
        <div class="metric"><span class="l">IR + IOF estimados</span><span class="v pv num est" title="Estimativa sobre o rendimento acumulado se resgatar hoje" style="color:${ic.atual-ic.liquido>EPS_CENTAVOS?'var(--red)':'var(--faint)'}">−${brl(ic.atual-ic.liquido)}</span></div>
      </div>
    </section>

    ${cardFGC()}

    ${ic.areas.map((x,i)=>areaCard(x.a,x, i===ic.areas.length-1 && ic.areas.length%2===1, i, ic.areas.length)).join("")}

    ${formNovaArea()}

    <section class="card col-12">
      <div class="k">${icon('trend')} Evolução do patrimônio total</div>
      <div class="mt">${patrimonioAreaChart()}</div>
      <div class="fnote">Registrado automaticamente a cada alteração — um ponto por mês, com o total de reserva + investimentos daquele período. A linha tracejada é uma projeção simples com base na variação média dos últimos meses — não considera eventos pontuais (um aporte grande, um resgate) nem é garantia de nada.</div>
    </section>

    <section class="col-12" style="padding:0 6px">
      <div class="fnote">Valores projetados com as taxas informadas por você — não é cotação nem considera marcação a mercado. O "líq." estima IR pela tabela regressiva (22,5% até 180 dias → 15% acima de 720) e IOF (&lt;30 dias) sobre o rendimento, como se você resgatasse hoje; LCI/LCA e Poupança são isentas; Fundos DI/RF têm come-cotas na prática, aqui aproximados pela tabela. Fez novo aporte num ativo? Atualize o valor aplicado e a data de aplicação.</div>
    </section>
  </div>`;
}

/* ===================== RENDA VARIÁVEL (Cripto + Risco na mesma aba — item 20) ===================== */
function segRV(){
  return `<div style="display:flex;justify-content:center;margin-bottom:14px">
    <div class="seg-toggle" role="tablist" aria-label="Tipo de renda variável">
      <button role="tab" aria-selected="${ui.rvView!=='risco'}" class="${ui.rvView!=='risco'?'on':''}" data-edit="rvview" data-v="cripto">Cripto</button>
      <button role="tab" aria-selected="${ui.rvView==='risco'}" class="${ui.rvView==='risco'?'on':''}" data-edit="rvview" data-v="risco">Ações &amp; FIIs</button>
    </div></div>`;
}
function viewVariavel(){
  return segRV() + (ui.rvView==="risco" ? viewRisco() : viewCripto());
}

/* ===================== MERCADO (vitrine — não são posições do usuário) ===================== */
function mercadoRow(item, tipo){
  const sigla=esc((item.simbolo||item.ticker||"").slice(0,4));
  const cor = tipo==="cripto"
    ? {bg:"color-mix(in srgb,var(--warn) 15%,var(--surface))", fg:"color-mix(in srgb,var(--warn) 70%,var(--ink))"}
    : {bg:"color-mix(in srgb,var(--accent) 13%,var(--surface))", fg:"color-mix(in srgb,var(--accent-strong) 85%,var(--ink))"};
  const up=item.var24h>=0;
  return `<div class="pos-row">
    <span class="avatar" style="background:${cor.bg};color:${cor.fg}">${sigla}</span>
    <div>
      <div class="nome">${esc(item.nome)}</div>
      <div class="detalhe">${esc(item.simbolo||item.ticker)}</div>
    </div>
    <div class="dir">
      <div class="atual pv num">${brl(item.preco)}</div>
      <div class="delta pv num${up?'':' neg'}">${up?'+':'−'}${fmtPct(Math.abs(item.var24h))}%</div>
    </div>
  </div>`;
}
function taxasReferenciaCard(){
  const t=simTaxas();
  return `<section class="card col-12">
    <div class="k">${icon('rows')} Referências de hoje</div>
    <div class="metrics mt">
      <div class="metric"><span class="l">Selic</span><span class="v num">${fmtTaxa(t.selic)}% a.a.</span></div>
      <div class="metric"><span class="l">CDI</span><span class="v num">${fmtTaxa(t.cdi)}% a.a.</span></div>
      <div class="metric"><span class="l">IPCA (12m)</span><span class="v num">${fmtTaxa(t.ipca)}%</span></div>
    </div>
    <div class="fnote">${taxasBCB.ts?`Banco Central (SGS), atualizado ${tempoDesde(taxasBCB.ts)}.`:"Taxas padrão — clique em \"Atualizar\" no menu Dados para buscar os valores oficiais."}</div>
  </section>`;
}
function viewMercado(){
  const m=mercado;
  const status = m.carregando ? "atualizando…"
    : !m.ts ? "ainda não buscado"
    : `${m.erro?"última busca falhou — mostrando o resultado anterior · ":""}atualizado ${tempoDesde(m.ts)}`;
  return `<div class="grid">
    <section class="card col-12">
      <div class="k">${icon('globe')} Mercado</div>
      <div class="sub mt">Uma vitrine do que está em alta agora — isto <b>não é o seu portfólio</b>, é só pra explorar. Cripto por valor de mercado (CoinGecko); uma seleção de ações e FIIs líquidos da B3 (brapi.dev). Preços podem ter atraso e não são o de execução na sua corretora; nada aqui é recomendação de compra ou venda.</div>
      <div class="mt" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <span class="sub">${esc(status)}</span>
        <button class="btn tonal sm" data-act="atualizar-mercado">${icon('trend',13)} Atualizar</button>
      </div>
    </section>

    ${taxasReferenciaCard()}

    <section class="card col-12 pad0">
      <div style="padding:18px 20px 0"><div class="k">${icon('trend')} Criptomoedas em destaque<span class="cnt">por valor de mercado</span></div></div>
      <div class="mt" style="margin-top:12px">
        ${m.cripto.length ? m.cripto.map(c=>mercadoRow(c,"cripto")).join("")
          : emptyState(m.carregando?"Buscando…":"Sem dados ainda","Clique em \"Atualizar\" para buscar as cotações.")}
      </div>
    </section>

    <section class="card col-12 pad0">
      <div style="padding:18px 20px 0"><div class="k">${icon('rows')} Ações &amp; FIIs em destaque<span class="cnt">seleção B3</span></div></div>
      <div class="mt" style="margin-top:12px">
        ${m.acoes.length ? m.acoes.map(a=>mercadoRow(a,"acao")).join("")
          : emptyState(m.carregando?"Buscando…":"Sem dados ainda","Clique em \"Atualizar\" para buscar as cotações.")}
      </div>
    </section>
  </div>`;
}

/* retorno anualizado de uma posição (cripto/risco) — segunda linha discreta sob o retorno total,
   só aparece com histórico suficiente pra não virar ruído (ver retornoAnualizado em 20-utils.js) */
function anualizadoTag(p,dataCompra){
  if(!p.temCotacao||p.aplicado<=0) return "";
  const a=retornoAnualizado(p.rend/p.aplicado*100,dataCompra);
  if(a==null) return "";
  return `<div class="pv num" style="font-size:10.5px;color:var(--faint);margin-top:1px">${a>=0?'+':'−'}${fmtPct(Math.abs(a))}% a.a.</div>`;
}
/* ===================== CRIPTO ===================== */
const fmtQtd = n => (isFinite(n)?n:0).toLocaleString("pt-BR",{minimumFractionDigits:0,maximumFractionDigits:8});
function cryptoRow(p,carregando){
  const x=p.x, moeda=CRIPTO_POR_SIMBOLO[x.simbolo]||{s:x.simbolo,n:x.simbolo};
  return `<div class="pos-row">
    <span class="avatar" style="background:color-mix(in srgb,var(--warn) 15%,var(--surface));color:color-mix(in srgb,var(--warn) 70%,var(--ink))">${esc(x.simbolo.slice(0,4))}</span>
    <div>
      <div class="nome">${esc(moeda.n)} <span class="muted" style="font-weight:500">${esc(x.simbolo)}</span></div>
      <div class="detalhe">
        <input ${ieAttrs('cq','cripto-qtd',x.id)} inputmode="decimal" value="${fmtQtd(x.qtd)}" style="width:86px" class="pv"> unid. ·
        R$&nbsp;<input ${ieAttrs('cp','cripto-preco',x.id)} inputmode="decimal" value="${fmtMoney(x.precoCompra)}" style="width:82px" class="pv"> preço médio ·
        desde <input type="date" ${ieAttrs('cd','cripto-data',x.id)} value="${esc(x.data)}" style="width:118px">
      </div>
    </div>
    <div class="dir">
      <div class="atual pv num${carregando?' shimmer':''}">${brl(p.atual)}</div>
      ${p.temCotacao?`<div class="delta pv num ${p.rend<0?'neg':''}">${p.rend>=0?'+':'−'}${brl(Math.abs(p.rend))} · ${p.aplicado>0?fmtPct(Math.abs(p.rend/p.aplicado*100)):0}%</div>`
        :`<div class="delta" style="color:var(--faint)">sem cotação ainda</div>`}
      ${anualizadoTag(p,x.data)}
    </div>
    <button class="del" data-del="cripto" data-id="${esc(x.id)}" aria-label="Remover posição" title="Remover">${icon('x',12)}</button>
  </div>`;
}
function formNovaCripto(){
  return `<section class="card col-12" style="padding:16px 20px">
    <div class="k" style="font-size:13px;margin-bottom:10px">${icon('plus')} Nova posição em cripto</div>
    <form class="line" data-form="cripto">
      <div class="field"><label class="f">Moeda</label>
        <select name="simbolo">${CRIPTO_MOEDAS.map(c=>`<option value="${c.s}">${esc(c.n)} (${c.s})</option>`).join("")}</select></div>
      <div class="field" style="max-width:130px"><label class="f">Quantidade</label><input name="qtd" inputmode="decimal" placeholder="0,00" required></div>
      <div class="field" style="max-width:150px"><label class="f">Preço médio de compra</label>
        <div class="ingroup"><span>R$</span><input class="money" name="preco" inputmode="decimal" placeholder="0,00" required></div></div>
      <div class="field"><label class="f">Comprado em</label><input type="date" name="data" value="${iso(today())}"></div>
      <button class="btn gold sm" type="submit">${icon('plus',13)} Adicionar</button>
    </form>
  </section>`;
}
function badgeCotacao(st){
  if(st.carregando) return "atualizando cotação…";
  if(!st.ts) return "cotação ainda não buscada";
  return `cotação ${st.erro?'desatualizada (última busca falhou)':'atualizada'} ${tempoDesde(st.ts)}`;
}
function viewCripto(){
  const cc=criptoCalc(), st=cotacoesStatus.cripto;
  return patrimonio({
    label:"Patrimônio em criptomoedas",
    valor:cc.atual,
    chip:chipRend(cc.rend,cc.aplicado),
    extra:`${cc.pos.length} posiç${cc.pos.length===1?'ão':'ões'}`
  })
  + `<div class="grid">
    <div class="col-12" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <span class="sub">${badgeCotacao(st)} · fonte: CoinGecko</span>
      <button class="btn tonal sm" data-act="atualizar-cripto">${icon('trend',13)} Atualizar cotação</button>
    </div>
    ${cc.pos.length?`<section class="card col-12">
      <div class="k">${icon('pie')} Composição por moeda</div>
      <div class="mt">${donutChart(cc.pos.map((p,i)=>({label:p.x.simbolo,color:PALETA_AURORA[i%PALETA_AURORA.length],val:p.atual})),"em cripto")}</div>
    </section>`:''}
    <section class="card col-12 pad0">
      <div style="padding:18px 20px 0"><div class="k">${icon('rows')} Posições<span class="cnt">${cc.pos.length}</span></div></div>
      <div class="scroll mt" style="margin-top:12px;max-height:440px">
        ${cc.pos.length? cc.pos.map(p=>cryptoRow(p,st.carregando)).join("") : emptyState("Sem posições em cripto","Adicione sua primeira moeda para acompanhar a cotação.")}
      </div>
    </section>
    ${formNovaCripto()}
    <section class="col-12" style="padding:0 6px">
      <div class="fnote">Cotação em BRL buscada da CoinGecko (API pública) ao abrir o app e a cada poucos minutos enquanto a aba estiver aberta — não é o preço exato de execução em nenhuma corretora, que cobra spread/taxas à parte. Cripto tem alta volatilidade e nenhuma garantia (não é coberta pelo FGC); isto é só um registro do seu patrimônio, não uma recomendação de compra ou venda.</div>
    </section>
  </div>`;
}

/* ===================== RISCO (ações, FIIs, ETFs) ===================== */
function riscoRow(p,carregando){
  const x=p.x;
  return `<div class="pos-row">
    <span class="avatar" style="background:color-mix(in srgb,var(--neg) 13%,var(--surface));color:color-mix(in srgb,var(--neg) 65%,var(--ink))">${esc(x.ticker.slice(0,4))}</span>
    <div>
      <div class="nome">${esc(x.ticker)} <span class="muted" style="font-weight:500">${esc(x.tipo)}</span></div>
      <div class="detalhe">
        <input ${ieAttrs('rq','risco-qtd',x.id)} inputmode="decimal" value="${fmtQtd(x.qtd)}" style="width:70px" class="pv"> cotas ·
        R$&nbsp;<input ${ieAttrs('rp','risco-preco',x.id)} inputmode="decimal" value="${fmtMoney(x.precoCompra)}" style="width:80px" class="pv"> preço médio ·
        desde <input type="date" ${ieAttrs('rd','risco-data',x.id)} value="${esc(x.data)}" style="width:118px">
      </div>
    </div>
    <div class="dir">
      <div class="atual pv num${carregando?' shimmer':''}">${brl(p.atual)}</div>
      ${p.temCotacao?`<div class="delta pv num ${p.rend<0?'neg':''}">${p.rend>=0?'+':'−'}${brl(Math.abs(p.rend))} · ${p.aplicado>0?fmtPct(Math.abs(p.rend/p.aplicado*100)):0}%</div>`
        :`<div class="delta" style="color:var(--faint)">sem cotação ainda</div>`}
      ${anualizadoTag(p,x.data)}
    </div>
    <button class="del" data-del="risco" data-id="${esc(x.id)}" aria-label="Remover posição" title="Remover">${icon('x',12)}</button>
  </div>`;
}
function formNovoRisco(){
  return `<section class="card col-12" style="padding:16px 20px">
    <div class="k" style="font-size:13px;margin-bottom:10px">${icon('plus')} Nova posição de risco</div>
    <form class="line" data-form="risco">
      <div class="field" style="max-width:110px"><label class="f">Ticker</label><input name="ticker" placeholder="ex: PETR4" maxlength="12" required style="text-transform:uppercase"></div>
      <div class="field"><label class="f">Tipo</label><select name="tipo">${TIPO_RISCO.map(t=>`<option>${t}</option>`).join("")}</select></div>
      <div class="field" style="max-width:110px"><label class="f">Quantidade</label><input name="qtd" inputmode="decimal" placeholder="0" required></div>
      <div class="field" style="max-width:150px"><label class="f">Preço médio de compra</label>
        <div class="ingroup"><span>R$</span><input class="money" name="preco" inputmode="decimal" placeholder="0,00" required></div></div>
      <div class="field"><label class="f">Comprado em</label><input type="date" name="data" value="${iso(today())}"></div>
      <button class="btn gold sm" type="submit">${icon('plus',13)} Adicionar</button>
    </form>
  </section>`;
}
function viewRisco(){
  const rc=riscoCalc(), st=cotacoesStatus.risco;
  return patrimonio({
    label:"Patrimônio em ativos de risco",
    valor:rc.atual,
    chip:chipRend(rc.rend,rc.aplicado),
    extra:`${rc.pos.length} posiç${rc.pos.length===1?'ão':'ões'}`
  })
  + `<div class="grid">
    <div class="col-12" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <span class="sub">${badgeCotacao(st)} · fonte: brapi.dev (B3)</span>
      <button class="btn tonal sm" data-act="atualizar-risco">${icon('trend',13)} Atualizar cotação</button>
    </div>
    ${rc.pos.length?`<section class="card col-12">
      <div class="k">${icon('pie')} Composição por ativo</div>
      <div class="mt">${donutChart(rc.pos.map((p,i)=>({label:p.x.ticker,color:PALETA_AURORA[i%PALETA_AURORA.length],val:p.atual})),"em risco")}</div>
    </section>`:''}
    <section class="card col-12 pad0">
      <div style="padding:18px 20px 0"><div class="k">${icon('rows')} Posições<span class="cnt">${rc.pos.length}</span></div></div>
      <div class="scroll mt" style="margin-top:12px;max-height:440px">
        ${rc.pos.length? rc.pos.map(p=>riscoRow(p,st.carregando)).join("") : emptyState("Sem ativos de risco cadastrados","Adicione uma ação, FII ou ETF para acompanhar a cotação.")}
      </div>
    </section>
    ${formNovoRisco()}
    <section class="col-12" style="padding:0 6px">
      <div class="fnote">Cotação de ações e FIIs da B3 buscada via brapi.dev (API pública) ao abrir o app e periodicamente enquanto a aba estiver aberta; se a busca falhar (limite de uso da API gratuita), o preço da última cotação conhecida é mantido e você pode digitar um valor manualmente. Renda variável não tem garantia do FGC e pode perder valor; isto é apenas um registro do seu patrimônio, não uma recomendação de investimento.</div>
    </section>
  </div>`;
}

/* ===================== FLUXO ===================== */
function fluxoCalc(mes){
  const L=state.lancamentos.filter(l=>monthKey(l.data)===mes);
  const entradas=L.filter(l=>l.tipo==="entrada").reduce((s,l)=>s+num(l.valor),0);
  const saidas=L.filter(l=>l.tipo==="saida").reduce((s,l)=>s+num(l.valor),0);
  const porCat={}; catNomes().forEach(c=>porCat[c]=0);
  L.filter(l=>l.tipo==="saida").forEach(l=>{
    const cat=catExiste(l.categoria)?l.categoria:"Outros";
    porCat[cat]+=num(l.valor);
  });
  return {L,entradas,saidas,saldo:entradas-saidas,porCat};
}
/* quanto da renda do mês virou patrimônio (aportes na reserva + valor aplicado em investimentos) */
function poupancaCalc(mes){
  const entradas=fluxoCalc(mes).entradas;
  const rApp=state.reserva.aportes.filter(a=>monthKey(a.data)===mes).reduce((s,a)=>s+Math.max(0,num(a.valor)),0);
  const iApp=state.areas.flatMap(a=>a.ativos).filter(x=>monthKey(x.data)===mes).reduce((s,x)=>s+num(x.valor),0);
  const poupado=rApp+iApp;
  /* taxa = % da RENDA do mês que virou patrimônio; capada em 100% (guardar mais que a renda significa
     usar dinheiro de outros meses, não economia da renda atual — evita % absurda com renda ~0) */
  const taxaBruta=entradas>0?poupado/entradas*100:0;
  const taxa=Math.min(100,taxaBruta);
  return {poupado,entradas,taxa,taxaBruta,acima:taxaBruta>100,rApp,iApp};
}
function mesesComDados(){
  const set=new Set(state.lancamentos.map(l=>monthKey(l.data)));
  set.add(ui.mes); set.add(curMonth());
  return [...set].sort().reverse();
}
/* compara a categoria de maior variação de gasto vs. o mês anterior com dados */
function insightCategoria(mes){
  const meses=mesesComDados();               // mais recente primeiro
  const pos=meses.indexOf(mes);
  const prevMes=pos>=0?meses[pos+1]:null;
  if(!prevMes) return null;
  const cur=fluxoCalc(mes).porCat, prev=fluxoCalc(prevMes).porCat;
  let best=null;
  catNomes().forEach(cat=>{
    const delta=cur[cat]-prev[cat];
    if((prev[cat]>0||cur[cat]>0) && (!best||Math.abs(delta)>Math.abs(best.delta))) best={cat,delta};
  });
  if(!best || Math.abs(best.delta)<1) return null;
  return {...best, prevMes};
}
/* ritmo de gasto do mês CORRENTE: se continuar gastando nesse passo, quando cada categoria estoura o limite?
   Só para categorias com limite definido, ainda não estouradas (a barra vermelha já cobre o estouro). */
function ritmoOrcamento(mes,porCat){
  if(mes!==curMonth()) return [];
  const d=today(), diaAtual=d.getDate();
  const dim=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
  if(diaAtual<RITMO_DIA_MIN||diaAtual>=dim) return [];  // cedo demais p/ projetar, ou mês praticamente fechado
  const avisos=[];
  catNomes().forEach(cat=>{
    const lim=num(state.orcamentos[cat])||0, gasto=porCat[cat];
    if(lim<=0||gasto<=0||gasto>lim) return;
    const proj=gasto/diaAtual*dim;                     // projeção linear até o fim do mês
    if(proj>lim*RITMO_FOLGA_PCT){                       // folga p/ não alarmar à toa
      avisos.push({cat, proj, diaEstouro:Math.min(dim,Math.ceil(lim/(gasto/diaAtual)))});
    }
  });
  return avisos;
}
/* sugestão de alocação da sobra do mês por prioridade (reserva abaixo do ideal + objetivos em aberto),
   proporcional à necessidade mensal de cada um — só sugestão, nada é lançado automaticamente */
function sugestaoAlocacao(sobra){
  if(sobra<=0) return {dest:[],livre:0};
  const dest=[];
  const ri=reservaIdealCalc();
  if(ri.n>0 && ri.alvos[6]>ri.atual)
    dest.push({label:state.reserva.nome, cor:"var(--accent)", necessidade:(ri.alvos[6]-ri.atual)/6});
  state.areas.forEach(a=>{
    const c=areaCalc(a);
    if(!c.vencida && c.falta>0 && c.mensal>0) dest.push({label:a.nome, cor:a.cor, necessidade:c.mensal});
  });
  const total=dest.reduce((s,d)=>s+d.necessidade,0);
  if(total<=0) return {dest:[],livre:sobra};
  const factor=Math.min(1, sobra/total);
  const alocado=dest.map(d=>({...d, valor:d.necessidade*factor})).sort((a,b)=>b.valor-a.valor);
  return {dest:alocado, livre:Math.max(0,sobra-total)};
}
function donut(porCat){
  return donutChart(catNomes().map(c=>({label:c,color:catCor(c),val:porCat[c]||0})), "saídas");
}
function monthBars(){
  const meses=mesesComDados().slice(0,6).reverse();
  const data=meses.map(m=>({m,...fluxoCalc(m)}));
  const max=Math.max(1,...data.map(d=>Math.max(d.entradas,d.saidas)));
  return `<div class="gbars">${data.map(d=>`
    <div class="gcol">
      <div class="gpair">
        <div class="gb" title="Entradas · ${brl(d.entradas)}"><div class="gfill in" style="height:${(d.entradas/max*100).toFixed(1)}%"></div></div>
        <div class="gb" title="Saídas · ${brl(d.saidas)}"><div class="gfill out" style="height:${(d.saidas/max*100).toFixed(1)}%"></div></div>
      </div>
      <div class="glbl">${monthLabel(d.m)}</div>
      <div class="gnet num pv ${d.saldo>=0?'pos':'neg'}">${brl0(d.saldo)}</div>
    </div>`).join("")}</div>
    <div class="gleg"><span><i class="sw" style="background:var(--green)"></i>Entradas</span>
      <span><i class="sw" style="background:var(--red)"></i>Saídas</span>
      <span class="muted">saldo abaixo de cada mês</span></div>`;
}
function orcamentoRow(cat,gasto){
  const lim=num(state.orcamentos[cat])||0;
  const pct=lim>0?Math.min(100,gasto/lim*100):0;
  const over=lim>0&&gasto>lim;
  const cor=catCor(cat);
  return `<div class="orc-row">
    <div class="orc-top">
      <span class="orc-nome" style="color:${cor}">${esc(cat)}</span>
      <span class="orc-val"><b class="pv num ${over?'neg':''}">${brl(gasto)}</b> de R$
        <input class="inline-edit money" data-edit="orc-limite" data-id="${esc(cat)}" value="${fmtMoney(lim)}" style="width:74px" inputmode="decimal" placeholder="sem limite"></span>
    </div>
    <div class="orc-bar"><i style="width:${lim>0?pct.toFixed(1):0}%;background:${over?'var(--red)':cor}"></i></div>
    ${over?`<div class="orc-over">excedeu em ${brl(gasto-lim)}</div>`:''}
  </div>`;
}
/* botões de reordenar (‹ ›) — mover um item para antes/depois na lista; nas pontas ficam desabilitados */
function reorderBtns(act,id,idx,total){
  if(total<2) return "";
  const b=(dir,ic,lbl,dis)=>`<button data-act="${act}" data-id="${esc(id)}" data-dir="${dir}" aria-label="${lbl}" title="${lbl}"${dis?' disabled':''} style="border:0;background:none;cursor:${dis?'default':'pointer'};color:var(--faint);padding:2px;display:inline-flex;border-radius:6px;opacity:${dis?.3:1}">${icon(ic,12)}</button>`;
  return b(-1,'chevL','Mover para antes',idx<=0)+b(1,'chevR','Mover para depois',idx>=total-1);
}
/* linha de gerenciamento de uma categoria: reordenar, renomear, cor, essencial, excluir (exceto "Outros") */
function categoriaManagerRow(cat,idx,total){
  const del= cat.nome!=="Outros" ? `<button data-del="categoria" data-id="${esc(cat.nome)}" aria-label="Remover categoria" title="Remover categoria" style="border:0;background:none;cursor:pointer;color:var(--faint);padding:2px;display:inline-flex;border-radius:6px">${icon('x',11)}</button>` : '';
  return `<span class="pill" style="gap:7px;background:color-mix(in srgb,${cat.cor} 13%,var(--surface))">
    <input type="color" data-edit="cat-cor" data-id="${esc(cat.nome)}" value="${cat.cor}" style="width:16px;height:16px;padding:0;border:0;background:none;cursor:pointer">
    <input class="inline-edit" data-edit="cat-nome" data-id="${esc(cat.nome)}" value="${esc(cat.nome)}" style="width:${Math.max(60,cat.nome.length*7.2+10)}px;font-size:12px" ${cat.nome==="Outros"?'title="\\"Outros\\" não pode ser renomeada" disabled':''}>
    <label style="display:flex;align-items:center;gap:3px;font-size:11px;color:var(--dim);cursor:pointer" title="Conta como despesa essencial no cálculo da reserva ideal">
      <input type="checkbox" data-edit="cat-essencial" data-id="${esc(cat.nome)}" ${cat.essencial?'checked':''} style="width:auto;height:auto"> essencial</label>
    ${reorderBtns('cat-move',cat.nome,idx,total)}${del}
  </span>`;
}
function formNovaCategoria(){
  return `<form class="line mt" data-form="nova-categoria" style="margin-top:10px">
    <div class="field grow" style="max-width:200px"><label class="f">Nova categoria</label><input name="nome" placeholder="ex: Lazer" maxlength="30" required></div>
    <label class="f" style="display:flex;align-items:center;gap:6px;height:42px;cursor:pointer;font-weight:500">
      <input type="checkbox" name="essencial" style="width:auto;height:auto"> essencial</label>
    <button class="btn tonal sm" type="submit">${icon('plus',12)} Adicionar categoria</button>
  </form>`;
}
function recorrentesPendentes(mes){
  return state.recorrentes.filter(r=>!state.lancamentos.some(l=>l.origemRecorrente===r.id && monthKey(l.data)===mes));
}
function grupoLabel(d){
  const dias=daysUntil(d);
  if(dias===0) return "Hoje";
  if(dias===-1) return "Ontem";
  return localDate(d).toLocaleDateString("pt-BR",{weekday:"short",day:"numeric",month:"short"}).replace(/\./g,"");
}
/* paginação leve: limita a renderização inicial das listas longas + botão "carregar mais" (item 3) */
let histLimite=150, aporteLimite=80;
function histRows(){
  let hist=[...state.lancamentos].sort((a,b)=>a.data<b.data?1:-1);
  if(ui.fTipo!=="todos") hist=hist.filter(l=>l.tipo===ui.fTipo);
  if(ui.fCat!=="todas") hist=hist.filter(l=>l.tipo==="saida"&&l.categoria===ui.fCat);
  if(ui.busca.trim()){ const q=ui.busca.toLowerCase(); hist=hist.filter(l=>(l.descricao||"").toLowerCase().includes(q)||(l.categoria||"").toLowerCase().includes(q)); }
  if(!hist.length) return emptyState("Nenhum lançamento encontrado","Ajuste os filtros ou registre um novo lançamento.");
  const oculto=Math.max(0,hist.length-histLimite);
  if(oculto>0) hist=hist.slice(0,histLimite);
  let out="", lastDay=null;
  hist.forEach(l=>{
    if(l.data!==lastDay){ out+=`<div class="grupo-dia">${grupoLabel(l.data)}</div>`; lastDay=l.data; }
    const ent=l.tipo==="entrada";
    const cat=catExiste(l.categoria)?l.categoria:"Outros";
    const cor=ent?null:catCor(cat);
    out+=`<div class="ext-row">
      <span class="icone" style="${ent?'background:var(--green-soft);color:var(--green)':`background:color-mix(in srgb,${cor} 14%,var(--surface));color:${cor}`}">${ent?icon('arrowDown',16):esc(cat.slice(0,2).toUpperCase())}</span>
      <div>
        <input class="desc inline-edit" ${ieAttrs('ln','lanc-descricao',l.id)} value="${esc(l.descricao||'')}" placeholder="${ent?'Entrada':esc(cat)}">
        <div class="sub2">
          ${ent?`<span class="badge in" style="padding:1px 8px">entrada</span>`
            :`<select ${ieAttrs('lc','lanc-cat',l.id)} style="color:${cor};font-weight:600">${catNomes().map(cc=>`<option ${cc===cat?'selected':''}>${cc}</option>`).join("")}</select>`}
          <input type="date" ${ieAttrs('ld','lanc-data',l.id)} value="${esc(l.data)}">
        </div>
      </div>
      <div class="valor-l"><input class="pv num ${ent?'entrada':''}" ${ieAttrs('lv','lanc-valor',l.id)} inputmode="decimal" value="${(ent?'+':'−')+fmtMoney(num(l.valor))}"></div>
      <button class="del" data-del="lanc" data-id="${esc(l.id)}" aria-label="Remover lançamento" title="Remover">${icon('x',12)}</button>
    </div>`;
  });
  if(oculto>0) out+=`<button class="add-pos" data-act="mais-hist">${icon('arrowDown',13)} Carregar mais ${oculto} lançamento${oculto===1?'':'s'}</button>`;
  return out;
}
function refreshHist(){
  const tb=$("#histList"); if(tb) tb.innerHTML=histRows();
  document.querySelectorAll(".chip[data-edit='ftipo']").forEach(ch=>ch.classList.toggle("on",ch.dataset.v===ui.fTipo));
}
function recorrenteChip(r){
  return `<span class="pill" style="gap:8px">${esc(r.descricao||r.categoria||(r.tipo==='entrada'?'Entrada':'Saída'))} · <b class="pv num">${brl(r.valor)}</b> · dia ${r.dia}
    <button data-del="recorrente" data-id="${esc(r.id)}" aria-label="Remover recorrente" title="Remover" style="border:0;background:none;cursor:pointer;color:var(--faint);display:inline-flex;padding:0">${icon('x',11)}</button></span>`;
}
/* banner de sugestão de alocação da sobra do mês (prioridade reserva/objetivos) */
function bannerSugestaoSobra(sobra){
  if(sobra<=0) return "";
  const aloc=sugestaoAlocacao(sobra);
  return `<section class="col-12" style="padding:0">
    <div class="banner" style="flex-direction:column;align-items:stretch">
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
        <div class="bulb">${icon('bulb',17)}</div>
        <div><b>Sobra de ${monthLabel(ui.mes)}:</b></div>
        <div class="amt pv num">${brl(sobra)}</div>
        <div class="muted" style="flex:1;min-width:180px;font-size:12.5px">Nada é lançado automaticamente — é só um guia de prioridade.</div>
        <button class="btn tonal sm" data-goto="reserva">${icon('arrowR',12)} Reserva</button>
        <button class="btn tonal sm" data-goto="invest">${icon('arrowR',12)} Investimentos</button>
      </div>
      ${aloc.dest.length? `<div style="display:flex;gap:8px;flex-wrap:wrap;padding-left:50px;margin-top:12px">
        ${aloc.dest.map(d=>`<span class="pill" style="background:color-mix(in srgb,${d.cor} 15%,var(--surface));color:color-mix(in srgb,${d.cor} 72%,var(--ink))">${esc(d.label)} <b class="pv num">${brl(d.valor)}</b></span>`).join("")}
        ${aloc.livre>0.5?`<span class="pill">livre p/ você escolher <b class="pv num">${brl(aloc.livre)}</b></span>`:""}
      </div>` : ""}
    </div></section>`;
}
/* faixa de estatísticas do mês + seletor de mês */
function statsFluxo(c,pc,meses){
  return `<section class="card col-12">
    <div class="stats">
      <div class="st"><div class="l">Entradas</div><div class="v pos pv num">${brl(c.entradas)}</div></div>
      <div class="st"><div class="l">Saídas</div><div class="v pv num">${brl(c.saidas)}</div></div>
      <div class="st"><div class="l">Saldo</div><div class="v pv num ${c.saldo>=0?'pos':'neg'}">${brl(c.saldo)}</div></div>
      <div class="st"><div class="l">Taxa de poupança</div><div class="v pv num ${pc.taxa>=20?'pos':''}" title="${brl(pc.poupado)} guardados (reserva + investimentos) de ${brl(pc.entradas)} recebidos${pc.acima?' — guardou mais que a renda do mês (usando dinheiro de outros meses)':''}">${fmtPct(pc.taxa)}%${pc.acima?'+':''}</div></div>
      <select id="mesSel" data-edit="mes" style="width:150px">
        ${meses.map(m=>`<option value="${m}" ${m===ui.mes?"selected":""}>${monthLabel(m)}</option>`).join("")}
      </select>
    </div>
  </section>`;
}
function formNovoLancamento(){
  return `<section class="card col-12" id="form-card">
    <div class="k">${icon('plus')} Novo lançamento</div>
    <form class="line mt" data-form="lanc">
      <div class="field"><label class="f">Tipo</label>
        <select name="tipo" id="lancTipo"><option value="entrada">Entrada</option><option value="saida" selected>Saída</option></select></div>
      <div class="field"><label class="f">Data</label><input type="date" name="data" value="${iso(today())}" required></div>
      <div class="field grow"><label class="f">Valor</label>
        <div class="ingroup"><span>R$</span><input class="money" type="text" inputmode="decimal" name="valor" placeholder="0,00" required></div></div>
      <div class="field" id="catField"><label class="f">Categoria</label>
        <select name="categoria">${catNomes().map(c=>`<option>${c}</option>`).join("")}</select></div>
      <div class="field grow"><label class="f">Descrição (opc.)</label><input name="descricao" placeholder="ex: salário, mercado…"></div>
      <div class="field" id="parcelasField" style="max-width:88px"><label class="f">Parcelas</label>
        <input type="number" name="parcelas" min="1" max="60" step="1" value="1" title="Divide o valor em N lançamentos mensais"></div>
      <label class="f" style="display:flex;align-items:center;gap:6px;height:42px;cursor:pointer;font-weight:500">
        <input type="checkbox" name="recorrente" style="width:auto;height:auto"> repetir todo mês</label>
      <button class="btn gold" type="submit">${icon('plus',13)} Lançar</button>
    </form>
  </section>`;
}
function bannerRecorrentesPendentes(pend){
  if(!pend.length) return "";
  return `<section class="col-12" style="padding:0">
    <div class="banner">
      <div class="bulb">${icon('calendar',17)}</div>
      <div><b>${pend.length} lançamento${pend.length===1?'':'s'} recorrente${pend.length===1?'':'s'} pendente${pend.length===1?'':'s'} em ${monthLabel(ui.mes)}</b></div>
      <div class="muted" style="flex:1;min-width:180px;font-size:12.5px">${pend.map(r=>esc(r.descricao||r.categoria)).join(", ")}</div>
      <button class="btn tonal sm" data-act="add-recorrentes">${icon('plus',12)} Adicionar todos</button>
    </div></section>`;
}
function cardGastos(c,insight){
  return `<section class="card col-5">
    <div class="row"><div class="k">${icon('pie')} Gastos</div>
      <div class="seg-toggle"><button class="${ui.fluxoView==='cat'?'on':''}" data-edit="view" data-v="cat">Categorias</button>
        <button class="${ui.fluxoView==='mes'?'on':''}" data-edit="view" data-v="mes">Meses</button></div></div>
    <div class="mt" style="margin-top:18px">${ui.fluxoView==='cat'? donut(c.porCat) : monthBars()}</div>
    ${ui.fluxoView==='cat'&&insight? `<div class="fnote">${insight.delta>0?'⬆':'⬇'} <b style="color:var(--ink)">${esc(insight.cat)}</b> ${insight.delta>0?'subiu':'caiu'} ${brl(Math.abs(insight.delta))} vs. ${monthLabel(insight.prevMes)}.</div>` : ""}
  </section>`;
}
function cardExtrato(){
  return `<section class="card col-7 pad0">
    <div style="padding:18px 20px 10px">
      <div class="k" style="margin-bottom:12px">${icon('rows')} Extrato</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        ${["todos","entrada","saida"].map(t=>`<span class="chip ${ui.fTipo===t?'on':''}" data-edit="ftipo" data-v="${t}" tabindex="0" role="button">${t==='todos'?'Todos':t==='entrada'?'Entradas':'Saídas'}</span>`).join("")}
        <select id="fcatSel" data-edit="fcat" style="width:auto;height:32px;padding:0 28px 0 12px;font-size:12px;border-radius:999px">
          <option value="todas">Todas categorias</option>${catNomes().map(c=>`<option value="${c}" ${ui.fCat===c?'selected':''}>${c}</option>`).join("")}</select>
        <input data-edit="busca" id="buscaInp" value="${esc(ui.busca)}" placeholder="buscar…" style="width:auto;flex:1;min-width:110px;height:32px;font-size:12px;border-radius:999px">
      </div>
    </div>
    <div class="scroll" style="max-height:380px;padding-bottom:8px"><div id="histList">${histRows()}</div></div>
  </section>`;
}
function cardOrcamento(c){
  return `<section class="card col-5">
    <div class="k">${icon('target')} Orçamento por categoria</div>
    <div class="mt">${catNomes().map(cat=>orcamentoRow(cat,c.porCat[cat])).join("")}</div>
    ${ritmoOrcamento(ui.mes,c.porCat).map(av=>`<div class="fnote" style="color:var(--warn)">⚠ No ritmo atual, <b style="color:inherit">${esc(av.cat)}</b> estoura o limite por volta do dia ${av.diaEstouro} (projeção: <span class="pv num">${brl(av.proj)}</span> no mês).</div>`).join("")}
    <div class="hr"></div>
    <div class="k" style="font-size:13px">Categorias</div>
    <div class="mt" style="display:flex;flex-wrap:wrap;gap:8px">${state.categorias.map((c,i)=>categoriaManagerRow(c,i,state.categorias.length)).join("")}</div>
    ${formNovaCategoria()}
    <div class="fnote">Defina um limite mensal por categoria (opcional) — a barra fica vermelha ao ultrapassar.</div>
  </section>`;
}
function cardRecorrentes(){
  if(!state.recorrentes.length) return "";
  return `<section class="card col-12">
    <div class="k">${icon('calendar')} Lançamentos recorrentes<span class="cnt">${state.recorrentes.length}</span></div>
    <div class="mt" style="display:flex;flex-wrap:wrap;gap:8px">${state.recorrentes.map(recorrenteChip).join("")}</div>
    <div class="fnote">Marcados como "repetir todo mês" ao criar um lançamento. Remover aqui não apaga lançamentos já criados.</div>
  </section>`;
}
/* linha de uma regra de categorização: texto que aparece na descrição → categoria */
function regraRow(r,i){
  return `<span class="pill" style="gap:7px">contém
    <input class="inline-edit" data-edit="regra-contem" data-id="${i}" value="${esc(r.contem)}" style="width:${Math.max(70,r.contem.length*7.2+10)}px;font-size:12px" placeholder="texto">→
    <select data-edit="regra-cat" data-id="${i}" style="height:26px;font-size:12px;padding:0 22px 0 8px">${catNomes().map(c=>`<option ${c===r.categoria?'selected':''}>${esc(c)}</option>`).join("")}</select>
    <button data-del="regra" data-id="${i}" aria-label="Remover regra" title="Remover regra" style="border:0;background:none;cursor:pointer;color:var(--faint);padding:2px;display:inline-flex;border-radius:6px">${icon('x',11)}</button>
  </span>`;
}
function cardRegras(){
  return `<section class="card col-12">
    <div class="k">${icon('rows')} Regras de categorização<span class="cnt">${state.regras.length}</span></div>
    <div class="sub mt" style="margin-top:6px">Ao importar um extrato do banco, cada saída cuja descrição contém o texto abaixo já entra na categoria certa, sem você marcar uma a uma.</div>
    ${state.regras.length?`<div class="mt" style="display:flex;flex-wrap:wrap;gap:8px">${state.regras.map(regraRow).join("")}</div>`:''}
    <form class="line mt" data-form="nova-regra" style="margin-top:12px">
      <div class="field grow" style="max-width:200px"><label class="f">Se a descrição contém…</label><input name="contem" placeholder="ex: IFOOD, UBER, NETFLIX" maxlength="60" required></div>
      <div class="field" style="max-width:170px"><label class="f">Categorizar como</label>
        <select name="categoria">${catNomes().map(c=>`<option>${esc(c)}</option>`).join("")}</select></div>
      <button class="btn tonal sm" type="submit">${icon('plus',12)} Adicionar regra</button>
    </form>
  </section>`;
}
function viewFluxo(){
  const meses=mesesComDados();
  const c=fluxoCalc(ui.mes);
  const pc=poupancaCalc(ui.mes);
  const pend=recorrentesPendentes(ui.mes);
  const insight=insightCategoria(ui.mes);

  return patrimonio({
    label:"Saldo de "+monthLabel(ui.mes),
    valor:c.saldo,
    chip:`<span class="chip-rend ${c.saldo>=0?'':'down'}"><span class="pv num">↑ ${brl(c.entradas)} · ↓ ${brl(c.saidas)}</span></span>`,
  })
  + acoes("Lançar","plus")
  + `<div class="grid">
    ${statsFluxo(c,pc,meses)}
    ${formNovoLancamento()}
    ${bannerRecorrentesPendentes(pend)}
    ${bannerSugestaoSobra(c.saldo)}
    ${cardGastos(c,insight)}
    ${cardExtrato()}
    ${cardOrcamento(c)}
    ${cardRecorrentes()}
    ${cardRegras()}
  </div>`;
}

/* ===================== APRENDER ===================== */
const fmtTaxa=n=>(isFinite(n)?n:0).toLocaleString("pt-BR",{maximumFractionDigits:2});
/* taxas de referência atuais (BCB ao vivo, com fallback nos placeholders) */
function simTaxas(){
  return {
    selic: taxasBCB.selic ?? TAXA_SUGERIDA["Tesouro Selic"],
    cdi:   taxasBCB.cdi   ?? TAXA_SUGERIDA["CDB"],
    ipca:  taxasBCB.ipca12?? 4.5,
  };
}
function produtosAprenda(){
  const t=simTaxas();
  return [
    {nome:"Tesouro Selic", apelido:"LFT", cor:PALETA_AURORA[0],
     resumo:"Você empresta dinheiro ao governo federal e recebe de volta acompanhando a taxa Selic, dia a dia. É considerado o investimento de menor risco do Brasil.",
     tags:[["in","Tesouro Nacional"],["in","liquidez diária"],["warn","IR regressivo"]],
     rende:`≈ 100% da Selic (hoje ${fmtTaxa(t.selic)}% a.a.), rendendo todo dia útil.`,
     liquidez:"Resgate em D+1 (cai no dia útil seguinte), a qualquer momento, sem perda relevante.",
     imposto:"IR regressivo sobre o rendimento (22,5% → 15%) + IOF só nos primeiros 30 dias. Taxa de custódia da B3 de 0,20% a.a. (isenta até R$ 10 mil no Tesouro Selic).",
     ideal:"Reserva de emergência e dinheiro que pode ser necessário a qualquer momento.",
     atencao:"Bancos médios pagam mais em CDB — mas nenhum tem a segurança do Tesouro."},
    {nome:"Tesouro Prefixado", apelido:"LTN", cor:PALETA_AURORA[1],
     resumo:"Título público com taxa fixa contratada na compra — você sabe no dia da aplicação exatamente quanto vai receber no vencimento.",
     tags:[["in","Tesouro Nacional"],["warn","oscila antes do vencimento"],["warn","IR regressivo"]],
     rende:`Taxa fixa travada na compra (títulos costumam pagar perto da Selic — hoje ${fmtTaxa(t.selic)}% a.a.).`,
     liquidez:"Pode vender antes do vencimento, mas pela marcação a mercado — o preço oscila e pode dar perda.",
     imposto:"IR regressivo + custódia B3 0,20% a.a.",
     ideal:"Quando você acredita que os juros vão cair e quer travar a taxa alta de hoje; objetivos com data igual ao vencimento.",
     atencao:"Só há garantia de receber o combinado se levar até o vencimento."},
    {nome:"Tesouro IPCA+", apelido:"NTN-B Principal", cor:PALETA_AURORA[2],
     resumo:"Paga a inflação oficial (IPCA) mais uma taxa real fixa. É a única família que garante, por contrato, ganhar da inflação.",
     tags:[["in","Tesouro Nacional"],["in","protege da inflação"],["warn","volátil no meio do caminho"]],
     rende:`IPCA + juro real contratado (hoje ≈ IPCA ${fmtTaxa(t.ipca)}% + ~6% = ${fmtTaxa(TAXA_SUGERIDA["Tesouro IPCA+"])}% a.a.).`,
     liquidez:"Venda antecipada com marcação a mercado — em prazos longos, oscila bastante.",
     imposto:"IR regressivo + custódia B3 0,20% a.a.",
     ideal:"Objetivos longos: aposentadoria, faculdade, casa própria — o poder de compra fica protegido.",
     atencao:"Não se assuste com o sobe-e-desce no caminho; o contrato vale no vencimento."},
    {nome:"CDB", apelido:"Certificado de Depósito Bancário", cor:PALETA_AURORA[3],
     resumo:"Você empresta dinheiro a um banco e ele devolve com juros, geralmente um percentual do CDI. Quanto menor o banco, maior o percentual oferecido.",
     tags:[["in","FGC até R$ 250 mil"],["warn","IR regressivo"]],
     rende:`% do CDI (hoje CDI ≈ ${fmtTaxa(t.cdi)}% a.a.). Bancos grandes: ~90–100%; bancos médios: 100–120%.`,
     liquidez:"Depende do papel: \"liquidez diária\" resgata quando quiser; outros só no vencimento — confira antes.",
     imposto:"IR regressivo sobre o rendimento + IOF nos primeiros 30 dias.",
     ideal:"Reserva (se liquidez diária e ≥100% do CDI) e objetivos de médio prazo.",
     atencao:"Abaixo de 100% do CDI raramente vale. Em bancos menores, fique dentro do limite do FGC."},
    {nome:"LCI e LCA", apelido:"Letras de Crédito", cor:PALETA_AURORA[4],
     resumo:"Letras de crédito imobiliário (LCI) e do agronegócio (LCA), emitidas por bancos. O grande atrativo: são isentas de imposto de renda para pessoa física.",
     tags:[["in","isenta de IR"],["in","FGC até R$ 250 mil"],["warn","carência p/ resgatar"]],
     rende:`% do CDI, líquido de verdade — LCI a 90% do CDI equivale a um CDB de ~106–109% do CDI, dependendo do prazo.`,
     liquidez:"Têm carência mínima definida pelo CMN, que varia por produto e emissão (a LCI e a LCA não têm o mesmo prazo) — confira antes de aplicar; o dinheiro fica preso até lá.",
     imposto:"Isentas de IR para pessoa física (regra vigente).",
     ideal:"Dinheiro que pode ficar parado 9–12 meses ou mais, com o melhor líquido da renda fixa bancária.",
     atencao:"Compare sempre pelo líquido, nunca pelo % do CDI de cara."},
    {nome:"Poupança", apelido:"a caderneta", cor:PALETA_AURORA[5],
     resumo:"O investimento mais popular do país — e um dos que menos rendem. Regra atual: com Selic acima de 8,5% a.a., paga 0,5% ao mês + TR.",
     tags:[["in","isenta de IR"],["in","FGC"],["out","rende pouco"]],
     rende:`Hoje ≈ ${fmtTaxa(TAXA_SUGERIDA["Poupança"])}% a.a. (0,5%/mês + TR). Se a Selic cair para ≤ 8,5%, passa a render 70% da Selic.`,
     liquidez:"Imediata — mas o rendimento só é creditado na \"data de aniversário\" mensal; sacar antes perde o mês.",
     imposto:"Isenta de IR e IOF.",
     ideal:"Praticamente nada hoje — Tesouro Selic e CDB 100% CDI rendem bem mais com risco parecido.",
     atencao:"Em vários anos, perdeu até da inflação. É o preço da comodidade."},
    {nome:"Fundos DI / Renda Fixa", apelido:"fundos", cor:PALETA_AURORA[6],
     resumo:"Você compra cotas de um fundo que aplica em títulos públicos e papéis atrelados ao CDI. O gestor faz tudo; você paga uma taxa de administração.",
     tags:[["warn","taxa de administração"],["warn","come-cotas"],["in","patrimônio segregado"]],
     rende:`≈ CDI menos a taxa de administração (hoje CDI ${fmtTaxa(t.cdi)}% a.a.; fundos bons cobram ≤ 0,3%).`,
     liquidez:"Geralmente D+0 ou D+1 — dos mais líquidos que existem.",
     imposto:"IR regressivo + come-cotas: antecipação semestral do IR em maio e novembro.",
     ideal:"Automatizar sem escolher títulos; contas digitais com resgate imediato.",
     atencao:"Não tem FGC (o risco é dos títulos, não do banco). Taxa de adm acima de 0,5% a.a. corrói o rendimento."},
  ];
}
/* investimentos de risco (renda variável): sem FGC, sem taxa contratada — preço definido pelo mercado a cada dia.
   Deliberadamente separados dos produtos "seguros" acima — mesmo formato de card, badges viram warn/out. */
function produtosRisco(){
  return [
    {nome:"Criptomoedas", apelido:"Bitcoin, Ethereum e outras", cor:"var(--warn)",
     resumo:"Moedas digitais que existem só em registros públicos e descentralizados (blockchain), sem um banco central por trás. O preço é definido 24h por dia pela oferta e demanda em corretoras do mundo todo — sem lastro em nenhum ativo real, governo ou empresa.",
     tags:[["out","sem FGC nem Tesouro"],["out","alta volatilidade"],["warn","IR sobre o lucro"]],
     rende:`Não tem taxa contratada — o "rendimento" é 100% variação de preço, que pode ser positiva ou negativa, inclusive perder a maior parte do valor em pouco tempo. Cotação ao vivo desta carteira via CoinGecko, na aba <b>Renda variável → Cripto</b>.`,
     liquidez:"Alta em corretoras conhecidas (compra/venda quase instantânea), mas o preço muda a cada segundo — vender na hora errada pode significar vender no prejuízo.",
     imposto:"Pessoa física paga 15% de IR sobre o lucro em vendas acima de R$ 35 mil no mês (declaração mensal via DARF, apuração feita por você — a corretora não retém como na renda fixa).",
     ideal:"Só uma fatia pequena do patrimônio, dinheiro que você aceita perder sem comprometer suas metas — nunca a reserva de emergência.",
     atencao:"Custódia é responsabilidade sua: perder a senha/chave da corretora ou carteira pode significar perder tudo, sem ninguém para recorrer. Desconfie de promessas de rentabilidade garantida — cripto não tem nenhuma."},
    {nome:"Ações, FIIs e ETFs", apelido:"renda variável na bolsa (B3)", cor:"var(--neg)",
     resumo:"Ações são pedaços de empresas listadas na bolsa — você vira sócio e ganha (ou perde) conforme o negócio vai bem ou mal. FIIs (fundos imobiliários) juntam vários investidores para ter imóveis ou recebíveis, distribuindo aluguel mensal. ETFs são cestas prontas de vários ativos numa cota só, para diversificar sem escolher um por um.",
     tags:[["out","sem FGC"],["warn","preço oscila todo dia"],["in","dividendos/aluguéis"]],
     rende:`Variação do preço na bolsa + proventos (dividendos de ações, aluguéis mensais de FIIs). Nenhuma taxa é contratada — quem manda é o mercado. Cotação ao vivo desta carteira via brapi.dev, na aba <b>Renda variável → Ações &amp; FIIs</b>.`,
     liquidez:"Compra e venda em segundos no horário de pregão (10h–17h em dias úteis), dinheiro cai em D+2 — mas o preço de venda é o do momento, não um valor garantido.",
     imposto:"Ações: isenção de IR em vendas de até R$ 20 mil/mês (do total vendido, não do lucro); acima disso, 15% sobre o lucro, apurado e pago por você via DARF. FIIs: 20% sobre o lucro na venda da cota, mas os aluguéis mensais distribuídos já vêm isentos de IR para pessoa física.",
     ideal:"Objetivos de longo prazo (5+ anos), com diversificação entre vários setores/imóveis — quanto mais curto o prazo, maior o risco de precisar vender na baixa.",
     atencao:"Rentabilidade passada não garante nada futuro. Concentrar tudo numa ação/imóvel só é o erro mais comum de quem começa — diversificar reduz (não elimina) o risco."},
  ];
}
function viewAprenda(){
  const t=simTaxas();
  const dt= taxasBCB.ts? new Date(taxasBCB.ts).toLocaleDateString("pt-BR") : null;
  const cards=produtosAprenda().map(p=>`
    <section class="card col-6">
      <div class="k"><span style="width:8px;height:8px;border-radius:50%;background:${p.cor};flex:none"></span>${p.nome}<span class="cnt">${p.apelido}</span></div>
      <div class="sub mt">${p.resumo}</div>
      <div class="mt" style="display:flex;gap:6px;flex-wrap:wrap">${p.tags.map(([k,txt])=>`<span class="badge ${k}">${txt}</span>`).join("")}</div>
      <div class="hr" style="margin:14px 0 6px"></div>
      <div class="apr-row"><b>Como rende</b><span>${p.rende}</span></div>
      <div class="apr-row"><b>Liquidez</b><span>${p.liquidez}</span></div>
      <div class="apr-row"><b>Impostos</b><span>${p.imposto}</span></div>
      <div class="apr-row"><b>Ideal para</b><span>${p.ideal}</span></div>
      <div class="apr-row"><b>Fique atento</b><span>${p.atencao}</span></div>
    </section>`).join("");
  return `<div class="grid">
    <section class="card col-12">
      <div class="row"><div class="k">${icon('book')} Investimentos seguros no Brasil</div>
        <button class="btn tonal sm" data-act="atualizar-taxas">${icon('trend',12)} Atualizar taxas</button></div>
      <div class="sub mt">"Seguro" aqui significa: renda fixa garantida pelo <b>Tesouro Nacional</b> (títulos públicos — o menor risco do país) ou pelo <b>FGC</b> (CDB, LCI/LCA e Poupança, até R$ 250 mil por CPF e por instituição). Todo investimento equilibra três coisas — <b>rentabilidade, liquidez e segurança</b> — e nenhum entrega as três ao máximo ao mesmo tempo.</div>
      <div class="metrics">
        <div class="metric"><span class="l">Selic hoje</span><span class="v num">${fmtTaxa(t.selic)}% a.a.</span></div>
        <div class="metric"><span class="l">CDI hoje</span><span class="v num">${fmtTaxa(t.cdi)}% a.a.</span></div>
        <div class="metric"><span class="l">IPCA (12 meses)</span><span class="v num">${fmtTaxa(t.ipca)}%</span></div>
        <div class="metric"><span class="l">Poupança equivale a</span><span class="v num">${fmtTaxa(TAXA_SUGERIDA["Poupança"])}% a.a.</span></div>
      </div>
      <div class="fnote">${dt?`Taxas do Banco Central (SGS) — atualizadas em ${dt}.`:"Taxas padrão aproximadas — clique em \"Atualizar taxas\" com internet para buscar os valores oficiais do Banco Central."}</div>
    </section>

    ${cards}

    <section class="card col-12" style="background:var(--warn-soft);border-color:var(--warn-soft)">
      <div class="k" style="color:var(--warn)">${icon('trend')} Cripto e investimentos de risco</div>
      <div class="sub mt" style="color:var(--label)">Tudo acima é <b>renda fixa</b>: você sabe (ou quase) a regra do jogo antes de entrar — taxa contratada ou atrelada a um índice, e proteção do Tesouro ou do FGC. A partir daqui é <b>renda variável</b>: o preço é definido pelo mercado, dia a dia, sem taxa combinada e sem nenhuma garantia — pode valorizar bem mais que a renda fixa, mas também pode perder valor, inclusive todo o valor investido. Por isso ficam na aba <b>Renda variável</b> desta carteira (alternando entre <b>Cripto</b> e <b>Ações &amp; FIIs</b>), fora do "Patrimônio investido" da renda fixa.</div>
    </section>
    ${produtosRisco().map(p=>`
    <section class="card col-6" style="border-color:var(--warn-soft)">
      <div class="k"><span style="width:8px;height:8px;border-radius:50%;background:${p.cor};flex:none"></span>${p.nome}<span class="cnt">${p.apelido}</span></div>
      <div class="sub mt">${p.resumo}</div>
      <div class="mt" style="display:flex;gap:6px;flex-wrap:wrap">${p.tags.map(([k,txt])=>`<span class="badge ${k}">${txt}</span>`).join("")}</div>
      <div class="hr" style="margin:14px 0 6px"></div>
      <div class="apr-row"><b>Como rende</b><span>${p.rende}</span></div>
      <div class="apr-row"><b>Liquidez</b><span>${p.liquidez}</span></div>
      <div class="apr-row"><b>Impostos</b><span>${p.imposto}</span></div>
      <div class="apr-row"><b>Ideal para</b><span>${p.ideal}</span></div>
      <div class="apr-row"><b>Fique atento</b><span>${p.atencao}</span></div>
    </section>`).join("")}

    <section class="card col-12 pad0">
      <div style="padding:18px 20px 8px"><div class="k">${icon('rows')} Comparação rápida</div></div>
      <div style="overflow-x:auto;padding:0 20px 16px">
        <table class="apr-tab">
          <tr><th>Produto</th><th>Rende</th><th>Liquidez</th><th>Imposto de renda</th><th>Garantia</th></tr>
          <tr><td>Tesouro Selic</td><td>≈ Selic (${fmtTaxa(t.selic)}% a.a.)</td><td>Diária (D+1)</td><td>Regressivo 22,5→15%</td><td>Tesouro Nacional</td></tr>
          <tr><td>Tesouro Prefixado</td><td>Taxa fixa contratada</td><td>Só no vencimento*</td><td>Regressivo 22,5→15%</td><td>Tesouro Nacional</td></tr>
          <tr><td>Tesouro IPCA+</td><td>IPCA + juro real</td><td>Só no vencimento*</td><td>Regressivo 22,5→15%</td><td>Tesouro Nacional</td></tr>
          <tr><td>CDB</td><td>% do CDI (${fmtTaxa(t.cdi)}% a.a.)</td><td>Diária ou vencimento</td><td>Regressivo 22,5→15%</td><td>FGC (R$ 250 mil)</td></tr>
          <tr><td>LCI / LCA</td><td>% do CDI, sem IR</td><td>Carência mín. (varia)</td><td><b style="color:var(--green)">Isento</b></td><td>FGC (R$ 250 mil)</td></tr>
          <tr><td>Poupança</td><td>${fmtTaxa(TAXA_SUGERIDA["Poupança"])}% a.a.</td><td>Imediata (aniversário)</td><td><b style="color:var(--green)">Isento</b></td><td>FGC (R$ 250 mil)</td></tr>
          <tr><td>Fundos DI/RF</td><td>≈ CDI − taxa de adm</td><td>D+0 / D+1</td><td>Regressivo + come-cotas</td><td>Patrimônio segregado</td></tr>
        </table>
        <div class="fnote">* dá para vender antes pela marcação a mercado, com preço oscilando — pode haver perda.</div>
      </div>
    </section>

    <section class="card col-12">
      <div class="k">${icon('bulb')} Conceitos que você vai encontrar</div>
      <div class="conc mt">
        <div><b>Selic</b>A taxa básica de juros da economia, definida pelo Copom (Banco Central) a cada 45 dias. Todo o resto da renda fixa gira em torno dela.</div>
        <div><b>CDI</b>A taxa dos empréstimos de um dia entre bancos — fica ~0,1 ponto abaixo da Selic. É a referência dos CDBs, LCIs e fundos ("100% do CDI").</div>
        <div><b>IPCA</b>A inflação oficial do Brasil. Se seu investimento rende menos que o IPCA, você está <i>perdendo</i> poder de compra, mesmo com saldo crescendo.</div>
        <div><b>FGC</b>Fundo Garantidor de Créditos: se o banco quebrar, devolve até R$ 250 mil por CPF por instituição (teto global de R$ 1 milhão a cada 4 anos).</div>
        <div><b>Tabela regressiva do IR</b>Imposto só sobre o rendimento: 22,5% (até 180 dias), 20% (até 1 ano), 17,5% (até 2 anos), 15% (acima). Quanto mais tempo, menos imposto.</div>
        <div><b>IOF</b>Só nos primeiros 30 dias: começa em 96% do rendimento e zera no 30º dia. Depois disso, não existe mais.</div>
        <div><b>Marcação a mercado</b>O preço de títulos prefixados e IPCA+ oscila diariamente conforme os juros. Vendeu antes do vencimento? Recebe o preço do dia, não o contratado.</div>
        <div><b>Come-cotas</b>Nos fundos, a Receita antecipa o IR duas vezes por ano (maio e novembro), reduzindo suas cotas — por isso o nome.</div>
        <div><b>Carência × liquidez</b>Carência é o período em que o resgate é proibido (LCI/LCA). Liquidez é a velocidade do resgate quando permitido (D+0 = mesmo dia).</div>
        <div><b>Juros compostos</b>Rendimento sobre rendimento: R$ 1.000 a 1%/mês vira R$ 1.010, depois R$ 1.020,10… O tempo é o ingrediente mais poderoso.</div>
        <div><b>Renda fixa × variável</b>Na fixa, a regra de rendimento é combinada antes (taxa ou índice). Na variável (ações, FIIs, cripto), quem define o preço é o mercado, a cada instante — pode subir ou cair sem aviso.</div>
        <div><b>Volatilidade</b>O tanto que o preço de um ativo sobe e desce num período. Cripto costuma variar muito mais em um dia do que uma ação em um mês, e uma ação mais que um CDB em um ano.</div>
        <div><b>Diversificação</b>Espalhar o dinheiro entre vários ativos diferentes, para que o mau desempenho de um não derrube o total. Reduz o risco específico de cada ativo, mas não elimina o risco do mercado como um todo.</div>
        <div><b>Blockchain</b>O livro-razão público e descentralizado onde as transações de criptomoedas ficam registradas — nenhuma empresa ou governo o controla sozinho.</div>
      </div>
      <div class="fnote">Conteúdo educativo com as regras vigentes — não é recomendação de investimento. Use a aba <b>Simular</b> para ver esses produtos em números, com as taxas de hoje.</div>
    </section>
  </div>`;
}

/* ===================== SIMULADOR ===================== */
const SIM_TIPOS=["Tesouro Selic","Tesouro Prefixado","Tesouro IPCA+","CDB","LCI/LCA","Poupança","Fundos DI/RF"];
const SIM_COR={"Tesouro Selic":PALETA_AURORA[0],"Tesouro Prefixado":PALETA_AURORA[1],"Tesouro IPCA+":PALETA_AURORA[2],"CDB":PALETA_AURORA[3],"LCI/LCA":PALETA_AURORA[4],"Poupança":PALETA_AURORA[5],"Fundos DI/RF":PALETA_AURORA[6]};
function simMeses(){ const s=ui.sim; return Math.min(600, Math.max(1, s.prazo*(s.unidade==="anos"?12:1))); }
/* taxa anual efetiva + isenção de IR do tipo simulado */
function simTaxaTipo(tipo){
  const s=ui.sim, t=simTaxas();
  switch(tipo){
    case "Tesouro Selic":     return {taxa:s.taxaSelic??t.selic, isento:false, rotulo:`Selic ${fmtTaxa(s.taxaSelic??t.selic)}%`};
    case "Tesouro Prefixado": return {taxa:s.taxaPre??t.selic, isento:false, rotulo:`prefixado ${fmtTaxa(s.taxaPre??t.selic)}%`};
    case "Tesouro IPCA+":{ const ipca=s.ipca??t.ipca, real=s.taxaReal??6;
      return {taxa:((1+ipca/100)*(1+real/100)-1)*100, isento:false, rotulo:`IPCA ${fmtTaxa(ipca)}% + ${fmtTaxa(real)}%`}; }
    case "CDB":               return {taxa:t.cdi*(s.pctCDI??100)/100, isento:false, rotulo:`${fmtTaxa(s.pctCDI??100)}% do CDI`};
    case "LCI/LCA":           return {taxa:t.cdi*(s.pctLCI??90)/100, isento:true, rotulo:`${fmtTaxa(s.pctLCI??90)}% do CDI, isenta`};
    case "Poupança":          return {taxa:TAXA_SUGERIDA["Poupança"], isento:true, rotulo:`regra da poupança`};
    case "Fundos DI/RF":      return {taxa:Math.max(0,t.cdi*(s.pctFundo??100)/100-(s.adm??0.3)), isento:false, rotulo:`${fmtTaxa(s.pctFundo??100)}% CDI − adm ${fmtTaxa(s.adm??0.3)}%`};
  }
  return {taxa:0,isento:false,rotulo:""};
}
/* simulação mês a mês: aporte no fim de cada mês; IR calculado POR APORTE (cada um tem seu prazo) */
function simular(taxaAA,isento,vi,pm,n){
  const im=Math.pow(1+Math.max(0,taxaAA)/100,1/12)-1;
  const serie=[{m:0,valor:vi,aplicado:vi}];
  let v=vi, apl=vi;
  for(let m=1;m<=n;m++){ v=v*(1+im)+pm; apl+=pm; serie.push({m,valor:v,aplicado:apl}); }
  const bruto=v, rendBruto=bruto-apl;
  let ir=0;
  if(!isento && rendBruto>0){
    const aliq=meses=>{const d=Math.round(meses*30.44); return d<=180?22.5: d<=360?20: d<=720?17.5: 15;};
    ir+=vi*(Math.pow(1+im,n)-1)*aliq(n)/100;
    for(let k=1;k<n;k++) ir+=pm*(Math.pow(1+im,n-k)-1)*aliq(n-k)/100;
  }
  const liquido=bruto-ir;
  return {serie,bruto,aplicado:apl,rendBruto,ir,liquido,rendLiquido:liquido-apl};
}
function fmtMeses(m){ m=Math.round(m); if(m<12) return m+(m===1?" mês":" meses"); const a=Math.floor(m/12),r=m%12; return r? `${a}a ${r}m` : a+(a===1?" ano":" anos"); }
function simChart(serie){
  if(serie.length<2) return "";
  const W=620,H=190,L=52,Rp=14,T=14,B=26;
  const n=serie[serie.length-1].m;
  const vMax=Math.max(...serie.map(p=>p.valor))*1.08||1;
  const X=m=>L+m/n*(W-L-Rp);
  const Y=v=>T+(1-v/vMax)*(H-T-B);
  const lv=serie.map((p,i)=>`${i?'L':'M'}${X(p.m).toFixed(1)},${Y(p.valor).toFixed(1)}`).join(" ");
  const la=serie.map((p,i)=>`${i?'L':'M'}${X(p.m).toFixed(1)},${Y(p.aplicado).toFixed(1)}`).join(" ");
  const area=`${lv} L${X(n).toFixed(1)},${Y(0).toFixed(1)} L${X(0).toFixed(1)},${Y(0).toFixed(1)} Z`;
  const grid=[0,vMax/2,vMax].map(v=>`<line x1="${L}" y1="${Y(v).toFixed(1)}" x2="${W-Rp}" y2="${Y(v).toFixed(1)}" stroke="var(--line)" stroke-width="1"/><text x="${L-7}" y="${(Y(v)+3.5).toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="var(--faint)">${brlK(v)}</text>`).join("");
  return `<div class="chartwrap"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="gsim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--accent)" stop-opacity=".16"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    ${grid}
    <path d="${area}" fill="url(#gsim)"/>
    <path d="${lv}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="${la}" fill="none" stroke="var(--faint)" stroke-width="1.6" stroke-dasharray="4 4"/>
    </svg>
    <div class="chart-x" style="padding:0 4px 0 ${L}px"><span>hoje</span><span>${fmtMeses(n/2)}</span><span>${fmtMeses(n)}</span></div>
    <div class="gleg"><span><i class="sw" style="background:var(--accent)"></i>Valor acumulado</span><span><i class="sw" style="background:var(--faint)"></i>Total aportado</span></div>
  </div>`;
}
function lerSimForm(fd){
  const s=ui.sim, g=k=>fd.get(k);
  if(g("tipo")!=null && SIM_TIPOS.includes(g("tipo"))) s.tipo=g("tipo");
  if(g("vi")!=null) s.vi=Math.max(0,parseBRL(g("vi")));
  if(g("pm")!=null) s.pm=Math.max(0,parseBRL(g("pm")));
  if(g("prazo")!=null) s.prazo=Math.max(1,Math.round(num(g("prazo")))||1);
  if(g("unidade")!=null) s.unidade=g("unidade")==="anos"?"anos":"meses";
  // teto interno da simulação é 600 meses (50 anos): limita o campo p/ o valor digitado e o resultado baterem (item 15)
  s.prazo=Math.min(s.unidade==="anos"?50:600, Math.max(1,s.prazo));
  ["taxaSelic","taxaPre","ipca","taxaReal","pctCDI","pctLCI","pctFundo","adm"].forEach(k=>{
    const v=g(k); if(v!=null && String(v).trim()!=="") s[k]=Math.max(0,num(v));
  });
}
function simCamposTaxa(){
  const s=ui.sim, t=simTaxas();
  const f=(lbl,name,val,w=100)=>`<div class="field" style="max-width:${w}px"><label class="f">${lbl}</label><input name="${name}" data-edit="sim" inputmode="decimal" value="${fmtTaxa(val)}"></div>`;
  switch(s.tipo){
    case "Tesouro Selic":     return f("Selic % a.a.","taxaSelic",s.taxaSelic??t.selic);
    case "Tesouro Prefixado": return f("Taxa contratada % a.a.","taxaPre",s.taxaPre??t.selic,150);
    case "Tesouro IPCA+":     return f("IPCA % a.a.","ipca",s.ipca??t.ipca)+f("Juro real % a.a.","taxaReal",s.taxaReal??6,120);
    case "CDB":               return f("% do CDI","pctCDI",s.pctCDI??100);
    case "LCI/LCA":           return f("% do CDI","pctLCI",s.pctLCI??90);
    case "Poupança":          return "";
    case "Fundos DI/RF":      return f("% do CDI","pctFundo",s.pctFundo??100)+f("Taxa adm % a.a.","adm",s.adm??0.3,120);
  }
  return "";
}
function viewSimula(){
  const s=ui.sim, t=simTaxas(), n=simMeses();
  const cfg=simTaxaTipo(s.tipo);
  const tem=s.vi>0||s.pm>0;
  const r=tem? simular(cfg.taxa,cfg.isento,s.vi,s.pm,n) : null;
  const ipcaDefl=s.ipca??t.ipca;
  const realHoje=r? r.liquido/Math.pow(1+ipcaDefl/100,n/12) : 0;
  const comp=tem? SIM_TIPOS.map(tipo=>{
    const c=simTaxaTipo(tipo);
    return {tipo, ...c, ...simular(c.taxa,c.isento,s.vi,s.pm,n), carencia: tipo==="LCI/LCA"&&n<9};
  }).sort((a,b)=>b.liquido-a.liquido) : [];
  const maxLiq=comp.length? comp[0].liquido : 1;
  return `<div class="grid">
    <section class="card col-5" id="form-card">
      <div class="k">${icon('calc')} Simular investimento</div>
      <form class="line mt" data-form="sim">
        <div class="field grow" style="min-width:172px"><label class="f">Investimento</label>
          <select name="tipo" data-edit="sim">${SIM_TIPOS.map(x=>`<option ${x===s.tipo?'selected':''}>${x}</option>`).join("")}</select></div>
        <div class="field" style="max-width:140px"><label class="f">Valor inicial</label>
          <div class="ingroup"><span>R$</span><input class="money" name="vi" data-edit="sim" inputmode="decimal" value="${fmtMoney(s.vi)}"></div></div>
        <div class="field" style="max-width:140px"><label class="f">Aporte mensal</label>
          <div class="ingroup"><span>R$</span><input class="money" name="pm" data-edit="sim" inputmode="decimal" value="${fmtMoney(s.pm)}"></div></div>
        <div class="field" style="max-width:90px"><label class="f">Prazo</label>
          <input type="number" name="prazo" data-edit="sim" min="1" max="${s.unidade==='anos'?50:600}" step="1" value="${s.prazo}" title="Máx. ${s.unidade==='anos'?'50 anos':'600 meses'}"></div>
        <div class="field" style="max-width:110px"><label class="f">&nbsp;</label>
          <select name="unidade" data-edit="sim"><option value="meses" ${s.unidade==="meses"?'selected':''}>meses</option><option value="anos" ${s.unidade==="anos"?'selected':''}>anos</option></select></div>
        ${simCamposTaxa()}
        <button class="btn gold" type="submit">${icon('trend',13)} Simular</button>
      </form>
      ${s.tipo==="Poupança"?`<div class="fnote">Regra automática: hoje a poupança equivale a <b>${fmtTaxa(TAXA_SUGERIDA["Poupança"])}% a.a.</b> (0,5%/mês + TR com Selic &gt; 8,5%).</div>`:""}
      <div class="fnote">Referências de hoje: Selic ${fmtTaxa(t.selic)}% · CDI ${fmtTaxa(t.cdi)}% · IPCA 12m ${fmtTaxa(t.ipca)}%${taxasBCB.ts?" (Banco Central)":" (padrão offline)"}. Taxas editáveis para testar cenários.</div>
    </section>

    <section class="card col-7">
      ${!tem? `<div class="k">${icon('trend')} Resultado</div><div class="mt">${emptyState("Informe um valor para simular","Preencha o valor inicial ou um aporte mensal ao lado.")}</div>`
      : `<div class="row"><div class="k">${icon('trend')} ${esc(s.tipo)}<span class="cnt">${cfg.rotulo}</span></div>
          ${cfg.isento?`<span class="badge in">isento de IR</span>`:`<span class="badge warn">IR na tabela regressiva</span>`}</div>
        <div class="sub" style="margin-top:12px">Valor líquido estimado ao final de ${fmtMeses(n)}</div>
        <div class="num pv est" title="Estimativa com taxas constantes no período — não é promessa de rentabilidade" style="font-size:34px;font-weight:800;letter-spacing:-.02em;color:var(--green);line-height:1.2">≈ ${brl(r.liquido)}</div>
        <div class="sim-res">
          <div class="metric"><span class="l">Total aportado</span><span class="v num">${brl(r.aplicado)}</span></div>
          <div class="metric"><span class="l">Rendimento bruto</span><span class="v pos num">+${brl(r.rendBruto)}</span></div>
          <div class="metric"><span class="l">Imposto de renda</span><span class="v num" style="color:${r.ir>EPS_CENTAVOS?'var(--red)':'var(--faint)'}">−${brl(r.ir)}</span></div>
          <div class="metric"><span class="l">Rendimento líquido</span><span class="v pos num">+${brl(r.rendLiquido)} (${r.aplicado>0?fmtTaxa(r.rendLiquido/r.aplicado*100):0}%)</span></div>
          <div class="metric"><span class="l">Taxa usada</span><span class="v num">${fmtTaxa(cfg.taxa)}% a.a.</span></div>
          <div class="metric"><span class="l">Em dinheiro de hoje</span><span class="v num" title="Descontando IPCA de ${fmtTaxa(ipcaDefl)}% a.a. — poder de compra real">≈ ${brl(realHoje)}</span></div>
        </div>
        <div class="hr"></div>
        ${simChart(r.serie)}`}
    </section>

    ${tem? `<section class="card col-12">
      <div class="k">${icon('rows')} E se fosse em outro produto?<span class="cnt">mesmos ${brl0(s.vi)} iniciais + ${brl0(s.pm)}/mês por ${fmtMeses(n)}</span></div>
      <div class="mt">
        ${comp.map((c,i)=>`<div class="sim-row">
          <span class="nm"><span style="width:8px;height:8px;border-radius:50%;background:${SIM_COR[c.tipo]};flex:none"></span>${esc(c.tipo)}
            <span class="muted" style="font-weight:500;font-size:11.5px">${c.rotulo}</span>
            ${i===0?`<span class="badge" style="color:var(--accent-strong);background:var(--accent-soft)">melhor líquido</span>`:""}
            ${c.carencia?`<span class="badge warn">carência mínima — prazo provavelmente curto demais</span>`:""}
            ${c.isento?`<span class="badge in" style="padding:1px 8px">sem IR</span>`:""}</span>
          <span style="text-align:right"><b class="num pv">${brl(c.liquido)}</b> <span class="muted" style="font-size:11.5px">+${c.aplicado>0?fmtTaxa(c.rendLiquido/c.aplicado*100):0}%</span></span>
          <span class="li-bar"><i style="width:${Math.max(3,c.liquido/maxLiq*100).toFixed(1)}%;background:linear-gradient(90deg,color-mix(in srgb,${SIM_COR[c.tipo]} 55%,var(--surface)),${SIM_COR[c.tipo]})"></i></span>
        </div>`).join("")}
      </div>
      <div class="fnote">Hipóteses: taxas constantes no período inteiro, aportes no fim de cada mês, IR calculado aporte a aporte pela tabela regressiva, sem IOF (prazo ≥ 1 mês). Fundos: come-cotas aproximado pela tabela; taxa de adm descontada da rentabilidade. Tesouro: não inclui a custódia B3 (0,20% a.a.; Selic isenta até R$ 10 mil). Prefixado e IPCA+ valem no vencimento (antes disso oscilam). Simulação educativa — não é promessa de rentabilidade.</div>
    </section>`:""}
  </div>`;
}

/* ============================================================
   EVENTOS
============================================================ */
$("#tabs").addEventListener("click",e=>{ const b=e.target.closest("button[data-tab]"); if(b){ haptic(); ui.tab=b.dataset.tab; render(); }});
$("#tabbar")?.addEventListener("click",e=>{ const b=e.target.closest("button[data-tab]"); if(b){ haptic(); ui.tab=b.dataset.tab; render(); window.scrollTo(0,0); }});

document.addEventListener("submit",e=>{
  const f=e.target.closest("form[data-form]"); if(!f) return; e.preventDefault();
  haptic();
  const fd=new FormData(f), g=k=>fd.get(k);
  if(f.dataset.form==="sim"){ lerSimForm(fd); render(); return; }   // simulador: efêmero, sem save/reset
  const valor=parseBRL(g("valor"));
  const data=ISO_RE.test(String(g("data")||""))?g("data"):iso(today());
  if(f.dataset.form==="aporte"){
    // valor negativo é INTENCIONAL aqui = resgate (ver texto de apoio do formulário); só o zero é rejeitado (item 34)
    if(valor===0){ toast("Informe um valor diferente de zero.","err"); return; }
    state.reserva.aportes.push({id:uid(),data,valor,nome:cleanStr(g("descricao"),60)});
  } else if(f.dataset.form==="ativo"){
    if(valor<=0){ toast("Informe um valor maior que zero.","err"); return; }
    const a=state.areas.find(a=>a.id===f.dataset.area);
    a.ativos.push({id:uid(),tipo:g("tipo"),nome:cleanStr(g("nome"),40),valor,
      taxa:Math.max(0,num(g("taxa"))),emissor:cleanStr(g("emissor"),40),data});
    ui.formAberto[f.dataset.area]=false;
  } else if(f.dataset.form==="lanc"){
    if(valor<=0){ toast("Informe um valor maior que zero. Para estornos, lance no tipo oposto.","err"); return; }
    const tipo=g("tipo"), categoria=tipo==="saida"?g("categoria"):null, descricao=cleanStr(g("descricao"),200);
    const ehRecorrente=!!g("recorrente");
    const parcelas=(!ehRecorrente&&tipo==="saida")?Math.min(60,Math.max(1,Math.round(num(g("parcelas")))||1)):1;
    if(ehRecorrente){
      const rid=uid();
      state.recorrentes.push({id:rid,tipo,valor,categoria:categoria||"Outros",descricao,dia:localDate(data).getDate()});
      state.lancamentos.push({id:uid(),tipo,data,valor,categoria,descricao,origemRecorrente:rid});
    } else if(parcelas>1){
      const parc=splitParcelas(valor,parcelas);   // soma exata, resíduo na última parcela (item 33)
      for(let k=0;k<parcelas;k++){
        state.lancamentos.push({id:uid(),tipo,data:iso(addMonths(localDate(data),k)),
          valor:parc[k],
          categoria,descricao:descricao?`${descricao} (${k+1}/${parcelas})`:`Parcela ${k+1}/${parcelas}`,origemRecorrente:null});
      }
    } else {
      state.lancamentos.push({id:uid(),tipo,data,valor,categoria,descricao,origemRecorrente:null});
    }
    ui.mes=monthKey(data);
  } else if(f.dataset.form==="nova-categoria"){
    const nome=cleanStr(g("nome"),30);
    if(!nome){ toast("Informe um nome para a categoria.","err"); return; }
    if(catExiste(nome)){ toast("Já existe uma categoria com esse nome.","err"); return; }
    state.categorias.push({nome,cor:proxCor(state.categorias.map(c=>c.cor)),essencial:!!g("essencial")});
  } else if(f.dataset.form==="nova-area"){
    const nome=cleanStr(g("nome"),40);
    if(!nome){ toast("Informe um nome para o objetivo.","err"); return; }
    const metaArea=Math.max(0,parseBRL(g("meta")||"0"));
    const dataAlvo=ISO_RE.test(String(g("data")||""))?g("data"):iso(addMonths(today(),12));
    state.areas.push({id:uid(),nome,cor:proxCorArea(state.areas.map(a=>a.cor)),meta:metaArea,data:dataAlvo,ativos:[]});
  } else if(f.dataset.form==="nova-regra"){
    const contem=cleanStr(g("contem"),60).toLowerCase();
    if(!contem){ toast("Informe um texto que aparece na descrição.","err"); return; }
    if(state.regras.some(r=>r.contem===contem)){ toast("Já existe uma regra com esse texto.","err"); return; }
    state.regras.push({contem, categoria: catExiste(g("categoria"))?g("categoria"):"Outros"});
  } else if(f.dataset.form==="cripto"){
    const qtd=num(g("qtd")), preco=parseBRL(g("preco"));
    if(qtd<=0||preco<=0){ toast("Informe quantidade e preço maiores que zero.","err"); return; }
    const moeda=CRIPTO_POR_SIMBOLO[g("simbolo")]||CRIPTO_MOEDAS[0];
    state.criptos.push({id:uid(),simbolo:moeda.s,coinId:moeda.id,qtd,precoCompra:preco,data,precoAtual:null,atualizadoEm:null});
    f.reset(); save(); render(); atualizarCotacoesCripto(false); return;
  } else if(f.dataset.form==="risco"){
    const qtd=num(g("qtd")), preco=parseBRL(g("preco"));
    const ticker=cleanStr(g("ticker"),12).toUpperCase();
    if(!ticker){ toast("Informe o ticker do ativo.","err"); return; }
    if(qtd<=0||preco<=0){ toast("Informe quantidade e preço maiores que zero.","err"); return; }
    state.riscos.push({id:uid(),ticker,tipo:TIPO_RISCO.includes(g("tipo"))?g("tipo"):"Ação",qtd,precoCompra:preco,data,precoAtual:null,atualizadoEm:null});
    f.reset(); save(); render(); atualizarCotacoesRisco(false); return;
  }
  f.reset();
  save(); render();
});

/* ações no #view via pointerdown (clique não é engolido pelo re-render de um change pendente) */
let actGuard=0;
async function doAction(el){
  if(el.dataset.del==="regra"){
    const i=+el.dataset.id;
    if(!(i>=0&&i<state.regras.length)) return;
    const r=state.regras[i];
    state.regras.splice(i,1); save(); render();
    toast("Regra removida.","ok",()=>{ state.regras.splice(i,0,r); save(); render(); });
    return;
  }
  if(el.dataset.del==="categoria"){
    const nome=el.dataset.id;
    const i=state.categorias.findIndex(c=>c.nome===nome);
    if(i<0||nome==="Outros") return;
    const catBackup=state.categorias[i], orcBackup=state.orcamentos[nome];
    const afetLanc=state.lancamentos.filter(l=>l.categoria===nome);
    const afetRec=state.recorrentes.filter(r=>r.categoria===nome);
    state.categorias.splice(i,1);
    delete state.orcamentos[nome];
    afetLanc.forEach(l=>l.categoria="Outros");
    afetRec.forEach(r=>r.categoria="Outros");
    if(ui.fCat===nome) ui.fCat="todas";
    save(); render();
    toast(`Categoria "${nome}" removida${afetLanc.length?` — ${afetLanc.length} lançamento(s) movido(s) p/ "Outros"`:''}.`,"ok",()=>{
      state.categorias.splice(i,0,catBackup);
      if(orcBackup!=null) state.orcamentos[nome]=orcBackup;
      afetLanc.forEach(l=>l.categoria=nome);
      afetRec.forEach(r=>r.categoria=nome);
      save(); render();
    });
    return;
  }
  if(el.dataset.del==="area"){
    const id=el.dataset.id;
    const i=state.areas.findIndex(a=>a.id===id);
    if(i<0) return;
    const area=state.areas[i];
    if(area.ativos.length && !(await confirmDialog(`Remover "${area.nome}" e seus ${area.ativos.length} ativo(s)?`,{danger:true,confirmLabel:"Remover"}))) return;
    state.areas.splice(i,1);
    delete ui.formAberto[id];
    save(); render();
    toast(`Objetivo "${area.nome}" removido.`,"ok",()=>{ state.areas.splice(i,0,area); save(); render(); });
    return;
  }
  if(el.dataset.del){
    const id=el.dataset.id;
    let restore=null;
    const dropAt=(arr,onRestore)=>{ const i=arr.findIndex(x=>x.id===id); if(i<0) return;
      const item=arr[i]; arr.splice(i,1); restore=()=>{ onRestore(item,i); save(); render(); }; };
    if(el.dataset.del==="aporte") dropAt(state.reserva.aportes,(item,i)=>state.reserva.aportes.splice(i,0,item));
    else if(el.dataset.del==="ativo"){ const a=state.areas.find(a=>a.id===el.dataset.area); if(a) dropAt(a.ativos,(item,i)=>a.ativos.splice(i,0,item)); }
    else if(el.dataset.del==="lanc") dropAt(state.lancamentos,(item,i)=>state.lancamentos.splice(i,0,item));
    else if(el.dataset.del==="recorrente") dropAt(state.recorrentes,(item,i)=>state.recorrentes.splice(i,0,item));
    else if(el.dataset.del==="cripto") dropAt(state.criptos,(item,i)=>state.criptos.splice(i,0,item));
    else if(el.dataset.del==="risco") dropAt(state.riscos,(item,i)=>state.riscos.splice(i,0,item));
    save(); render();
    if(restore) toast("Removido.","ok",restore);
    return;
  }
  if(el.dataset.goto){ ui.tab=el.dataset.goto; render(); return; }
  const act=el.dataset.act;
  if(act==="cat-move"||act==="area-move"){
    const arr = act==="cat-move" ? state.categorias : state.areas;
    const key = act==="cat-move" ? (x=>x.nome===el.dataset.id) : (x=>x.id===el.dataset.id);
    const i=arr.findIndex(key), j=i+ (+el.dataset.dir);
    if(i>=0 && j>=0 && j<arr.length){ const t=arr[i]; arr[i]=arr[j]; arr[j]=t; save(); render(); }
    return;
  }
  if(act==="privacidade"){ ui.privado=!ui.privado; try{localStorage.setItem(PV_KEY,ui.privado?"1":"0");}catch(e){} render(); return; }
  if(act==="baixar"){ download(); return; }
  if(act==="recarregar"){ location.reload(); return; }
  if(act==="mais-hist"){ histLimite+=200; refreshHist(); return; }
  if(act==="mais-aportes"){ aporteLimite+=200; render(); return; }
  if(act==="atualizar-taxas"){ atualizarTaxasBCB(true); return; }
  if(act==="atualizar-cripto"){ atualizarCotacoesCripto(true); return; }
  if(act==="atualizar-risco"){ atualizarCotacoesRisco(true); return; }
  if(act==="atualizar-mercado"){ atualizarMercado(true); return; }
  if(act==="set-reserva-meta"){
    const v=num(el.dataset.valor);
    if(v>0){ state.reserva.meta=Math.round(v); save(); render(); toast(`Meta da reserva definida em ${brl0(state.reserva.meta)}.`,"ok"); }
    return;
  }
  if(act==="add-recorrentes"){
    const mes=ui.mes, pend=recorrentesPendentes(mes);
    const [y,m]=mes.split("-").map(Number), dim=new Date(y,m,0).getDate();
    pend.forEach(r=>{
      const dia=Math.min(dim,Math.max(1,r.dia));
      state.lancamentos.push({id:uid(),tipo:r.tipo,data:mes+"-"+String(dia).padStart(2,"0"),valor:r.valor,
        categoria:r.tipo==="saida"?r.categoria:null,descricao:r.descricao,origemRecorrente:r.id});
    });
    save(); render(); toast(`${pend.length} lançamento${pend.length===1?'':'s'} recorrente${pend.length===1?'':'s'} adicionado${pend.length===1?'':'s'}.`,"ok"); return;
  }
  if(act==="abrir-form"){ ui.formAberto[el.dataset.area]=true; render();
    const ff=document.querySelector(`form[data-area="${el.dataset.area}"] input[name=valor]`); if(ff) ff.focus(); return; }
  if(act==="focar-form"){ const fc=$("#form-card")||document.querySelector(".form-ativo")||document.querySelector(".add-pos")||document.querySelector("form[data-form=nova-area]");
    if(fc){ fc.scrollIntoView({behavior:"smooth",block:"center"}); const inp=fc.querySelector&&fc.querySelector("input[name=valor],input[name=nome]"); if(inp) setTimeout(()=>inp.focus(),350); if(fc.classList&&fc.classList.contains("add-pos")) fc.click(); } return; }
  const t=el.dataset.edit;
  if(t==="ftipo"){ ui.fTipo=el.dataset.v; refreshHist(); return; }
  if(t==="view"){ ui.fluxoView=el.dataset.v; render(); return; }
  if(t==="rvview"){ ui.rvView=el.dataset.v; render(); return; }
}
document.addEventListener("pointerdown",e=>{
  const act=e.target.closest("[data-del],[data-goto],[data-act],[data-edit='ftipo'],[data-edit='view'],[data-edit='rvview']");
  if(!act) return;
  e.preventDefault();
  const ae=document.activeElement;
  if(ae&&ae!==act&&ae.dataset&&ae.dataset.edit&&ae.dataset.edit!=="busca")
    ae.dispatchEvent(new Event("change",{bubbles:true}));
  actGuard=Date.now();
  doAction(act);
});
document.addEventListener("click",e=>{  // fallback p/ teclado
  const act=e.target.closest("[data-del],[data-goto],[data-act],[data-edit='ftipo'],[data-edit='view'],[data-edit='rvview']");
  if(!act) return;
  if(Date.now()-actGuard<450) return;
  doAction(act);
});
/* atalhos globais: 1-7 troca de aba, N vai pro lançamento novo — só fora de campo de texto e sem overlay aberto */
const TAB_ORDEM=["reserva","invest","variavel","mercado","fluxo","aprenda","simula"];
document.addEventListener("keydown",e=>{
  if(e.key==="Enter"&&e.target.classList&&e.target.classList.contains("chip")) e.target.click();
  if(e.ctrlKey||e.metaKey||e.altKey) return;
  const alvo=e.target, digitando = alvo && (alvo.tagName==="INPUT"||alvo.tagName==="TEXTAREA"||alvo.tagName==="SELECT"||alvo.isContentEditable);
  if(digitando) return;
  const dm=$("#dialogModal"), im=$("#importModal");
  if((dm&&dm.style.display==="flex")||(im&&im.style.display==="flex")) return;
  if(e.key>="1"&&e.key<="7"){
    const tab=TAB_ORDEM[+e.key-1];
    if(tab && tab!==ui.tab){ e.preventDefault(); ui.tab=tab; render(); haptic(); }
  } else if(e.key==="n"||e.key==="N"){
    e.preventDefault();
    ui.tab="fluxo"; render();
    document.querySelector('form[data-form="lanc"] input[name="valor"]')?.focus();
  }
});

/* edições inline / selects */
document.addEventListener("change",e=>{
  if(e.target.id==="lancTipo"){ syncCatField(); return; }
  if(e.target.matches("select[data-taxa-sync]")){    // form de ativo: taxa sugerida por tipo
    const tx=e.target.closest("form").querySelector("input[name=taxa]");
    if(tx) tx.value=fmtPct(TAXA_SUGERIDA[e.target.value]??0);
    return;
  }
  const el=e.target.closest("[data-edit]"); if(!el) return;
  const t=el.dataset.edit, id=el.dataset.id;
  if(t==="ftipo"||t==="view"||t==="busca") return;
  if(t==="sim"){ const f=el.closest("form[data-form='sim']"); if(f){ lerSimForm(new FormData(f)); render(); } return; }
  if(el.type==="date"&&!el.value){ render(); return; }
  const ap=id&&state.reserva.aportes.find(x=>x.id===id);
  const lc=id&&state.lancamentos.find(x=>x.id===id);
  const areaOf=()=>state.areas.find(a=>a.id===el.dataset.area);
  if(t==="reserva-meta"){ state.reserva.meta=parseBRL(el.value); }
  else if(t==="area-meta"){ const a=state.areas.find(a=>a.id===id); if(a) a.meta=parseBRL(el.value); else return; }
  else if(t==="area-data"){ const a=state.areas.find(a=>a.id===id); if(a) a.data=el.value; else return; }
  else if(t==="ativo-valor"){ const a=areaOf(); const x=a&&a.ativos.find(x=>x.id===id); if(x) x.valor=Math.abs(parseBRL(el.value)); else return; }
  else if(t==="ativo-taxa"){ const a=areaOf(); const x=a&&a.ativos.find(x=>x.id===id); if(x) x.taxa=Math.max(0,num(el.value)); else return; }
  else if(t==="ativo-data"){ const a=areaOf(); const x=a&&a.ativos.find(x=>x.id===id); if(x) x.data=el.value; else return; }
  else if(t==="ativo-nome"){ const a=areaOf(); const x=a&&a.ativos.find(x=>x.id===id); if(x) x.nome=cleanStr(el.value,40); else return; }
  else if(t==="ativo-emissor"){ const a=areaOf(); const x=a&&a.ativos.find(x=>x.id===id); if(x) x.emissor=cleanStr(el.value,40); else return; }
  else if(t==="aporte-data"&&ap){ ap.data=el.value; }
  else if(t==="aporte-valor"&&ap){ ap.valor=parseBRL(el.value); }
  else if(t==="aporte-nome"&&ap){ ap.nome=cleanStr(el.value,60); }
  else if(t==="lanc-data"&&lc){ lc.data=el.value; ui.mes=monthKey(el.value); }
  else if(t==="lanc-valor"&&lc){ lc.valor=Math.abs(parseBRL(el.value)); }
  else if(t==="lanc-cat"&&lc){ lc.categoria=el.value; }
  else if(t==="lanc-descricao"&&lc){ lc.descricao=cleanStr(el.value,200); }
  else if(t==="mes"){ ui.mes=el.value; render(); return; }
  else if(t==="fcat"){ ui.fCat=el.value; refreshHist(); return; }
  else if(t==="orc-limite"){ if(catExiste(id)) state.orcamentos[id]=Math.max(0,parseBRL(el.value)); else return; }
  else if(t==="cat-nome"){
    if(id==="Outros") return;
    const novo=cleanStr(el.value,30);
    if(!novo||novo===id){ render(); return; }
    if(catExiste(novo)){ toast("Já existe uma categoria com esse nome.","err"); render(); return; }
    const cAt=state.categorias.find(x=>x.nome===id); if(!cAt) return;
    cAt.nome=novo;
    if(id in state.orcamentos){ state.orcamentos[novo]=state.orcamentos[id]; delete state.orcamentos[id]; }
    state.lancamentos.forEach(l=>{ if(l.categoria===id) l.categoria=novo; });
    state.recorrentes.forEach(r=>{ if(r.categoria===id) r.categoria=novo; });
    if(ui.fCat===id) ui.fCat=novo;
  }
  else if(t==="cat-essencial"){ const cAt=state.categorias.find(x=>x.nome===id); if(cAt) cAt.essencial=el.checked; else return; }
  else if(t==="cat-cor"){ const cAt=state.categorias.find(x=>x.nome===id); if(cAt&&/^#[0-9a-fA-F]{6}$/.test(el.value)) cAt.cor=el.value; else return; }
  else if(t==="reserva-nome"){ const novo=cleanStr(el.value,60); if(novo) state.reserva.nome=novo; else return; }
  else if(t==="dono-nome"){ state.dono=cleanStr(el.value,40); }   // pode limpar (fica vazio → mostra placeholder)
  else if(t==="area-nome"){ const a=state.areas.find(a=>a.id===id); if(a){ const novo=cleanStr(el.value,40); if(novo) a.nome=novo; } else return; }
  else if(t==="regra-contem"){ const r=state.regras[+id]; if(r){ const v=cleanStr(el.value,60).toLowerCase(); if(v) r.contem=v; } else return; }
  else if(t==="regra-cat"){ const r=state.regras[+id]; if(r) r.categoria=catExiste(el.value)?el.value:"Outros"; else return; }
  else if(t==="cripto-qtd"){ const x=state.criptos.find(x=>x.id===id); if(x) x.qtd=Math.max(0,num(el.value)); else return; }
  else if(t==="cripto-preco"){ const x=state.criptos.find(x=>x.id===id); if(x) x.precoCompra=Math.max(0,parseBRL(el.value)); else return; }
  else if(t==="cripto-data"){ const x=state.criptos.find(x=>x.id===id); if(x) x.data=el.value; else return; }
  else if(t==="risco-qtd"){ const x=state.riscos.find(x=>x.id===id); if(x) x.qtd=Math.max(0,num(el.value)); else return; }
  else if(t==="risco-preco"){ const x=state.riscos.find(x=>x.id===id); if(x) x.precoCompra=Math.max(0,parseBRL(el.value)); else return; }
  else if(t==="risco-data"){ const x=state.riscos.find(x=>x.id===id); if(x) x.data=el.value; else return; }
  else return;
  save(); render();
});
/* busca ao vivo: atualiza só a lista (fluxo) ou re-renderiza a aba (reserva/investimentos) */
document.addEventListener("input",e=>{
  const elF=e.target.closest("[data-edit='busca']"); if(elF){ ui.busca=elF.value; refreshHist(); return; }
  const elR=e.target.closest("[data-edit='busca-r']"); if(elR){ ui.buscaR=elR.value; render(); return; }
  const elI=e.target.closest("[data-edit='busca-i']"); if(elI){ ui.buscaI=elI.value; render(); return; }
});
/* campos monetários: seleciona ao focar, formata ao sair */
document.addEventListener("focusin",e=>{
  const el=e.target;
  if(el.tagName==="INPUT"&&el.type!=="date"&&el.closest&&(el.classList.contains("money")||el.dataset.edit)){
    setTimeout(()=>{ try{el.select();}catch(_){} },0);
  }
});
document.addEventListener("focusout",e=>{
  const el=e.target;
  if(el.tagName==="INPUT"&&el.classList.contains("money")&&document.contains(el)){
    el.value = el.value.trim()==="" ? "" : fmtMoney(parseBRL(el.value));
  }
});

/* menu dados */
$("#menuBtn").addEventListener("click",e=>{ e.stopPropagation(); $("#menuPanel").classList.toggle("open"); });
document.addEventListener("click",()=>$("#menuPanel").classList.remove("open"));
$("#menuPanel").addEventListener("click",async e=>{
  const sw=e.target.closest("[data-tema]");
  if(sw){ e.stopPropagation(); const id=sw.dataset.tema;
    if(THEMES[id] && id!==state.tema){ state.tema=id; applyTheme(id); save(); renderTemaPicker(); } return; }
  const b=e.target.closest("[data-store]"); if(!b) return; e.stopPropagation();
  $("#menuPanel").classList.remove("open");
  const a=b.dataset.store;
  if(a==="conectar") connectFile(true);
  else if(a==="abrir") connectFile(false);
  else if(a==="baixar") download();
  else if(a==="exportar-csv") exportCSV();
  else if(a==="importar") $("#fileImport").click();
  else if(a==="importar-extrato") $("#extratoImport").click();
  else if(a==="taxas") atualizarTaxasBCB(true);
  else if(a==="pin"){
    if(!pinDefinido()){
      const p1=await promptDialog("Defina um PIN de acesso (mínimo 4 dígitos).\n\nÉ apenas uma trava de tela contra olhares — NÃO criptografa seus dados (quem abrir o DevTools ainda os lê). Para proteção real, use \"Criptografar dados\".",{inputTipo:"password",inputmode:"numeric",placeholder:"PIN"});
      if(p1==null) return;
      if(p1.length<4){ toast("PIN muito curto — use ao menos 4 dígitos.","err"); return; }
      await definirPin(p1);
      atualizarBadgePin();
      toast("PIN definido — será pedido na próxima vez que abrir o app numa aba nova.","ok");
      // PIN sozinho não protege os dados em repouso: sugere ativar a criptografia de verdade (item 1)
      if(!cryptoKey) setTimeout(()=>toast("O PIN é só uma trava de tela. Para proteger os dados de fato, ative também a criptografia.","",{label:"Criptografar",fn:gerenciarCripto}),3400);
    } else {
      const atual=await promptDialog("Digite o PIN atual para alterar ou remover:",{inputTipo:"password",inputmode:"numeric",placeholder:"PIN atual"});
      if(atual==null) return;
      const ok=await conferirPin(atual);
      if(!ok){ toast("PIN incorreto.","err"); return; }
      const novo=await promptDialog("Novo PIN (deixe em branco para remover a trava):",{inputTipo:"password",inputmode:"numeric",placeholder:"novo PIN (opcional)"});
      if(novo==null) return;
      if(novo.trim()===""){ removerPin(); atualizarBadgePin(); toast("PIN removido.","ok"); }
      else if(novo.length<4){ toast("PIN muito curto — use ao menos 4 dígitos.","err"); }
      else { await definirPin(novo); atualizarBadgePin(); toast("PIN alterado.","ok"); }
    }
  }
  else if(a==="cripto") gerenciarCripto();
  else if(a==="reset"){ if(await confirmDialog("Apagar TODOS os dados e recomeçar do zero?",{danger:true,confirmLabel:"Apagar tudo"})){ backupAntesDeSubstituir(); state=defaultState(); fileHandle=null; idbClearHandle(); idbClearBackup(); setStore("saved",cryptoKey?"Salvo (criptografado)":ROTULO_SALVO); save(); render(); } }
});
$("#fileImport").addEventListener("change",e=>{ if(e.target.files[0]) importFile(e.target.files[0]); e.target.value=""; });
$("#extratoImport").addEventListener("change",e=>{ if(e.target.files[0]) importarExtratoArquivo(e.target.files[0]); e.target.value=""; });

/* rede de segurança global: um erro não tratado não deve deixar a UI morta e silenciosa (item 30) */
let ultimoErroToast=0;
function reportarErroGlobal(err){
  console.error("Erro global não tratado:",err);
  const agora=Date.now();
  if(agora-ultimoErroToast<8000) return;   // evita enxurrada de toasts
  ultimoErroToast=agora;
  try{ toast("Ocorreu um erro inesperado. Se algo parecer travado, baixe um backup e recarregue.","err",{label:"Baixar backup",fn:download}); }catch(e){}
}
window.addEventListener("error",e=>reportarErroGlobal(e.error||e.message));
window.addEventListener("unhandledrejection",e=>reportarErroGlobal(e.reason));


(function library(S){
  'use strict';
  S.openLibrary=({el,esc,state:s},dialog)=>{
    const {icon,catalog,exampleIds,guides}=S;
    const select=(field,all)=>`<select id="lib-${field}" aria-label="${all}"><option value="">${all}</option>${
      [...new Set(catalog.map(item=>item[field]))].map(v=>`<option>${esc(v)}</option>`).join('')}</select>`;
    let selected=catalog.findIndex(c=>c.sample===(['astro','compute','custom'].includes(s.id)?'gpu':s.id));
    if(selected<0)selected=0;
    const summary=`${catalog.length} 个场景　·　${exampleIds.length} 个可演示`;
    dialog(`场景库 <span class="lib-count">${summary}</span>`,
      `<div class="lib-filters">
       <label class="lib-query">${icon('search',16)}<input type="search" id="lib-search" autocomplete="off" aria-label="搜索场景" placeholder="试试 CPU、GPU、排班、卫星…"></label>
       ${select('group','全部领域')}${select('aspect','全部视角')}
       <label class="lib-toggle"><input type="checkbox" id="lib-runnable">仅看可演示</label>
       <button class="linkbtn" id="lib-reset">重置</button></div>
       <div class="lib-split"><div class="lib-side"><div id="lib-total" aria-live="polite"></div><div id="lib-list" role="group" aria-label="调度场景"></div></div>
       <article id="lib-detail" aria-label="场景详情"></article></div>`);
    const list=el('lib-list'),detail=el('lib-detail'),query=el('lib-search'),group=el('lib-group'),aspect=el('lib-aspect'),runnable=el('lib-runnable');
    function show(){
      const c=catalog[selected];
      list.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.case===selected));
      if(!c){
        detail.innerHTML='<div class="lib-missing">没有匹配场景。试试更短的关键词，或重置筛选。</div>';
        return;
      }
      const demo=c.sample,guide=guides[demo];
      const preview=guide?S.makeFigure(S.example(demo),{kind:guide.kind,focus:guide.focus,showTitle:false}):null;
      const related=catalog.map((item,i)=>({item,i})).filter(({item})=>item!==c&&item.aspect===c.aspect).slice(0,5);
      detail.innerHTML=`<div class="lib-head"><div><div class="lib-kicker">${esc(c.group)}　/　${esc(c.aspect)}</div>
        <h3>${esc(c.title)}</h3></div>
        ${demo?`<button class="btn primary" data-act="demo" data-value="${demo}">${icon('play',14)}打开示例</button>`:'<span class="tag">设计参考</span>'}</div>
        <p class="lib-question">${esc(c.question)}</p>
        ${demo?`<section class="lib-demo"><div class="lib-demo-title"><strong>${esc(S.chartName(guide.kind))}</strong><span>合成数据预览</span></div>
          <div class="lib-image">${preview.svg}</div><div class="lib-note">${esc(guide.note)}</div></section>`:''}
        <div class="lib-facts">
          <div><h4>建议图形</h4>${esc(c.visual)}</div>
          <div><h4>所需数据</h4>${esc(c.needs)}</div>
          <div><h4>参考来源</h4><a target="_blank" rel="noopener noreferrer" href="${esc(c.url)}">${esc(c.source)} ↗</a></div>
        </div>
        ${related.length?`<div class="lib-related"><h4>从「${esc(c.aspect)}」看其他领域</h4>${related.map(({item,i})=>`<button data-related="${i}">${esc(item.title)}</button>`).join('')}</div>`:''}
        <div class="lib-fine">来源用于说明调度问题。建议图形是设计方向，可运行内容以合成预览为准。</div>`;
      detail.scrollTop=0;
    }
    const reset=()=>{group.value=aspect.value=query.value='';runnable.checked=false;};
    function filter(reveal=false){
      const terms=query.value.trim().toLowerCase().split(/\s+/);
      const ids=catalog.map((c,i)=>i).filter(i=>{
        const c=catalog[i];
        if((group.value&&group.value!==c.group)||(aspect.value&&aspect.value!==c.aspect)||(runnable.checked&&!c.sample))return false;
        const text=Object.values(c).join(' ').toLowerCase();
        return terms.every(t=>text.includes(t));
      });
      if(!ids.includes(selected))selected=ids[0]??-1;
      el('lib-total').textContent=`${ids.length} 个结果　·　${ids.filter(i=>catalog[i].sample).length} 个可演示`;
      let last='';
      list.innerHTML=ids.map(i=>{
        const c=catalog[i],title=last!==c.group?`<h4>${esc(c.group)}</h4>`:'';
        last=c.group;
        return `${title}<button data-case="${i}"><span>${esc(c.title)}</span>${c.sample?'<small>演示</small>':''}</button>`;
      }).join('');
      list.scrollTop=0;show();
      if(reveal)list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
    }
    list.onclick=e=>{
      const b=e.target.closest('[data-case]');
      if(b){selected=+b.dataset.case;show();}
    };
    detail.onclick=e=>{
      const b=e.target.closest('[data-related]');
      if(b){selected=+b.dataset.related;reset();filter(true);}
    };
    el('lib-reset').onclick=()=>{reset();selected=0;filter();query.focus();};
    query.oninput=()=>filter();
    group.onchange=aspect.onchange=runnable.onchange=()=>filter();
    filter(true);
    if(window.innerWidth>740)query.focus({preventScroll:true});
  };
})(globalThis.Scope ||= {});

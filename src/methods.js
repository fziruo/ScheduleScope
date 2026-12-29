(function library(S){
  'use strict';
  S.methodDemoOptions=(kind,id,d)=>{
    if(kind!=='decision')return {focus:S.guides[id]?.focus};
    const choice=({shop:'3',astro:'13',compute:'11'})[id]||'0';
    return {choice,focus:d.plans.at(-1).decision?.events[choice]?.chosen};
  };
  const topics=S.topics={
    state:['资源状态演化','何时分配、释放和交接资源？','需要带资源编号的实际执行区间。'],
    decision:['调度决策','这一轮有哪些候选？谁排在前面？','需要候选集、决策时刻、选择结果和排序依据。'],
    fragment:['资源碎片热图','总量足够，为什么仍然放不下？','需要资源分组，以及探测请求所需的节点数。'],
    critical:['依赖与关键路径','哪组约束决定了工期下界？','需要工序前驱和给定的机器加工顺序。'],
    spacetime:['时空演化','沿途各站的到达时间怎样变化？','需要位置、路径和各段进出时刻。'],
    difference:['方案差异','谁提前了，谁等得更久？','按任务编号配对，比较两套方案的共同完成任务。'],
    frontier:['调度解空间','哪些方案能兼顾多个目标？','至少需要两套任务完整且没有资源冲突的排程。']
  };
  S.methodLibrary=ctx=>{
    const {el,esc,state:s,openMethod}=ctx;
    const host=el('methods');
    const all=Object.keys(topics).filter(k=>S.methods[k]);
    const initial=s.explore||(S.methods[s.figureKind]?s.figureKind:'frontier');
    host.innerHTML=`<div class="m-head"><div><h1>调度可视化方法库</h1><p>先看合成示例，也可以把方法应用到当前数据。</p></div>
      <button data-act="library" class="btn">${S.icon('grid',16)}浏览场景库</button></div>
      <div class="m-layout">
        <div class="m-side panel" role="group" aria-label="按问题选图">${all.map((kind,i)=>{
          const [title,question]=topics[kind];
          return `<button data-method="${kind}"><span class="m-num">${String(i+1).padStart(2,'0')}</span><span><b>${title}</b><small>${question}</small></span>${S.icon('right',15)}</button>`;
        }).join('')}</div>
        <article class="panel m-preview" id="m-detail"></article>
      </div>`;
    const detail=el('m-detail');
    const examples=S.exampleIds.map(id=>{
      const d=S.example(id);
      return {id,d,p:S.analyze(d,d.plans.at(-1)),q:S.analyze(d,d.plans[0])};
    });
    const render=(kind,requested)=>{
      s.explore=kind;
      for(const b of host.querySelectorAll('[data-method]'))b.setAttribute('aria-pressed',b.dataset.method===kind);
      const method=S.methods[kind],[title,question,required]=topics[kind];
      const compatible=examples.filter(({d,p,q})=>method.available(d,p,q)===true);
      const id=compatible.some(t=>t.id===requested)?requested:method.sample;
      const data=compatible.find(t=>t.id===id).d;
      s.methodSample=id;
      const can=method.available(s.data,s.plan,s.other);
      const preview=S.makeFigure(data,{kind,...S.methodDemoOptions(kind,id,data),showTitle:false,widthMm:180});
      const select=compatible.length>1?`<select id="m-sample" aria-label="合成示例场景">${compatible.map(t=>`<option value="${t.id}" ${t.id===id?'selected':''}>${esc(t.d.title)}</option>`).join('')}</select>`:esc(data.title);
      detail.innerHTML=`<div class="m-top">
        <div><div class="m-caption">${select}　·　合成示例</div><h2>${esc(question)}</h2></div>
        <button class="btn primary" id="m-open" aria-label="打开${title}示例">${S.icon('play',15)}打开示例</button>
      </div>
      <div class="m-stage">${preview.svg}</div>
      <div class="m-summary">${esc(preview.info.summary||method.help)}</div>
      <div class="m-use"><div><strong>${esc(s.data.title)}</strong><span>${can===true?'可用当前数据':esc(typeof can==='string'?can:required)}</span>
        <p>${required}</p></div>${can===true?'<button id="m-use" class="btn">用当前数据分析</button>':'<button class="btn" data-act="import">导入数据</button>'}</div>`;
      if(el('m-sample'))el('m-sample').onchange=e=>render(kind,e.target.value);
      el('m-open').onclick=()=>openMethod(kind,true,{sample:id});
      detail.querySelector('.m-stage').onclick=e=>{
        const mark=e.target.closest('[data-solutions],[data-tasks]');
        if(!mark)return;
        const {solutions,tasks}=mark.dataset;
        openMethod(kind,true,{sample:id,...(solutions?{plan:JSON.parse(solutions)[0]}:{task:JSON.parse(tasks)[0]})});
      };
      if(el('m-use'))el('m-use').onclick=()=>openMethod(kind);
    };
    for(const b of host.querySelectorAll('[data-method]'))b.onclick=()=>render(b.dataset.method);
    render(all.includes(initial)?initial:all[0],s.methodSample);
  };
})(globalThis.Scope ||= {});

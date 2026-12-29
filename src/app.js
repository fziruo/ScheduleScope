(function main(S){
  'use strict';
  const el=id=>document.getElementById(id);
  const {icon,parse,analyze,example,resultsCsv}=S;
  const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const fmt=(v,max=1)=>v==null?'—':v.toLocaleString('zh-CN',{maximumFractionDigits:max});
  const pad=v=>String(v).padStart(2,'0');
  const s={page:'overview',speed:1,custom:null,loadW:0};
  const stage=el('popover'),modal=el('modal');
  let notifyTimer,menuTrigger=null,resizeTimer;
  function time(t,precise=false){
    if(t==null)return '—';
    if(s.data.origin===null)return fmt(t,precise?2:1)+' '+s.data.unit;
    const v=precise?Math.floor((s.data.origin+t)*60+.00001):Math.round(s.data.origin+t)*60;
    const day=Math.floor(v/86400);
    return (day?'D+'+day+' ':'')+pad(Math.floor(v/3600)%24)+':'+pad(Math.floor(v/60)%60)+(precise?':'+pad(v%60):'');
  }
  const duration=v=>v==null?'—':fmt(v,2)+' '+(s.data.unit==='min'?'分钟':s.data.unit);
  const resource=id=>s.res.get(id)?.name||id;
  const status=t=>`<span class="badge ${t.conflict?'late':t.status}">${t.conflict?'资源冲突':s.data.traceOnly?'已记录':({ok:'按时交付',late:'逾期交付',missing:'未排程',done:'已完成'})[t.status]}</span>`;
  const hideTip=()=>{el('tip').hidden=true;};
  function tip(e,html) {
    const t=el('tip');
    if(!stage.hidden||e.pointerType==='touch')return;
    t.innerHTML=html;t.hidden=false;
    t.style.left=Math.max(6,Math.min(e.clientX+13,innerWidth-t.offsetWidth-9))+'px';
    t.style.top=(e.clientY+t.offsetHeight+17>innerHeight?Math.max(6,e.clientY-t.offsetHeight-12):e.clientY+14)+'px';
  }
  function note(text) {
    clearTimeout(notifyTimer);const n=el('toast');n.hidden=false;n.textContent=text;
    notifyTimer=setTimeout(()=>n.hidden=true,2900);
  }
  const ctx={el,esc,fmt,time,duration,status,resource,note,go,tip,hideTip,state:s,refresh,save,openMethod,showStudy};
  const board=S.board(ctx),panels=S.panels(ctx),gallery=S.gallery(ctx),lab=S.labUI(ctx);
  document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
  function load(id,selectedKind,selection){
    board.pause();closeMenu();
    const data=selection?.dataset??(id==='custom'?s.custom:example(id));
    const preset=selectedKind?S.methodDemoOptions(selectedKind,id,data):null;
    Object.assign(s,{id,data,study:!!selection?.dataset,external:!!selection?.external,dynamic:!!selection?.dynamic,plans:data.plans.map(p=>analyze(data,p)),
      res:new Map(data.resources.map(r=>[r.id,r])),kinds:new Map(data.types.map(k=>[k.id,k])),
      hidden:new Set(),types:new Set(),left:0,zoom:1,now:Math.round(data.horizon*.32),
      load:null,query:'',status:'',choices:preset?.choice?{[selectedKind]:preset.choice}:{},pageNum:0,onlyChanged:false,sortKey:'release',order:1,
      active:selection?.plan??data.plans.at(-1).id,
      ref:selection?.plan===data.plans[0].id?data.plans.at(-1).id:data.plans[0].id,
      focus:selection?.task??preset?.focus??S.guides[id]?.focus??data.tasks[0].id});
    s.figureKind=S.guides[id]?.kind||(data.traceOnly?'timeline':data.domain==='compute'?'queues':data.plans.length>1&&data.tasks.some(t=>t.due!=null)?'margin':'load');
    if(selectedKind)s.figureKind=selectedKind;
    if(selection?.step!=null){
      s.choices.decision=String(selection.step);
      s.now=data.plans.find(a=>a.id===s.active).decision.events[selection.step].at;
    }
    if(s.page==='compare'&&s.plans.length===1)s.page='overview';
    refresh();
  }
  function refresh(){
    const d=s.data;
    s.plan=s.plans.find(p=>p.id===s.active);
    if(s.ref===s.plan.id)s.ref=s.plans.find(p=>p!==s.plan)?.id;
    s.other=s.plans.find(p=>p.id===s.ref);
    s.tasks=s.plan.lookup;s.selected=s.tasks.get(s.focus)?.steps[0];
    s.index=new Map(s.plan.activities.map((a,i)=>[a,i]));
    s.pageNum=0;
    el('title').textContent=d.title;
    el('origin').textContent=s.dynamic?'动态排程':s.external?'外部调度器':s.id==='custom'?'本地数据':s.study?'联动试验':'合成示例';
    el('meta').innerHTML=`${icon('clock',14)} ${time(0)} – ${time(d.horizon)} <i></i> ${d.resources.length} 个资源 <i></i> ${d.tasks.length} 项任务`;
    el('scenes').innerHTML=[['astro','satellite','天文观测'],['compute','chip','算力调度'],...(s.custom?[['custom','data','已导入']]:[])].map(([id,ic,name])=>
      `<button data-scene="${id}" aria-pressed="${s.id===id}">${icon(ic,16)}${name}</button>`).join('')+
      `<button data-act="library" aria-haspopup="dialog" aria-pressed="${!['astro','compute','custom'].includes(s.id)}">${icon('grid',16)}场景库</button>`;
    el('current-plan').innerHTML=icon('layers',16)+`<span>${esc(s.plan.name)}</span>`+icon('down',15);
    el('current-plan').disabled=s.plans.length===1;
    const warnings=[];
    if(d.traceOnly)warnings.push(s.dynamic?'此处显示动态排程的活动记录。按时数量和得分请在动态重排页查看。':'旧版时间线仅含执行记录，未推断任务是否完成及是否按时。');
    if(s.plan.conflicts.size)warnings.push(`当前方案有 ${s.plan.conflicts.size} 项活动占用重叠，条纹标出冲突，利用率按时间并集计算。`);
    el('notice').hidden=!warnings.length;el('notice').textContent=warnings.join(' ');
    panels.cards();go(s.page);
  }
  function go(page){
    board.pause();hideTip();closeMenu();s.page=page;
    if(el('board').classList.contains('expanded'))board.expand(false);
    for(const b of el('nav').querySelectorAll('button')){
      if(b.dataset.page===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
      el(b.dataset.page).hidden=b.dataset.page!==page;
    }
    const separate=page==='methods'||page==='lab';
    el('metrics').hidden=page==='figures'||separate;
    document.querySelector('main>.intro').hidden=separate;
    el('notice').hidden=separate||!el('notice').textContent;
    if(page!=='figures')gallery.collapse();
    if(page==='overview')board.render();
    else if(page==='lab')lab.render();
    else if(page==='figures')gallery.render();
    else if(page==='methods')S.methodLibrary(ctx);
    else if(page==='compare')panels.compare();
    else panels.list();
  }
  function showStudy(page,kind,selection){
    s.page=page;
    load(selection.external?'custom':selection.dataset.domain,kind,selection);
    if(page==='overview'){
      const e=s.tasks.get(s.focus)?.steps.find(a=>a.start===s.now);
      if(e)board.focus(e,true);
    }
    window.scrollTo(0,0);
  }
  function openLab(route){
    if(modal.open)modal.close();
    if(!s.data)load('astro');
    const [domain,policy,step,alternative]=(route||'').split('/');
    const id=!domain&&s.dynamic?'dynamic':!domain&&s.external?'external':['dynamic','external','astro','compute'].includes(domain)?domain:s.data.domain==='compute'?'compute':'astro';
    lab.enter(id,route?policy:s.study&&s.active==='trial'?s.ref:s.active,step,alternative,!!route);
    go('lab');window.scrollTo(0,0);
  }
  function openTask(id){
    s.focus=id;s.selected=s.tasks.get(id)?.steps[0];
    go('overview');
    if(s.selected)board.focus(s.selected,true);
    else note('当前方案未安排该任务');
    if(innerWidth<920)el('inspector').scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  function closeMenu(){
    stage.hidden=true;
    if(menuTrigger)menuTrigger.setAttribute('aria-expanded','false');
    menuTrigger=null;
  }
  function menu(trigger,content){
    if(trigger===menuTrigger&&!stage.hidden)return closeMenu();
    closeMenu();hideTip();menuTrigger=trigger;
    trigger.setAttribute('aria-expanded','true');
    stage.innerHTML=content;stage.hidden=false;
    const box=trigger.getBoundingClientRect();
    stage.style.left=Math.max(10,Math.min(innerWidth-stage.offsetWidth-10,box.right-stage.offsetWidth))+'px';
    stage.style.top=(box.bottom+stage.offsetHeight+12<=innerHeight?box.bottom+7:Math.max(8,box.top-stage.offsetHeight-7))+'px';
    stage.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  }
  const option=(act,value,name,ic,checked)=>`<button class="menu-item ${checked?'blue':''}" data-act="${act}" data-value="${esc(value)}">${ic?icon(ic,16):''}<span class="clip">${esc(name)}</span>${checked?icon('check',15):''}</button>`;
  function dialog(title,body){
    closeMenu();board.pause();
    modal.innerHTML=`<div class="spaced modal-top"><h2 id="modal-title">${title}</h2><button class="icon" data-act="close" aria-label="关闭">${icon('close',20)}</button></div><div class="modal-body">${body}</div>`;
    if(!modal.open)modal.showModal();
  }
  function help(){
    dialog('使用 ScheduleScope',`<h3>联动分析</h3>
      <p>内置天文和算力试验支持单步改选。点方案空间的坐标选择策略，点原方案活动看候选，再改选另一项可执行的任务。蓝点是原方案，橙框是改选后的结果，两轴都越小越好。不同规则可以重合。试排不参与原前沿的计算。</p>
      <p>点传导图的任务可核对两个方案的执行阶段和资源交换。只改变一次分派，后续继续用原来的规则。试排改变了哪些任务可以直接比较，连线只显示一种有资源记录支持的可能路径。导入的普通排程仍用原有分析功能。</p>
      <h3>外部调度器</h3><p>在联动分析里选「外部调度器」。用「导入基准」载入自己的可改选分派，导出请求并交给原调度程序，导入返回的完整结果。刷新后可恢复之前导出的请求。文件只在本页解析。本机适配器由使用者启动，点击「本机重排」才会向它提交请求。</p>
      <h3>探索时间线</h3>
      <p>选择活动块可追踪同一任务在各资源上的阶段。点右侧阶段跳到对应时刻。图例控制阶段显示，筛选可隐藏资源。加减号缩放，拖动放大后的空白区域平移，点百分比复位。</p>
      <p>红线是回放时钟。拖动标尺或进度条改变当前时刻，点播放或按空格连续回放。1× 用 30 秒回放整个场景。占用数量跟随时钟变化，卡片和任务详情均统计全程。隐藏资源只影响时间线显示。</p>
      <h3>指标口径</h3>
      <p>按时率为截止前或恰好截止时完成的任务数除以有截止时间的任务数。科学价值按时交付得全分，逾期得零。时延从到达到末阶段结束，P95 取排序后第 ⌈0.95n⌉ 项。等待是总时延扣除所有执行区间的并集。</p>
      <p>利用率为各资源占用时间之和除以总可用时间，冲突时间不重复计入。卡片小图显示累计走势，利用率为分时取样。对比按任务 ID 对齐，绿色表示改善。两边的串行阶段能一一对应时，会列出每个阶段前的等待变化。</p>
      <h3>图表分析与导出</h3>
      <p>「论文版」按 88.9 或 182 mm 重新排版，最小图中文字为 8 pt，默认关闭图内标题。「灰度出图」同时影响预览与下载。投稿前按目标模板复核尺寸和字体。</p>
      <p>点交付余量图中的任务，再看余量轨迹。等待队列上下对照两套方案，颜色代表下一个执行阶段。右侧可选择图宽、语言和标题，下载独立 SVG、高清 PNG，或通过浏览器打印单图。演示时双击图表放大，Esc 返回。</p>
      <h3>样例边界</h3>
      <p>打开「场景库」，按领域、视角或关键词搜索，点「仅看可演示」筛选内置示例。示例均使用合成数据。建议图形包含未来设计方向，来源链接仅在点击后访问外网。</p>
      <p>${esc(S.guides[s.id]?.note||'导入数据的可靠性和约束条件以数据提供者的定义为准。')}</p>
      <h3>本地使用</h3><p>文件仅在当前页面内解析。刷新恢复内置示例。导出场景 JSON 保留全部方案，任务 CSV 只含当前方案的汇总。Esc 收起菜单或退出展开模式。</p>`);
  }
  function importView(){
    dialog('导入调度数据',`<div id="drop"><span class="dropmark">${icon('upload',24)}</span><h3>拖入 JSON 或 CSV 文件</h3><p>在本页离线解析，文件上限 10 MB</p><button data-act="choose" class="btn primary">选择文件</button></div>
     <div id="problem" role="alert" hidden></div><h3>支持的格式</h3>
     <p>要接入自己的调度器，可导入 replay/v1 或 dynamic/v1 基准、请求或结果，或进入「联动分析 → 外部调度器」。</p>
     <p>ScheduleScope v1 JSON 可保存多套方案。旧版 visual_schedule.csv 支持 satellite、task、kind、start_min、end_min，也可用 resource 替代 satellite。旧记录仅用于时间线展示。</p>
     <div class="inline fields wrap"><button data-act="sample" data-value="astro" class="linkbtn">${icon('download',15)} 天文示例 JSON</button><button data-act="sample" data-value="compute" class="linkbtn">${icon('download',15)} 算力示例 JSON</button></div>`);
    const drop=el('drop');
    drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag');};
    drop.ondragleave=()=>drop.classList.remove('drag');
    drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');readFile(e.dataTransfer.files[0]);};
  }
  async function readFile(file){
    if(!file)return;
    try{
      S.check(file.size<=10*1024*1024,'文件超过 10 MB，请精简活动记录');
      const raw=await file.text();
      if(!modal.open||!el('problem'))return;
      if(raw.trimStart().startsWith('{')){
        const record=JSON.parse(raw);
        if(record?.protocol!=null){
          lab.receive(record);modal.close();go('lab');window.scrollTo(0,0);return;
        }
      }
      const data=parse(raw);
      s.custom=data;
        if(s.page==='lab')s.page='overview';
        load('custom');modal.close();note('已加载 '+data.title);
    }catch(e){
      const box=el('problem');
      if(box){box.hidden=false;box.textContent='导入失败。'+e.message.slice(0,260);}
    }
  }
  function save(data,name,type){
    const url=URL.createObjectURL(new Blob([data],{type}));
    const a=document.createElement('a');
    a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function setTheme(dark){
    document.documentElement.dataset.theme=dark?'dark':'light';
    const trigger=document.querySelector('[data-act=theme]');
    trigger.innerHTML=icon(dark?'sun':'moon');
    trigger.title=dark?'浅色模式':'深色模式';trigger.setAttribute('aria-label',trigger.title);
    try{localStorage.setItem('schedulescope.theme',dark?'dark':'light');}catch{}
  }
  function filter(button){
    menu(button,`<div class="spaced menu-title"><b>显示资源</b><button class="linkbtn" data-act="clear">全部显示</button></div><div class="checks">`+
      s.data.resources.map((r,i)=>`<label><input type="checkbox" data-res="${i}" ${s.hidden.has(r.id)?'':'checked'}>${icon(r.icon,16)}<span class="clip">${esc(r.name)}</span></label>`).join('')+'</div>');
  }
  function openDemo(id){
    if(!S.exampleIds.includes(id))return;
    if(modal.open)modal.close();
    s.page='figures';load(id);window.scrollTo(0,0);
  }
  function openMethod(kind,sample=false,selection){
    if(!Object.hasOwn(S.methods,kind))return;
    if(modal.open)modal.close();
    s.explore=kind;
    if(sample){
        s.methodSample=selection?.sample||S.methods[kind].sample;
        s.page='figures';load(s.methodSample,kind,selection);
    }else{
      s.figureKind=kind;go('figures');
    }
    window.scrollTo(0,0);
  }
  const actions={
    lab:()=>openLab(),
    labexport:b=>lab.exportFile(b.dataset.value),
    library:()=>S.openLibrary(ctx,dialog),
    method:b=>openMethod(b.dataset.value,true,{sample:s.page==='methods'?s.methodSample:undefined}),
    demo:b=>openDemo(b.dataset.value),
    plans:b=>menu(b,`<div class="menu-title">选择方案</div>`+s.plans.map(p=>option('switch',p.id,p.name,'layers',s.active===p.id)).join('')),
    switch:b=>{if(b.dataset.value===s.ref)s.ref=s.active;s.active=b.dataset.value;refresh();},
    swap:()=>{[s.active,s.ref]=[s.ref,s.active];refresh();},
    filter,clear:()=>{s.hidden.clear();s.types.clear();board.tracks();},
    fit:()=>board.zoom(1),in:()=>board.zoom(s.zoom*2),out:()=>board.zoom(s.zoom/2),
    expand:()=>board.expand(),play:()=>board.play(),reset:()=>{board.pause();board.setTime(0);},
    speed:b=>menu(b,[.5,1,2,4,8].map(v=>option('rate',v,v+'×',null,v===s.speed)).join('')),
    rate:b=>{s.speed=+b.dataset.value;board.updateCursor();},
    locate:()=>s.selected?board.focus(s.selected,true):note('当前任务没有排程'),
    'task-compare':()=>{s.onlyChanged=false;go('compare');},
    prev:()=>{s.pageNum--;panels.records();},next:()=>{s.pageNum++;panels.records();},
    import:importView,choose:()=>el('file').click(),
    sample:b=>save(JSON.stringify(example(b.dataset.value),null,2),'schedule-'+b.dataset.value+'.json','application/json'),
    exports:b=>s.page==='lab'?menu(b,option('labexport','figure','打开图表分析并出图','pulse')+option('labexport','pair','原方案与试排 · JSON','data')+option('labexport','all','全部方案与基准 · JSON','layers')+option('labexport','report','分派与影响记录 · JSON','list')):
      s.page==='methods'?menu(b,option('method',s.explore,'打开示例并出图','pulse')+option('sample',s.methodSample,'示例场景 · JSON','data')):
      menu(b,option('figure','','导出图表…','pulse')+option('json','','场景数据 · JSON','data')+option('csv','','任务明细 · CSV','grid')+option('print','','打印当前页面','file')),
    figure:b=>{s.figureKind=b.dataset.value||({overview:'timeline',compare:'task'})[s.page]||s.figureKind;go('figures');window.scrollTo(0,0);},
    csv:()=>save(resultsCsv(s.data,s.plan),'ScheduleScope-'+s.id+'-tasks.csv','text/csv;charset=utf-8'),
    json:()=>save(JSON.stringify(s.data,null,2),'ScheduleScope-'+s.id+'.json','application/json'),
    print:()=>{board.pause();window.print();},
    help,close:()=>modal.close(),theme:()=>setTheme(document.documentElement.dataset.theme!=='dark')
  };
  el('file').onchange=e=>{const file=e.target.files[0];e.target.value='';readFile(file);};
  stage.onchange=e=>{
    if(!e.target.hasAttribute('data-res'))return;
    const id=s.data.resources[+e.target.dataset.res].id;
    if(e.target.checked)s.hidden.delete(id);
    else if(s.hidden.size<s.data.resources.length-1)s.hidden.add(id);
    else {e.target.checked=true;note('请至少保留一个资源');}
    board.tracks();
  };
  document.addEventListener('click',e=>{
    const b=e.target.closest('button,[data-open]');
    if(!stage.contains(e.target)&&menuTrigger!==b)closeMenu();
    if(!b)return;
    const v=b.dataset;
    if(v.act){
      if(stage.contains(b))closeMenu();
      actions[v.act]?.(b);
    }else if(v.page==='lab'){if(s.page!=='lab')openLab();}
    else if(v.page&&s.page==='lab')lab.leave(v.page);
    else if(v.page)go(v.page);
    else if(v.scene&&(v.scene!==s.id||s.study))load(v.scene);
    else if(v.kind!=null){
      if(s.types.has(v.kind))s.types.delete(v.kind);
      else if(s.types.size<s.data.types.length-1)s.types.add(v.kind);
      else return note('请至少保留一个阶段');
      board.tracks();
    }else if(v.locate!=null)board.focus(s.plan.activities[+v.locate],true);
    else if(v.open!=null)openTask(v.open);
    else if(v.pair!=null){
      s.focus=v.pair;s.selected=s.tasks.get(v.pair).steps[0];
      document.querySelectorAll('.comprow').forEach(x=>x.classList.toggle('active',x===b));
      panels.currentPair();el('pair').scrollIntoView({behavior:'smooth',block:'nearest'});
    }else if(v.sort){
      s.order=s.sortKey===v.sort?-s.order:1;s.sortKey=v.sort;s.pageNum=0;panels.records();
    }
  });
  document.addEventListener('keydown',e=>{
    if(modal.open)return;
    if(e.key==='Escape'){
      if(!stage.hidden){const t=menuTrigger;closeMenu();t?.focus();}
      else if(el('board').classList.contains('expanded'))board.expand(false);
      else gallery.collapse();
    }else if(e.code==='Space'&&s.page==='overview'&&!e.target.closest('input,button,select')){
      e.preventDefault();board.play();
    }
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)board.pause();});
  window.addEventListener('scroll',()=>{closeMenu();hideTip();},{passive:true});
  const ro=new ResizeObserver(()=>{
    if(s.page!=='overview')return;
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(()=>{if(s.page==='overview'){board.tracks();board.loadPlot();}},45);
  });
  try{if(localStorage.getItem('schedulescope.theme')==='dark')setTheme(true);}catch{}
  function openExample(){
    const route=location.hash;
    if(route==='#dynamic')return openLab('dynamic');
    if(route==='#connect')return openLab('external');
    if(route.startsWith('#lab='))return openLab(route.slice(5));
    if(route.startsWith('#method=')){
      const [kind,sample]=route.slice(8).split('/');
      if(Object.hasOwn(S.methods,kind))return openMethod(kind,true,{sample:S.exampleIds.includes(sample)?sample:undefined});
    }
    if(route==='#methods'){
      if(modal.open)modal.close();
      if(!s.data)load('astro');
      go('methods');return;
    }
    if(route.startsWith('#paper=')&&S.exampleIds.includes(route.slice(7))){
      gallery.setStyle('paper');return openDemo(route.slice(7));
    }
    if(route.startsWith('#demo=')&&S.exampleIds.includes(route.slice(6)))return openDemo(route.slice(6));
    if(modal.open)modal.close();
    if(route==='#catalog'){
      if(!s.data)load('astro');
      actions.library();return;
    }
    if(['#figures','#compute-figures'].includes(location.hash))s.page='figures';
    load(location.hash==='#compute-figures'?'compute':'astro');
  }
  openExample();ro.observe(el('board'));
  window.addEventListener('hashchange',()=>{if(['#figures','#compute-figures','#catalog','#methods','#connect','#dynamic'].includes(location.hash)||/^#(demo|paper|method|lab)=/.test(location.hash))openExample();});
})(globalThis.Scope ||= {});

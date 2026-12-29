(function(S){
  'use strict';
  S.dynamicUI=(ctx,refresh)=>{
  const {esc,save,showStudy,fmt,note}=ctx;
  const {protocol}=S.dynamic;
  const x={};
  const files=(val,part)=>save(JSON.stringify(val,null,2),'ScheduleScope-dynamic-'+part+'.json','application/json');
  const transport={mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'};
  let live=false,checked=false,controller;
  async function detect(){
    if(checked||location.protocol!=='http:'||!['127.0.0.1','localhost'].includes(location.hostname))return;
    checked=true;
    try{
      const info=await (await fetch('/api/replay',{...transport,signal:AbortSignal.timeout(3500)})).json();
      live=info.enabled===true&&info.protocol===protocol;
      if(live)refresh();
    }catch{live=false;}
  }
  function cancel(){
    controller?.abort();controller=null;x.busy=false;
  }
  function stage(p,c,restored){
    cancel();
    const pending=restored||(c?x.model.request(p.id,c.option):null);
    Object.assign(x,{base:p,decision:c,pending,trial:null,result:null,source:'',error:'',
      mode:x.scene.resources.find(r=>r.id===c?.sat)?.group||x.scene.resources[0].group,
      filter:'all',metric:'score',focus:c?.original||p.alerts[0].id});
  }
  function open(data){
    const model=S.dynamic.open(data||S.dynamicDemo.baseline());
    Object.assign(x,{model,scene:model.scene,demo:!data});
    const p=model.scene.plans[0];
    stage(p,p.choices[0]);
    detect();
  }
  function enter(reset){
    if(!x.scene)return open();
    if(reset)stage(x.scene.plans[0],x.scene.plans[0].choices[0]);
  }
  function receive(data,source='文件回传'){
    if(data?.type==='baseline')return open(data);
    if(!x.model)throw Error('请先导入对应的动态基准。');
    if(data?.type==='request'){
      const q=x.model.verify(data),p=x.scene.plans.find(r=>r.id===q.planId);
      return stage(p,p.choices.find(c=>c.option===q.option),q);
    }
    if(!x.pending)throw Error('请先选择备选动作或导入对应请求。');
    const trial=x.model.accept(x.pending,data);
    cancel();
    Object.assign(x,{trial,source,result:data,error:'',focus:x.decision.alternative,filter:'all'});
  }
  async function run(local){
    if(x.busy||!x.pending||!(local?live:x.demo))return;
    const q=x.pending,ctrl=controller=new AbortController();
    const timeout=setTimeout(()=>ctrl.abort(),37000);
    Object.assign(x,{busy:true,error:'',trial:null,result:null,source:''});
    refresh();
    try{
      if(local){
        const res=await fetch('/api/replay',{...transport,method:'POST',headers:{'Content-Type':'application/json'},signal:ctrl.signal,body:JSON.stringify(q)});
        const body=await res.json();
        if(x.pending!==q||controller!==ctrl)return;
        if(!res.ok)throw Error(body.message||'重排失败。');
        receive(body,'本机重排');
      }else receive(S.dynamicDemo.replay(q),'内置示例重排');
    }catch(e){
      if(controller!==ctrl)return;
      x.error=ctrl.signal.aborted?'本机调用超时。':e.message;
    }finally{
      clearTimeout(timeout);
      if(controller===ctrl)cancel();
    }
    refresh();
  }
  function dataset(){
    const {title,unit,horizon,resources,types}=x.scene;
    const plans=x.trial?[x.base,{...x.trial,id:x.base.id==='trial'?'alternate':'trial',name:'改选后'}]:x.scene.plans;
    return S.normalize({version:1,title,unit,horizon,resources,types,traceOnly:true,
      tasks:x.base.alerts.map(({id})=>({id})),plans});
  }
  function leave(page){
    const data=dataset();
    showStudy(page,page==='figures'?'timeline':undefined,{dataset:data,external:true,dynamic:true,
      task:x.focus,plan:x.trial?data.plans[1].id:x.base.id});
  }
  function exportFile(option){
    if(option==='figure')return leave('figures');
    if(option==='pair'&&!x.trial)return note('请先完成重排。');
    if(option==='all')return files(x.scene,'baseline');
    if(option==='pair')return files(dataset(),'pair');
    files({baseline:x.scene,request:x.pending,result:x.result,source:x.source},'report');
  }
  function totals(p){
    const sum=k=>p.alerts.reduce((n,r)=>n+r[k],0);
    return {score:sum('score'),onTime:sum('onTime'),products:sum('products'),visits:sum('visits'),
      used:p.activities.reduce((n,a)=>n+(a.end-a.start)*a.resources.length,0)};
  }
  const button=(act,title,cls='btn',disabled=false)=>`<button type="button" data-dy="${act}" class="${cls}" ${disabled?'disabled':''}>${title}</button>`;
  const select=(kind,label,items,active)=>`<select aria-label="${label}" data-dyselect="${kind}">${items.map(([id,name])=>`<option value="${esc(id)}" ${id===active?'selected':''}>${esc(name)}</option>`).join('')}</select>`;
  function space(){
    const {scene,base,trial}=x;
    const all=(trial?[...scene.plans,trial]:scene.plans).map(p=>({p,...totals(p)}));
    const axis=(key,a,b)=>{
      const data=all.map(t=>t[key]),l=Math.min(...data),h=Math.max(...data);
      return {ticks:l===h?[l]:[l,(l+h)/2,h],at:t=>l===h?(a+b)/2:a+(b-a)*(t-l)/(h-l)};
    };
    const X=axis('used',93,308),Y=axis('score',126,38);
    const grid=X.ticks.map(t=>`<path d="M${X.at(t)} 24V140"/><text x="${X.at(t)}" y="155" text-anchor="middle">${fmt(t,3)}</text>`).join('')+
      Y.ticks.map(t=>`<path d="M65 ${Y.at(t)}H339"/><text x="59" y="${Y.at(t)+4}" text-anchor="end">${fmt(t,3)}</text>`).join('');
    const groups=new Map(),pos=o=>[X.at(o.used),Y.at(o.score)];
    for(const o of all){
      const k=pos(o).join();
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(o);
    }
    const path=trial?`<path d="M${pos(all.find(o=>o.p===base))}L${pos(all.at(-1))}" stroke="var(--probe)" fill="none" stroke-dasharray="4 3"/>`:'';
    const marks=[...groups.values()].map(group=>{
      const [a,b]=pos(group[0]),rows=group.filter(t=>t.p!==trial);
      const active=rows.findIndex(t=>t.p===base),next=rows[(active+1)%rows.length]?.p;
      const hint=group.map(o=>`${o.p===trial?'改选后':o.p.name} · 占用 ${fmt(o.used,3)} · 得分 ${fmt(o.score,3)}`).join(' / ');
      const hit=next?`data-dyplan="${esc(next.id)}" tabindex="0" role="button" aria-label="${esc(hint)}"`:'';
      return `<g transform="translate(${a},${b})" ${hit}><title>${esc(hint)}</title>
      ${rows.length?`<circle r="12" fill="var(--primary)" opacity="${active>=0 ? .14 : 0}"/><circle r="5" fill="${active>=0?'var(--primary)':'var(--mint)'}"/>`:''}
      ${rows.length!==group.length?'<rect x="-6" y="-6" width="12" height="12" transform="rotate(45)" fill="none" stroke="var(--probe)" stroke-width="2"/>':''}
      ${group.length>1?`<text x="11" y="4" font-size="11" fill="var(--muted)">×${group.length}</text>`:''}</g>`;
    }).join('');
    return `<article class="panel dy-space"><div class="dy-row"><h2>方案空间</h2>${select('plan','动态方案',scene.plans.map(p=>[p.id,p.name]),base.id)}</div>
      <svg viewBox="0 0 355 182" role="group" aria-label="资源占用与得分，左上方更优"><g font-size="11" fill="var(--muted)">
      <text x="10" y="13">得分 ↑</text><text x="196" y="177" text-anchor="middle">资源占用总时长 (${scene.unit}) ↓</text>
      <g class="dy-grid">${grid}</g></g>${path}${marks}</svg>
      <p class="dy-sub">● 当前方案　${trial?'◇ 改选后　':''}重合点可轮换</p></article>`;
  }

  function controls(){
    const {scene,base,decision:q,trial,pending,busy}=x;
    const steps=new Map(base.choices.map(c=>[c.event,c]));
    const choices=base.choices.filter(c=>c.event===q?.event);
    const counts=new Map();
    for(const c of choices)counts.set(c.alternative,(counts.get(c.alternative)||0)+1);
    const explain=target=>`${esc(scene.types.find(k=>k.id===target.kind).name)} · ${esc(target.team.join(' + '))} · ${fmt(target.start,4)} ${scene.unit} 开始`;
    return `<article class="panel dy-pick"><div class="dy-row"><h2>${esc(scene.title)}</h2>
      ${button('open','导入动态基准','btn')}${!x.demo?button('demo','恢复示例','plain'):''}</div>
      ${q?`<div class="dy-row dy-steps">${select('step','动态决策',Array.from(steps,([k,r])=>[k,`#${k}　${fmt(r.at,4)} ${scene.unit} · ${r.sat} · ${r.original}`]),q.event)}
      <span class="dy-sub">${steps.size} 个决策 · ${base.choices.length} 种改选</span></div>
      <div class="dy-pair"><div><small>原选</small><b>${esc(q.original)}</b><span>${explain(q.old)}</span></div>
      ${S.icon('arrow',18)}<div><small>改选目标</small>${select('option','改选目标',choices.map(c=>[c.option,c.alternative+(counts.get(c.alternative)>1?' · '+c.new.team.join(' + ')+' #'+c.option:'')]),q.option)}
      <span>${explain(q.new)}</span></div></div>`:'<p class="dy-info">当前方案没有开放改选，可查看基准排程。</p>'}
      <div class="dy-row dy-act"><span role="status">${busy?'正在调用本机调度器…':trial?esc(x.source)+' · 已校验':q?'点排程上的圆点选择决策':'只读排程'}</span>
        ${button('request','导出请求','btn',!pending||busy)}
        ${button('import','导入结果','btn',!pending||busy)}
        ${x.demo?button('sample',trial?'再次运行':'运行改选','btn primary',!pending||busy):''}
        ${live?button('run','本机重排',x.demo?'btn':'btn primary',!pending||busy):''}</div>
      <details class="dy-sub"><summary>接入自己的调度器${q?' · 查看请求':''}</summary>
      <p>导入 dynamic/v1 基准，选定备选，导出请求。由自己的程序完成重排，再导入结果。重新打开时先导入基准，再恢复请求。只有点击本机重排会向同源服务提交改选请求。</p>${button('restore','恢复请求','btn')}
      ${q?`<pre>${esc(JSON.stringify(pending,null,2))}</pre>`:''}</details>
      ${x.error?`<p class="dy-error" role="alert">${esc(x.error)}</p>`:''}</article>`;
  }
  function metrics(){
    const l=totals(x.base),r=x.trial&&totals(x.trial);
    return `<div class="panel dy-kpi">${Object.entries({score:'总得分',onTime:'按时数量',products:'产出数量',visits:'执行次数',used:`资源占用总时长 (${x.scene.unit})`}).map(([k,title])=>`<div><span>${title}</span>
    <p>${r?`<small>${fmt(l[k],2)} → </small>`:''}<b>${fmt((r||l)[k],2)}</b></p></div>`).join('')}</div>`;
  }
  function render(host,head,keep){
    const positions=keep?['.ss-tv-scroll','.ss-ef-bars','.ss-ef-lists'].map(k=>{
      const e=host.querySelector(k);
      return [k,e?.scrollLeft||0,e?.scrollTop||0];
    }):[];
    host.innerHTML=head+`<div class="dy"><div class="dy-hero">${space()}${controls()}</div>
      ${metrics()}<article class="panel dy-board">${S.timelineView(x)}</article>
      <div class="dy-diffs">${S.effectView(x)}</div>
      <p class="lx-foot">任务按稳定编号对齐。得分、按时数量与产出由调度器提供，资源时长按每项活动占用的资源数累计。差异反映两次排程的变化，不能单独证明因果关系。</p></div>`;
    for(const [k,left,top] of positions)host.querySelector(k)?.scrollTo(left,top);
  }
  function chooseEvent(k){
    const q=x.base.choices.find(c=>c.event===k);
    if(q&&x.decision?.event!==k)stage(x.base,q);
  }
  function change(t){
    const key=t.dataset.dyselect,v=t.value;
    if(key==='step')chooseEvent(+v);
    else if(key==='option')stage(x.base,x.base.choices.find(c=>c.option===+v));
    else if(key==='plan'){
      const p=x.scene.plans.find(a=>a.id===v);
      stage(p,p.choices[0]);
    }else return;
    refresh();
    ctx.el('lab').querySelector(`[data-dyselect="${key}"]`)?.focus({preventScroll:true});
  }
  function pick(kind){
    const file=document.createElement('input');
    file.type='file';file.accept='.json,application/json';
    const before=x.pending,model=x.model;
    file.onchange=async()=>{
      if(!file.files.length)return;
      try{
        const item=file.files[0];
        S.check(item.size<=10*1024*1024,'请使用 10 MiB 以内的 JSON 文件。');
        const data=JSON.parse(await item.text());
        if(model!==x.model||before!==x.pending)return;
        S.check(data?.type===kind,'请选择与操作匹配的文件。');
        receive(data);
      }catch(e){x.error=e instanceof SyntaxError?'请检查 JSON 格式。':e.message;}
      refresh();
    };
    file.click();
  }
  function activate(e){
    const t=e.target.closest('[data-dy],[data-dyplan],[data-mode],[data-filter],[data-event],[data-focus],[data-metric]');
    if(!t)return;
    const a=t.dataset,lab=ctx.el('lab');
    if(a.dyplan){
      const p=x.scene.plans.find(r=>r.id===a.dyplan);
      if(p!==x.base)stage(p,p.choices[0]);
    }else if(a.event){chooseEvent(+a.event);x.focus=x.decision.original;}
    else if(a.focus)x.focus=a.focus;
    else if(a.mode)x.mode=a.mode;
    else if(a.filter)x.filter=a.filter;
    else if(a.metric)x.metric=a.metric;
    else switch(a.dy){
      case 'open':return pick('baseline');
      case 'restore':return pick('request');
      case 'import':return pick('result');
      case 'request':return files(x.pending,'request');
      case 'demo':open();break;
      case 'sample':return run(false);
      case 'run':return run(true);
      default:return;
    }
    refresh();
    if(a.event)lab.querySelector('.dy-pick').scrollIntoView({block:'nearest'});
    if(a.focus&&t.closest('.dy-board')){
      const chosen=lab.querySelector('.ss-ef-bars [aria-pressed=true]');
      if(chosen)chosen.scrollIntoView({block:'nearest'});
      lab.querySelector('.dy-diffs').scrollIntoView({block:'nearest'});
    }
  }
  return {enter,receive,change,activate,render,leave,exportFile,cancel,badge:()=>x.demo?'合成示例':'动态数据'};

  };
})(globalThis.Scope ||= {});

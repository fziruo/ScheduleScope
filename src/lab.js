(function linkedAnalysis(S){
  'use strict';
  S.labUI=ctx=>{
    const {el,fmt,esc,save,note,showStudy}=ctx,icon=S.icon;
    const host=el('lab'),models=new Map(),x={};
    const metrics={loss:'逾期价值损失',p95:'P95 时延',span:'总工期',late:'逾期任务数'};
    const time=t=>clock(x.model.d,t);
    const pretty=n=>fmt(n,2);
    const unit=()=>x.model.d.unit==='min'?'分钟':x.model.d.unit;
    const kindName=k=>x.model.d.types.find(t=>t.id===k)?.name||k;
    const join=rr=>esc(rr.join(' + '));
    const signed=v=>(v>0?'+':v<0?'−':'')+pretty(Math.abs(v));
    const direction=v=>v<0?'early':v>0?'late':'flat';
    const options=(items,v)=>items.map(([id,title])=>`<option value="${esc(id)}"${v===id?' selected':''}>${esc(title)}</option>`).join('');
    const act=(cmd,text,attr='')=>`<button type="button" data-lab="${cmd}" ${attr}>${text}</button>`;
    const title=(n,name)=>`<h2><i>0${n}</i>${esc(name)}</h2>`;
    const bridge=S.connector(ctx,x,{render,title,act,time,kindName,fmt});
    const dynamic=S.dynamicUI(ctx,()=>{if(x.id==='dynamic'&&ctx.state.page==='lab')render(true);});
    const metricLabel=k=>metrics[k]||'平均时延';
    function clock(d,t){
      if(t==null)return '—';
      if(d.origin==null)return fmt(t,4)+' '+d.unit;
      const v=Math.round((d.origin+t)*60);
      return [Math.floor(v/3600),Math.floor(v/60)%60,...(v%60?[v%60]:[])].map(n=>String(n).padStart(2,'0')).join(':');
    }
    function enter(id,policy,step,alternative,force=false){
      if(id==='dynamic'){
        if(x.model?.external)bridge.cancel();
        dynamic.enter(x.id===id&&force);
        x.id=id;return;
      }
      if(x.id==='dynamic')dynamic.cancel();
      if(id==='external'){if(x.id!==id||force)bridge.open();return;}
      if(x.model?.external)bridge.cancel();
      if(!models.has(id))models.set(id,S.laboratory(id));
      const model=models.get(id);
      const active=model.runs.has(policy)?policy:'edf';
      if(!force&&x.id===id&&x.active===active)return;
      if(x.id!==id||force)x.metric=id==='astro'?'loss':'p95';
      Object.assign(x,{id,model,active,run:model.runs.get(active),mode:'base',view:'network'});
      const index=Number(step)-1;
      if(Number.isInteger(index)&&x.run.records[index])chooseStep(index,alternative);
      else suggest();
    }
    function suggest(){
      const {index,task}=x.model.recommend(x.active);
      chooseStep(index,task);
    }
    function chooseStep(index,task){
      const record=x.run.records[index];
      if(!record)return;
      if(x.model.external)return bridge.stage(index,task);
      const list=record.candidates.filter(c=>c.eligible&&c.task!==record.chosen);
      const alt=list.find(c=>c.task===task)||list.find(c=>c.resources.some(r=>record.activity.resources.includes(r)))||list[0];
      const trial=alt?x.model.replay(x.active,index,alt.task):null;
      Object.assign(x,{index,record,trial,focus:record.chosen,inspect:record.chosen,mode:trial?x.mode:'base'});
    }
    function selectPlan(id){
      if(!x.model.runs.has(id)||x.active===id)return;
      x.active=id;x.run=x.model.runs.get(id);x.mode='base';suggest();
    }
    function nextChoice(){
      const choices=x.run.choices;
      const pick=choices.find(a=>a.index>x.index)||choices[0];
      if(pick)chooseStep(pick.index,pick.task);
    }
    function metricText(k,n){
      return pretty(n)+' '+(k==='loss'?'分':k==='late'?'项':x.model.d.unit);
    }
    function space(){
      const {model,active,metric,run}=x;
      const {svg,front,groups}=S.choiceSpace({points:model.points,active,metric,unit:model.d.unit,esc,probe:x.trial?.point});
      const keys=model.external?['span','p95',...(model.d.tasks.some(t=>t.due!=null)?['late']:[]),...(model.d.tasks.some(t=>t.due!=null&&t.value!=null)?['loss']:[])]:
        x.id==='astro'?['loss','p95','late','span']:['p95','span','late'];
      return `<article class="panel lab-space">
        <div class="lx-bar">${title(1,'方案空间')}<select aria-label="纵轴指标" data-control="metric">${options(keys.map(k=>[k,metrics[k]]),metric)}</select></div>
        <div class="lx-chart">${svg}</div>
        <div class="lx-key"><span><i class="lx-diamond"></i>非支配 ${front.length} / ${model.points.length}</span>${x.trial?'<span title="试排不参与原方案的前沿计算"><i class="lx-probe"></i>改选后</span>':''}<span>${groups} 个点 · 重合可轮换</span></div>
        <div class="lx-picked"><span class="lx-dot"></span><select data-control="plan" aria-label="选择调度方案">${options(model.points.map(p=>[p.id,p.name]),active)}</select>
        <span>${metricText('mean',run.point.mean)}　/　${metricText(metric,run.point[metric])}</span></div>
      </article>`;
    }
    function schedule(){
      const {model,run,index,mode,trial,focus,record}=x;
      const d=model.d;
      const graph=S.replayBoard({d,plan:run.plan,trial:trial?.plan,index,focus,esc,time,mode});
      const modes=[['base','原方案'],['trial','改选后'],['both','上下对照']];
      const tabs=modes.map(([id,label])=>act(id,label,`aria-pressed="${mode===id}" ${id!=='base'&&!trial?'disabled':''}`)).join('');
      const items=run.records.map((r,i)=>[i,`${String(i+1).padStart(2,'0')}　${time(r.at)} · ${r.chosen}　${kindName(r.activity.kind)}`]);
      return `<article class="panel lab-time">
        <div class="lx-bar">${title(2,'资源排程')}<div class="lx-seg">${tabs}</div></div>
        <div class="lx-leg">${d.types.map((t,i)=>`<span><b style="background:${S.replayColors[i%S.replayColors.length]}"></b>${esc(t.name)}</span>`).join('')}
        ${trial?'<span><b class="lx-change"></b>有变化</span>':''}<small>${mode==='both'?'上原方案 · 下改选后':mode==='trial'?'点活动追踪任务':'点活动查看分派'}</small></div>
        <div class="lx-board">${graph}</div>
        <div class="lx-toolbar">
          ${act('prev',icon('left',15),`aria-label="上一次分派" ${index===0?'disabled':''}`)}
          <select aria-label="分派记录" data-control="step">${options(items,index)}</select>
          ${act('next',icon('right',15),`aria-label="下一次分派" ${index===items.length-1?'disabled':''}`)}
          <span>${index+1} / ${items.length}</span>
          ${act('skip','下一个可改选时刻 '+icon('arrow',15),`${run.choices.length?'':'disabled'}`)}
        </div>
      </article>`;
    }

    function why(record){
      const {rule}=x.run;
      const available=record.candidates.filter(c=>c.eligible);
      const [winner,next]=available;
      const blocked=record.candidates.indexOf(winner);
      const skip=blocked?`前 ${blocked} 项缺少可用资源。`:'';
      if(!next)return `${skip}只有 ${winner.task} 具备开工条件。`;
      const criterion=winner.value!==next.value?
        (rule.metric==='due'?'截止最早':rule.metric==='ready'?'就绪最早':'排序值最小'):
        winner.ready!==next.ready?'分值相同但就绪更早':
        x.run.plan.lookup.get(winner.task).release!==x.run.plan.lookup.get(next.task).release?'分值和就绪时刻相同但到达更早':'同分且就绪、到达时刻都相同，编号靠前';
      return `${skip}${winner.task} 在 ${available.length} 项可选任务中${criterion}。`;
    }
    function dispatch(){
      if(x.model.external)return bridge.candidates();
      const {record:r,run,trial}=x;
      const {rule}=run;
      const target=r.candidates.find(c=>c.task===x.inspect)||r.candidates.find(c=>c.task===r.chosen);
      const val=c=>rule.metric==='score'?fmt(c.value,4):time(c.value);
      const lines=r.candidates.map((c,i)=>{
        const picked=c.task===r.chosen,alternative=c.task===trial?.task;
        const action=picked?'<span class="lx-picked-badge">原选</span>':!c.eligible?'<span class="lx-busy">资源忙</span>':
          `<button class="lx-try" data-try="${c.task}" aria-label="改选 ${c.task}" aria-pressed="${alternative}">${alternative?'已试排':'改选'}</button>`;
        return `<div class="lx-candidate${picked?' is-winner':''}${alternative?' is-alt':''}">
          <button data-inspect="${c.task}" aria-label="查看候选 ${c.task}" aria-pressed="${x.inspect===c.task}">
          <span>${i+1}</span><b>${c.task}</b><span>${kindName(c.kind)}</span><span title="${c.value}">${val(c)}</span></button>${action}</div>`;
      }).join('');
      const blockers=target.blocked.map(b=>`${b.resource} 由 ${b.task} 占用至 ${time(b.end)}`);
      const details=target.eligible?`${join(target.resources)} 可用，耗时 ${target.duration} ${unit()}。`:
        `当前没有可用的资源组合。${blockers.join('。')}。`;
      return `<article class="panel lab-decision">
        <div class="lx-bar">${title(3,'为什么选 '+r.chosen+'？')}<strong class="lx-at">${time(r.at)}</strong></div>
        <div class="lx-rule"><b>${rule.name}</b>　${rule.formula} ↑<p>${why(r)}</p></div>
        <div class="lx-table">
          <div class="lx-labels"><span>序</span><span>候选任务</span><span>阶段</span><span>${rule.metric==='due'?'截止':rule.metric==='ready'?'就绪':'排序值'}</span><span>选择</span></div>${lines}
        </div>
        <div class="lx-evidence">
          <b>${target.task} · ${kindName(target.kind)}</b>
          <span>${time(target.ready)} 就绪　${time(target.due)} 截止</span>
          <p>${details}</p>
          ${target.eligible&&target.blocked.length?`<details><summary>另有 ${target.blocked.length} 个资源正忙</summary>${blockers.map(t=>`<p>${t}</p>`).join('')}</details>`:''}
        </div>
        <div class="lx-note">点候选任务查看资源。按排序值升序分派，同分时依次比较就绪、到达时刻与编号。${rule.metric==='score'?'排序显示值可能有舍入。':''}</div>
        ${act('reason','查看决策图 '+icon('right',14),'class="lx-link"')}
      </article>`;
    }
    function deltas(rows){
      const sorted=rows.slice().sort((a,b)=>a.delta-b.delta||a.id.localeCompare(b.id));
      const max=Math.max(1,...sorted.map(r=>Math.abs(r.delta)));
      return `<div class="lx-delta"><div class="lx-row lx-table-label"><span>任务</span><span>原交付</span><span>试排交付</span><span>提前　←　→　推迟</span><span>Δ ${unit()}</span></div>
        ${sorted.map(r=>{
          const right=r.delta>0,size=Math.abs(r.delta)/max*48;
          return `<button data-track="${esc(r.id)}" aria-pressed="${x.focus===r.id}" class="lx-row ${direction(r.delta)}">
          <b>${esc(r.id)}</b><span>${time(r.before)}</span><span>${time(r.after)}</span>
          <i><b style="${right?'left':'right'}:50%;width:${size}%"></b></i><strong>${signed(r.delta)}</strong></button>`;
        }).join('')}</div>`;
    }
    function impact(){
      const {record:r,trial:t,run,view,focus}=x;
      if(!t&&x.model.external)return bridge.waiting();
      if(!t)return `<article class="panel lab-impact"><div class="lx-bar">${title(4,'改选影响')}</div>
        <div class="lx-empty"><b>${time(r.at)} 只有 ${r.chosen} 可执行</b>
          <p>这一轮没有其他可行选择。选一个有多个可执行候选的时刻，再比较后续排程。</p>${act('skip','下一个可改选时刻','class="btn primary"')}</div></article>`;
      const {report}=t,{earlier,later,changed}=report,other=changed-earlier-later;
      const changedRows=report.rows.filter(a=>a.changed);
      const keys=['mean',x.metric];
      const numbers=keys.map(k=>`<span>${metricLabel(k)} <b>${pretty(run.point[k])} → ${metricText(k,t.point[k])}</b></span>`).join('');
      const intro=x.model.external?`第 ${x.index+1} 次分派从 <b>${esc(r.chosen)}</b> 改为 <b>${esc(t.task)}</b>。以下比较来自调度器返回的排程。`:
        `只把第 ${x.index+1} 次分派从 <b>${r.chosen}</b> 换为 <b>${t.task}</b>，后续仍按${run.rule.name}调度。`;
      const origin=r.activity.resources,otherRes=t.plan.lookup.get(t.task).steps.find(a=>a.start===r.at).resources;
      const same=origin.filter(k=>otherRes.includes(k));
      const pivot=same.length?`两项在这一刻都要用 ${join(same)}。`:x.model.external?'':'这两项使用不同资源，可以在同一时刻执行。';
      const flips=changedRows.filter(a=>run.plan.lookup.get(a.id).status!==t.plan.lookup.get(a.id).status);
      const flipNote=flips.length?`<div class="lx-flips">按时状态变化 ${flips.map(a=>{
        const task=t.plan.lookup.get(a.id),late=task.status==='late';
        return `<button data-track="${esc(a.id)}" class="${late?'late':'early'}">${esc(a.id)} ${late?'转逾期':'转按时'}${task.value!=null?' '+signed(late?-task.value:task.value)+' 分':''}</button>`;
      }).join('')}</div>`:'';
      const network=view==='network'&&changed?S.ripple({report,chosen:r.chosen,alternative:t.task,focus,unit:x.model.d.unit,esc}):null;
      return `<article class="panel lab-impact">
        <div class="lx-bar">${title(4,'改选影响')}<div class="lx-seg">${act('network','传导关系',`aria-pressed="${view==='network'}"`)}${act('delta','交付变化',`aria-pressed="${view==='delta'}"`)}</div></div>
        <p class="lx-intro">${intro}${pivot}</p>
        <div class="lx-numbers"><div><b>${changed} 项有变化</b><span class="early">${earlier} 提前</span><span class="late">${later} 推迟</span><span>${other} 仅过程变化</span></div>
        <div>${numbers}</div></div>
        ${changed===0?'<p class="lx-note">本次只改变了同一时刻的分派顺序，所有活动的时间和资源均保持不变。</p>':''}
        ${flipNote}<div class="lx-scroll" id="lx-scroll">${network?network.svg:deltas(changedRows.length?changedRows:report.rows)}</div>
        <div class="lx-note">${network?'连线表示首次变动阶段出现资源占用交集，每项最多画一条上游联系。它提示可能的传导路径。':'交付变化按改选后减原方案计算。'} 单位为 ${unit()}。${network?'t 为相对场景起点的首变时刻。':''}负值提前，正值推迟。点任务查看各阶段。</div>
        <div class="lx-links">${changed?act('sheet',icon('download',14)+'传导图 SVG','class="lx-link"'):''}${act('compare','对比全部任务 '+icon('right',14),'class="lx-link"')}${act('difference','导出方案差异图 '+icon('right',14),'class="lx-link"')}</div>
      </article>`;
    }

    function trace(){
      const {run,trial,focus}=x;
      const row=trial?.report.rows.find(r=>r.id===focus);
      const t=run.plan.lookup.get(focus);
      const steps=row?.steps||t.steps.map(a=>({before:a,kind:a.kind}));
      const evidence=row?.evidence||[];
      const evidenceText=evidence.map(a=>`<button data-track="${esc(a.from)}"><b>${esc(a.resource)}</b>　${time(a.start)} – ${time(a.end)}<br>${esc(a.side==='trial'?focus:a.from)} → ${esc(a.side==='trial'?a.from:focus)} ${icon('right',12)}</button>`).join('');
      const value=step=>`<span>${time(step.start)} – ${time(step.end)}</span><small>${join(step.resources)}</small>`;
      return `<article class="panel lab-trace">
        <div class="lx-bar"><h2>追踪 ${esc(focus)}</h2><select data-control="task" aria-label="追踪任务">${options(x.model.d.tasks.map(t=>[t.id,t.id]),focus)}</select></div>
        <div class="lx-taskline">截止 ${time(t.due)}　原交付 ${time(t.end)}${row?`　试排 ${time(row.after)} <b class="${direction(row.delta)}">(${signed(row.delta)} ${unit()})</b>`:''}</div>
        <div class="lx-phases"><div><b>阶段</b><span>原方案</span><span>${trial?'改选后':''}</span></div>
        ${steps.map((s,i)=>{
          const k=run.records.findIndex(e=>e.chosen===focus&&e.at===s.before.start);
          return `<div class="${s.changed?'lx-edited':''}"><button title="查看原方案第 ${k+1} 次分派" data-step="${k}">${esc(kindName(s.kind))} ${icon('right',12)}</button>
          <div>${value(s.before)}</div><div>${s.after?value(s.after):''}</div></div>`;
        }).join('')}</div>
        ${row?`<div class="lx-evidence"><b>首次变化的资源占用</b>
        ${evidence.length?`<small>原方案 → 试排</small><div class="lx-witness">${evidenceText}</div>`:`<p>${row.changed?'未找到其他任务在这一阶段交换占用的直接记录。':'这项任务的时间和资源均未改变。'}</p>`}</div>`:''}
      </article>`;
    }
    function render(keep=false){
      const last=el('lx-scroll'),at=keep&&last?[last.scrollTop,last.scrollLeft]:[0,0];
      const boardLeft=keep?host.querySelector('.lx-board')?.scrollLeft:0;
      // A local bookmark restores the dispatch and single alternative without private data.
      try{
        const link=x.id==='dynamic'?'#dynamic':x.model.external?'#connect':'#lab='+[x.id,x.active,x.index+1,x.trial?.task].filter(Boolean).join('/');
        if(link!==location.hash)history.replaceState(null,'',link);
      }catch{}
      const header=`<div class="lx-head"><div><h1>调度联动分析</h1><span class="tag">${x.id==='dynamic'?dynamic.badge():x.model.external?x.demo?'接入示例':'外部数据':'合成试验'}</span></div>
        <div class="switch">${act('astro',icon('satellite',16)+'天文观测',`aria-pressed="${x.id==='astro'}"`)}
          ${act('compute',icon('chip',16)+'算力调度',`aria-pressed="${x.id==='compute'}"`)}
          ${act('external',icon('network',16)+'外部调度器',`aria-pressed="${x.id==='external'}"`)}
          ${act('dynamic',icon('sync',16)+'动态重排',`aria-pressed="${x.id==='dynamic'}"`)}</div>
        ${x.id==='dynamic'||x.model.external?'':act('sample',icon('locate',15)+'典型决策','class="btn" title="定位当前方案中交付变化较多的一次改选"')}
        ${act('reset',icon('reset',15)+'重置','class="plain"')}</div>`;
      if(x.id==='dynamic')return dynamic.render(host,header,keep);
      host.innerHTML=header+`
        ${x.model.external?bridge.toolbar():''}
        <div class="lx-upper">${space()}${schedule()}</div>
        <div class="lx-lower"><div class="lx-side">${dispatch()}${trace()}</div>${impact()}</div>
        <p class="lx-foot">${x.model.external?'改选前已分派的活动保持固定。后续排程由外部程序提供，平台核对请求和可见约束，内部规则由程序自行验证。任务间连线仅表示资源交集。':'仅改变选中的一次分派。到达、可选资源、各阶段工时和资源选择顺序保持一致。推荐步骤优先展示影响范围较大的改选，不能代表平均效果。解空间只包括此处列出的规则。'}</p>`;
      const scroll=el('lx-scroll');
      if(scroll){scroll.scrollTop=at[0];scroll.scrollLeft=at[1];}
      if(boardLeft)host.querySelector('.lx-board').scrollLeft=boardLeft;
    }
    function focusTask(id){
      if(!x.run.plan.lookup.has(id))return;
      x.focus=id;render(true);
      const trace=host.querySelector('.lab-trace');
      const rect=trace.getBoundingClientRect();
      if(rect.top>innerHeight-235||rect.bottom<0)trace.scrollIntoView({block:'center'});
    }
    function leave(page,kind){
      if(x.id==='dynamic')return dynamic.leave(page);
      const pair=x.trial&&(page==='compare'||kind==='difference');
      const dataset=pair?x.model.pair(x.active,x.trial):x.model.d;
      const external=!!x.model.external;
      showStudy(page,kind||(page==='figures'?dataset.plans.length>1?'frontier':'timeline':undefined),{
        dataset,external,plan:pair?x.trial.raw.id:x.active,step:external?undefined:x.index,task:kind==='decision'?x.record.chosen:x.focus
      });
    }
    function exportFile(option){
      if(x.id==='dynamic')return dynamic.exportFile(option);
      if(option==='figure')return leave('figures',x.trial?'difference':x.model.external?'timeline':'decision');
      if(option==='pair'&&x.model.external&&!x.trial)return note('请先导入改选结果或运行本机重排。');
      const data=option==='all'?(x.model.external?x.model.baseline():x.model.d):option==='report'?{
        domain:x.id,synthetic:x.model.external?x.demo:true,source:x.source||undefined,request:x.model.external?x.pending:undefined,unit:x.model.d.unit,origin:x.model.d.origin,
        policy:x.active,rule:x.run.rule.formula,step:x.index+1,decision:x.record,
        alternative:x.trial?.task||null,original:x.run.point,replanned:x.trial?.point||null,impact:x.trial?.report||null
      }:x.model.pair(x.active,x.trial);
      save(JSON.stringify(data,null,2),x.model.external?`ScheduleScope-${option}.json`:`ScheduleScope-${x.id}-${x.active}-${x.index+1}-${option}.json`,'application/json');
      note('已导出本地试验记录');
    }
    const both='[data-step],[data-track],[data-policy]';
    function activate(e){
      if(x.id==='dynamic'&&!e.target.closest('[data-lab]'))return dynamic.activate(e);
      const exchange=e.target.closest('[data-exchange]');
      if(exchange&&x.model.external)return bridge.action(exchange.dataset.exchange);
      const b=e.target.closest(both+',[data-lab],[data-try],[data-inspect]');
      if(!b)return;
      const a=b.dataset;
      if(a.policy)selectPlan(a.policy);
      else if(a.step!=null){chooseStep(+a.step);if(x.mode==='trial')x.mode='base';}
      else if(a.track)return focusTask(a.track);
      else if(a.try){
        if(!x.model.external||x.pending?.alternative!==a.try)chooseStep(x.index,a.try);
        x.inspect=x.focus=a.try;
      }
      else if(a.inspect){x.inspect=x.focus=a.inspect;return render(true);}
      else switch(a.lab){
        case 'dynamic':case 'external':case 'astro':case 'compute':if(a.lab!==x.id)enter(a.lab,'edf',null,null,true);break;
        case 'reset':enter(x.id,'edf',null,null,true);break;
        case 'prev':case 'next':chooseStep(x.index+(a.lab==='prev'?-1:1));break;
        case 'skip':nextChoice();break;
        case 'sample':suggest();x.mode='base';break;
        case 'base':case 'trial':case 'both':x.mode=a.lab;return render(true);
        case 'network':case 'delta':x.view=a.lab;break;
        case 'reason':return leave('figures','decision');
        case 'sheet':{
          const fig=S.impactSheet(x);
          save(fig.svg,x.model.external?'ScheduleScope-impact.svg':`ScheduleScope-${x.id}-${x.active}-${x.index+1}-${x.trial.task}.svg`,'image/svg+xml;charset=utf-8');
          note('已生成传导关系矢量图');return;
        }
        case 'difference':return leave('figures','difference');
        case 'compare':return leave('compare');
        default:return;
      }
      render();
      if(b.closest('.lx-phases'))host.querySelector('.lab-time').scrollIntoView({block:'center'});
      if(e.type==='keydown'){
        const selector=a.policy?'[data-policy][aria-pressed=true]':a.track?'[data-track][aria-pressed=true]':`[data-step="${x.index}"]`;
        host.querySelector(selector)?.focus({preventScroll:true});
      }
    }
    host.addEventListener('click',activate);
    host.addEventListener('keydown',e=>{
      if(['Enter',' '].includes(e.key)&&e.target.closest('svg')&&(x.id==='dynamic'||e.target.closest(both))){
        e.preventDefault();activate(e);
      }
    });
    host.addEventListener('change',e=>{
      if(x.id==='dynamic')return dynamic.change(e.target);
      const {value,dataset:{control}}=e.target;
      if(control==='metric')x.metric=value;
      else if(control==='plan')selectPlan(value);
      else if(control==='step')chooseStep(+value);
      else if(control==='task')return focusTask(value);
      else return;
      render(control==='metric');
      host.querySelector(`[data-control="${control}"]`)?.focus({preventScroll:true});
    });
    function receive(data){
      if(data?.protocol===S.dynamic.protocol){
        dynamic.receive(data);
        if(x.model?.external)bridge.cancel();
        x.id='dynamic';
      }else{
        if(x.id==='dynamic'&&data?.type!=='baseline')throw Error('请先导入匹配的基准。');
        bridge.receive(data);dynamic.cancel();
      }
    }
    return {enter,render,leave,exportFile,receive};

  };
})(globalThis.Scope ||= {});

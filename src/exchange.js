// Private schedulers keep their state and policies. Only versioned public records are processed here.
if(typeof module!=='undefined'&&module.exports)require('./replay');
(function exchange(S){
  'use strict';
  const protocol='schedulescope.replay/v1';
  const {check}=S;
  const requestKeys='protocol type runId planId step at original alternative requestId';
  const clean=(v,n=150)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=2*n&&[...v].length<=n&&!/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(v);
  const number=v=>Number.isFinite(v)&&v>=0&&v<=1e10;
  function fields(value,required,optional=''){
    const keys=required.split(' '),allowed=new Set(keys.concat(optional.split(' ').filter(Boolean)));
    check(value&&typeof value==='object'&&!Array.isArray(value)&&keys.every(k=>Object.hasOwn(value,k)),
      '交换记录缺少必填字段，请核对协议。');
    check(Object.keys(value).every(k=>allowed.has(k)),'交换记录含未定义的字段，请只保留协议允许公开的信息。');
  }
  function list(v,limit,empty=false){
    check(Array.isArray(v)&&(empty||v.length)&&v.length<=limit,'交换记录的列表为空或超过数量限制。');
    return v;
  }
  function envelope(input,type,keys){
    fields(input,'protocol type '+keys);
    check(input.protocol===protocol&&input.type===type,'文件类型或重排协议版本不匹配。');
  }
  function activityList(rows){
    let last=0;
    for(const a of list(rows,16000)){
      fields(a,'task kind start end resources');
      check(clean(a.task)&&clean(a.kind)&&number(a.start)&&number(a.end)&&a.end>a.start,'活动的编号或起止时间无效。');
      check(a.start>=last,'活动须按分派顺序提供，同一时刻也保留真实顺序。');
      check(list(a.resources,200).every(s=>clean(s)),'资源编号无效。');
      last=a.start;
    }
  }
  function ready(plan){
    check(!plan.conflicts.size,'存在同一资源同时被多个活动占用的情况。');
    for(const t of plan.entries){
      check(t.steps.length>0,'各方案应包含全部任务的完整活动。');
      check(t.steps.every((a,i)=>!i||t.steps[i-1].end<=a.start),'当前重排接口要求单个任务按串行阶段执行。');
    }
  }
  function validateScene(s){
    fields(s,'version unit horizon title tasks types resources plans','domain origin');
    check(s.version===1&&clean(s.title)&&number(s.horizon)&&['ms','s','min'].includes(s.unit)&&
      (!Object.hasOwn(s,'domain')||['generic','astro','compute'].includes(s.domain))&&
      (!Object.hasOwn(s,'origin')||number(s.origin)),'场景版本、标题、领域、时间单位或范围无效。');
    for(const [key,max,opts] of [['resources',200,'name icon'],['types',24,'name'],['tasks',5000,'name value release due']]){
      for(const item of list(s[key],max)){
        fields(item,'id',opts);
        check(clean(item.id)&&(!Object.hasOwn(item,'name')||clean(item.name)),'请提供有效的标识符和名称。');
        if(Object.hasOwn(item,'icon'))check(typeof item.icon==='string','资源图标无效。');
        for(const k of ['release','due','value'])check(!Object.hasOwn(item,k)||number(item[k]),'任务数值字段无效。');
      }
    }
    for(const p of list(s.plans,64)){
      fields(p,'id activities choices','name');
      check(clean(p.id)&&(!Object.hasOwn(p,'name')||clean(p.name)),'方案标识符或名称无效。');
      activityList(p.activities);
      list(p.choices,16000,true);
    }
  }
  function events(rows){
    return {events:rows.map(a=>({at:a.start,chosen:a.task}))};
  }
  function sameActivity(a,b){
    return a.task===b.task&&a.kind===b.kind&&a.start===b.start&&a.end===b.end&&
      a.resources.length===b.resources.length&&a.resources.every(r=>b.resources.includes(r));
  }
  function open(input){
    envelope(input,'baseline','runId scene');
    check(clean(input.runId),'请提供稳定且唯一的 runId。');
    validateScene(input.scene);
    const source=structuredClone(input);
    const d=S.normalize(source.scene),runs=new Map();
    const points=d.plans.map((raw,i)=>{
      const plan=S.analyze(d,raw),original=source.scene.plans[i],ordered=original.activities;
      ready(plan);
      plan.decision=events(ordered);
      const atStep=new Map(),choices=[];
      let n=0;
      for(const e of original.choices){
        fields(e,'step alternatives','note');
        check(Number.isInteger(e.step)&&e.step>0&&e.step<=ordered.length&&!atStep.has(e.step),'开放改选的步骤重复或越界。');
        check(!Object.hasOwn(e,'note')||clean(e.note,300),'公开说明限 1 至 300 个字符。');
        check(new Set(list(e.alternatives,4999)).size===e.alternatives.length,'同一步骤的备选任务不能重复。');
        n+=e.alternatives.length;
        check(n<=80000,'单方案备选总数上限为 80,000。');
        atStep.set(e.step,e);
      }
      const count=new Map();
      const records=ordered.map((activity,index)=>{
        const {task:chosen,start:at}=activity,metadata=atStep.get(index+1);
        const candidates=[chosen,...(metadata?.alternatives||[])].map((task,i)=>{
          const t=plan.lookup.get(task),pos=count.get(task)||0,next=t?.steps[pos];
          check(clean(task)&&next&&(!i||task!==chosen),'备选任务必须存在、尚未完成且与原选不同。');
          check(t.release<=at&&(!pos||t.steps[pos-1].end<=at),'任务尚未到达或前一阶段仍在执行。');
          if(i)choices.push({index,task});
          return {task,kind:next.kind,eligible:true,duration:next.end-next.start};
        });
        count.set(chosen,(count.get(chosen)||0)+1);
        return {at,chosen,candidates,activity,note:metadata?.note};
      });
      const point=S.planObjective(d,plan);
      runs.set(plan.id,{plan,rule:{id:plan.id,name:plan.name},records,choices,point});
      return point;
    });
    function request(planId,index,alternative,requestId=globalThis.crypto.randomUUID()){
      const r=runs.get(planId)?.records[index];
      check(clean(requestId)&&Number.isInteger(index)&&r&&alternative!==r.chosen&&r.candidates.some(c=>c.task===alternative),
        '请求必须指向当前基准中实际开放的改选项。');
      return {protocol,type:'request',runId:source.runId,planId,step:index+1,at:r.at,original:r.chosen,alternative,requestId};
    }
    function verify(req){
      fields(req,requestKeys);
      check(Number.isInteger(req.step)&&clean(req.requestId),'无效的请求编号或分派序号。');
      const expected=request(req.planId,req.step-1,req.alternative,req.requestId);
      check(Object.keys(expected).every(k=>req[k]===expected[k]),'请求与基准不匹配，请核对版本、运行编号、方案和分派。');
      return expected;
    }

    function accept(pending,response){
      const req=verify(pending),error=response?.type==='error';
      envelope(response,error?'error':'result',error?'request code message':'request activities');
      const echo=verify(response.request);
      check(Object.keys(req).every(k=>req[k]===echo[k]),'这份结果属于另一项请求，请恢复对应请求或重新计算。');
      if(error){
        check(clean(response.code,64)&&clean(response.message,300),'适配器错误格式无效。');
        throw Error('调度器返回 '+response.code+' · '+response.message);
      }
      const {planId,step,at,alternative:task}=req,index=step-1;
      const base=runs.get(planId),rows=response.activities;
      activityList(rows);
      check(rows.length===base.records.length,'重排返回的活动数与原方案不同。');
      check(rows[index].task===task&&rows[index].start===at,'试排没有在指定步骤和时刻执行改选。');
      for(let i=0;i<index;i++)check(sameActivity(rows[i],base.records[i].activity),'改选之前的分派记录发生变化，请固定前缀。');
      const horizon=Math.max(d.horizon,...rows.map(a=>a.end));
      const trialId=planId==='trial'?'replanned':'trial';
      const [raw]=S.normalize({...d,horizon,plans:[{id:trialId,name:'外部试排',activities:rows}]}).plans;
      const data={...d,horizon,plans:[raw]},plan=S.analyze(data,raw);
      ready(plan);
      plan.decision=events(rows);
      const report=S.traceImpact(data,base.plan,plan,index);
      return {plan,raw,report,index,task,horizon,point:S.planObjective(data,plan),request:req};
    }
    function pair(planId,trial){
      const raw=d.plans.find(p=>p.id===planId);
      check(raw&&(!trial||trial.request.planId===planId),'方案与重排结果不对应。');
      return S.normalize({...d,horizon:trial?.horizon||d.horizon,plans:trial?[raw,trial.raw]:[raw]});
    }
    function recommend(planId){
      return runs.get(planId).choices[0]||{index:0,task:null};
    }
    return {external:true,runId:source.runId,baseline:()=>structuredClone(source),d,runs,points,request,verify,accept,pair,recommend};
  }
  S.exchange={protocol,open};
  if(typeof module!=='undefined'&&module.exports)module.exports=S.exchange;
})(globalThis.Scope ||= {});

// Dynamic traces allow repeated, parallel and missing work for a fixed set of task IDs.
(function dynamic(S){
  'use strict';
  const protocol='schedulescope.dynamic/v1';
  const check=(ok,why='动态排程字段无效。')=>{if(!ok)throw Error(why);};
  const id=v=>typeof v==='string'&&v.length>0&&v.length<=300&&[...v].length<=150&&v===v.trim()&&!/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(v);
  const number=n=>Number.isFinite(n)&&n>=0&&n<=1e10;
  const ordinal=n=>Number.isSafeInteger(n)&&n>0;
  const time=(n,h)=>number(n)&&n<=h;
  function fields(v,keys,extra=''){
    const allowed=keys.split(' '),all=new Set([...allowed,...(extra?extra.split(' '):[])]);
    check(v&&typeof v==='object'&&!Array.isArray(v)&&allowed.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>all.has(k)),'字段缺失或含未定义字段，请核对动态排程协议。');
  }
  function list(v,n,min=1){check(Array.isArray(v)&&v.length>=min&&v.length<=n,'列表长度超出范围。');return v;}
  const team=rr=>list(rr,200).every(id)&&new Set(rr).size===rr.length;
  const same=(a,b)=>a.length===b.length&&a.every(v=>b.includes(v));
  function unique(v,max){
    const m=new Map();
    for(const r of list(v,max)){
      check(id(r?.id)&&!m.has(r.id),'标识符缺失或重复。');
      m.set(r.id,r);
    }
    return m;
  }
  function shape(p){
    fields(p,'id name activities alerts choices');
    check(id(p.id)&&id(p.name));
    for(const r of list(p.alerts,5000)){
      fields(r,'id score onTime products visits first last');
      check(id(r.id)&&number(r.score)&&[r.onTime,r.products,r.visits].every(v=>number(v)&&Number.isInteger(v))&&r.onTime<=r.products);
      check(r.first===null?r.last===null:number(r.first)&&number(r.last)&&r.first<=r.last);
    }
    let t=0;
    for(const a of list(p.activities,16000)){
      fields(a,'task kind resources start end','event');
      check(id(a.task)&&id(a.kind)&&team(a.resources)&&number(a.start)&&number(a.end)&&a.start>=t&&a.end>a.start,'活动时间、顺序或资源无效。');
      check(!Object.hasOwn(a,'event')||ordinal(a.event));
      t=a.start;
    }
    for(const q of list(p.choices,80000,0)){
      fields(q,'event at original alternative option sat old new');
      check(ordinal(q.option)&&ordinal(q.event)&&number(q.at)&&id(q.sat)&&id(q.original)&&id(q.alternative)&&q.original!==q.alternative);
      for(const r of [q.old,q.new]){
        fields(r,'start kind team');
        check(id(r.kind)&&team(r.team)&&number(r.start)&&r.start>=q.at&&r.team.includes(q.sat),'方案资源或时刻与决策不匹配。');
      }
    }
  }
  function requestShape(q){
    fields(q,'protocol type runId planId event at original alternative option requestId');
    check(q.protocol===protocol&&q.type==='request'&&[q.runId,q.planId,q.original,q.alternative,q.requestId].every(id));
    check(q.original!==q.alternative&&ordinal(q.event)&&ordinal(q.option)&&number(q.at));
  }
  function resultShape(result){
    fields(result,'protocol type request plan');
    check(result.protocol===protocol&&result.type==='result');
    requestShape(result.request);shape(result.plan);
    check(result.plan.id===result.request.planId&&!result.plan.choices.length,'结果方案或改选列表不符合约定。');
  }
  function matches(a,id,target){
    return a&&a.task===id&&target.start===a.start&&a.kind===target.kind&&same(a.resources,target.team);
  }
  function open(input){
    fields(input,'protocol type runId title unit horizon resources types plans');
    check(input.protocol===protocol&&input.type==='baseline'&&id(input.runId)&&id(input.title),'需要动态基准文件。');
    check(['min','s','ms'].includes(input.unit)&&number(input.horizon)&&input.horizon>0);
    const scene=structuredClone(input);
    const {horizon,plans}=scene,resources=unique(scene.resources,200),types=unique(scene.types,24),byId=unique(plans,64);
    for(const t of types.values()){fields(t,'id name');check(id(t.name));}
    for(const r of resources.values()){
      fields(r,'id name group');
      check(id(r.name)&&['device','cpu','ground'].includes(r.group));
    }
    const tasks=unique(plans[0].alerts,5000);
    check(tasks.size*plans.length<=80000);
    const opts=new Map();
    function validate(p){
      shape(p);
      const alerts=unique(p.alerts,5000),events=new Map(),ends=new Map();
      check(tasks.size===alerts.size&&p.alerts.every(a=>tasks.has(a.id)&&[a.first,a.last].every(v=>v===null||time(v,horizon))),'任务集合或交付时刻不符。');
      let count=0;
      for(const a of p.activities){
        check(tasks.has(a.task)&&types.has(a.kind)&&a.end<=horizon,'活动引用或时刻无效。');
        for(const k of a.resources){
          check(++count<=24000&&resources.has(k)&&a.start>=(ends.get(k)||0),'资源冲突、未知资源或引用过多。');
          ends.set(k,a.end);
        }
        if(a.event!=null){check(!events.has(a.event),'事件编号重复。');events.set(a.event,a);}
      }
      const options=new Map(),times=new Map();
      for(const c of p.choices){
        check(!options.has(c.option)&&matches(events.get(c.event),c.original,c.old),'改选项未指向原始执行记录或编号重复。');
        check(time(c.new.start,horizon)&&c.new.start<horizon&&types.has(c.new.kind)&&c.new.team.every(k=>resources.has(k))&&tasks.has(c.alternative),'备选任务、时间或资源无效。');
        check(!times.has(c.event)||times.get(c.event)===c.at,'同一决策的时刻不一致。');
        options.set(c.option,c);times.set(c.event,c.at);
      }
      return {events,options};
    }
    for(const p of plans)opts.set(p.id,validate(p).options);
    function request(planId,option,requestId=globalThis.crypto.randomUUID()){
      const c=opts.get(planId)?.get(option);
      check(c&&id(requestId),'方案未开放该选项。');
      const {event,at,original,alternative}=c;
      return {protocol,type:'request',runId:scene.runId,planId,event,at,original,alternative,option,requestId};
    }
    const equal=(q,r)=>Object.keys(q).every(k=>r[k]===q[k]);
    function verify(q){
      requestShape(q);
      const expected=request(q.planId,q.option,q.requestId);
      check(equal(expected,q),'改选请求与基准不一致。');
      return expected;
    }
    function accept(pending,result){
      const q=verify(pending);
      resultShape(result);
      check(equal(q,result.request),'这份结果属于另一笔请求。');
      const p=result.plan,b=byId.get(q.planId),c=opts.get(q.planId).get(q.option);
      const {events}=validate(p);
      check(matches(events.get(q.event),q.alternative,c.new),'改选活动与指定的备选项不匹配。');
      // A reservation can execute later than its decision. Freeze tagged earlier
      // commitments as well as all work that started before the chosen instant.
      const frozen=a=>a.start<q.at||(a.event!=null&&a.event<q.event);
      const key=a=>JSON.stringify([a.event,a.task,a.kind,a.start,a.end,[...a.resources].sort()]);
      const prefix=rows=>rows.filter(frozen).map(key).sort();
      const left=prefix(b.activities),right=prefix(p.activities);
      check(left.length===right.length&&left.every((a,i)=>a===right[i]),'改选前已经执行或承诺的活动发生变化。');
      return structuredClone(p);
    }
    return {scene,request,verify,accept};
  }
  S.dynamic={protocol,open,requestShape,resultShape};
  if(typeof module!=='undefined'&&module.exports)module.exports=S.dynamic;

})(globalThis.Scope ||= {});

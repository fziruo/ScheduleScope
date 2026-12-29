/* Shared timeline contract. No DOM or network dependencies. */
(function (scope) {
  "use strict";
  const sum = arr => arr.reduce((a, b) => a + b, 0);
  const avg = arr => arr.length ? sum(arr) / arr.length : null;
  const percent = (n, d) => d ? n * 100 / d : null;
  const byTime = (a, b) => a.start - b.start || a.end - b.end;
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  function str(value, field) {
    check(typeof value === 'string' || typeof value === 'number', '缺少' + field);
    const s = String(value).trim();
    check(s.length > 0 && s.length <= 300 && [...s].length <= 150, field + '应为 1–150 个字符');
    return s;
  }
  function number(x, field) {
    check((typeof x === 'number' || (typeof x === 'string' && x.trim())) &&
      Number.isFinite(+x) && +x >= 0 && +x <= 1e10, field + '需为有效的非负数');
    return +x;
  }
  function rows(xs, field, limit) {
    check(Array.isArray(xs) && xs.length && xs.length <= limit, field + '需要 1 至 ' + limit + ' 条记录');
    const ids = new Set();
    return xs.map(r => {
      const id = str(r?.id, field + ' ID');
      check(!ids.has(id), field + ' ID 重复，' + id);
      ids.add(id);
      return {...r, id, name: str(r.name ?? id, field + '名称')};
    });
  }

  function normalize(input) {
    check(input && input.version === 1, '请使用 ScheduleScope v1 数据，或导入旧版时间线记录');
    const unit = input.unit || 'min';
    check(['min','ms','s'].includes(unit), '时间单位限 min、s 或 ms');
    const origin = input.origin == null ? null : number(input.origin, '时钟起点');
    const horizon = number(input.horizon, '总时长');
    check(horizon > 0 && (origin === null || unit === 'min'), '总时长必须大于零，时钟起点仅适用于分钟');
    const resources = rows(input.resources, '资源', 200).map(r => ({
      id:r.id,name:r.name,icon:['satellite','dish','chip','server','network','radio','layers'].includes(r.icon) ? r.icon : 'layers'
    }));
    const types = rows(input.types, '阶段类型', 24).map((k,i)=>({id:k.id,name:k.name,color:i%6}));
    const tasks = rows(input.tasks, '任务', 5000).map(t => {
      const release = number(t.release ?? 0, t.id + ' 到达时间');
      const due = t.due == null ? null : number(t.due,t.id + ' 截止时间');
      check(release <= horizon && (due === null || due >= release), t.id + ' 的到达或截止时间不合理');
      return {id:t.id,name:t.name,release,due,value:t.value == null?null:number(t.value,t.id+' 价值')};
    });
    const taskIndex = new Map(tasks.map(t=>[t.id,t]));
    const res = new Set(resources.map(r=>r.id)), kinds = new Set(types.map(k=>k.id));
    const sourcePlans=rows(input.plans,'方案',64);
    check(sourcePlans.length* tasks.length<=80000,'单个场景的任务数与方案数乘积上限为 80000');
    check(sourcePlans.reduce((n,p)=>n+(p.activities?.length??0),0)<=128000,'全部方案合计最多 128000 个活动');
    const plans = sourcePlans.map(p => {
      check(Array.isArray(p.activities) && p.activities.length>0 && p.activities.length<=16000, '每个方案需要 1 至 16000 项活动');
      let count=0;
      const activities = p.activities.map((a,i) => {
        const label = p.name+' 第 '+(i+1)+' 项';
        const task=String(a.task), kind=String(a.kind);
        check(taskIndex.has(task) && kinds.has(kind), label+' 的任务或阶段类型不存在');
        check(Array.isArray(a.resources) && a.resources.length>0, label+' 缺少资源');
        const rr=a.resources.map(String);
        count+=rr.length;
        check(count<=24000 && rr.every(id=>res.has(id)) && new Set(rr).size===rr.length,label+' 的资源不存在、重复或记录过多');
        const start=number(a.start,label+' 开始'), end=number(a.end,label+' 结束');
        check(start>=taskIndex.get(task).release && start<end && end<=horizon, label+' 的时间超出了任务或场景范围');
        return {task,kind,resources:rr,start,end};
      }).sort(byTime);
      return {id:p.id,name:p.name,activities};
    });
    const data={version:1,title:str(input.title,'场景名称'),unit,origin,horizon,
      domain:['astro','compute'].includes(input.domain)?input.domain:'generic',
      traceOnly:input.traceOnly===true,resources,types,tasks,plans};
    for(const [key,method] of Object.entries(scope.methods||{})){
      if(!method.normalize)continue;
      plans.forEach((p,i)=>{
        const value=sourcePlans[i][key];
        if(value!=null)p[key]=method.normalize(value,p,data);
      });
    }
    return data;
  }

  // Intervals are half-open. Count a resource only once, even in an infeasible schedule.
  function unionDuration(events, left, right) {
    let edge=left, busy=0;
    for(const a of events) {
      if(a.start>=right) break;
      const end=Math.min(a.end,right);
      busy+=Math.max(0,end-Math.max(a.start,edge));
      edge=Math.max(edge,end);
    }
    return busy;
  }
  function analyze(data,p) {
    const entries = data.tasks.map(t=>({...t,steps:[],conflict:false}));
    const lookup = new Map(entries.map(t=>[t.id,t]));
    const lanes = new Map(data.resources.map(r=>[r.id,[]]));
    const conflicts=new Set();
    for (const a of p.activities) {
      lookup.get(a.task).steps.push(a);
      for (const r of a.resources) lanes.get(r).push(a);
    }
    for (const list of lanes.values()) {
      let last;
      for (const a of list) {
        if(last && last.end>a.start) {
          for (const x of [last,a]) {conflicts.add(x); lookup.get(x.task).conflict=true;}
        }
        if(!last || last.end<a.end) last=a;
      }
    }
    for (const t of entries) {
      t.start=t.steps[0]?.start??null;
      t.end=t.steps.length?Math.max(...t.steps.map(s=>s.end)):null;
      t.latency=t.end===null?null:t.end-t.release;
      // A gap ends at the next start, once all previous activities have stopped.
      // Keeping the furthest finish avoids double-counting parallel branches.
      let edge=t.release;
      t.gaps=t.steps.map(a=>{
        const gap=Math.max(0,a.start-edge);
        edge=Math.max(edge,a.end);
        return gap;
      });
      t.wait=t.end===null?null:sum(t.gaps);
      t.status=t.end===null?'missing':t.due===null?'done':t.end>t.due?'late':'ok';
    }
    return {...p,entries,lookup,lanes,conflicts};
  }
  function metrics(data,plan,until=data.horizon) {
    const finished=plan.entries.filter(t=>t.end!==null && t.end<=until);
    const ontime=finished.filter(t=>t.status==='ok');
    const withDeadline=plan.entries.filter(t=>t.due!==null);
    const times=finished.map(t=>t.latency).sort((a,b)=>a-b);
    const used=sum([...plan.lanes.values()].map(xs=>unionDuration(xs,0,until)));
    return {total:plan.entries.length,finished:finished.length,ontime:ontime.length,
      due:withDeadline.length,late:finished.filter(t=>t.status==='late').length,
      score:sum(ontime.map(t=>t.value??0)),rate:percent(ontime.length,withDeadline.length),
      mean:avg(times),p95:times[Math.ceil(times.length*.95)-1]??null,
      busy:percent(used,until*data.resources.length)};
  }
  function profile(data,plan,resId,n) {
    const lanes=resId===null?[...plan.lanes.values()]:[plan.lanes.get(resId)];
    const width=data.horizon/n;
    return Array.from({length:n},(_,i)=>percent(sum(lanes.map(l=>unionDuration(l,width*i,width*(i+1)))),width*lanes.length));
  }
  Object.assign(scope,{normalize,analyze,metrics,profile,unionDuration,check});
})(globalThis.Scope ||= {});
if(typeof module!=='undefined'&&module.exports){
  require('./capacity');
  require('./reasoning');
  require('./spacetime');
  require('./tradeoffs');
}

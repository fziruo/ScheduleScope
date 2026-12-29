// The what-if laboratory shares the simulator, releases and durations with the two original demos.
if(typeof module!=='undefined'&&module.exports){
  require('./engine');require('./examples');require('./impact');
}
(function replay(S){
  'use strict';
  const length=j=>j.ops[j.index].duration;
  const remaining=j=>j.ops.slice(j.index).reduce((s,op)=>s+op.duration,0);
  function policies(astro){
    const score=(id,name,formula,rank)=>({id,name,formula,rank,metric:'score'});
    const variants=[
      ...S.basicPolicies,
      score('spt','短阶段优先','当前阶段耗时',length),
      score('srpt','剩余工时最短','剩余各阶段总耗时',remaining),
      score('lax','最小裕量','截止时刻 − 当前时刻 − 剩余工时',(j,t)=>j.due-t-remaining(j)),
      score('arrive','最早到达优先','任务到达时刻',j=>j.release),
      score('critical','临界比优先','(截止时刻 − 当前时刻) ÷ 剩余工时',(j,t)=>(j.due-t)/remaining(j)),
      score('last','临近交付优先','剩余阶段数',j=>j.ops.length-j.index),
      score('age','等待补偿','当前阶段耗时 − 已等待时长',(j,t)=>length(j)-(t-j.ready)),
      score('finish','预计最早交付','阶段就绪时刻 + 剩余工时',j=>j.ready+remaining(j)),
      score('start','最晚开工优先','截止时刻 − 当前阶段耗时',j=>j.due-length(j)),
      score('mix','截止与等待均衡','截止时刻 + 阶段就绪时刻',j=>j.due+j.ready)
    ];
    if(astro)variants.push(
      score('value','高价值优先','−任务价值',j=>-j.value),
      score('density','价值密度优先','−任务价值 ÷ 剩余工时',j=>-j.value/remaining(j)),
      score('science','价值与时限均衡','截止时刻 − 0.5 × 任务价值',j=>j.due-.5*j.value),
      score('urgent','价值与裕量均衡','截止时刻 − 剩余工时 − 任务价值',j=>j.due-remaining(j)-j.value));
    variants.push(
      score('window','最短时间窗','截止时刻 − 阶段就绪时刻',j=>j.due-j.ready),
      score('wait','侧重等待时间','截止时刻 + 2 × 阶段就绪时刻',j=>j.due+2*j.ready),
      score('slackwait','裕量与等待均衡','截止时刻 − 剩余工时 + 阶段就绪时刻',j=>j.due-remaining(j)+j.ready),
      score('reserve','预留后续工时','截止时刻 − 剩余工时 − 当前阶段耗时',j=>j.due-remaining(j)-length(j)),
      score('long','长阶段补偿','截止时刻 − 2 × 当前阶段耗时',j=>j.due-2*length(j)));
    return variants;
  }
  function objective(d,plan){
    const {mean,p95,late,score}=S.metrics(d,plan);
    const loss=plan.entries.reduce((n,t)=>n+(t.status==='late'?t.value||0:0),0);
    const span=Math.max(...plan.activities.map(a=>a.end))-Math.min(...d.tasks.map(t=>t.release));
    return {id:plan.id,name:plan.name,mean,p95,late,loss,score,span};
  }
  function laboratory(id){
    S.check(['astro','compute'].includes(id),'联动演示仅支持内置天文观测与算力调度');
    const astro=id==='astro',quantum=astro?30:100;
    const {jobs,scene}=S.workload(astro),rules=policies(astro);
    const runs=new Map();
    const plans=rules.map(rule=>{
      const {activities,records,decision}=S.dispatch(jobs,rule);
      runs.set(rule.id,{rule,records});
      return {id:rule.id,name:rule.name,activities,decision};
    });
    const horizon=Math.ceil(Math.max(...plans.flatMap(p=>p.activities.map(a=>a.end)),...jobs.map(j=>j.due))/quantum)*quantum;
    const d=S.normalize({...scene,horizon,plans});
    const points=d.plans.map(raw=>{
      const plan=S.analyze(d,raw),run=runs.get(plan.id);
      run.plan=plan;
      run.point=objective(d,plan);
      run.choices=run.records.flatMap((e,index)=>e.candidates.filter(c=>c.eligible&&c.task!==e.chosen).map(c=>({index,task:c.task})));
      return run.point;
    });
    function replay(planId,index,task){
      const run=runs.get(planId),original=run?.records[index];
      S.check(original&&Number.isInteger(index),'此分派记录不存在');
      const {activities,decision}=S.dispatch(jobs,run.rule,{index,task});
      const until=Math.max(d.horizon,...activities.map(a=>a.end));
      const raw={id:'trial',name:'单步改选',activities,decision};
      const data=S.normalize({...scene,horizon:until,plans:[raw]});
      const plan=S.analyze(data,data.plans[0]);
      const report=S.traceImpact(data,run.plan,plan,index);
      return {index,task,plan,raw:data.plans[0],report,point:objective(data,plan),horizon:until};
    }
    function recommend(planId){
      const run=runs.get(planId);
      if(!run.recommendation){
        let best=null;
        for(const {index,task} of run.choices){
          const {report}=replay(planId,index,task);
          const {rows,earlier,later}=report;
          const flips=rows.filter(r=>{const due=run.plan.lookup.get(r.id).due;return (r.before>due)!==(r.after>due);}).length;
          const score=(earlier+later)*20+(earlier&&later?16:0)+flips*6+report.changed+
            rows.reduce((sum,r)=>sum+Math.abs(r.delta),0)/100;
          if(!best||score>best.score)best={index,task,score};
        }
        run.recommendation=best||{index:0,task:null};
      }
      return run.recommendation;
    }
    function pair(planId,trial){
      const raw=d.plans.find(p=>p.id===planId);
      return S.normalize({...d,horizon:trial?.horizon||d.horizon,plans:trial?[raw,trial.raw]:[raw]});
    }
    return {d,points,runs,recommend,replay,pair};
  }
  S.laboratory=laboratory;
  S.planObjective=objective;
})(globalThis.Scope ||= {});

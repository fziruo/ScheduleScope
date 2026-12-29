(function impact(S){
  'use strict';

  function snapshot(a){
    return {start:a.start,end:a.end,resources:a.resources.slice()};
  }
  function differs(a,b){
    return a.start!==b.start||a.end!==b.end||a.resources.length!==b.resources.length||
      a.resources.some(id=>!b.resources.includes(id));
  }

  // Simultaneous occupations are observations, not causes. Two tasks swapping slots
  // can each have evidence pointing to the other task.
  function traceImpact(data,base,trial,index){
    const check=S.check;
    const a=base.decision?.events?.[index],b=trial.decision?.events?.[index];
    check(Number.isInteger(index)&&index>=0&&a&&b&&Number.isFinite(a.at)&&a.at===b.at,
      '单步改选需要同一时刻的基准与试排决策记录');
    const at=a.at;
    const report={rows:[],earlier:0,later:0,same:0,changed:0};
    const firstBase=new Map(),firstTrial=new Map(),modified=new Set();
    for(const {id} of data.tasks){
      const left=base.lookup.get(id),right=trial.lookup.get(id);
      check(left&&right&&left.steps.length===right.steps.length,'试排任务或工序数量不一致');
      const before=left.end,after=right.end,delta=before==null?null:after-before;
      const steps=left.steps.map((s,i)=>{
        const t=right.steps[i];
        const eps=16*Number.EPSILON*Math.max(1,s.end,t.end);
        check(s.kind===t.kind&&Math.abs((s.end-s.start)-(t.end-t.start))<=eps,'试排工序类型或时长改变');
        const changed=differs(s,t);
        if(changed){
          check(Math.min(s.start,t.start)>=at,'改选前已开始的工序发生变化');
          modified.add(s);modified.add(t);
        }
        return {kind:s.kind,before:snapshot(s),after:snapshot(t),changed};
      });
      const first=steps.findIndex(s=>s.changed),changed=first!==-1;
      const row={id,before,after,delta,changed,first,steps,evidence:[]};
      report.rows.push(row);
      report[delta<0?'earlier':delta>0?'later':'same']++;
      if(!changed)continue;
      report.changed++;
      const old=left.steps[first],next=right.steps[first];
      // A delay: who occupies the original slot in the trial? An advance: whose
      // original slot is used now? A pure relocation can have witnesses on both sides.
      if(old.start<=next.start)firstBase.set(old,row);
      if(next.start<=old.start)firstTrial.set(next,row);
    }

    // Sorted exclusive lanes permit a linear sweep instead of a task-pair search.
    // Skip a conflicting lane because multiple simultaneous owners are ambiguous.
    const ambiguous=lane=>lane.some((op,i)=>i&&lane[i-1].end>op.start);
    for(const {id:resource} of data.resources){
      const left=base.lanes.get(resource),right=trial.lanes.get(resource);
      if(!left?.length||!right?.length||ambiguous(left)||ambiguous(right))continue;
      let i=0,j=0;
      while(i<left.length&&j<right.length){
        const x=left[i],y=right[j],start=Math.max(at,x.start,y.start),end=Math.min(x.end,y.end);
        if(start<end&&x.task!==y.task&&modified.has(x)&&modified.has(y)){
          firstBase.get(x)?.evidence.push({from:y.task,resource,side:'trial',start,end});
          firstTrial.get(y)?.evidence.push({from:x.task,resource,side:'base',start,end});
        }
        if(x.end<=y.end)i++;
        if(y.end<=x.end)j++;
      }
    }
    for(const row of report.rows)row.evidence.sort((x,y)=>x.start-y.start||x.end-y.end);
    return report;
  }
  S.traceImpact=traceImpact;
})(globalThis.Scope ||= {});

'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../src/replay');require('../src/legacy');require('../src/figures');require('../src/choicespace');
const S=globalThis.Scope;
for(const id of ['astro','compute']){
  const astro=id==='astro',m=S.laboratory(id),r=m.runs.get('edf'),a=m.recommend('edf');
  test(id+' starts with the same activity logs as the original scenarios',()=>{
    const d=S.example(id);
    assert.deepEqual(m.d.tasks,d.tasks);
    assert.equal(m.d.plans.length,astro?21:17);
    for(const p of d.plans)assert.deepEqual(m.d.plans.find(t=>t.id===p.id),p);
    for(const run of m.runs.values()){
      assert.equal(run.plan.conflicts.size,0);
      assert.ok(run.plan.entries.every(t=>t.end&&t.steps.length===(astro?3:4)));
    }
  });
  test(id+' intervention is local, verified against every feasible alternative',()=>{
    let count=0;
    for(const [policy,run] of m.runs){
      const original=run.plan.decision.events;
      for(const {index,task} of run.choices){
        const t=m.replay(policy,index,task),log=t.plan.decision.events;
        assert.equal(t.plan.conflicts.size,0);
        assert.equal(log.length,original.length);
        assert.equal(log.filter(e=>e.override).length,1);
        assert.equal(log[index].chosen,task);
        assert.equal(log[index].at,original[index].at);
        assert.deepEqual(log[index].candidates,original[index].candidates);
        for(let i=0;i<index;i++){
          assert.equal(log[i].at,original[i].at);
          assert.equal(log[i].chosen,original[i].chosen);
        }
        for(const row of t.report.rows){
          assert.equal(row.delta,row.after-row.before);
          if(row.changed)assert.ok(row.first>=0);
          assert.equal(row.steps.length,astro?3:4);
          assert.ok(row.steps.every(({before,after})=>before.end-before.start===after.end-after.start));
        }
        assert.equal(t.report.earlier+t.report.later+t.report.same,m.d.tasks.length);
        count++;
      }
      assert.throws(()=>m.replay(policy,0,run.records[0].chosen),/改选/);
    }
    assert.equal(count,astro?753:1081);
  });
  test(id+' default replay can be explained, exported, and re-imported',()=>{
    const {index,task}=a,t=m.replay('edf',index,task),z=t.report;
    assert.deepEqual([index+1,r.records[index].chosen,task,z.earlier,z.later,z.changed],
      astro?[38,'SN-07','TDE-16',4,4,9]:[17,'SEG-04','SEG-07',5,9,19]);
    if(astro){
      assert.equal(t.point.score-r.point.score,-32);
      assert.equal(t.point.late,r.point.late);
      assert.throws(()=>m.replay('edf',index,'SN-12'),/可用/);
    }else{
      assert.deepEqual([r.point.p95,t.point.p95],[149,131]);
    }
    const pair=S.parse(JSON.stringify(m.pair('edf',t)));
    assert.deepEqual(pair.plans[1],t.raw);
    const delta=S.makeFigure(pair,{kind:'difference'}).info.difference;
    assert.equal(delta.improved,z.earlier);assert.equal(delta.worse,z.later);
    const selected=S.makeFigure(pair,{kind:'decision',choice:String(index)});
    assert.match(selected.info.summary,/本次改选/);
    assert.equal(selected.info.decision.chosen,task);
    assert.equal(pair.plans[0].decision.events[index].override,undefined);
    delete pair.plans[1].decision.events[index].override;
    assert.throws(()=>S.normalize(pair),/决策/);
    for(const metric of ['span','p95','late',...(astro?['loss']:[])]){
      const args={points:m.points,active:'edf',unit:m.d.unit,metric};
      const initial=S.choiceSpace(args),updated=S.choiceSpace({...args,probe:t.point});
      assert.deepEqual(initial.front,updated.front);
      assert.equal(initial.groups,updated.groups);
      assert.match(updated.svg,/trial-probe/);
      assert.doesNotMatch(updated.svg,/NaN|undefined|Infinity/);
    }
  });
}

'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../src/figures');
require('../src/examples');
const S=globalThis.Scope;
const shop=()=>S.example('shop');
const render=(d,kind,options)=>S.makeFigure(d,{kind,...options});
test('shop decisions preserve dispatch order even at equal starts',()=>{
  const d=shop(),[fifo,spt]=d.plans;
  assert.deepEqual(fifo.decision.events.slice(0,3).map(e=>e.chosen),['J01','J02','J04']);
  assert.deepEqual(spt.decision.events.slice(0,3).map(e=>e.chosen),['J04','J05','J03']);
  assert.deepEqual(spt.decision.events[0].candidates.map(c=>c.duration),[2,2,3,4,6,8]);
  assert.deepEqual(S.normalize(JSON.parse(JSON.stringify(d))),d);
  for(const plan of d.plans){
    const options=S.methods.decision.options(d,plan);
    assert.equal(options.length,plan.activities.length);
    for(const {value} of options){
      const f=render(d,'decision',{plan:plan.id,choice:value});
      const {at,chosen,candidates,eligible}=f.info.decision;
      const a=candidates[0];
      assert.equal(a.task,chosen);
      assert.equal(a.start,at);
      assert.equal(eligible,candidates.filter(c=>Math.max(c.free,c.ready)===at).length);
      assert.ok(plan.activities.some(e=>e.task===chosen&&e.start===at&&e.end-at===a.duration&&e.resources[0]===a.machine));
    }
  }
  assert.throws(()=>render(d,'decision',{choice:'99'}),/步骤/);
});
test('reject tampered or absent decision evidence without guessing a scheduler',()=>{
  for(const alter of [
    log=>{log.rule='fifo';},
    log=>{log.events[0].chosen='J01';},
    log=>{log.events[0].candidates.reverse();},
    log=>{log.events[0].candidates[0].free=2;},
    log=>{log.events.pop();}
  ]){
    const d=shop();
    alter(d.plans[1].decision);
    assert.throws(()=>S.normalize(d),/决策/);
  }
  const d=shop();
  delete d.plans[1].decision;
  delete d.plans[1].critical;
  assert.throws(()=>render(d,'decision'),/decision/);
  assert.throws(()=>render(d,'critical'),/critical/);
});
test('critical paths include oriented machine arcs and all zero-float branches',()=>{
  const d=shop();
  for(const plan of d.plans){
    const g=render(d,'critical',{plan:plan.id}).info.critical;
    const byId=new Map(g.nodes.map(n=>[n.id,n]));
    assert.equal(g.finish,plan.id==='fifo'?33:36);
    assert.equal(g.actual,g.finish);
    assert.equal(g.edges.filter(e=>e.type==='precedence').length,12);
    assert.equal(g.edges.filter(e=>e.type==='resource').length,15);
    assert.equal(g.nodes.filter(n=>n.critical).length,plan.id==='fifo'?11:8);
    assert.equal(byId.get('J01.3').slack,plan.id==='fifo'?7:0);
    assert.equal(g.chain.reduce((total,id)=>total+byId.get(id).duration,0),g.finish);
    for(const e of g.edges){
      const from=byId.get(e.from),to=byId.get(e.to);
      assert.ok(from.layer<to.layer);
      assert.ok(from.ef<=to.es);
      assert.ok(from.lf<=to.ls);
      if(e.critical){
        assert.equal(from.slack+to.slack,0);
        assert.equal(from.ef,to.es);
      }
    }
  }
});
test('CPM respects release times, independent branches and unmodelled idle periods',()=>{
  const d=shop(),p=d.plans[0];
  d.plans=[p];delete p.decision;
  d.tasks[0].release=4;
  p.activities=[
    {task:'J01',kind:'mill',resources:['M-1'],start:8,end:10},
    {task:'J02',kind:'turn',resources:['M-2'],start:0,end:5},
    {task:'J03',kind:'grind',resources:['M-3'],start:10,end:11}
  ];
  p.critical={nodes:d.tasks.slice(0,3).map(({id},i)=>({id,task:id,op:1,after:i===2?['J01','J02']:[]}))};
  const g=render(d,'critical').info.critical;
  assert.equal(g.finish,7);
  assert.equal(g.actual,11);
  assert.deepEqual(g.chain,['J01','J03']);
  assert.equal(g.nodes.find(n=>n.id==='J02').slack,1);
  p.critical.nodes[0].after=['J03'];
  assert.throws(()=>S.normalize(d),/前驱/);
  p.critical.nodes[0].after=['bad'];
  assert.throws(()=>S.normalize(d),/前驱/);
  p.critical.nodes[0].after=[];
  p.critical.nodes.pop();
  assert.throws(()=>S.normalize(d),/依赖图/);
});
test('decision and critical plots keep paper labels bilingual and reject unsafe text injection',()=>{
  const d=shop();
  for(const kind of ['decision','critical'])for(const plan of d.plans)for(const widthMm of [88.9,182]){
    const f=render(d,kind,{plan:plan.id,style:'paper',language:'en',widthMm,grayscale:true,focus:'J01'});
    assert.ok(f.heightMm>0&&f.heightMm<220&&f.info.minFontPt>=8);
    assert.doesNotMatch(f.svg,/[\u4e00-\u9fff]|…|undefined|NaN|<script/);
    assert.match(f.svg,/data-tasks=/);
  }
  d.plans[1].name='<script>';
  assert.doesNotMatch(render(d,'decision').svg,/<script>/);
});

'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeFigure}=require('../src/figures');
require('../src/examples');
const S=globalThis.Scope;
const rail=()=>S.example('rail');
const figure=(data,opts={})=>makeFigure(data,{kind:'spacetime',focus:'W1',...opts});

test('position-time representation uses the same motion intervals as the schedule',()=>{
  const d=rail();
  assert.deepEqual(S.normalize(JSON.parse(JSON.stringify(d))),d);
  const result=figure(d).info.spacetime;
  assert.deepEqual(result.stops.map(s=>s.position),[0,12,28,40]);
  assert.deepEqual(result.panels.map(p=>p.id),['east','west']);
  for(const panel of result.panels){
    const activities=d.plans.find(p=>p.id===panel.id).activities;
    for(const route of panel.paths){
      const a=activities.filter(s=>s.task===route.task);
      assert.deepEqual(route.visits.slice(1).map(s=>s.arrival),a.map(s=>s.end));
      assert.deepEqual(route.visits.slice(0,-1).map(s=>s.departure),a.map(s=>s.start));
      assert.deepEqual(route.visits.map(s=>s.position),route.task.startsWith('W')?[40,28,12,0]:[0,12,28,40]);
    }
  }
  const w=panel=>panel.paths.find(t=>t.task==='W2').visits;
  assert.deepEqual(w(result.panels[1]).map(v=>v.dwell),[17,1,1,null]);
  delete d.plans[1].spacetime.paths.find(t=>t.task==='W2').presentFrom;
  const first=w(figure(d).info.spacetime.panels[1])[0];
  assert.equal(first.arrival,null);
  assert.equal(first.dwell,null);
});

test('per-stop shifts use the current schedule minus reference, with missing events excluded',()=>{
  const d=rail(),data=figure(d).info.spacetime;
  assert.deepEqual(data.comparison.map(a=>a.delta),[10,-6,2,16]);
  assert.deepEqual(data.comparison.find(r=>r.task==='W2').cells.map(c=>c.delta),[16,16,17,null]);
  const reverse=figure(d,{plan:'east'}).info.spacetime.comparison;
  assert.deepEqual(reverse.map(a=>a.delta),[-10,6,-2,-16]);
  const selected=figure(d,{choice:'focus'}).info.spacetime;
  assert.deepEqual(selected.scope,['W1']);
  assert.deepEqual(selected.comparison[0].cells.map(c=>c.delta),[-6,-6,0,null]);
  d.plans[0].spacetime.paths=d.plans[0].spacetime.paths.filter(a=>a.task!=='W1');
  assert.equal(figure(d).info.spacetime.comparison[1].delta,null);
  assert.equal(figure(d,{choice:'focus'}).info.spacetime.panels.length,1);
});

test('a missing or incompatible reference never creates a fictitious route',()=>{
  const d=rail();
  assert.equal(figure(d,{reference:null}).info.spacetime.panels.length,1);
  d.plans[0].spacetime.unit='m';
  assert.deepEqual(figure(d).info.spacetime.comparison,[]);
  d.plans[0].spacetime.unit='km';
  d.plans[0].spacetime.stops[2].position=29;
  assert.deepEqual(figure(d).info.spacetime.comparison,[]);
  delete d.plans[0].spacetime;
  assert.match(figure(d).info.summary,/仅显示当前/);
  delete d.plans[1].spacetime;
  assert.throws(()=>figure(d),/站点坐标/);
  assert.throws(()=>figure(rail(),{choice:'other'}),/路线分组/);
});

test('time-distance input rejects ambiguous, overlapping and invalid legs',()=>{
  for(const change of [
    s=>s.stops[0].position=12,
    s=>s.stops[1].id='A',
    s=>s.paths[1].task='E1',
    s=>s.paths[1].route.pop(),
    s=>s.paths[1].route[0]='?',
    s=>s.paths[1].route[0]='C',
    s=>s.paths[1].presentFrom=3,
    s=>s.paths[1].presentFrom=1,
    s=>s.unit=' ',
    (_,p)=>p.activities.filter(a=>a.task==='E1')[1].start=5
  ]){
    const d=rail(),p=d.plans[0];change(p.spacetime,p);
    assert.throws(()=>S.normalize(d),/时空记录/);
  }
});

test('generic paths support relative times, reversals, repeated visits and escaping',()=>{
  const d=rail();d.origin=null;d.unit='s';
  for(const plan of d.plans){
    const v=plan.spacetime;
    v.unit='m';v.stops[0].position=-5;
    v.paths[0].route=['A','B','C','B'];
    v.paths=v.paths.slice(0,1);
    v.stops[1].id='<X>';
    v.paths[0].route=['A','<X>','C','<X>'];
  }
  const f=figure(d,{focus:'E1',language:'en'});
  assert.match(f.svg,/&lt;X&gt;/);
  assert.doesNotMatch(f.svg,/<X>/);
  assert.match(f.svg,/Time \(s\)/);
  const r=f.info.spacetime.comparison[0];
  assert.equal(r.cells[1].delta,10);
  assert.equal(r.cells[1].after,32);
  assert.equal(r.final,'<X>');
});

test('long route lists are paginated and dense axes retain exact timings in the data',()=>{
  const d=rail();
  for(let i=0;i<3;i++){
    const id='extra'+i;
    d.tasks.push({...d.tasks[0],id});
    for(const p of d.plans){
      p.activities.push(...p.activities.filter(a=>a.task==='E1').map(a=>({...a,task:id})));
      p.spacetime.paths.push({...p.spacetime.paths[0],task:id});
    }
  }
  for(const p of d.plans){
    p.spacetime.stops.push(...Array.from({length:6},(_,i)=>({id:'P'+i,position:41+i})));
  }
  const first=figure(d).info.spacetime;
  assert.equal(first.scope.length,6);
  const second=figure(d,{choice:'group2',focus:'extra2',widthMm:88.9,style:'paper'});
  assert.deepEqual(second.info.spacetime.scope,['extra2']);
  assert.equal(second.info.spacetime.comparison[0].cells.length,10);
  assert.equal(second.info.spacetime.comparison[0].delta,10);
  assert.match(second.svg,/08:32/);
});

test('rail plots retain bilingual labels, clickable paths, non-colour keys and print widths',()=>{
  for(const language of ['zh','en'])for(const style of ['screen','paper']){
    for(const widthMm of style==='paper'?[88.9,182]:[88,180,240]){
      const f=figure(rail(),{language,widthMm,style,grayscale:true});
      assert.doesNotMatch(f.svg,/NaN|Infinity|undefined|…|<image|<script/);
      if(language==='en')assert.doesNotMatch(f.svg,/[\u4e00-\u9fff]/);
      assert.match(f.svg,/data-tasks="\[&quot;W1&quot;\]"/);
      assert.match(f.svg,/stroke-dasharray=/);
      if(style==='paper'){
        assert.ok(f.heightMm<220);
        assert.ok(f.info.minFontPt>=8);
      }
    }
  }
});

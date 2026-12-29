'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
require('../src/engine.js');
require('../src/examples.js');
require('../src/legacy.js');
const {example,normalize,analyze,profile,metrics,parse,resultsCsv}=globalThis.Scope;
const read=name=>fs.readFileSync(path.resolve(__dirname,'..',name),'utf8');
const demo=kind=>{
  const d=example(kind);
  const [a,b]=d.plans.map(p=>analyze(d,p));
  return {d,a,b};
};

for(const kind of ['astro','compute']){
  test(kind+' is deterministic and matches the importable JSON',()=>{
    const d=example(kind);
    assert.deepEqual(d,example(kind));
    assert.deepEqual(parse(read('examples/'+kind+'.json')),d);
    assert.deepEqual(parse(JSON.stringify(d)),d);
  });
  test(kind+' has identical workloads, exclusive resources and consistent metrics',()=>{
    const {d,a,b}=demo(kind);
    const shape=p=>p.entries.map(t=>[t.id,t.release,t.due,t.steps.map(x=>[x.kind,x.end-x.start])]);
    assert.deepEqual(shape(a),shape(b));
    assert.notDeepEqual(a.activities,b.activities);
    for(const p of [a,b]) {
      assert.equal(p.conflicts.size,0);
      assert.equal(metrics(d,p).finished,d.tasks.length);
      for(const t of p.entries){
        assert.equal(t.steps.length,kind==='astro'?3:4);
        let edge=t.release;
        for(const e of t.steps){
          assert.ok(e.start>=edge);
          edge=e.end;
          assert.equal(e.resources.length,['sync','dl'].includes(e.kind)?2:1);
          for(const id of e.resources)assert.ok(p.lanes.get(id).includes(e));
        }
        const work=t.steps.reduce((acc,e)=>acc+e.end-e.start,0);
        assert.equal(t.latency,work+t.wait);
      }
      const values=profile(d,p,null,23);
      assert.ok(values.every(v=>v>=0&&v<=100+1e-9));
      const mean=values.reduce((acc,v)=>acc+v,0)/values.length;
      assert.ok(Math.abs(mean-metrics(d,p).busy)<1e-9);
    }
  });
}
test('astronomy measures value at delivery, with a shared downlink',()=>{
  const {d,a,b}=demo('astro');
  const stats=[a,b].map(p=>metrics(d,p));
  assert.deepEqual(stats.map(m=>[m.ontime,m.total,m.score]),[[16,22,1013],[18,22,1230]]);
  assert.equal(a.lookup.get('GRB-11').end-b.lookup.get('GRB-11').end,19);
  for(const t of b.entries){
    const [obs,cpu,dl]=t.steps;
    assert.equal(cpu.resources[0],obs.resources[0]);
    assert.equal(dl.resources[0],cpu.resources[0]);
    assert.match(dl.resources[1],/^GS-/);
  }
});
test('compute shows a lower mean and higher nearest-rank p95, with gaps per stage',()=>{
  const {d,a,b}=demo('compute');
  assert.deepEqual([a,b].map(p=>metrics(d,p)).map(m=>[m.ontime,m.total,m.mean.toFixed(1),m.p95]),
    [[21,24,'112.1',131],[23,24,'105.9',149]]);
  assert.deepEqual([a,b].map(p=>p.lookup.get('VQA-16').gaps),[[0,10,3,0],[0,45,0,0]]);
  assert.deepEqual([a,b].map(p=>p.lookup.get('VQA-16').end),[323,355]);
});
function fixture(){
  return {
    version:1,title:'测试',unit:'s',horizon:10,resources:[{id:'X'},{id:'Y'}],types:[{id:'k'}],
    tasks:[{id:'a',release:1,due:9.5,value:2},{id:'b',due:8},{id:'c'}],
    plans:[{id:'p',activities:[
      {task:'a',kind:'k',resources:['X'],start:8,end:9.5},
      {task:'a',kind:'k',resources:['X'],start:2,end:6},
      {task:'a',kind:'k',resources:['Y'],start:3,end:4},
      {task:'c',kind:'k',resources:['Y'],start:4,end:5}
    ]}]
  };
}
test('parallel and adjacent activities use interval unions and an inclusive deadline',()=>{
  const d=normalize(fixture()),p=analyze(d,d.plans[0]),m=metrics(d,p);
  assert.equal(p.conflicts.size,0);
  assert.deepEqual(p.entries.map(t=>t.status),['ok','missing','done']);
  assert.deepEqual(p.lookup.get('a').gaps,[1,0,2]);
  assert.equal(p.lookup.get('a').wait,3);
  assert.equal(p.lookup.get('b').wait,null);
  assert.equal(m.score,2);
  assert.equal(m.rate,50);
  assert.equal(m.busy,37.5);
  assert.equal(metrics(d,p,2).p95,null);
  assert.equal(metrics(d,p,5).finished,1);
});
test('nested clashes mark both tasks and cannot increase occupied time twice',()=>{
  const raw=fixture();
  raw.plans[0].activities.push({task:'b',kind:'k',resources:['X'],start:2.5,end:5});
  const d=normalize(raw),p=analyze(d,d.plans[0]);
  assert.equal(p.conflicts.size,2);
  assert.deepEqual(p.entries.map(t=>t.conflict),[true,true,false]);
  assert.equal(metrics(d,p).busy,37.5);
  assert.deepEqual(profile(d,p,'X',2),[60,50]);
});
test('legacy CSV strips idle and wait placeholders without shortening the horizon',()=>{
  const d=parse('\ufeff'+read('examples/legacy.csv'));
  const p=analyze(d,d.plans[0]);
  assert.equal(d.traceOnly,true);
  assert.equal(d.horizon,20);
  assert.deepEqual(d.tasks.map(t=>t.id),['0','1']);
  assert.equal(p.activities.length,5);
  assert.equal(metrics(d,p).rate,null);
  assert.equal(metrics(d,p).busy,67.5);
  assert.match(resultsCsv(d,p),/"recorded"/);
  const csv='resource,task,kind,start_min,duration_min\n"x,y","a""bc",capture,0.5,1.25\nx,,IDLE,0,8';
  const trace=parse(csv);
  assert.equal(trace.resources[0].id,'x,y');
  assert.equal(trace.tasks[0].id,'a"bc');
  assert.equal(trace.horizon,8);
  assert.equal(trace.plans[0].activities[0].end,1.75);
});
test('legacy report preserves task zero and parallel CPU lanes',()=>{
  const row={task_id:0,kind:'type1',start:0,end:3};
  const d=parse(JSON.stringify({satellites:[{sat_id:0,activities:[row],cpu_activities:[{...row,kind:'CPU'}]}]}));
  assert.equal(d.tasks[0].id,'0');
  assert.equal(d.tasks.length,1);
  assert.deepEqual(d.resources.map(r=>r.id),['SAT-0','SAT-0 · CPU']);
  assert.equal(analyze(d,d.plans[0]).conflicts.size,0);
});
test('invalid references, duplicate IDs, bounds and malformed CSV are rejected',()=>{
  for(const change of [
    d=>d.resources.push(d.resources[0]), d=>d.plans[0].activities[0].task='absent',
    d=>d.plans[0].activities[0].resources=['X','X'], d=>d.plans[0].activities[0].start=0,
    d=>d.plans[0].activities[0].end=12, d=>d.tasks[0].release=NaN,
    d=>d.tasks[0].due=0, d=>d.origin=30, d=>d.unit='hours',d=>d.version=2
  ]){
    const d=fixture();change(d);assert.throws(()=>normalize(d));
  }
  for(const bad of ['', 'resource,task\nx,"unclosed', 'task,kind\nx,y,z', '[]',
    'satellite,task,kind,start_min,end_min\n0,0,obs,,2','resource,task,kind,start,end\nx,t,IDLE,0,4']){
    assert.throws(()=>parse(bad));
  }
});
test('CSV has a UTF-8 marker, escaped quotes, and neutralized formulas',()=>{
  const raw=fixture();raw.tasks[0].name='=SUM("1,2")';
  const d=normalize(raw),csv=resultsCsv(d,analyze(d,d.plans[0]));
  assert.equal(csv[0],'\ufeff');
  assert.ok(csv.includes('"\'=SUM(""1,2"")"'));
  assert.equal(csv.split('\r\n').length,4);
});

'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
require('../src/figures');
require('../src/examples');
require('../src/catalog');
require('../src/legacy');
const S=globalThis.Scope;
const plans=d=>d.plans.map(p=>S.analyze(d,p));
const sum=a=>a.reduce((s,x)=>s+x,0);
const end=p=>Math.max(...p.entries.map(e=>e.end));

test('catalog distinguishes referenced design studies from runnable samples',()=>{
  assert.equal(S.catalog.length,35);
  assert.equal(new Set(S.catalog.map(c=>c.group)).size,7);
  assert.equal(new Set(S.catalog.map(c=>c.title)).size,S.catalog.length);
  for(const c of S.catalog){
    assert.equal(new URL(c.url).protocol,'https:');
    for(const key of ['question','needs','visual','source','aspect'])assert.ok(c[key].length);
  }
  assert.deepEqual(S.catalog.flatMap(c=>c.sample?[c.sample]:[]).sort(),[...S.exampleIds].sort());
  assert.deepEqual(Object.keys(S.guides).sort(),[...S.exampleIds].sort());
  assert.throws(()=>S.example('constructor'));
});
test('all examples round-trip, have no overlaps and align with their guide',()=>{
  for(const id of S.exampleIds){
    const d=S.example(id),g=S.guides[id];
    assert.deepEqual(S.parse(fs.readFileSync(`${__dirname}/../examples/${id}.json`,'utf8')),d);
    const ref=plans(d);
    for(const p of ref){
      assert.equal(p.conflicts.size,0);
      assert.ok(p.entries.every(t=>t.end>t.release&&!t.steps.some((a,i)=>i&&t.steps[i-1].end>a.start)));
      assert.ok(p.lookup.has(g.focus));
    }
    const work=p=>p.entries.map(t=>sum(t.steps.map(a=>(a.end-a.start)*a.resources.length)));
    assert.deepEqual(work(ref[0]),work(ref[1]));
    assert.match(S.makeFigure(d,g).svg,/<svg /);
  }
});
test('all applicable charts export in both languages at every supported width',()=>{
  for(const id of S.exampleIds){
    const d=S.example(id);
    for(const kind of Object.keys(S.figureKinds)){
      if(['margin','trajectory'].includes(kind)&&!d.tasks.some(x=>x.due!=null))continue;
      for(const language of ['zh','en'])for(const widthMm of [88,180,240]){
        const fig=S.makeFigure(d,{kind,language,widthMm,focus:S.guides[id].focus});
        assert.doesNotMatch(fig.svg,/NaN|Infinity|undefined|…|<script|foreignObject|href=/,`${id} ${kind} ${widthMm}`);
        if(language==='en')assert.doesNotMatch(fig.svg,/[\u4e00-\u9fff]/);
      }
    }
  }
});
test('preempted CPU jobs retain ready time even with a different slice count',()=>{
  const d=S.example('cpu'),p=plans(d);
  assert.ok(p[1].activities.every(a=>a.end-a.start<=3));
  assert.deepEqual(p.map(r=>r.lookup.get('UI-1').end),[16,5]);
  assert.deepEqual(p.map(r=>r.lookup.get('BG-1').end),[14,40]);
  const {n,lanes}=S.makeFigure(d,{kind:'queues'}).info.queues;
  assert.equal(n,8);
  assert.deepEqual(lanes.map(a=>sum(a.sums)),p.map(r=>sum(r.entries.map(t=>t.wait))));
});
test('GPU stream order, occupancy distribution and makespan are distinct',()=>{
  const d=S.example('gpu'),p=plans(d);
  assert.deepEqual(p.map(end),[90,42]);
  assert.equal(S.metrics(d,p[0]).busy,S.metrics(d,p[1]).busy);
  for(const [i,job] of p[1].entries.entries()){
    if(i>=3)assert.ok(p[1].entries[i-3].end<=job.start);
    assert.deepEqual(job.steps.map(a=>a.kind),['h2d','kernel','d2h']);
  }
  const a=S.makeFigure(d,{kind:'parallel'}).info.concurrency;
  assert.deepEqual(a.map(x=>x.totals),[[0,90,0,0],[48,8,20,14]]);
  assert.deepEqual(a.map(x=>x.overlap),[0,34]);
});
test('parallel occupancy integrates to union busy time even with nested overlaps, ties and idle periods',()=>{
  const d=S.example('gpu');
  const event=(start,end,resource)=>({start,end,resources:[resource],kind:'h2d',task:'B01'});
  d.plans[0].activities=[event(3,9,'H2D'),event(6,7,'H2D'),event(7,12,'H2D'),event(12,15,'H2D'),event(8,13,'D2H')];
  const p=S.analyze(d,d.plans[0]),stats=S.figureStats.concurrency(d,p);
  assert.deepEqual(stats.totals,[78,7,5,0]);
  assert.equal(stats.finish,15);
  assert.equal(stats.spans.length,5);
  for(const id of S.exampleIds){
    const d=S.example(id);
    for(const r of plans(d)){
      const {totals}=S.figureStats.concurrency(d,r);
      assert.equal(sum(totals),d.horizon);
      assert.equal(sum(totals.map((t,i)=>t*i)),sum([...r.lanes.values()].map(a=>S.unionDuration(a,0,d.horizon))));
    }
  }
});
test('HPC reservation, workshop routes and rail travel constraints hold in both plans',()=>{
  const p=plans(S.example('hpc'));
  assert.deepEqual(p.map(r=>r.lookup.get('B').start),[18,18]);
  assert.deepEqual(p.map(end),[48,41]);
  const shop=S.example('shop'),q=plans(shop);
  assert.deepEqual(q.map(end),[33,36]);
  assert.deepEqual(q.map(r=>S.metrics(shop,r).ontime),[1,3]);
  const route=r=>r.entries.map(t=>t.steps.map(a=>[a.resources[0],a.end-a.start]));
  assert.deepEqual(...q.map(route));
  const rail=plans(S.example('rail'));
  for(const r of rail)for(const t of r.entries){
    assert.deepEqual(t.steps.map(a=>a.end-a.start),[6,8,6]);
    assert.ok(t.steps.slice(1).every((a,i)=>a.start>=t.steps[i].end+1));
  }
  assert.deepEqual(rail.map(r=>r.lookup.get('W1').end),[30,24]);
  assert.deepEqual(rail.map(r=>r.lookup.get('W2').end),[46,62]);
});

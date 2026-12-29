'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeFigure}=require('../src/figures');
require('../src/examples');
const S=globalThis.Scope;
const state=(d,opts={})=>makeFigure(d,{kind:'state',...opts}).info.state;
const fragment=(d,opts={})=>makeFigure(d,{kind:'fragment',...opts}).info.fragment;
const event=(task,start,end,r='x')=>({task,start,end,resources:[r],kind:'work'});
function trace(activities,resources=['x']){
  return {version:1,title:'Trace',horizon:10,unit:'s',traceOnly:true,
    resources:resources.map(id=>({id})),tasks:[{id:'A'},{id:'B'}],types:[{id:'work'}],
    plans:[{id:'only',activities}]};
}
test('resource-state transitions are atomic at ties and merge consecutive phases of one owner',()=>{
  const d=trace([event('A',0,1),event('A',1,3),event('B',3,5),event('A',7,10)],['x','unused']);
  const [a,z]=state(d)[0].rows;
  assert.deepEqual(a.changes.map(e=>[e.at,e.mode]),[[0,'acquire'],[3,'handoff'],[5,'release'],[7,'acquire'],[10,'release']]);
  assert.deepEqual(a.spans.map(e=>[e.start,e.end,e.status]),[[0,3,'busy'],[3,5,'busy'],[5,7,'idle'],[7,10,'busy']]);
  assert.equal(a.changes[1].from,'A');assert.equal(a.changes[1].to,'B');
  assert.equal(z.idle,d.horizon);assert.equal(z.changes.length,0);
});
test('conflict duration uses the union even with nested overlaps, without inferred owners',()=>{
  const d=trace([event('A',2,9),event('B',3,7),event('A',4,6),event('B',7,8)]);
  const r=state(d)[0].rows[0];
  assert.deepEqual([r.idle,r.busy,r.conflict,r.handoff],[3,2,5,0]);
  assert.deepEqual(r.spans.filter(a=>a.status==='conflict'),[{start:3,end:8,status:'conflict',task:null}]);
});
test('all bundled plans conserve resource time, and CPU handoffs reflect time slices',()=>{
  assert.deepEqual(state(S.example('cpu')).map(p=>p.rows[0].handoff),[7,15]);
  for(const id of S.exampleIds){
    const d=S.example(id);
    for(const raw of d.plans){
      const plan=S.analyze(d,raw);
      const result=state(d,{plan:raw.id,reference:null})[0];
      for(const r of result.rows){
        assert.equal(r.acquire,r.release);
        assert.equal(r.busy+r.idle+r.conflict,d.horizon);
        assert.equal(r.busy+r.conflict,S.unionDuration(plan.lanes.get(r.id),0,d.horizon));
      }
    }
  }
});
test('the HPC topology exposes shortage, fit and fragmentation as disjoint duration totals',()=>{
  const d=S.example('hpc'),v=fragment(d);
  assert.equal(v.demand,2);
  assert.deepEqual(v.plans.map(a=>[a.fit,a.fragmented,a.shortage]),[[2,33,13],[7,14,27]]);
  assert.deepEqual(v.plans[1].spans[0],{start:0,end:3,status:'fragmented',total:2,largest:1});
  assert.deepEqual(fragment(d,{choice:'1'}).plans.map(p=>p.fragmented),[0,0]);
  assert.deepEqual(fragment(d,{choice:'3'}).plans.map(p=>p.fragmented),[2,0]);
  assert.deepEqual(S.normalize(JSON.parse(JSON.stringify(d))),d);
  assert.throws(()=>fragment(d,{choice:'4'}),/探测需求/);
});
test('same-group probe can additionally require contiguous positions in explicit topology order',()=>{
  const d=trace([event('A',0,5,'m'),event('B',1,3,'m')],['l','m','r']);
  const probe=d.plans[0].fragment={groups:[{id:'R',resources:['l','m','r']}],demand:2};
  assert.equal(fragment(d).plans[0].fit,10);
  probe.contiguous=true;
  assert.equal(fragment(d).plans[0].fragmented,5);
  assert.equal(fragment(d).plans[0].fit,5);
});
test('legacy data without probe cannot identify placement fragmentation, and invalid probes fail early',()=>{
  const d=S.example('hpc');
  delete d.plans[0].fragment;
  assert.equal(fragment(d).plans.length,1);
  assert.throws(()=>fragment(d,{plan:d.plans[0].id}),/资源分组/);
  const p=d.plans[1].fragment;
  p.demand=1.5;assert.throws(()=>S.normalize(d),/正整数/);
  p.demand=2;p.contiguous='yes';assert.throws(()=>S.normalize(d),/布尔值/);
  p.contiguous=false;p.groups[0].resources.pop();
  assert.throws(()=>S.normalize(d),/覆盖/);
  p.groups[0].resources.push('N2');assert.throws(()=>S.normalize(d),/重复/);
  p.groups[0].resources.pop();p.groups[0].resources.push('unknown');assert.throws(()=>S.normalize(d),/不存在/);
});
test('both widths and languages retain vector labels, monochrome encodings and escaped content',()=>{
  for(const kind of ['state','fragment'])for(const widthMm of [88.9,182])for(const language of ['zh','en']){
    const fig=makeFigure(S.example('hpc'),{kind,widthMm,language,style:'paper',grayscale:true,focus:'A'});
    assert.doesNotMatch(fig.svg,/…|undefined|NaN|Infinity|<image|<script/);
    if(language==='en')assert.doesNotMatch(fig.svg,/[\u4e00-\u9fff]/);
    assert.ok(fig.heightMm<220&&fig.info.minFontPt>=8);
  }
  const d=trace([event('A',1,2)],['x',...Array.from({length:10},(_,i)=>String(i))]);
  assert.equal(state(d,{choice:'1'})[0].rows.length,1);
  assert.throws(()=>state(d,{choice:'2'}),/无效/);
  d.resources[0].name='<i>';
  assert.match(makeFigure(d,{kind:'state'}).svg,/&lt;i&gt;/);
});

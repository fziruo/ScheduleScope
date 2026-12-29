'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeFigure}=require('../src/figures');
require('../src/examples');require('../src/catalog');require('../src/methods');
const S=globalThis.Scope;
test('astro and inference collect candidates before each allocation, including busy higher priorities',()=>{
  let total=0;
  for(const id of ['astro','compute']){
    const d=S.example(id);
    for(const p of d.plans){
      const {events,metric,direction}=p.decision;
      assert.equal(events.length,p.activities.length);
      assert.equal(metric,p.id==='fifo'?'ready':'due');assert.equal(direction,'min');
      const dispatched=new Set();
      for(const e of events){
        total++;
        assert.equal(e.candidates.find(c=>c.eligible).task,e.chosen);
        assert.ok(e.candidates.filter(c=>!c.eligible).every(c=>c.reason==='busy'));
        for(const c of e.candidates)assert.ok(!dispatched.has(e.at+' '+c.task));
        dispatched.add(e.at+' '+e.chosen);
      }
    }
  }
  assert.equal(total,324);
  const d=S.example('astro');
  const f=makeFigure(d,{kind:'decision',choice:'13'}).info;
  assert.deepEqual([f.decision.at,f.decision.chosen,f.decision.eligible],[22,'GRB-06',2]);
  assert.match(f.summary,/TDE-03 所需资源正忙/);
});
test('priority logs allow sparse external scores but reject contradictory evidence',()=>{
  const d=S.example('flow'),p=d.plans[0];
  const candidates=[{task:'C',value:9,eligible:false},{task:'A',value:6,eligible:true},{task:'D',value:-1,eligible:true}];
  p.decision={rule:'priority',direction:'max',metric:'score',events:[{chosen:'A',at:0,candidates}]};
  const draw=()=>makeFigure(d,{kind:'decision',plan:p.id,language:'en'});
  assert.deepEqual(draw().info.decision.candidates,candidates);
  for(const edit of [
    e=>e.candidates[0].eligible=true,
    e=>e.candidates[1].value=15,
    e=>e.at=2,
    e=>e.candidates[2].task='C',
    e=>e.candidates[0].value=NaN
  ]){
    const bad=structuredClone(d);
    edit(bad.plans[0].decision.events[0]);
    assert.throws(()=>S.normalize(bad),/决策/);
  }
});
test('the library only suggests working demo and method combinations, including alternate scenes',()=>{
  let pairs=0;
  for(const id of S.exampleIds){
    const d=S.example(id),p=S.analyze(d,d.plans.at(-1)),q=S.analyze(d,d.plans[0]);
    for(const [kind,method] of Object.entries(S.methods)){
      if(method.available(d,p,q)!==true)continue;
      pairs++;
      for(const language of ['zh','en'])for(const widthMm of [88.9,182]){
        const opts={kind,language,style:'paper',widthMm,...S.methodDemoOptions(kind,id,d)};
        const fig=makeFigure(d,opts);
        assert.doesNotMatch(fig.svg,/NaN|Infinity|undefined|<script|foreignObject|href=/);
        if(language==='en')assert.doesNotMatch(fig.svg,/[\u4e00-\u9fff]/,id+' '+kind);
        assert.ok(fig.info.minFontPt>=8);
      }
    }
  }
  assert.equal(pairs,31);
});
test('the flow shop enumerates complete permutations and the correct Pareto set',()=>{
  const d=S.example('flow'),stats=makeFigure(d,{kind:'frontier'}).info.frontier;
  assert.equal(new Set(d.plans.map(p=>p.id)).size,24);
  for(const plan of d.plans){
    for(const node of S.analyze(d,plan).lanes.values()) assert.equal(node.map(a=>a.task).join(''),plan.id);
  }
  assert.equal(stats.examined,24);assert.equal(stats.count,7);
  assert.deepEqual(stats.front.map(a=>[a.id,a.x,a.y]),[
    ['ACBD',46,39.25],['CBAD',48,37.25],['BACD',49,35.25],['BCAD',50,35],['BCDA',52,33.25],
    ['BDAC',53,32],['BDCA',54,31.5]
  ]);
  for(const plan of stats.points){
    if(stats.front.includes(plan))continue;
    assert.ok(stats.front.some(a=>a.x<=plan.x&&a.y<=plan.y&&(a.x!==plan.x||a.y!==plan.y)));
  }
});
test('objective ties, conflicts, missing deliveries and nondefault objective pairs',()=>{
  const d=S.example('flow');const small=d.plans[0];
  d.plans=[small,{...small,id:'copy'},...d.plans.slice(1,3)];
  // This fixture alters activities, so omit the original, now stale operation DAGs.
  for(const plan of d.plans)delete plan.critical;
  d.plans[2].activities=d.plans[2].activities.filter(a=>a.task!=='B');
  d.plans[3].activities.push({...d.plans[3].activities[0]});
  const f=makeFigure(d,{kind:'frontier',choice:'p95'}).info.frontier;
  assert.equal(f.points.length,1);assert.equal(f.count,2);assert.equal(f.examined,2);
  assert.deepEqual(f.points[0].ids,['ACBD','copy']);
  assert.throws(()=>makeFigure(d,{kind:'frontier',choice:'loss'}),/第二个目标/);
  d.traceOnly=true;assert.throws(()=>makeFigure(d,{kind:'frontier'}),/比较目标/);
});
test('signed paired deltas reverse, preserve unchanged cases and omit unpaired tasks',()=>{
  const d=S.example('compute');
  const chart=opts=>makeFigure(d,{kind:'difference',...opts}).info.difference;
  const a=chart({}),b=chart({plan:'fifo',reference:'edf'});
  assert.deepEqual([a.improved,a.worse,a.ties],[17,5,2]);
  assert.equal(a.pairs.reduce((s,z)=>s+z.delta,0),149);
  a.pairs.forEach((z,i)=>assert.equal(z.delta+b.pairs[i].delta,0));
  delete d.plans[0].decision;
  d.plans[0].activities=d.plans[0].activities.filter(a=>a.task!==d.tasks[0].id);
  assert.equal(chart({choice:'start'}).omitted,1);
  assert.equal(chart({choice:'wait'}).pairs[0].delta,null);
  assert.equal(chart({choice:'wait'}).pairs.length,24);
  assert.throws(()=>chart({choice:'other'}),/指标/);
});
test('all new methods render as standalone SVG in both languages, sizes, themes and grayscale',()=>{
  for(const kind of Object.keys(S.topics)){
    const method=S.methods[kind];
    assert.ok(method,kind);
    const d=S.example(method.sample);
    for(const language of ['en','zh'])for(const style of ['screen','paper'])for(const small of [true,false]){
      const widthMm=style==='paper'?(small?88.9:182):(small?88:180);
      const f=makeFigure(d,{kind,focus:S.guides[method.sample].focus,style,language,widthMm,grayscale:true});
      assert.match(f.svg,/<text /);
      const label=[kind,language,style,widthMm].join(' ');
      assert.ok(!/undefined|NaN|Infinity|<script|foreignObject|<image |href=/.test(f.svg),label);
      if(language==='en')assert.ok(!/[\u4e00-\u9fa5]/.test(f.svg),label);
      if(style==='paper')assert.equal(f.info.minFontPt,8,label);
      for(const [,r,g,b] of f.svg.matchAll(/(?:stroke|fill)="#(..)(..)(..)"/g))assert.ok(r===g&&g===b);
    }
  }
});
test('angular brackets in imported names cannot become markup',()=>{
  const d=S.example('flow');
  d.plans[0].name='</text><script>alert(0)</script>';
  d.plans[0].id='"><script>';
  const svg=makeFigure(d,{kind:'frontier'}).svg;
  assert.ok(!svg.includes('<script>'));
});
test('old v1 datasets remain valid without explanations, routes, topology or dependencies',()=>{
  const d=S.example('astro');
  for(const plan of d.plans)delete plan.decision;
  for(const kind of ['decision','critical','fragment','spacetime']){
    assert.throws(()=>makeFigure(d,{kind}));
  }
  for(const kind of ['difference','frontier','state']){
    assert.match(makeFigure(d,{kind}).svg,/<svg /);
  }
});

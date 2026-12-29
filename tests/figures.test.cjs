'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {crc32}=require('node:zlib');
const {makeFigure}=require('../src/figures');
require('../src/raster');
require('../src/legacy');
const S=globalThis.Scope;
const astro=require('../examples/astro.json'),compute=require('../examples/compute.json');
const render=(kind,opts={})=>makeFigure(astro,{kind,focus:'GRB-11',...opts});
test('all figures export self-contained SVGs for both original samples, languages and widths',()=>{
  for(const d of [astro,compute])for(const kind of Object.keys(S.figureKinds))
  for(const language of ['zh','en'])for(const widthMm of [88,180,240]){
    const f=makeFigure(d,{kind,language,widthMm,focus:d.tasks[10].id});
    assert.equal(f.widthMm,widthMm);
    assert.match(f.svg,/^<svg .*<\/svg>$/);
    assert.ok(f.svg.includes('width="'+widthMm+'mm"'));
    assert.doesNotMatch(f.svg,/undefined|NaN|Infinity|<script|href=|<foreignObject|<image |<button/);
    assert.ok(!f.svg.includes('…'),kind+' '+language+' '+widthMm+' truncated a built-in label');
    if(language==='en')assert.doesNotMatch(f.svg,/[\u4e00-\u9fff]/);
  }
});
test('quadrants count ties as on time and distinguish gains from losses',()=>{
  const {bins,n,totals,points}=render('margin').info.margin;
  assert.deepEqual(bins.map(a=>a.length),[4,2,14,2]);
  assert.equal(n,22);assert.equal(totals[0]-totals[1],217);
  assert.equal(points.flatMap(a=>a.ids).length,n);
  assert.ok(bins[1].some(t=>t.id==='SN-20'));
  assert.deepEqual(render('margin',{plan:'fifo',reference:'edf'}).info.margin.bins.map(a=>a.length),[2,4,14,2]);
});
test('unscheduled or undated tasks do not enter matched margin counts',()=>{
  const d=structuredClone(astro);
  for(const p of d.plans)delete p.decision; // Modify timings independently of the original log.
  d.tasks[0].due=null;d.plans[0].activities=d.plans[0].activities.filter(x=>x.task!==d.tasks[1].id);
  assert.equal(makeFigure(d).info.margin.n,20);
});
test('queue integrals equal per-stage gaps, with no double-counting at transitions',()=>{
  for(const d of [compute,astro]){
    const {lanes,n}=makeFigure(d,{kind:'queues'}).info.queues;
    assert.equal(n,d.tasks.length);
    for(const [idx,{values,sums}] of lanes.entries()){
      const area=sums.map(()=>0);
      for(let i=0;i<values.length-1;i++){
        const {bounds,at}=values[i],dt=values[i+1].at-at;
        assert.ok(dt>0);
        area.forEach((_,k)=>area[k]+=dt*(bounds[k+1]-bounds[k]));
      }
      assert.deepEqual(area,sums);
      const expected=S.analyze(d,d.plans[idx]).entries.reduce((s,t)=>s+t.wait,0);
      assert.equal(area.reduce((a,b)=>a+b,0),expected);
    }
    if(d===compute)assert.deepEqual(lanes.map(l=>l.sums),[[15,189,197,19],[15,244,0,12]]);
  }
});
test('a serial slack trajectory ends at the actual delivery margin',()=>{
  const {paths}=render('trajectory').info;
  assert.deepEqual(paths.map(a=>a.at(-1)),[[77,-5],[58,14]]);
  assert.deepEqual(render('trajectory').info.exhausted,[{at:67,i:0}]);
  for(const a of paths)for(let j=1;j<a.length;j++){
    const dx=a[j][0]-a[j-1][0],dy=a[j][1]-a[j-1][1];
    assert.ok(dx>0&&(dy===0||dy===-dx));
  }
  const d=structuredClone(astro);
  delete d.plans[0].decision;
  const e=d.plans[0].activities.find(a=>a.task==='GRB-11'&&a.kind==='cpu');e.start=43;
  assert.throws(()=>makeFigure(d,{kind:'trajectory',focus:'GRB-11'}),/串行/);
  assert.equal(makeFigure(d,{kind:'queues'}).info.queues.n,21);
});
test('timeline respects window, filters and escaping',()=>{
  const f=render('timeline',{range:[34,52],hiddenResources:['SAT-01'],hiddenTypes:['dl'],showTitle:false});
  assert.doesNotMatch(f.svg,/SAT-01|数据下传|SN-20/);
  assert.match(f.svg,/GRB-11/);
  const d=structuredClone(astro);
  d.resources[0].name='<script>';
  const out=makeFigure(d,{kind:'timeline'});
  assert.match(out.svg,/&lt;script&gt;/);
  assert.doesNotMatch(out.svg,/<script>/);
  assert.throws(()=>render('timeline',{range:[1,1]}),/时间窗口/);
});
test('record-only traces never produce a queue or a delivery outcome',()=>{
  const data=S.parse(fs.readFileSync(require.resolve('../examples/legacy.csv'),'utf8'));
  for(const kind of ['queues','margin','trajectory'])assert.throws(()=>makeFigure(data,{kind}),/执行记录/);
  for(const kind of ['load','timeline','task'])assert.ok(makeFigure(data,{kind,focus:'0'}).svg);
});
test('physical PNG resolution is recorded once with the right checksum and size',async()=>{
  const f=render('margin');
  assert.deepEqual(S.pixels(f,600),[4252,2726]);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==','base64');
  const a=new Uint8Array(await S.physicalPng(png,300).arrayBuffer());
  const b=Buffer.from(await S.physicalPng(a,600).arrayBuffer());
  let count=0;
  for(let i=8;i<b.length;i+=12+b.readUInt32BE(i)){
    if(b.toString('ascii',i+4,i+8)!=='pHYs')continue;
    count++;
    assert.equal(b.readUInt32BE(i+8),23622);
    assert.equal(b.readUInt32BE(i+12),23622);
    assert.equal(b[i+16],1);
    assert.equal(b.readUInt32BE(i+17),crc32(b.subarray(i+4,i+17)));
  }
  assert.equal(count,1);
});

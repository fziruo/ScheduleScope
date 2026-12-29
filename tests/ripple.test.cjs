'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../src/replay');
require('../src/ripple');
const S=globalThis.Scope;
test('impact plates are portable and include the selected rule, time origin and counts',()=>{
  for(const id of ['astro','compute']){
    const model=S.laboratory(id),active='edf',rec=model.recommend(active);
    const trial=model.replay(active,rec.index,rec.task);
    const {svg}=S.impactSheet({model,active,trial});
    assert.match(svg,/最早截止优先/);
    assert.match(svg,id==='astro'?/09:06.*SN-07.*TDE-16/:/81 ms.*SEG-04.*SEG-07/);
    assert.ok(svg.includes(trial.report.changed+' 项过程变化'));
    assert.doesNotMatch(svg,/var\(--|undefined|NaN|Infinity|data-track|<script|<image/);
  }
});
function layout({svg,width,height}){
  const boxes=new Map();
  for(const m of svg.matchAll(/<g class="scope-ripple-node" data-track="([^"]+)" tabindex="0" role="button"[^>]*><title>[^<]*<\/title>\s*<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/g)){
    const [,id,x,y,w,h]=m,box={x:+x,y:+y,right:+x + +w,bottom:+y + +h};
    assert.ok(box.right<=width&&box.bottom<=height);
    assert.ok(!boxes.has(id));
    for(const other of boxes.values())assert.ok(other.right<=box.x||other.x>=box.right||other.bottom<=box.y||other.y>=box.bottom);
    boxes.set(id,box);
  }
  const edges=[...svg.matchAll(/data-from="([^"]+)" data-to="([^"]+)"/g)].map(m=>[m[1],m[2]]);
  for(const [from,to] of edges)assert.ok(boxes.get(from).bottom<boxes.get(to).y);
  return {boxes,edges};
}

for(const id of ['astro','compute'])test(id+' recommended replay has one card per changed task, no backward edges or collisions',()=>{
  const m=S.laboratory(id),a=m.recommend('edf'),{report}=m.replay('edf',a.index,a.task);
  const chosen=m.runs.get('edf').records[a.index].chosen;
  const graphic=S.ripple({report,chosen,alternative:a.task,focus:a.task,unit:m.d.unit});
  assert.ok(graphic.width<=690);
  const {boxes,edges}=layout(graphic);
  const included=new Set([chosen,a.task,...report.rows.filter(r=>r.changed).map(r=>r.id)]);
  assert.deepEqual(new Set(boxes.keys()),included);
  assert.equal(edges.length,included.size-2);
  const rows=new Map(report.rows.map(r=>[r.id,r]));
  const time=r=>Math.min(r.steps[r.first].before.start,r.steps[r.first].after.start);
  for(const [from,to] of edges){
    assert.notEqual(to,chosen);
    assert.notEqual(to,a.task);
    assert.ok(rows.get(to).evidence.some(e=>e.from===from));
    assert.ok(time(rows.get(from))<=time(rows.get(to)));
  }
});
function row(id,start,from=[]){
  return {id,first:0,delta:2,changed:true,steps:[{before:{start},after:{start:start+2}}],
    evidence:from.map(f=>({from:f,start,end:start+1,side:'trial',resource:'M1'}))};
}
test('simultaneous changes can point to a settled peer, never to a future change or unsupported node',()=>{
  const report={rows:[row('A',0),row('B',0),row('C',4,['D']),row('D',4,['C','A']),row('E',2,['D']),row('F',7)]};
  const graph=S.ripple({report,chosen:'A',alternative:'B',focus:'C',unit:'ms'});
  const {boxes,edges}=layout(graph);
  assert.equal(boxes.size,6);
  assert.deepEqual(edges,[['A','D'],['D','C']]);
  assert.match(graph.svg,/独立变化/);
});
test('wide layers are not cropped and labels are escaped',()=>{
  const bad='X"><script>',rows=[row('A',0),row(bad,0)];
  for(let i=0;i<16;i++)rows.push(row('job'+i,5,['A']));
  const graph=S.ripple({report:{rows},chosen:'A',alternative:bad,focus:bad,unit:'min'});
  assert.ok(graph.width>810);
  assert.doesNotMatch(graph.svg,/<script>|NaN|undefined/);
  assert.match(graph.svg,/&lt;script&gt;/);
  assert.equal(layout(graph).boxes.size,rows.length);
});

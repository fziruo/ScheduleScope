'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
require('../src/choicespace');
const S=globalThis.Scope;
const row=(id,mean,p95)=>({id,name:id,mean,p95,span:mean+p95,loss:p95,late:1});
const points=[row('A',2,7),row('B',3,5),row('C',2,8),row('D',3,5),row('E',4,5),row('F',4,6)];
const draw=opts=>S.choiceSpace({unit:'ms',metric:'p95',active:'A',points,...opts});

test('the sampled Pareto front keeps exact ties and excludes points dominated in either axis',()=>{
  const f=draw({});
  assert.deepEqual(f.front,['A','B','D']);
  assert.equal(f.groups,5);
  assert.equal((f.svg.match(/data-policy="/g)||[]).length,5);
  assert.match(f.svg,/平均时延 \(ms\)/);
  assert.match(f.svg,/P95 时延 \(ms\)/);
  assert.match(f.svg,/stroke-dasharray="4 3"/);
  assert.match(f.svg,/var\(--mint/);
  assert.deepEqual(draw({metric:'late'}).front,['A','C']);
});

test('each coincident point has one accessible target and cycles through matching policies',()=>{
  for(const [active,next] of [['B','D'],['D','B']]){
    const {svg}=draw({active});
    const selected=svg.match(/<g data-policy="([^"]*)"[^>]*aria-pressed="true"/);
    assert.equal(selected[1],next);
    assert.match(selected[0],/tabindex="0"/);
    assert.match(svg,/2 个方案重合/);
    assert.match(svg,/当前方案/);
  }
  const single=draw({points:[row('x',0,0)]});
  assert.match(single.svg,/data-policy="x"/);
  assert.deepEqual(single.front,['x']);
  assert.doesNotMatch(single.svg,/NaN|Infinity/);
});

test('coordinate labels, XML escaping, tight clusters and missing values',()=>{
  for(const [metric,label] of [['late','逾期任务数 (项)'],['span','总工期 (min)'],['loss','逾期价值损失 (分)']]){
    const f=draw({metric,unit:'min',points:[row('"><script>',1,2),row('b',1.0001,2.001)]});
    assert.ok(f.svg.includes(label));
    assert.doesNotMatch(f.svg,/<script>|NaN|undefined|Infinity/);
    assert.match(f.svg,/&lt;script&gt;/);
    assert.equal(f.groups,2);
  }
  const empty=draw({points:[row('a',null,1),row('b',1,NaN)]});
  assert.equal(empty.groups,0);
  assert.deepEqual(empty.front,[]);
});

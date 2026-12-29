'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../src/engine');
require('../src/impact');
const S=globalThis.Scope;

function pair(left,right,at=0){
  const resources=new Set(),kinds=new Set(),tasks=new Set();
  const plan=(id,input)=>{
    const activities=input.map(([task,start,end,rr,kind='run'])=>{
      tasks.add(task);kinds.add(kind);
      const lanes=rr.split('+');
      lanes.forEach(r=>resources.add(r));
      return {task,kind,start,end,resources:lanes};
    });
    return {id,activities};
  };
  const plans=[plan('base',left),plan('trial',right)];
  const rows=set=>[...set].map(id=>({id}));
  const d=S.normalize({version:1,title:'test',horizon:30,unit:'ms',resources:rows(resources),tasks:rows(tasks),types:rows(kinds),plans});
  const [a,b]=d.plans.map((p,i)=>S.analyze(d,{...p,decision:{events:[{at,chosen:i?'B':'A'}]}}));
  return [d,a,b,0];
}

test('single-step replay compares completion and traces positive intersections only at first divergence',()=>{
  const args=pair(
    [['A',0,2,'P','prep'],['A',2,6,'X'],['B',6,8,'X'],['C',6,9,'Y'],['B',9,12,'Y'],['Z',8,10,'X']],
    [['A',0,2,'P','prep'],['B',2,4,'X'],['A',4,8,'X'],['B',4,7,'Y'],['C',7,10,'Y'],['Z',8,10,'X']],2);
  const result=S.traceImpact(...args);
  const {rows,...counts}=result;
  assert.deepEqual(counts,{earlier:1,later:2,same:1,changed:3});
  const [a,b,c,z]=rows;
  assert.deepEqual([a.id,a.first,a.before,a.after,a.delta],['A',1,6,8,2]);
  assert.deepEqual(a.steps[1],{kind:'run',before:{start:2,end:6,resources:['X']},after:{start:4,end:8,resources:['X']},changed:true});
  assert.deepEqual(a.evidence,[{from:'B',resource:'X',side:'trial',start:2,end:4}]);
  assert.deepEqual(b.evidence,[{from:'A',resource:'X',side:'base',start:2,end:4}]);
  assert.deepEqual(c.evidence,[{from:'B',resource:'Y',side:'trial',start:6,end:7}]);
  assert.equal(z.first,-1);
  assert.deepEqual(z.evidence,[]);
  assert.deepEqual(JSON.parse(JSON.stringify(result)),result);
  a.steps[1].before.resources.push('Y');
  assert.deepEqual(args[1].lookup.get('A').steps[1].resources,['X']);
});
test('migration distinguishes equal completion, moved resources and reordered joint resource lists',()=>{
  const result=S.traceImpact(...pair(
    [['A',0,4,'X'],['B',0,4,'Y'],['C',0,1,'P+Q'],['D',1,2,'P'],['D',6,7,'Q']],
    [['A',0,4,'Y'],['B',0,4,'X'],['C',0,1,'Q+P'],['D',2,3,'P'],['D',6,7,'Q']]));
  assert.equal(result.same,4);
  assert.equal(result.changed,3);
  assert.deepEqual(result.rows[0].evidence,[
    {from:'B',resource:'X',side:'trial',start:0,end:4},
    {from:'B',resource:'Y',side:'base',start:0,end:4}
  ]);
  assert.equal(result.rows[2].changed,false);
  assert.equal(result.rows[3].changed,true);
  assert.equal(result.rows[3].delta,0);
  assert.deepEqual(result.rows[3].evidence,[]);
});
test('overlapping assignments within a plan and coincident boundaries do not create evidence',()=>{
  const result=S.traceImpact(...pair(
    [['A',0,3,'X'],['B',3,6,'X'],['C',0,1,'Y'],['D',3,5,'Y']],
    [['A',2,5,'X'],['B',0,3,'X'],['C',1,2,'Y'],['D',2,4,'Y']]));
  assert.ok(result.rows.every(r=>r.evidence.length===0));
});
test('reject changed prefixes, incomparable activities or missing pivot events',()=>{
  const args=pair([['A',0,1,'X']],[['A',1,2,'X']],1);
  assert.throws(()=>S.traceImpact(...args),/已开始/);
  assert.throws(()=>S.traceImpact(...pair([['A',0,1,'X']],[['A',0,2,'X']])),/时长/);
  assert.throws(()=>S.traceImpact(...args.slice(0,3),1),/决策/);
});

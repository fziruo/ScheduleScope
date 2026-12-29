'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const exchange=require('../src/exchange');

const protocol='schedulescope.replay/v1';
const op=(task,kind,start,end,...resources)=>({task,kind,start,end,resources});
function baseline(){
  // F dispatches before A at time 2, although A finishes sooner. Sorting ties
  // by finish time would freeze the wrong activity and change the request.
  const activities=[
    op('F','prep',0,2,'r1'),op('F','work',2,7,'r2','r3'),
    op('A','work',2,4,'r1'),op('B','work',4,7,'r1'),
    op('A','ship',7,8,'r1'),op('B','ship',8,9,'r1'),op('C','work',9,10,'r2')
  ];
  const choices=[{step:3,alternatives:['B','C'],note:'Public candidates'}];
  return {protocol,type:'baseline',runId:'batch-1',scene:{
    version:1,title:'Line',unit:'min',horizon:10,
    resources:['r1','r2','r3','r4'].map(id=>({id})),
    types:['prep','work','ship'].map(id=>({id})),
    tasks:[{id:'F'},{id:'A',release:2,due:9},{id:'B',due:8},{id:'C'}],
    plans:[{id:'fifo',activities,choices}]
  }};
}
function setup(){
  const lab=exchange.open(baseline());
  const q=lab.request('fifo',2,'B','request-1');
  const result={protocol,type:'result',request:{...q},activities:[
    op('F','prep',0,2,'r1'),op('F','work',2,7,'r3','r2'),
    op('B','work',2,5,'r1'),op('A','work',5,7,'r1'),
    op('B','ship',7,8,'r1'),op('C','work',9,10,'r2'),op('A','ship',10,11,'r4')
  ]};
  return {lab,q,result};
}

test('external replay keeps dispatch order, uses one-based steps and exposes only public candidates',()=>{
  const {lab,q}=setup(),run=lab.runs.get('fifo');
  assert.equal(exchange.protocol,protocol);
  assert.equal(lab.external,true);
  assert.deepEqual(run.records.map(r=>r.chosen),['F','F','A','B','A','B','C']);
  assert.deepEqual(run.records[2].candidates.map(c=>[c.task,c.kind,c.duration]),
    [['A','work',2],['B','work',3],['C','work',1]]);
  assert.equal(run.records[2].note,'Public candidates');
  assert.deepEqual(run.choices,[{index:2,task:'B'},{index:2,task:'C'}]);
  assert.deepEqual(lab.recommend('fifo'),run.choices[0]);
  assert.deepEqual(q,{protocol,type:'request',runId:'batch-1',planId:'fifo',
    step:3,at:2,original:'A',alternative:'B',requestId:'request-1'});
  assert.deepEqual(lab.verify(JSON.parse(JSON.stringify(q))),q);
  for(const [index,task] of [[2,'A'],[2,'F'],[2,'unknown'],[1,'B'],[3,'C'],[2.5,'B']])
    assert.throws(()=>lab.request('fifo',index,task,'id'));
});

test('accepted replay yields exact task deltas, overlap evidence and a comparison with extended horizon',()=>{
  const {lab,q,result}=setup(),trial=lab.accept(q,result);
  assert.deepEqual([trial.index,trial.task,trial.horizon,trial.point.span],[2,'B',11,11]);
  assert.deepEqual(trial.request,q);
  assert.deepEqual(trial.plan.decision.events,result.activities.map(a=>({at:a.start,chosen:a.task})));
  const {earlier,later,same,changed,rows}=trial.report;
  assert.deepEqual([earlier,later,same,changed],[1,1,2,2]);
  assert.deepEqual(rows.map(r=>[r.id,r.before,r.after,r.delta,r.first]),
    [['F',7,7,0,-1],['A',8,11,3,0],['B',9,8,-1,0],['C',10,10,0,-1]]);
  assert.deepEqual(rows[1].evidence,[{from:'B',resource:'r1',side:'trial',start:2,end:4}]);
  assert.deepEqual(rows[2].evidence,[{from:'A',resource:'r1',side:'base',start:2,end:4}]);
  const pair=lab.pair('fifo',trial);
  assert.equal(pair.horizon,11);
  assert.deepEqual(pair.plans,[lab.d.plans[0],trial.raw]);
  assert.equal(lab.d.horizon,10);
  assert.deepEqual(lab.baseline(),baseline());
  assert.throws(()=>lab.pair('missing',trial));
});

test('request must match the open baseline and the echoed request must match the pending one',()=>{
  const {lab,q,result}=setup();
  for(const patch of [{protocol:'v0'},{type:'result'},{runId:'batch-2'},{planId:'unknown'},
    {step:2},{step:3.1},{step:'3'},{at:0},{original:'C'},{alternative:'A'},
    {requestId:''},{requestId:' id'},{requestId:'a\nb'},{requestId:'a'.repeat(151)}]){
    const bad={...q,...patch};
    assert.throws(()=>lab.verify(bad));
    assert.throws(()=>lab.accept(bad,result));
    assert.throws(()=>lab.accept(q,{...result,request:bad}));
  }
  for(const other of [{...q,requestId:'request-2'},{...q,alternative:'C'}]){
    assert.deepEqual(lab.verify(other),other);
    assert.throws(()=>lab.accept(q,{...result,request:other}),/另一项请求/);
  }
});

test('freeze earlier dispatches including ties, but ignore ordering within resource sets',()=>{
  const {lab,q,result}=setup();
  assert.doesNotThrow(()=>lab.accept(q,result));
  for(const i of [0,1]){
    const copy=structuredClone(result);
    copy.activities[i].resources=['r4'];
    assert.throws(()=>lab.accept(q,copy),/前缀/);
  }
  for(const patch of [{task:'A'},{start:3,end:6}]){
    const copy=structuredClone(result);
    Object.assign(copy.activities[2],patch);
    assert.throws(()=>lab.accept(q,copy),/指定步骤/);
  }
});

test('complete replacement plans preserve serial phases, durations and exclusive resources',()=>{
  const {lab,q,result}=setup();
  const reject=(edit,reason)=>{
    const copy=structuredClone(result);
    edit(copy.activities);
    assert.throws(()=>lab.accept(q,copy),reason);
  };
  reject(a=>a.pop(),/活动数/);
  reject(a=>a[6].end++,/时长/);
  reject(a=>a[6].kind='work',/工序类型/);
  reject(a=>a[6].task='B',/数量/);
  reject(a=>a[5].task='A',/全部任务/);
  reject(a=>a[3].resources=['r2'],/同时被/);
  reject(a=>a[3].resources=['r4','r4'],/重复/);
  reject(a=>a[4]=op('B','ship',4,5,'r4'),/分派顺序/);
  reject(a=>a.splice(3,2,op('B','ship',4,5,'r4'),a[3]),/串行/);
  assert.deepEqual(lab.baseline(),baseline());
});

test('failure envelopes require a matching request, a bounded public message and no schedule',()=>{
  const {lab,q,result}=setup();
  const error={protocol,type:'error',request:{...q},code:'INFEASIBLE',message:'No free lane'};
  assert.throws(()=>lab.accept(q,error),/INFEASIBLE.*No free lane/);
  assert.throws(()=>lab.accept(q,{...error,request:{...q,requestId:'other'}}),/另一项请求/);
  for(const patch of [{code:''},{code:'a'.repeat(65)},{message:'a'.repeat(301)},{message:'a\tb'}])
    assert.throws(()=>lab.accept(q,{...error,...patch}),/错误格式/);
  assert.throws(()=>lab.accept(q,{...error,activities:result.activities}),/未定义/);
  assert.doesNotThrow(()=>lab.accept(q,result));
});

test('closed shapes reject unexpected fields at each level, without echoing private content',()=>{
  const {lab,q,result}=setup();
  const reject=fn=>assert.throws(fn,err=>/未定义/.test(err.message)&&!err.message.includes('PRIVATE'));
  for(const path of ['','scene','scene.resources.0','scene.types.0','scene.tasks.0',
    'scene.plans.0','scene.plans.0.choices.0','scene.plans.0.activities.0']){
    const input=baseline();
    const target=path?path.split('.').reduce((x,k)=>x[k],input):input;
    target.internal='PRIVATE';
    reject(()=>exchange.open(input));
  }
  reject(()=>lab.verify({...q,score:'PRIVATE'}));
  reject(()=>lab.accept(q,{...result,trace:'PRIVATE'}));
  reject(()=>lab.accept(q,{...result,request:{...q,seed:'PRIVATE'}}));
  result.activities[2].weight='PRIVATE';
  reject(()=>lab.accept(q,result));
});

test('invalid baselines reject malformed choices, unfinished prerequisites and missing fields',()=>{
  for(const edit of [
    (p,s)=>s.tasks[2].release=3,
    p=>delete p.choices,p=>delete p.activities[0].end,
    p=>p.choices.push({...p.choices[0]}),p=>p.choices[0].step=8,
    p=>p.choices[0].note='a'.repeat(301),p=>p.choices[0].alternatives=[],
    p=>p.choices[0].alternatives=['B','B'],p=>p.choices[0].alternatives=['A'],
    p=>p.choices[0].alternatives=['X'],p=>p.choices[0].alternatives=['F'],
    p=>{
      p.activities[2].end=5;
      p.activities[3].resources=['r4'];
      p.choices=[{step:4,alternatives:['A']}];
    },
    p=>p.activities[2].resources=['r2'],p=>p.activities.pop(),
    (p,s)=>s.types[0].color=3,(p,s)=>s.tasks[0].value=null,(p,s)=>s.horizon='10'
  ]){
    const input=baseline();
    edit(input.scene.plans[0],input.scene);
    assert.throws(()=>exchange.open(input),String(edit));
  }
});

test('read-only baselines support comparisons without inventing alternatives, and remain isolated',()=>{
  const input=baseline(),p=input.scene.plans[0];
  p.choices=[];
  const lab=exchange.open(input);
  p.choices.push({step:3,alternatives:['B']});
  lab.baseline().scene.plans[0].activities.length=0;
  assert.deepEqual(lab.recommend('fifo'),{index:0,task:null});
  assert.deepEqual(lab.runs.get('fifo').choices,[]);
  assert.throws(()=>lab.request('fifo',2,'B','id'));
  assert.deepEqual(lab.baseline().scene.plans[0].choices,[]);
  assert.equal(lab.baseline().scene.plans[0].activities.length,7);
  assert.deepEqual(lab.pair('fifo').plans,lab.d.plans);
});

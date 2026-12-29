'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {resolve}=require('node:path');
const dynamic=require('../src/dynamic');
const {createScopeServer,parseAdapter}=require('../scripts/serve.cjs');
const absoluteDemo=resolve(__dirname,'../adapters/dynamic/demo.cjs');
const demo=require(absoluteDemo);
const protocol='schedulescope.dynamic/v1';
const adapter=[process.execPath,absoluteDemo,'replay'];
const change=(source,edit)=>{const copy=structuredClone(source);edit(copy);return copy;};
const target=r=>r.plan.activities.find(a=>a.event===r.request.event);

function verifyWetland(plan){
  // Reconstruct the public counts from acquisition teams and receiver use.
  // A joint visit creates one product per participating aircraft.
  const ends=new Map();
  for(const a of plan.activities){
    for(const id of a.resources){
      assert.ok((ends.get(id)??0)<=a.start,'overlap on '+id);
      ends.set(id,a.end);
    }
  }
  for(const a of plan.alerts){
    const rows=plan.activities.filter(r=>r.task===a.id);
    const visits=rows.filter(r=>r.kind==='single'||r.kind==='joint');
    const receipts=rows.filter(r=>r.kind==='dl').map(r=>r.end);
    assert.equal(a.visits,visits.length);
    assert.equal(a.products,visits.reduce((n,r)=>n+r.resources.length,0));
    assert.ok(a.onTime<=receipts.length&&receipts.length<=a.products);
    assert.equal(a.first,receipts.at(0)??null);
    assert.equal(a.last,receipts.at(-1)??null);
  }
}

test('all 19 dynamic options round-trip and allow the amount of completed work to change',()=>{
  const base=demo.baseline(),model=dynamic.open(base);
  assert.equal(dynamic.protocol,protocol);
  assert.deepEqual(base.plans.map(p=>[p.id,p.choices.length]),[['window',11],['value',8]]);
  let count=0,more=false,less=false;
  for(const p of base.plans){
    verifyWetland(p);
    for(const c of p.choices){
      const requestId='trial-'+(++count);
      const q=model.request(p.id,c.option,requestId);
      assert.deepEqual(q,{protocol,type:'request',runId:base.runId,planId:p.id,
        event:c.event,at:c.at,original:c.original,alternative:c.alternative,option:c.option,requestId});
      assert.deepEqual(model.verify(q),q);
      const result=demo.replay(q);
      const trial=model.accept(q,result);
      assert.deepEqual(trial,result.plan);
      assert.deepEqual(trial.choices,[]);
      assert.deepEqual(trial.alerts.map(a=>a.id),p.alerts.map(a=>a.id));
      const row=target(result);
      assert.equal(row.task,q.alternative);
      assert.deepEqual([row.start,row.kind,new Set(row.resources)],
        [c.new.start,c.new.kind,new Set(c.new.team)]);
      const frozen=a=>a.start<q.at||a.event<q.event;
      assert.deepEqual(trial.activities.filter(frozen),p.activities.filter(frozen));
      verifyWetland(trial);
      more ||= trial.activities.length>p.activities.length;
      less ||= trial.activities.length<p.activities.length;
    }
  }
  assert.equal(count,19);
  assert.ok(more&&less);
  assert.deepEqual(base,demo.baseline());
});

test('a replay cannot revise an earlier commitment in the same minute, even without alternatives',()=>{
  const base=demo.baseline(),model=dynamic.open(base);
  const q=model.request('window',1,'same-minute'),result=demo.replay(q);
  const first=result.plan.activities[0];
  assert.equal(first.task,'CLIFF');
  assert.equal(first.start,q.at);
  assert.ok(first.event<q.event);
  assert.ok(!base.plans[0].choices.some(c=>c.event===first.event));
  for(const edit of [
    r=>{r.plan.activities[0].end-=0.25;},
    r=>{delete r.plan.activities[0].event;},
    r=>{r.plan.activities.shift();}
  ])assert.throws(()=>model.accept(q,change(result,edit)),/改选前/);
  assert.throws(()=>demo.replay({...q,runId:'wetlands-v1'}));
});

test('freeze earlier work and earlier commitments starting at or after the decision',()=>{
  for(const task of ['SAND','REEF']){
    const base=demo.baseline(),p=base.plans[0];
    const commitment=plan=>plan.activities.find(a=>a.kind==='cpu'&&a.task===task&&a.resources[0]==='CPU-VIS');
    // Tag an otherwise unchanged operation as a prior reservation. One starts
    // at the decision time, the other is executed later.
    // Model a scheduler that reserved this processor before the first flight.
    function reserveFirst(plan){
      const cpu=commitment(plan);
      [plan.activities[0].event,cpu.event]=[cpu.event,plan.activities[0].event];
    }
    reserveFirst(p);
    const model=dynamic.open(base),q=model.request('window',2,'prefix'),r=demo.replay(q);
    assert.ok(task==='SAND'?commitment(p).start===q.at:commitment(p).start>q.at);
    reserveFirst(r.plan);
    r.plan.activities.find(a=>a.event===2).resources.reverse();
    model.accept(q,r);
    for(const edit of [
      p=>{p.activities[0].end-=0.5;},
      p=>{p.activities.splice(0,1);},
      p=>{commitment(p).end-=0.5;},
      p=>{delete commitment(p).event;}
    ])assert.throws(()=>model.accept(q,change(r,x=>edit(x.plan))),/改选前/);
  }
});

test('requests are bound to a choice and result, including sibling options of one event',()=>{
  const model=dynamic.open(demo.baseline());
  const q=model.request('window',5,'r5'),sibling=model.request('window',6,'r6'),r=demo.replay(q);
  assert.equal(q.event,sibling.event);
  assert.notEqual(q.alternative,sibling.alternative);
  assert.throws(()=>model.request('window',99,'missing'));
  for(const patch of [
    {protocol:'schedulescope.replay/v1'},{runId:'other'},{planId:'missing'},
    {event:q.event+1},{at:q.at+1},{original:'SAND'},{alternative:q.original},
    {option:sibling.option},{option:0},{requestId:' '},{internal:'hidden'}
  ]){
    const stale={...q,...patch};
    assert.throws(()=>model.verify(stale));
    assert.throws(()=>demo.replay(stale));
  }
  assert.throws(()=>model.accept(q,demo.replay(sibling)));
  assert.throws(()=>model.accept(q,{...r,request:{...q,requestId:'different'}}));
  const noChange={...model.scene.plans[0],choices:[]};
  assert.throws(()=>model.accept(q,{...r,plan:noChange}),/改选活动/);
  for(const edit of [
    r=>{target(r).task=q.original;},
    r=>{target(r).kind='cpu';},
    r=>{target(r).resources.pop();},
    r=>{delete target(r).event;},
    r=>{target(r).start+=0.25;}
  ])assert.throws(()=>model.accept(q,change(r,edit)));
});

test('unknown fields, invalid references and resource conflicts fail on import and replay',()=>{
  const base=demo.baseline(),model=dynamic.open(base);
  const q=model.request('window',1,'r1'),r=demo.replay(q);
  const privateField=x=>{x.internal='private-only';};
  for(const edit of [
    privateField,x=>privateField(x.resources[0]),x=>privateField(x.types[0]),
    x=>privateField(x.plans[0].choices[0]),x=>privateField(x.plans[0].choices[0].new),
    x=>{x.plans[0].choices[0].old.start++;},
    x=>{x.plans[0].choices[0].new.team.push('unknown');},
    x=>{x.plans[0].choices[1].option=1;},
    x=>{x.resources[1].id=x.resources[0].id;},
    x=>{x.plans[1].alerts.pop();}
  ])assert.throws(()=>dynamic.open(change(base,edit)));
  for(const edit of [
    privateField,p=>privateField(p.activities[0]),p=>privateField(p.alerts[0]),
    p=>{p.activities[0].task='unknown';},
    p=>{p.activities[0].kind='unknown';},
    p=>{p.activities[0].resources=['unknown'];},
    p=>{p.activities[0].resources=['SAR','SAR'];},
    p=>{p.activities[0].resources=['VIS'];}, // both VIS activities start at zero
    p=>{p.activities[0].event=p.activities[1].event;},
    p=>{p.activities[0].end=base.horizon+1;},
    p=>{p.alerts[0].id=p.alerts[1].id;},
    p=>{p.alerts[0].onTime=p.alerts[0].products+1;},
    p=>{p.alerts[0].last=base.horizon+1;}
  ]){
    assert.throws(()=>dynamic.open(change(base,b=>edit(b.plans[0]))));
    assert.throws(()=>model.accept(q,change(r,x=>edit(x.plan))));
  }
  for(const edit of [
    privateField,x=>privateField(x.request),x=>{x.plan.alerts.pop();},
    x=>{x.plan.choices=[base.plans[0].choices[0]];},x=>{x.plan.id='value';}
  ])assert.throws(()=>model.accept(q,change(r,edit)));
});

async function bridge(t,options){
  const server=createScopeServer(options);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>{
    server.close(resolve);
    server.closeAllConnections();
  }));
  const origin='http://127.0.0.1:'+server.address().port;
  return async (payload,headers={})=>{
    const post=payload!==undefined;
    const response=await fetch(origin+'/api/replay',{
      method:post?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(35000),
      headers:{Origin:origin,'Content-Type':'application/json',...headers},
      body:post?(typeof payload==='string'?payload:JSON.stringify(payload)):undefined
    });
    return {status:response.status,body:await response.json()};
  };
}

test('real loopback bridge isolates dynamic and fixed protocols and runs the demo after errors',async t=>{
  assert.deepEqual(parseAdapter(['--dynamic',...adapter]),adapter);
  const call=await bridge(t,{adapter,useDynamic:true});
  const fixed=await bridge(t,{adapter,useDynamic:false});
  const legacy='schedulescope.replay/v1';
  assert.deepEqual(await call(),{status:200,body:{enabled:true,protocol}});
  assert.deepEqual(await fixed(),{status:200,body:{enabled:true,protocol:legacy}});
  const model=dynamic.open(demo.baseline());
  const q=model.request('window',5,'local-5');
  const {option,event,...common}=q;
  assert.equal((await call({...common,step:1,protocol:legacy})).status,400);
  assert.equal((await fixed(q)).status,400);
  assert.equal((await call(q,{Origin:'http://127.0.0.1:1'})).status,403);
  assert.equal((await call(q,{'Content-Type':'text/plain'})).status,415);
  for(const malformed of [
    {...q,internal:'private-only'},{...q,event:0},{...q,option:-1},
    '{"bad"',JSON.stringify(q).replace('{','{"option":5,')
  ])assert.equal((await call(malformed)).status,400);
  const rejected=await call({...q,runId:'other'});
  assert.equal(rejected.status,502);
  assert.deepEqual(Object.keys(rejected.body),['message']);
  assert.doesNotMatch(rejected.body.message,/demo\.cjs|Error:|other|stdout|stderr/);
  for(const plan of model.scene.plans){
    for(const {option} of plan.choices){
      const request=model.request(plan.id,option,'local-'+plan.id+'-'+option);
      const {status,body}=await call(request);
      assert.equal(status,200);
      assert.deepEqual(model.accept(request,body),demo.replay(request).plan);
    }
  }
});

test('dynamic bridge rejects a mismatched echo or extra adapter output without forwarding diagnostics',async t=>{
  const source=String.raw`
    const q=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    const result=require(process.argv[1]).replay(q);
    console.error('private-only');
    if(q.requestId==='extra')result.plan.alerts[0].internal='private-only';
    else result.request.requestId='private-only';
    process.stdout.write(JSON.stringify(result));
  `;
  const call=await bridge(t,{adapter:[process.execPath,'-e',source,absoluteDemo],useDynamic:true});
  const model=dynamic.open(demo.baseline());
  for(const id of ['extra','mismatch']){
    const {status,body}=await call(model.request('window',2,id));
    assert.equal(status,502);
    assert.deepEqual(Object.keys(body),['message']);
    assert.doesNotMatch(body.message,/private-only/);
  }
});

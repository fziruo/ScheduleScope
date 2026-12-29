'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {spawnSync}=require('node:child_process');
const {runInNewContext}=require('node:vm');
const path=require.resolve('../adapters/dynamic/demo.cjs');
const {baseline,replay}=require(path);
const data=baseline();
const totals=p=>['score','onTime','products','visits'].map(k=>p.alerts.reduce((sum,a)=>sum+a[k],0));
function request(plan,{event,at,original,alternative,option}){
  return {protocol:'schedulescope.dynamic/v1',type:'request',runId:data.runId,planId:plan.id,
    event,at,original,alternative,option,requestId:'branch-'+option};
}

// Independently reconstruct each acquisition -> compute -> receipt chain
// using its task and device, with FIFO queues for repeated visits.
function checkPlan(plan){
  const resources=new Map(data.resources.map(r=>[r.id,r.group]));
  const free=new Map(),byTask=new Map();
  let previous=0;
  for(const [index,a] of plan.activities.entries()){
    assert.equal(a.event,index+1);
    assert.ok(a.start>=previous&&a.start<a.end&&a.end<=data.horizon);
    previous=a.start;
    assert.ok(data.types.some(t=>t.id===a.kind));
    for(const id of a.resources){
      assert.ok(resources.has(id)&&a.start>=(free.get(id)??0),'resource conflict on '+id);
      free.set(id,a.end);
    }
    if(!byTask.has(a.task))byTask.set(a.task,[]);
    byTask.get(a.task).push(a);
  }
  assert.deepEqual(plan.alerts.map(a=>a.id),data.plans[0].alerts.map(a=>a.id));
  for(const alert of plan.alerts){
    const pending=new Map(),computed=new Map(),delivery=[];
    let visits=0,products=0;
    for(const a of byTask.get(alert.id)||[]){
      if(a.kind==='single'||a.kind==='joint'){
        visits++;
        assert.ok(a.kind==='joint'?a.resources.length>1:a.resources.length===1);
        for(const device of a.resources){
          assert.equal(resources.get(device),'device');
          if(!pending.has(device))pending.set(device,[]);
          pending.get(device).push(a.end);
          products++;
        }
      }else if(a.kind==='cpu'){
        const device=a.resources[0].slice(4);
        assert.ok(pending.get(device)?.shift()<=a.start);
        if(!computed.has(device))computed.set(device,[]);
        computed.get(device).push(a.end);
      }else{
        assert.equal(resources.get(a.resources[1]),'ground');
        assert.ok(computed.get(a.resources[0])?.shift()<=a.start);
        delivery.push(a.end);
      }
    }
    assert.equal(alert.visits,visits);
    assert.equal(alert.products,products);
    assert.equal(delivery.length,products);
    assert.ok(alert.onTime>=0&&alert.onTime<=delivery.length);
    assert.equal(alert.first,delivery.at(0)??null);
    assert.equal(alert.last,delivery.at(-1)??null);
    assert.equal(alert.score>0,alert.onTime>0);
  }
}

test('wetland demo trades total value against timely receipts under two public policies',()=>{
  assert.equal(data.type,'baseline');
  const [window,value]=data.plans;
  assert.deepEqual(totals(window),[212,23,27,22]);
  assert.deepEqual(totals(value),[221,21,24,22]);
  for(const plan of data.plans){
    checkPlan(plan);
    assert.ok(plan.alerts.some(a=>a.products>a.onTime));
    assert.ok(plan.alerts.some(a=>a.visits>1));
  }
  const result=replay(request(window,window.choices[0]));
  assert.deepEqual(totals(result.plan),[241,24,26,23]);
  for(const [id,before,after] of [['SAND',1,0],['EGRET',0,1]]){
    assert.deepEqual([window,result.plan].map(p=>p.alerts.find(a=>a.id===id).visits),[before,after]);
  }
});

test('all choices rerun the schedule while fixing every prior assignment at the same instant',()=>{
  for(const plan of data.plans){
    assert.ok(plan.choices.length>1);
    for(const [index,c] of plan.choices.entries()){
      assert.equal(c.option,index+1);
      assert.ok(c.old.team.includes(c.sat)&&c.new.team.includes(c.sat));
      const q=request(plan,c),response=replay(q),trial=response.plan;
      assert.equal(response.protocol,data.protocol);
      assert.equal(response.type,'result');
      assert.deepEqual(response.request,q);
      assert.deepEqual([trial.id,trial.name,trial.choices],[plan.id,plan.name,[]]);
      const pos=plan.activities.findIndex(a=>a.event===c.event);
      assert.ok(pos>0);
      if(!index)assert.equal(plan.activities[pos-1].start,c.at);
      assert.deepEqual(trial.activities.slice(0,pos),plan.activities.slice(0,pos));
      for(const [p,site,slot] of [[plan,c.original,c.old],[trial,c.alternative,c.new]]){
        const a=p.activities[pos];
        assert.ok(a.start>=c.at);
        assert.deepEqual([a.event,a.task,a.start,a.resources,a.kind],[c.event,site,slot.start,slot.team,slot.kind]);
      }
      checkPlan(trial);
      assert.deepEqual(replay(q),response);
    }
  }
  assert.deepEqual(baseline(),data);
});

test('unknown, malformed or stale choices never run as approved alternatives',()=>{
  const p=data.plans[0],q=request(p,p.choices[0]);
  for(const patch of [{protocol:'v0'},{type:'baseline'},{runId:'other'},{planId:'absent'},
    {option:0},{option:1.25},{option:2},{at:1},{event:1},{original:'CLIFF'},
    {alternative:q.original},{requestId:''},{requestId:'bad\nid'},{internal:'secret'}])
    assert.throws(()=>replay({...q,...patch}));
  for(const field of Object.keys(q)){
    const bad={...q};delete bad[field];
    assert.throws(()=>replay(bad));
  }
});

test('standalone browser, CLI and CommonJS return identical JSON',()=>{
  const source=readFileSync(path,'utf8'),browser={};
  assert.doesNotMatch(source,/<\/script/i);
  runInNewContext(source,browser);
  const demo=browser.Scope.dynamicDemo;
  const q=request(data.plans[1],data.plans[1].choices[0]);
  for(const [command,input,expected] of [['baseline',undefined,data],['replay',JSON.stringify(q),replay(q)]]){
    const r=spawnSync(process.execPath,[path,command],{input,windowsHide:true,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    assert.equal(r.stderr,'');
    assert.deepEqual(JSON.parse(r.stdout),expected);
    assert.equal(JSON.stringify(demo[command](q)),JSON.stringify(expected));
  }
  const bad=spawnSync(process.execPath,[path,'replay'],{input:'{"secret":"PRIVATE"}',encoding:'utf8',windowsHide:true});
  assert.notEqual(bad.status,0);
  assert.equal(bad.stdout,'');
  assert.doesNotMatch(bad.stderr,/PRIVATE/);
});

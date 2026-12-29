'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {setImmediate:flush}=require('node:timers/promises');
const {protocol}=require('../src/exchange');
require('../src/fixture');
require('../src/connector');
const S=globalThis.Scope;
const {baseline,request,result}=S.adapterFixture;

function harness(t,local=false){
  const x={},downloads=[],calls=[];
  const ctx={state:{page:'lab'},save:body=>downloads.push(JSON.parse(body)),note(){}};
  const old=Object.getOwnPropertyDescriptor(globalThis,'location');
  Object.defineProperty(globalThis,'location',{configurable:true,value:new URL(local?'http://127.0.0.1:4173/':'file:///scope.html')});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'location',old);else delete globalThis.location;});
  t.mock.method(globalThis,'fetch',async (path,options)=>{
    calls.push({path,options});
    if(options.method!=='POST')return {json:async()=>({protocol,enabled:true})};
    const body=JSON.parse(options.body);
    return {ok:true,json:async()=>({...result,request:body})};
  });
  const bridge=S.connector(ctx,x,{render(){}});
  return {bridge,x,downloads,calls};
}

test('file mode exports exactly the displayed request and never contacts a service',async t=>{
  const {x,downloads,calls,bridge}=harness(t);
  bridge.open();
  bridge.action('export');
  assert.deepEqual(downloads,[x.pending]);
  assert.notEqual(x.pending.requestId,request.requestId);
  assert.throws(()=>bridge.receive(result),/另一项请求/);
  bridge.receive(request);bridge.receive(result);
  assert.equal(x.source,'文件回传');
  assert.equal(x.trial.report.earlier,7);
  bridge.stage(0,'J03');
  assert.equal(x.trial,null);
  assert.throws(()=>bridge.receive(result),/另一项请求/);
  await bridge.action('local');
  assert.deepEqual(calls,[]);
});

test('only the bundled example can load precomputed results via its shortcut',t=>{
  const {x,bridge}=harness(t);
  bridge.open();bridge.action('example');
  assert.equal(x.source,'示例预计算');
  assert.deepEqual(x.trial.request,request);
  bridge.open(baseline);bridge.action('example');
  assert.equal(x.trial,null);
  assert.equal(x.demo,false);
});

test('loopback sends no schedule or candidate list and discards late results',async t=>{
  const {x,calls,bridge}=harness(t,true);
  bridge.open(baseline);
  await flush();
  assert.equal(calls.length,1);
  assert.equal(calls[0].options.body,undefined);
  const expected=x.pending;
  const running=bridge.action('local');
  assert.equal(calls[1].path,'/api/replay');
  assert.deepEqual(JSON.parse(calls[1].options.body),expected);
  assert.equal(calls[1].options.redirect,'error');
  bridge.stage(0,'J03');
  await running;
  assert.equal(x.trial,null);
  assert.equal(x.pending.alternative,'J03');
  assert.equal(x.problem,'');
  bridge.stage(0,'J02');
  await bridge.action('local');
  assert.equal(x.source,'本机重排');
  assert.equal(x.trial.report.changed,8);
  assert.equal(x.busy,false);
});

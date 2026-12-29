'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {request}=require('node:http');
const {once}=require('node:events');
const {createScopeServer,parseAdapter}=require('../scripts/serve.cjs');
const protocol='schedulescope.replay/v1';
const input={protocol,type:'request',runId:'运行:1',planId:'P1',step:1,at:0,original:'A',alternative:'B',requestId:'r1'};

// In-memory one-shot process, exercised over actual loopback HTTP and stdio.
function mock(){
  let body='';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data',chunk=>{body+=chunk;});
  process.stdin.on('end',()=>{
    const request=JSON.parse(body);
    const privateValue='private_sentinel';
    console.error(privateValue);
    const out={protocol:request.protocol,type:'result',request:{...request,privateValue},privateValue,
      activities:[{task:request.alternative,kind:'run',start:0,end:1,resources:['R1'],privateValue}]};
    const send=()=>console.log(JSON.stringify(out));
    switch(request.requestId){
      case 'fail':process.exitCode=1;break;
      case 'bad':console.log(privateValue);break;
      case 'multiple':send();send();break;
      case 'large':process.stdout.write(' '.repeat(10*1024*1024));send();break;
      case 'unknown':out.protocol='unknown';send();break;
      case 'wrong':out.request.step++;send();break;
      case 'nested':out.activities[0].resources=[{privateValue}];send();break;
      case 'SOLVER_ERROR':case 'INVALID_REQUEST':Object.assign(out,{type:'error',code:request.requestId,message:privateValue});send();break;
      case 'infeasible':Object.assign(out,{type:'error',code:'INFEASIBLE',message:privateValue});send();break;
      case 'slow':setTimeout(send,200);break;
      case 'timeout':setTimeout(send,10000);break;
      default:send();
    }
  });
}
const adapter=[process.execPath,'-e',`(${mock.toString()})()`];

async function start(t,options){
  const server=createScopeServer(options);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const port=server.address().port;
  return ({method='POST',path='/api/replay',host=`127.0.0.1:${port}`,headers={},data=input,body,chunked=false}={})=>{
    const fields={host,...method==='POST'?{origin:`http://${host}`,'content-type':'application/json; charset=utf-8'}:{},...headers};
    for(const key in fields)if(fields[key]===null)delete fields[key];
    return new Promise((resolve,reject)=>{
      const req=request({method,path,hostname:'127.0.0.1',port,headers:fields,agent:false},res=>{
        let text='';
        res.setEncoding('utf8');
        res.on('data',chunk=>{text+=chunk;});
        res.on('end',()=>resolve({status:res.statusCode,text,headers:res.headers,port}));
        res.on('error',reject);
      });
      req.on('error',reject);
      const payload=method==='POST'?body??JSON.stringify(data):undefined;
      if(chunked){req.write(payload);req.end();}else req.end(payload);
    });
  };
}

test('bridge is off by default and keeps the static file allowlist',async t=>{
  assert.equal(parseAdapter([]),null);
  assert.throws(()=>parseAdapter(['--adapter']));
  assert.throws(()=>parseAdapter(['node','solver']));
  assert.deepEqual(parseAdapter(['--adapter',...adapter]),adapter);
  const run=await start(t);
  const info=await run({method:'GET'});
  assert.deepEqual(JSON.parse(info.text),{enabled:false,protocol});
  assert.equal(info.headers['access-control-allow-origin'],undefined);
  assert.equal((await run()).status,403);
  assert.equal((await run({method:'GET',path:'/'})).status,200);
  assert.equal((await run({method:'GET',path:'/scripts/bridge.cjs'})).status,404);
});

test('only matching loopback Host and Origin on the actual port are allowed',async t=>{
  const run=await start(t,{adapter});
  const {text,port}=await run({method:'GET'});
  assert.deepEqual(JSON.parse(text),{enabled:true,protocol});
  assert.equal((await run({host:`localhost:${port}`})).status,200);
  for(const options of [
    {host:`evil.example:${port}`},{host:'localhost:1'},{headers:{origin:null}},{headers:{origin:'null'}},
    {headers:{origin:`http://localhost:${port}`}},{headers:{origin:`https://127.0.0.1:${port}`}},
    {headers:{'sec-fetch-site':'cross-site'}},{method:'GET',headers:{origin:'http://evil.example'}}
  ]){
    const res=await run(options);
    assert.equal(res.status,403);
    assert.equal(res.headers['access-control-allow-origin'],undefined);
  }
  assert.equal((await run({method:'OPTIONS'})).status,405);
  assert.equal((await run({path:'/api/replay?command=bad'})).status,400);
});

test('only finite, strictly typed, bounded JSON from the request allowlist',async t=>{
  const run=await start(t,{adapter});
  for(const headers of [{'content-type':null},{'content-type':'text/plain'},{'content-type':'application/json;charset=utf-16'},{'content-encoding':'gzip'}]){
    assert.equal((await run({headers})).status,415);
  }
  for(const chunked of [false,true]){
    assert.equal((await run({body:' '.repeat(16385),chunked})).status,413);
  }
  for(const body of ['[]','null','{','{}',JSON.stringify(input).replace('{','{"at":1,'),Buffer.from([0xff])]){
    assert.equal((await run({body})).status,400);
  }
  for(const patch of [{command:'bad'},{args:[]},{url:'x'},{path:'x'},{type:'result'},{protocol:'v2'},
    {runId:' '},{original:[]},{alternative:'A\nB'},{planId:'x'.repeat(151)},{requestId:undefined},
    {step:16001},{at:1e11},{alternative:input.original},{step:0},{step:1.5},{step:'1'},{step:Number.MAX_SAFE_INTEGER+1},{at:-1},{at:null},{at:'0'}]){
    assert.equal((await run({data:{...input,...patch}})).status,400,JSON.stringify(patch));
  }
});

test('only allowlisted output fields survive; solver diagnostics stay private',async t=>{
  const run=await start(t,{adapter});
  const data={...input,alternative:'B "quoted": 项目 (2)'};
  const ok=await run({data});
  assert.equal(ok.status,200);
  assert.deepEqual(JSON.parse(ok.text),{protocol,type:'result',request:data,
    activities:[{task:data.alternative,kind:'run',start:0,end:1,resources:['R1']}]});
  const infeasible={...input,requestId:'infeasible'};
  const result=await run({data:infeasible});
  assert.equal(result.status,200);
  assert.doesNotMatch(result.text,/private_sentinel/);
  const error=JSON.parse(result.text);
  assert.deepEqual(error,{protocol,type:'error',request:infeasible,code:'INFEASIBLE',message:error.message});
  assert.equal(typeof error.message,'string');
  for(const code of ['SOLVER_ERROR','INVALID_REQUEST']){
    const result=await run({data:{...input,requestId:code}});
    assert.equal(result.status,200);
    assert.equal(JSON.parse(result.text).code,code);
    assert.doesNotMatch(result.text,/private_sentinel|不可行/);
  }
});

test('malformed, mismatched, oversized and failed outputs fail closed and release the slot',async t=>{
  const run=await start(t,{adapter});
  for(const requestId of ['bad','unknown','wrong','multiple','nested','fail','large']){
    const res=await run({data:{...input,requestId}});
    assert.equal(res.status,502,requestId);
    assert.doesNotMatch(res.text,/private_sentinel|node\.exe|stderr|\.cjs/);
  }
  assert.equal((await run()).status,200);
  const missing=await start(t,{adapter:['missing_private_sentinel_binary']});
  const failure=await missing();
  assert.equal(failure.status,502);
  assert.doesNotMatch(failure.text,/private_sentinel|ENOENT/);
});

test('only one subprocess runs at a time; hung processes are terminated',async t=>{
  const run=await start(t,{adapter});
  const runSlow=()=>run({data:{...input,requestId:'slow'}});
  const statuses=(await Promise.all([runSlow(),runSlow()])).map(r=>r.status);
  assert.deepEqual(statuses.sort(),[200,429]);
  const short=await start(t,{adapter,timeoutMs:100});
  const timeout=await short({data:{...input,requestId:'timeout'}});
  assert.equal(timeout.status,504);
  assert.doesNotMatch(timeout.text,/private_sentinel/);
});

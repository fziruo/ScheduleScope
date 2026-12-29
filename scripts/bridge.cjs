'use strict';
const {spawn}=require('node:child_process');

const dynamic=require('../src/dynamic');
const protocol='schedulescope.replay/v1';
const ids=['runId','planId','original','alternative','requestId'];
const fields=['protocol','type','step','at',...ids];
const maxBody=16*1024, maxOutput=10*1024*1024;
const publicErrors={
  INFEASIBLE:'调度器报告此改选不可行。',
  INVALID_REQUEST:'请求与调度器的基准不符，请检查基准版本、方案与备选项。',
  SOLVER_ERROR:'调度程序出错或返回的排程无效，请在调度方检查运行情况。'
};
const messages={
  400:'重排请求格式不正确。', 403:'此请求未获准使用本机适配器。', 405:'请求方法不支持。',
  408:'接收请求超时。', 413:'请求体过大。', 415:'请使用 UTF-8 编码的 JSON。',
  429:'适配器正在处理另一项请求。', 502:'适配器未能返回有效结果。', 504:'适配器运行超时。'
};

function sameOrigin(req){
  const port=req.socket.localPort, host=req.headers.host, origin=req.headers.origin;
  const count=name=>req.headersDistinct[name]?.length||0;
  if(count('host')!==1||count('origin')>1||count('sec-fetch-site')>1)return false;
  if(!['127.0.0.1','localhost'].some(h=>host===h+':'+port||(port===80&&host===h)))return false;
  // Browsers omit Origin on same-origin GETs, but must supply it for POST.
  if(origin!==undefined||req.method==='POST'){
    if(origin!=='http://'+host)return false;
  }
  const site=req.headers['sec-fetch-site'];
  return site===undefined||site==='same-origin'||(req.method==='GET'&&site==='none');
}

function validId(value){
  return typeof value==='string'&&value.length>0&&value.length<=300&&[...value].length<=150&&
    value.trim()===value&&!/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(value);
}

function decode(chunks){
  return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
}

function parseRequest(chunks,useDynamic){
  const text=decode(chunks), r=JSON.parse(text);
  if(useDynamic){
    dynamic.requestShape(r);
    if(text.replace(/"(?:[^"\\]|\\.)*"/g,'').split(':').length!==Object.keys(r).length+1)throw 400;
    return r;
  }
  if(!r||Object.keys(r).length!==fields.length||!fields.every(k=>Object.hasOwn(r,k))||
     r.protocol!==protocol||r.type!=='request'||!Number.isSafeInteger(r.step)||r.step<1||r.step>16000||
     !Number.isFinite(r.at)||r.at<0||r.at>1e10||r.original===r.alternative||!ids.every(k=>validId(r[k])))throw 400;
  // All allowed values are scalar. Count separators outside strings to catch
  // duplicate keys that JSON.parse would silently collapse.
  if(text.replace(/"(?:[^"\\]|\\.)*"/g,'').split(':').length!==fields.length+1)throw 400;
  return r;
}

function readRequest(req,useDynamic){
  return new Promise((resolve,reject)=>{
    let size=0;
    const chunks=[];
    const timer=setTimeout(()=>fail(408),5000);
    function fail(status){
      clearTimeout(timer);
      req.off('data',collect);
      req.off('end',finish);
      reject(status);
    }
    function collect(chunk){
      size+=chunk.length;
      if(size>maxBody)fail(413);
      else chunks.push(chunk);
    }
    function finish(){
      clearTimeout(timer);
      try{resolve(parseRequest(chunks,useDynamic));}catch{reject(400);}
    }
    req.once('error',()=>fail(400)).on('data',collect).once('end',finish);
  });
}

function projectResult(chunks,request){
  const reply=JSON.parse(decode(chunks));
  if(request.protocol===dynamic.protocol){
    dynamic.resultShape(reply);
    if(!Object.keys(request).every(k=>reply.request[k]===request[k]))throw 502;
    return reply;
  }
  if(reply?.protocol!==protocol||!reply.request||!fields.every(k=>reply.request[k]===request[k]))throw 502;
  // Never relay diagnostics, even when the solver puts them in an error message.
  if(reply.type==='error'&&typeof reply.code==='string'&&Object.hasOwn(publicErrors,reply.code)){
    return {protocol,type:'error',request,code:reply.code,message:publicErrors[reply.code]};
  }
  if(reply.type!=='result'||!Array.isArray(reply.activities))throw 502;
  const activities=reply.activities.map(({task,kind,start,end,resources})=>{
    if(!validId(task)||!validId(kind)||!Number.isFinite(start)||!Number.isFinite(end)||
       !Array.isArray(resources)||!resources.every(validId))throw 502;
    return {task,kind,start,end,resources};
  });
  return {protocol,type:'result',request,activities};
}

function invoke(adapter,request,timeoutMs,res){
  return new Promise((resolve,reject)=>{
    // Only the local CLI supplies executable and argv. All browser input goes
    // through a single JSON record on stdin, with no shell or substitutions.
    const child=spawn(adapter[0],adapter.slice(1),{
      shell:false,windowsHide:true,stdio:['pipe','pipe','ignore']
    });
    const chunks=[];
    let size=0, failure=0;
    const timeout=setTimeout(()=>stop(504),timeoutMs);
    function stop(status=502){
      if(failure)return;
      failure=status;
      child.stdin.destroy();
      child.stdout.destroy();
      child.kill('SIGKILL');
    }
    const abort=()=>stop();
    res.once('close',abort);
    child.once('error',abort);
    child.stdin.on('error',abort);
    child.stdout.on('error',abort);
    child.stdout.on('data',chunk=>{
      size+=chunk.length;
      if(size>maxOutput)stop();
      else chunks.push(chunk);
    });
    child.once('close',code=>{
      clearTimeout(timeout);
      res.off('close',abort);
      if(failure||code!==0)return reject(failure||502);
      try{resolve(projectResult(chunks,request));}catch{reject(502);}
    });
    child.stdin.end(JSON.stringify(request)+'\n');
  });
}

function replayBridge({adapter=null,useDynamic=false,timeoutMs=30000}={}){
  const command=adapter?.length?Object.freeze([...adapter]):null;
  let busy=false;
  return async function replay(req,res){
    function send(status,data){
      if(res.destroyed)return;
      if(!req.complete)res.setHeader('Connection','close');
      res.writeHead(status,{
        'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'
      });
      res.end(JSON.stringify(data||{message:messages[status]}));
    }
    if(!sameOrigin(req))return send(403);
    if(req.url!=='/api/replay')return send(400);
    if(req.method==='GET')return send(200,{enabled:!!command,protocol:useDynamic?dynamic.protocol:protocol});
    if(req.method!=='POST')return send(405);
    if(!command)return send(403);
    if(req.headersDistinct['content-type']?.length!==1||req.headers['content-encoding']!==undefined||
       !/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(req.headers['content-type']))return send(415);
    if(Number(req.headers['content-length'])>maxBody)return send(413);
    if(busy)return send(429);
    busy=true;
    try{
      const request=await readRequest(req,useDynamic);
      if(!res.destroyed)send(200,await invoke(command,request,timeoutMs,res));
    }catch(status){
      send(Number.isInteger(status)&&Object.hasOwn(messages,status)?status:502);
    }finally{
      busy=false;
    }
  };
}
module.exports={replayBridge,protocol};

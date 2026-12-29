'use strict';
// node adapters/node/demo.cjs astro baseline [out.json]
// node adapters/node/demo.cjs compute replay [request.json result.json]
const fs=require('node:fs');
const {open,protocol}=require('../../src/exchange');

const activity=({task,kind,start,end,resources})=>({task,kind,start,end,resources});
function publish(model){
  const {version,domain,title,unit,horizon,origin,types,resources,tasks}=model.d;
  const plans=Array.from(model.runs,([id,{rule,records}])=>{
    const choices=[];
    const activities=records.map(({chosen,candidates,activity:row},i)=>{
      // Sort public IDs independently of the private priority order.
      const alternatives=candidates.filter(c=>c.eligible&&c.task!==chosen).map(c=>c.task).sort();
      if(alternatives.length)choices.push({step:i+1,alternatives});
      return activity(row);
    });
    return {id,name:rule.name,activities,choices};
  });
  return {protocol,type:'baseline',runId:domain+'-v1',scene:{
    version,domain,title,unit,horizon,...(origin==null?{}:{origin}),
    types:types.map(({id,name})=>({id,name})),
    resources:resources.map(({id,name,icon})=>({id,name,icon})),
    tasks:tasks.map(({id,name,release,due,value})=>({id,name,release,due,...(value==null?{}:{value})})),
    plans
  }};
}

// Reject malformed envelopes without echoing any unapproved fields. Only a
// well-formed public request can be returned with an INVALID_REQUEST error.
function readRequest(file){
  const raw=fs.readFileSync(file??0);
  if(raw.length>16384)throw Error();
  const text=new TextDecoder('utf-8',{fatal:true}).decode(raw),q=JSON.parse(text);
  const id=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&[...s].length<=150&&
    !/[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(s);
  // The nine values are scalars. Count field separators outside strings to
  // catch duplicate keys that JSON.parse would otherwise silently overwrite.
  if(!q||Object.keys(q).length!==9||text.replace(/"(?:[^"\\]|\\.)*"/g,'').split(':').length!==10||
     q.protocol!==protocol||q.type!=='request'||!Number.isInteger(q.step)||q.step<1||q.step>16000||
     !Number.isFinite(q.at)||q.at<0||q.at>1e10||
     ![q.runId,q.planId,q.original,q.alternative,q.requestId].every(id))throw Error();
  return q;
}

function replay(model,exchange,request){
  let q;
  try{q=exchange.verify(request);}
  catch{return {protocol,type:'error',request,code:'INVALID_REQUEST',message:'请核对基准版本、方案和开放的改选项。'};}
  const {plan}=model.replay(q.planId,q.step-1,q.alternative);
  // Normalization can sort simultaneous starts by finish time. A serial task
  // starts at most once per instant, so the decision log restores exact order.
  const byStart=new Map(plan.activities.map(a=>[a.start+'|'+a.task,a]));
  const activities=plan.decision.events.map(e=>activity(byStart.get(e.at+'|'+e.chosen)));
  const result={protocol,type:'result',request:q,activities};
  exchange.accept(q,result);
  return result;
}

function main([domain,command,...files]){
  if(!['astro','compute'].includes(domain)||
     !(command==='baseline'&&files.length<=1||command==='replay'&&[0,2].includes(files.length))){
    console.error('Usage: node adapters/node/demo.cjs <astro|compute> baseline [out.json] | replay [request.json result.json]');
    return 2;
  }
  try{
    const request=command==='replay'?readRequest(files[0]):null;
    const model=globalThis.Scope.laboratory(domain);
    const baseline=publish(model),exchange=open(baseline);
    const response=request?replay(model,exchange,request):baseline;
    const body=JSON.stringify(response)+'\n';
    if(files.length)fs.writeFileSync(files.at(-1),body);
    else process.stdout.write(body);
    return 0;
  }catch{
    console.error('无法处理回放文件，请核对 JSON 格式、文件路径和适配器配置。');
    return 1;
  }
}
process.exitCode=main(process.argv.slice(2));

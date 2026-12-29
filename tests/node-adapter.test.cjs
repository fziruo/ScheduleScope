'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const fs=require('node:fs');
const exchange=require('../src/exchange');
const cli=join(__dirname,'..','adapters','node','demo.cjs');
const invoke=(args,input='')=>spawnSync(process.execPath,[cli,...args],{input,encoding:'utf8',windowsHide:true});
function run(args,input){
  const r=invoke(args,input);
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stderr,'');
  return r.stdout;
}

for(const [domain,step,original,alternative,at,count] of [
  ['astro',38,'SN-07','TDE-16',66,753],['compute',17,'SEG-04','SEG-07',81,1081]
]){
  test(domain+' Node CLI publishes all policies, preserves dispatch order and matches internal EDF replay',()=>{
    const model=globalThis.Scope.laboratory(domain);
    const text=run([domain,'baseline']),baseline=JSON.parse(text),lab=exchange.open(baseline);
    assert.equal(baseline.runId,domain+'-v1');
    assert.deepEqual([...lab.runs.keys()],[...model.runs.keys()]);
    assert.doesNotMatch(text,/"(decision|formula|rule|candidates|rank|score|metric|eligible|blocked|options|traceOnly|color)":/);
    let total=0;
    for(const p of baseline.scene.plans){
      const {records}=model.runs.get(p.id);
      assert.deepEqual(p.activities,records.map(r=>r.activity));
      assert.deepEqual(p.choices,records.flatMap(({chosen,candidates},i)=>{
        const alternatives=candidates.filter(c=>c.eligible&&c.task!==chosen).map(c=>c.task).sort();
        return alternatives.length?[{step:i+1,alternatives}]:[];
      }));
      total+=lab.runs.get(p.id).choices.length;
    }
    assert.equal(total,count);
    const q=lab.request('edf',step-1,alternative,'example:01');
    assert.deepEqual([q.step,q.at,q.original],[step,at,original]);
    const result=JSON.parse(run([domain,'replay'],JSON.stringify(q)));
    assert.deepEqual(result.request,q);
    const trial=lab.accept(q,result),expected=model.replay('edf',step-1,alternative);
    assert.deepEqual(trial.report,expected.report);
    assert.deepEqual(trial.raw.activities,expected.raw.activities);
    assert.deepEqual(result.activities.map(a=>[a.start,a.task]),
      expected.plan.decision.events.map(e=>[e.at,e.chosen]));
  });
}

test('file mode accepts UTF-8 BOM and freezes the earlier dispatch at the same time',()=>{
  const dir=fs.mkdtempSync(join(tmpdir(),'scope-node-'));
  const base=join(dir,'baseline.json'),input=join(dir,'request.json'),out=join(dir,'result.json');
  const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
  try{
    assert.equal(run(['astro','baseline',base]),'');
    const baseline=read(base),lab=exchange.open(baseline);
    const q=lab.request('fifo',19,'AGN-05','same-time');
    const before=baseline.scene.plans.find(p=>p.id==='fifo').activities;
    assert.equal(before[q.step-2].start,q.at);
    fs.writeFileSync(input,'\uFEFF'+JSON.stringify(q));
    assert.equal(run(['astro','replay',input,out]),'');
    const result=read(out);
    assert.deepEqual(result.activities.slice(0,q.step-1),before.slice(0,q.step-1));
    assert.equal(lab.accept(q,result).task,q.alternative);
  }finally{
    for(const file of [base,input,out])if(fs.existsSync(file))fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
});

test('reject stale requests and malformed inputs without disclosing private fields',()=>{
  const q={protocol:exchange.protocol,type:'request',runId:'astro-v1',planId:'edf',
    step:38,at:66,original:'SN-07',alternative:'TDE-16',requestId:'check'};
  const args=['astro','replay'];
  for(const patch of [{runId:'stale'},{alternative:'SN-12'},{at:67}]){
    const bad={...q,...patch};
    const response=JSON.parse(run(args,JSON.stringify(bad)));
    assert.deepEqual(response.request,bad);
    assert.equal(response.type,'error');
    assert.equal(response.code,'INVALID_REQUEST');
    assert.ok(!Object.hasOwn(response,'activities'));
  }
  for(const input of ['{',JSON.stringify({...q,secret:'PRIVATE'}),JSON.stringify({...q,step:true}),
    '{"requestId":"PRIVATE",'+JSON.stringify(q).slice(1)]){
    const r=invoke(args,input);
    assert.equal(r.status,1);
    assert.equal(r.stdout,'');
    assert.doesNotMatch(r.stderr,/PRIVATE|secret|demo\.cjs/);
  }
  assert.equal(invoke(['astro','replay','missing-output']).status,2);
  assert.equal(invoke(['unknown','baseline']).status,2);
});

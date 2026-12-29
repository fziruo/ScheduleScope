'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {mkdtempSync,readFileSync,writeFileSync,unlinkSync,rmdirSync,existsSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const exchange=require('../src/exchange');
const S=globalThis.Scope;
const cwd=join(__dirname,'..','adapters','python');
const candidates=process.env.PYTHON?[process.env.PYTHON]:['python','python3'];
const python=candidates.find(exec=>spawnSync(exec,['-B','-c',
  'import sys;sys.exit(sys.version_info<(3,9))'],{windowsHide:true}).status===0);
const check=(name,body)=>test(name,{skip:python?false:'Set PYTHON to a Python 3.9+ executable'},body);
function run(args,input=''){
  const r=spawnSync(python,['-B',...args],{cwd,encoding:'utf8',windowsHide:true,input});
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stderr,'');
  return r.stdout;
}
const protocol='schedulescope.replay/v1';
const req={protocol,type:'request',runId:'line-01-v1',planId:'fifo',step:1,at:0,
  original:'J01',alternative:'J02',requestId:'sample-01'};
const activityKeys=['end','kind','resources','start','task'];
const finish=rows=>Object.fromEntries(rows.map(a=>[a.task,a.end]));
const work=rows=>rows.map(a=>[a.task,a.kind,a.end-a.start]).sort(([a],[b])=>a.localeCompare(b));
const fields=(row,keys)=>assert.deepEqual(Object.keys(row).sort(),[...keys].sort());

check('Python adapter publishes an importable two-policy baseline and a complete replay on stdout',()=>{
  const base=JSON.parse(run(['demo.py','baseline']));
  fields(base,['protocol','type','runId','scene']);
  assert.equal(base.protocol,protocol);
  assert.equal(base.type,'baseline');
  assert.equal(base.runId,req.runId);
  assert.deepEqual(base,require('../examples/adapter/baseline.json'));
  const scene=S.normalize(base.scene);
  assert.equal(scene.domain,'generic');
  assert.equal(scene.tasks.length,8);
  assert.deepEqual(scene.plans.map(p=>p.id),['fifo','edd']);
  const result=JSON.parse(run(['demo.py','replay'],JSON.stringify(req)));
  fields(result,['protocol','type','request','activities']);
  assert.equal(result.type,'result');
  assert.equal(result.protocol,protocol);
  assert.deepEqual(result.request,req);
  assert.deepEqual(result.activities,require('../examples/adapter/result.json').activities);
  const original=base.scene.plans[0].activities;
  assert.equal(result.activities[0].task,'J02');
  assert.deepEqual(work(original),work(result.activities));
  const before=finish(original),after=finish(result.activities);
  assert.deepEqual([before.J02,after.J02,before.J01,after.J01,before.J03,after.J03],[26,16,21,25,29,21]);
});

check('file exchange preserves earlier work including starts at the intervention time',()=>{
  const dir=mkdtempSync(join(tmpdir(),'scope-python-'));
  const baseline=join(dir,'base.json'),input=join(dir,'request.json'),output=join(dir,'result.json');
  try{
    assert.equal(run(['demo.py','baseline',baseline]),'');
    const plan=JSON.parse(readFileSync(baseline,'utf8')).scene.plans.find(p=>p.id==='edd');
    const {step,alternatives}=plan.choices.find(c=>c.step>1&&
      plan.activities[c.step-2].start===plan.activities[c.step-1].start);
    const original=plan.activities[step-1];
    const request={...req,step,planId:plan.id,at:original.start,original:original.task,alternative:alternatives[0]};
    writeFileSync(input,'\uFEFF'+JSON.stringify(request));
    assert.equal(run(['demo.py','replay',input,output]),'');
    const result=JSON.parse(readFileSync(output,'utf8'));
    assert.deepEqual(result.request,request);
    assert.deepEqual(result.activities.slice(0,step-1),plan.activities.slice(0,step-1));
    assert.equal(result.activities[step-1].task,request.alternative);
    assert.equal(result.activities[step-1].start,request.at);
  }finally{
    for(const file of [baseline,input,output])if(existsSync(file))unlinkSync(file);
    rmdirSync(dir);
  }
});

check('all advertised interventions retain resource exclusivity, serial stages, work and exact prefix',()=>{
  // One interpreter for the full sweep keeps the test cheap on Windows.
  const [base,results]=JSON.parse(run(['-c',String.raw`
import json, demo, scope_adapter as sdk
base = sdk.baseline(demo.RUN_ID, demo.make_scene())
results = []
for p in base["scene"]["plans"]:
    for c in p["choices"]:
        a = p["activities"][c["step"]-1]
        for alternative in c["alternatives"]:
            req = dict(protocol=sdk.PROTOCOL, type="request", runId=demo.RUN_ID,
                       planId=p["id"], step=c["step"], at=a["start"], original=a["task"],
                       alternative=alternative, requestId=str(len(results)))
            results.append(sdk.replay(base, req, demo.reschedule))
print(json.dumps([base,results]))
`]));
  assert.equal(results.length,44);
  const lab=exchange.open(base);
  for(const r of results){
    assert.equal(r.type,'result');
    const q=r.request,i=q.step-1,after=r.activities;
    const before=base.scene.plans.find(p=>p.id===q.planId).activities;
    assert.deepEqual(after.slice(0,i),before.slice(0,i));
    assert.equal(after[i].task,q.alternative);
    assert.equal(after[i].start,q.at);
    assert.deepEqual(work(before),work(after));
    for(const [j,a] of after.entries()){
      fields(a,activityKeys);
      if(j)assert.ok(a.start>=after[j-1].start);
    }
    const request=lab.request(q.planId,i,q.alternative,q.requestId);
    const {plan}=lab.accept(request,r);
    assert.equal(plan.conflicts.size,0);
    for(const job of plan.entries)
      assert.ok(job.steps.every((a,k,steps)=>!k||steps[k-1].end<=a.start));
  }
});

check('invalid input, private logs, extra fields and failed solvers stay outside public JSON',()=>{
  const malformed=run(['demo.py','replay'],JSON.stringify({...req,secret:'PRIVATE'}));
  assert.doesNotMatch(malformed,/PRIVATE|secret|Traceback/);
  assert.deepEqual(JSON.parse(malformed).request,{});
  assert.equal(JSON.parse(malformed).code,'INVALID_REQUEST');
  const raw=run(['-c',String.raw`
import sys, json, demo, scope_adapter as sdk
q = json.load(sys.stdin)
scene = demo.make_scene()
p = scene["plans"][0]
for row in (scene, p, scene["tasks"][0], scene["types"][0], scene["resources"][0],
            p["choices"][0], p["activities"][0]):
    row["secret"] = "PRIVATE"
base = sdk.baseline(demo.RUN_ID, scene)
def solver(request):
    print("PRIVATE")
    print("PRIVATE", file=sys.stderr)
    actions = demo.reschedule(request)
    actions[0]["secret"] = "PRIVATE"
    request["requestId"] = "PRIVATE"
    return actions
def fail(request):
    raise RuntimeError("PRIVATE")
def blocked(request):
    raise sdk.Infeasible("PRIVATE")
def mutate(request):
    actions = demo.reschedule(request)
    actions[-1]["end"] += 1
    return actions
invalid = [sdk.replay(base, dict(q, **override), blocked) for override in
       ({"runId":"unknown"}, {"planId":"missing"}, {"at":1}, {"original":"J08"},
        {"alternative":"J08"}, {"step":True}, {"step":0}, {"step":1.5}, {"step":25})]
failed = [sdk.replay(base, q, f) for f in (fail, mutate, lambda _: p["activities"], lambda _: [])]
print(json.dumps([base, sdk.replay(base, q, solver), invalid, failed, sdk.replay(base, q, blocked)]))
`],JSON.stringify(req));
  assert.doesNotMatch(raw,/PRIVATE|secret|Traceback/);
  const [,good,invalid,failed,blocked]=JSON.parse(raw);
  assert.equal(good.type,'result');
  assert.deepEqual(good.request,req);
  for(const err of [...invalid,...failed,blocked]){
    fields(err,['protocol','type','request','code','message']);
    assert.equal(err.type,'error');
  }
  for(const err of invalid)assert.equal(err.code,'INVALID_REQUEST');
  assert.deepEqual(invalid[0].request,{...req,runId:'unknown'});
  for(const err of failed){
    assert.equal(err.code,'SOLVER_ERROR');
    assert.deepEqual(err.request,req);
  }
  assert.equal(blocked.code,'INFEASIBLE');
  assert.deepEqual(blocked.request,req);
});

check('CLI separates stale requests, baseline failures and explicit infeasibility',()=>{
  const stale={...req,runId:'old-run'};
  const invalid=JSON.parse(run(['demo.py','replay'],JSON.stringify(stale)));
  assert.equal(invalid.code,'INVALID_REQUEST');
  assert.deepEqual(invalid.request,stale);
  for(const [where,code] of [['baseline','SOLVER_ERROR'],['replay','INFEASIBLE']]){
    const raw=run(['-c',String.raw`
import demo, scope_adapter as sdk, sys
def fail(*args):
    print("PRIVATE")
    raise sdk.Infeasible("PRIVATE")
scene, solver = (fail, demo.reschedule) if sys.argv[1] == "baseline" else (demo.make_scene, fail)
raise SystemExit(sdk.serve(demo.RUN_ID, scene, solver, ["replay"]))
`,where],JSON.stringify(req));
    assert.doesNotMatch(raw,/PRIVATE|Traceback/);
    const err=JSON.parse(raw);
    assert.equal(err.code,code);
    assert.deepEqual(err.request,req);
  }
});

check('scene projection retains clock data and counts Unicode code points without invalid controls',()=>{
  const [astro,compute,defaultDomain,rejected]=JSON.parse(run(['-c',String.raw`
import demo, scope_adapter as sdk, json
scene = demo.make_scene()
scene.pop("domain")
default = sdk.baseline("run", scene)["scene"]
star = "\U0001f31f"
scene["title"] = star * 150
choice = scene["plans"][0]["choices"][0]
choice["note"] = star * 300
astro = sdk.baseline("run", dict(scene, domain="astro", origin=1080))
compute = sdk.baseline("run", dict(scene, domain="compute", unit="ms"))
def rejected(s):
    try:
        sdk.baseline("run", s)
    except ValueError:
        return True
    return False
invalid = [rejected(dict(scene, title=x)) for x in
           (star * 151, "\ud800", "\udfff", "bad\x7ftext", "bad\x85text", "bad\ntext")]
invalid.extend(rejected(dict(scene, **kw)) for kw in
               ({"domain":"unknown"}, {"origin":-1}, {"origin":False},
                {"unit":"s","origin":0}, {"unit":"ms","origin":120}))
choice["note"] += star
invalid.append(rejected(scene))
print(json.dumps([astro["scene"],compute["scene"],default["domain"],invalid]))
`]));
  assert.equal(defaultDomain,'generic');
  assert.equal(astro.domain,'astro');
  assert.equal(astro.origin,1080);
  assert.equal(astro.title,'🌟'.repeat(150));
  assert.equal(astro.plans[0].choices[0].note,'🌟'.repeat(300));
  assert.equal(exchange.open({protocol,type:'baseline',runId:'run',scene:astro}).d.origin,1080);
  assert.equal(compute.domain,'compute');
  assert.equal(compute.unit,'ms');
  assert.ok(!Object.hasOwn(compute,'origin'));
  assert.ok(rejected.every(Boolean));
});

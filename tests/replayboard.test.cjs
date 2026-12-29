'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../src/engine');
require('../src/examples');
require('../src/replayboard');
const S=globalThis.Scope;
function demo(id){
  const d=S.example(id);
  return {d,plan:S.analyze(d,d.plans[1]),trial:S.analyze(d,d.plans[0])};
}
const draw=opts=>S.replayBoard(opts);
const groups=s=>[...s.matchAll(/<g class="(rb-activity[^"]*)" (data-step|data-track)="([^"]+)"[^>]+><title>([^<]+)<\/title>/g)]
  .map(([,cls,attr,value,title])=>({cls,attr,value,title}));
const placements=p=>p.activities.reduce((n,a)=>n+a.resources.length,0);

test('dispatch hits preserve event order at simultaneous starts and across resources',()=>{
  for(const id of ['astro','compute']){
    const {d,plan}=demo(id);
    const svg=draw({d,plan,index:0});
    const {events}=plan.decision,items=groups(svg);
    assert.equal(items.length,placements(plan));
    assert.equal(items.length,svg.match(/data-step="/g).length);
    assert.equal(new Set(items.map(t=>t.value)).size,events.length);
    assert.ok(events.some((e,i)=>i&&e.at===events[i-1].at));
    assert.ok(events.some((e,i)=>e.chosen!==plan.activities[i].task));
    events.forEach((e,i)=>{
      const actual=plan.activities.find(a=>a.start===e.at&&a.task===e.chosen);
      const hits=items.filter(t=>t.value===String(i));
      assert.equal(hits.length,actual.resources.length);
      assert.ok(hits.every(t=>t.title.includes(e.chosen)&&t.attr==='data-step'));
    });
    assert.match(svg,/viewBox="0 0 780 236"/);
    for(const r of d.resources)assert.ok(svg.includes('>'+r.id+'</text>'));
    for(const color of S.replayColors)assert.ok(svg.includes(color));
    assert.doesNotMatch(svg,/NaN|undefined|Infinity/);
  }
});
test('joint reservations highlight each occupied lane and leave downstream focus independent',()=>{
  const {d,plan}=demo('astro');
  const a=plan.activities.find(e=>e.resources.length>1);
  const index=plan.decision.events.findIndex(e=>e.at===a.start&&e.chosen===a.task);
  const focus=d.tasks.find(t=>t.id!==a.task).id;
  const items=groups(draw({d,plan,index,focus}));
  assert.equal(items.filter(t=>t.cls.includes('is-selected')).length,a.resources.length);
  assert.ok(items.filter(t=>t.cls.includes('is-selected')).every(t=>t.value===String(index)));
  assert.ok(items.some(t=>t.cls.includes('is-focus')&&t.title.includes(focus)));
  assert.ok(items.every(t=>!t.cls.includes('is-focus')||!t.cls.includes('is-selected')));
});
test('both, trial and fallback modes retain the appropriate actions and changes',()=>{
  const {d,plan,trial}=demo('compute');
  const both=draw({d,plan,trial,index:0,mode:'both'}),items=groups(both);
  assert.match(both,/viewBox="0 0 780 364"/);
  assert.equal(items.filter(t=>t.attr==='data-step').length,placements(plan));
  assert.equal(items.filter(t=>t.attr==='data-track').length,placements(trial));
  assert.ok(items.some(t=>t.cls.includes('is-changed')));
  assert.ok(items.some(t=>!t.cls.includes('is-changed')));
  const alt=groups(draw({d,plan,trial,index:0,mode:'trial'}));
  assert.ok(alt.every(t=>t.attr==='data-track'&&t.title.includes(t.value)));
  assert.ok(alt.some(t=>t.cls.includes('is-selected')));
  const same=groups(draw({d,plan,trial:plan,index:0,mode:'both'}));
  assert.equal(same.filter(t=>t.attr==='data-track').length,placements(plan));
  assert.ok(same.every(t=>!t.cls.includes('is-changed')));
  assert.equal(draw({d,plan,mode:'trial',trial:null}),draw({d,plan}));
  assert.equal(draw({d,plan,mode:'both',trial:null}),draw({d,plan}));
});
test('resource permutations do not create artificial changes, shifts do',()=>{
  const {d,plan}=demo('astro');
  const raw=structuredClone(d.plans[1]);
  const a=raw.activities.find(a=>a.resources.length>1);
  a.resources.reverse();
  const svg=()=>draw({d,plan,trial:S.analyze(d,raw),mode:'both'});
  assert.doesNotMatch(svg(),/is-changed/);
  a.end+=.1;
  assert.equal(groups(svg()).filter(t=>t.cls.includes('is-changed')).length,a.resources.length*2);
});
test('escapes task, stage and clock labels without inline event handlers',()=>{
  const {d,plan}=demo('astro');
  d.types[0].name='</title><script>alert()</script>';
  const raw=structuredClone(d.plans[0]);
  raw.activities[0].task=d.tasks[0].id='"><img src=x>';
  // Rename the entire task consistently for the trial lookup.
  for(const a of raw.activities)if(!d.tasks.some(t=>t.id===a.task))a.task=d.tasks[0].id;
  const svg=draw({d,plan,trial:S.analyze(d,raw),mode:'both',time:()=>'<bad>'});
  assert.match(svg,/&lt;bad&gt;/);assert.match(svg,/&lt;script&gt;/);assert.match(svg,/&lt;img/);
  assert.doesNotMatch(svg,/<script|<bad|<img|onclick=/);
});

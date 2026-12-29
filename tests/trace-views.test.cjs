'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
require('../src/timelineview.js');
require('../src/effectview.js');
const {timelineView,effectView}=globalThis.Scope;

function example(){
  const scene={unit:'ms',horizon:87.5,resources:[
    {id:'a',name:'印刷机',group:'device'},{id:'b',name:'装订机',group:'device'},
    {id:'c',name:'校验服务',group:'cpu'},{id:'d',name:'出库口',group:'ground'}
  ],types:[{id:'print',name:'印刷'},{id:'check',name:'校验'},{id:'pack',name:'装箱'}]};
  const early={task:'订单_A',kind:'print',resources:['a'],start:2,end:7,event:8};
  const shared={task:'订单_B',kind:'pack',resources:['a','b'],start:22,end:39,event:19};
  const load={task:'订单_B',kind:'check',resources:['c'],start:44,end:65};
  const decision={event:8,at:1.5,original:'订单_A',alternative:'订单_C',
    old:{team:['a'],kind:'print',start:2},new:{team:['a'],kind:'print',start:2}};
  const detail=(id,score)=>({id,score,onTime:1,products:1,visits:1,first:12,last:12});
  const base={id:'old',name:'甲',choices:[decision],activities:[shared,early,load],
    alerts:[detail('订单_A',9),detail('订单_B',1)]};
  const trial={id:'new',name:'乙',activities:[{...early,task:'订单_C'},{...shared,resources:['b','a']},{...load,end:67}],
    alerts:[detail('订单_B',1),detail('订单_C',5)]};
  return {scene,decision,base,trial,focus:'订单_A'};
}

test('timeline follows scene groups, units and horizon; only baseline choices are actionable',()=>{
  const ctx=example(),before=JSON.stringify(ctx);
  const html=timelineView(ctx);
  assert.match(html,/时间 \/ ms/);
  assert.match(html,/>87\.5<\/text>/);
  assert.match(html,/决策 · 1\.5 ms/);
  assert.match(html,/印刷机/);
  assert.match(html,/装订机/);
  assert.doesNotMatch(html,/校验服务/);
  assert.equal(html.match(/data-event="8"/g).length,1);
  assert.doesNotMatch(html,/data-event="19"/);
  assert.match(html,/data-focus="订单_B"/);
  assert.match(html,/data-focus="订单_C"/);
  assert.equal(JSON.stringify(ctx),before);
});

test('filter compares complete activities independently of resource order',()=>{
  const ctx=example();
  const device=timelineView({...ctx,filter:'changed'});
  assert.match(device,/受影响 1/);
  assert.doesNotMatch(device,/>装订机<\/text>/);
  const cpu=timelineView({...ctx,mode:'cpu',filter:'changed'});
  assert.match(cpu,/校验服务/);
  assert.match(cpu,/44–67 ms/);
  assert.doesNotMatch(cpu,/data-event=/);
  assert.match(timelineView({...ctx,mode:'ground',filter:'changed'}),/没有发生变化的资源/);
  ctx.scene.resources.pop();
  assert.doesNotMatch(timelineView(ctx),/data-mode="ground"/);
});

test('time and track geometry handle parallel input, dense resource sets and short horizons',()=>{
  const {scene,base}=example();
  scene.horizon=.007;
  scene.unit='s';
  for(let i=0;i<80;i++)scene.resources.push({id:`line-${i}`,group:'device',name:`流水线 ${i}`});
  base.activities=['A','B'].map(task=>({task,kind:'print',resources:['a'],start:.0001,end:.003}));
  const html=timelineView({scene,base});
  assert.match(html,/>0\.007<\/text>/);
  assert.match(html,/流水线 79/);
  assert.doesNotMatch(html,/NaN|Infinity|height="-|data-filter=/);
  const tracks=[...html.matchAll(/data-focus="[AB]" x="[^"]+" y="([^"]+)"/g)];
  assert.equal(tracks.length,2);
  assert.notEqual(tracks[0][1],tracks[1][1]);
});

test('effect ranks task deltas, keeps IDs intact and identifies the first occupied interval that differs',()=>{
  const ctx=example(),before=JSON.stringify(ctx);
  const html=effectView({...ctx,focus:'订单_B'});
  assert.match(html,/共 3 个任务发生变化/);
  assert.match(html,/订单_B/);
  assert.match(html,/执行次数/);
  assert.match(html,/<b>65 ms<\/b> · 校验服务/);
  assert.match(html,/−9/);
  assert.match(html,/\+5/);
  assert.ok(html.indexOf('data-focus="订单_A"')<html.indexOf('data-focus="订单_C"'));
  assert.match(effectView({...ctx,metric:'products'}),/data-metric="products" aria-pressed="true"/);
  assert.match(effectView({...ctx,metric:'onTime'}),/data-metric="onTime" aria-pressed="true"/);
  assert.equal(JSON.stringify(ctx),before);
});

function localTicks(html){
  const axis=html.match(/class="ss-ef-axis">(.+?)<\/div>/)[1];
  return [...axis.matchAll(/<span>([^<]+)<\/span>/g)].map(m=>Number(m[1]));
}

test('EGRET replay uses whole-minute ticks aligned with the actual observation and delivery',()=>{
  const scene=require('../examples/dynamic/baseline.json');
  const {request,plan:trial}=require('../examples/dynamic/result.json');
  const base=scene.plans.find(p=>p.id===request.planId);
  const html=effectView({scene,base,trial,decision:request,focus:'EGRET'});
  assert.deepEqual(localTicks(html),[0,3,6,9,12]);
  assert.match(html,/left:0%;top:7px;width:50%" title="单机采集 · 0–6 min/);
  assert.match(html,/left:0%" title="改选时刻 0 min"/);
  assert.match(html,/交付 11 min/);
});

test('local ticks stay within the horizon and preserve fractional times at large offsets',()=>{
  const {scene,base,focus}=example();
  const activity=base.activities[1];
  base.activities=[activity];
  scene.horizon=11.25;
  Object.assign(activity,{start:0,end:scene.horizon});
  assert.deepEqual(localTicks(effectView({scene,base,focus})),[0,2.8125,5.625,8.4375,11.25]);

  scene.horizon=1000000.001;
  Object.assign(activity,{start:1000000.0002,end:scene.horizon});
  Object.assign(base.alerts[0],{first:1000000.0007,last:scene.horizon});
  const html=effectView({scene,base,focus,decision:{at:1000000.00058}});
  const ticks=localTicks(html);
  assert.ok(ticks[0]<=activity.start);
  assert.equal(ticks[4],scene.horizon);
  assert.ok(ticks.every((t,i)=>i===0||t>ticks[i-1]));
  assert.match(html,/1000000\.0002–1000000\.001/);
  assert.match(html,/首次交付 1000000\.0007 · 末次交付 1000000\.001 ms/);
  const marker=html.match(/left:([\d.]+)%" title="改选时刻 1000000\.00058 ms"/);
  assert.ok(Math.abs(Number(marker[1])-50)<.001);
});

test('baseline-only view, empty inputs and equal plans do not manufacture differences',()=>{
  const ctx=example();
  const single=effectView({...ctx,trial:null});
  assert.match(single,/订单_A/);
  assert.doesNotMatch(single,/仅基准|仅改选|首个可见占用差异/);
  assert.match(effectView({...ctx,trial:ctx.base}),/共 0 个任务发生变化/);
  const empty={activities:[],alerts:[],choices:[]};
  assert.match(effectView({...ctx,base:empty,trial:empty}),/共 0 个任务发生变化/);
  assert.doesNotMatch(timelineView({...ctx,base:empty,trial:null}),/data-event=/);
});

test('scene text and task IDs cannot introduce markup or event attributes',()=>{
  const ctx=example(),value='"><img src=x onerror="bad">';
  ctx.scene.resources[0].name=value;
  ctx.scene.types[0]={name:value,id:value};
  ctx.base.activities[1]={...ctx.base.activities[1],task:value,kind:value,event:99};
  ctx.base.alerts[0].id=ctx.focus=value;
  for(const render of [timelineView,effectView]){
    const html=render(ctx);
    assert.match(html,/&lt;img/);
    assert.doesNotMatch(html,/<img|onerror="bad"|NaN|undefined|Infinity/);
  }
});

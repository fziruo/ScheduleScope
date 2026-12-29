// Synthetic wetland survey. Every minute the aircraft may start a new
// exposure or transmit one product. Its onboard processor runs independently.
(function(){
  'use strict';
  const protocol='schedulescope.dynamic/v1',runId='wetlands-v2',horizon=88;
  const fleet=[
    {id:'VIS',name:'可见光航机',compute:3,send:2},
    {id:'IR',name:'热红外航机',compute:2,send:3},
    {id:'SAR',name:'雷达航机',compute:3,send:3}
  ];
  const types={single:'单机采集',joint:'联合采集',cpu:'机上处理',dl:'地面接收'};
  // Window bounds, exposure length, visit limit, minimum gap after a visit,
  // value per timely product, delivery allowance after exposure, aircraft.
  const request=(id,open,close,length,limit,gap,value,ttl,...team)=>
    ({id,open,close,length,limit,gap,value,ttl,team,kind:team.length===1?'single':'joint'});
  const sites=[
    request('CLIFF',  0, 4,3,1,0,24,23,'SAR'),
    request('SAND',   0, 5,4,1,0, 5,28,'VIS','IR'),
    request('EGRET',  0, 7,6,1,0,22,28,'VIS'),
    request('TIDE',   1,25,4,2,5, 7,22,'IR'),
    request('REEF',   3,22,5,1,0,13,26,'VIS','SAR'),
    request('FOG',    3,21,5,1,0,11,10,'IR'),
    request('DELTA',  6,34,3,2,7,10,25,'VIS'),
    request('BRINE',  7,24,4,1,0, 9,10,'VIS'),
    request('MARSH',  8,32,4,2,5, 9,27,'IR','SAR'),
    request('GULL',  11,39,3,2,8, 8,21,'SAR'),
    request('KELP',  12,41,5,1,0,11,10,'SAR'),
    request('REED',  15,44,4,2,6, 6,29,'IR'),
    request('OYSTER',19,43,6,1,0,11,24,'VIS','IR'),
    request('PLUME', 23,47,5,2,5, 7,31,'SAR'),
    request('POOL',  28,51,4,2,4,12,23,'VIS'),
    request('POND',  29,53,3,1,0,11,11,'IR'),
    request('ESTUARY',34,55,5,1,0,9,27,'VIS','IR','SAR'),
    request('DUNE',  37,58,4,2,6, 5,25,'VIS','IR'),
    request('INLET', 42,60,4,2,3, 6,24,'SAR'),
    request('ISLET', 46,62,3,2,3,11,26,'IR')
  ];
  const policies=[
    {id:'window',name:'窗口先关闭',rank:s=>s.close},
    {id:'value',name:'单次价值优先',rank:s=>-s.value*s.team.length}
  ];
  const optionFields=(site,start)=>({start,kind:site.kind,team:site.team.slice()});

  function simulate(policy,force){
    const free=new Map(),ready=new Map(),jobs=[],activities=[],choices=[];
    const alerts=sites.map(({id})=>({id,score:0,onTime:0,products:0,visits:0,first:null,last:null}));
    const stats=new Map(alerts.map(a=>[a.id,a]));
    const order=sites.slice().sort((a,b)=>policy.rank(a)-policy.rank(b));
    let now,hit=false;
    const idle=r=>(free.get(r)||0)<=now;
    function reserve(task,kind,resources,duration){
      // Number every commitment, including non-selectable work at the same minute.
      // Only entries in choices expose an action that the user may change.
      const row={task,kind,resources,start:now,end:now+duration,event:activities.length+1};
      for(const id of resources)free.set(id,row.end);
      activities.push(row);
      return row;
    }
    for(now=0;now<horizon;now++){
      // Pick the oldest ready job for each free CPU and the shared receiver.
      // Equal ready times keep the original order of acquisition.
      jobs.sort((a,b)=>a.ready-b.ready||a.serial-b.serial);
      for(const job of jobs){
        const {site,device,stage}=job;
        if(job.ready>now||stage==='done')continue;
        const cpu='CPU-'+device.id;
        if(stage==='cpu'&&idle(cpu)&&now+device.compute<=horizon){
          job.ready=reserve(site.id,'cpu',[cpu],device.compute).end;
          job.stage='dl';
        }else if(stage==='dl'&&idle('BAY')&&idle(device.id)&&now+device.send<=horizon){
          const end=reserve(site.id,'dl',[device.id,'BAY'],device.send).end;
          job.stage='done';
          const a=stats.get(site.id);
          a.first??=end;a.last=end;
          if(end<=job.due){a.score+=site.value;a.onTime++;}
        }
      }
      // Recompute eligibility after every commitment, including at the same time.
      while(true){
        const menu=order.filter(s=>now>=(ready.get(s.id)??s.open)&&now+s.length<=s.close&&
          stats.get(s.id).visits<s.limit&&s.team.every(idle));
        if(!menu.length)break;
        const original=menu[0];
        const others=menu.slice(1).filter(s=>s.team.some(id=>original.team.includes(id)));
        const event=activities.length+1;
        if(!force)for(const alt of others){
          choices.push({event,at:now,original:original.id,alternative:alt.id,option:choices.length+1,
            sat:original.team.find(id=>alt.team.includes(id)),old:optionFields(original,now),new:optionFields(alt,now)});
        }
        let site=original;
        if(force?.event===event){
          site=others.find(s=>s.id===force.alternative);
          if(!site||force.at!==now||force.original!==original.id)throw Error('改选前缀不一致');
          hit=true;
        }
        const row=reserve(site.id,site.kind,site.team.slice(),site.length);
        ready.set(site.id,row.end+site.gap);
        const a=stats.get(site.id);
        a.visits++;
        for(const id of site.team){
          a.products++;
          jobs.push({site,device:fleet.find(f=>f.id===id),serial:jobs.length,
            ready:row.end,stage:'cpu',due:row.end+site.ttl});
        }
      }
    }
    if(force&&!hit)throw Error('未到达指定改选');
    return {id:policy.id,name:policy.name,activities,alerts,choices};
  }

  function baseline(){
    return {protocol,type:'baseline',runId,title:'潮间带 · 多机遥感观测',unit:'min',horizon,
      resources:[
        ...fleet.map(({id,name})=>({id,name,group:'device'})),
        ...fleet.map(({id})=>({id:'CPU-'+id,name:id+' 处理器',group:'cpu'})),
        {id:'BAY',name:'海湾接收站',group:'ground'}
      ],
      types:Object.entries(types).map(([id,name])=>({id,name})),
      plans:policies.map(p=>simulate(p))};
  }
  function replay(q){
    const fields='protocol type runId planId event at original alternative option requestId'.split(' ');
    if(!q||Array.isArray(q)||Object.keys(q).length!==fields.length||!fields.every(k=>Object.hasOwn(q,k))||
      q.protocol!==protocol||q.type!=='request'||q.runId!==runId||!Number.isInteger(q.option)||q.option<1||
      typeof q.requestId!=='string'||!q.requestId||q.requestId.trim()!==q.requestId||[...q.requestId].length>150||
      /[\u0000-\u001f\u007f]/.test(q.requestId))throw Error('请求格式或基准版本不正确');
    const policy=policies.find(p=>p.id===q.planId);
    const choice=policy&&simulate(policy).choices[q.option-1];
    if(!choice||!['event','at','original','alternative'].every(k=>q[k]===choice[k]))throw Error('未开放的改选');
    return {protocol,type:'result',request:{...q},plan:simulate(policy,choice)};
  }

  if(typeof module!=='undefined'&&module.exports){
    module.exports={baseline,replay};
    if(require.main===module){
      const [command,...extra]=process.argv.slice(2);
      if(extra.length||!['baseline','replay'].includes(command)){
        console.error('Usage: node adapters/dynamic/demo.cjs baseline | replay');
        process.exitCode=2;
      }else try{
        const result=command==='baseline'?baseline():replay(JSON.parse(require('node:fs').readFileSync(0,'utf8').replace(/^\uFEFF/,'')));
        process.stdout.write(JSON.stringify(result)+'\n');
      }catch{
        console.error('无法重排，请核对请求与基准。');
        process.exitCode=1;
      }
    }
  }else (globalThis.Scope ||= {}).dynamicDemo={baseline,replay};
})();

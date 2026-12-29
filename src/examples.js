/* Synthetic workloads. The two policies see the same arrivals and use the same stage durations. */
(function (scope) {
  "use strict";
  const pad=i=>String(i).padStart(2,'0');
  function nodes(n,prefix,icon) {
    return Array.from({length:n},(_,i)=>({id:prefix+pad(i+1),name:prefix+pad(i+1),icon}));
  }
  function seeded(seed) {
    let x=seed;
    return n=>{x=(Math.imul(1664525,x)+1013904223)>>>0; return Math.floor(x/4294967296*n);};
  }
  // Refresh resource availability after every dispatch, including at equal timestamps.
  function dispatch(jobs,policy,change=null){
    const busy=new Map(),activities=[],records=[];
    const decision={rule:'priority',metric:policy.metric,direction:'min',events:[]};
    const queue=jobs.map(j=>({...j,index:0,ready:j.release}));
    const until=id=>busy.get(id)?.end??0;
    const latest=ids=>Math.max(...ids.map(until));
    for(let now=0;queue.length;now++){
      scope.check(now<=10000,'调度超出示例上限');
      const pending=queue.filter(j=>j.ready<=now).map(j=>({
        j,value:policy.rank(j,now),op:j.ops[j.index]
      })).sort((a,b)=>a.value-b.value||a.j.ready-b.j.ready||a.j.release-b.j.release||a.j.id.localeCompare(b.j.id));
      while(pending.length){
        const candidates=pending.map(({j,value,op})=>{
          const options=op.choices.slice().sort((a,b)=>latest(a)-latest(b));
          const resources=options[0],freeAt=latest(resources);
          const blocked=[...new Set(options.flat())].filter(r=>until(r)>now).map(resource=>{
            const {end,task}=busy.get(resource);
            return {resource,end,task};
          });
          return {task:j.id,kind:op.kind,op:j.index,ready:j.ready,due:j.due,duration:op.duration,
            value,eligible:freeAt<=now,freeAt:Math.max(now,freeAt),resources,blocked,options};
        });
        const normal=candidates.findIndex(c=>c.eligible);
        if(normal<0)break;
        const manual=change?.index===records.length;
        const idx=manual?candidates.findIndex(c=>c.task===change.task):normal;
        scope.check(idx>=0&&candidates[idx].eligible,'只能改选当前有可用资源的就绪任务');
        scope.check(!manual||idx!==normal,'改选任务须与原决策不同');
        const {j,op}=pending.splice(idx,1)[0];
        const selected=candidates[idx],end=now+op.duration;
        const activity={task:j.id,kind:op.kind,start:now,end,resources:selected.resources.slice()};
        const event={at:now,chosen:j.id,...(manual?{override:true}:{})};
        records.push({...event,candidates,activity});
        decision.events.push({...event,candidates:candidates.map(({task,value,eligible})=>
          ({task,value,eligible,...(eligible?{}:{reason:'busy'})}))});
        activities.push(activity);
        for(const r of activity.resources)busy.set(r,activity);
        j.ready=end;
        if(++j.index===j.ops.length)queue.splice(queue.indexOf(j),1);
      }
    }
    scope.check(!change||records[change.index]?.override,'改选步骤不存在');
    return {activities,decision,records};
  }
  const basicPolicies=[
    {id:'fifo',name:'先到先服务',metric:'ready',formula:'阶段就绪时刻',rank:j=>j.ready},
    {id:'edf',name:'最早截止优先',metric:'due',formula:'任务截止时刻',rank:j=>j.due}
  ];
  function workload(astro){
    const rand=seeded(astro?106:519);
    const instruments=nodes(6,'SAT-','satellite'), stations=nodes(2,'GS-','dish');
    const uploads=nodes(2,'NET-','network'), gpu=nodes(4,'GPU-','chip'), returns=nodes(2,'TX-','radio');
    const resources=astro?[...instruments,...stations]:[...uploads,...gpu,...returns];
    const types=(astro?[['obs','单星观测'],['sync','协同观测'],['cpu','星上处理'],['dl','数据下传']]:
      [['upload','请求上行'],['infer','模型推理'],['post','后处理'],['reply','结果回传']]).map(([id,name])=>({id,name}));
    const kinds=astro?[['GRB','伽马射线暴'],['SN','超新星'],['TDE','潮汐瓦解事件'],['AGN','活动星系核']]:
      [['DET','目标检测'],['SEG','图像分割'],['VQA','视觉问答'],['CLS','场景分类']];
    const op=(kind,duration,choices)=>({kind,duration,choices});
    const choices=rs=>rs.map(r=>[r.id]);
    const jobs=Array.from({length:astro?22:24},(_,i)=>{
      const [prefix,name]=kinds[[1,0,2,1,3,0,1,0,2,3,0,1,2][i%13]];
      const id=prefix+'-'+pad(i+1);
      if(astro) {
        const release=i<5?i*2:Math.floor((i-3)*4.8)+rand(4);
        const sat=instruments[(i*5+Math.floor(i/6)*2)%6].id;
        const pair=[2,6,11,15,19,22].includes(i);
        const members=pair?[sat,instruments[(instruments.findIndex(s=>s.id===sat)+1+rand(4))%6].id]:[sat];
        return {id,name,release,due:release+(prefix==='GRB'?33:44)+rand(13),value:prefix==='GRB'?84+rand(16):30+rand(48),
          ops:[op(pair?'sync':'obs',8+rand(7),[members]),op('cpu',4+rand(5),[[sat]]),op('dl',5+rand(4),stations.map(s=>[sat,s.id]))]};
      }
      const release=i<4?i*5:Math.floor((i-2)*15)+rand(10);
      const dur=prefix==='VQA'?61:prefix==='SEG'?47:prefix==='DET'?32:23;
      return {id,name,release,due:release+dur+62+rand(50),ops:[
        op('upload',13+rand(13),choices(uploads)),op('infer',dur+rand(12),choices(gpu)),
        op('post',9+rand(11),choices(gpu)),op('reply',11+rand(12),choices(returns))]};
    });
    return {jobs,scene:{version:1,domain:astro?'astro':'compute',title:astro?'天文观测调度':'算力调度',
      origin:astro?480:null,unit:astro?'min':'ms',types,resources,tasks:jobs.map(({ops,...t})=>t)}};
  }
  function demo(astro){
    const {scene,jobs}=workload(astro);
    const plans=basicPolicies.map(policy=>{
      const {activities,decision}=dispatch(jobs,policy);
      return {id:policy.id,name:policy.name,activities,decision};
    });
    const quantum=astro?30:100;
    const last=Math.max(...plans.flatMap(p=>p.activities.map(a=>a.end)),...jobs.map(t=>t.due));
    return scope.normalize({...scene,plans,horizon:Math.ceil(last/quantum)*quantum});
  }
  Object.assign(scope,{workload,dispatch,basicPolicies});

  const rows=(names,icon='layers')=>names.map(id=>({id,icon}));
  const kinds=(...labels)=>labels.map(([id,name])=>({id,name}));
  const activity=(task,kind,resource,start,length)=>({
    task,kind,resources:[resource].flat(),start,end:start+length
  });
  const plan=(id,name,activities)=>({id,name,activities});
  const finish=spec=>scope.normalize({version:1,domain:'generic',...spec});

  // All jobs are CPU-bound. Arrivals at the slice boundary precede the returning job.
  function cpu(){
    const input=[
      ['BG-1',0,14,26],['UI-1',1,2,8],['UI-2',2,3,11],['BG-2',4,10,40],
      ['UI-3',6,1,15],['UI-4',10,2,20],['BG-3',12,6,38],['UI-5',17,3,28]
    ];
    const tasks=input.map(([id,release,,due])=>({id,release,due,name:id.startsWith('UI')?'交互线程':'后台线程'}));
    function dispatch(quantum){
      const pending=input.map(([id,at,left])=>({id,at,left})),ready=[],out=[];
      let t=0;
      function admit(){while(pending.length&&pending[0].at<=t)ready.push(pending.shift());}
      while(ready.length||pending.length){
        if(!ready.length)t=Math.max(t,pending[0].at);
        admit();
        const job=ready.shift(),run=Math.min(quantum,job.left);
        out.push(activity(job.id,job.id.startsWith('UI')?'ui':'batch','CPU-0',t,run));
        t+=run;job.left-=run;admit();
        if(job.left)ready.push(job);
      }
      return out;
    }
    return finish({title:'CPU 时间片调度',unit:'ms',horizon:44,resources:rows(['CPU-0'],'chip'),
      types:kinds(['ui','交互线程'],['batch','后台线程']),tasks,
      plans:[plan('fcfs','先到先服务',dispatch(Infinity)),plan('rr','轮转 3 ms',dispatch(3))]});
  }

  // A stream is an ordering constraint. The three lanes represent simplified engines.
  function gpu(){
    const tasks=Array.from({length:9},(_,i)=>({id:'B'+pad(i+1),name:'数据批次 '+(i+1),release:0}));
    const stages=[['h2d','H2D',3],['kernel','Kernel',4],['d2h','D2H',3]];
    function pipeline(n){
      const stream=Array(n).fill(0),engines=new Map(),out=[];
      tasks.forEach(({id},i)=>{
        const lane=i%n;
        for(const [kind,engine,length] of stages){
          const start=Math.max(stream[lane],engines.get(engine)??0);
          out.push(activity(id,kind,engine,start,length));
          stream[lane]=start+length;engines.set(engine,start+length);
        }
      });
      return out;
    }
    return finish({title:'GPU 多流流水线',unit:'ms',horizon:90,resources:rows(stages.map(x=>x[1]),'chip'),
      types:kinds(['h2d','传入显存'],['kernel','内核计算'],['d2h','传回主机']),tasks,
      plans:[plan('single','单流串行',pipeline(1)),plan('multi','三流并行',pipeline(3))]});
  }

  // A small, fixed reservation example. Wall times are exact and all nodes are homogeneous.
  function hpc(){
    const ids=['N1','N2','N3','N4','N5','N6'];
    const tasks=[['A',0,4,18],['B',2,6,12],['C',3,2,7],['D',5,1,5],['E',8,1,8],['F',9,4,11]];
    const arrange=placements=>tasks.map(([id,,count,duration],i)=>{
      const [start,first]=placements[i];
      return activity(id,i===1?'reserved':count>2?'large':'small',ids.slice(first,first+count),start,duration);
    });
    return finish({title:'超算作业回填',unit:'min',horizon:48,resources:rows(ids,'server'),
      types:kinds(['large','多节点作业'],['reserved','预留作业'],['small','短作业']),
      tasks:tasks.map(([id,release,n])=>({id,release,name:n+' 节点作业'})),
      plans:[
        plan('fcfs','严格排队',arrange([[0,0],[18,0],[30,0],[30,2],[30,5],[37,0]])),
        plan('fill','预留回填',arrange([[0,0],[18,0],[3,4],[10,4],[10,5],[30,0]]))
      ]});
  }

  function shop(){
    const routes=[
      [[0,8],[1,4],[2,3]],[[1,6],[2,5],[0,4]],[[0,3],[2,4],[1,7]],
      [[2,2],[1,3],[0,4]],[[1,2],[0,6],[2,2]],[[0,4],[1,5],[2,6]]
    ];
    const machines=['M-1','M-2','M-3'];
    const tasks=routes.map((_,i)=>({id:'J'+pad(i+1),release:0,due:[22,24,21,17,19,30][i],name:'工件 '+(i+1)}));
    function dispatch(shortest){
      const free=[0,0,0],out=[],jobs=tasks.map(({id},i)=>({id,ready:0,ops:routes[i].slice()}));
      while(jobs.length){
        const start=j=>Math.max(j.ready,free[j.ops[0][0]]);
        jobs.sort((a,b)=>start(a)-start(b)||(shortest?a.ops[0][1]-b.ops[0][1]:0)||a.ready-b.ready||a.id.localeCompare(b.id));
        const j=jobs[0],t=start(j),[m,duration]=j.ops.shift();
        out.push(activity(j.id,['mill','turn','grind'][m],machines[m],t,duration));
        free[m]=j.ready=t+duration;
        if(!j.ops.length)jobs.shift();
      }
      return out;
    }
    const plans=[plan('fifo','先就绪优先',dispatch(false)),plan('spt','短工序优先',dispatch(true))];
    const last=Math.max(...plans.flatMap(p=>p.activities.map(a=>a.end)),30);
    return finish({title:'作业车间调度',unit:'min',horizon:Math.ceil(last/5)*5,resources:rows(machines),
      types:kinds(['mill','铣削'],['turn','车削'],['grind','磨削']),tasks,plans});
  }

  // Each section holds one train in either direction. Station capacity is not constrained.
  function rail(){
    const ids=['A–B','B–C','C–D'];
    const tasks=[['E1',0,24],['W1',2,26],['E2',12,39],['W2',23,49]].map(([id,release,due])=>
      ({id,release,due,name:id[0]==='E'?'东行列车':'西行列车'}));
    const arrange=departures=>tasks.flatMap(({id},i)=>departures[i].map((start,j)=>
      activity(id,id[0]==='E'?'east':'west',ids[id[0]==='E'?j:2-j],start,[6,8,6][j])));
    return finish({title:'单线列车会让',unit:'min',origin:480,horizon:64,resources:rows(ids),
      types:kinds(['east','东行'],['west','西行']),tasks,plans:[
        plan('east','E1 先过',arrange([[0,7,16],[2,15,24],[12,23,32],[23,31,40]])),
        plan('west','W1 先过',arrange([[0,17,26],[2,9,18],[12,25,34],[40,47,56]]))
      ]});
  }


  // Enumerate the 24 common permutations. Each operation starts as soon as its
  // predecessor and its machine permit. The two extremes bookend the list.
  function flow(){
    const jobs={A:[11,9,10],B:[6,2,3],C:[8,13,6],D:[8,2,4]};
    const route=['M1','M2','M3'],ids=Object.keys(jobs);
    const orders=xs=>xs.length?xs.flatMap(x=>orders(xs.filter(y=>x!==y)).map(t=>x+t)):[''];
    const plans=orders(ids).map(order=>{
      const free=[0,0,0],activities=[];
      for(const task of order){
        let ready=0;
        jobs[task].forEach((dur,i)=>{
          const start=Math.max(ready,free[i]);
          activities.push(activity(task,route[i],route[i],start,dur));
          ready=free[i]=start+dur;
        });
      }
      return plan(order,order,activities);
    });
    const first='ACBD',last='BDCA';
    return finish({title:'流水车间排程',unit:'min',horizon:70,resources:rows(route),
      types:kinds(['M1','切割'],['M2','成形'],['M3','检验']),
      tasks:ids.map((id,i)=>({id,name:'工件 '+id,release:0,due:[46,29,38,34][i]})),
      plans:[plans.find(a=>a.id===first),...plans.filter(a=>a.id!==first&&a.id!==last),plans.find(a=>a.id===last)]});
  }

  const demos={astro:()=>demo(true),compute:()=>demo(false),cpu,gpu,hpc,shop,rail,flow};
  scope.exampleIds=Object.keys(demos);
  scope.example=id=>{
    if(!Object.hasOwn(demos,id))throw Error('未找到此示例');
    const data=demos[id]();
    for(const method of Object.values(scope.methods||{}))method.seed?.(id,data);
    return scope.normalize(data);
  };
})(globalThis.Scope ||= {});

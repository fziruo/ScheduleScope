(function reasoning(S){
  'use strict';
  const methods=S.methods ||= {};
  const check=(ok,msg)=>S.check(ok,msg);
  const axisTitle=(v,unit)=>v+' '+unit;
  const sortedByTask=(d,p)=>{
    const routes=new Map(d.tasks.map(t=>[t.id,[]]));
    p.activities.forEach(a=>routes.get(a.task).push(a));
    return routes;
  };
  // Replay only a declared deterministic dispatcher. A timeline without this log is not evidence.
  function dispatch(d,p,rule){
    check(['spt','fifo'].includes(rule),'决策记录仅支持 spt 或 fifo 规则');
    check(p.activities.length<=1024&&d.tasks.length<=150,'决策记录过大，请缩小范围');
    const routes=sortedByTask(d,p),free=new Map(),jobs=d.tasks.map(t=>({task:t.id,ready:t.release,op:0})).filter(j=>routes.get(j.task).length);
    const events=[];
    while(jobs.length){
      const candidates=jobs.map(({task,ready,op})=>{
        const a=routes.get(task)[op],machine=a.resources[0],idle=free.get(machine)??0;
        check(a.resources.length===1,'决策记录需为单机工序');
        return {task,op:op+1,machine,ready,free:idle,duration:a.end-a.start,start:Math.max(ready,idle)};
      }).sort((a,b)=>a.start-b.start||(rule==='spt'?a.duration-b.duration:0)||a.ready-b.ready||a.task.localeCompare(b.task));
      const pick=candidates[0],index=jobs.findIndex(j=>j.task===pick.task),j=jobs[index],ops=routes.get(j.task),a=ops[j.op++];
      check(Math.abs(a.start-pick.start)<1e-7,'决策记录与规则或排程不符');
      free.set(pick.machine,a.end);j.ready=a.end;
      if(j.op===ops.length)jobs.splice(index,1);
      events.push({at:pick.start,chosen:pick.task,candidates});
    }
    return {rule,events};
  }
  // Candidate order resolves ties. External logs may be sparse and need no policy code.
  function priorityLog(value,p,d){
    const {metric='score',direction='max',events}=value;
    check(['score','due','ready'].includes(metric)&&['min','max'].includes(direction),'决策指标或方向无效');
    check(Array.isArray(events)&&events.length>0&&events.length<=p.activities.length,'决策记录数量需在活动数以内');
    const tasks=new Map(d.tasks.map(t=>[t.id,t]));
    const starts=new Map();
    for(const a of p.activities){
      const id=JSON.stringify([a.start,a.task]);
      starts.set(id,(starts.get(id)||0)+1);
    }
    let last=0,total=0;
    const rows=events.map(raw=>{
      const {at,chosen,candidates}=raw||{};
      const id=JSON.stringify([at,chosen]);
      check(Number.isFinite(at)&&at>=last&&starts.get(id)>0,'决策时刻顺序错误或中选任务没有对应的开始记录');
      starts.set(id,starts.get(id)-1);
      last=at;
      check(Array.isArray(candidates)&&candidates.length&&(total+=candidates.length)<=80000,'决策候选为空或总量超过 80000');
      const seen=new Set();
      let prev=direction==='min'?-Infinity:Infinity;
      const list=candidates.map(c=>{
        const t=tasks.get(c?.task);
        check(t&&!seen.has(t.id)&&t.release<=at,'决策候选重复、尚未到达或不存在');
        seen.add(t.id);
        const {value:v,eligible,reason}=c;
        check(Number.isFinite(v)&&Math.abs(v)<=1e12&&(direction==='min'?prev<=v:prev>=v),'决策候选需按指定方向排序且给出有限数值');
        check(metric!=='due'||v===t.due,'决策截止时刻与任务定义不一致');
        check(metric!=='ready'||(v>=t.release&&v<=at),'决策就绪时刻应在到达和分派之间');
        check(typeof eligible==='boolean'&&(reason==null||(!eligible&&reason==='busy')),'决策可用性或受限原因无效');
        prev=v;
        return {task:t.id,value:v,eligible,...(reason?{reason}:{})};
      });
      const normal=list.find(c=>c.eligible)?.task;
      if(raw.override===true){
        check(normal!==chosen&&list.some(c=>c.task===chosen&&c.eligible),'决策改选必须指向另一个可选任务');
        return {at,chosen,override:true,candidates:list};
      }
      check(normal===chosen,'决策中选项必须是已排序候选中首个可选任务');
      return {at,chosen,candidates:list};
    });
    return {rule:'priority',metric,direction,events:rows};
  }
  function priorityPlot(ctx){
    const {p,d,o,info,head,tr,short,fmt,unit,grouped,name,focus,top,narrow,W,blue,mid,ink,amber,
      text,line,rect,circle,faint,time}=ctx;
    const {rule,events,metric,direction}=p.decision;
    const index=Number(o.choice??0),e=events[index];
    check(Number.isInteger(index)&&e,'无效的决策步骤');
    const {chosen,candidates,at}=e,win=candidates.findIndex(c=>c.task===chosen);
    const eligible=candidates.filter(c=>c.eligible).length;
    info.decision={index,rule,metric,direction,...e,eligible};
    const labels={score:tr('优先分','Score'),due:tr('截止时刻','Due time'),ready:tr('就绪时刻','Ready time')};
    const label=labels[metric]+(metric==='score'?'':` (${unit})`);
    const n=candidates.length,cap=14;
    const rows=candidates.map((v,i)=>({...v,i})).filter(c=>c.i<cap-1||c.i===win||c.task===focus||n<=cap);
    const low=Math.min(...candidates.map(c=>c.value)),high=Math.max(...candidates.map(c=>c.value));
    const left=narrow?148:235,right=W-(narrow?117:181),table=top+106,dy=narrow?35:40,b=table+dy*rows.length;
    const X=v=>low===high?(left+right)/2:left+(v-low)*(right-left)/(high-low);
    const stamp=d.origin==null?fmt(at)+' '+unit:time(at);
    const qualifier=direction==='min'?tr('从小到大','Ascending'):tr('从大到小','Descending');
    head(tr('调度决策','Dispatch decision'),name(p)+'  ·  '+(index+1)+'/'+events.length);
    text(15,top+16,name(p)+'   ·   '+stamp,16,ink,700);
    text(W-15,top+16,tr('可开工','Eligible')+'  '+eligible+' / '+n,14,mid,500,'end');
    text(15,top+49,`${label}   ·   ${qualifier}`,14,ink);
    text(19,table-15,tr('序','Rank'),14,mid,400,'middle');
    text(46,table-15,tr('任务','Task'),14,mid);
    if(!narrow)text(W-119,table-15,tr('数值','Value'),14,mid,400,'end');
    text(W-17,table-15,tr('结果','Status'),14,mid,400,'end');
    const ticks=low===high?[low]:[low,high];
    for(const v of ticks){
      text(X(v),table-15,fmt(v),14,mid,400,'middle');
      line(X(v),table,X(v),b,faint);
    }
    line(12,table,W-12,table,mid);
    for(const [j,c] of rows.entries()){
      const selected=c.i===win;
      const status=selected?tr('中选','Selected'):c.eligible?tr('可选','Eligible'):c.reason==='busy'?tr('资源占用','Busy'):tr('不可选','Blocked');
      const col=selected?blue:c.eligible?mid:amber,x=X(c.value),y=table+(j+.5)*dy;
      grouped([c.task],`${c.task} · ${label} ${fmt(c.value)} · ${status}`,()=>{
        rect(8,y-dy/2+1,W-16,dy-2,selected?'#eaf4fa':'transparent');
        if(focus===c.task)line(9,y-10,9,y+10,ink,2);
        text(21,y+5,c.i+1,14,mid,400,'middle');
        text(46,y+5,short(c.task,narrow?5:10),14,ink,selected?700:400);
        line(left,y,right,y,faint,1.2);
        if(c.eligible)circle(x,y,selected?6:5,selected?blue:'white',col,1.8);
        else for(const sign of [-1,1])line(x-4.5,y+sign*4.5,x+4.5,y-sign*4.5,col,2.3);
        if(!narrow)text(W-119,y+5,fmt(c.value),14,ink,400,'end');
        else text(x+(x>(left+right)/2?-11:11),y-4,fmt(c.value),14,ink,400,x>(left+right)/2?'end':'start');
        text(W-17,y+5,status,14,col,selected?700:400,'end');
      });
    }
    line(12,b,W-12,b,mid);
    const action=e.override?tr('单次改选','One-step override'):tr('按记录顺序选取首个可开工任务','First eligible task in logged order');
    text(15,b+27,action+'   ·   '+short(chosen,6),14,blue,700);
    if(n>rows.length)text(15,b+53,tr('仅展示前 13 项、中选及所选任务','Top 13, winner and focused task shown'),14,mid);
    const blocked=win===1?`${candidates[0].task} ${candidates[0].reason==='busy'?'所需资源正忙':'暂不可选'}，`:win?`前 ${win} 项暂不可选，`:'';
    info.summary=`第 ${index+1} 次分派，${stamp}。${n} 项候选中有 ${eligible} 项可开工。${blocked}${chosen} 在可选任务中排第一。`;
    info.help='点的位置表示排序值，叉号表示此刻不可选。按日志中的顺序选择首个可开工的任务，同值时沿用日志次序。时刻数值从场景起点算起。';
    if(e.override){
      info.summary=`第 ${index+1} 次分派，${stamp}。按原规则应选 ${candidates.find(c=>c.eligible).task}，本次改选 ${chosen}。`;
      info.help='本次人为指定了另一项可执行任务。叉号表示此刻不可选，实心圆表示实际选择。';
    }
    return b+(n>rows.length?78:49);
  }
  function validateLog(value,p,d){
    if(value.rule==='priority')return priorityLog(value,p,d);
    const log=dispatch(d,p,value.rule);
    const match=(raw,expected)=>raw&&Object.keys(expected).every(k=>raw[k]===expected[k]);
    check(Array.isArray(value.events)&&value.events.length===log.events.length&&log.events.every((e,i)=>{
      const raw=value.events[i];
      return raw?.at===e.at&&raw.chosen===e.chosen&&Array.isArray(raw.candidates)&&raw.candidates.length===e.candidates.length&&
        e.candidates.every((c,j)=>match(raw.candidates[j],c));
    }),'决策日志的时间、候选顺序、状态或中选任务无法通过回放校验');
    return log;
  }
  function serialRoutes(d,p){
    const nodes=[];
    for(const [task,ops] of sortedByTask(d,p)){
      ops.forEach((a,j)=>nodes.push({id:task+'.'+(j+1),task,op:j+1,after:j?[task+'.'+j]:[]}));
    }
    return {nodes};
  }
  function normalizeGraph(value,p,d){
    const routes=sortedByTask(d,p),seen=new Set(),refs=new Set();
    check(Array.isArray(value.nodes)&&value.nodes.length===p.activities.length,'依赖图需覆盖全部已排程工序');
    const nodes=value.nodes.map(n=>{
      check(typeof n?.id==='string'&&n.id.trim()&&n.id.length<=160&&!seen.has(n.id),'依赖图的工序编号无效或重复');
      seen.add(n.id);
      const {id,task,op,after}=n;
      const a=Number.isInteger(op)&&routes.get(task)?.[op-1];
      check(a&&!refs.has(a),'依赖图的任务和工序序号必须一一对应');
      refs.add(a);
      check(Array.isArray(after)&&after.length<=p.activities.length&&new Set(after).size===after.length,'无效的前驱列表');
      return {id,task,op,after:after.slice()};
    });
    const graph={nodes};
    analyzeGraph(d,p,graph);
    return graph;
  }
  // Fixed resource sequences form disjunctive arcs oriented in the scheduled order.
  // A strictly positive activity duration guarantees that every valid edge points forward.
  function analyzeGraph(d,p,graph=p.critical){
    const routes=sortedByTask(d,p),release=new Map(d.tasks.map(t=>[t.id,t.release]));
    const nodes=graph.nodes.map(n=>{
      const a=routes.get(n.task)[n.op-1];
      return {...n,a,duration:a.end-a.start,incoming:[],outgoing:[]};
    }).sort((u,v)=>u.a.start-v.a.start||u.a.end-v.a.end);
    const byId=new Map(nodes.map(n=>[n.id,n])),last=new Map(),edges=[];
    function connect(u,v,type){
      check(u&&u.a.end<=v.a.start,'依赖前驱缺失、成环，或与活动时间冲突');
      const e={from:u.id,to:v.id,type};
      edges.push(e);u.outgoing.push(e);v.incoming.push(e);
    }
    for(const v of nodes){
      for(const id of v.after)connect(byId.get(id),v,'precedence');
      const prev=new Set(v.a.resources.map(id=>last.get(id)).filter(Boolean));
      for(const u of prev)connect(u,v,'resource');
      for(const id of v.a.resources)last.set(id,v);
      v.es=Math.max(release.get(v.task),...v.incoming.map(e=>byId.get(e.from).ef));
      v.ef=v.es+v.duration;
      v.layer=1+Math.max(0,...v.incoming.map(e=>byId.get(e.from).layer));
    }
    const finish=Math.max(...nodes.map(n=>n.ef)),actual=Math.max(...nodes.map(n=>n.a.end));
    const eps=Number.EPSILON*128*Math.max(1,finish);
    for(const v of [...nodes].reverse()){
      v.lf=Math.min(finish,...v.outgoing.map(e=>byId.get(e.to).ls));
      v.ls=v.lf-v.duration;
      v.slack=Math.abs(v.ls-v.es)<eps?0:v.ls-v.es;
      v.critical=v.slack===0;
    }
    for(const e of edges){
      const a=byId.get(e.from),b=byId.get(e.to);
      e.critical=a.critical&&b.critical&&Math.abs(a.ef-b.es)<eps;
    }
    const chain=[];
    let tail=nodes.find(v=>v.critical&&Math.abs(v.ef-finish)<eps);
    while(tail){chain.unshift(tail.id);tail=byId.get(tail.incoming.find(e=>e.critical)?.from);}
    return {nodes,edges,finish,actual,chain};
  }

  function decisionPlot(ctx){
    if(ctx.p.decision.rule==='priority')return priorityPlot(ctx);
    const {d,p,W,top,narrow,info,head,text,line,circle,rect,tr,fmt,short,ink,mid,blue,faint,grouped,focus,o,name,unit}=ctx;
    const {rule,events}=p.decision,index=o.choice==null?0:Number(o.choice);
    check(Number.isInteger(index)&&events[index],'无效的决策步骤');
    const e=events[index],pick=e.candidates[0],ranked=e.candidates,lo=e.at;
    const eligible=ranked.filter(c=>c.start===lo).length;
    const length=Math.max(...ranked.map(c=>c.start+c.duration))-lo;
    info.decision={index,rule,...e,eligible};
    const ruleName=rule==='spt'?tr('短工序优先','SPT'):tr('先就绪优先','FIFO');
    head(tr('调度决策','Dispatch decision'),name(p)+'  ·  '+(index+1)+'/'+events.length);
    const criterion=rule==='spt'?tr('工时 → 就绪时刻 → 编号','Duration → ready time → ID'):tr('就绪时刻 → 编号','Ready time → ID');
    const cap=narrow?6:11;
    const disp=ranked.slice(0,14),delta=narrow?43:49;
    const l=narrow?177:374,r=W-19,table=top+99,b=table+disp.length*delta;
    const X=t=>l+(t-lo)/length*(r-l);
    text(15,top+15,ruleName+'   ·   t = '+fmt(lo)+' '+unit,17,ink,700);
    text(r,top+15,tr('可开工','Eligible')+'  '+eligible+' / '+ranked.length,15,mid,500,'end');
    text(15,top+45,tr('同一时刻按以下顺序选择','Tie-breaks')+'   '+criterion,14,mid);
    const headers=[[20,tr('序','Rank')],[55,tr('任务','Job')],[narrow?111:137,tr('设备','Machine')]];
    if(!narrow)headers.push([231,tr('就绪','Ready')],[302,tr('工时','Duration')]);
    for(const [x,s] of headers)text(x,table-16,s,14,mid,500,x===20?'middle':'start');
    text(l,table-16,tr('最早可执行区间','Earliest feasible interval')+' ('+unit+')',14,mid,500);
    line(12,table-5,r,table-5,faint);
    const visible=short(pick.task,cap);
    disp.forEach((c,i)=>{
      const y=table+(i+.5)*delta,col=i===0?blue:c.start===lo?mid:'#7a8591',x=X(c.start),w=X(c.start+c.duration)-x;
      grouped([c.task],`${c.task} · ${c.machine} · ${tr('就绪','Ready')} ${fmt(c.ready)} · ${tr('设备可用','Free')} ${fmt(c.free)} · ${fmt(c.start)}–${fmt(c.start+c.duration)} ${unit}`,()=>{
        if(i===0)rect(9,y-delta/2+1,W-20,delta-2,'#eaf4fa');
        if(focus===c.task)rect(8,y-12,3,24,ink);
        text(23,y+5,i+1,14,col,500,'middle');
        text(55,y+5,short(c.task,narrow?3.5:7),15,ink,i?400:700);
        text(narrow?111:137,y+5,short(c.machine,narrow?3:8),14,mid);
        if(!narrow){text(231,y+5,fmt(c.ready),14,ink);text(303,y+5,fmt(c.duration),14,ink);}
        if(c.start>lo)line(l,y,x,y,mid,1.45,'4 3');
        rect(x,y-10,w,20,i===0?blue:c.start===lo?'#bfdfed':'#ffffff',col,i===0?1.7:1,2);
        if(w>=fmt(c.duration).length*9+8)text(x+w/2,y+5,fmt(c.duration),14,i===0?'white':ink,500,'middle');
      });
    });
    line(l,b,r,b,mid,1);
    for(const v of [lo,lo+length/2,lo+length]){
      line(X(v),b,X(v),b+4,mid);text(X(v),b+21,fmt(v),14,mid,400,v===lo?'start':v===lo+length?'end':'middle');
    }
    const y=b+53;
    text(15,y,tr('中选','Selected')+'  '+visible+'  ·  '+short(pick.machine,6)+'  ·  '+fmt(pick.start)+'–'+fmt(pick.start+pick.duration)+' '+unit,15,blue,700);
    text(15,y+26,tr('虚线为暂不可执行时段。候选区间互为备选。','Dashed = blocked. Intervals are alternatives.'),14,mid);
    if(ranked.length>disp.length)text(15,y+50,tr('仅展示前 14 项','Top 14 shown'),14,mid);
    const next=ranked[1];
    const why=!next||next.start>lo?'此刻仅它可开工':rule==='spt'&&pick.duration!==next.duration?'工时最短':pick.ready!==next.ready?'就绪更早':'并列时按编号选择';
    info.summary=`第 ${index+1} 步，${fmt(lo)} ${unit}，${eligible} 项可开工。${pick.task} 获选，${why}。`;
    return y+(ranked.length>disp.length?68:42);
  }

  function graphPlot(ctx){
    const {d,p,W,top,narrow,info,head,text,line,rect,path,tr,fmt,short,ink,mid,blue,amber,faint,grouped,focus,name,unit}=ctx;
    const graph=analyzeGraph(d,p),{nodes,edges,finish,actual}=graph;
    info.critical=graph;
    const used=new Set(nodes.map(n=>n.a.resources[0]));
    const resources=d.resources.map(r=>r.id).filter(id=>used.has(id)),depth=Math.max(...nodes.map(n=>n.layer));
    const l=narrow?48:92,r=W-15,dx=(r-l)/depth,t=top+102,dy=narrow?94:100;
    const bw=Math.min(narrow?39:78,dx-(narrow?10:20)),bh=narrow?46:50;
    const b=t+(resources.length-1)*dy;
    check(bw>=28&&resources.length<=24,'依赖图过密，请选取较短的工序子图或改用双栏。');
    const pos=v=>({x:l+dx*(v.layer-.5),y:t+dy*resources.indexOf(v.a.resources[0])});
    const coords=new Map(nodes.map(n=>[n.id,pos(n)]));
    head(tr('依赖与关键路径','Critical path'),name(p));
    text(14,top+13,name(p)+'   ·   '+tr('最早完工','Earliest finish')+'  '+axisTitle(fmt(finish),unit),15,ink,700);
    text(W-15,top+13,tr('排程完工','Scheduled')+'  '+axisTitle(fmt(actual),unit),14,mid,500,'end');
    const key=(x,label,c,dash)=>{
      line(x,top+41,x+22,top+41,c,2,dash);
      text(x+28,top+46,label,14,ink);
    };
    key(15,tr('工艺依赖','Process'),mid,'');
    key(narrow?138:280,tr('设备顺序','Machine'),mid,'4 3');
    key(narrow?269:550,tr('关键路径','Critical path'),blue,'');
    resources.forEach((id,i)=>{
      const y=t+dy*i;
      text(l-6,y+5,short(id,narrow?3:7),14,mid,500,'end');
      line(l,y,r,y,faint,.95);
    });
    // Place each process link in the white space between machine rows. Avoid false
    // junctions by giving crossings a white underlay and offsetting occupied tracks.
    const tracks=[];
    function bus(y,from,to){
      const taken=tracks.filter(a=>a.from<to&&from<a.to).map(a=>a.y);
      const at=[0,-8,8,-16,16].map(k=>y+k).find(v=>!taken.includes(v))??y;
      tracks.push({from,to,y:at});
      return at;
    }
    for(const e of [...edges].sort((a,b)=>a.critical-b.critical)){
      const a=coords.get(e.from),z=coords.get(e.to),x1=a.x+bw/2,x2=z.x-bw/2;
      const c=e.critical?blue:'#758697',lw=e.critical?2.45:1.25,dash=e.type==='resource'?'4 2':'';
      const sign=Math.sign(z.y-a.y);
      if(!sign){
        line(x1,a.y,x2-2,z.y,c,lw,dash);
        path([[x2-4.3,z.y-3.5],[x2,z.y],[x2-4.3,z.y+3.5]],c,.8,c);
        continue;
      }
      const left=a.x+bw*.17,right=z.x-bw*.17,via=z.x-dx/2,to=z.y-sign*bh/2;
      const pts=[[left,a.y+sign*bh/2]];
      if(Math.abs(z.y-a.y)===dy){
        const midY=bus(a.y+sign*dy/2,left,right);
        pts.push([left,midY],[right,midY]);
      }else{
        const start=bus(a.y+sign*dy/2,left,via),end=bus(z.y-sign*dy/2,via,right);
        pts.push([left,start],[via,start],[via,end],[right,end]);
      }
      pts.push([right,to-sign*4]);
      path(pts,'#ffffff',lw+2.5);
      path(pts,c,lw,'none',dash);
      path([[right-3,to-sign*5],[right,to],[right+3,to-sign*5]],c,.9,c);
    }
    for(const n of nodes){
      const {x,y}=pos(n),sel=n.task===focus;
      const color=n.critical?'#ffffff':ink;
      grouped([n.task],`${n.id} · ${tr('工时','Duration')} ${fmt(n.duration)} · ${tr('最早开工','ES')} ${fmt(n.es)} · ${tr('最晚开工','LS')} ${fmt(n.ls)} · ${tr('总时差','Float')} ${fmt(n.slack)} ${unit}`,()=>{
        rect(x-bw/2,y-bh/2,bw,bh,n.critical?blue:'#f2f5f8',n.critical?blue:'#98a6b5',1.1,5);
        if(sel)line(x-bw/2,y+bh/2+5,x+bw/2,y+bh/2+5,amber,2.8);
        text(x,y-4,short(n.task,narrow?2.6:6),14,color,700,'middle');
        text(x,y+14,fmt(n.duration),14,color,400,'middle');
      });
    }
    const y=b+62;
    text(14,y,tr('节点为任务与工时','Nodes show task and duration')+' ('+unit+')',14,mid);
    text(W-14,y,tr('零时差工序','Zero float')+'  '+nodes.filter(n=>n.critical).length+' / '+nodes.length,14,blue,700,'end');
    line(14,y+13,W-14,y+13,faint);
    const selected=nodes.filter(n=>n.task===focus),list=(selected.length?selected:nodes.filter(v=>v.task===nodes[0].task));
    text(14,y+39,short(list[0].task,7)+'   ·   '+tr('工序总时差','Operation float')+' ('+unit+')',15,ink,700);
    const ncol=narrow?3:6;
    list.forEach((n,i)=>{
      const x=14+(W-28)/ncol*(i%ncol),cy=y+69+Math.floor(i/ncol)*27;
      text(x,cy,short(n.a.resources[0],narrow?4:6)+'   '+fmt(n.slack),14,n.critical?blue:mid,n.critical?700:400);
    });
    info.summary=`固定设备顺序下最早完工为 ${fmt(finish)} ${unit}，实际排程为 ${fmt(actual)} ${unit}。深色节点为零总时差工序。`;
    return y+90+Math.floor((list.length-1)/ncol)*27;
  }
  methods.decision={
    name:'调度决策',sample:'shop',optionLabel:'决策步骤',
    help:'按最早可开工时刻筛选，再以列出的规则打破平局。实心深色为中选，浅色为同刻可选，空心为尚不可执行。条内为工时。点击可定位候选任务。',
    seed(id,d){if(id==='shop')for(const p of d.plans)p.decision=dispatch(d,p,p.id);},
    normalize:validateLog,
    available:(d,p)=>p.decision?true:'需有带时刻、候选任务、中选项和规则的 decision 决策日志。无法只从执行顺序确定调度原因。',
    options:(d,p)=>p.decision.events.map((e,i)=>({value:String(i),label:`${i+1}　${e.at} ${d.unit} · ${e.chosen}`})),
    draw:decisionPlot
  };
  methods.critical={
    name:'依赖与关键路径',sample:'shop',
    help:'横向按依赖层排列，纵向为主设备。实线为工艺约束，虚线为设备顺序。深色节点及加粗边表示零时差路径，下划线标出选中任务。未声明的等待不计入最早完工。',
    seed(id,d){if(['shop','flow'].includes(id))for(const p of d.plans)p.critical=serialRoutes(d,p);},
    normalize:normalizeGraph,
    available:(d,p)=>p.critical?true:'需提供 critical.nodes 工序与前驱清单。执行区间相邻不能证明存在工艺依赖。',
    draw:graphPlot
  };
})(globalThis.Scope ||= {});

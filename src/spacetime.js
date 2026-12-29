// Route positions are explicit evidence. Event times always come from the schedule.
(function spacetime(S){
  'use strict';
  const methods=S.methods ||= {};
  const pageSize=6;

  // The same activities drive the time line and the distance plot. Only the
  // ordered stop identifiers, a coordinate scale and known origin times are extra.
  function seed(id,d){
    if(id!=='rail')return;
    for(const plan of d.plans){
      plan.spacetime={
        unit:'km',
        stops:[0,12,28,40].map((position,i)=>({id:'ABCD'[i],position})),
        paths:d.tasks.map(t=>({
          task:t.id,route:Array.from(t.id[0]==='E'?'ABCD':'DCBA'),presentFrom:t.release
        }))
      };
    }
  }

  function normalize(value,p,d){
    const valid=(ok,why)=>S.check(ok,`${p.name} 的时空记录${why}`);
    function idOf(v){
      valid(typeof v==='string'||Number.isFinite(v),'缺少站点或任务编号');
      const s=String(v).trim();
      valid(s.length>0&&s.length<=150,'编号需为 1 至 150 个字符');
      return s;
    }
    valid(typeof value?.unit==='string'&&value.unit.trim().length>0&&value.unit.trim().length<=12,'需注明位置单位');
    const spec=value.stops;
    valid(Array.isArray(spec)&&spec.length>=2&&spec.length<=200,'需要 2 至 200 个站点');
    const stopIds=new Set();
    const stops=spec.map((s,i)=>{
      const id=idOf(s?.id),position=s.position;
      valid(!stopIds.has(id),'的站点编号重复');
      valid(Number.isFinite(position)&&Math.abs(position)<=1e10&&(!i||position>spec[i-1].position),'中站点坐标须有限且严格递增');
      stopIds.add(id);
      return {id,position};
    });
    valid(Array.isArray(value.paths)&&value.paths.length>0&&value.paths.length<=d.tasks.length,'的路径数量应在 1 与任务总数之间');
    const tasks=new Map(d.tasks.map(t=>[t.id,{release:t.release,steps:[]}]));
    for(const a of p.activities)tasks.get(a.task).steps.push(a);
    const seen=new Set();
    const paths=value.paths.map(row=>{
      const task=idOf(row?.task),entry=tasks.get(task);
      valid(entry&&!seen.has(task),'的任务不存在或重复');
      seen.add(task);
      const {steps,release}=entry;
      valid(steps.length&&Array.isArray(row.route)&&row.route.length===steps.length+1,'中的路径必须为每个行程区间指定起点、终点');
      valid(steps.every((s,i)=>!i||s.start>=steps[i-1].end),'中同一任务的行程不可重叠');
      const route=row.route.map(idOf);
      valid(route.every((s,i)=>stopIds.has(s)&&(!i||s!==route[i-1])),'包含未知站点或连续相同的站点');
      const out={task,route};
      if(row.presentFrom!=null){
        const v=row.presentFrom;
        valid(Number.isFinite(v)&&v>=release&&v<=steps[0].start,'的始点就位时间需介于任务释放和首次出发之间');
        out.presentFrom=v;
      }
      return out;
    });
    return {unit:value.unit.trim(),stops,paths};
  }

  function available(d,p){
    return p.spacetime?true:'需要在当前方案的 spacetime 中提供站点坐标和任务路线。';
  }
  function options(d,p){
    const rows=p.spacetime?.paths||[],n=rows.length;
    const pages=Array.from({length:Math.ceil(n/pageSize)},(_,i)=>({
      value:i?'group'+(i+1):'all',label:n<=pageSize?'全部路线':`路线 ${i*pageSize+1}–${Math.min(n,(i+1)*pageSize)} / ${n}`
    }));
    return [...pages,{value:'focus',label:'仅选中任务'}];
  }

  // Convert interval endpoints into timed visits. An absent presentFrom means
  // the location before the first departure is unknown, not a measured wait.
  function tracks(plan,ids){
    const {paths,stops}=plan.spacetime;
    const position=new Map(stops.map(s=>[s.id,s.position]));
    return paths.filter(row=>ids.has(row.task)).map(row=>{
      const steps=plan.lookup.get(row.task).steps;
      const visits=row.route.map((stop,i)=>{
        const arrival=i?steps[i-1].end:row.presentFrom??null;
        const departure=steps[i]?.start??null;
        const dwell=arrival!=null&&departure!=null?departure-arrival:null;
        return {stop,position:position.get(stop),arrival,departure,dwell};
      });
      return {task:row.task,visits,start:visits[0].departure,end:visits.at(-1).arrival};
    });
  }

  function compare(current,other,stops){
    const before=new Map(other.map(t=>[t.task,t]));
    const arrivals=t=>new Map(t?.visits.slice(1).map(s=>[s.stop,s.arrival]));
    return current.map(t=>{
      const ref=before.get(t.task),u=arrivals(ref),v=arrivals(t);
      const final=t.visits.at(-1).stop,same=ref?.visits.at(-1).stop===final;
      const cells=stops.map(({id})=>{
        const a=u.get(id)??null,b=v.get(id)??null;
        return {stop:id,before:a,after:b,delta:a===null||b===null?null:b-a};
      });
      return {task:t.task,final,before:same?ref.end:null,after:t.end,delta:same?t.end-ref.end:null,cells};
    });
  }

  function draw(ctx){
    const {d,p,q,narrow,W,top,tr,time,unit,clock,name,focus,info,
      text,line,circle,rect,head,grouped,check,fmt,short,signed,ink,mid,faint,blue,amber,o}=ctx;
    const record=p.spacetime,stops=record.stops;
    const matching=q?.spacetime&&q.spacetime.unit===record.unit&&q.spacetime.stops.length===stops.length
      &&q.spacetime.stops.every((s,i)=>s.id===stops[i].id&&s.position===stops[i].position);
    const choice=o.choice||'all';
    const idx=options(d,p).findIndex(a=>a.value===choice);
    check(idx!==-1,'未知路线分组，请重新选择。');
    const rows=choice==='focus'?record.paths.filter(t=>t.task===focus):
      record.paths.slice(idx*pageSize,(idx+1)*pageSize);
    check(rows.length,'该任务没有路线记录，请选择其他任务。');
    const ids=new Set(rows.map(t=>t.task));
    const now=tracks(p,ids),before=matching?tracks(q,ids):[];
    const dual=before.length>0;
    const compareRows=compare(now,before,stops);
    const selected=compareRows.find(r=>r.task===focus);
    const panels=dual?[{plan:q,paths:before},{plan:p,paths:now}]:[{plan:p,paths:now}];
    info.spacetime={
      unit:record.unit,stops,scope:Array.from(ids),comparison:dual?compareRows:[],
      panels:panels.map(({plan,paths})=>({id:plan.id,paths}))
    };
    const stamp=t=>time(t)+(d.origin==null?' '+unit:'');
    const deltaLabel=v=>v==null?'—':signed(v);
    const describe=r=>r.delta===0?'到达时刻不变':`到达${r.delta>0?'推迟':'提前'} ${fmt(Math.abs(r.delta))} ${unit}`;
    const summary=[];
    if(dual){
      if(selected?.delta!=null)summary.push(`${selected.task} 在 ${selected.final} ${describe(selected)}`);
      const other=compareRows.filter(r=>r!==selected&&r.delta!=null).sort((a,b)=>b.delta-a.delta)[0];
      if(other&&other.delta>0)summary.push(`${other.task} 在 ${other.final} ${describe(other)}`);
      if(!summary.length)summary.push('同一站点取最后一次到达时刻，按当前方案减参照方案计算');
    }else if(q)summary.push('参照方案缺少相同坐标轴或匹配路线，仅显示当前方案');
    if(rows.length!==record.paths.length)summary.push(`显示 ${rows.length} / ${record.paths.length} 条路线`);
    if(!selected&&focus!=null)summary.push('选中任务不在本组路线内');
    if(!summary.length)summary.push(`当前显示 ${rows.length} 条路线`);
    info.summary=summary.join('，')+'。';
    head(tr('时空演化图','Time–distance plot'),tr(`${rows.length} 条路线`,rows.length===1?'1 route':`${rows.length} routes`));

    const rowTop=top+9;
    function key(x,color,down,label){
      line(x,rowTop-5,x+31,rowTop-5,color,2.4,down?'7 4':'');
      if(down)rect(x+12,rowTop-8.5,7,7,'white',color,1.8);
      else circle(x+15.5,rowTop-5,4,color,'white',1);
      text(x+40,rowTop,label,14,ink);
    }
    key(narrow?13:62,blue,false,tr('正向','Forward'));
    key(narrow?135:292,amber,true,tr('反向','Reverse'));
    text(W-(narrow?15:42),rowTop,tr('水平段表示停留','Level lines show dwell'),14,mid,400,'end');
    const lo=stops[0].position,hi=stops.at(-1).position;
    const side=dual&&!narrow,panelW=side?(W-16)/2:W;
    const h=narrow?154:181;
    const padR=Math.max(32,...stops.map(s=>fmt(s.position).length*8.5+11));
    function panel({plan,paths},i){
      const left=side?i*(panelW+16):0;
      const y0=rowTop+36+(i&&!side?h+116:0);
      const l=left+72,r=left+panelW-padR,t=y0+36,b=t+h;
      const X=v=>l+(r-l)*v/d.horizon,Y=v=>b-(v-lo)*h/(hi-lo);
      const chosen=paths.find(route=>route.task===focus);
      const title=(dual?(i?'(b)  ':'(a)  '):'')+name(plan);
      text(left+12,y0,title,16,ink,700);
      if(chosen)text(r,y0,short(chosen.task,7)+'   '+tr('到达 ','Arr. ')+stamp(chosen.end),14,ink,400,'end');
      const axis=tr('位置','Position')+' ('+short(record.unit,6)+')';
      text(0,0,axis,15,ink,400,'middle',` transform="translate(${left+17} ${(b+t)/2}) rotate(-90)"`);
      const tickCount=Math.max(2,Math.floor((r-l)/64));
      const candidates=d.origin==null?[]:[1,2,5,10,15,20,30,60,90,120,180,360,720,1440];
      const step=candidates.find(v=>v>=d.horizon/tickCount)||ctx.stepSize(d.horizon/tickCount);
      const offset=(step-((d.origin||0)%step));
      const ticks=[0];
      for(let j=0;j<tickCount+1;j++){
        const x=offset+j*step;
        if(x>=d.horizon)break;
        const gap=Math.max(43,Math.max(time(x).length,time(d.horizon).length)*8.7+9);
        if(X(x)-X(ticks.at(-1))>gap&&r-X(x)>gap)ticks.push(x);
      }
      ticks.push(d.horizon);
      for(const v of ticks){
        const xx=X(v);
        line(xx,t,xx,b,faint,1,'3 4');
        const align=time(v).length>6?(v===0?'start':v===d.horizon?'end':'middle'):'middle';
        text(xx,b+39,time(v),14,mid,400,align);
      }
      text((l+r)/2,b+61,clock,15,ink,400,'middle');
      let last=b+50;
      stops.forEach(({id,position},index)=>{
        const y=Y(position);
        if(index!==stops.length-1&&(last-y<20||y-t<20))return;
        last=y;line(l,y,r,y,'#bdc7cf',1);
        text(l-9,y+5,short(id,3.8),14,ink,600,'end');
        text(r+5,y+5,fmt(position),14,mid);
      });
      const labels=[];

      const ordered=[...paths].sort((a,b)=>Number(b.task===focus)-Number(a.task===focus));
      for(const row of ordered){
        const last=row.visits.at(-1),x=X(row.end),y=Y(last.position),code=short(row.task,5.4);
        const w=Array.from(code).reduce((sum,c)=>sum+(c.charCodeAt(0)>255?15:9),0)+5;
        const tx=Math.min(r-w/2,Math.max(l+w/2,x)),above=y<(t+b)/2,ty=y+(above?-12:20);
        if(last.position!==hi&&last.position!==lo)continue;
        if(labels.some(a=>Math.abs(a.tx-tx)<(w+a.w)/2&&Math.abs(ty-a.ty)<20))continue;
        labels.push({tx,ty,w,task:row.task,code});
      }
      for(const row of ordered.reverse()){
        const active=row.task===focus;
        const visits=row.visits;
        const lw=active?3.5:2.2;
        const mark=(x,y,reverse)=>{
          if(reverse)rect(x-2.2,y-2.2,4.4,4.4,'white',amber,1.35);
          else circle(x,y,2.8,blue,'white',1);
        };
        for(let j=0;j<visits.length;j++){
          const v=visits[j],next=visits[j+1],y=Y(v.position);
          if(v.dwell>0){
            const x0=X(v.arrival),x1=X(v.departure);
            const tip=`${row.task} · ${v.stop} · ${stamp(v.arrival)} – ${stamp(v.departure)} · ${tr('停留','Dwell')} ${fmt(v.dwell)} ${unit}`;
            grouped([row.task],tip,()=>{
              if(j===0)line(x0,y-4,x0,y+4,ink,1.7);
              line(x0,y,x1,y,ink,active?3.5:2.6);
              line(x0,y,x1,y,'transparent',10);
            });
          }
          if(!next)continue;
          const reverse=next.position<v.position,c=reverse?amber:blue;
          const x0=X(v.departure),x1=X(next.arrival),y1=Y(next.position);
          const tip=`${row.task} · ${v.stop} ${stamp(v.departure)} → ${next.stop} ${stamp(next.arrival)}`;
          grouped([row.task],tip,()=>{
            line(x0,y,x1,y1,'transparent',10);
            line(x0,y,x1,y1,c,lw,reverse?'8 4':'');
            mark(x0,y,reverse);mark(x1,y1,reverse);
            if(active&&j===visits.length-2)circle(x1,y1,6.7,'none',ink,1.4);
          });
        }
      }
      labels.forEach(({task,tx,ty,code})=>grouped([task],task,()=>text(tx,ty,code,14,ink,task===focus?700:400,'middle')));
      return b+61;
    }
    const end=panels.map(panel).at(-1);
    if(!dual)return end+20;

    const y0=end+43;
    const labels=tr('末次到站时刻变化','Last arrival shifts')+' ('+unit+')';
    line(12,end+17,W-12,end+17,faint);
    text(12,y0,'(c)  '+labels,16,ink,700);
    text(W-15,y0,tr('当前 − 参照','Current − reference'),14,mid,400,'end');
    // Compare by coordinate and station ID, not by whichever train arrives first.
    // Dense routes use the comparable final stop instead of clipped columns.
    const compact=stops.length>(narrow?6:9);
    const x0=narrow?89:122,x1=narrow?W-19:W-227;
    const gridCols=compact?4:stops.length,dx=(x1-x0)/gridCols;
    const x=i=>x0+(i+.5)*dx;
    const hdr=y0+27;
    text(narrow?19:27,hdr,tr('任务','Task'),14,mid);
    const heads=compact?[tr('终点','End'),tr('参照','Ref.'),tr('当前','Current'),tr('变化','Shift')]:stops.map(s=>s.id);
    heads.forEach((v,i)=>text(x(i),hdr,short(v,dx/15-1),14,mid,400,'middle'));
    const endLabel=tr('末站到达时刻','Final arrival')+(d.origin==null?' ('+unit+')':'');
    if(!narrow)text(W-118,hdr,compact?tr('末站变化方向','Change at endpoint'):endLabel,14,mid,400,'middle');
    const height=26;
    compareRows.forEach((row,j)=>{
      const y=hdr+21+j*height,isFocus=row.task===focus;
      grouped([row.task],row.task+' · '+row.final+'   '+(row.before==null?'—':stamp(row.before))+' → '+stamp(row.after),()=>{
        text(narrow?19:27,y+5,short(row.task,narrow?4:6),14,ink,isFocus?700:400);
        if(isFocus)rect(narrow?9:16,y-8,3,16,ink);
        const deltaCell=(delta,i)=>{
          const bg=delta===null?'#f3f4f5':delta<0?'#d5eaf7':delta>0?'#fbe2d0':'#e7ecf0';
          rect(x0+i*dx+1,y-height/2+1,dx-2,height-2,bg);
          text(x(i),y+5,deltaLabel(delta),14,ink,delta?700:400,'middle');
        };
        if(compact){
          [short(row.final,4),row.before==null?'—':time(row.before),time(row.after)].forEach((value,i)=>text(x(i),y+5,value,14,ink,400,'middle'));
          deltaCell(row.delta,3);
        }else row.cells.forEach(({delta},i)=>deltaCell(delta,i));
        if(!narrow){
          const pair=(row.before==null?'—':time(row.before))+' → '+time(row.after);
          const change=row.delta==null?'—':row.delta===0?tr('不变','Unchanged'):row.delta<0?tr('提前','Earlier'):tr('推迟','Later');
          text(W-118,y+5,compact?change:pair,14,ink,isFocus?700:400,'middle');
        }
      });
    });
    const foot=hdr+height*compareRows.length+34;
    text(W/2,foot,tr('负值表示提前，正值表示推迟。横杠表示无匹配到站。','Negative = earlier, positive = later, dash = unpaired'),14,mid,400,'middle');
    return foot+18;

  }
  methods.spacetime={
    name:'时空演化',sample:'rail',optionLabel:'显示路线',
    help:'横轴为时间，纵轴为给定线路位置。斜线连接区间两端，水平段表示已记录的停留。正反向由坐标增减定义。点击路线可追踪同一任务。',
    seed,normalize,available,options,draw
  };
})(globalThis.Scope ||= {});

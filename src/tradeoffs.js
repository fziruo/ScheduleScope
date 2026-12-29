(function tradeoffs(S){
  'use strict';
  const methods=S.methods ||= {};
  const sum=values=>values.reduce((a,b)=>a+b,0);
  const sampleChoices=d=>{
    const choices=[{value:'mean',label:'工期 × 平均时延'},{value:'p95',label:'工期 × P95 时延'}];
    if(d.tasks.some(t=>t.due!=null)){
      choices.push({value:'tardy',label:'工期 × 累计逾期时长'},{value:'late',label:'工期 × 逾期任务数'});
      if(d.tasks.filter(t=>t.due!=null).every(t=>t.value!=null))choices.push({value:'loss',label:'工期 × 逾期损失的价值'});
    }
    return choices;
  };
  // The front is relative to supplied, complete, conflict-free plans only.
  function candidates(d,p,q,limit=Infinity){
    const valid=[];
    for(const raw of d.plans){
      const plan=raw.id===p.id?p:raw.id===q?.id?q:S.analyze(d,raw);
      if(!plan.conflicts.size&&plan.entries.every(t=>t.end!=null))valid.push(plan);
      if(valid.length===limit)break;
    }
    return valid;
  }
  function frontier(d,p,q,key){
    const start=Math.min(...d.tasks.map(t=>t.release));
    const pts=candidates(d,p,q).map(z=>{
      const m=S.metrics(d,z),late=z.entries.filter(t=>t.status==='late');
      const y={mean:m.mean,p95:m.p95,tardy:sum(late.map(t=>t.end-t.due)),late:late.length,loss:sum(late.map(t=>t.value??0))}[key];
      const x=Math.max(...z.entries.map(t=>t.end))-start;
      return {id:z.id,name:z.name,x,y};
    });
    const groups=new Map();
    for(const pt of pts){
      const key=pt.x+','+pt.y;
      if(!groups.has(key))groups.set(key,{...pt,ids:[]});
      groups.get(key).ids.push(pt.id);
    }
    const points=[...groups.values()].sort((a,b)=>a.x-b.x||a.y-b.y);
    const front=points.filter(a=>!points.some(b=>b.x<=a.x&&b.y<=a.y&&(b.x<a.x||b.y<a.y)));
    return {points,front,examined:pts.length,count:sum(front.map(a=>a.ids.length)),key};
  }
  function extent(values,count,stepSize,integral=false){
    const a=Math.min(...values),b=Math.max(...values),gap=b-a||Math.max(1,b*.2);
    const delta=Math.max(integral?1:0,stepSize(gap/count));
    const low=Math.max(0,Math.floor((a-gap*.07)/delta)*delta),high=Math.ceil((b+gap*.07)/delta)*delta;
    return {low,high,ticks:Array.from({length:Math.round((high-low)/delta)+1},(_,i)=>+(low+i*delta).toPrecision(9))};
  }
  function tradePlot(ctx){
    const {d,p,q,tr,word,unit,name,info,short,check,text,line,rect,circle,path,head,esc,el,W,top,narrow,
      stepSize,fmt,o,ink,mid,faint,blue,amber}=ctx;
    const key=o.choice||'mean';
    check(sampleChoices(d).some(k=>k.value===key),'请选择有数据支持的第二个目标。');
    const stats=frontier(d,p,q,key),{points,front}=stats;
    info.frontier=stats;
    const names={
      mean:tr('平均时延','Mean latency'),p95:tr('P95 时延','P95 latency'),
      tardy:tr('累计逾期时长','Total tardiness'),late:tr('逾期任务数','Late tasks'),loss:tr('逾期价值损失','Lost value')
    };
    const metric=names[key],u=['loss','late'].includes(key)?'':` (${unit})`;
    const active=points.find(a=>a.ids.includes(p.id));
    const labels=tr('工期','Makespan')+' ('+unit+')';
    const xExt=extent(points.map(a=>a.x),6,stepSize),yExt=extent(points.map(a=>a.y),6,stepSize,key==='late');
    const l=narrow?73:86,r=narrow?W-28:W-301,t=top+57,b=t+(narrow?282:340);
    const X=v=>l+10+(r-l-20)*(v-xExt.low)/(xExt.high-xExt.low);
    const Y=v=>b-10-(b-t-20)*(v-yExt.low)/(yExt.high-yExt.low);
    head(tr('调度解空间','Schedule trade-offs'),tr('可比较方案','Valid plans')+'   '+stats.examined+' / '+d.plans.length);
    function mark(x,y,front,selected,small=false){
      if(front)path([[x,y-6.4],[x+6.4,y],[x,y+6.4],[x-6.4,y]],'white',1,blue);
      else circle(x,y,small?4.5:5.1,'white','#7a8994',1.7);
      if(selected)circle(x,y,9.3,'none',amber,2.2);
    }
    const legend=[[true,false,tr('非支配解','Non-dominated')],[false,false,tr('被支配解','Dominated')],[false,true,tr('当前方案','Selected')]];
    legend.forEach(([f,s,label],i)=>{
      const x=24+i*(narrow?146:190);
      mark(x,top+11,f,s,true);text(x+17,top+16,label,14,ink);
    });
    for(const v of xExt.ticks){
      const x=X(v);
      line(x,t,x,b,faint,.95);
      line(x,b,x,b+5,ink);
      text(x,b+22,fmt(v),14,mid,400,'middle');
    }
    for(const v of yExt.ticks){
      const y=Y(v);
      line(l,y,r,y,faint,.95);
      line(l-5,y,l,y,ink);
      text(l-10,y+5,fmt(v),14,mid,400,'end');
    }
    line(l,b,r,b,ink,1.2);line(l,t,l,b,ink,1.2);
    text((l+r)/2,b+48,labels,15,ink,500,'middle');
    text(0,0,metric+u,15,ink,500,'middle',` transform="translate(19 ${(t+b)/2}) rotate(-90)"`);
    const steps=front.flatMap((a,i)=>i?[[X(a.x),Y(front[i-1].y)],[X(a.x),Y(a.y)]]:[[X(a.x),Y(a.y)]]);
    if(steps.length>1)path(steps,blue,1.65,'none','5 4');
    const isFront=a=>front.includes(a);
    function pick(a,render){
      const ids=a.ids;
      el.push(`<g data-solutions="${esc(JSON.stringify(ids))}"><title>${esc(ids.join(', ')+' · '+fmt(a.x)+' / '+fmt(a.y))}</title>`);
      render();el.push('</g>');
    }
    for(const a of [...points].sort((a,b)=>+(a===active)-+(b===active)||+isFront(a)-+isFront(b))){
      const x=X(a.x),y=Y(a.y);
      pick(a,()=>{mark(x,y,isFront(a),a===active);circle(x,y,9,'transparent');});
    }
    const left=narrow?20:r+41,right=W-20,yy=narrow?b+92:t-10;
    const sub=tr('非支配方案','Non-dominated plans');
    text(left,yy,sub,16,ink,700);
    text(right,yy,`${stats.count} / ${stats.examined}`,15,blue,700,'end');
    const cap=narrow?7:9;
    const rows=front.length<=cap?front:front.slice(0,cap-1).concat(front.at(-1));
    line(left,yy+13,right,yy+13,faint);
    const h=yy+36,x2=left+(right-left)*.57;
    text(left,h,tr('方案','Plan'),14,mid);
    text(x2,h,tr('工期','Span'),14,mid,400,'end');
    text(right,h,({mean:tr('均值','Mean'),p95:'P95',late:tr('逾期','Late'),loss:tr('损失','Loss'),tardy:tr('逾期时长','Tardiness')})[key],14,mid,400,'end');
    rows.forEach((a,i)=>{
      const y=h+28*(i+1),selected=a===active;
      const c=selected?blue:ink;
      pick(a,()=>{
        rect(left-6,y-18,right-left+12,25,selected?'#e7f2fc':'transparent');
        text(left,y,short(word(a.name),6)+(a.ids.length>1?' ×'+a.ids.length:''),14,c,selected?700:400);
        text(x2,y,fmt(a.x),14,c,500,'end');text(right,y,fmt(a.y),14,c,500,'end');
      });
    });
    let bottom=h+rows.length*28;
    if(rows.length<front.length){
      text(left,bottom+24,tr('仅列前几组及末组','First groups and last group shown'),14,mid);bottom+=24;
    }
    bottom=Math.max(bottom,narrow?0:b-45);
    const footY=bottom+32;
    line(left,footY-15,right,footY-15,faint);
    text(left,footY+6,tr('两个目标均越小越好','Both objectives are minimized'),14,ink,500);
    text(left,footY+29,tr('已排除不完整或冲突方案','Excluded plans')+'  '+(d.plans.length-stats.examined),14,mid);
    info.summary=`${stats.examined} 套可比方案中有 ${stats.count} 套非支配方案。`+
      (active?`当前 ${p.name} 的工期为 ${fmt(active.x)} ${unit}，${names[key]}为 ${fmt(active.y)}${u?' '+unit:''}。`:'当前方案不完整或存在资源冲突，已排除。');
    return Math.max(b+70,footY+52);
  }
  methods.frontier={
    name:'调度解空间',sample:'flow',optionLabel:'目标组合',options:sampleChoices,
    help:'每个点是一组目标值，越靠左下越好。菱形表示在当前候选集中没有另一套方案两个指标都不差且至少一项更好。点图中标记或表格行切换方案，重合点可轮换。虚线仅连接前沿，不表示中间点可行。',
    available:(d,p,q)=>!d.traceOnly&&d.plans.length>=2&&candidates(d,p,q,2).length>=2?true:'需要至少两套完成全部任务且没有资源冲突的方案，单纯执行轨迹不足以比较目标。',
    draw:tradePlot
  };

  function deltaPlot(ctx){
    const {p,q,focus,d,unit,o,info,tr,fmt,name,short,head,W,top,narrow,text,rect,line,circle,path,grouped,stepSize,
      blue,amber,ink,mid,faint,check}=ctx;
    const field=o.choice||'end';
    const choices={end:tr('完成时间','Completion'),start:tr('首次开工','First start'),wait:tr('累计等待','Total waiting')};
    check(Object.hasOwn(choices,field),'差异指标不支持');
    const pairs=p.entries.map(t=>{
      const a=q.lookup.get(t.id)[field],b=t[field];
      return {id:t.id,a,b,delta:a==null||b==null?null:a-b};
    });
    const valid=pairs.filter(a=>a.delta!=null).sort((a,b)=>b.delta-a.delta||a.id.localeCompare(b.id));
    const pos=valid.filter(z=>z.delta>0),neg=valid.filter(z=>z.delta<0),ties=valid.length-pos.length-neg.length;
    const limit=narrow?23:28;
    const visible=valid.length<=limit?valid.slice():valid.slice(0,Math.floor(limit/2)).concat(valid.slice(-Math.floor(limit/2)));
    const sel=valid.find(a=>a.id===focus);
    if(sel&&!visible.includes(sel))visible.push(sel);
    visible.sort((a,b)=>b.delta-a.delta);
    info.difference={field,pairs,improved:pos.length,worse:neg.length,ties,omitted:pairs.length-valid.length,visible:visible.map(a=>a.id)};
    const more=valid.length>visible.length;
    const total=sum(valid.map(a=>a.delta));
    const r=narrow?W-31:W-227,l=narrow?104:139,span=(r-l)/2,z=l+span;
    const hi=Math.max(...valid.map(a=>Math.abs(a.delta)))||1;
    const inc=stepSize(hi/(narrow?2.9:4)),end=Math.ceil(hi/inc)*inc;
    const X=v=>z+span*v/end;
    const y0=top+85,dy=visible.length>14?24:32,bot=y0+visible.length*dy;
    const limited=valid.length!==pairs.length;
    head(tr('方案差异','Plan differences'),tr('参照值减当前值','Reference minus current'));
    const lab=tr('改善','Improved'),bad=tr('变差','Worse'),same=tr('不变','Unchanged');
    text(14,top+10,short(name(q)+' → '+name(p),narrow?21:34),15,ink,700);
    text(W-16,top+10,`n = ${valid.length}${limited?' / '+pairs.length:''}`,14,mid,400,'end');
    text(l,top+47,'←  '+bad+'  '+neg.length,14,amber,700);
    text(z,top+47,same+'  '+ties,14,mid,400,'middle');
    text(r,top+47,lab+'  '+pos.length+'  →',14,blue,700,'end');
    text(l-14,y0-9,tr('任务','Task'),14,mid,500,'end');
    const aCol=W-124,bCol=W-22;
    if(!narrow){
      text(aCol,y0-9,tr('参照','Ref.'),14,mid,400,'end');
      text(bCol,y0-9,tr('当前','Current'),14,mid,400,'end');
    }
    for(let j=-Math.round(end/inc);j<=Math.round(end/inc);j++){
      const v=j*inc,x=X(v);
      line(x,y0,x,bot,j===0?ink:faint,j===0?1.4:1);
      text(x,bot+20,(v>0?'+':'')+fmt(v).replace('-','−'),14,ink,400,'middle');
    }
    visible.forEach((a,i)=>{
      const v=a.delta,positive=v>0,x=X(v),y=y0+(i+.5)*dy;
      const label=(positive?'+':v<0?'−':'')+fmt(Math.abs(v));
      const c=v===0?mid:positive?blue:amber;
      grouped([a.id],a.id+'   '+fmt(a.a)+' → '+fmt(a.b)+' '+unit,()=>{
        if(a.id===focus)rect(7,y-dy*.43,W-14,dy*.86,'#edf3f8');
        text(l-14,y+5,short(a.id,narrow?5.8:7.8),14,ink,a.id===focus?700:400,'end');
        if(v){
          const after=v>0,tw=label.length*8+11,inside=(after?r-x:x-l)<tw-5&&Math.abs(x-z)>tw;
          rect(Math.min(x,z),y-6,Math.abs(x-z),12,c);
          text(x+((after!==inside)?7:-7),y+4.6,label,14,inside?'white':ink,inside?700:400,after!==inside?'start':'end');
        }else circle(z,y,3.6,'white',mid,1.7);
        if(!narrow){
          text(aCol,y+5,fmt(a.a),14,mid,400,'end');
          text(bCol,y+5,fmt(a.b),14,ink,400,'end');
        }
        rect(l-10,y-dy*.42,r-l+10,dy*.84,'transparent');
      });
    });
    line(z,y0,z,bot,mid,1);
    line(l,bot,r,bot,ink);
    const metric=choices[field];
    text(z,bot+46,metric+tr('改善量',' gain')+' ('+unit+')',15,ink,500,'middle');
    if(more)text(W/2,bot+72,tr('仅显示两端与所选任务，统计含全部可比任务','Extremes and selection shown. Counts use all pairs.'),14,mid,400,'middle');
    info.summary=`${pos.length} 项改善，${neg.length} 项变差，${ties} 项不变。${valid.length} 项合计${total>=0?'减少':'增加'} ${fmt(Math.abs(total))} ${unit}。`+
      (limited?`另有 ${pairs.length-valid.length} 项缺少一侧或两侧记录。`:'')+
      ((p.conflicts.size||q.conflicts.size)?'方案含资源冲突，结果仅供诊断。':'');
    return bot+(more?93:68);
  }
  methods.difference={
    name:'方案差异',sample:'compute',optionLabel:'比较指标',
    options:()=>[{value:'end',label:'完成时间'},{value:'wait',label:'累计等待'},{value:'start',label:'首次开工'}],
    available:(d,p,q)=>!d.traceOnly&&q&&p.entries.some(t=>t.end!=null&&q.lookup.get(t.id).end!=null)?true:'需要两套方案及共同完成的任务。执行轨迹不能推断交付改善。',
    help:'每行一项任务。改善量等于参照减当前，右侧正值表示提前或少等。双栏右侧列出两套方案的原值，时刻以场景起点为零。未排程任务单独计数。点击条形可追踪任务。',
    draw:deltaPlot
  };
})(globalThis.Scope ||= {});

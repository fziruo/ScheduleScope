(function capacity(S){
  'use strict';
  const methods=S.methods ||= {};
  const white='#ffffff',idle='#e7edf1',active='#156784',warn='#efb96a',dim='#44566b';
  const sum=(xs,f)=>xs.reduce((a,x)=>a+f(x),0);
  const rounded=x=>+x.toPrecision(6);

  // Process simultaneous ends and starts as one atomic transition, using [start,end).
  // Conflict is a state, not additional consumption of a unit-capacity resource.
  function resourceState(id,events,horizon){
    const boundaries=new Map(),open=new Set(),spans=[],changes=[];
    const at=t=>{
      if(!boundaries.has(t))boundaries.set(t,{starts:[],ends:[]});
      return boundaries.get(t);
    };
    at(0);at(horizon);
    for(const a of events){at(a.start).starts.push(a);at(a.end).ends.push(a);}
    const totals={idle:0,busy:0,conflict:0,acquire:0,release:0,handoff:0};
    let prev=0;
    const owner=()=>open.size===1?open.values().next().value.task:null;
    for(const [t,boundary] of [...boundaries].sort((a,b)=>a[0]-b[0])){
      const previous=open.size,from=owner();
      if(t>prev){
        const status=previous===0?'idle':previous===1?'busy':'conflict';
        totals[status]+=t-prev;
        const last=spans.at(-1);
        if(last&&last.status===status&&last.task===from)last.end=t;
        else spans.push({start:prev,end:t,status,task:from});
      }
      for(const a of boundary.ends)open.delete(a);
      for(const a of boundary.starts)open.add(a);
      const to=owner();
      let mode;
      if(!previous&&open.size)mode='acquire';
      else if(previous&&!open.size)mode='release';
      else if(from!==null&&to!==null&&from!==to)mode='handoff';
      if(mode){
        changes.push({at:t,mode,from,to});
        totals[mode]++;
      }
      prev=t;
    }
    return {id,spans,changes,...totals};
  }
  function normalizeProbe(raw,p,d){
    const seen=new Set(),resources=new Set(d.resources.map(r=>r.id)),ids=new Set();
    S.check(Array.isArray(raw?.groups)&&raw.groups.length>0&&raw.groups.length<=resources.size,'资源碎片图需要资源分组');
    const groups=raw.groups.map(group=>{
      const id=group?.id;
      S.check(typeof id==='string'&&id.trim()===id&&id.length>0&&id.length<=32&&!ids.has(id),'资源组 ID 不合法或有重复');
      ids.add(id);
      S.check(Array.isArray(group.resources)&&group.resources.length>0&&group.resources.length<=resources.size,'资源组成员不能为空或超出范围');
      const members=group.resources.map(r=>{
        S.check(resources.has(r)&&!seen.has(r),'资源组成员不存在或重复');
        seen.add(r);return r;
      });
      return {id,resources:members};
    });
    S.check(seen.size===resources.size,'资源分组必须覆盖全部资源且不重复');
    const limit=Math.max(...groups.map(g=>g.resources.length));
    S.check(Number.isInteger(raw.demand)&&raw.demand>0&&raw.demand<=limit,'探测请求需为正整数，且不能超过最大资源组容量');
    S.check(raw.contiguous==null||typeof raw.contiguous==='boolean','contiguous 需为布尔值');
    return {groups,demand:raw.demand,contiguous:raw.contiguous===true};
  }
  function verdict(z,n){
    return z.total<n?'shortage':z.largest<n?'fragmented':'fit';
  }
  // An instantaneous counterfactual, never fed back into the schedule.
  function probePlan(plan,horizon,n){
    const {groups,contiguous}=plan.fragment;
    const delta=new Map([[0,[]],[horizon,[]]]);
    const change=(t,idx,v)=>{
      if(!delta.has(t))delta.set(t,[]);
      delta.get(t).push([idx,v]);
    };
    let idx=0;
    for(const group of groups)for(const id of group.resources){
      for(const a of plan.lanes.get(id)){
        change(a.start,idx,1);
        change(a.end,idx,-1);
      }
      idx++;
    }
    const levels=new Int32Array(idx),spans=[];
    const cuts=[...delta.keys()].sort((a,b)=>a-b);
    const totals={fit:0,fragmented:0,shortage:0};
    for(let j=0;j<cuts.length-1;j++){
      const start=cuts[j],end=cuts[j+1];
      for(const [i,v] of delta.get(start))levels[i]+=v;
      let total=0,largest=0,pos=0;
      for(const g of groups){
        let span=0;
        for(let i=0;i<g.resources.length;i++){
          if(!levels[pos++]){total++;span++;largest=Math.max(largest,span);}
          else if(contiguous)span=0;
        }
      }
      const last=spans.at(-1),status=verdict({total,largest},n);
      if(last&&last.total===total&&last.largest===largest)last.end=end;
      else spans.push({start,end,total,largest,status});
      totals[status]+=end-start;
    }
    return {id:plan.id,spans,...totals};
  }
  function timeAxis(ctx,l,r,t,b){
    const {d,narrow,line,text,time,unit,clock,mid,ink}=ctx;
    const x=t=>l+(r-l)*t/d.horizon;
    const maxLen=Math.max(time(0).length,time(d.horizon).length);
    const limit=Math.max(1,Math.min(narrow?5:10,Math.floor((r-l)/(maxLen*9+14))));
    let n=[10,8,6,5,4,3,2].find(v=>v<=limit&&d.horizon%v===0)||limit;
    if(d.origin!==null&&d.horizon<n)n=1;
    for(let i=0;i<=n;i++){
      const v=d.horizon*i/n;
      if(i&&i<n)line(x(v),t,x(v),b,'#e0e7eb',1);
      line(x(v),b,x(v),b+5,ink);
      text(x(v),b+21,time(v),14,mid,400,i===0?'start':i===n?'end':'middle');
    }
    line(l,b,r,b,ink);
    text((l+r)/2,b+44,clock,15,ink,500,'middle');
    return x;
  }
  function symbol(ctx,kind,x,y){
    const {path,line,circle,ink}=ctx;
    if(kind==='acquire')path([[x,y-6.5],[x-6,y+5],[x+6,y+5]],white,1.2,active);
    if(kind==='handoff')path([[x-5.8,y],[x,y-6.4],[x+5.8,y],[x,y+6.4]],white,1.2,ink);
    if(kind==='release')circle(x,y,4.6,white,active,2.1);
    if(kind==='conflict'){
      line(x-5,y-5,x+5,y+5,ink,1.9);
      line(x-5,y+5,x+5,y-5,ink,1.9);
    }
  }
  const stateSize=10;
  function stateOptions(d){
    if(d.resources.length<=stateSize)return [];
    return Array.from({length:Math.ceil(d.resources.length/stateSize)},(_,i)=>({
      value:String(i),label:`资源 ${i*stateSize+1}–${Math.min(d.resources.length,(i+1)*stateSize)}`
    }));
  }
  function drawState(ctx){
    const {d,plans,o,narrow,W,top,info,head,name,tr,short,text,line,rect,grouped,focus,ink,mid,time,fmt,check,unit}=ctx;
    const offset=Number(o.choice||0)*stateSize;
    check(Number.isInteger(offset/stateSize)&&offset>=0&&offset<d.resources.length,'资源范围无效');
    const rows=d.resources.slice(offset,offset+stateSize);
    const data=plans.map(plan=>({id:plan.id,name:plan.name,rows:rows.map(r=>resourceState(r.id,plan.lanes.get(r.id),d.horizon))}));
    info.state=data;
    head(tr('资源状态演化','Resource states'),d.resources.length>rows.length?
      tr('资源 ','Rows ')+(offset+1)+'–'+(offset+rows.length):tr('独占资源','Exclusive units'));
    const l=narrow?80:104,r=narrow?W-24:W-215,dy=narrow?31:39;
    const kinds=['acquire','release','handoff','conflict'];
    const labels=[tr('分配','Acquire'),tr('释放','Release'),tr('交接','Handoff'),tr('冲突','Conflict')];
    const note=tr('空闲','Idle');
    const xs=narrow?[22,123,226,337]:[26,161,295,437];
    kinds.forEach((kind,i)=>{
      symbol(ctx,kind,xs[i],top+2);text(xs[i]+13,top+7,labels[i],14,ink);
    });
    const keyY=top+(narrow?32:2);
    const keys=[[note,idle],[tr('占用','Busy'),active]];
    if(focus!=null&&data.some(a=>a.rows.some(r=>r.spans.some(s=>s.task===focus)))){
      keys.push([short(tr('选中 ','Task ')+focus,9),ink]);
    }
    keys.forEach(([lab,fill],i)=>{
      const x=narrow?16+i*124:535+102*i;
      rect(x,keyY-5,23,10,fill);
      text(x+30,keyY+5,lab,14,ink);
    });
    const showLegend=tr('交接','Handoffs');
    let y=keyY+43;
    data.forEach(({rows:laneRows},i)=>{
      const t=y+17,b=t+dy*rows.length+4;
      const x=timeAxis(ctx,l,r,t,b);
      const handoffs=sum(laneRows,a=>a.handoff),conflicts=sum(laneRows,a=>a.conflict);
      const busy=sum(laneRows,a=>a.busy+a.conflict)/(d.horizon*rows.length);
      text(16,y,name(plans[i]),16,ink,700);
      if(narrow){
        text(W-17,y,showLegend+' '+handoffs+'   ·   '+tr('占用 ','Busy ')+fmt(100*busy)+'%',14,mid,400,'end');
      }else{
        text(W-156,y,tr('占用率','Busy'),14,mid,400,'middle');
        text(W-64,y,showLegend,14,mid,400,'middle');
        text(r,y,tr('交接合计 ','Handoffs ')+handoffs+'    ·    '+tr('冲突时长 ','Conflict time ')+fmt(conflicts)+' '+unit,14,mid,400,'end');
      }
      laneRows.forEach((a,j)=>{
        const cy=t+dy*(j+.5),h=12;
        text(l-13,cy+4.8,short(rows[j].name,narrow?4.5:5.7),14,ink,500,'end');
        rect(l,cy-h/2,r-l,h,idle);
        for(const s of a.spans){
          if(s.status==='idle')continue;
          const start=x(s.start),w=x(s.end)-start,chosen=s.task!==null&&s.task===focus;
          if(s.status==='conflict'){
            rect(start,cy-h/2,w,h,warn);symbol(ctx,'conflict',start+w/2,cy);
          }else grouped([s.task],`${a.id} · ${s.task} · ${time(s.start)} – ${time(s.end)}`,()=>{
            rect(start,cy-h/2,w,h,chosen?ink:active);
            if(chosen)line(start,cy+12,start+w,cy+12,ink,1.7);
          });
        }
        // Keep exact horizontal times, alternating marker height for adjacent events.
        let stagger=0;
        a.changes.forEach((e,k)=>{
          const next=a.changes[k+1];
          if(k&&x(e.at)-x(a.changes[k-1].at)<13)stagger=-stagger;
          else stagger=next&&x(next.at)-x(e.at)<13?-5:0;
          const ids=[e.to,e.from].filter(v=>v!=null);
          const draw=()=>symbol(ctx,e.mode,x(e.at),cy+stagger);
          if(ids.length)grouped(ids,`${time(e.at)} · ${labels[kinds.indexOf(e.mode)]} · ${e.from||'–'} → ${e.to||'–'}`,draw);
          else draw();
        });
        if(!narrow){
          text(W-156,cy+5,(100*(a.busy+a.conflict)/d.horizon).toFixed(1)+'%',14,ink,500,'middle');
          text(W-64,cy+5,a.handoff,15,a.handoff?active:mid,600,'middle');
        }
      });
      y=b+81;
    });
    info.summary=(d.resources.length>rows.length?`仅统计第 ${offset+1}–${offset+rows.length} 个资源。`:'')+
      data.map(a=>`${a.name}共分配 ${sum(a.rows,r=>r.acquire)} 次，直接交接 ${sum(a.rows,r=>r.handoff)} 次，释放 ${sum(a.rows,r=>r.release)} 次`+
        (a.rows.some(r=>r.conflict)?`，冲突合计 ${rounded(sum(a.rows,r=>r.conflict))} 资源·${unit}`:'，无冲突')).join('。')+'。';
    return y-17;
  }

  const maxGroup=a=>Math.max(...a.groups.map(g=>g.resources.length));
  function heat(ctx,label,x,y,w,h){
    const {rect,line,ink}=ctx;
    const color={fit:active,fragmented:warn,shortage:idle}[label];
    rect(x,y,w,h,color);
    if(w<13)return;
    const m=x+w/2,b=y+h/2;
    if(label==='shortage')line(m-4,b,m+4,b,dim,1.6);
    if(label==='fit'){
      line(m-5,b,m-1,b+4,white,1.7);
      line(m-1,b+4,m+5,b-4,white,1.7);
    }
    if(label==='fragmented'){
      line(m-5,b+4,m-1,b-4,ink,1.6);
      line(m+1,b+4,m+5,b-4,ink,1.6);
    }
  }
  function drawFragment(ctx){
    const {d,p,q,o,W,top,narrow,tr,head,info,unit,ink,mid,blue,name,text,line,rect,path,check,fmt}=ctx;
    const a=p.fragment,max=maxGroup(a),n=Number(o.choice||a.demand);
    check(Number.isInteger(n)&&n>0&&n<=max,'探测需求超出可选范围');
    const compatible=q?.fragment&&q.fragment.contiguous===a.contiguous&&JSON.stringify(q.fragment.groups)===JSON.stringify(a.groups);
    const compared=compatible?[q,p]:[p];
    const data=compared.map(plan=>probePlan(plan,d.horizon,n));
    const listStart=Math.max(1,Math.min(n-2,max-5));
    const sizes=Array.from({length:Math.min(6,max)},(_,i)=>i+listStart);
    info.fragment={groups:a.groups,contiguous:a.contiguous,demand:n,sizes,plans:data};
    head(tr('资源碎片热图','Fragmentation'),tr('瞬时探测','Instant probe'));
    const legend=[['fit',tr('可放置','Fits')],['fragmented',tr('空闲分散','Fragmented')],['shortage',tr('总量不足','Insufficient')]];
    const l=narrow?61:89,r=W-(narrow?22:107);
    const legendY=top+5;
    legend.forEach(([status,label],i)=>{
      const x=narrow?[17,130,285][i]:[17,153,332][i];
      heat(ctx,status,x,legendY-12,26,16);
      text(x+34,legendY+1,label,14,ink);
    });
    const poolLabel=tr('同组','One group')+(a.contiguous?tr('连续',' · contiguous'):'');
    const profileY=narrow?legendY+29:legendY;
    text(narrow?17:527,profileY+1,poolLabel+'   ·   '+tr('探测需求 ','Probe size ')+n,15,ink,600);
    const keyY=profileY+31;
    const totalLabel=tr('空闲总数','Free units');
    const largestLabel=a.contiguous?tr('最长连续空闲','Longest free run'):tr('组内最大空闲数','Most free in one group');
    const keys=[[totalLabel,dim,'7 4'],[largestLabel,blue,'']];
    keys.forEach(([label,c,dash],i)=>{
      const x=(narrow?16:66)+i*(narrow?149:265);
      line(x,keyY-4,x+32,keyY-4,c,2.3,dash);
      text(x+41,keyY+1,label,14,mid);
    });
    let y=keyY+36;
    const cap=d.resources.length;
    data.forEach((plan,k)=>{
      const t=y+19,h=narrow?93:109,b=t+h,dh=narrow?23:26;
      const yHeat=b+40,baseline=yHeat+sizes.length*dh+6;
      const x=timeAxis(ctx,l,r,t,baseline);
      const yCount=v=>b-v*h/cap;
      const tickCount=Math.min(3,cap);
      const labels=Array.from({length:tickCount+1},(_,i)=>Math.round(cap*i/tickCount));
      text(15,y,name(compared[k]),16,ink,700);
      text(0,0,tr('资源数','Units'),14,mid,400,'middle',` transform="translate(17 ${t+h/2}) rotate(-90)"`);
      text(W-17,y,tr('空闲分散 ','Fragmented ')+fmt(plan.fragmented)+' '+unit+'   ·   '+(plan.fragmented/d.horizon*100).toFixed(1)+'%',14,ink,600,'end');
      for(const v of labels){
        line(l,yCount(v),r,yCount(v),v?'#d4dde3':mid,1);
        text(l-9,yCount(v)+4.5,v,14,mid,400,'end');
      }
      for(const e of plan.spans){
        if(e.status==='fragmented')rect(x(e.start),yCount(e.total),x(e.end)-x(e.start),yCount(e.largest)-yCount(e.total),'#fce9bd');
      }
      for(const field of ['largest','total']){
        const pts=plan.spans.flatMap(e=>[[x(e.start),yCount(e[field])],[x(e.end),yCount(e[field])]]);
        path(pts,field==='total'?dim:blue,2.4,'none',field==='total'?'7 4':'');
      }
      text(16,b+28,tr('请求规模','Request size'),14,mid,500);
      if(!narrow)text(W-48,b+28,tr('分散时长','Fragmented'),14,mid,500,'middle');
      for(let i=0;i<sizes.length;i++){
        const size=sizes[i],rowY=yHeat+i*dh,sel=size===n;
        text(l-11,rowY+dh/2+4.5,size,15,sel?ink:mid,sel?700:400,'end');
        if(sel)path([[l-43,rowY+dh/2-5],[l-36,rowY+dh/2],[l-43,rowY+dh/2+5]],ink,1,ink);
        // Merge identical verdicts without rounding away brief transitions.
        let start=0,duration=0;
        plan.spans.forEach((e,j)=>{
          const verdictNow=verdict(e,size);
          if(verdictNow==='fragmented')duration+=e.end-e.start;
          if(j===plan.spans.length-1||verdict(plan.spans[j+1],size)!==verdictNow){
            heat(ctx,verdictNow,x(start),rowY+1,x(e.end)-x(start),dh-2);
            start=e.end;
          }
        });
        if(sel)rect(l-.9,rowY+.4,r-l+1.8,dh-.8,'none',ink,1.4);
        if(!narrow)text(W-48,rowY+dh/2+5,fmt(duration)+' '+unit,14,sel?ink:mid,sel?700:400,'middle');
      }
      y=baseline+82;
    });
    const layout=a.groups.map(g=>g.id+' ['+g.resources.join(', ')+']').join('   ·   ');
    const brief=tr('资源组 ','Groups  ')+layout;
    if(ctx.short(brief,(W-34)/14)===brief){
      line(16,y-18,W-16,y-18,'#d8e1e9');
      text(W/2,y+5,brief,14,mid,400,'middle');
      y+=23;
    }else{
      text(W/2,y+1,tr('分组数 ','Groups ')+a.groups.length+'    ·    '+tr('资源总数 ','Resources ')+cap,14,mid,400,'middle');
      y+=19;
    }
    const summary=data.map((row,i)=>`${compared[i].name}可放置 ${rounded(row.fit)}、分散 ${rounded(row.fragmented)}、总量不足 ${rounded(row.shortage)} ${unit}`).join('。');
    info.summary=`瞬时探测 ${n} 个同组${a.contiguous?'连续':''}资源。${summary}。`+
      (q&&!compatible?'参照方案未提供相同拓扑，仅显示当前方案。':'')+'探测不解释实际排队原因。';
    return y;
  }

  methods.state={
    name:'资源状态演化',sample:'cpu',optionLabel:'资源范围',
    help:'每行记录一种资源的占用与空闲。三角为开始占用，圆圈为释放，菱形为没有空档的任务交接。交叉记号表示重叠冲突。点击非冲突区间可高亮任务。',
    available:()=>true,options:stateOptions,draw:drawState
  };
  methods.fragment={
    name:'资源碎片热图',sample:'hpc',optionLabel:'探测请求',
    help:'按同组约束探测此刻能否容纳额外请求。总量充足、组内放不下才计入分散。箭头行对应所选规模，统计全程时长，不考虑持续时间及预留。',
    seed(id,data){
      if(id!=='hpc')return;
      for(const p of data.plans)p.fragment={demand:2,contiguous:false,groups:[
        {id:'A',resources:['N1','N3','N5']},{id:'B',resources:['N2','N4','N6']}
      ]};
    },
    normalize:normalizeProbe,
    available:(d,p)=>p.fragment?true:'需要资源分组与探测需求（方案字段 fragment）。可打开超算回填示例。',
    options(d,p){
      if(!p.fragment)return [];
      const {demand}=p.fragment,limit=maxGroup(p.fragment);
      return [demand,...Array.from({length:limit},(_,i)=>i+1).filter(n=>n!==demand)].map(n=>({
        value:String(n),label:`同组${p.fragment.contiguous?'连续':''} ${n} 个资源`
      }));
    },
    draw:drawFragment
  };
})(globalThis.Scope ||= {});

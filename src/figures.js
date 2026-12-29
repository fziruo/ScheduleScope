// Pure figure renderer shared by the browser, offline build and CLI.
if(typeof module!=='undefined'&&module.exports){require('./engine.js');require('./paper.js');}
(function figures(S){
  "use strict";
  const {check}=S;
  const esc=v=>String(v??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const num=x=>+x.toFixed(3),fmt=n=>String(+n.toPrecision(5));
  const signed=n=>(n>0?'+':n<0?'−':'')+fmt(Math.abs(n));
  const short=(s,max)=>{
    let n=0,t='';
    for(const ch of String(s)){n+=ch.charCodeAt(0)>255?1:0.58;if(n>max)return t+'…';t+=ch;}
    return t;
  };
  const paper='white';
  const normal={ink:'#162b40',mid:'#485f72',faint:'#dae2e9',blue:'#245aa6',sea:'#007e83',amber:'#c24c13',
    colors:['#3475b9','#644aa5','#139e86','#ed9535','#bb4577','#6c7683'],
    pastel:['#d7e9fe','#e9e2fc','#ceefe7','#ffe4c3','#f7dce7','#dfe6ee']};
  const lex=new Map(Object.entries({
    '单步改选':'One-step change','短阶段优先':'SPT','剩余工时最短':'SRPT','最小裕量':'Least slack','最早到达优先':'Arrival order',
    '临界比优先':'Critical ratio','临近交付优先':'Fewest steps','等待补偿':'Wait credit','预计最早交付':'Ready + work',
    '最晚开工优先':'Due minus stage','截止与等待均衡':'Due + ready','高价值优先':'Highest value','价值密度优先':'Value density',
    '价值与时限均衡':'Value and due','价值与裕量均衡':'Value and slack','最短时间窗':'Shortest window','侧重等待时间':'Wait weighted',
    '裕量与等待均衡':'Slack and wait','预留后续工时':'Work reserve','长阶段补偿':'Long-stage credit',
    '流水车间排程':'Flow shop','切割':'Cutting','成形':'Forming','检验':'Inspection',
    '先到先服务':'FCFS','最早截止优先':'EDF','天文观测调度':'Astronomical observations','算力调度':'Compute scheduling',
    '请求上行':'Upload','模型推理':'Inference','后处理':'Post-processing','结果回传':'Return',
    '单星观测':'Observation','协同观测':'Joint observation','星上处理':'Processing','数据下传':'Downlink',
    'CPU 时间片调度':'CPU time slices','交互线程':'Interactive','后台线程':'Background','轮转 3 ms':'RR 3 ms',
    'GPU 多流流水线':'GPU streams','单流串行':'1 stream','三流并行':'3 streams',
    '传入显存':'Host to device','内核计算':'Kernel','传回主机':'Device to host',
    '超算作业回填':'HPC backfill','严格排队':'Strict FIFO','预留回填':'Backfill',
    '多节点作业':'Large job','预留作业':'Reserved job','短作业':'Small job',
    '作业车间调度':'Job shop','先就绪优先':'FIFO','短工序优先':'SPT','铣削':'Milling','车削':'Turning','磨削':'Grinding',
    '单线列车会让':'Single track','东行':'Eastbound','西行':'Westbound','E1 先过':'E1 first','W1 先过':'W1 first'
  }));
  const kinds={margin:'交付余量',queues:'等待队列',trajectory:'余量轨迹',parallel:'资源并行度',load:'资源利用率',timeline:'调度时间线',task:'任务对比'};

  // Merge overlaps on the same resource before counting simultaneously busy resources.
  // [start,end) intervals with simultaneous boundaries contribute a single net change.
  function concurrency(d,plan){
    const delta=new Map([[0,0],[d.horizon,0]]);
    const add=(at,n)=>delta.set(at,(delta.get(at)||0)+n);
    for(const lane of plan.lanes.values()){
      let until=-1;
      for(const {start,end} of lane){
        if(end<=until)continue;
        add(Math.max(until,start),1);add(end,-1);
        until=end;
      }
    }
    const spans=[],totals=Array(d.resources.length+1).fill(0);
    let active=0,last=0,peak=0,overlap=0,finish=0;
    for(const [at,change] of [...delta].sort((a,b)=>a[0]-b[0])){
      if(!change&&at!==d.horizon)continue;
      if(at>last){
        spans.push({start:last,end:at,count:active});
        totals[active]+=at-last;
        peak=Math.max(peak,active);
        if(active>=2)overlap+=at-last;
        if(active)finish=at;
      }
      active+=change;last=at;
    }
    return {name:plan.name,spans,totals,peak,overlap,finish};
  }

  const serial=t=>t.steps.length>0&&t.steps.every((a,i)=>!i||t.steps[i-1].end<=a.start);
  function margins(p,q){
    const bins=[[],[],[],[]],points=new Map();
    for(const t of p.entries){
      const b=q.lookup.get(t.id);
      if(t.end==null||b.end==null||t.due==null)continue;
      const x=t.due-b.end,y=t.due-t.end;
      const group=x<0?(y>=0?0:3):(y<0?1:2),key=x+','+y;
      if(!points.has(key))points.set(key,{x,y,group,ids:[]});
      points.get(key).ids.push(t.id);bins[group].push(t);
    }
    const totals=bins.map(ts=>ts.reduce((sum,t)=>sum+(t.value??0),0));
    return {bins,points:[...points.values()],totals,n:bins.flat().length};
  }
  // For matched serial jobs a gap belongs to the next stage. Coalesce all
  // simultaneous arrivals and departures before sampling the following interval.
  function queues(d,p,q){
    const fields=new Map(d.types.map((e,i)=>[e.id,i]));
    const pairs=p.entries.filter(t=>{
      if(!serial(t))return false;
      if(!q)return true;
      const b=q.lookup.get(t.id);
      if(!serial(b))return false;
      // A preempted single-stage job can have a different number of slices.
      const same=e=>e.kind===t.steps[0].kind;
      if(t.steps.every(same)&&b.steps.every(same))return true;
      return b.steps.length===t.steps.length&&t.steps.every((e,i)=>e.kind===b.steps[i].kind);
    });
    const lanes=(q?[q,p]:[p]).map(plan=>{
      const sums=d.types.map(()=>0),events=new Map(),gaps=[];
      const delta=(v,i,n)=>{
        if(!events.has(v))events.set(v,d.types.map(()=>0));
        events.get(v)[i]+=n;
      };
      delta(0,0,0);delta(d.horizon,0,0);
      for(const item of pairs){
        const t=plan.lookup.get(item.id);
        t.steps.forEach((e,i)=>{
          const k=fields.get(e.kind),left=i?t.steps[i-1].end:t.release;
          if(e.start<=left)return;
          delta(left,k,1);delta(e.start,k,-1);sums[k]+=e.start-left;
          gaps.push({start:left,end:e.start,task:t.id,k});
        });
      }
      let running=sums.map(()=>0),peak=0;
      const values=[...events].sort((a,b)=>a[0]-b[0]).map(([at,ds])=>{
        running=ds.map((n,i)=>n+running[i]);
        const bounds=[0];for(const n of running)bounds.push(bounds.at(-1)+n);
        peak=Math.max(peak,bounds.at(-1));
        return {at,bounds};
      });
      return {name:plan.name,values,sums,gaps,peak};
    });
    return {n:pairs.length,lanes};
  }
  function slack(t){
    const work=t.steps.reduce((w,e)=>w+e.end-e.start,0);
    let r=t.due-t.release-work,edge=t.release;
    const path=[[edge,r]];
    for(const a of t.steps){
      if(a.start>edge){r-=a.start-edge;path.push([a.start,r]);}
      path.push([a.end,r]);edge=a.end;
    }
    return path;
  }

  function build(d,p,q,o={}){
    const kind=o.kind||'margin',en=o.language==='en',dual=!!q;
    const method=Object.hasOwn(S.methods||{},kind)?S.methods[kind]:null;
    check(method||Object.hasOwn(kinds,kind),'图形类型不存在');
    if(method){
      const ok=method.available(d,p,q);
      check(ok===true,typeof ok==='string'?ok:'数据不足，无法绘制本图');
    }
    const print=o.style==='paper',gray=o.grayscale===true;
    check(o.style==null||['paper','screen'].includes(o.style),'出图样式应为 screen 或 paper');
    const widthMm=o.widthMm??(print?182:180);
    check((print?[88,88.9,180,182]:[88,180,240]).includes(widthMm),print?'论文图宽支持 88.9 或 182 mm，也兼容 88 和 180 mm':'图宽支持 88、180 或 240 mm');
    const narrow=widthMm<100,W=narrow?440:900,unitPt=widthMm*72/25.4/W;
    const {ink,mid,faint,blue,sea,amber,colors,pastel}=print?S.paperPalette:normal;
    const fontSize=n=>print?num((n<=14?8:n<=15?8.5:n<=17?9:10)/unitPt):n;
    const strokeWidth=n=>print&&n?num(Math.max(.5,n*unitPt)/unitPt):n;
    const tr=(cn,english)=>en?english:cn,word=s=>en?lex.get(s)||s:s;
    const time=v=>{
      if(d.origin===null)return fmt(+v.toFixed(5));
      const s=Math.round((v+d.origin)*60),pad=n=>String(n).padStart(2,'0');
      return (s>=86400?'D+'+Math.floor(s/86400)+' ':'')+pad(Math.floor(s/3600)%24)+':'+pad(Math.floor(s/60)%60)+(s%60?':'+pad(s%60):'');
    };
    const unit=d.unit,clock=d.origin===null?tr('时间','Time')+' ('+unit+')':tr('时刻','Clock time');
    const name=plan=>short(word(plan.name),narrow?9:15);
    const focus=o.focus==null?null:String(o.focus);
    const el=[],info={kind},desc=[];
    const header=o.showTitle??!print,top=header?63:19;
    let H=0;
    function text(x,y,s,size=15,color=ink,weight=400,anchor='start',extra=''){
      el.push(`<text x="${num(x)}" y="${num(y)}" font-size="${fontSize(size)}" fill="${color}" font-weight="${print?(weight>=600?700:400):weight}" text-anchor="${anchor}"${extra}>${esc(s)}</text>`);
    }
    function line(x,y,a,b,color=faint,lw=1,dash=''){
      el.push(`<line x1="${num(x)}" y1="${num(y)}" x2="${num(a)}" y2="${num(b)}" stroke="${color}" stroke-width="${strokeWidth(lw)}"${dash?` stroke-dasharray="${dash}"`:''}/>`);
    }
    function rect(x,y,w,h,fill,stroke='none',lw=1,r=0){
      el.push(`<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="${print?0:r}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth(lw)}"/>`);
    }
    function circle(x,y,r,fill,stroke='none',lw=1){
      el.push(`<circle cx="${num(x)}" cy="${num(y)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth(lw)}"/>`);
    }
    function path(points,stroke,lw,fill='none',dash=''){
      const coords=points.map(([x,y])=>num(x)+' '+num(y)).join('L');
      el.push(`<path d="M${coords}${fill==='none'?'':'Z'}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth(lw)}" stroke-linejoin="round"${dash?` stroke-dasharray="${dash}"`:''}/>`);
    }
    const head=(title,subtitle='')=>{
      desc.push(title,subtitle);
      if(!header)return;
      text(20,34,short(title,narrow?12:23),narrow?19:21,ink,700);
      text(W-20,33,short(subtitle,narrow?10:24),14,mid,400,'end');
      line(20,48,W-20,48);
    };
    const nm=word(d.title),nText=n=>`n = ${n}${n===d.tasks.length?'':' / '+d.tasks.length}`;
    const hatch=idx=>idx===0?pastel[idx]:'url(#stage-'+idx+')';
    function patternDefs(types){
      const tiles=[
        '', '<path d="M-2 2L2-2M0 8L8 0M6 10L10 6"/>',
        '<circle cx="4" cy="4" r="1.25"/>','<path d="M-2 6L2 10M0 0L8 8M6-2L10 2"/>',
        '<path d="M0 4H8"/>','<path d="M4 0V8M0 4H8"/>'
      ];
      check(new Set(types.map(k=>k.color)).size===types.length,'论文图最多显示六种不同编码。请先筛选阶段或合并类别。');
      el.push('<defs>'+types.filter(k=>k.color!==0).map(k=>{
        const i=k.color;
        return `<pattern id="stage-${i}" patternUnits="userSpaceOnUse" width="8" height="8"><rect width="8" height="8" fill="${pastel[i]}"/><g fill="${colors[i]}" stroke="${colors[i]}" stroke-width="1.05">${tiles[i]}</g></pattern>`;
      }).join('')+'</defs>');
    }
    function legend(y,types=d.types){
      const n=Math.min(narrow?2:4,types.length),gap=(W-48)/n;
      types.forEach((k,i)=>{
        const x=24+(i%n)*gap,yy=y+Math.floor(i/n)*25;
        if(print)rect(x,yy-13,21,14,hatch(k.color),colors[k.color],1);
        else rect(x,yy-11,14,11,colors[k.color],'none',0,1);
        text(x+(print?28:21),yy,short(word(k.name),(gap-32)/14),14,mid,500);
      });
      return y+Math.ceil(types.length/n)*25;
    }
    function timeAxis(x,r,y,y0,start,end,steps=narrow?4:8){
      let positions=Array.from({length:steps+1},(_,i)=>start+(end-start)*i/steps);
      // Keep whole-minute guides for clock plots even when the task length is odd.
      if(d.origin!==null&&Number.isInteger(start)&&Number.isInteger(end)&&(end-start)%steps!==0){
        const delta=end-start;
        const span=[1,2,5,10,15,20,30,60,90,120,180,360,720,1440].find(x=>x>=delta/(steps+1));
        if(span){
          const tick=Math.ceil((start+d.origin)/span)*span-d.origin;
          positions=[start];
          for(let v=tick;v<end;v+=span){
            if(Math.min(v-start,end-v)*(r-x)/delta>=66)positions.push(v);
          }
          positions.push(end);
        }
      }
      const maxChars=Math.max(...positions.map(v=>time(v).length));
      if((r-x)/steps<maxChars*8.2+5&&steps>2)return timeAxis(x,r,y,y0,start,end,Math.floor(steps/2));
      if(print&&d.origin==null){
        const span=stepSize((end-start)/steps);
        const values=[start],minGap=Math.max(40,maxChars*8.5+6)*(end-start)/(r-x);
        for(let i=Math.ceil(start/span),n=0;n<steps+2&&i*span<end;i++,n++){
          const v=+(i*span).toPrecision(10);
          if(v-values.at(-1)>=minGap&&end-v>=minGap)values.push(v);
        }
        positions=values.concat(end);
      }
      positions.forEach((v,i)=>{
        const xx=x+(r-x)*(v-start)/(end-start);
        line(xx,y0,xx,y,'#e3e9ee',1);
        text(xx,y+21,time(v),13.5,mid,400,i===positions.length-1?'end':i===0?'start':'middle');
      });
      text((x+r)/2,y+45,clock,14,ink,500,'middle');
    }
    function mark(x,y,i,r=6){
      if(i===0)path([[x,y-r*1.2],[x-r*1.1,y+r*.9],[x+r*1.1,y+r*.9]],paper,1.2,sea);
      if(i===1)path([[x,y+r*1.2],[x-r*1.1,y-r*.9],[x+r*1.1,y-r*.9]],paper,1.2,amber);
      if(i===2)circle(x,y,r*.84,'#597da5',paper,1.25);
      if(i===3)rect(x-r*.68,y-r*.68,r*1.36,r*1.36,paper,mid,1.85);
    }
    function grouped(ids,tip,fn){
      el.push(`<g data-tasks="${esc(JSON.stringify(ids))}"><title>${esc(tip)}</title>`);
      fn();el.push('</g>');
    }
    const available=()=>check(!d.traceOnly,'执行记录缺少到达或交付信息。可切换到资源利用率或调度时间线。');
    const plans=dual?[q,p]:[p];
    const stepSize=raw=>{
      const base=10**Math.floor(Math.log10(raw));return ([1,2,2.5,5,10].find(i=>i*base>=raw)||10)*base;
    };

    function marginFigure(){
      available();check(q,'这张图需要两套方案。可切换到等待队列、资源利用率或调度时间线。');
      const m=margins(p,q);info.margin=m;
      check(m.n,'没有同时包含截止时间和两套交付记录的任务。');
      const counts=m.bins.map(a=>a.length),worth=d.domain==='astro'&&m.bins.flat().every(t=>t.value!==null);
      head(tr('交付余量与按时状态','Delivery margins'),narrow?nText(m.n):short(nm,16)+'   /   '+nText(m.n));
      const x0=narrow?62:74,y0=top+13,sz=narrow?347:428,x1=x0+sz,y1=y0+sz;
      const all=m.points.flatMap(e=>[e.x,e.y]);
      const min=Math.min(0,...all),max=Math.max(0,...all);
      const range=max-min||1,step=stepSize(range/6);
      const lo=Math.floor((min-.062*range)/step)*step,hi=Math.ceil((max+.062*range)/step)*step;
      const X=v=>x0+(v-lo)*sz/(hi-lo),Y=v=>y1-(v-lo)*sz/(hi-lo);
      rect(x0,y0,X(0)-x0,Y(0)-y0,'#e0f4ee');
      rect(X(0),Y(0),x1-X(0),y1-Y(0),'#fcece2');
      rect(X(0),y0,x1-X(0),Y(0)-y0,'#f6f9fc');
      rect(x0,Y(0),X(0)-x0,y1-Y(0),'#f0f2f4');
      for(let i=0;i<=Math.round((hi-lo)/step);i++){
        const v=+(lo+i*step).toPrecision(8),zero=Math.abs(v)<step*.0001;
        const lab=zero?'0':fmt(v).replace('-','−');
        line(x0,Y(v),x1,Y(v),zero?'#8096a6':'#dbe3e8',zero?1.45:.78);
        line(X(v),y0,X(v),y1,zero?'#8096a6':'#dbe3e8',zero?1.45:.78);
        text(X(v),y1+22,lab,13.5,mid,zero?700:400,'middle');
        text(x0-10,Y(v)+4.5,lab,13.5,mid,zero?700:400,'end');
      }
      line(x0,y1,x1,y0,'#889baa',1.4,'6 5');
      const label=plan=>name(plan)+'  ·  '+tr('交付余量','margin')+' ('+unit+')';
      text((x0+x1)/2,y1+47,label(q),15,ink,500,'middle');
      text(0,0,label(p),15,ink,500,'middle',` transform="translate(22 ${(y0+y1)/2}) rotate(-90)"`);
      const blocked=m.points.map(e=>[X(e.x)-10,Y(e.y)-10,X(e.x)+10,Y(e.y)+10]);
      const sorted=[...m.points].sort((a,b)=>Number(b.ids.includes(focus))-Number(a.ids.includes(focus))||a.group-b.group);
      for(const e of sorted){
        const sel=e.ids.includes(focus),x=X(e.x),y=Y(e.y);
        if(!sel&&(narrow||e.group>1||counts[0]+counts[1]>10))continue;
        const id=short(sel?focus:e.ids[0],7),w=id.length*8.6+4;
        const candidates=[[16,0],[-16-w,0],[12,-17],[12,17],[-12-w,-17],[-12-w,17],[-w/2,-24],[-w/2,24]];
        for(const [dx,dy] of candidates){
          const l=x+dx,r=l+w,a=y+dy-10,b=a+19;
          if(l<x0+3||r>x1-2||a<y0+1||b>y1-1||blocked.some(([x1,y1,x2,y2])=>x1<r&&x2>l&&y1<b&&y2>a))continue;
          blocked.push([l,a,r,b]);
          if(Math.abs(dy)>10)line(x,y,dx===-w/2?x:dx<0?r-5:l+4,y+dy,'#8193a3',.9);
          text(l+2,y+dy+4,id,13.5,e.group===0?'#006e70':e.group===1?'#9e3d0c':ink,600);
          break;
        }
      }
      for(const e of sorted.reverse()){
        const x=X(e.x),y=Y(e.y),r=Math.min(12,6*Math.sqrt(e.ids.length));
        grouped(e.ids,e.ids.join(', ')+'  ·  '+signed(e.x)+' → '+signed(e.y)+' '+unit,()=>{
          if(e.ids.includes(focus))circle(x,y,r+4,'none',ink,1.7);
          mark(x,y,e.group,r);
          circle(x,y,r+4,'transparent');
        });
      }
      const labs=[tr('逾期转按时','Late to on time'),tr('按时转逾期','On time to late'),tr('始终按时','On time in both'),tr('始终逾期','Late in both')];
      const v=counts[0]-counts[1],gain=m.totals[0]-m.totals[1];
      if(narrow){
        const y=y1+86;
        counts.forEach((c,i)=>{
          const x=28+200*(i%2),yy=y+30*Math.floor(i/2);
          mark(x,yy-5,i); text(x+15,yy,labs[i],14);text(x+170,yy,c,15,ink,600,'end');
        });
        line(20,y+46,W-20,y+46);
        text(20,y+72,tr('按时任务净变化','Net on-time change')+'  '+signed(v),15,ink,600);
        if(worth)text(W-20,y+72,tr('科学价值','Value')+'  '+signed(gain),15,ink,600,'end');
        H=y+94;
      }else{
        const a=548,r=W-28,yy=y0+24;
        text(a,yy,tr('按时状态的变化','Deadline outcomes'),18,ink,700);
        text(a,yy+29,short(name(q)+'  →  '+name(p),20),14,mid);
        line(a,yy+47,r,yy+47);
        text(a,yy+73,tr('状态','Status'),13.5,mid);
        text(worth?a+185:r,yy+73,tr('任务数','Tasks'),13.5,mid,400,'end');
        if(worth)text(r,yy+73,tr('科学价值变化','Value change'),13.5,mid,400,'end');
        counts.forEach((c,i)=>{
          const y=yy+110+i*43;
          const tone=i===0?sea:i===1?amber:mid;
          mark(a+8,y-5,i,7);
          text(a+26,y,labs[i],14.5,tone,i<2?600:400);
          text(worth?a+185:r,y,c,16,ink,600,'end');
          if(worth)text(r,y,i>1?'0':signed((i===0?1:-1)*m.totals[i]),16,tone,600,'end');
        });
        line(a,yy+260,r,yy+260);
        text(a,yy+290,tr('净变化','Net change'),16,ink,600);
        text(worth?a+185:r,yy+290,signed(v),19,ink,700,'end');
        if(worth)text(r,yy+290,signed(gain),19,ink,700,'end');
        text(a,yy+348,tr('余量 = 截止时刻 − 交付时刻','Margin = deadline − delivery time'),14,mid,500);
        line(a,yy+373,a+27,yy+373,'#798c9e',1.5,'6 4');
        text(a+36,yy+378,tr('虚线上方的任务在当前方案中提前交付','Above the line = earlier delivery'),14,mid);
        circle(a+5,yy+402,4,'#597da5');circle(a+21,yy+402,6,'#597da5');
        text(a+36,yy+407,tr('同坐标的任务合并，点越大任务越多','Larger marks group coincident tasks'),14,mid);
        H=y1+73;
      }
    }


    function parallelFigure(){
      const lanes=(dual?[q,p]:[p]).map(pl=>concurrency(d,pl));
      const peak=Math.max(...lanes.map(a=>a.peak),1);
      info.concurrency=lanes;
      head(tr('同时忙碌的资源数',narrow?'Busy resources':'Resource concurrency'),narrow&&en?({astro:'Observations',compute:'Compute'})[d.domain]||short(nm,10):short(nm,narrow?10:23));
      const l=46,r=narrow?W-23:W-241,x=v=>l+(r-l)*v/d.horizon;
      const h=narrow?119:Math.max(139,Math.min(189,peak*28+22));
      const dy=h+(narrow?85:69),t=top+(narrow?56:35),b=t+h+dy*(lanes.length-1);
      info.plot={l,r,t,b,start:0,end:d.horizon};
      const label=v=>fmt(v)+' '+unit;
      lanes.forEach((a,i)=>{
        const base=t+i*dy+h,y=n=>base-h*n/peak;
        const stroke=i||!dual?sea:blue,fill=i||!dual?'#ceeee8':'#dceafd';
        const finish=tr('末次活动结束  ','Last end  ')+time(a.finish)+(d.origin==null?' '+unit:'');
        const overlap=tr('≥ 2 个资源同时忙碌  ','≥ 2 busy  ')+label(a.overlap);
        text(l,base-h-(narrow?37:17),name(a),16,stroke,700);
        text(narrow?l:r-218,base-h-(narrow?13:17),overlap,14,mid,500,narrow?'start':'end');
        text(r,base-h-(narrow?13:17),finish,14,mid,500,'end');
        const pts=a.spans.flatMap(z=>[[x(z.start),y(z.count)],[x(z.end),y(z.count)]]);
        path([[l,base],...pts,[r,base]],'none',0,fill);
        for(let n=peak;n>0;n-=Math.ceil(peak/5)){
          line(l,y(n),r,y(n),'#bdceda',.85,'3 4');
          text(l-10,y(n)+5,n,13.5,mid,400,'end');
        }
        text(l-10,base+5,0,13.5,mid,400,'end');
        line(l,base,r,base);
        path(pts,stroke,2.1);
        if(a.finish<d.horizon)line(x(a.finish),base-h,x(a.finish),base,stroke,1.3,'4 3');
        circle(x(a.finish),base,3.4,stroke,paper,1);
        if(!narrow){
          const left=r+29,right=W-22;
          text(left,base-h-17,tr('资源数','Busy'),13,mid,500);
          text(right,base-h-17,tr('时间占比','Time share'),13,mid,500,'end');
          const step=Math.max(1,Math.ceil(peak/6)),bins=[];
          for(let k=1;k<=peak;k+=step){
            const end=Math.min(k+step-1,peak);
            bins.push([k===end?k:k+'–'+end,a.totals.slice(k,end+1).reduce((n,r)=>n+r,0)]);
          }
          bins.unshift([0,a.totals[0]]);
          const H=h/bins.length;
          bins.reverse().forEach(([n,total],j)=>{
            const yy=base-h+(j+.5)*H,share=total/d.horizon,bar=left+56,w=right-bar-53;
            text(left,yy+4.5,n,13.5,mid);
            rect(bar,yy-5,w,10,'#edf2f6','none',0,1);
            rect(bar,yy-5,w*share,10,n===0?'#92a2b4':stroke,'none',0,1);
            text(right,yy+4.5,+(share*100).toFixed(1)+'%',13,ink,500,'end');
          });
        }
      });
      timeAxis(l,r,b,b,0,d.horizon,narrow?4:9);
      H=b+67;
    }

    function queueFigure(){
      available();
      const stats=queues(d,p,q),lanes=stats.lanes;
      check(stats.n,'需要至少一个阶段顺序可匹配的串行任务。');
      check(d.types.length<=6,'阶段超过六类，请先合并阶段，避免颜色重复。');
      info.queues=stats;
      head(tr('各阶段前的等待队列',narrow?'Queue by next stage':'Waiting tasks by next stage'),narrow?nText(stats.n):short(nm,16)+'   /   '+nText(stats.n));
      const l=57,r=W-24,t=legend(top+13)+42,h=dual?(narrow?118:143):205;
      const middle=t+h,b=middle+(dual?h:0),peak=Math.max(1,...lanes.map(a=>a.peak));
      const X=v=>l+(r-l)*v/d.horizon;
      info.plot={l,r,t,b,start:0,end:d.horizon};
      timeAxis(l,r,b,t,0,d.horizon,narrow?4:10);
      text(0,0,tr('等待任务数','Waiting tasks'),14,ink,500,'middle',` transform="translate(18 ${(t+b)/2}) rotate(-90)"`);
      lanes.forEach((lane,i)=>{
        const y=n=>middle+(i?1:-1)*n*h/peak;
        const sum=lane.sums.reduce((a,b)=>a+b,0);
        const ty=i?b+(narrow?71:48):t-15;
        text(l,ty,name(lane),15,ink,700);
        text(r,ty,tr('累计等待  ','Total wait  ')+fmt(sum)+' '+unit,14,mid,500,'end');
        for(let j=1;j<=peak;j+=Math.max(1,Math.ceil(peak/5))){
          line(l,y(j),r,y(j),faint,.9);
          text(l-10,y(j)+4,j,13.5,mid,400,'end');
        }
        // Step edges preserve exact integrals for short or simultaneous events.
        const arr=lane.values;
        for(const [k,type] of d.types.entries()){
          if(!lane.sums[k])continue;
          const upper=[],lower=[];
          for(let j=0;j<arr.length-1;j++){
            const a=X(arr[j].at),z=X(arr[j+1].at),m=arr[j].bounds;
            if(m[k]===m[k+1])continue;
            upper.push([a,y(m[k+1])],[z,y(m[k+1])]);
            lower.push([a,y(m[k])],[z,y(m[k])]);
            if(arr[j+1].bounds[k+1]===arr[j+1].bounds[k]){
              path(upper.concat(lower.reverse()),'none',0,colors[type.color]);
              upper.length=lower.length=0;
            }
          }
        }
      });
      text(l-10,middle+4,'0',14,mid,500,'end');
      line(l,middle,r,middle,ink,1.7);
      const foot=b+(narrow&&dual?100:78);
      line(20,foot-14,W-20,foot-14);
      const cols=narrow?2:Math.min(4,d.types.length),w=(W-44)/cols;
      d.types.forEach((k,i)=>{
        const x=24+(i%cols)*w,y=foot+14+Math.floor(i/cols)*55;
        const a=lanes[0].sums[i],z=lanes.at(-1).sums[i];
        rect(x,y-10,4,33,colors[k.color]);
        text(x+12,y,short(word(k.name),11),13.5,mid);
        text(x+12,y+22,(dual?fmt(a)+' → ':'')+fmt(z)+' '+unit,15,ink,600);
      });
      H=foot+Math.ceil(d.types.length/cols)*55+6;
    }
    function planLegend(y){
      const w=(W-56)/plans.length;
      plans.forEach((plan,i)=>{
        const x=28+i*w,ref=plan===q;
        line(x,y-5,x+29,y-5,ref?amber:blue,3,ref?'7 4':'');
        text(x+38,y,name(plan),14.5,mid,500);
      });
    }
    function loadFigure(){
      const resource=d.resources.find(r=>r.id===o.resource);
      check(!o.resource||resource,'资源编号不存在');
      const n=unit==='min'?30:25;
      head(tr('资源利用率','Resource utilization'),resource?resource.name:tr('全部资源','All resources'));
      const l=print?77:65,r=W-24,t=top+51,b=t+(narrow?210:249);
      if(print)text(0,0,tr('资源利用率','Utilization'),15,ink,500,'middle',` transform="translate(18 ${(t+b)/2}) rotate(-90)"`);
      planLegend(top+14);
      timeAxis(l,r,b,t,0,d.horizon,narrow?4:10);
      const y=v=>b-(b-t)*v/100;
      for(let j=0;j<=100;j+=25){
        line(l,y(j),r,y(j));
        text(l-9,y(j)+5,j+'%',13.5,mid,400,'end');
      }
      info.plot={l,r,t,b,start:0,end:d.horizon};
      info.values=plans.map(plan=>S.profile(d,plan,resource?.id??null,n));
      const pts=info.values.map(vs=>vs.flatMap((v,i)=>[[l+(r-l)*i/n,y(v)],[l+(r-l)*(i+1)/n,y(v)]]));
      path([[l,b],...pts.at(-1),[r,b]],'none',0,'#e8f2fc');
      path(pts.at(-1),blue,2.7);
      if(dual)path(pts[0],amber,2.4,'none','7 4');
      const step=fmt(d.horizon/n)+' '+unit;
      text(W/2,b+73,tr('分段平均占用率，每段 ','Mean occupancy per interval of ')+step,13.5,mid,400,'middle');
      H=b+94;
    }
    function trajectoryFigure(){
      available();
      const ts=plans.map(x=>x.lookup.get(focus));
      check(ts.every(t=>t&&t.due!=null&&serial(t)),'请选择有截止时间、已排程且各阶段串行的任务。');
      const paths=ts.map(slack),a=ts[0].release,z=Math.max(...ts.map(t=>t.end));
      head(tr('剩余时间裕量','Remaining slack'),focus);
      planLegend(top+14);
      const l=narrow?59:74,r=W-(narrow?67:104),t=top+65,b=t+(narrow?208:258);
      const min=Math.min(0,...paths.map(a=>a.at(-1)[1])),max=Math.max(0,...paths.map(a=>a[0][1]));
      const step=stepSize((max-min||1)/6),lo=(Math.floor(min/step)-1)*step,hi=Math.ceil(max/step+.35)*step;
      const X=v=>l+(r-l)*(v-a)/(z-a),Y=v=>b-(b-t)*(v-lo)/(hi-lo);
      info.plot={l,r,t,b,start:a,end:z};
      info.paths=paths;
      rect(l,Y(0),r-l,b-Y(0),'#fff2e9');
      timeAxis(l,r,b,t,a,z,narrow?2:5);
      for(let i=0;i<=Math.round((hi-lo)/step);i++){
        const v=lo+i*step,zero=Math.abs(v)<step*.001;
        line(l,Y(v),r,Y(v),zero?'#957f6e':faint,zero?1.4:.9);
        text(l-9,Y(v)+4,zero?'0':fmt(v),13,mid,400,'end');
      }
      text(l,t-12,tr('裕量','Slack')+' ('+unit+')',14,mid,500);
      text(r,t-12,tr('交付时的余量','Final margin'),14,mid,500,'end');
      const labelY=paths.map(a=>Y(a.at(-1)[1]));
      if(dual&&Math.abs(labelY[0]-labelY[1])<22){
        const s=labelY[0]>labelY[1]?1:-1;
        labelY[0]+=s*11;labelY[1]-=s*11;
      }
      paths.map((points,i)=>({points,i})).reverse().forEach(({points,i})=>{
        const ref=plans[i]===q,color=ref?amber:blue;
        const pts=points.map(([x,y])=>[X(x),Y(y)]),[x,y]=pts.at(-1);
        path(pts,color,ref?3.2:2.7,'none',ref?'8 5':'');
        line(x,y,r+9,labelY[i],color,1,'2 3');
        if(ref)rect(x-4,y-4,8,8,color,paper,1.2);
        else circle(x,y,5,color,paper,1.2);
        text(r+14,labelY[i]+5,signed(points.at(-1)[1]),15,color,700);
      });
      // Mark the last instant with zero slack before a task becomes late.
      // Do not infer a cause or estimate unrecorded future work.
      const exhausted=paths.map((pts,i)=>{
        const j=pts.findIndex((pt,k)=>k>0&&pt[1]<0&&pts[k-1][1]>=0);
        if(j<1)return null;
        const [at,left]=pts[j-1];
        return {at:at+left,i};
      }).filter(Boolean);
      info.exhausted=exhausted;
      for(const {at,i} of exhausted){
        const x=X(at),y=Y(0),tone=plans[i]===q?amber:blue;
        circle(x,y,4.1,paper,tone,2);
        if(exhausted.length!==1||x-l<(narrow?74:200)||b-y<38)continue;
        const stamp=time(at)+(d.origin==null?' '+unit:'');
        const annotation=narrow?stamp:stamp+tr('  裕量耗尽','  Zero slack');
        line(x-3,y+4,x-16,y+22,tone,1.15);
        line(x-16,y+22,x-25,y+22,tone,1.15);
        text(x-30,y+27,annotation,14,tone,600,'end');
      }
      if(!print)text(W/2,b+76,tr('水平段表示执行，下降段表示等待。零线下方表示剩余时间不足。','Flat = running. Falling = waiting. Negative = insufficient time.'),narrow?13:14,mid,400,'middle');
      H=b+(print?63:98);
    }

    function gantt(taskOnly){
      const a=taskOnly?0:(o.range?.[0]??0),b=taskOnly?d.horizon:(o.range?.[1]??d.horizon);
      check(Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&a<b&&b<=d.horizon+1e-8,'时间窗口无效');
      const types=d.types.filter(k=>taskOnly||!o.hiddenTypes?.includes(k.id)),fields=new Map(types.map(k=>[k.id,k]));
      check(types.length,'至少需要一个阶段');
      const rows=taskOnly?plans.map(plan=>({name:name(plan),events:plan.lookup.get(focus)?.steps||[]})):
        d.resources.filter(r=>!o.hiddenResources?.includes(r.id)).map(r=>({name:r.name,events:p.lanes.get(r.id).filter(x=>fields.has(x.kind)&&x.end>a&&x.start<b)}));
      check(rows.length,'至少需要一个资源');
      const task=taskOnly?p.lookup.get(focus):null;
      if(taskOnly)check(task&&rows.some(r=>r.events.length),'请选择已排程的任务');
      const l=narrow?(taskOnly?114:86):132,r=W-22;
      const start=taskOnly?(d.traceOnly?Math.min(...rows.flatMap(row=>row.events.map(e=>e.start))):task.release):a;
      const end=taskOnly?Math.max(task.due||0,...rows.flatMap(row=>row.events.map(e=>e.end))):b;
      const X=n=>l+(r-l)*(n-start)/(end-start);
      head(taskOnly?tr('任务执行阶段','Task execution'):tr('调度时间线','Schedule'),taskOnly?focus:name(p));
      if(print)patternDefs(types);
      let y=legend(top+14,types)+8;
      const t=y,dy=taskOnly?62:40;
      for(const row of rows){
        const bands=[];
        row.bars=row.events.map(e=>{
          let i=bands.findIndex(v=>v<=e.start);
          if(i<0)i=bands.length;
          bands[i]=e.end;
          return {event:e,i};
        });
        row.y=y;row.h=dy*Math.max(1,bands.length);y+=row.h;
      }
      check(y<13000,'泳道过多，请先筛选资源');
      info.plot={l,r,t,b:y,start,end};
      timeAxis(l,r,y,t,start,end,taskOnly?4:narrow?4:10);
      let conflict=false;
      for(const row of rows){
        text(l-12,row.y+row.h/2+5,short(row.name,narrow?(taskOnly?6.4:4.6):7.5),14,ink,500,'end');
        line(l,row.y,r,row.y);
        for(const {event:e,i} of row.bars){
          const k=fields.get(e.kind),x=X(Math.max(e.start,start)),w=X(Math.min(e.end,end))-x;
          const cy=row.y+(i+.5)*dy,h=dy*.68,c=k.color;
          const label=taskOnly?word(k.name):e.task;
          const warn=!taskOnly&&p.conflicts.has(e);
          if(warn)conflict=true;
          const chosen=!taskOnly&&focus===e.task;
          grouped([e.task],`${e.task} · ${word(k.name)} · ${time(e.start)} – ${time(e.end)} · ${e.resources.join(' + ')}`,()=>{
            if(print){
              const sw=warn?2.7:chosen?2:1;
              rect(x,cy-h/2,w,h,hatch(c),warn?amber:chosen?ink:paper,sw);
              if(chosen)line(x,cy+h/2+3,x+w,cy+h/2+3,ink,1.8);
              if(short(label,(w-11)/14)===label){
                const tw=Math.min(w-5,[...label].reduce((a,k)=>a+(k.charCodeAt(0)>255?14:8),0)+8);
                rect(x+(w-tw)/2,cy-9,tw,18,paper);
                text(x+w/2,cy+4.5,label,14,ink,500,'middle');
              }
              return;
            }
            rect(x,cy-h/2,w,h,chosen?colors[c]:pastel[c],warn?amber:paper,warn?2:1,2.5);
            rect(x,cy-h/2,Math.min(w,2.7),h,colors[c]);
            if(short(label,(w-10)/13)===label)text(x+w/2,cy+4,label,13,chosen?paper:ink,500,'middle');
          });
        }
      }
      line(l,y,r,y);
      let note=conflict?tr('橙框表示资源占用冲突','Orange borders indicate conflicts'):'';
      if(taskOnly&&task.due!=null){
        line(X(task.due),t-5,X(task.due),y+2,print?ink:amber,1.75,'5 4');
        note=tr('虚线表示截止时刻  ','Dashed line: deadline at ')+time(task.due)+(d.origin==null?' '+unit:'');
      }
      if(!taskOnly&&focus&&(!narrow||!conflict)&&rows.some(row=>row.events.some(e=>e.task===focus)))note+=(note?'    ·    ':'')+tr('高亮任务  ','Selected task  ')+short(focus,9);
      if(note)text(W/2,y+72,note,13.5,mid,400,'middle');
      H=y+(note?94:67);
    }
    const run={margin:marginFigure,queues:queueFigure,trajectory:trajectoryFigure,parallel:parallelFigure,load:loadFigure,timeline:()=>gantt(false),task:()=>gantt(true)};
    const ctx={d,p,q,kind,plans,narrow,W,top,tr,word,time,unit,clock,name,focus,info,
      text,line,path,circle,rect,head,grouped,available,stepSize,check,fmt,short,signed,nText,dual,concurrency,margins,queues,
      ink,mid,faint,blue,sea,amber,colors,pastel,print,gray,o,el,esc,num};
    if(method)H=method.draw(ctx);
    else if(!(print&&(H=S.paperPlots(ctx))))run[kind]();
    check(Number.isFinite(H)&&H>0,'图形高度异常');
    const heightMm=num(widthMm*H/W);
    const marks=el.join('');
    info.style=print?'paper':'screen';info.grayscale=gray;
    info.minFontPt=+Math.min(...Array.from(marks.matchAll(/ font-size="([.\d]+)"/g),m=>Number(m[1])*unitPt)).toFixed(2);
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${W} ${H}" role="img" font-family="Arial, Microsoft YaHei, PingFang SC, sans-serif"><title>${esc(desc.join(' · '))}</title><rect width="${W}" height="${H}" fill="white"/>${gray?S.grayscale(marks):marks}</svg>`;
    return {svg,width:W,height:H,widthMm,heightMm,info};

  }
  function makeFigure(input,o={}){
    const d=S.normalize(input);
    const plan=d.plans.find(p=>p.id===(o.plan??d.plans.at(-1).id));
    check(plan,'方案编号不存在');
    const ref=o.reference===null?null:d.plans.find(p=>p.id!==plan.id&&(!o.reference||p.id===o.reference));
    if(o.reference)check(ref,'参照方案不存在或与当前方案相同');
    return build(d,S.analyze(d,plan),ref?S.analyze(d,ref):null,o);
  }
  S.figureStats={margins,queues,slack,concurrency};
  S.figureKinds=kinds;S.buildFigure=build;S.makeFigure=makeFigure;
  S.chartName=kind=>S.methods?.[kind]?.name||kinds[kind];
  if(typeof module!=='undefined'&&module.exports)module.exports={makeFigure};

})(globalThis.Scope ||= {});

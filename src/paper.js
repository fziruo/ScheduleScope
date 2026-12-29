// Vector layouts for final print size, fed by the same event summaries as the viewer.
(function publication(S){
  'use strict';
  S.paperPalette={
    ink:'#171e27',mid:'#39424c',faint:'#d7dde1',blue:'#006da6',sea:'#00765c',amber:'#b04b0b',
    colors:['#125981','#ba550d','#00765c','#74508b','#8e435f','#435869'],
    pastel:['#b9dced','#f1c791','#a7dacb','#cfc0dd','#efbace','#c6cbd4']
  };
  // Recode only paint attributes, leaving user text and identifiers unchanged.
  S.grayscale=marks=>marks.replace(/(fill|stroke)="#([a-f0-9]{6})"/gi,(_,key,hex)=>{
    const [r,g,b]=hex.match(/../g).map(c=>parseInt(c,16));
    const v=Math.round(.2126*r+.7152*g+.0722*b).toString(16).padStart(2,'0');
    return `${key}="#${v.repeat(3)}"`;
  });
  function layouts(ctx){
    const {d,p,q,kind,plans,narrow,W,top,tr,word,time,unit,clock,name,focus,info,text,line,path,circle,rect,
      head,grouped,available,stepSize,check,fmt,short,signed,nText,dual,concurrency,margins,queues}=ctx;
    const {ink,mid,blue,amber}=S.paperPalette;
    const rule='#d7dce0',mute='#54616e',tint='#d5e9f3',gray='#d3d9df',white='#ffffff';
    const ylabel=(x,y,s)=>text(0,0,s,15,ink,400,'middle',` transform="translate(${x} ${y}) rotate(-90)"`);
    function panel(x,y,letter,s){
      text(x,y,'('+letter+')',16,ink,700);
      text(x+29,y,s,16,ink,700);
    }
    function ticks(peak,n){
      const divisor=[5,4,3].find(v=>peak%v===0);
      const step=peak<=n?1:divisor?peak/divisor:Math.ceil(peak/n);
      const values=[0];
      for(let i=step;i<peak-step*.45;i+=step)values.push(i);
      values.push(peak);
      return values;
    }
    function timeScale(l,r,y){
      const extent=d.horizon,limit=Math.max(2,Math.floor((r-l)/(d.origin==null?55:65)));
      const divisor=[6,5,4,3].find(i=>i<=limit&&extent%i===0&&extent/i>=1);
      const step=divisor?extent/divisor:stepSize(extent/limit);
      const X=t=>l+(r-l)*t/extent;
      let last=l;
      const stamp=(t,anchor)=>{
        const x=X(t);
        line(x,y,x,y+5,ink,1.1);
        text(x,y+22,time(t),14,ink,400,anchor);
      };
      const interval=d.origin==null?step:([1,2,5,10,15,20,30,60,90,120,240,360,720,1440].find(v=>v>=step)||Math.ceil(step));
      const offset=d.origin==null?interval:(interval-d.origin%interval);
      stamp(0,'middle');
      for(let i=0;i<30;i++){
        const t=offset+i*interval;
        if(t>=extent)break;
        const need=d.origin==null?Math.max(28,time(t).length*9+4):62;
        if(X(t)-last<need||r-X(t)<need)continue;
        stamp(t,'middle');last=X(t);
      }
      stamp(extent,d.origin==null&&time(extent).length<=4?'middle':'end');line(l,y,r,y,ink,1.15);
      text((l+r)/2,y+46,clock,15,ink,400,'middle');
    }
    function planKey(y,markers=false){
      const gap=Math.min(228,(W-42)/plans.length);
      const start=Math.max(24,W/2-((plans.length-1)*gap+45+Math.max(...plans.map(p=>name(p).length))*9)/2);
      plans.forEach((plan,i)=>{
        const x=start+i*gap,ref=plan===q,c=ref?mute:blue;
        line(x,y-5,x+34,y-5,c,2.4,ref?'7 4':'');
        if(markers){
          if(ref)rect(x+13,y-9,8,8,white,c,1.8);
          else circle(x+17,y-5,4.2,c,white,1);
        }
        text(x+43,y,name(plan),15,ink,400);
      });
    }

    function parallel(){
      const lanes=plans.map(plan=>concurrency(d,plan));
      const peak=Math.max(1,...lanes.map(a=>a.peak));
      info.concurrency=lanes;
      const complete=!d.traceOnly&&plans.every(a=>a.entries.every(t=>t.end!=null));
      head(tr('并行度与任务完成进度','Concurrency and progress'),word(d.title));
      const panels=complete?2:1,side=!narrow&&complete;
      const w=side?W/2-10:W,h=narrow?162:224;
      const box=i=>{
        const dx=side?i*(w+20):0,t=top+50+(side?0:i*(h+117));
        return {l:57+dx,r:w-19+dx,t,b:t+h};
      };
      const trTime=v=>time(v)+(d.origin==null?' '+unit:'');
      planKey(top+9,true);
      const outcomes=plans.map(a=>a.entries.filter(t=>t.end!=null).map(t=>t.end).sort((a,b)=>a-b));
      const labels=[tr('忙碌资源数','Busy resources'),tr('已完成任务数','Completed tasks')];
      const headers=[tr('资源并行度','Resource concurrency'),tr('累计完成任务','Cumulative completions')];
      info.plots=[];
      for(let i=0;i<panels;i++){
        const {l,r,t,b}=box(i),max=i?d.tasks.length:peak;
        const X=v=>l+(r-l)*v/d.horizon,Y=v=>b-(h-10)*v/max;
        const area={l,r,t,b,start:0,end:d.horizon,measure:i?'completed':'busy'};
        info.plots.push(area);
        if(!i)info.plot=area;
        if(complete)panel(l-48,t-9,i?'b':'a',headers[i]);
        else text(l-45,t-9,headers[0],16,ink,700);
        line(l,t+7,l,b,ink,1.05);
        for(const n of ticks(max,5)){
          const y=Y(n);
          if(n)line(l,y,r,y,rule,.95);
          line(l-4,y,l,y,ink,1);
          text(l-10,y+4.8,n,14,ink,400,'end');
        }
        ylabel(l-40,(t+b+12)/2,labels[i]);
        const lines=lanes.map((a,k)=>{
          if(!i)return [...a.spans.flatMap(z=>[[X(z.start),Y(z.count)],[X(z.end),Y(z.count)]]),[r,b]];
          const pts=[[l,b]];
          outcomes[k].forEach((v,j)=>pts.push([X(v),Y(j)],[X(v),Y(j+1)]));
          return pts;
        });
        if(!i)path([[l,b],...lines.at(-1),[r,b]],'none',0,tint);
        timeScale(l,r,b);
        for(let k=plans.length-1;k>=0;k--){
          const a=lanes[k],ref=plans[k]===q,c=ref?mute:blue;
          path(lines[k],c,ref?2.35:2.6,'none',ref?'7 4':'');
          const x=X(a.finish),y=i?Y(outcomes[k].length):b;
          if(ref)rect(x-4,y-4,8,8,white,c,1.8);
          else circle(x,y,4.7,c,white,1.2);
        }
        if(i){
          const times=lanes.map(a=>a.finish),sorted=[...new Set(times)].sort((a,b)=>a-b);
          const gapLabel=fmt(sorted.at(-1)-sorted[0])+' '+unit,ww=gapLabel.length*8+14;
          if(sorted.length===2&&X(sorted[1])-X(sorted[0])>ww+42){
            const [first,last]=sorted.map(X),y=Y(max);
            line(first+7,y,last-7,y,ink,1.1);
            path([[first+13,y-3.5],[first+6,y],[first+13,y+3.5]],ink,1.25);
            path([[last-13,y-3.5],[last-6,y],[last-13,y+3.5]],ink,1.25);
            const center=(first+last)/2;
            rect(center-ww/2,y-9,ww,18,white);
            text(center,y+5,gapLabel,14,ink,700,'middle');
          }
          info.completed=outcomes;
        }
        const summary=lanes.map(a=>i?trTime(a.finish):fmt(a.overlap)+' '+unit);
        const title=i?tr('全部完成','Last completion'):tr('至少两个资源同时忙碌','Overlap (≥2 resources)');
        const sy=b+71;
        line(l-42,sy-14,r+2,sy-14,rule,1);
        text(l-42,sy+4,title,14,mid,400);
        text(r,sy+4,summary.join(' → '),14,ink,700,'end');
      }
      return box(panels-1).b+91;
    }
    if(kind==='parallel')return parallel();

    // Compare time profiles and their exact integrals. Stages never depend on colour keys.
    function waiting(){
      available();
      const stats=queues(d,p,q),lanes=stats.lanes;
      check(stats.n,'需要至少一个阶段顺序可匹配的串行任务。');
      info.queues=stats;
      const stages=d.types;
      head(tr('分阶段等待','Wait by stage'),nText(stats.n));
      const tall=narrow?112:99,l=narrow?45:56,r=narrow?W-19:548,t=top+62;
      const count=(pt,k)=>pt.bounds[k+1]-pt.bounds[k];
      const peak=Math.max(1,...lanes.map(lane=>Math.max(...lane.values.map(a=>Math.max(...stages.map((s,i)=>count(a,i)))))));
      const x=v=>l+(r-l)*v/d.horizon;
      const totals=lanes.map(lane=>lane.sums.reduce((a,b)=>a+b,0));
      const maxSum=Math.max(1,...lanes.flatMap(a=>a.sums)),L=614,R=W-49;
      const step=stepSize(maxSum/4),limit=Math.ceil(maxSum/step)*step;
      const X=val=>L+(R-L)*val/limit;
      const bottom=t+stages.length*tall;
      info.plot={l,r,t,b:bottom,start:0,end:d.horizon};
      if(narrow){
        text(12,top+4,tr('等待任务数','Waiting tasks'),16,ink,700);
        text(W-18,top+4,nText(stats.n),14,mid,400,'end');
      }else{
        panel(12,top+4,'a',tr('等待任务数','Waiting tasks'));
        panel(L-26,top+4,'b',tr('累计等待时间','Total waiting time'));
      }
      const amp=dual?(tall-34)/2:tall-37;
      plans.forEach((plan,i)=>{
        const ref=plan===q,c=ref?mute:blue,xx=(narrow?14:42)+i*(narrow?207:245);
        rect(xx,top+19,17,11,ref?gray:tint,c,1.5);
        text(xx+25,top+30,name(plan)+(dual?(ref?tr('（上）',' (above)'):tr('（下）',' (below)')):''),14,ink);
        if(!narrow){
          const k=L+i*140;
          if(ref)rect(k-4,top+20,9,9,white,c,1.8);
          else circle(k,top+24,5,c);
          text(k+14,top+29,name(plan),14,ink);
        }
      });
      if(!narrow){
        for(let j=0;j<=Math.round(limit/step);j++){
          const v=j*step;
          line(X(v),t-5,X(v),bottom,rule,1);
          line(X(v),bottom,X(v),bottom+5,ink);
          text(X(v),bottom+22,fmt(v),14,ink,400,'middle');
        }
        line(L,bottom,R,bottom,ink);
        text((L+R)/2,bottom+46,tr('累计等待','Total wait')+' ('+unit+')',15,ink,400,'middle');
      }
      stages.forEach((type,k)=>{
        const y0=t+k*tall,center=y0+7+amp;
        const sums=lanes.map(lane=>lane.sums[k]);
        text(l,y0-2,short(word(type.name),narrow?10:24),15,ink,700);
        if(narrow)text(r,y0-2,sums.map(fmt).join(' → ')+' '+unit,14,mid,400,'end');
        lanes.forEach((lane,i)=>{
          const ref=plans[i]===q,c=ref?mute:blue,dir=i===1?1:-1;
          const Y=n=>center+dir*amp*n/peak;
          const pts=lane.values.slice(0,-1).flatMap((v,j)=>[[x(v.at),Y(count(v,k))],[x(lane.values[j+1].at),Y(count(v,k))]]);
          line(l,Y(peak),r,Y(peak),rule,.9);
          text(l-9,Y(peak)+4,peak,14,mid,400,'end');
          path([[l,center],...pts,[r,center]],'none',0,ref?gray:tint);
          path(pts,c,1.6);
        });
        line(l,center,r,center,ink,1.1);
        text(l-9,center+4,0,14,mid,400,'end');
        if(narrow)return;
        const cy=y0+amp+4,first=X(sums[0]),last=X(sums.at(-1)),tight=Math.abs(first-last)<51;
        const y1=cy-(tight&&dual?8:0),y2=cy+(tight&&dual?8:0);
        if(dual)line(first,y1,last,y2,'#8998a2',2.1);
        if(dual){
          rect(first-5,y1-5,10,10,white,mute,1.95);
          text(first,y1-12,fmt(sums[0]),14,mid,400,'middle');
        }
        circle(last,y2,5.8,blue,white,1.2);
        text(last,y2+22,fmt(sums.at(-1)),14,blue,700,'middle');
      });
      timeScale(l,r,bottom);
      const footer=bottom+75;
      line(15,footer-13,W-15,footer-13,rule,1);
      text(15,footer+5,tr('各阶段等待总和','All stages')+(narrow?'':'   /   '+nText(stats.n)),14,mid);
      text(W-15,footer+5,totals.map(v=>fmt(v)+' '+unit).join(' → '),15,ink,700,'end');
      return footer+20;
    }
    if(kind==='queues')return waiting();

    function paired(){
      available();check(dual,'交付余量需要两套方案。');
      const m=margins(p,q);info.margin=m;
      check(m.n,'没有同时包含截止时间和两套交付记录的任务。');
      head(tr('交付余量与按时状态','Delivery margins'),nText(m.n));
      const counts=m.bins.map(arr=>arr.length),c=[blue,amber,mute,mute];
      const labels=[tr('逾期转按时','Late to on time'),tr('按时转逾期','On time to late'),tr('始终按时','On time in both'),tr('始终逾期','Late in both')];
      const x0=narrow?66:70,y0=top+44,side=narrow?340:370,x1=x0+side,y1=y0+side;
      const all=m.points.flatMap(e=>[e.x,e.y]);
      const min=Math.min(0,...all),max=Math.max(0,...all),range=max-min||1,step=stepSize(range/6);
      const lo=Math.floor((min-.045*range)/step)*step,hi=Math.ceil((max+.045*range)/step)*step;
      const X=v=>x0+(v-lo)*side/(hi-lo),Y=v=>y1-(v-lo)*side/(hi-lo);
      const changes=m.points.filter(e=>e.group<2).flatMap(e=>e.ids.map(id=>({...e,id,delta:e.y-e.x}))).sort((a,b)=>b.delta-a.delta);
      const detailed=changes.length>0&&changes.length<=10;
      const groupMarker=(x,y,i,r)=>{
        if(i===0)path([[x,y-r*1.2],[x-r*1.2,y+r],[x+r*1.2,y+r]],white,1.05,c[i]);
        if(i===1)path([[x,y+r*1.2],[x-r*1.2,y-r],[x+r*1.2,y-r]],white,1.05,c[i]);
        if(i===2)circle(x,y,r*.9,c[i],white,1.2);
        if(i===3)rect(x-r*.8,y-r*.8,r*1.6,r*1.6,white,ink,1.65);
      };
      panel(10,top+9,'a',tr('同一任务的交付余量','Paired deadline margins'));
      text(x1,top+9,nText(m.n),14,mid,400,'end');
      rect(x0,y0,X(0)-x0,Y(0)-y0,'#eaf5fa');
      rect(X(0),Y(0),x1-X(0),y1-Y(0),'#fdf0e4');
      for(let i=0;i<=Math.round((hi-lo)/step);i++){
        const v=+(lo+i*step).toPrecision(8),zero=Math.abs(v)<step*.0001;
        const lab=zero?'0':fmt(v).replace('-','−');
        if(zero){
          line(x0,Y(v),x1,Y(v),mute,1.1);
          line(X(v),y0,X(v),y1,mute,1.1);
        }
        line(x0-5,Y(v),x0,Y(v),ink);line(X(v),y1,X(v),y1+5,ink);
        text(X(v),y1+21,lab,14,ink,400,'middle');
        text(x0-9,Y(v)+4.5,lab,14,ink,400,'end');
      }
      line(x0,y0,x0,y1,ink,1.2);line(x0,y1,x1,y1,ink,1.2);
      line(x0,y1,x1,y0,mute,1.1,'6 5');
      const label=v=>name(v)+' '+tr('交付余量','margin')+' ('+unit+')';
      text((x0+x1)/2,y1+45,label(q),15,ink,400,'middle');
      ylabel(18,y0+side/2,label(p));
      for(const e of m.points){
        const x=X(e.x),y=Y(e.y),r=Math.min(10,5.8*Math.sqrt(e.ids.length));
        grouped(e.ids,e.ids.join(', ')+'   '+signed(e.x)+' → '+signed(e.y)+' '+unit,()=>{
          if(e.ids.includes(focus))circle(x,y,r+4.6,'none',ink,1.4);
          groupMarker(x,y,e.group,r);
          circle(x,y,r+4,'transparent');
        });
      }
      const tagY=y1+78;
      labels.forEach((s,i)=>{
        const x=21+i%2*215,y=tagY+26*Math.floor(i/2);
        groupMarker(x,y-5,i,5.5);
        text(x+15,y,s,14,ink);
        text(x+162,y,counts[i],14,ink,700,'end');
      });

      // The right panel includes every changed outcome. Never silently select the top few.
      const left=narrow?12:477,right=W-19,y=narrow?tagY+73:top+9;
      const title=detailed?tr('按时状态改变的任务','Tasks changing status'):tr('交付状态计数','Deadline outcomes');
      panel(left,y,'b',title);
      const bars=detailed?changes:labels.map((id,i)=>({id,group:i,delta:counts[i]}));
      const maxDelta=Math.max(1,...bars.map(e=>Math.abs(e.delta)));
      const inc=stepSize(maxDelta/(detailed?2.8:4)),limit=Math.ceil(maxDelta/inc)*inc;
      const l=left+(detailed?89:147),r=right-25,center=detailed?(l+r)/2:l;
      const tx=v=>center+(r-center)*v/limit;
      const b=narrow?y+Math.max(110,Math.min(277,bars.length*37))+57:y1;
      const t=y+38;
      for(let j=detailed?-Math.round(limit/inc):0;j<=Math.round(limit/inc);j++){
        const v=+(j*inc).toPrecision(8);
        if(!detailed&&!Number.isInteger(v))continue;
        const x=tx(v);
        line(x,t,x,b,j===0?ink:rule,j===0?1.25:1);
        line(x,b,x,b+4,ink,1);
        text(x,b+21,fmt(v).replace('-','−'),14,ink,400,'middle');
      }
      for(let j=0;j<bars.length;j++){
        const {id,group,delta}=bars[j],x=tx(delta),cy=t+(b-t)*(j+.5)/bars.length;
        const h=Math.min(19,(b-t)/bars.length*.53);
        const render=()=>{
          if(detailed)groupMarker(left+6,cy,group,5.3);
          text(l-13,cy+5,short(id,detailed?7:16),14,ink,focus===id?700:400,'end');
          rect(Math.min(x,center),cy-h/2,Math.abs(x-center),h,c[group]);
          const value=detailed?signed(delta):fmt(delta),width=value.length*8.6+8;
          const inside=Math.abs(x-center)>width&&(delta<0?x-l<width:right-x<width);
          const after=(delta>=0)!==inside;
          text(x+(after?7:-7),cy+4.6,value,14,inside?white:ink,inside?700:400,after?'start':'end');
        };
        if(detailed)grouped([id],id+'   '+signed(delta)+' '+unit,render);else render();
      }
      line(l,b,r,b,ink);
      const change=tr('余量变化','Margin change')+' ('+unit+')';
      text((l+r)/2,b+45,detailed?change:tr('任务数','Tasks'),15,ink,400,'middle');
      line(left,b+59,right,b+59,rule);
      const net=counts[0]-counts[1],value=m.totals[0]-m.totals[1];
      const showValue=d.domain==='astro'&&m.bins.flat().every(t=>t.value!=null);
      text(left,b+82,tr('按时任务净变化','Net on-time change'),14,mid);
      text(right,b+82,signed(net),15,ink,700,'end');
      if(showValue){
        text(left,b+107,tr('科学价值变化','Change in science score'),14,mid);
        text(right,b+107,signed(value),15,ink,700,'end');
      }
      return b+(showValue||!narrow?126:102);
    }
    if(kind==='margin')return paired();
    return null;
  }
  S.paperPlots=layouts;
})(globalThis.Scope ||= {});

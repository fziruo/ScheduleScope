(function replay(S){
  'use strict';
  const colors=S.replayColors=['#3669dc','#8c59c6','#078e82','#d98123'];
  const round=x=>Math.round(x*100)/100;
  const escape=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  // The normalized activities are sorted by start and *end*. The dispatch log
  // can have a different order at the same instant. A joint activity is one
  // dispatch even though it is painted on each of its resource rows.
  function stepsFor(plan){
    const buckets=new Map(),result=new Map();
    (plan.decision?.events||[]).forEach(({at,chosen},i)=>{
      const key=JSON.stringify([at,chosen]);
      if(!buckets.has(key))buckets.set(key,{indices:[],next:0});
      buckets.get(key).indices.push(i);
    });
    for(const a of plan.activities){
      const group=buckets.get(JSON.stringify([a.start,a.task]));
      if(group&&group.next<group.indices.length)result.set(a,group.indices[group.next++]);
    }
    return result;
  }
  // The simulator preserves each task's operation order during a replan.
  // Compare resource membership as a set so that joint resource order is immaterial.
  function changes(plan,trial){
    const changed=new Set();
    if(!trial)return changed;
    for(const {id,steps} of plan.entries){
      const next=trial.lookup.get(id)?.steps||[];
      for(let i=0;i<Math.max(steps.length,next.length);i++){
        const a=steps[i],b=next[i];
        if(!a||!b||a.start!==b.start||a.end!==b.end||a.kind!==b.kind||
          a.resources.length!==b.resources.length||a.resources.some(r=>!b.resources.includes(r))){
          if(a)changed.add(a);
          if(b)changed.add(b);
        }
      }
    }
    return changed;
  }

  S.replayBoard=function({d,plan,trial=null,index=0,focus,esc=escape,time,mode='base'}){
    const at=plan.decision?.events?.[index]?.at;
    const stamp=time||((v)=>v+' '+d.unit);
    const both=!!trial&&mode==='both';
    const trialOnly=!!trial&&mode==='trial';
    const tracks=both?[plan,trial]:[trialOnly?trial:plan];
    const highlight=focus??plan.decision?.events?.[index]?.chosen;
    const changed=changes(plan,trial);
    const W=780,left=both?85:73,right=W-12,top=32,dy=both?41:25;
    const bottom=top+d.resources.length*dy,H=bottom+4;
    const h=both?13:15;
    const types=new Map(d.types.map((t,i)=>[t.id,{name:t.name,color:colors[i%colors.length]}]));
    const steps=tracks.map(stepsFor);
    let end=d.horizon;
    for(const a of trial?.activities||[])end=Math.max(end,a.end);
    const X=v=>left+(right-left)*v/end;
    const ink='var(--ink,#151f38)',muted='var(--muted,#65738e)',hair='var(--hair,#eaf0f6)';
    const surface='var(--surface,#fff)',subtle='var(--subtle,#f7f9fc)',cursor='var(--cursor,#ed4d55)';
    const out=[];
    const rect=(x,y,w,height,fill,rx=0,attrs='')=>out.push(`<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${height}" rx="${rx}" fill="${fill}"${attrs}/>`);
    const text=(x,y,value,fill=muted,size=11.5,anchor='end',weight=500)=>out.push(
      `<text x="${round(x)}" y="${round(y)}" fill="${fill}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" pointer-events="none">${esc(value)}</text>`);
    const line=(x,y,u,v,stroke,width=1,attrs='')=>out.push(
      `<path d="M${round(x)} ${round(y)}L${round(u)} ${round(v)}" fill="none" stroke="${stroke}" stroke-width="${width}" pointer-events="none"${attrs}/>`);
    const label=both?'上排原方案，下排试排':trialOnly?'试排':'原方案';
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" class="replay-board" viewBox="0 0 ${W} ${H}" width="100%" role="group" aria-label="${label}资源排程" style="display:block;height:auto;font-family:inherit;font-variant-numeric:tabular-nums">`);
    out.push(`<style>.replay-board .rb-activity{cursor:pointer;outline:none}.replay-board .rb-activity:hover .rb-fill,.replay-board .rb-activity:focus-visible .rb-fill{fill-opacity:1;stroke:var(--ink,#151f38);stroke-width:1.7}</style>`);
    rect(0,0,W,H,surface);
    for(let i=0;i<d.resources.length;i++){
      const y=top+i*dy;
      if(i%2===1)rect(0,y,W,dy,subtle,3);
      if(i&&d.resources[i-1].icon!==d.resources[i].icon)line(4,y,right,y,'var(--line,#e1e6ef)');
    }

    // Suppress tick text underneath the timestamp. The vertical marker stays at
    // the actual coordinate even at the left and right edges of the schedule.
    const mark=at==null?null:X(at),clock=mark==null?'':stamp(at);
    const tipWidth=Math.max(50,clock.length*7+14);
    const center=mark==null?0:Math.max(left+2,Math.min(W-tipWidth/2-3,mark));
    const interval=([10,8,6,5,4].find(n=>end%n===0&&(end/n)%5===0)||[8,6,5,4].find(n=>end%n===0)||5);
    for(let i=0;i<=interval;i++){
      const t=end*i/interval,x=X(t),tick=stamp(t),w=tick.length*6.5;
      const align=i===0?'start':i===interval?'end':'middle';
      const start=x-(align==='middle'?w/2:align==='end'?w:0);
      if(mark==null||start>center+tipWidth/2+6||start+w<center-tipWidth/2-6)text(x,19,tick,muted,11,align);
      line(x,top-5,x,bottom,hair);
    }
    line(left,top-4,right,top-4,'var(--line,#e1e6ef)');

    for(let i=0;i<d.resources.length;i++){
      const r=d.resources[i],mid=top+dy*(i+.5);
      const relevant=tracks.some(p=>p.lanes.get(r.id).some(a=>a.task===highlight));
      text(both?57:left-11,mid+4,r.id,relevant?ink:muted,11.8,'end',relevant?700:550);
      if(relevant)rect(2,mid-6,3,12,'var(--primary,#355ff3)',1.5);
      tracks.forEach((p,j)=>{
        const base=!trialOnly&&j===0,cy=mid+(both?(j?9:-9):0),y=cy-h/2;
        if(both)text(left-8,cy+3.4,base?'原':'试',muted,9.7);
        for(const a of p.lanes.get(r.id)){
          const step=steps[j].get(a);
          const selected=step!=null?step===index&&a.start===at:!base&&a.start===at&&a.task===highlight;
          const focused=highlight===a.task,diff=changed.has(a);
          const type=types.get(a.kind),x=X(a.start),span=X(a.end)-x;
          const pad=Math.min(.8,span*.08),start=x+pad,width=span-2*pad;
          const title=`${base?'原方案':'试排'} · ${a.task} · ${type.name} · ${stamp(a.start)} – ${stamp(a.end)} · ${a.resources.join(' + ')}${selected?' · 当前分派':''}${diff?' · 已变化':''}`;
          const attr=base&&step!=null?`data-step="${step}"`:`data-track="${esc(a.task)}"`;
          const cls=['rb-activity',selected?'is-selected':'',focused?'is-focus':'',diff?'is-changed':''].filter(Boolean).join(' ');
          const opacity=focused||selected ? 1 : diff ? .85 : trial ? .43 : .68;
          out.push(`<g class="${cls}" ${attr} role="button" tabindex="0" aria-label="${esc(title)}"><title>${esc(title)}</title>`);
          rect(x,y-1,span,h+2,'transparent');
          rect(start,y,width,h,type.color,Math.min(3,width/3),` class="rb-fill" fill-opacity="${opacity}"`);
          if(selected||focused){
            const border=selected?cursor:ink;
            rect(start-.25,y-.25,width+.5,h+.5,'none',3,` stroke="${surface}" stroke-width="3.6"`);
            rect(start-.25,y-.25,width+.5,h+.5,'none',3,` stroke="${border}" stroke-width="${selected?2.2:1.4}"`);
            if(width>=a.task.length*6.5+6)text(start+width/2,cy+3.5,a.task,'white',10.5,'middle',650);
          }
          if(diff)line(start,y+h+2.3,start+width,y+h+2.3,'#d98123',1.8);
          out.push('</g>');
        }
      });
    }
    if(mark!=null){
      line(mark,24,mark,bottom,surface,2.8);
      line(mark,24,mark,bottom,cursor,1.5,' stroke-dasharray="4 2"');
      rect(center-tipWidth/2,3,tipWidth,21,'#c43349',5);
      text(center,17.5,clock,'white',11.6,'middle',700);
      out.push(`<path d="M${round(mark-4)} 23h8l-4 5Z" fill="#c43349" pointer-events="none"/>`);
    }
    out.push('</svg>');
    return out.join('');
  };
})(globalThis.Scope ||= {});

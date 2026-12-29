(function rippleGraph(S){
  'use strict';
  const card=144,stepX=160,cardH=52,stepY=78,pad=16,minWidth=672;
  const plain=value=>String(value??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'');
  const xml=value=>plain(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  function clip(value,budget){
    const chars=[...plain(value)];
    let used=0,out='';
    for(const c of chars){
      const next=used+(c.charCodeAt(0)>255?2:1);
      if(next>budget)return out+'…';
      used=next;out+=c;
    }
    return out;
  }
  const fmt=v=>Math.abs(v)<1e-8&&v!==0?v.toExponential(1):String(+v.toPrecision(5));

  // Resolve a single visible witness per node. Multiple witnesses may coexist,
  // including the reverse edge of a slot swap. Never derive an edge from time alone.
  function forest(report,chosen,alternative){
    const rows=report.rows.filter(r=>r.changed||r.id===chosen||r.id===alternative);
    const nodes=rows.map((row,order)=>{
      const step=row.steps[row.first];
      const when=step?Math.min(step.before.start,step.after.start):Infinity;
      return {row,id:row.id,order,when,children:[],parent:null,edge:null};
    });
    const byId=new Map(nodes.map(n=>[n.id,n]));
    const roots=[...new Set([chosen,alternative])].map(id=>byId.get(id)).filter(Boolean);
    const placed=new Set(roots),independent=[];
    const pending=nodes.filter(n=>!placed.has(n)).sort((a,b)=>a.when-b.when||a.order-b.order);
    function witness(node){
      let selected=null;
      for(const e of node.row.evidence){
        const from=byId.get(e.from);
        if(!from||!placed.has(from)||from.when>node.when||!(e.start<e.end))continue;
        if(e.start<node.when||from.edge&&e.start<from.edge.start)continue;
        if(!selected||e.start<selected.start)selected=e;
      }
      return selected;
    }
    for(let i=0;i<pending.length;){
      const bucket=[],when=pending[i].when;
      while(i<pending.length&&pending[i].when===when)bucket.push(pending[i++]);
      // A tie with evidence in both directions is oriented only after one end is
      // placed. Prefer a task that already has a witness to starting a new tree.
      while(bucket.length){
        const index=bucket.findIndex(n=>witness(n));
        const [n]=bucket.splice(Math.max(0,index),1);
        const edge=index<0?null:witness(n);
        if(edge){
          n.parent=byId.get(edge.from);n.edge=edge;
          n.parent.children.push(n);
        }else independent.push(n);
        placed.add(n);
      }
    }
    return {byId,roots,independent};
  }

  function tiers(roots){
    const levels=[];
    for(let layer=roots;layer.length;layer=layer.flatMap(n=>n.children))levels.push(layer);
    return levels;
  }

  // One tier per witnessed link. Preserve sibling order and minimize displacement
  // from each parent's centre while keeping all cards inside the canvas.
  function layout(levels,width,top){
    if(!levels.length)return top;
    levels.forEach((layer,depth)=>{
      const left=pad+card/2,right=width-left-(layer.length-1)*stepX;
      const groups=[];
      layer.forEach((n,i)=>{
        const siblings=n.parent?.children;
        const target=siblings?n.parent.x+(siblings.indexOf(n)-(siblings.length-1)/2)*stepX:
          width/2+(i-(layer.length-1)/2)*(layer.length===2?Math.min(292,width/2):stepX);
        groups.push({total:target-i*stepX,count:1});
        while(groups.length>1){
          const a=groups.at(-2),b=groups.at(-1);
          if(a.total/a.count<=b.total/b.count)break;
          a.total+=b.total;a.count+=b.count;groups.pop();
        }
      });
      const first=groups[0].total/groups[0].count;
      const last=groups.at(-1).total/groups.at(-1).count+(layer.length-1)*stepX;
      const offset=depth?Math.max(-72,Math.min(72,(width-first-last)/2)):0;
      let j=0;
      for(const group of groups){
        const x=Math.max(left,Math.min(right,group.total/group.count+offset));
        for(let k=0;k<group.count;k++){
          const n=layer[j];
          n.x=Math.round(x+j*stepX);
          n.y=top+depth*stepY;
          j++;
        }
      }
    });
    return top+(levels.length-1)*stepY+cardH;
  }

  function ripple({report,chosen,alternative,focus,unit,esc=xml}){
    const safe=v=>esc(plain(v));
    const {byId,roots,independent}=forest(report,chosen,alternative);
    const primary=tiers(roots),other=tiers(independent);
    const widest=[...primary,...other].reduce((m,l)=>Math.max(m,l.length),0);
    const width=Math.max(minWidth,widest*stepX+16);
    const sep=layout(primary,width,pad);
    const height=layout(other,width,other.length?sep+54:sep)+pad;
    const active=new Set();
    for(let n=byId.get(focus);n;n=n.parent)active.add(n);
    const layers=[...primary,...other],links=[],cards=[];
    const unitText=safe(unit);
    function word(x,y,value,color,size,weight=400,anchor='start'){
      return `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="var(--${color})" font-size="${size}" font-weight="${weight}">${value}</text>`;
    }
    if(other.length){
      links.push(`<path d="M${pad} ${sep+21} H${width-pad}" stroke="var(--line)" stroke-dasharray="4 4"/>`);
      links.push(word(pad,sep+42,'独立变化 · 尚无资源证据连至改选任务','muted',12,500));
    }
    for(const layer of layers)for(const n of layer){
      const {id,row,edge,parent,x,y}=n;
      const selected=focus===id,root=!parent&&roots.includes(n),chosenRoot=id===chosen;
      const label=root?(chosenRoot?'原选':'改选'):edge?edge.resource:'独立变化';
      let note='';
      if(parent){
        const x0=parent.x,y0=parent.y+cardH,cy=(y0+y)/2;
        const stroke=active.has(n)?'var(--blue)':'var(--light)';
        const w=active.has(n)?2.15:1.45;
        note=`${safe(parent.id)} · ${safe(edge.resource)} · ${edge.side==='trial'?'试排':'基准'}占用 [${fmt(edge.start)}, ${fmt(edge.end)}) ${unitText}`;
        links.push(`<g data-from="${safe(parent.id)}" data-to="${safe(id)}"><title>${note}</title><path d="M${x0} ${y0} C${x0} ${cy+5} ${x} ${cy-5} ${x} ${y-5}" fill="none" stroke="${stroke}" stroke-width="${w}"/><path d="M${x-3.5} ${y-6} L${x} ${y-1} L${x+3.5} ${y-6}Z" fill="${stroke}"/></g>`);
      }
      const v=row.delta,delta=v==null?'—':(v>0?'+':v<0?'−':'')+fmt(Math.abs(v));
      const color=v>0?'rose':v<0?'mint':'muted';
      const change=Number.isFinite(n.when)?'t = '+fmt(n.when):'无变化';
      const textValue=v==null?delta:delta+' '+unitText;
      const border=selected?'blue':active.has(n)?'primary':root?'light':'line';
      const left=x-card/2;
      const desc=`${safe(id)}，${safe(label)}，${change}，交付变化 ${textValue}${note?'，'+note:''}`;
      const detail=clip(change,9);
      cards.push(`<g class="scope-ripple-node" data-track="${safe(id)}" tabindex="0" role="button" aria-label="${desc}" aria-pressed="${selected}" style="cursor:pointer"><title>${desc}</title>
        <rect x="${left}" y="${y}" width="${card}" height="${cardH}" rx="9" fill="var(--${selected?'wash':'surface'})" stroke="var(--${border})" stroke-width="${selected?2:1.25}"/>
        ${word(left+11,y+21,safe(clip(id,delta.length>4?6:8)),'ink',13.5,650)}
        ${word(left+card-10,y+21,safe(clip(delta,7)),color,14,700,'end')}
        ${word(left+11,y+40,safe(clip(label,8)),root?'blue':'muted',11.5,root?650:500)}
        ${word(left+card-10,y+40,safe(detail),'muted',11.5,400,'end')}
      </g>`);
    }
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="group" aria-label="首变任务及资源占用联系，时间单位 ${unitText}" font-family="var(--font)" style="display:block">
      <style>.scope-ripple-node:hover rect,.scope-ripple-node:focus-visible rect{stroke:var(--blue);stroke-width:2}.scope-ripple-node:focus-visible{outline:none}</style>
      ${links.join('')}${cards.join('')}</svg>`;
    return {svg,width,height};
  }
  S.ripple=ripple;
  // Standalone plate for local sharing. Keep text editable and the time origin explicit.
  S.impactSheet=function({model,active,trial,focus}){
    const {d}=model,run=model.runs.get(active),record=run.records[trial.index];
    const {report,task}=trial;
    const graph=ripple({report,chosen:record.chosen,alternative:task,focus,unit:d.unit});
    const palette={ink:'#14243e',muted:'#506079',text:'#284565',blue:'#2657c9',primary:'#426fc8',
      mint:'#00795b',rose:'#ba4226',surface:'#ffffff',light:'#74869d',line:'#b2bfce',wash:'#eff5ff'};
    const marks=graph.svg.slice(graph.svg.indexOf('>')+1,-6)
      .replace(/<style>[\s\S]*?<\/style>/g,'')
      .replace(/ (?:data-track|tabindex|aria-pressed|aria-label|style|role)="[^"]*"/g,'')
      .replace(/var\(--([a-z]+)\)/g,(_,key)=>palette[key])
      .replace(/font-weight="650"/g,'font-weight="700"');
    const width=graph.width,height=graph.height+162,astro=d.domain==='astro';
    const stamp=v=>d.origin!=null?[Math.floor((d.origin+v)/60),(d.origin+v)%60].map(k=>String(k).padStart(2,'0')).join(':'):v+' '+d.unit;
    const x=18,y=graph.height+101;
    const label=(x,y,str,size=13,color=palette.muted,bold=400)=>`<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${bold}">${xml(str)}</text>`;
    const rule=run.rule.name;
    const heading=`${d.title}　·　${stamp(record.at)}　${record.chosen} → ${task}`;
    const second=astro&&!model.external?`按时价值 ${run.point.score} → ${trial.point.score} 分`:`P95 时延 ${run.point.p95} → ${trial.point.p95} ${d.unit}`;
    const first=`平均时延 ${run.point.mean.toFixed(2)} → ${trial.point.mean.toFixed(2)} ${d.unit}`;
    const widthMm=182,heightMm=+(widthMm*height/width).toFixed(3);
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${widthMm}mm" height="${heightMm}mm" viewBox="0 0 ${width} ${height}" font-family="Arial, Microsoft YaHei, sans-serif" role="img">
      <title>${xml(heading)}</title><rect width="${width}" height="${height}" fill="white"/>
      ${label(x,28,heading,19,palette.ink,700)}
      ${label(x,53,`${model.external?'外部重排':'合成试验'}　·　${rule}　·　第 ${trial.index+1} 次分派改选一次　·　${first}　·　${second}`,12)}
      ${label(x,78,`${report.changed} 项过程变化　　${report.earlier} 项提前　　${report.later} 项推迟　　${report.changed-report.earlier-report.later} 项仅过程变化`,14,palette.blue,700)}
      <g transform="translate(0 92)">${marks}</g>
      <path d="M18 ${y}H${width-18}" stroke="#dce3eb" fill="none"/>
      ${label(x,y+22,`右上角为交付时间变化（${d.unit}），负值提前，正值推迟。t 为自 ${stamp(0)} 起首个变化阶段的较早开工时刻。`,12)}
      ${label(x,y+43,'连线表示该阶段存在资源占用交集，每项最多显示一条上游联系。未显示的环节也可能影响结果。',12)}
    </svg>`;
    return {svg,width,height,widthMm,heightMm,info:{kind:'impact'}};
  };
})(globalThis.Scope ||= {});

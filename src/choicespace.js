(function choicespace(S){
  'use strict';
  // The SVG is mounted inline so its colour tokens follow the surrounding application.
  const labels={p95:'P95 时延',span:'总工期',loss:'逾期价值损失',late:'逾期任务数'};
  const safe=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const round=n=>+n.toFixed(4);
  const show=n=>String(+n.toPrecision(7));

  function scale(values,start,end,n,integer){
    let lo=Math.min(...values),hi=Math.max(...values);
    if(lo===hi){
      const half=Math.max(integer?1:0.5,Math.abs(lo)*.03);
      lo=Math.max(0,lo-half);hi+=half;
    }
    const rough=(hi-lo)/n,base=10**Math.floor(Math.log10(rough));
    const step=Math.max(integer?1:0,([1,2,2.5,5,10].find(k=>k*base>=rough)||10)*base);
    const stride=integer?Math.ceil(step):step;
    const a=Math.max(0,Math.floor(lo/stride+1e-9)*stride),b=Math.ceil(hi/stride-1e-9)*stride;
    const span=b-a||hi-lo;
    const at=v=>start+(v-a)/span*(end-start);
    const ticks=Array.from({length:Math.round(span/stride)+1},(_,i)=>+(a+i*stride).toPrecision(13));
    return {at,ticks};
  }

  // Clip each local hit target against the bisectors of neighbouring markers.
  // A later-painted halo must not steal clicks from adjacent data points.
  function hitArea(g,all){
    const {x,y}=g,r=10;
    let points=[[x-r,y-r],[x+r,y-r],[x+r,y+r],[x-r,y+r]];
    for(const other of all){
      if(g===other)continue;
      const dx=other.x-x,dy=other.y-y,dd=dx*dx+dy*dy;
      if(dd>8*r*r||dd===0)continue;
      const side=p=>(p[0]-x)*dx+(p[1]-y)*dy-dd/2;
      const cut=[];
      points.forEach((a,i)=>{
        const b=points[(i+1)%points.length],u=side(a),v=side(b);
        if(u<=0)cut.push(a);
        if((u<0&&v>0)||(u>0&&v<0)){
          const t=u/(u-v);
          cut.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
        }
      });
      points=cut;
    }
    return 'M'+points.map(p=>p.map(round).join(' ')).join('L')+'Z';
  }

  S.choiceSpace=function({points,active,metric,unit,probe,esc=safe}){
    if(!Object.hasOwn(labels,metric))throw Error('未知的方案评价指标');
    const valid=points.filter(p=>Number.isFinite(p.mean)&&p.mean>=0&&Number.isFinite(p[metric])&&p[metric]>=0);
    const buckets=new Map();
    for(const point of valid){
      const u=point.mean,v=point[metric],key=`${u},${v}`;
      if(!buckets.has(key))buckets.set(key,{u,v,items:[]});
      buckets.get(key).items.push(point);
    }
    const groups=Array.from(buckets.values()).sort((a,b)=>a.u-b.u||a.v-b.v);
    let best=Infinity;
    const nonDominated=new Set();
    for(const g of groups){
      g.front=g.v<best;
      if(g.front){
        best=g.v;
        for(const point of g.items)nonDominated.add(point.id);
      }
      g.selected=g.items.findIndex(p=>p.id===active);
    }
    const front=valid.filter(p=>nonDominated.has(p.id)).map(p=>p.id);
    const Xlabel=`平均时延 (${unit})`;
    const Ylabel=labels[metric]+` (${metric==='late'?'项':metric==='loss'?'分':unit})`;
    const body=[`<svg xmlns="http://www.w3.org/2000/svg" class="choice-space" viewBox="0 0 360 214" width="100%" role="group" aria-label="${esc(Xlabel)} 与 ${esc(Ylabel)}，两指标越小越好">`,
      `<style>.choice-space [data-policy]{cursor:pointer;outline:none}.choice-space [data-policy]:hover .choice-focus,.choice-space [data-policy]:focus-visible .choice-focus{opacity:1}</style>`];
    const muted='var(--muted,#65738e)',ink='var(--text,#384562)',axis='var(--line,#e1e6ef)',grid='var(--hair,#eaf0f6)';
    const blue='var(--blue,#2a55e9)',green='var(--mint,#0c9069)',surface='var(--surface,#fff)';
    const text=(x,y,value,anchor='middle',fill=muted,size=10.5)=>body.push(`<text x="${round(x)}" y="${round(y)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${esc(String(value))}</text>`);
    const line=(x,y,u,v,color,extra='')=>body.push(`<line x1="${round(x)}" y1="${round(y)}" x2="${round(u)}" y2="${round(v)}" stroke="${color}" ${extra}/>`);
    const result=()=>({svg:body.join('')+'</svg>',front,groups:groups.length});
    if(!groups.length){text(180,109,'暂无可比较的方案');return result();}
    const trial=probe&&Number.isFinite(probe.mean)&&Number.isFinite(probe[metric]);
    // Include the trial in the axes only. The benchmark set stays fixed.
    const extent=trial?groups.concat({u:probe.mean,v:probe[metric]}):groups;
    const Ys=scale(extent.map(g=>g.v),161,31,4,metric==='late');
    const widths=Ys.ticks.map(v=>show(v).length);
    const left=Math.max(31,Math.max(...widths)*6.2+9),right=349,base=173;
    const xs=extent.map(g=>g.u);
    const Xs=scale(xs,left+12,right-12,xs.some(x=>show(x).length>6)?3:5,false);
    const pos=(x,y)=>`${round(x)} ${round(y)}`;
    text(left,13,Ylabel,'start',ink,11.5);
    text(right,13,'两轴均越小越好','end',muted,10.5);
    text((left+right)/2,208,Xlabel,'middle',ink,11.5);
    for(const v of Ys.ticks){
      const y=Ys.at(v);
      line(left,y,right,y,grid);
      text(left-7,y+3.6,show(v),'end');
    }
    for(const v of Xs.ticks){
      const x=Xs.at(v);
      line(x,20,x,base,grid);
      text(x,188,show(v),x>323&&show(v).length>6?'end':'middle');
    }
    line(left,20,left,base,axis);line(left,base,right,base,axis);
    for(const g of groups){g.x=Xs.at(g.u);g.y=Ys.at(g.v);}
    const selected=groups.find(g=>g.selected!==-1);
    if(selected){
      const {x,y}=selected;
      body.push(`<path d="M${pos(left,y)}H${round(x)}V${base}" fill="none" stroke="${blue}" stroke-dasharray="3 3" opacity=".42"/>`);
    }
    const bestGroups=groups.filter(g=>g.front);
    if(bestGroups.length>1){
      const steps=bestGroups.map((g,i)=>i?`H${round(g.x)}V${round(g.y)}`:`M${pos(g.x,g.y)}`).join('');
      body.push(`<path d="${steps}" fill="none" stroke="${green}" stroke-width="1.5" stroke-dasharray="4 3" opacity=".85"/>`);
    }
    const rank=g=>g.selected>=0?2:g.front?1:0;
    for(const g of [...groups].sort((a,b)=>rank(a)-rank(b))){
      const on=g.selected>=0,x=round(g.x),y=round(g.y);
      const next=g.items[(g.selected+1)%g.items.length];
      const hint=[`${Xlabel} ${show(g.u)}`,`${Ylabel} ${show(g.v)}`,g.front?'非支配':'被支配',
        g.items.map(t=>(t.id===active?'当前方案 · ':'')+t.name).join('、'),
        g.items.length>1?`${g.items.length} 个方案重合，点击切换至 ${next.name}`:`选择 ${next.name}`].join('　');
      body.push(`<g data-policy="${esc(String(next.id))}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${esc(hint)}"><title>${esc(hint)}</title>`,
        `<path d="${hitArea(g,groups)}" fill="transparent" pointer-events="all"/>`,
        `<g transform="translate(${x} ${y})" pointer-events="none">`);
      if(on){
        body.push(`<circle r="10" fill="${blue}" opacity=".16"/><circle r="6.3" fill="${blue}" stroke="${surface}" stroke-width="1.7"/>`);
      }else if(g.front){
        body.push(`<path d="M0 -5.9L5.9 0L0 5.9L-5.9 0Z" fill="${green}" stroke="${surface}" stroke-width="1.2"/>`);
      }else{
        body.push(`<circle r="3.9" stroke="${muted}" stroke-width="1.55" fill="${surface}"/>`);
      }
      body.push(`<circle class="choice-focus" r="8.5" fill="none" opacity="0" stroke="${blue}" stroke-width="1.4"/></g></g>`);
    }
    if(trial&&selected){
      const x=Xs.at(probe.mean),y=Ys.at(probe[metric]),gap=Math.hypot(x-selected.x,y-selected.y);
      const color='var(--probe,#c36b10)';
      body.push('<g pointer-events="none" class="trial-probe">');
      if(gap>17){
        const dx=(x-selected.x)/gap,dy=(y-selected.y)/gap;
        line(selected.x+dx*7,selected.y+dy*7,x-dx*6,y-dy*6,color,'stroke-width="1.7" stroke-dasharray="4 2"');
        if(gap>28)body.push(`<path fill="${color}" d="M${pos(x-dx*5,y-dy*5)} L${pos(x-dx*12+dy*3,y-dy*12-dx*3)} L${pos(x-dx*12-dy*3,y-dy*12+dx*3)}Z"/>`);
      }
      const r=gap<8?9:5;
      body.push(`<rect x="${round(x-r)}" y="${round(y-r)}" width="${2*r}" height="${2*r}" rx="1" fill="none" stroke="${color}" stroke-width="2.4"/></g>`);
    }
    return result();
  };
})(globalThis.Scope ||= {});

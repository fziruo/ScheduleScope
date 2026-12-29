'use strict';
(()=>{
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=n=>String(+n.toPrecision(8));
  const px=n=>+n.toFixed(3);
  const groups={device:'设备',cpu:'计算',ground:'接收端'};
  const colors=['#3577dc','#7959c9','#09868f','#16996f','#ac5581','#a17a23','#527398'];
  const key=a=>JSON.stringify([a.task,a.kind,a.start,a.end,[...a.resources].sort()]);
  const buttons=(attr,items,current)=>`<div class="ss-tv-set">${Object.entries(items).map(([k,name])=>
    `<button type="button" data-${attr}="${k}" aria-pressed="${k===current}">${name}</button>`).join('')}</div>`;

  // Pair matching reservations one-for-one, independent of resource ordering.
  function populate(rows,plans,events){
    const counts=plans.map(list=>{
      const m=new Map();
      for(const a of list)m.set(key(a),(m.get(key(a))||0)+1);
      return m;
    });
    plans.forEach((list,i)=>{
      for(const a of list){
        const other=counts[1-i],token=key(a),matches=other?.get(token)||0;
        if(matches)other.set(token,matches-1);
        const changed=!!other&&!matches;
        const event=i===0&&events.has(a.event);
        for(const id of a.resources){
          const row=rows.get(id);
          if(!row)continue;
          row.bars[i].push({a,changed,event});
          if(changed)row.changed=true;
        }
      }
    });
  }

  // Concurrent activity on a shared resource gets separate, clickable tracks.
  function pack(bars){
    const tracks=[[]];
    for(const b of bars.sort((u,v)=>u.a.start-v.a.start||u.a.end-v.a.end)){
      const available=tracks.find(t=>!t.length||t.at(-1).a.end<=b.a.start);
      if(available)available.push(b);
      else tracks.push([b]);
    }
    return tracks;
  }

  function ticks(limit){
    const raw=limit/10;
    const mag=10**Math.floor(Math.log10(raw));
    const step=([1,2,2.5,5,10].find(n=>mag*n>=raw)||10)*mag;
    const ticks=[0];
    if(step>0)for(let i=1;i*step<limit-step*.6;i++)ticks.push(i*step);
    ticks.push(limit);
    return ticks;
  }

  (globalThis.Scope ||= {}).timelineView=({base,trial,scene,decision,focus,mode='device',filter='all'})=>{
    const compare=!!trial,plans=compare?[base.activities,trial.activities]:[base.activities];
    const events=new Set((base.choices||[]).map(c=>c.event).filter(Number.isInteger));
    const names=new Map(scene.resources.map(r=>[r.id,r.name||r.id]));
    const types=new Map(scene.types.map((t,i)=>[t.id,{label:t.name||t.id,color:colors[i%colors.length]}]));
    for(const plan of plans)for(const a of plan){
      if(!types.has(a.kind))types.set(a.kind,{label:a.kind,color:colors[types.size%colors.length]});
    }
    const modes=Object.fromEntries(Object.entries(groups).filter(([id])=>scene.resources.some(r=>r.group===id)));
    if(!Object.hasOwn(modes,mode))mode=Object.keys(modes)[0];
    const rows=new Map(scene.resources.filter(r=>r.group===mode).map(r=>[r.id,{...r,bars:plans.map(()=>[]),changed:false}]));
    populate(rows,plans,events);
    const all=[...rows.values()],changed=all.filter(r=>r.changed);
    const shown=compare&&filter==='changed'?changed:all;
    const kinds=new Set();
    let canChoose=false;
    for(const r of all)for(const lane of r.bars)for(const bar of lane){
      kinds.add(bar.a.kind);
      if(bar.event)canChoose=true;
    }
    const head=`<div class="ss-tv-head"><h3>资源排程</h3>
      ${buttons('mode',modes,mode)}
      ${compare?buttons('filter',{all:'全部资源',changed:`受影响 ${changed.length}`},filter):''}</div>
      <div class="ss-tv-key">${[...types].filter(([id])=>kinds.has(id)).map(([,t])=>`<span><i style="background:${t.color}"></i>${esc(t.label)}</span>`).join('')}
      ${compare?'<span><i class="ss-tv-change"></i>发生变化</span>':''}
      ${canChoose?'<span><i class="ss-tv-pick"></i>可改选</span>':''}
      <span><i class="ss-tv-ring"></i>当前任务</span>
      <span class="ss-tv-hint">${compare?'上排为基准，下排为改选':'基准排程'} · ${canChoose?'点击带圆点的活动选择决策':'点击活动查看任务'}</span></div>`;
    if(!shown.length)return `<section class="ss-tv">${head}<div class="ss-tv-empty">${all.length?'本组没有发生变化的资源':'暂无资源'}</div></section>`;

    const unit=esc(scene.unit),limit=scene.horizon>0?scene.horizon:1;
    const W=1190,L=168,R=W-35;
    const x=t=>px(t/limit*(R-L)+L);
    const h=Math.max(9,Math.min(compare?14:18,Math.floor(165/shown.length)));
    const at=decision?.at;
    let grid='',marks='',rings='',targets='',height=0;
    for(const [index,{id,bars,changed}] of shown.entries()){
      const tracks=bars.map(pack);
      const pitch=10+tracks.reduce((n,t)=>n+t.length*(h+3),0);
      const mid=height+pitch/2;
      const selected=decision?.old?.team?.includes(id)||decision?.new?.team?.includes(id);
      const name=String(names.get(id));
      const label=[...name].length>10?[...name].slice(0,9).join('')+'…':name;
      grid+=`<rect x="0" y="${height}" width="${W}" height="${pitch}" rx="4" fill="${selected?'var(--wash)':index%2?'var(--subtle)':'var(--surface)'}"/>
        <text x="14" y="${mid+4}" font-size="12" font-weight="600" fill="${selected?'var(--blue)':'var(--text)'}"><title>${esc(name)} · ${esc(id)}</title>${esc(label)}</text>`;
      if(changed)grid+=`<circle cx="6" cy="${mid}" r="3" fill="#df701d"/>`;
      let top=height+6;
      tracks.forEach((lane,i)=>{
        if(compare)grid+=`<text x="${L-12}" y="${top+lane.length*(h+3)/2+2}" text-anchor="end" fill="${i?'var(--ss-orange)':'var(--muted)'}" font-size="10">${i?'改':'基'}</text>`;
        for(const ordered of lane){
          ordered.forEach(({a,changed,event},j)=>{
            const current=decision&&(i?a.task===decision.alternative&&a.start===decision.new?.start&&a.kind===decision.new?.kind:
              event&&decision.event===a.event);
            const active=current||a.task===focus;
            const left=x(a.start),right=x(a.end),w=Math.max(1,right-left),type=types.get(a.kind);
            marks+=`<rect fill="${changed&&i?'#ea812b':type.color}" x="${left}" y="${top}" width="${w}" height="${h}" rx="${Math.min(w/3,2)}" stroke="var(--surface)" stroke-width=".45" opacity="${compare&&!changed&&!active ? .64 : 1}"/>`;
            if(changed&&!i)marks+=`<path d="M${left} ${top+h-1}h${w}" stroke="#dc7020" stroke-width="1.8"/>`;
            if(event)rings+=`<circle cx="${left+w/2}" cy="${top+3}" r="2.3" fill="#102e61" stroke="#fff" stroke-width="1"/>`;
            if(active)rings+=`<rect x="${left-2}" y="${top-1.5}" width="${w+4}" height="${h+3}" rx="3" fill="none" stroke="${current&&i?'var(--ss-orange)':'var(--ink)'}" stroke-width="1.8"/>`;
            // Expand small hit areas into free gaps, without moving the marks.
            const gapLeft=j?(x(ordered[j-1].a.end)+left)/2:L;
            const gapRight=j+1<ordered.length?(right+x(ordered[j+1].a.start))/2:R;
            const pad=Math.max(0,(16-w)/2),a0=Math.max(gapLeft,left-pad),a1=Math.min(gapRight,right+pad);
            const tip=esc(`${i?'改选':'基准'} · ${a.task} · ${type.label}\n${a.resources.map(r=>names.get(r)||r).join(' + ')} · ${fmt(a.start)}–${fmt(a.end)} ${scene.unit}${changed?' · 发生变化':''}${event?`\n查看决策 ${a.event}`:''}`);
            targets+=`<rect class="ss-tv-target" ${event?`data-event="${a.event}"`:`data-focus="${esc(a.task)}"`} x="${px(a0)}" y="${top-1.5}" width="${px(Math.max(1,a1-a0))}" height="${h+3}" rx="2" role="button" tabindex="0" aria-label="${tip}"><title>${tip}</title></rect>`;
          });
          top+=h+3;
        }
      });
      height+=pitch;
    }

    let axis=`<text x="13" y="32" font-size="12" fill="var(--muted)">时间 / ${unit}</text>`;
    for(const t of ticks(limit)){
      grid+=`<path d="M${x(t)} 0V${height}" stroke="var(--line)" pointer-events="none"/>`;
      axis+=`<text x="${x(t)}" y="32" text-anchor="middle" font-size="12" fill="var(--muted)">${fmt(t)}</text>`;
    }
    if(Number.isFinite(at)&&at>=0&&at<=limit){
      const flag=Math.max(L,Math.min(R-146,x(at)-73));
      grid+=`<path d="M${x(at)} 0V${height}" stroke="#d6681d" stroke-width="1.4" stroke-dasharray="4 3" pointer-events="none"/>`;
      axis+=`<rect x="${flag}" y="0" width="146" height="17" rx="5" fill="#fff0e2"/>
        <text x="${flag+73}" y="12.2" text-anchor="middle" font-weight="600" font-size="11" fill="#a34308">决策 · ${fmt(at)} ${unit}</text>`;
    }
    return `<section class="ss-tv">${head}<div class="ss-tv-scroll"><svg class="ss-tv-plot ss-tv-axis" viewBox="0 0 ${W} 41">${axis}</svg>
      <svg class="ss-tv-plot" viewBox="0 0 ${W} ${height}" role="group" aria-label="${modes[mode]}时间排程">${grid}<g pointer-events="none">${marks}${rings}</g>${targets}</svg></div></section>`;
  };
})();

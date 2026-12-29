'use strict';
(()=>{
  const metrics={score:'得分',onTime:'按时数量',products:'产出数量'};
  const colors=['#3577dc','#7959c9','#09868f','#16996f','#ac5581','#a17a23','#527398'];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=n=>Number.isFinite(n)?String(+n.toPrecision(7)):'—';
  const time=n=>Number.isFinite(n)?String(n):'—';
  const signed=n=>!n?'0':(n>0?'+':'−')+fmt(Math.abs(n));
  const key=a=>JSON.stringify([a.kind,a.start,a.end,[...a.resources].sort()]);
  const blank={score:0,onTime:0,products:0,visits:0,first:null,last:null};

  function indexPlan(plan){
    const stats=new Map((plan.alerts||[]).map(t=>[t.id,t]));
    const byTask=new Map();
    for(const a of plan.activities){
      if(!byTask.has(a.task))byTask.set(a.task,[]);
      byTask.get(a.task).push(a);
    }
    for(const list of byTask.values())list.sort((a,b)=>a.start-b.start||a.end-b.end);
    return {stats,byTask};
  }

  // Match identical activity records as multisets, independently of input order.
  function changes(lanes){
    const counts=lanes.map(list=>{
      const counts=new Map();
      for(const a of list)counts.set(key(a),(counts.get(key(a))||0)+1);
      return counts;
    });
    return lanes.map((list,i)=>list.map(a=>{
      const other=counts[1-i],token=key(a),n=other?.get(token)||0;
      if(n)other.set(token,n-1);
      return !!other&&!n;
    }));
  }

  // Apply all starts and ends at the same instant together. A shorter
  // reservation first diverges at its end, not at its shared start.
  function firstDifference({lanes},{unit,resource,stage}){
    const events=new Map();
    lanes.forEach((list,i)=>{
      for(const a of list)for(const time of [a.start,a.end]){
        if(!events.has(time))events.set(time,[]);
        events.get(time).push({i,a,delta:time===a.start?1:-1});
      }
    });
    const state=new Map();
    for(const t of [...events.keys()].sort((a,b)=>a-b)){
      const changed=new Set();
      for(const {i,a,delta} of events.get(t)){
        for(const id of a.resources){
          if(!state.has(id))state.set(id,[new Map(),new Map()]);
          const entries=state.get(id)[i];
          const count=(entries.get(a.kind)||0)+delta;
          if(count)entries.set(a.kind,count);
          else entries.delete(a.kind);
          changed.add(id);
        }
      }
      for(const id of changed){
        const [left,right]=state.get(id);
        if(left.size===right.size&&[...left].every(([k,n])=>right.get(k)===n))continue;
        const summary=m=>[...m].map(([k,n])=>stage(k)+(n>1?' × '+n:'')).join(' + ')||'无该任务活动';
        return `<b>${time(t)} ${unit}</b> · ${resource(id)}　${summary(left)} → ${summary(right)}`;
      }
    }
    return '两次排程中的可见资源占用相同';
  }

  // The grid has four equal intervals. Round the domain itself so the
  // labels, activity bars and decision marker share exactly the same scale.
  function localAxis(start,end,horizon){
    const pad=(end-start)*.05;
    const left=Math.max(0,start-pad),right=Math.min(horizon,end+pad);
    const step=Math.ceil((right-left)/4);
    const origin=Math.min(Math.floor(left),Math.floor(horizon-4*step));
    if(end-start>=4&&origin>=0&&origin+4*step>=end){
      return [0,1,2,3,4].map(i=>origin+i*step);
    }
    // Preserve fractional horizons and small spans, even at large offsets.
    return [left,...[1,2,3].map(i=>left+(right-left)*i/4),right];
  }

  function timeline(lanes,{horizon,unit,at,tip,color}){
    const actions=lanes.flat();
    if(!actions.length)return '<p class="ss-ef-note">所选任务没有执行记录。</p>';
    let start=Infinity,end=0;
    for(const a of actions){
      start=Math.min(start,a.start);
      end=Math.max(end,a.end);
    }
    const axis=localAxis(start,end,horizon);
    const low=axis[0],high=axis[4];
    const span=high-low||1;
    const pos=t=>+(100*(t-low)/span).toFixed(5);
    const labels=axis.map(t=>{
      for(let digits=7;digits<=15;digits++){
        const rounded=+t.toPrecision(digits);
        if(Math.abs(rounded-t)<=span*1e-6&&rounded<=horizon)return String(rounded);
      }
      return time(t);
    });
    const chars=Math.max(...labels.map(s=>s.length));
    const ticks=labels.map(s=>`<span>${s}</span>`).join('');
    const inView=Number.isFinite(at)&&at>=low&&at<=high;
    const tracks=lanes.map((list,i)=>{
      const ends=[];
      const bars=list.map(a=>{
        let layer=ends.findIndex(t=>t<=a.start);
        if(layer<0)layer=ends.length;
        ends[layer]=a.end;
        return `<i style="background:${color(a.kind)};left:${pos(a.start)}%;top:${7+layer*13}px;width:${pos(a.end)-pos(a.start)}%" title="${tip(a)}"></i>`;
      }).join('');
      return `<div class="ss-ef-track"><span>${i?'改选':'基准'}</span>
        <div style="height:${12+13*Math.max(1,ends.length)}px">${bars||'未执行'}
        ${inView?`<em style="left:${pos(at)}%" title="改选时刻 ${at} ${unit}"></em>`:''}</div></div>`;
    }).join('');
    return `<div class="ss-ef-scroll"><div class="ss-ef-chart" style="--tick-width:${chars}ch"><div class="ss-ef-axis">${ticks}</div>${tracks}
      ${inView?`<div class="ss-ef-time">虚线为改选时刻 · ${at} ${unit}</div>`:''}</div></div>`;
  }

  function detail(row,{scene,decision}){
    const {id,plans,lanes,mismatch}=row;
    const names=new Map(scene.resources.map(r=>[r.id,r.name||r.id]));
    const kinds=new Map(scene.types.map((t,i)=>[t.id,{name:t.name||t.id,color:colors[i%colors.length]}]));
    const observed=new Set(lanes.flat().map(a=>a.kind));
    const stage=k=>esc(kinds.get(k)?.name||k);
    const color=k=>kinds.get(k)?.color||'#527398';
    const resource=r=>esc(names.get(r)||r);
    const resources=a=>a.resources.map(resource).join(' · ');
    const unit=esc(scene.unit);
    const times=a=>time(a.start)+'–'+time(a.end);
    const tip=a=>`${stage(a.kind)} · ${times(a)} ${unit} · ${resources(a)}`;
    const view={unit,stage,resource,color,tip,horizon:scene.horizon,at:decision?.at};
    const icon=k=>`<i style="background:${color(k)}"></i>`;
    const legend=[...observed].map(k=>`<span>${icon(k)}${stage(k)}</span>`).join('');
    const stats=Object.entries({...metrics,visits:'执行次数'}).map(([k,name])=>
      `<span>${name}<b>${plans.map(p=>fmt(p[k])).join(' → ')}</b></span>`).join('');
    const lists=lanes.map((list,i)=>{
      const p=plans[i];
      const delivery=p.first==null?'':p.first===p.last?`交付 ${time(p.first)} ${unit}`:`首次交付 ${time(p.first)} · 末次交付 ${time(p.last)} ${unit}`;
      const entries=list.map((a,j)=>`<div class="ss-ef-entry"><span>${icon(a.kind)}${stage(a.kind)}</span>
        <b>${times(a)}</b>${mismatch[i][j]?`<em>${i?'仅改选':'仅基准'}</em>`:''}<small>${resources(a)}</small></div>`).join('');
      return `<div><div class="ss-ef-sub"><strong>${i?'改选':'基准'}</strong><span>${delivery}</span></div>
        ${entries||'<p class="ss-ef-note">未执行</p>'}</div>`;
    }).join('');
    const role=decision?.alternative===id?'改选任务':decision?.original===id?'原选任务':'';
    return `<article><div class="ss-ef-head"><h3>${esc(id)}</h3><span>${role}</span><small>时间单位 · ${unit}</small></div>
      <div class="ss-ef-stats">${stats}</div><div class="ss-ef-legend">${legend}</div>${timeline(lanes,view)}
      ${plans.length>1?`<div class="ss-ef-diff">首个可见占用差异　${firstDifference(row,view)}</div>`:''}
      <div class="ss-ef-lists">${lists}</div>
      ${plans.length>1?'<div class="ss-ef-note">两列按开始时间排列。标记表示另一方案没有完全相同的活动记录。</div>':''}</article>`;
  }

  (globalThis.Scope ||= {}).effectView=ctx=>{
    let {base,trial,focus,metric='score'}=ctx;
    if(!Object.hasOwn(metrics,metric))metric='score';
    const inputs=(trial?[base,trial]:[base]).map(indexPlan);
    const ids=new Set(inputs.flatMap(p=>[...p.stats.keys(),...p.byTask.keys()]));
    const rows=[...ids].map(id=>{
      const plans=inputs.map(p=>p.stats.get(id)||blank);
      const lanes=inputs.map(p=>p.byTask.get(id)||[]);
      const mismatch=changes(lanes);
      const diff=trial?(plans[1][metric]??0)-(plans[0][metric]??0):0;
      const changed=!!trial&&(mismatch.some(v=>v.includes(true))||
        Object.keys(blank).some(k=>plans[0][k]!==plans[1][k]));
      return {id,plans,lanes,mismatch,delta:diff,changed};
    }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||a.id.localeCompare(b.id));
    const chosen=rows.find(r=>r.id===focus)||rows.find(r=>r.changed)||rows[0];
    const wrap=body=>`<section class="ss-ef-panel">${body}${chosen?detail(chosen,ctx):''}</section>`;
    if(!trial)return wrap('<article><h3>任务差异</h3><p class="ss-ef-note">完成改选后，可对照任务得分与执行记录。</p></article>');
    const shown=rows.filter(r=>r.changed||r===chosen);
    const max=shown.reduce((n,r)=>Math.max(n,Math.abs(r.delta)),0);
    const buttons=Object.entries(metrics).map(([k,v])=>`<button type="button" data-metric="${k}" aria-pressed="${metric===k}">${v}</button>`).join('');
    const bars=shown.map(r=>{
      const n=r.delta;
      const flag=!r.changed?'未变':!r.lanes[0].length&&r.lanes[1].length?'新增':r.lanes[0].length&&!r.lanes[1].length?'未执行':'';
      const side=n>0?'ss-ef-pos':n<0?'ss-ef-neg':'';
      return `<button type="button" data-focus="${esc(r.id)}" aria-pressed="${r===chosen}" title="${esc(r.id)} · ${r.plans.map(p=>fmt(p[metric])).join(' → ')}" class="ss-ef-row ${side}">
        <span>${esc(r.id)}${flag?`<small>${flag}</small>`:''}</span>
        <span class="ss-ef-bar">${n?`<i style="width:${Math.abs(n)/max*50}%"></i>`:''}</span><b>${signed(n)}</b></button>`;
    }).join('');
    return wrap(`<article><div class="ss-ef-head"><h3>任务差异</h3><div class="ss-ef-tabs">${buttons}</div></div>
      <div class="ss-ef-note">共 ${rows.filter(r=>r.changed).length} 个任务发生变化 · 按差值绝对值排序</div>
      <div class="ss-ef-caption"><span>任务</span><span>减少　　0　　增加</span><span>改选 − 基准</span></div>
      <div class="ss-ef-bars">${bars}</div></article>`);
  };
})();

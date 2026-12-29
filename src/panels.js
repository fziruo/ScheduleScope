(function panels(S){
  "use strict";
  const {icon,metrics}=S;
  S.panels=function(ctx){
    const {el,esc,fmt,time,duration,status,resource,state:s}=ctx;
    function cards(){
      const d=s.data,calc=q=>metrics(d,q),m=calc(s.plan),other=s.other&&calc(s.other);
      const hasValue=d.domain==='astro'&&d.tasks.every(t=>t.value!=null&&t.due!=null);
      const unit=d.unit==='min'?'分钟':d.unit;
      const dims=d.traceOnly?
        [['total','任务数量','layers','项',0],['count','活动数量','list','项',1],['resources','资源数量','server','个',2],['busy','资源利用率','pulse','%',3]]:
        [[m.due?'rate':'finished',m.due?'按时交付率':'已完成任务','done',m.due?'%':'项',0,1],
         [hasValue?'score':'p95',hasValue?'交付科学价值':'P95 时延',hasValue?'star':'timer',hasValue?'分':unit,1,hasValue?1:-1],
         ['mean','平均交付时延','clock',unit,2,-1],['busy','资源利用率','pulse','%',3,0]];
      const fill=(q,p,t=d.horizon)=>Object.assign(q,{count:p.activities.filter(e=>e.end<=t).length,resources:d.resources.length});
      fill(m,s.plan);if(other)fill(other,s.other);
      const samples=Array.from({length:18},(_,i)=>{
        const t=d.horizon*(i+1)/18;
        return fill(metrics(d,s.plan,t),s.plan,t);
      });
      function drawSpark(key,i){
        let vs=samples.map(q=>q[key]??0);
        if(key==='count'||key==='resources'||key==='total')return '';
        if(key==='busy')vs=S.profile(d,s.plan,null,18);
        const min=Math.min(...vs),range=Math.max(...vs)-min;
        if(range===0)return '';
        const pts=vs.map((v,j)=>[j*110/(vs.length-1),38-(v-min)*32/range]);
        const line=pts.map(([x,y],j)=>{
          if(!j)return 'M'+x+' '+y;
          const [a,b]=pts[j-1],mid=(a+x)/2;
          return 'C'+mid+' '+b+' '+mid+' '+y+' '+x+' '+y;
        }).join('');
        const id='spark'+i;
        return `<svg class="spark" viewBox="0 0 115 48" aria-label="${key==='busy'?'分时占用率':'全程累计走势'}"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--color)" stop-opacity=".22"/><stop offset="1" stop-color="var(--color)" stop-opacity="0"/></linearGradient></defs><path d="${line} L110 48H0Z" fill="url(#${id})"/><path d="${line}" fill="none" stroke="var(--color)" stroke-width="2.1" stroke-linejoin="round"/><circle cx="110" cy="${pts.at(-1)[1]}" r="3.3" fill="var(--color)" stroke="var(--surface)" stroke-width="1.5"/></svg>`;
      }
      el('metrics').innerHTML=dims.map(([key,name,glyph,u,c,dir],i)=>{
        const v=m[key],b=other?.[key],diff=v!=null&&b!=null?v-b:null;
        const sign=diff>0?'↑':diff<0?'↓':'';
        const info=key==='rate'?`${m.ontime} / ${m.due} 项按时`:
          key==='p95'?'95% 分位数':key==='busy'?`${d.resources.length} 个资源`:
          key==='score'?'仅计按时交付':key==='mean'?`${m.finished} 项已交付`:'全程统计';
        const style=diff*dir>0?'good':diff*dir<0?'bad':'neutral';
        const delta=diff===null?info:`<b class="${style}">${Math.abs(diff)<.00001?'持平':sign+' '+fmt(Math.abs(diff),1)+(u==='%'?' 个百分点':' '+u)}</b><span class="clip">较${esc(s.other.name)}</span>`;
        return `<div class="kpi c${c}" title="${info} · 全程指标"><div class="kpi-top">${icon(glyph)}${name}</div><strong>${fmt(v,1)}<small>${u}</small></strong><div class="delta">${delta}</div>${drawSpark(key,i)}</div>`;
      }).join('');
    }
    function compare(){
      const d=s.data,p=s.plan,q=s.other,host=el('compare');
      if(!q){host.innerHTML='<section class="panel empty">当前数据只有一个方案。导入包含两个方案的 JSON，即可对齐任务进行比较。</section>';return;}
      const items=p.entries.map(t=>{const ref=q.lookup.get(t.id);return {t,ref,change:t.end==null||ref.end==null?null:ref.end-t.end};});
      const faster=items.filter(r=>r.change>0).length,slower=items.filter(r=>r.change<0).length;
      const unavailable=items.filter(r=>r.change===null).length;
      const options=d.plans.filter(x=>x.id!==p.id).map(x=>`<option value="${esc(x.id)}" ${x.id===q.id?'selected':''}>${esc(x.name)}</option>`).join('');
      host.innerHTML=`<article class="panel section-panel">
        <div class="spaced wrap"><h2>任务交付对比</h2>
        <div class="inline fields"><span class="sub">参照</span><select id="reference" aria-label="参照方案">${options}</select><button class="icon" data-act="swap" title="互换方案" aria-label="互换方案">${icon('compare')}</button><strong class="clip">${esc(p.name)}</strong></div></div>
        <div class="spaced wrap compare-controls"><div class="inline fields wrap"><span class="good">提前 ${faster} 项</span><span class="bad">推迟 ${slower} 项</span><span class="sub">不变 ${items.filter(r=>r.change===0).length} 项</span>${unavailable?'<span class="sub">缺少交付记录 '+unavailable+' 项</span>':''}</div><label class="inline fields"><input id="changed" type="checkbox" ${s.onlyChanged?'checked':''}>仅看有变化的任务</label></div>
        <div id="pair"></div>
        <div class="spaced wrap"><h3>按交付时间变化排序</h3><div class="inline fields sub"><span class="refkey">○ ${esc(q.name)}</span><span class="curkey">● ${esc(p.name)}</span></div></div>
        <div class="comprows"><div class="comphead"><span>任务</span><span>交付时间</span><span>参照方案</span><span>当前方案</span><span>变化</span></div>
        ${items.filter(r=>!s.onlyChanged||r.t.end!==r.ref.end).sort((a,b)=>Math.abs(b.change??0)-Math.abs(a.change??0)).map(({t,ref,change})=>{
          const color=change>0?'good':change<0?'bad':'neutral';
          const x=t.end*100/d.horizon, y=ref.end*100/d.horizon;
          const series=change===null?'':`<i class="link" style="left:${Math.min(x,y)}%;width:${Math.abs(y-x)}%"></i><i class="point ref" style="left:${y}%"></i><i class="point" style="left:${x}%"></i>`;
          return `<button class="comprow ${t.id===s.focus?'active':''}" data-pair="${esc(t.id)}"><b class="clip">${esc(t.id)}</b><span class="comp-line ${color}">${series}</span><span>${time(ref.end)}</span><span>${time(t.end)}</span><span class="${color}">${change==null?'无法比较':!change?'不变':(change>0?'提前 ':'推迟 ')+duration(Math.abs(change))}</span></button>`;
        }).join('')||'<div class="empty">没有交付时间变化</div>'}</div></article>`;
      el('reference').onchange=e=>{s.ref=e.target.value;ctx.refresh();};
      el('changed').onchange=e=>{s.onlyChanged=e.target.checked;compare();};
      currentPair();
    }
    function currentPair(){
      const t=s.tasks.get(s.focus),q=s.other.lookup.get(s.focus),d=s.data;
      const a=Math.min(t.release,...[t.start,q.start].filter(x=>x!==null)), b=Math.max(t.end,q.end,t.due,a+1);
      const gap=(b-a)*.07,lo=Math.max(0,a-gap),span=b+gap-lo;
      const x=v=>100*(v-lo)/span;
      const line=(task,name)=>`<div class="pairrow"><span class="clip">${esc(name)}</span><div class="pairtrack">${task.steps.map(e=>{
        const k=s.kinds.get(e.kind),str=k.name+' · '+time(e.start)+' – '+time(e.end)+' · '+e.resources.map(resource).join(' + ');
        return `<i class="pairbar c${k.color}" style="left:${x(e.start)}%;width:${100*(e.end-e.start)/span}%" title="${esc(str)}" aria-label="${esc(str)}"><span>${esc(k.name)}</span></i>`;
      }).join('')}${task.due!=null?`<i class="due" style="left:${x(task.due)}%"></i>`:''}</div><b>${time(task.end)}</b>${status(task)}</div>`;
      // Only compare like-for-like stages of serial pipelines. Parallel traces
      // support total gap time but do not identify a particular waiting branch.
      const serial=u=>u.steps.every((e,i)=>!i||e.start>=u.steps[i-1].end);
      const aligned=!d.traceOnly&&t.steps.length===q.steps.length&&serial(t)&&serial(q)&&
        t.steps.every((e,i)=>e.kind===q.steps[i].kind);
      const waits=aligned?t.steps.map((e,i)=>{
        if(!t.gaps[i]&&!q.gaps[i])return '';
        const name=esc(s.kinds.get(e.kind).name);
        const tone=t.gaps[i]>q.gaps[i]?'bad':t.gaps[i]<q.gaps[i]?'good':'';
        return `<span>${name}前 <b>${duration(q.gaps[i])}</b> → <b class="${tone}">${duration(t.gaps[i])}</b></span>`;
      }).join(''):'';
      el('pair').innerHTML=`<div class="spaced"><h3 class="clip">${esc(t.id)}　${esc(t.name)}</h3><div class="inline fields"><button data-act="figure" data-value="task" aria-label="导出任务对比图" title="导出任务对比图" class="icon">${icon('download',16)}</button><button data-open="${esc(t.id)}" class="linkbtn">查看时间线 ${icon('right',14)}</button></div></div>
        <div class="spaced sub wrap pairs-meta"><span>${d.traceOnly?'记录起点':'到达'} ${time(a)}${t.due==null?'':'　·　截止 '+time(t.due)}</span><span>${!d.traceOnly?'累计等待 '+duration(q.wait)+' → '+duration(t.wait):''}</span></div>
        ${line(q,s.other.name)}${line(t,s.plan.name)}
        <div class="pair-axis"><span>${time(lo)}</span><span>${time(lo+span/2)}</span><span>${time(b+gap)}</span></div>
        ${waits?`<div class="wait-breakdown"><strong>分阶段等待</strong>${waits}</div>`:''}`;
    }
    function list(){
      el('list').innerHTML=`<article class="panel section-panel"><div class="spaced wrap"><h2>任务明细</h2><div class="inline fields wrap"><label class="search">${icon('search',16)}<input type="search" id="query" placeholder="搜索编号、名称或资源" aria-label="搜索任务" value="${esc(s.query)}"></label>
        <select id="status" aria-label="任务状态">
        <option value="">全部状态</option>${s.data.traceOnly?'':'<option value="ok">按时交付</option><option value="late">逾期交付</option><option value="done">完成且无截止时间</option><option value="missing">未排程</option>'}<option value="conflict">资源冲突</option></select></div></div>
        <div id="table"></div></article>`;
      el('status').value=s.status;
      el('status').onchange=e=>{s.status=e.target.value;s.pageNum=0;records();};
      el('query').oninput=e=>{s.query=e.target.value;s.pageNum=0;records();};
      records();
    }
    function records(){
      const d=s.data,q=s.query.trim().toLowerCase(), key=s.sortKey;
      const rows=s.plan.entries.filter(t=>{
        const vals=[t.id,t.name,...t.steps.flatMap(e=>e.resources.map(resource))];
        return (!q||vals.join(' ').toLowerCase().includes(q))&&(!s.status||t.status===s.status||(s.status==='conflict'&&t.conflict));
      }).sort((a,b)=>s.order*(typeof a[key]==='string'?a[key].localeCompare(b[key]):(a[key]??Infinity)-(b[key]??Infinity)));
      const cols=[['id','任务编号'],['name','任务名称'],['release','到达'],['due','截止'],['start','开始'],['end',d.traceOnly?'最后记录':'交付'],['latency','总时延'],['wait','等待时间'],['status','状态']].filter(([id])=>!d.traceOnly||!['release','due','latency','wait'].includes(id));
      const start=s.pageNum*12, pages=Math.max(1,Math.ceil(rows.length/12));
      el('table').innerHTML=`<div class="tablewrap"><table><thead><tr>${cols.map(([col,name])=>`<th><button data-sort="${col}">${name} ${col===key?s.order===1?'↑':'↓':icon('sort',13)}</button></th>`).join('')}<th></th></tr></thead>
      <tbody>${rows.slice(start,start+12).map(t=>`<tr data-open="${esc(t.id)}">${cols.map(([col])=>`<td>${col==='id'?`<b>${esc(t.id)}</b>`:col==='name'?esc(t.name):col==='status'?status(t):['latency','wait'].includes(col)?duration(t[col]):time(t[col])}</td>`).join('')}<td><button class="linkbtn" data-open="${esc(t.id)}">定位 ${icon('right',14)}</button></td></tr>`).join('')}</tbody></table></div>
      ${rows.length?'':'<div class="empty">没有符合条件的任务</div>'}<div class="pageline"><span>共 ${rows.length} 项任务</span><div class="inline fields"><button class="icon" data-act="prev" aria-label="上一页" ${start?'':'disabled'}>${icon('left')}</button>${s.pageNum+1} / ${pages}<button class="icon" data-act="next" aria-label="下一页" ${s.pageNum+1===pages?'disabled':''}>${icon('right')}</button></div></div>`;
    }
    return {cards,compare,currentPair,list,records};
  };
})(globalThis.Scope ||= {});

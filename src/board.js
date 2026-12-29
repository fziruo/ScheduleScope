(function timeline(S){
  "use strict";
  const {icon,profile}=S;
  S.board=function(ctx) {
    const {el,esc,fmt,time,duration,status,resource,tip,hideTip,state:s}=ctx;
    const board=el('board'), gantt=el('gantt');
    let raf=0, lastFrame=0, pointer=null, moved=false, changes=[];
    function occupancy(){
      const edges=new Map();
      const mark=(time,n)=>edges.set(time,(edges.get(time)||0)+n);
      for(const lane of s.plan.lanes.values()){
        let end=-1;
        for(const e of lane){
          if(e.start>end){if(end>=0)mark(end,-1);mark(e.start,1);}
          end=Math.max(end,e.end);
        }
        if(end>=0)mark(end,-1);
      }
      let busy=0;
      changes=[...edges].sort((a,b)=>a[0]-b[0]).map(([at,n])=>[at,busy+=n]);
    }
    function occupancyAt(now){
      let lo=0,hi=changes.length;
      while(lo<hi){
        const m=(lo+hi)>>>1;
        if(changes[m][0]<=now)lo=m+1;else hi=m;
      }
      return lo?changes[lo-1][1]:0;
    }
    const point=(v,a,b)=>100*(v-a)/(b-a);
    function size(){
      const left=parseFloat(getComputedStyle(board).getPropertyValue('--label'))||125;
      return Math.max(120,gantt.clientWidth-left);
    }
    function axis(w) {
      const a=s.left,b=s.left+s.data.horizon/s.zoom;
      const intervals=Math.max(2,Math.min(10,Math.floor(w/(s.data.origin!==null?88:75))));
      const raw=(b-a)/intervals,unit=10**Math.floor(Math.log10(raw));
      const steps=s.data.unit==='min'&&raw>=1?[1,2,3,5,10,15,20,30,45,60,90,120,180,240,360,720,1440]:[];
      const step=steps.find(v=>v>=raw)??[1,2,2.5,5,10].map(x=>x*unit).find(v=>v>=raw)??raw;
      let grid='',labels='';
      const add=(v,pos,cl)=>{labels+=`<span class="tick ${cl}" style="left:${pos}%">${time(v)}</span>`;};
      add(a,0,'start');
      const n=Math.ceil((b-a)/step)+1;
      for(let i=0;i<n;i++){
        const v=(Math.floor(a/step)+i+1)*step, pos=point(v,a,b);
        if(pos<=0||pos>=100)continue;
        grid+=`<i class="vgrid" style="left:${pos}%"></i>`;
        if(Math.min(pos,100-pos)*w/100>56)add(v,pos,'');
      }
      if(w>135)add(b,100,'stop');
      return {a,b,grid,labels};
    }
    function tracks(){
      const d=s.data,p=s.plan, w=size(), {a,b,grid,labels}=axis(w);
      el('legend').innerHTML=d.types.map(k=>`<button data-toggle="${k.color}" data-kind="${esc(k.id)}" class="c${k.color}" aria-pressed="${!s.types.has(k.id)}" title="显示或隐藏${esc(k.name)}"><i class="dot"></i>${esc(k.name)}</button>`).join('');
      const active=s.tasks.get(s.focus);
      const visible=d.resources.filter(r=>!s.hidden.has(r.id));
      let previous='',rows='';
      for (const r of visible) {
        const blocks=p.lanes.get(r.id).filter(e=>e.start<b&&e.end>a&&!s.types.has(e.kind));
        const lines=[];
        const contents=blocks.map(e=>{
          let band=lines.findIndex(end=>end<=e.start);
          if(band===-1) band=lines.length;
          lines[band]=e.end;
          const x=Math.max(0,point(e.start,a,b)),dx=Math.min(100,point(e.end,a,b))-x;
          const px=dx*w/100,idx=s.index.get(e),k=s.kinds.get(e.kind);
          const caption=e.task.length*6.8+7<=px?esc(e.task):px>22?icon(({obs:'telescope',sync:'satellite',cpu:'chip',dl:'download',upload:'upload',infer:'chip',post:'layers',reply:'radio'})[k.id]||'layers',13):'';
          const label=esc(e.task+' '+k.name+' '+time(e.start)+' 至 '+time(e.end));
          return `<button class="block c${k.color}${px<16?' tiny':''}${e.task===active?.id?' linked':''}${e===s.selected?' focus':''}${p.conflicts.has(e)?' conflict':''}" data-step="${idx}" data-band="${band}" aria-label="${label}" style="left:calc(${x}% + 1px);width:max(2px,calc(${dx}% - 2px));top:calc(${band*100}% / var(--bands) + 16% / var(--bands));height:calc(68% / var(--bands))">${caption}</button>`;
        }).join('');
        const bands=Math.max(1,lines.length);
        rows+=`<div class="lane ${previous&&r.icon!==previous?'break':''} ${blocks.some(e=>e===s.selected)?'selected':''}" style="--bands:${bands};min-height:calc(var(--row)*${bands})"><div class="lbl" title="${esc(r.name)}">${icon(r.icon,16)}<span class="clip">${esc(r.name)}</span></div><div class="track">${grid}${contents}</div></div>`;
        previous=r.icon;
      }
      const scroll=gantt.querySelector('.lane-wrap')?.scrollTop||0;
      gantt.innerHTML=`<div class="g-axis"><div class="lbl">资源名称</div><div class="axis">${labels}</div></div><div class="lane-wrap">${rows||'<div class="empty">所选范围内没有资源</div>'}</div><div id="cursor-layer"><i id="cursor"></i><span id="cursor-label"></span></div>`;
      gantt.querySelector('.lane-wrap').scrollTop=scroll;
      board.querySelector('.zoom').textContent=fmt(s.zoom*100,0)+'%';
      board.querySelector('[data-act=out]').disabled=s.zoom===1;
      board.querySelector('[data-act=in]').disabled=s.zoom>=8;
      el('filter-label').textContent=s.hidden.size?'筛选 · '+visible.length:'筛选';
      board.querySelector('[data-act=filter]').classList.toggle('blue',!!s.hidden.size);
      updateCursor();
    }
    function updateCursor(){
      const layer=el('cursor-layer');
      if(!layer)return;
      const p=100*(s.now-s.left)*s.zoom/s.data.horizon;
      layer.hidden=p<-.001||p>100.001;
      el('cursor').style.left=`clamp(0px, ${p}%, calc(100% - 1.5px))`;
      const tag=el('cursor-label');
      tag.style.left=`clamp(30px, ${p}%, calc(100% - 30px))`;
      tag.textContent=time(s.data.origin===null?s.now:Math.floor(s.now));
      const busy=occupancyAt(s.now);
      const live=el('live'),text='占用 '+busy+' / '+s.data.resources.length;
      if(live.textContent!==text)live.textContent=text;
      el('now').textContent=time(s.now,true);
      el('end').textContent=time(s.data.horizon);
      el('scrub').value=String(s.now*10000/s.data.horizon);
      el('scrub').style.setProperty('--at',s.now*100/s.data.horizon+'%');
      el('scrub').setAttribute('aria-valuetext',time(s.now,true));
      if(el('speed').textContent!==s.speed+'×')el('speed').innerHTML=s.speed+'×'+icon('down',14);
      const line=el('load-cursor');
      if(line)line.setAttribute('transform','translate('+(s.loadW*s.now/s.data.horizon)+',0)');
      const w=size();
      for(const tick of gantt.querySelectorAll('.tick')) {
        const x=parseFloat(tick.style.left);
        tick.style.visibility=Math.abs(x-p)*w/100<55?'hidden':'';
      }
    }
    function setTime(v,follow=true){
      const width=s.data.horizon/s.zoom;
      s.now=Math.max(0,Math.min(v,s.data.horizon));
      if(follow&&(s.now<s.left||s.now>s.left+width)){
        s.left=Math.max(0,Math.min(s.now-width*.18,s.data.horizon-width));
        tracks();
      }else updateCursor();
    }
    function zoom(level,at){
      const oldWidth=s.data.horizon/s.zoom;
      const center=at??Math.max(s.left,Math.min(s.left+oldWidth,s.now));
      const fraction=(center-s.left)/oldWidth;
      s.zoom=Math.max(1,Math.min(8,level));
      const newWidth=s.data.horizon/s.zoom;
      s.left=Math.max(0,Math.min(s.data.horizon-newWidth,center-fraction*newWidth));
      tracks();
    }
    function refreshPlay(){
      const b=board.querySelector('[data-act=play]');
      b.innerHTML=icon(raf?'pause':'play',17);
      b.title=raf?'暂停':'播放';
      b.setAttribute('aria-label',b.title);
    }
    function pause(){if(raf)cancelAnimationFrame(raf);raf=0;refreshPlay();}
    function play(){
      if(raf)return pause();
      if(s.now>=s.data.horizon)setTime(0);
      lastFrame=performance.now();
      function frame(t){
        const dt=t-lastFrame;
        if(dt>=33){
          setTime(s.now+Math.min(dt,200)*s.speed*s.data.horizon/30000);
          lastFrame=t;
        }
        if(s.now>=s.data.horizon)return pause();
        raf=requestAnimationFrame(frame);
      }
      raf=requestAnimationFrame(frame);
      refreshPlay();
    }
    function inspector(){
      const t=s.tasks.get(s.focus),d=s.data;
      if(!t){el('inspector').innerHTML='<h2>任务详情</h2><div class="empty">选择一个任务查看执行阶段</div>';return;}
      const item=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
      const other=s.other?.lookup.get(t.id), diff=other?.end!=null&&t.end!=null?other.end-t.end:null;
      const steps=t.steps.map((a,i)=>{
        const k=s.kinds.get(a.kind),list=a.resources.map(resource).join(' + ');
        const wait=!d.traceOnly&&t.gaps[i]>0?`<span class="step-wait">此前等待 ${duration(t.gaps[i])}</span>`:'';
        return `<button class="step c${k.color}" data-locate="${s.index.get(a)}"><i class="dot"></i><span class="step-info"><span class="stage"><span class="clip">${esc(k.name)}</span><small>${time(a.start)} – ${time(a.end)}</small></span><span class="stage sub"><span class="clip" title="${esc(list)}">${esc(list)}</span>${wait}</span></span></button>`;
      }).join('');
      const blank='—', summary=diff==null?'未排程':diff===0?'交付时间相同':(diff>0?'提前 ':'推迟 ')+duration(Math.abs(diff));
      const value=d.traceOnly?item('记录开始',time(t.start))+item('记录结束',time(t.end))+item('阶段数',t.steps.length)+item('涉及资源',new Set(t.steps.flatMap(a=>a.resources)).size):
        item('任务到达',time(t.release))+item('截止时间',time(t.due))+item('实际交付',time(t.end))+item('总时延',duration(t.latency));
      el('inspector').innerHTML=`<div class="spaced"><h2>任务详情</h2><button class="icon" data-act="locate" title="定位任务" aria-label="定位任务">${icon('locate',18)}</button></div>
        <div class="task-title"><b>${esc(t.id)}</b>${status(t)}</div>
        <div class="task-type">${esc(t.name)}${t.value!==null?'　·　科学价值 '+fmt(t.value,1)+' 分':''}</div>
        <dl class="info-grid">${value}</dl>
        <h3 class="step-head">执行阶段</h3><div class="steps">${steps||'<div class="empty">此方案未安排该任务</div>'}</div>
        ${other?`<button class="trend-box" data-act="task-compare"><span class="sub clip">对比${esc(s.other.name)}</span><span class="spaced"><strong class="${diff>0?'good':diff<0?'bad':''}">${summary}</strong>${icon('arrow',16)}</span></button>`:
          `<div class="trend-box"><span class="sub">${d.traceOnly?'记录跨度':'累计等待'}</span><strong>${t.end===null?blank:duration(d.traceOnly?t.end-t.start:t.wait)}</strong></div>`}`;
    }
    function focus(e,seek=false){
      if(!e)return;
      pause();s.focus=e.task;s.selected=e;
      if(seek){
        s.types.delete(e.kind);
        e.resources.forEach(r=>s.hidden.delete(r));
        const w=s.data.horizon/s.zoom;
        s.left=Math.max(0,Math.min(s.data.horizon-w,(e.start+e.end-w)/2));
        s.now=e.start;
        tracks();
        const target=gantt.querySelector('.focus');
        if(target)target.scrollIntoView({behavior:'smooth',block:'nearest'});
      }else {
        for(const block of gantt.querySelectorAll('.block')){
          const a=s.plan.activities[+block.dataset.step];
          block.classList.toggle('linked',a.task===s.focus);
          block.classList.toggle('focus',a===e);
        }
        gantt.querySelectorAll('.lane').forEach(el=>el.classList.toggle('selected',!!el.querySelector('.focus')));
      }
      inspector();
    }
    function loads(){
      const root=el('loads');
      root.innerHTML=`<div class="spaced"><div class="inline"><h2>资源利用率</h2><span class="sub" id="load-caption"></span></div><div class="inline"><select id="load-select" aria-label="选择负载资源"><option value="">全部资源</option>${s.data.resources.map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select><button class="icon" data-act="figure" data-value="load" title="导出资源利用率图" aria-label="导出资源利用率图">${icon('download',16)}</button></div></div><div class="chartbox" id="load-chart"></div>`;
      el('load-select').value=s.load||'';
      el('load-select').onchange=e=>{s.load=e.target.value||null;loadPlot();};
      loadPlot();
    }
    function loadPlot(){
      const root=el('load-chart');if(!root||!root.clientWidth)return;
      const w=root.clientWidth-63,H=124,n=s.data.unit==='min'?30:25;
      const values=profile(s.data,s.plan,s.load,n),ref=s.other&&profile(s.data,s.other,s.load,n);
      const mk=(v,i)=>`${i*w/n},${H-v*H/100}`;
      const path=arr=>'M'+arr.map((v,i)=>mk(v,i)+' L'+mk(v,i+1)).join(' L');
      const pieces=w>580?10:5;
      const axis=Array.from({length:pieces+1},(_,i)=>`<text x="${i*w/pieces}" y="${H+22}" text-anchor="middle">${time(i*s.data.horizon/pieces)}</text>`).join('');
      const y=[0,25,50,75,100].map(p=>`<g transform="translate(0 ${H-p*H/100})"><text x="-9" y="4" text-anchor="end">${p}%</text><path d="M0 0H${w}" stroke="var(--line)" stroke-dasharray="3 3"/></g>`).join('');
      el('load-caption').textContent='每 '+duration(s.data.horizon/n)+' 平均占用';
      root.innerHTML=`<div class="loadkey"><span><i></i>${esc(s.plan.name)}</span>${ref?`<span><i class="dashed"></i>${esc(s.other.name)}</span>`:''}</div>
        <svg width="100%" height="165" role="img" aria-label="分时资源利用率对比" style="font-size:11px;fill:var(--muted)">
          <defs><linearGradient id="utilFade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--primary)" stop-opacity=".18"/><stop offset="1" stop-color="var(--primary)" stop-opacity=".01"/></linearGradient></defs>
          <g transform="translate(39 12)">${axis}${y}<path d="${path(values)} V${H}H0Z" fill="url(#utilFade)"/>
          ${ref?`<path d="${path(ref)}" fill="none" stroke="var(--light)" stroke-width="1.65" stroke-dasharray="5 3"/>`:''}
          <path d="${path(values)}" stroke="var(--primary)" stroke-width="2" fill="none"/>
          <g id="load-cursor"><path stroke="var(--cursor)" stroke-width="1.2" d="M0 0V${H}"/></g></g></svg>`;
      s.loadW=w;updateCursor();
      const pos=e=>Math.max(0,Math.min(1,(e.clientX-root.getBoundingClientRect().left-39)/w));
      root.onpointermove=e=>{
        const i=Math.min(n-1,Math.floor(pos(e)*n)),tick=s.data.horizon/n;
        tip(e,`<strong>${time(i*tick)} – ${time((i+1)*tick)}</strong><br>${esc(s.plan.name)}　${fmt(values[i],1)}%${ref?'<br>'+esc(s.other.name)+'　'+fmt(ref[i],1)+'%':''}`);
      };
      root.onpointerleave=hideTip;
      root.onclick=e=>{hideTip();pause();setTime(pos(e)*s.data.horizon);};
    }
    // Drag the clock in the ruler. In a zoomed view, drag empty space to pan.
    function readX(e){
      const r=gantt.querySelector('.axis').getBoundingClientRect();
      return s.left+Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))*s.data.horizon/s.zoom;
    }
    gantt.addEventListener('pointerdown',e=>{
      if(e.button!==0||!e.target.closest('.axis,.track,#cursor-label'))return;
      moved=false;
      if(e.target.closest('[data-step]'))return;
      pause();hideTip();
      pointer={x:e.clientX,start:s.left,pan:!!e.target.closest('.track')&&s.zoom>1};
      gantt.setPointerCapture(e.pointerId);
      if(!pointer.pan)setTime(readX(e),false);
    });
    gantt.addEventListener('pointermove',e=>{
      if(pointer){
        const dx=e.clientX-pointer.x;
        if(Math.abs(dx)>3)moved=true;
        if(pointer.pan){
          const w=s.data.horizon/s.zoom;
          s.left=Math.max(0,Math.min(s.data.horizon-w,pointer.start-dx*w/size()));tracks();
        }else setTime(readX(e),false);
        return;
      }
      const block=e.target.closest('[data-step]');
      if(!block)return hideTip();
      const a=s.plan.activities[+block.dataset.step];
      tip(e,`<strong>${esc(a.task)} · ${esc(s.kinds.get(a.kind).name)}</strong><br>${time(a.start)} – ${time(a.end)}　${duration(a.end-a.start)}<br>${esc(a.resources.map(resource).join(' + '))}${s.plan.conflicts.has(a)?'<br>资源占用重叠':''}`);
    });
    gantt.addEventListener('pointerup',e=>{if(pointer?.pan&&!moved)setTime(readX(e));pointer=null;});
    gantt.addEventListener('pointercancel',()=>{pointer=null;});
    gantt.addEventListener('pointerleave',hideTip);
    gantt.addEventListener('click',e=>{const b=e.target.closest('[data-step]');if(b){focus(s.plan.activities[+b.dataset.step]);hideTip();}});
    el('scrub').addEventListener('input',e=>{pause();setTime(s.data.horizon*Number(e.target.value)/10000);});
    function expand(force){
      const full=board.classList.toggle('expanded',force??!board.classList.contains('expanded'));
      const btn=board.querySelector('[data-act=expand]');
      btn.innerHTML=icon(full?'shrink':'expand');
      btn.title=full?'退出展开':'展开时间线';
      btn.setAttribute('aria-label',btn.title);
      tracks();
    }
    return {zoom,play,pause,expand,focus,setTime,tracks,inspector,loads,loadPlot,updateCursor,render(){occupancy();tracks();refreshPlay();inspector();loads();}};
  };
})(globalThis.Scope ||= {});

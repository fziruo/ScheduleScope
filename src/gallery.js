(function figurePanel(S){
  'use strict';
  const {icon,figureKinds:kinds,buildFigure}=S;
  S.gallery=ctx=>{
    const {state:s,el,esc,fmt,time,tip,hideTip,duration,save,note}=ctx;
    const host=el('figures'),option=(v,label,sel)=>`<option value="${esc(v)}" ${sel===v?'selected':''}>${esc(label)}</option>`;
    const settings={widthMm:180,language:'zh',style:'screen',grayscale:false,showTitle:true,dpi:600};
    function setStyle(value){
      const paper=value==='paper',single=settings.widthMm<100;
      Object.assign(settings,{style:value,widthMm:paper?(single?88.9:182):(single?88:180),showTitle:!paper,grayscale:false});
    }
    let current,shown=false;
    const size=()=>window.matchMedia('(max-width: 690px)').matches;
    function render(){
      const k=s.figureKind;
      const method=S.methods[k],can=method?.available(s.data,s.plan,s.other);
      const choices=can===true?method.options?.(s.data,s.plan,s.other):null;
      if(choices?.length&&!choices.some(c=>String(c.value)===s.choices[k])){
        const suggest=s.id!=='custom'&&s.plan.id===s.data.plans.at(-1).id&&S.methodDemoOptions(k,s.id,s.data);
        s.choices[k]=String(suggest?.choice??choices[0].value);
      }
      if(k==='decision'&&can===true&&!s.plan.decision.events[s.choices[k]].candidates.some(c=>c.task===s.focus)){
        s.focus=s.plan.decision.events[s.choices[k]].chosen;
        s.selected=s.tasks.get(s.focus).steps[0];
      }
      const more=choices?.length?`<label>${esc(method.optionLabel||'选择')}<select id="f-choice">${choices.map(c=>option(String(c.value),c.label,s.choices[k])).join('')}</select></label>`:'';
      const isPaper=settings.style==='paper';
      const widths=isPaper?[[182,'双栏 · 182 mm'],[88.9,'单栏 · 88.9 mm']]:[[180,'双栏 · 180 mm'],[88,'单栏 · 88 mm'],[240,'演示 · 240 mm']];
      const scope=k==='load'?`<label>资源<select id="f-resource">${option('','全部资源',s.load||'')}${s.data.resources.map(r=>option(r.id,r.name,s.load)).join('')}</select></label>`:
        ['trajectory','margin','timeline','task','state','spacetime','critical','difference'].includes(k)&&(!method||can===true)?`<label>选中任务<select id="f-task">${s.data.tasks.map(t=>option(t.id,t.id+' · '+t.name,s.focus)).join('')}</select></label>`:'';
      const reference=s.other&&!['timeline','decision','critical','frontier'].includes(k)?`<label>参照方案<select id="f-reference">${s.plans.filter(a=>a.id!==s.active).map(a=>option(a.id,a.name,s.ref)).join('')}</select></label>`:'';
      const intro={
        margin:'每个点代表一项任务。左上方的任务转为按时交付，右下方的任务转为逾期。点击重叠点可轮换任务。',
        queues:s.other?'上半图为参照方案，下半图为当前方案。离中线越远，等待的任务越多。移动指针或点选时刻查看任务。':'每段颜色对应任务正在等待的下一阶段。移动指针或点选时刻查看任务。',
        trajectory:'裕量等于距截止的时间减去剩余执行时长。按已记录的串行阶段回看，任务等待时裕量下降。',
        parallel:'阶梯高度代表同时忙碌的资源数。虚线标记末次活动提前结束的位置。时间占比按全程计算。点击曲线可定位该时刻。',
        load:'实线显示当前方案。曲线反映每段时间内资源忙碌时长所占比例，重复占用只计一次。',
        timeline:'保留总览中的时间窗口、资源和阶段筛选。点击活动可突出同一任务的各阶段。',
        task:'用同一时间轴对齐各方案的执行阶段。空白区间表示没有活动在执行。'
      };
      if(isPaper){
        intro.parallel='左图比较同时忙碌的资源数。两套方案都有完整记录时，右图显示累计完成数，曲线终点表示最后一项任务完成的时刻。';
        intro.queues='每行是一类等待。以零线为界分别读取两套方案的任务数。双栏右图对照各阶段等待时间总和，单位为任务时间。';
        intro.margin='左图的虚线表示两套方案的余量相同。右图给出按时状态改变的任务及其余量变化。变化任务超过 10 个或没有变化时，右图改为分类计数。';
      }
      host.innerHTML=`<div class="fig-layout">
        <article class="panel fig-stage">
          <div class="fig-bar"><div class="fig-menu"><div class="fig-choices" role="group" aria-label="基础图表">
          ${Object.entries(kinds).map(([v,t])=>`<button data-chart="${v}" aria-pressed="${v===k}">${t}</button>`).join('')}
          </div><div class="fig-choices method-choices" role="group" aria-label="分析方法">
          ${Object.entries(S.topics).filter(([v])=>S.methods[v]).map(([v,[t]])=>{
            const ready=S.methods[v].available(s.data,s.plan,s.other);
            return `<button data-chart="${v}" data-missing="${ready!==true}" aria-pressed="${v===k}" title="${esc(ready===true?S.topics[v][1]:ready+' 点击查看示例。')}">${t}</button>`;
          }).join('')}
          </div></div><button class="icon" id="present" aria-label="放大演示" title="放大演示">${icon('expand')}</button></div>
          <div class="fig-sheet"><div id="f-canvas"></div></div>
          <div class="fig-foot"><p id="f-help">${esc(method?.help||intro[k])}</p><div id="f-detail" aria-live="polite"></div></div>
        </article>
        <aside class="panel fig-side">
          <h2>图表设置</h2>
          <div class="fig-fields">
            <div class="f-style" role="group" aria-label="出图样式"><button data-style="screen" aria-pressed="${!isPaper}">展示版</button><button data-style="paper" aria-pressed="${isPaper}">论文版</button></div>
            ${more}${scope}${reference}
            <label>图宽<select id="f-width">${widths.map(([v,t])=>option(v,t,settings.widthMm)).join('')}</select></label>
            <label>图中文字<select id="f-language">${option('zh','中文',settings.language)}${option('en','English',settings.language)}</select></label>
            <div class="f-checks"><label class="fig-check"><input type="checkbox" id="f-title" ${settings.showTitle?'checked':''}>图内标题</label>
            <label class="fig-check"><input type="checkbox" id="f-gray" ${settings.grayscale?'checked':''}>灰度出图</label></div>
          </div>
          <div class="fig-download">
          <h2>导出单图</h2>
          <button class="btn primary" data-output="svg">${icon('download',16)}下载 SVG 矢量图</button>
          <div class="fig-bitmap"><button class="btn" data-output="png">${icon('download',15)}下载 PNG</button>
            <select aria-label="PNG 分辨率" id="f-dpi">${[300,600].map(n=>option(n,n+' dpi',settings.dpi)).join('')}</select></div>
          <button class="btn" data-output="pdf">${icon('file',16)}打印 / 保存为 PDF</button>
          <p id="f-size"></p></div>
        </aside></div>`;
      el('present').onclick=()=>toggle(!shown);
      host.querySelectorAll('[data-style]').forEach(b=>b.onclick=()=>{
        if(b.dataset.style===settings.style)return;
        setStyle(b.dataset.style);render();
      });
      el('f-gray').onchange=e=>{settings.grayscale=e.target.checked;draw();};
      if(more)el('f-choice').onchange=e=>{
        s.choices[k]=e.target.value;
        if(k==='decision')pick(s.plan.decision.events[e.target.value].chosen);
        else draw();
      };
      if(scope&&k!=='load')el('f-task').onchange=e=>pick(e.target.value);
      if(k==='load')el('f-resource').onchange=e=>{s.load=e.target.value||null;draw();};
      if(reference)el('f-reference').onchange=e=>{s.ref=e.target.value;ctx.refresh();};
      for(const [id,key] of [['width','widthMm'],['language','language'],['title','showTitle'],['dpi','dpi']]){
        el('f-'+id).onchange=e=>{
          settings[key]=key==='language'?e.target.value:key==='showTitle'?e.target.checked:+e.target.value;
          draw();
        };
      }
      host.querySelectorAll('[data-chart]').forEach(b=>b.onclick=()=>{
        s.figureKind=b.dataset.chart;if(S.methods[s.figureKind])s.explore=s.figureKind;
        render();
      });
      host.querySelectorAll('[data-output]').forEach(b=>b.onclick=()=>download(b));
      if(shown)toggle(true);
      draw();
    }
    function pick(id){
      s.focus=id;s.selected=s.tasks.get(id)?.steps[0];
      if(el('f-task'))el('f-task').value=id;
      draw();
    }
    function draw(){
      hideTip();const dst=el('f-canvas'),detail=el('f-detail');
      detail.innerHTML='';current=null;
      const opts={...settings,kind:s.figureKind,focus:s.focus,resource:s.load,choice:s.choices[s.figureKind],
        range:[s.left,Math.min(s.data.horizon,s.left+s.data.horizon/s.zoom)],hiddenResources:[...s.hidden],hiddenTypes:[...s.types]};
      const make=o=>buildFigure(s.data,s.plan,s.other,o);
      try{
        current=make(opts);
        const preview=size()&&opts.widthMm>100?make({...opts,widthMm:opts.style==='paper'?88.9:88}):current;
        dst.classList.toggle('column',preview.widthMm<100);
        dst.innerHTML=preview.svg;
        const dims=S.pixels(current,settings.dpi);
        el('f-size').textContent=`${current.widthMm} × ${fmt(current.heightMm)} mm  ·  ${dims.join(' × ')} px${preview!==current?'。窄屏预览已重排，导出按所选图宽。':''}`;
        if(current.info.style==='paper'){
          el('f-size').textContent+='　最小字号 '+current.info.minFontPt+' pt'+(current.heightMm>220?'。图高超过 220 mm，建议精简资源或分图。':'');
        }
        const k=s.figureKind,t=s.tasks.get(s.focus);
        if(S.methods[k]){
          el('f-help').textContent=current.info.help||S.methods[k].help;
          const more=k==='frontier'?`<button class="linkbtn" data-act="figure" data-value="difference">比较任务差异 ${icon('right',14)}</button>`:
            `<button class="linkbtn" data-open="${esc(t.id)}">定位 ${esc(t.id)} ${icon('right',14)}</button>`;
          const link=['astro','compute'].includes(s.id)&&['decision','frontier','difference'].includes(k)?
            '<button class="linkbtn" data-act="lab">联动分析</button>':'';
          detail.innerHTML=`<span>${esc(current.info.summary||'')}</span>${link}${more}`;
        }else if(k==='margin'||k==='trajectory'||k==='task'||k==='timeline'){
          const plans=s.other&&k!=='timeline'?[s.other,s.plan]:[s.plan];
          const times=plans.map(p=>time(p.lookup.get(t.id).end)).join(' → ');
          const due=t.due==null?'':`　截止 ${time(t.due)}`;
          detail.innerHTML=`<span><b>${esc(t.id)}</b>　${s.data.traceOnly?'记录结束':'交付'} ${times}${due}</span>
            <div class="inline fields">${k==='margin'&&t.due!=null?'<button class="linkbtn" id="see-trajectory">查看余量轨迹</button>':''}<button class="linkbtn" data-open="${esc(t.id)}">定位任务 ${icon('right',14)}</button></div>`;
          if(el('see-trajectory'))el('see-trajectory').onclick=()=>{s.figureKind='trajectory';render();};
        }else if(k==='parallel'){
          const rows=preview.info.concurrency;
          detail.innerHTML='<span>至少两个资源同时忙碌　<b>'+rows.map(a=>duration(a.overlap)).join(' → ')+'</b></span><span>按资源去重，包含空闲时段</span>';
        }else if(k==='queues'){
          const rows=preview.info.queues.lanes;
          const totals=rows.map(l=>l.sums.reduce((a,b)=>a+b,0));
          const diff=totals[0]-totals.at(-1);
          detail.innerHTML=`<span>累计等待 <b>${totals.map(n=>duration(n)).join(' → ')}</b>${diff?'　'+(diff>0?'减少 ':'增加 ')+duration(Math.abs(diff)):''}</span><span>仅计阶段可对齐的串行任务</span>`;
        }else{
          detail.textContent='统计范围为整个场景。点击曲线可回到总览查看对应时刻。';
        }
        bind(dst,preview);
      }catch(e){
        current=null;dst.onclick=dst.onpointermove=dst.ondblclick=null;
        const method=S.methods[s.figureKind];
        dst.innerHTML=method?`<div class="m-require"><h3>${esc(S.topics[s.figureKind][0])}</h3><p>${esc(e.message)}</p>
          <button class="btn primary" data-act="method" data-value="${s.figureKind}">查看${esc(S.example(method.sample).title)}示例 ${icon('right',16)}</button></div>`:`<div class="empty">${esc(e.message)}</div>`;
        el('f-size').textContent='请先切换图表或任务。';
      }
      host.querySelectorAll('[data-output]').forEach(b=>b.disabled=!current);
    }

    function bind(dst,fig){
      const {queues,values,paths,concurrency,completed}=fig.info;
      let plot=fig.info.plot;
      const sheet=dst.querySelector('svg');
      const location=e=>{
        const box=sheet.getBoundingClientRect();
        const x=fig.width*(e.clientX-box.left)/box.width,y=fig.height*(e.clientY-box.top)/box.height;
        if(fig.info.plots)plot=fig.info.plots.find(a=>x>=a.l&&x<=a.r&&y>=a.t&&y<=a.b);
        if(!plot||x<plot.l||x>plot.r||y<plot.t||y>plot.b)return null;
        return plot.start+(plot.end-plot.start)*(x-plot.l)/(plot.r-plot.l);
      };
      const cursor=document.createElement('i');
      cursor.className='fig-probe';cursor.hidden=true;dst.append(cursor);
      const inspect=(e,select)=>{
        if(!queues&&!values&&!paths&&!concurrency)return;
        const v=location(e);
        if(v==null){cursor.hidden=true;return hideTip();}
        const pct=x=>x*100+'%';
        cursor.style.left=pct((plot.l+(plot.r-plot.l)*(v-plot.start)/(plot.end-plot.start))/fig.width);
        cursor.style.top=pct(plot.t/fig.height);cursor.style.height=pct((plot.b-plot.t)/fig.height);cursor.hidden=false;
        if(queues){
          const labels=queues.lanes.map(l=>{
            const here=l.gaps.filter(x=>x.start<=v&&v<x.end);
            const ids=here.slice(0,6).map(x=>esc(x.task)+' · '+esc(s.data.types[x.k].name)).join('，');
            return `${esc(l.name)}　${here.length} 项${ids?'　'+ids:''}${here.length>6?'…':''}`;
          });
          if(select)el('f-detail').innerHTML=`<strong>${time(v,true)}</strong><span>${labels.join('<br>')}</span>`;
          else tip(e,`<b>${time(v,true)}</b><br>${labels.join('<br>')}`);
        }else{
          const plans=s.other?[s.other,s.plan]:[s.plan];
          const labels=plans.map((plan,i)=>{
            let val;
            if(completed&&plot.measure==='completed'){
              val=completed[i].filter(t=>t<=v).length+' 项完成';
            }else if(concurrency){
              const bin=concurrency[i].spans.find(z=>z.start<=v&&v<z.end);
              val=(bin?.count??0)+' 个资源忙碌';
            }else if(values){
              const a=values[i];val=fmt(a[Math.min(a.length-1,Math.floor(v/s.data.horizon*a.length))])+'%';
            }else{
              const a=paths[i],j=a.findIndex(pt=>pt[0]>=v);
              if(j<0)val='已交付';
              else if(!j)val=duration(a[0][1]);
              else{
                const [x,y]=a[j-1],[u,w]=a[j];
                val=duration(y+(v-x)*(w-y)/(u-x));
              }
            }
            return esc(plan.name)+'　'+val;
          });
          if(select&&(values||concurrency)){s.now=v;ctx.go('overview');el('board').scrollIntoView({block:'nearest'});}
          else if(select)el('f-detail').innerHTML=`<strong>${time(v,true)}　剩余裕量</strong><span>${labels.join('　')}</span>`;
          else tip(e,`<b>${time(v,true)}</b><br>${labels.join('<br>')}`);
        }
      };
      dst.onpointermove=e=>inspect(e,false);
      dst.onpointerleave=()=>{cursor.hidden=true;hideTip();};
      dst.onclick=e=>{
        const sol=e.target.closest('[data-solutions]');
        if(sol){
          const ids=JSON.parse(sol.dataset.solutions);
          const next=ids[(ids.indexOf(s.active)+1)%ids.length];
          if(next===s.ref)s.ref=s.active;
          s.active=next;
          return ctx.refresh();
        }
        const node=e.target.closest('[data-tasks]');
        if(!node){inspect(e,true);return;}
        const ids=JSON.parse(node.dataset.tasks);
        pick(ids[(ids.indexOf(s.focus)+1)%ids.length]);
      };
      dst.ondblclick=e=>{if(!e.target.closest('[data-tasks]')&&!values&&!concurrency)toggle(!shown);};
    }
    function toggle(full){
      shown=full;hideTip();
      host.classList.toggle('presenting',full);
      const btn=el('present');
      if(btn){
        btn.innerHTML=icon(full?'shrink':'expand');
        btn.title=full?'退出演示':'放大演示';
        btn.setAttribute('aria-label',btn.title);
      }
    }
    function printFigure(fig){
      const out=document.createElement('div'),style=document.createElement('style');
      out.id='print-figure';out.innerHTML=fig.svg;out.hidden=true;
      style.textContent=`@media print{@page{size:${fig.widthMm}mm ${fig.heightMm+.3}mm;margin:0}
      html,body{padding:0!important;margin:0!important;background:white!important;overflow:visible!important}
      body>*:not(#print-figure){display:none!important}#print-figure[hidden]{display:block!important;line-height:0}}`;
      document.body.append(out);document.head.append(style);
      const cleanup=()=>{style.remove();out.remove();window.removeEventListener('afterprint',cleanup);};
      window.addEventListener('afterprint',cleanup);
      try{window.print();}finally{if(!window.matchMedia('print').matches)cleanup();}
    }
    async function download(b){
      if(!current)return;
      const fig=current,kind=b.dataset.output,dpi=settings.dpi;
      const base=`ScheduleScope-${s.id}-${s.figureKind}-${settings.style}${settings.grayscale?'-gray':''}-${settings.language}-${fig.widthMm}mm`;
      try{
        if(kind==='pdf'){printFigure(fig);return;}
        if(kind==='svg')save(fig.svg,base+'.svg','image/svg+xml;charset=utf-8');
        if(kind==='png'){
          b.disabled=true;
          save(await S.rasterize(fig,dpi),base+'-'+dpi+'dpi.png','image/png');
        }
        note('已生成 '+kind.toUpperCase()+' 图表');
      }catch(e){note(e.message);}finally{b.disabled=!current;}
    }
    window.matchMedia('(max-width: 690px)').addEventListener('change',()=>{if(s.page==='figures')draw();});
    return {render,collapse:()=>toggle(false),setStyle};

  };
})(globalThis.Scope ||= {});

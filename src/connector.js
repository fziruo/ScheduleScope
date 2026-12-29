(function register(S){
  'use strict';
  S.connector=(ctx,x,{render,title,act,time,kindName,fmt})=>{
    const {esc,save,note,state}=ctx;
    const fixture=S.adapterFixture;
    const local=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname);
    const button=(cmd,label,cls='btn',disabled=false)=>`<button type="button" class="${cls}" data-exchange="${cmd}" ${disabled?'disabled':''}>${label}</button>`;
    const download=(value,key)=>save(JSON.stringify(value,null,2),'ScheduleScope-'+key+'.json','application/json');
    const transport={redirect:'error',credentials:'omit',mode:'same-origin',cache:'no-store',referrerPolicy:'no-referrer'};
    let cached,controller,enabled=false,checked=false;
    async function detect(){
      if(checked||!local)return;
      checked=true;
      // Capabilities only. No IDs, files or request data, even on loopback.
      try{
        const info=await (await fetch('/api/replay',{...transport,signal:AbortSignal.timeout(3500)})).json();
        enabled=info.enabled===true&&info.protocol===S.exchange.protocol;
      }catch{enabled=false;}
      if(state.page==='lab'&&x.model.external&&enabled)render(true);
    }
    function cancel(){
      controller?.abort();controller=null;
      Object.assign(x,{busy:false,pending:null,problem:'',source:''});
    }
    function stage(index,task,restored){
      const record=x.run.records[index];
      const alt=record.candidates.slice(1).find(c=>c.task===task)||record.candidates[1];
      const pending=restored||(alt?x.model.request(x.active,index,alt.task):null);
      cancel();
      Object.assign(x,{index,pending,record,trial:null,mode:'base',focus:record.chosen,inspect:record.chosen});
    }
    function open(payload){
      if(payload||!cached){
        const model=S.exchange.open(payload||fixture.baseline);
        cached={model,demo:!payload};
      }
      const {model,demo}=cached,active=model.points[0].id;
      Object.assign(x,{id:'external',model,demo,active,run:model.runs.get(active),metric:'span',view:'network'});
      const {index,task}=model.recommend(active);
      stage(index,task);
      detect();
    }
    function demoReady(){
      const q=x.pending,r=fixture.request;
      return x.demo&&q&&q.planId===r.planId&&q.step===r.step&&q.alternative===r.alternative;
    }
    function receive(data,source='文件回传'){
      if(data?.type==='baseline')return open(data);
      S.check(x.model?.external,'请先导入对应的基准文件。');
      if(data?.type==='request'){
        const request=x.model.verify(data);
        x.active=request.planId;x.run=x.model.runs.get(x.active);
        return stage(request.step-1,request.alternative,request);
      }
      S.check(x.pending,'请先选定备选任务，或恢复之前导出的请求。');
      const trial=x.model.accept(x.pending,data);
      cancel();
      Object.assign(x,{pending:trial.request,trial,source,mode:'both',focus:trial.task,inspect:trial.task});
    }
    function fail(error){
      x.problem=error instanceof SyntaxError?'文件不是有效的 JSON。':String(error.message||'请检查文件与连接。').slice(0,300);
    }
    function pick(kind){
      const input=document.createElement('input');
      input.type='file';input.accept='.json,application/json';
      const before=x.pending,model=x.model;
      input.onchange=async()=>{
        const [file]=input.files;if(!file)return;
        try{
          S.check(file.size<=10*1024*1024,'文件上限 10 MiB。');
          const data=JSON.parse(await file.text());
          if(before!==x.pending||model!==x.model||state.page!=='lab')return;
          S.check(kind===data?.type||(kind==='result'&&data?.type==='error'),'文件类型不匹配，请检查所选文件。');
          receive(data);
        }catch(e){fail(e);}
        render(true);
      };
      input.click();
    }
    async function run(){
      if(!local||!enabled||x.busy||!x.pending)return;
      const q=x.pending;
      Object.assign(x,{busy:true,problem:''});
      const abort=controller=new AbortController();
      const options={...transport,signal:abort.signal};
      const timer=setTimeout(()=>abort.abort(),37000);
      render(true);
      try{
        const response=await fetch('/api/replay',{...options,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q)});
        const data=await response.json();
        if(x.pending!==q)return;
        S.check(response.ok,data.message||'调度器未返回有效排程。');
        receive(data,'本机重排');
      }catch(e){
        if(x.pending!==q)return;
        fail(e instanceof TypeError||e instanceof SyntaxError||abort.signal.aborted?Error('本机服务未响应或已超时。可继续使用文件交换。'):e);
      }finally{
        clearTimeout(timer);
        if(controller===abort){controller=null;x.busy=false;}
      }
      if(state.page==='lab')render(true);
    }
    function action(cmd){
      if(['baseline','request','result'].includes(cmd))return pick(cmd);
      if(cmd==='top')return ctx.el('lab').querySelector('.ax-strip').scrollIntoView({block:'center'});
      if(cmd==='setup'){
        const guide=ctx.el('lab').querySelector('.ax-guide');
        guide.open=true;guide.scrollIntoView({block:'center'});return;
      }
      if(cmd==='local')return run();
      if(cmd==='export'&&x.pending){
        download(x.pending,'request');return note('已导出改选请求，重排后请导入对应的结果。');
      }
      if(cmd==='demo'){
        cached=null;open();
      }
      if(cmd==='example'&&demoReady()){
        receive(fixture.request);
        receive(fixture.result,'示例预计算');
      }
      render(true);
    }

    function toolbar(){
      const q=x.pending;
      const sample=demoReady()&&!x.trial&&!x.busy;
      const status=x.busy?'正在重排…':x.trial?x.source+' · 已校验':q?'等待结果':'仅查看';
      return `<article class="panel ax-strip">
        <div class="ax-line"><div class="ax-title"><b>${esc(x.model.d.title)}</b><span>${esc(x.model.runId)}</span></div>
        ${button('baseline',S.icon('upload',15)+'导入基准')}${button('request','恢复请求','plain')}
        ${!x.demo?button('demo','返回示例','plain'):''}</div>
        <div class="ax-line ax-actions"><div class="ax-selection">
          <span class="tag">${status}</span>
          <strong>第 ${x.index+1} 步　${esc(x.record.chosen)}${q?' → '+esc(q.alternative):''}</strong></div>
          ${sample?button('example','载入示例结果','btn primary'):''}
          ${button('export','导出请求',!sample&&!enabled&&!x.trial?'btn primary':'btn',!q||x.busy)}
          ${button('result','导入结果','btn',!q||x.busy)}
          ${enabled?button('local',x.busy?'重排中…':'本机重排',sample?'btn':'btn primary',!q||x.busy):local?button('setup','本机重排未启用 · 设置','plain'):''}
        </div>
        ${x.problem?`<div role="alert" class="ax-error">${esc(x.problem)}</div>`:''}
        <details class="ax-guide"><summary>接入说明${q?'与请求内容':''}　·　${enabled?'本机适配器已启用，点击重排才会提交':'离线文件模式'}</summary>
          <div><section><p><b>文件交换</b>　导入基准，在下方选择分派和替代任务。将请求交给自己的调度程序，再导入结果。刷新后依次导入基准、恢复请求、导入结果。</p>
          <p><b>本机调用</b>　由你指定适配器。启动后访问服务地址下的 #connect，点击「本机重排」。PowerShell 示例使用独立端口。</p>
          <code>$env:PORT = '4174'
node scripts/serve.cjs --adapter python adapters/python/demo.py replay</code><p>在浏览器访问 http://127.0.0.1:4174/#connect</p>
          <p>本机调用只提交改选请求。算法、权重和状态由调度器保管。任务编号和时间也可能敏感，导出前请检查。示例结果来自预先运行的 Python 车间调度器。</p></section>
          <pre>${q?esc(JSON.stringify(q,null,2)):'此步未开放改选。'}</pre></div>
        </details></article>`;
    }
    function candidates(){
      const {record:r,pending:q}=x;
      const rows=r.candidates.map((c,i)=>{
        const task=esc(c.task),selected=q?.alternative===c.task;
        const action=i?`<button class="lx-try" data-try="${task}" aria-label="改选 ${task}" aria-pressed="${selected}">${selected?x.trial?'已试排':'已选':'改选'}</button>`:'<span class="lx-picked-badge">原选</span>';
        return `<div class="lx-candidate ${i?selected?'is-alt':'':'is-winner'}">
          <button data-inspect="${task}" aria-label="查看候选 ${task}" aria-pressed="${x.inspect===c.task}">
          <span>${i?'·':'✓'}</span><b>${task}</b><span>${esc(kindName(c.kind))}</span><span>${fmt(c.duration,3)}</span></button>${action}</div>`;
      }).join('');
      return `<article class="panel lab-decision ax-decisions">
        <div class="lx-bar">${title(3,'改选任务')}<strong class="lx-at">${time(r.at)}</strong></div>
        <div class="lx-rule"><b>${esc(x.run.rule.name)}</b>　调度器说明<p>${esc(r.note||'调度器没有提供这一步的决策原因。')}</p></div>
        <div class="lx-table"><div class="lx-labels"><span></span><span>任务</span><span>阶段</span><span>工时 (${x.model.d.unit})</span><span>选择</span></div>${rows}</div>
        <div class="lx-note">仅列出调度器开放的备选项，顺序不代表内部排名。选择其他任务后，请在页顶导出请求${enabled?'或执行本机重排':''}。</div>
      </article>`;
    }
    function waiting(){
      const q=x.pending;
      const message=q?x.busy?'正在等待调度器返回完整排程。':demoReady()?'可以载入预先算好的车间示例，也可以由自己的调度器返回结果。':'将请求交给自己的调度器，返回完整排程后即可比较。':
        x.run.choices.length?'选择其他分派查看调度器开放的改选项。':'该方案没有提供可改选的分派，仍可浏览原排程。';
      return `<article class="panel lab-impact"><div class="lx-bar">${title(4,'改选影响')}</div>
        <div class="lx-empty"><b>${q?esc(q.original)+' → '+esc(q.alternative):'这一步未开放改选'}</b>
        <p>${message}</p>${q?button('top','查看请求与操作 ↑','btn',x.busy):x.run.choices.length?act('skip','下一个可改选时刻','class="btn"'):''}</div></article>`;
    }
    return {open,stage,receive,cancel,action,toolbar,candidates,waiting};

  };
})(globalThis.Scope ||= {});

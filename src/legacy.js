(function legacy(scope) {
  "use strict";
  // Reads the former visual_schedule CSV shape and FourReportData objects.
  function csv(text) {
    const rows=[], row=[];
    let field='', quoted=false;
    for(let i=0;i<text.length;i++) {
      const c=text[i];
      if(c==='"') {
        if(quoted && text[i+1]==='"'){field+='"';i++;}
        else quoted=!quoted;
      } else if(!quoted && c===','){row.push(field); field='';}
      else if(!quoted && (c==='\r'||c==='\n')) {
        row.push(field);field='';
        if(row.some(s=>s.trim()))rows.push(row.slice());
        row.length=0;
      } else field+=c;
    }
    scope.check(!quoted,'CSV 引号未闭合');
    if(row.length||field){row.push(field);rows.push(row);}
    const head=rows.shift()?.map(s=>s.trim());
    scope.check(head?.length>1 && new Set(head).size===head.length,'请检查 CSV 第一行字段名和逗号分隔符');
    return rows.map((r,i)=>{
      scope.check(r.length===head.length,'CSV 第 '+(i+2)+' 行列数不匹配');
      return Object.fromEntries(r.map((v,j)=>[head[j],v.trim()]));
    });
  }
  const names=new Map(Object.entries({type1:'单星观测',type2:'协同观测',type3:'连续跟踪',type4:'天区覆盖',SLEW:'姿态转移',CPU:'星上处理',OBP:'星上处理',DL:'数据下传',TRANSFER:'星间传输',WAIT:'等待',IDLE:'空闲'}));
  function parse(text) {
    const s=text.replace(/^\uFEFF/,'').trim();
    scope.check(s,'输入为空');
    const source=/^[{[]/.test(s)?JSON.parse(s):csv(s);
    if(source.plans!==undefined||source.version===1) return scope.normalize(source);
    let records=Array.isArray(source)?source:source.visual_schedule??source.task_schedule??source.schedule??source.assignments??source.rows;
    if(Array.isArray(source.satellites)) {
      records=source.satellites.flatMap(sat=>['activities','cpu_activities'].flatMap(key=>
        (sat[key]??[]).map(a=>({...a,resource:'SAT-'+sat.sat_id+(key==='cpu_activities'?' · CPU':'')}))));
    }
    scope.check(Array.isArray(records)&&records.length>0 && records.length<=16000,'未找到有效时间线，请使用示例 JSON 或 visual_schedule.csv');
    const resources=new Map(), tasks=new Map(), types=new Map();
    let horizon=Number(source.horizon_minutes||0);
    const first=(...xs)=>String(xs.find(x=>x!=null&&String(x).trim()!=='')).trim();
    const acts=records.flatMap((x,i)=>{
      const tag='第 '+(i+1)+' 条';
      const task=first(x.task,x.task_id,x.task_idx,x.target_name,'E-'+(i+1));
      const kind=first(x.kind,x.task_type,x.activity_type,'活动');
      const start=x.start_min??x.start??x.start_time??x.scheduled_start;
      let end=x.end_min??x.end??x.end_time??x.scheduled_end;
      if(end==null||end==='') end=Number(start)+Number(x.duration_min??x.duration);
      const sat=x.satellite??x.sat_id;
      const group=x.executors??x.satellite_ids??x.satellites??'';
      const ids=x.resource!=null&&x.resource!==''?[String(x.resource).trim()]:
        sat!=null&&sat!==''?['SAT-'+sat]:
        String(group).split(/[\s,;|[\]]+/).filter(Boolean).map(v=>'SAT-'+v);
      scope.check(ids.length,tag+' 找不到 resource、satellite 或 executors');
      for(const id of ids) resources.set(id,{id,name:id,icon:id.includes('CPU')?'chip':id.startsWith('SAT-')?'satellite':'layers'});
      scope.check(start!=null&&String(start).trim()!==''&&Number(start)>=0&&Number(end)>Number(start),tag+' 的时间范围无效');
      horizon=Math.max(horizon,Number(end));
      // Idle placeholders bound the trace and resource inventory but reserve nothing.
      if(/^(IDLE|WAIT)$/i.test(kind))return [];
      types.set(kind,{id:kind,name:names.get(kind)||kind});
      tasks.set(task,{id:task,name:x.name||x.target_name||task,release:0});
      return {task,kind,resources:ids,start,end};
    });
    scope.check(acts.length,'时间线只有空闲或等待记录，没有执行活动');
    return scope.normalize({version:1,unit:'min',horizon,traceOnly:true,title:source.title||'导入的调度记录',
      types:[...types.values()],resources:[...resources.values()],tasks:[...tasks.values()],
      plans:[{id:'legacy',name:source.method||'原始计划',activities:acts}]});
  }
  function resultsCsv(data,plan) {
    const cell=v=> {
      let s=String(v??'');
      if(/^\s*[-=+@]/.test(s)) s="'"+s;
      return '"'+s.replaceAll('"','""')+'"';
    };
    const fields=['task','name','unit','release','due','start','end','latency','status','conflict'];
    const records=plan.entries.map(t=>[t.id,t.name,data.unit,data.traceOnly?'':t.release,t.due,t.start,t.end,data.traceOnly?'':t.latency,data.traceOnly?'recorded':t.status,t.conflict]);
    return '\ufeff'+[fields,...records].map(r=>r.map(cell).join(',')).join('\r\n');
  }
  Object.assign(scope,{parse,resultsCsv});
})(globalThis.Scope ||= {});

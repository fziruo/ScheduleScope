'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
let html=read('index.html'), sources=[];
// Keep the MIT notice with copies distributed as a single HTML file.
html=html.replace('</head>',()=>`<!--\n${read('LICENSE').trim()}\n-->\n</head>`);
html=html.replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,file)=>'<style>'+read(file)+'</style>')
         .replace(/<script defer src="([^"]+)"><\/script>/g,(_,file)=>{sources.push(read(file));return '';})
         .replace('</body>',()=>'<script>'+sources.join('\n;\n')+'</script>\n</body>');
const dest=path.join(root,'dist');
fs.mkdirSync(dest,{recursive:true});
fs.writeFileSync(path.join(dest,'ScheduleScope.html'),html);
require('../src/engine');
require('../src/examples');
require('../src/catalog');
require('../src/figures');
fs.mkdirSync(path.join(root,'examples'),{recursive:true});
for (const id of globalThis.Scope.exampleIds) {
  fs.writeFileSync(path.join(root,'examples',id+'.json'),JSON.stringify(globalThis.Scope.example(id),null,2)+'\n');
}

const S=globalThis.Scope;
const demo=require('../adapters/dynamic/demo.cjs');
const baseline=demo.baseline(),model=require('../src/dynamic').open(baseline);
const request=model.request('window',1,'tidal-example-01');
const result=demo.replay(request);
model.accept(request,result);
fs.mkdirSync(path.join(root,'examples','dynamic'),{recursive:true});
for(const [name,body] of Object.entries({baseline,request,result})){
  fs.writeFileSync(path.join(root,'examples','dynamic',name+'.json'),JSON.stringify(body,null,2)+'\n');
}
const docs=[
  '# ScheduleScope 调度场景库',
  '',
  `共 ${new Set(S.catalog.map(c=>c.group)).size} 个领域、${S.catalog.length} 个场景。最后一列有文件链接的 ${S.exampleIds.length} 项可在离线版中运行，其余为设计参考。`,
  '',
  '打开 本机构建的离线版 的「场景库」，可以按关键词、领域和视角筛选。点击「打开示例」进入图表分析，切到调度总览可回放。也可以直接导入表中的 JSON。',
  '',
  '各行所附文档、论文或算例用于说明问题背景。图形和数据建议由 ScheduleScope 提出。所有内置示例均为独立构造的合成任务，未复制其他项目的算例、实现或实测数据。链接中的公开算例有些只给出问题实例，需另有排程结果才能回放。',
  '',
  '## 三种容易混淆的数据',
  '',
  '- 执行记录给出某个资源何时被占用。它可以计算忙碌时长和并行度。相邻活动之间的空档可能包括依赖、等待窗口或阻塞。',
  '- 状态与事件记录给出唤醒、就绪、分派、抢占与释放时刻。要区分排队和阻塞，需要在同一时钟上关联这些事件。',
  '- 模型结果和剖析统计需要另记来源、单位、分母和采样粒度。指令模型给出估计，汇总计数器不能还原逐线程的精确活动时间。',
  '',
  '## 下一步值得验证的延伸问题',
  '',
  '当前 v1 已支持显式决策、工序依赖、资源分组和时空路径，可在[方法库](../README.md)查阅。下表列出更细粒度的观测建议。',
  '',
  '| 想回答的问题 | 先用哪些场景检验 | 需要新增的记录 | 建议画法 |',
  '| --- | --- | --- | --- |',
  '| 有任务在等，资源为什么还空着？ | CPU 唤醒、车间工件、云端工作流 | 任务和阶段 ID、就绪或阻塞区间、原因、依赖边、可用资源集合 | 上下对齐就绪队列与可用容量，选中一段空闲时间查看仍未满足的条件 |',
  '| 总量足够，为什么还放不下一个请求？ | GPU 集群、大模型推理、充电站 | 带时间戳和单位的容量、需求与实际用量，保留节点或分路归属 | 按节点显示余量热图，对照总余量和单节点最大余量。电量另按功率积分 |',
  '| 一个局部决策怎样影响后续任务？ | 列车会让、机场降落、望远镜切换 | 位置与拓扑、候选窗口、转换时长、计划与实际时刻 | 列车用时间与里程折线，航班和观测用窗口与选中时刻。支持同一任务跨方案连线 |',
  '',
  '## 可演示场景',
  '',
  '| 示例 | 打开时的图 | 用这个例子看什么 |',
  '| --- | --- | --- |'
];
for(const id of S.exampleIds){
  const guide=S.guides[id];
  docs.push(`| [${S.example(id).title}](../examples/${id}.json) | ${S.chartName(guide.kind)} | ${guide.note} |`);
}
let lastGroup='';
for(const c of S.catalog){
  if(c.group!==lastGroup){
    docs.push('',`## ${c.group}`,'','| 场景与参考来源 | 视角 | 需要回答的问题 | 建议图形 | 所需数据与边界 | 合成示例 |','| --- | --- | --- | --- | --- | --- |');
    lastGroup=c.group;
  }
  docs.push(`| ${c.title} · [${c.source}](${c.url}) | ${c.aspect} | ${c.question} | ${c.visual} | ${c.needs} | ${c.sample?'['+c.sample+'](../examples/'+c.sample+'.json)':'—'} |`);
}
fs.mkdirSync(path.join(root,'docs'),{recursive:true});
fs.writeFileSync(path.join(root,'docs/scenarios.md'),docs.join('\n')+'\n');
fs.writeFileSync(path.join(root,'docs/gpu-parallel.svg'),S.makeFigure(S.example('gpu'),{kind:'parallel'}).svg+'\n');
console.log(`Built dist/ScheduleScope.html, ${S.exampleIds.length} example files and ${S.catalog.length} scenario descriptions.`);

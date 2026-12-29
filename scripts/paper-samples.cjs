'use strict';
// Reproducible figure proofs. No imported schedules, absolute filenames or collected data.
const {makeFigure}=require('../src/figures');
require('../src/catalog');
const fs=require('node:fs'),path=require('node:path');
const {drawPdf}=require('./pdf.cjs');
const onlySvg=process.argv.includes('--svg-only');
const folder=path.resolve(__dirname,'../dist/paper');
const examples=[
  ['gpu','parallel','GPU 多流调度',
    '合成示例包含 9 批任务和 3 个独占引擎。两种方案均在 90 ms 内累计占用 90 引擎毫秒。三流方案有 34 ms 同时使用至少两个引擎，末批在 42 ms 完成，单流在 90 ms 完成。方块与实心圆标出各自末次完成时刻。图中比较一次确定性排程，未采集硬件跟踪数据。',
    'Nine synthetic batches use three exclusive engines. Each schedule consumes 90 engine-ms in a 90 ms observation window. With three streams, at least two engines are busy for 34 ms. The last batch finishes at 42 ms, compared with 90 ms for one stream. Squares and circles mark the respective end times. These deterministic schedules are illustrative, without hardware measurements.'],
  ['astro','margin','天文观测的交付余量',
    '同一组 22 个合成观测任务分别按先到先服务（FCFS）与最早截止优先（EDF）排程。余量为截止时刻减完成时刻，零计按时。左图虚线表示余量相等，叠点大小随任务数增加，圆环标出 GRB-11。右图列出全部 6 个按时状态发生改变的任务，变化量为 EDF 减 FCFS。按时交付的任务净增 2 个，按示例权重计算的得分增加 217。',
    'The same 22 synthetic observations are scheduled by first come, first served (FCFS) and earliest deadline first (EDF). Margin is deadline minus completion time. Zero is on time. The dashed line marks equality. Larger symbols indicate coincident observations and the ring identifies GRB-11. All six tasks whose deadline status changed are shown with the change in margin (EDF minus FCFS). EDF delivers two more observations on time and increases the illustrative weighted score by 217.'],
  ['compute','queues','算力调度中的等待转移',
    '24 个合成推理请求按下一执行阶段分组。零线上下表示两种方案，均按非负数读取。右图对各阶段前的等待时长求和。EDF 相对 FCFS 的总等待从 420 ms 降至 271 ms，其中推理前等待增加 55 ms，后处理前等待减少 197 ms。等待包括所有未运行空档，不能直接归因为资源拥塞。',
    'Waiting intervals for 24 synthetic inference requests are grouped by the next stage. Counts above and below zero are both nonnegative. The right panel sums waiting time over requests for each stage. Total waiting falls from 420 ms under FCFS to 271 ms under EDF. Waiting before inference rises by 55 ms and waiting before post-processing falls by 197 ms. Gaps include all non-executing intervals, so they do not identify a specific cause of delay.']
];
async function run(){
  fs.mkdirSync(folder,{recursive:true});
  const sections=[];
  const save=(id,bytes)=>fs.writeFileSync(path.join(folder,id),bytes);
  for(const [id,kind,title,cn,en] of examples){
    const d=require('../examples/'+id+'.json'),focus=Scope.guides[id].focus;
    const files=[];
    save(id+'.json',JSON.stringify(d,null,2)+'\n');
    save(id+'-before.svg',makeFigure(d,{kind,focus}).svg);
    for(const [language,widthMm,grayscale,suffix,label] of [
      ['zh',182,false,'zh','中文双栏'],['en',182,false,'en','英文双栏'],
      ['en',88.9,false,'column','英文单栏'],['en',182,true,'gray','英文灰度']
    ]){
      const fig=makeFigure(d,{kind,focus,language,widthMm,grayscale,style:'paper'});
      const base=id+'-'+suffix;
      save(base+'.svg',fig.svg);
      if(!onlySvg)save(base+'.pdf',await drawPdf(fig));
      files.push(`<span>${label}　<a href="${base}.svg">SVG</a>${onlySvg?'':`　<a href="${base}.pdf">PDF</a>`}</span>`);
    }
    sections.push(`<section id="${id}"><h2>${title}</h2><div class="pair"><figure><figcaption>原展示版</figcaption><img src="${id}-before.svg" alt="${title}原图"></figure><figure><figcaption>论文版　182 mm</figcaption><img src="${id}-zh.svg" alt="${title}论文图"></figure></div><p>${cn}</p><p lang="en">${en}</p><footer>${files.join('')}<a href="${id}.json">源数据</a></footer></section>`);
  }
  save('index.html',`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ScheduleScope · 论文图对照</title><style>
  *{box-sizing:border-box}body{font:15px/1.65 Arial,"Microsoft YaHei",sans-serif;margin:0 auto 55px;padding:24px clamp(18px,4vw,74px);max-width:1580px;color:#132737;background:white}h1{font-weight:600;font-size:26px;margin:0}h2{font-size:21px;margin:0 0 17px}a{color:#005989;text-underline-offset:4px}p{max-width:1050px;margin:12px 0}p[lang=en]{font-size:14px;color:#384959}section{border-top:1px solid #cfd8e0;padding-top:22px;margin-top:33px;break-inside:avoid}.pair{display:grid;grid-template-columns:1fr 1fr;gap:4%}figure{margin:0}figcaption{color:#385369;font-size:13px;background:#f1f5f7;padding:5px 10px;margin-bottom:10px}img{width:100%;height:auto}footer,nav{display:flex;gap:12px 24px;flex-wrap:wrap;font-size:14px}footer{margin-top:17px}nav{margin-top:10px}@media(max-width:790px){.pair{display:block}figure{margin-bottom:16px}}
  </style></head><body><h1>ScheduleScope　论文图对照</h1><p>每组的两张图使用相同的模拟数据、方案和任务。下方图注对应双栏论文版。单栏图按宽度重新布局，灰度版可供印刷校样。示例给出一次排程结果，不用于推断算法的总体表现。</p><nav>${examples.map(([id,,title])=>`<a href="#${id}">${title}</a>`).join('')}<a href="../ScheduleScope.html#paper=gpu">打开交互应用</a></nav>${sections.join('')}</body></html>`);
  console.log('Built '+(onlySvg?'SVG':'SVG and PDF')+' proofs for '+examples.length+' scenes.');
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});

'use strict';
// Optional, offline conversion of internally generated SVG. Do not pass arbitrary SVG files here.
const fs=require('node:fs'),path=require('node:path');
const {createRequire}=require('node:module');
const optional=createRequire(path.resolve(__dirname,'../dist/pdf-tools/package.json'));
function drawPdf(input){
  const pages=Array.isArray(input)?input:[input];
  if(!pages.length)throw Error('至少需要一张图');
  let Document,draw;
  try{Document=optional('pdfkit');draw=optional('svg-to-pdfkit');}
  catch{throw Error('请先按 README 说明安装可选 PDF 依赖。网页和 SVG 无需安装。');}
  const cjk=pages.some(fig=>/[\u3400-\u9fff]/u.test(fig.svg)),dir=path.join(process.env.WINDIR||'C:/Windows','Fonts');
  const regular=process.env.SCOPE_FONT||path.join(dir,cjk?'msyh.ttc':'arial.ttf');
  const bold=process.env.SCOPE_BOLD||path.join(dir,cjk?'msyhbd.ttc':'arialbd.ttf');
  if(![regular,bold].every(x=>fs.existsSync(x)))throw Error('需本地可嵌入字体。请设置 SCOPE_FONT 和 SCOPE_BOLD 指向常规、粗体 TTF 文件。');
  const doc=new Document({autoFirstPage:false,margin:0,info:{Creator:'ScheduleScope',Title:'ScheduleScope | '+(pages.length===1?pages[0].info.kind:'Methods')}});
  const warnings=[],chunks=[];
  const result=new Promise((resolve,reject)=>{
    doc.on('data',buf=>chunks.push(buf));
    doc.on('error',reject);
    doc.on('end',()=>warnings.length?reject(Error(warnings.join('\n'))):resolve(Buffer.concat(chunks)));
  });
  doc.registerFont('Regular',regular,/msyh\.ttc$/i.test(regular)?'MicrosoftYaHei':undefined);
  doc.registerFont('Strong',bold,/msyhbd\.ttc$/i.test(bold)?'MicrosoftYaHei-Bold':undefined);
  for(const fig of pages){
    const w=fig.widthMm*72/25.4,h=fig.heightMm*72/25.4;
    doc.addPage({size:[w,h],margin:0});
    // Force the viewBox to the physical page bounds without a secondary pixel-to-point conversion.
    const svg=fig.svg.replace(/width="[^"]+mm" height="[^"]+mm"/,`width="${w}" height="${h}"`)
      .replace(/font-weight="(600|700)"/g,'font-weight="bold"');
    draw(doc,svg,0,0,{width:w,height:h,assumePt:true,
      fontCallback:(_,strong)=>strong?'Strong':'Regular',warningCallback:warning=>warnings.push(warning)});
  }
  doc.end();
  return result;
}
module.exports={drawPdf};

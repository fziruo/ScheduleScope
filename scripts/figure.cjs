'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {parseArgs}=require('node:util');
const {makeFigure}=require('../src/figures');
require('../src/legacy');
const usage='node scripts/figure.cjs INPUT OUTPUT.svg|OUTPUT.pdf --kind margin|queues|trajectory|parallel|load|timeline|task|state|decision|fragment|critical|spacetime|difference|frontier [--choice VALUE] [--focus ID] [--plan ID] [--reference ID] [--language zh|en] [--style screen|paper] [--grayscale] [--width 88|88.9|180|182|240] [--resource ID] [--no-title]';
async function run(){
  const {values:v,positionals:[input,output,...rest]}=parseArgs({
    allowPositionals:true,options:{
      ...Object.fromEntries(['kind','focus','plan','reference','language','width','style','resource','choice'].map(x=>[x,{type:'string'}])),
      'no-title':{type:'boolean'},grayscale:{type:'boolean'},help:{type:'boolean'}
    }
  });
  if(v.help){console.log(usage);return;}
  if(!input||!output||rest.length||!(/\.(svg|pdf)$/i.test(output))||!['zh','en'].includes(v.language||'zh'))throw Error(usage);
  const data=globalThis.Scope.parse(fs.readFileSync(input,'utf8'));
  const fig=makeFigure(data,{
    kind:v.kind||'margin',focus:v.focus,plan:v.plan,reference:v.reference,
    choice:v.choice,resource:v.resource,language:v.language,style:v.style,grayscale:v.grayscale,widthMm:v.width?Number(v.width):undefined,showTitle:v['no-title']?false:undefined
  });
  fs.mkdirSync(path.dirname(output),{recursive:true});
  const bytes=/\.pdf$/i.test(output)?await require('./pdf.cjs').drawPdf(fig):fig.svg;
  fs.writeFileSync(output,bytes,{flag:'wx'});
  console.log(output+'  '+fig.widthMm+' × '+fig.heightMm+' mm');
}
run().catch(e=>{
  console.error(e.code==='EEXIST'?'目标文件已存在，请选择新的文件名。':e.message);
  process.exitCode=1;
});

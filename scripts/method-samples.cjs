'use strict';
const {makeFigure}=require('../src/figures');
require('../src/examples');
require('../src/catalog');
require('../src/methods');
const fs=require('node:fs'),path=require('node:path');
const {drawPdf}=require('./pdf.cjs');
const S=globalThis.Scope,dest=path.resolve(__dirname,'../dist/methods');
const pdf=!process.argv.includes('--svg-only');
const save=(name,content)=>fs.writeFileSync(path.join(dest,name),content);
async function run(){
  fs.mkdirSync(dest,{recursive:true});
  const atlas=[];
  for(const kind of Object.keys(S.topics)){
    const {sample}=S.methods[kind],d=S.example(sample);
    const opts={kind,style:'paper',...S.methodDemoOptions(kind,sample,d)};
    const zh=makeFigure(d,{...opts,language:'zh',showTitle:true});
    const en=makeFigure(d,{...opts,language:'en'});
    atlas.push(zh);
    save(kind+'-zh.svg',zh.svg);
    save(kind+'-en.svg',en.svg);
    if(pdf)save(kind+'-en.pdf',await drawPdf(en));
    console.log(kind,zh.heightMm,zh.info.summary);
  }
  if(pdf)save('ScheduleScope-methods.pdf',await drawPdf(atlas));
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});

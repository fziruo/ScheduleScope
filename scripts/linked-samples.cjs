'use strict';
require('../src/replay');
require('../src/ripple');
const {drawPdf}=require('./pdf.cjs');
const fs=require('node:fs'),path=require('node:path');
const out=path.join(__dirname,'../dist/linked');
const write=(name,data)=>fs.writeFileSync(path.join(out,name),data);
async function run(){
  fs.mkdirSync(out,{recursive:true});
  const pages=[];
  for(const id of ['astro','compute']){
    const model=Scope.laboratory(id),active='edf',a=model.recommend(active);
    const trial=model.replay(active,a.index,a.task);
    const fig=Scope.impactSheet({model,active,trial});
    pages.push(fig);
    write(id+'.svg',fig.svg);
    write(id+'.json',JSON.stringify(model.pair(active,trial),null,2)+'\n');
    console.log(id,a.index+1,a.task,trial.report.changed,fig.widthMm,fig.heightMm);
  }
  if(!process.argv.includes('--svg-only'))write('ScheduleScope-linked.pdf',await drawPdf(pages));
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});

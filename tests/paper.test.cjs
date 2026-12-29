'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeFigure}=require('../src/figures');
require('../src/examples');
require('../src/catalog');
const S=globalThis.Scope;
test('publication widths, type sizes, editable text and monochrome for all applicable examples',()=>{
  let cases=0;
  for(const id of S.exampleIds){
    const d=S.example(id);
    for(const kind of Object.keys(S.figureKinds)){
      if(['margin','trajectory'].includes(kind)&&!d.tasks.some(t=>t.due!=null))continue;
      for(const widthMm of [88.9,182])for(const language of ['zh','en']){
        const opts={kind,widthMm,language,style:'paper',focus:S.guides[id].focus};
        const f=makeFigure(d,opts);
        const mono=makeFigure(d,{...opts,grayscale:true});
        assert.equal(f.widthMm,widthMm);
        assert.ok(f.heightMm>0&&f.heightMm<220);
        assert.match(f.svg,/<text /);
        assert.doesNotMatch(f.svg,/…|NaN|undefined|Infinity|<image|<script|<foreignObject/);
        if(language==='en')assert.doesNotMatch(f.svg,/[\u4e00-\u9fff]/);
        assert.equal(mono.height,f.height);
        const scale=widthMm*72/(25.4*f.width);
        const fonts=Array.from(f.svg.matchAll(/font-size="([\d.]+)"/g),m=>parseFloat(m[1])*scale);
        assert.ok(Math.min(...fonts)>=7.999);
        assert.ok(Math.max(...fonts)<=10.001);
        for(const [,r,g,b] of mono.svg.matchAll(/(?:stroke|fill)="#(..)(..)(..)"/g))assert.ok(r===g&&g===b);
        cases++;
      }
    }
  }
  assert.equal(cases,208);
});
test('publication view keeps the same data while adding completion steps for complete records only',()=>{
  const d=S.example('gpu'),opts={kind:'parallel',style:'paper'};
  const f=makeFigure(d,opts);
  assert.deepEqual(f.info.concurrency,makeFigure(d,{kind:'parallel'}).info.concurrency);
  assert.deepEqual(f.info.completed.map(xs=>xs.at(-1)),[90,42]);
  assert.match(f.svg,/48 ms/);
  assert.ok(f.info.plots[0].r<f.info.plots[1].l);
  const single=makeFigure(d,{...opts,widthMm:88.9});
  assert.ok(single.info.plots[0].b<single.info.plots[1].t);
  d.traceOnly=true;
  assert.equal(makeFigure(d,opts).info.completed,undefined);
  d.traceOnly=false;
  d.plans[1].activities=d.plans[1].activities.filter(a=>a.task!=='B09');
  assert.equal(makeFigure(d,opts).info.completed,undefined);
});
test('paired outcomes, queue totals, pattern keys and preserved default layout',()=>{
  const a=S.example('astro'),c=S.example('compute');
  const paper=(d,kind,extra={})=>makeFigure(d,{kind,style:'paper',language:'en',...extra});
  const p=paper(a,'margin',{focus:'GRB-11'});
  assert.deepEqual(p.info.margin.bins.map(b=>b.length),[4,2,14,2]);
  assert.match(p.svg,/\+217/);
  assert.match(p.svg,/GRB-11/);
  assert.match(paper(c,'queues').svg,/420 ms → 271 ms/);
  const t=paper(a,'timeline',{grayscale:true});
  assert.match(t.svg,/<pattern/);
  assert.match(t.svg,/url\(#stage-1\)/);
  assert.equal(makeFigure(a).widthMm,180);
  assert.equal(p.widthMm,182);
  assert.throws(()=>paper(a,'margin',{widthMm:240}),/图宽/);
  assert.throws(()=>paper(a,'margin',{style:'unknown'}),/样式/);
});

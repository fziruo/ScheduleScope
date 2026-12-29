'use strict';
const {createServer}=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {replayBridge}=require('./bridge.cjs');
const root=path.resolve(__dirname,'..');
const types={cjs:'text/javascript',js:'text/javascript',html:'text/html',css:'text/css',json:'application/json'};
const port=Number(process.env.PORT||4173);
require('../src/examples');
// Only publish assets explicitly referenced by the application entry point.
const assets=Array.from(fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/(?:href|src)="(src\/[a-z]+\.(?:js|css)|adapters\/dynamic\/demo\.cjs)"/g),m=>'/'+m[1]);
const files=new Set(['/index.html','/dist/ScheduleScope.html',...globalThis.Scope.exampleIds.map(id=>'/examples/'+id+'.json'),...assets]);
function serveStatic(req,res){
  const url=req.url.split('?')[0];
  const name=url==='/'?'/index.html':url;
  if(!['GET','HEAD'].includes(req.method)||!files.has(name)){res.writeHead(404);res.end();return;}
  fs.readFile(path.join(root,name),(err,data)=>{
    if(err){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Cache-Control':'no-store','Content-Type':types[name.split('.').pop()]+'; charset=utf-8'});
    res.end(data);
  });
}

function createScopeServer(options){
  const replay=replayBridge(options);
  return createServer((req,res)=>{
    if(req.url.split('?')[0]==='/api/replay')return replay(req,res);
    serveStatic(req,res);
  });
}

function parseAdapter(argv){
  if(!argv.length)return null;
  if(!['--adapter','--dynamic'].includes(argv[0])||!argv[1]?.trim())throw new Error('Usage: node scripts/serve.cjs [--adapter|--dynamic <executable> [args...]]');
  return argv.slice(1);
}

if(require.main===module){
  let adapter;
  try{adapter=parseAdapter(process.argv.slice(2));}
  catch(error){console.error(error.message);process.exit(1);}
  const server=createScopeServer({adapter,useDynamic:process.argv[2]==='--dynamic'});
  server.listen(port,'127.0.0.1',()=>{
    console.log('ScheduleScope   http://127.0.0.1:'+server.address().port+'/');
    if(adapter)console.log('Local replay adapter enabled.');
  });
}
module.exports={createScopeServer,parseAdapter};

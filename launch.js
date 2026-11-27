const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const url='http://localhost:8787/upload';
async function reachable(){try{return (await fetch('http://localhost:8787/',{signal:AbortSignal.timeout(1500)})).ok;}catch{return false;}}
(async()=>{
 if(!await reachable()){
  const dir=path.join(__dirname,'.private');fs.mkdirSync(dir,{recursive:true});
  const out=fs.openSync(path.join(dir,'server.log'),'a');
  const child=spawn(process.execPath,[path.join(__dirname,'server.js')],{cwd:__dirname,detached:true,windowsHide:true,stdio:['ignore',out,out]});child.unref();fs.closeSync(out);
  let ready=false;for(let i=0;i<20;i++){if(await reachable()){ready=true;break;}await new Promise(r=>setTimeout(r,500));}if(!ready)throw Error('Uploader did not start. Inspect .private/server.log.');
 }
 spawn('cmd.exe',['/c','start','',url],{windowsHide:true,stdio:'ignore'}).unref();
 console.log('Etsy uploader opened at '+url);
})().catch(e=>{console.error(e.message);process.exitCode=1;});

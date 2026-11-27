// Runs a reviewed batch through the same verified uploader used by the browser.
const fs=require('node:fs'),path=require('node:path');
const root=__dirname,privateDir=path.join(root,'.private');
const read=n=>{try{return JSON.parse(fs.readFileSync(path.join(privateDir,n),'utf8').replace(/^\uFEFF/,''));}catch{return null;}};
const save=(n,d)=>{const p=path.join(privateDir,n);fs.writeFileSync(p+'.tmp',JSON.stringify(d));fs.renameSync(p+'.tmp',p);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function api(endpoint,options={}){
 const c=read('config.json');let t=read('tokens.json');
 if(t.expires_at<Date.now()+60000){const r=await fetch('https://api.etsy.com/v3/public/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:c.key,refresh_token:t.refresh_token}),signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Etsy token refresh failed '+r.status);t=await r.json();t.expires_at=Date.now()+t.expires_in*1000;save('tokens.json',t);}
 for(let attempt=0;attempt<3;attempt++){
  const r=await fetch('https://api.etsy.com/v3/application'+endpoint,{...options,headers:{'x-api-key':c.key+':'+c.secret,Authorization:'Bearer '+t.access_token,...options.headers},signal:AbortSignal.timeout(45000)});
  if(r.status===429&&(!options.method||options.method==='GET')){await sleep(Math.min(30000,(Number(r.headers.get('retry-after'))||5)*1000));continue;}
  const d=await r.json();if(!r.ok)throw Error('Etsy '+r.status+': '+(d.error||d.message||'Request failed'));return d;
 }throw Error('Etsy rate limit persisted');
}
const engine=require('./bulk')({api,read,save,root,esc:String,body:async()=>''});
module.exports={api,engine,read,save};
if(require.main===module)(async()=>{
 const file=process.argv[2],raw=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
 const s=await engine.setup(),seen=await engine.existing(s.shop.shop_id);
 const valid=raw.items.filter(i=>!i.errors.length&&!seen.has(i.row.SKU.trim().toUpperCase()));
 const batch={shop:s.shop.shop_id,shipping:s.shipping[0].shipping_profile_id,processing:s.processing[0].readiness_state_id,returns:s.returns[0].return_policy_id,items:valid.map(i=>require('./bulk').validate(i.row,new Set(),s.taxonomy))};
 fs.writeFileSync(path.join(root,'..','work','batch-summary.json'),JSON.stringify({eligible:valid.length,duplicates:raw.items.filter(i=>seen.has(i.row.SKU.trim().toUpperCase())).length,review:raw.items.filter(i=>i.errors.length&&!seen.has(i.row.SKU.trim().toUpperCase())).length}));
 console.log('Starting '+valid.length+' new draft listings.');
 await engine.runBatch(batch);console.log('Batch ended. Check upload journal for per-SKU results.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});

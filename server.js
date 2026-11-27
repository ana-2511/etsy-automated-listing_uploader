const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = __dirname, PRIVATE = path.join(ROOT,'.private');
fs.mkdirSync(PRIVATE,{recursive:true});
const ORIGIN = 'http://localhost:8787';
const CALLBACK = ORIGIN + '/oauth/callback';
const read = name => {try{return JSON.parse(fs.readFileSync(path.join(PRIVATE,name),'utf8'));}catch{return null;}};
const save = (name,data) => {const p=path.join(PRIVATE,name); fs.writeFileSync(p+'.tmp',JSON.stringify(data),{mode:0o600});fs.renameSync(p+'.tmp',p);};
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let pending;
async function token(body){
 const r=await fetch('https://api.etsy.com/v3/public/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body),signal:AbortSignal.timeout(30000)});
 const data=await r.json(); if(!r.ok)throw Error('Etsy authorization failed: '+(data.error_description||data.error||r.status));
 save('tokens.json',{...data,expires_at:Date.now()+data.expires_in*1000});return data;
}
async function api(endpoint,options={}){
 const config=read('config.json');if(!config)throw Error('Enter app credentials first.');
 let t=read('tokens.json');if(!t)throw Error('Connect Etsy first.');
 if(t.expires_at<Date.now()+60000)t=await token({grant_type:'refresh_token',client_id:config.key,refresh_token:t.refresh_token});
 const r=await fetch('https://api.etsy.com/v3/application'+endpoint,{...options,headers:{'x-api-key':config.key+':'+config.secret,Authorization:'Bearer '+t.access_token,...options.headers},signal:AbortSignal.timeout(45000)});
 const data=await r.json();if(!r.ok)throw Error('Etsy '+r.status+': '+(data.error||data.message||'Request failed'));return data;
}
function page(content){return '<!doctype html><html><head><meta charset="utf-8"><title>VirVentures Etsy Uploader</title><style>body{font:16px system-ui;max-width:980px;margin:45px auto;padding:0 24px;background:#f6f7f5;color:#202a25}section{background:white;border:1px solid #dce2dc;border-radius:12px;padding:24px;margin:20px 0}button,.button{display:inline-block;background:#21543f;color:white;padding:12px 18px;border:0;border-radius:6px;cursor:pointer;text-decoration:none}input{padding:10px;margin:8px;width:320px}pre{white-space:pre-wrap;overflow-wrap:anywhere}small{color:#53645a}</style></head><body><h1>VirVentures Etsy Uploader</h1>'+content+'</body></html>';}
async function body(req){let b='';for await(const c of req){b+=c;if(b.length>10_000_000)throw Error('File too large');}return b;}
const bulk=require('./bulk.js')({api,read,save,esc,body,root:ROOT});
const server=http.createServer(async(req,res)=>{
 const send=(status,html)=>{res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; form-action 'self'"});res.end(page(html));};
 try{
  if(req.headers.host!=='localhost:8787')return send(403,'Invalid host.');
  if(req.method==='POST'&&req.headers.origin!==ORIGIN){console.log('Rejected origin:',req.headers.origin,'fetch-site:',req.headers['sec-fetch-site']);return send(403,'Invalid origin.');}
  const url=new URL(req.url,ORIGIN);
  if(await bulk(req,res,url,send))return;
  if(url.pathname==='/'){
   const config=read('config.json'),t=read('tokens.json');
   return send(200,'<section><h2>1. Connect your Etsy shop</h2><p>'+(t?'Etsy authorization saved.':config?'App credentials saved. Connect Etsy to authorize this computer.':'Enter the keystring and shared secret from your approved Etsy app.')+'</p>'+(!config?'<form method="post" action="/credentials"><label>Keystring <input name="key" required autocomplete="off"></label><br><label>Shared secret <input type="password" name="secret" required autocomplete="off"></label><br><button>Save locally</button></form>':'<a class="button" href="/connect">'+(t?'Reconnect Etsy':'Connect Etsy')+'</a>')+'<p><small>Credentials stay in this computerâ€™s private app folder. Access requested: read shop settings and read/write listings.</small></p></section><section><h2>2. Shop and shipping profiles</h2><a class="button" href="/shop">Read shop settings</a></section><section><h2>3. Import products</h2><p><a class="button" href="/upload">Open bulk uploader</a></p></section>');
  }
  if(url.pathname==='/credentials'&&req.method==='POST'){
   const v=new URLSearchParams(await body(req)),key=v.get('key')?.trim(),secret=v.get('secret')?.trim();if(!key||!secret)throw Error('Both values are required.');
   const r=await fetch('https://api.etsy.com/v3/application/openapi-ping',{headers:{'x-api-key':key+':'+secret},signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Etsy rejected the app credentials ('+r.status+').');
   save('config.json',{key,secret});res.writeHead(303,{Location:'/'});return res.end();
  }
  if(url.pathname==='/connect'){
   const c=read('config.json');if(!c)throw Error('Save credentials first.');
   pending={state:crypto.randomBytes(32).toString('base64url'),verifier:crypto.randomBytes(48).toString('base64url'),expires:Date.now()+600000};
   const q=new URLSearchParams({response_type:'code',client_id:c.key,redirect_uri:CALLBACK,scope:'shops_r listings_r listings_w',state:pending.state,code_challenge:crypto.createHash('sha256').update(pending.verifier).digest('base64url'),code_challenge_method:'S256'});
   res.writeHead(302,{Location:'https://www.etsy.com/oauth/connect?'+q});return res.end();
  }
  if(url.pathname==='/oauth/callback'){
   if(!pending||pending.expires<Date.now()||url.searchParams.get('state')!==pending.state)throw Error('Authorization expired or state mismatch. Please reconnect.');
   const p=pending;pending=null;if(url.searchParams.has('error'))throw Error('Authorization was declined.');
   await token({grant_type:'authorization_code',client_id:read('config.json').key,redirect_uri:CALLBACK,code:url.searchParams.get('code'),code_verifier:p.verifier});
   res.writeHead(303,{Location:'/shop'});return res.end();
  }
  if(url.pathname==='/shop'){
   const t=read('tokens.json');if(!t)throw Error('Connect Etsy first.');
   const shop=await api('/users/'+t.access_token.split('.')[0]+'/shops');
   save('shop.json',shop);return send(200,'<section><h2>Shop connection verified</h2><p>'+esc(shop.shop_name)+' | '+esc(shop.currency_code)+' | '+shop.listing_active_count+' active listings</p><a class="button" href="/upload">Open bulk uploader</a></section>');
  }
  send(404,'Page not found.');
 }catch(e){send(400,'<section><h2>Action could not finish</h2><p>'+esc(e.message)+'</p><a href="/">Back to uploader</a></section>');}
});
server.listen(8787,'127.0.0.1',()=>console.log('Etsy uploader running at '+ORIGIN));



const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
function parseCSV(text){
 text=text.replace(/^\uFEFF/,'');const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else if(quoted||field==='')quoted=!quoted;else throw Error('Unexpected quote in CSV');}else if(c===','&&!quoted){row.push(field);field='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(v=>v.trim()))rows.push(row);row=[];field='';}else field+=c;}
 if(quoted)throw Error('Unclosed CSV quote');row.push(field);if(row.some(v=>v.trim()))rows.push(row);
 const headers=rows.shift()?.map(s=>s.trim());if(!headers?.length)throw Error('CSV must have a header row');
 if(new Set(headers).size!==headers.length)throw Error('Duplicate CSV headers');
 return rows.map((r,i)=>{if(r.length!==headers.length)throw Error('CSV row '+(i+2)+' has the wrong column count');return Object.fromEntries(headers.map((h,j)=>[h,r[j].trim()]));});
}
const split=s=>(s||'').split(/[,|]/).map(v=>v.trim()).filter(Boolean);
const norm=s=>String(s).trim().toUpperCase();
function validate(r,seen,taxonomy){
 const errors=[];const positive=k=>{const n=Number(r[k]);if(!Number.isFinite(n)||n<=0)errors.push(k+' must be positive');return n;};
 if(!r.SKU||r.SKU.length>32)errors.push('SKU is required and limited to 32 characters');
 if(seen.has(norm(r.SKU)))errors.push('SKU already listed or repeated in file');seen.add(norm(r.SKU));
 if(r.Eligible?.toLowerCase()!=='yes')errors.push('Set Eligible to yes only after Etsy policy review');
 if(!r.Title||r.Title.length>140)errors.push('Title must be 1-140 characters');
 if(!r.Description)errors.push('Description is required');
 for(const c of ['%',':','&','+'])if(r.Title?.split(c).length>2)errors.push('Title repeats '+c);
 const price=positive('Price'),quantity=positive('Quantity');if(!Number.isInteger(quantity)||quantity>999)errors.push('Quantity must be an integer from 1 to 999');
 const taxonomy_id=Number(r['Taxonomy ID']);if(!taxonomy.some(t=>t.id===taxonomy_id))errors.push('Choose a valid Taxonomy ID');
 const tags=split(r.Tags);if(tags.length>13||tags.some(t=>t.length>20||/[^\p{L}\p{Nd}\p{Zs}\-'™©®]/u.test(t)))errors.push('Tags: max 13, max 20 characters each; letters, numbers, spaces, apostrophes and hyphens');
 const materials=split(r.Materials);if(materials.length>13||materials.some(t=>/[^\p{L}\p{Nd}\p{Zs}]/u.test(t)))errors.push('Materials may contain only letters, numbers and spaces');
 if((r['Product type']||'physical')==='physical'){
 for(const k of ['Weight','Length','Width','Height'])positive(k);
 if(!['lb','oz','kg','g'].includes(r['Weight Unit']))errors.push('Weight Unit must be lb, oz, kg or g');
 if(!['in','cm','mm','m','ft','yd'].includes(r['Dimensions Unit']))errors.push('Dimensions Unit must be in, cm, mm, m, ft or yd');
 }
 if(!['physical','download'].includes(r['Product type']||'physical'))errors.push('Unsupported product type');
 if(!['someone_else','i_did','collective'].includes(r['Who Made']))errors.push('Choose a valid maker');
 if(!['true','false'].includes(r['Is Supply']))errors.push('Is Supply must be true or false');
 if(!['made_to_order','2020_2026','2010_2019','2007_2009','before_2007','2000_2006','1990s','1980s','1970s','1960s','1950s','1940s','1930s','1920s','1910s','1900s','1800s','1700s','before_1700'].includes(r['When Made']))errors.push('Choose a supported Etsy manufacturing era');
 if(split(r['Production Partner IDs']).some(id=>!/^\d+$/.test(id)||Number(id)<1))errors.push('Production Partner IDs must be positive numbers separated by commas');
 try{const u=new URL(r['Photo 1']);if(u.protocol!=='https:'||!['image.virventures.com','m.media-amazon.com','images-na.ssl-images-amazon.com','i.etsystatic.com','images.vickerman.com'].includes(u.hostname)||u.username||u.password)throw Error();}catch{errors.push('Photo 1 requires a supported HTTPS product image URL');}
 for(const k of ['Variation 1','Variation 2'])if(r[k])errors.push('Variations are not supported by this importer');
 return {row:r,errors,price,quantity,taxonomy_id,tags,materials};
}
module.exports=function({api,read,save,esc,body,root}){
 let preview=null,busy=false;
 const flatten=(nodes,parents=[])=>nodes.flatMap(n=>[{id:n.id,name:[...parents,n.name].join(' > ')},...flatten(n.children||[],[...parents,n.name])]);
 async function setup(){
  const shop=read('shop.json');if(!shop?.shop_id)throw Error('Read shop settings first');const id=shop.shop_id;
  const shipping=await api('/shops/'+id+'/shipping-profiles');const processing=await api('/shops/'+id+'/readiness-state-definitions?limit=100');const returns=await api('/shops/'+id+'/policies/return');
  let taxonomy=read('taxonomy.json');if(!taxonomy){taxonomy=flatten((await api('/seller-taxonomy/nodes')).results);save('taxonomy.json',taxonomy);}
  return {shop,shipping:shipping.results,processing:processing.results,returns:returns.results,taxonomy};
 }
 async function existing(shop){
  const skus=new Set();for(const state of ['active','draft','inactive','expired','sold_out']){
   for(let offset=0;;offset+=100){const d=await api('/shops/'+shop+'/listings?state='+state+'&limit=100&offset='+offset+'&includes=Inventory');for(const l of d.results){for(const sku of l.skus||[])skus.add(norm(sku));for(const p of l.inventory?.products||[])if(p.sku)skus.add(norm(p.sku));}if(offset+d.results.length>=d.count||!d.results.length)break;}
  }
  for(const sku of Object.keys(read('journal.json')||{}))skus.add(norm(sku));return skus;
 }
 const options=(items,key,label)=>items.map(i=>'<option value="'+i[key]+'">'+esc(label(i))+'</option>').join('');
 const home=s=>'<section><h2>Bulk draft uploader</h2><p>Connected to '+esc(s.shop.shop_name)+' ('+esc(s.shop.currency_code)+'). Upload your CSV. Product fields are checked against Etsy categories and eligibility information before preview; duplicate SKUs are skipped.</p><p><a href="/template.csv">Download CSV template</a> · <a href="/categories">Find taxonomy IDs</a> · <a href="/jobs">Upload history</a></p><form method="post" action="/preview"><label>Shipping profile <select name="shipping">'+options(s.shipping,'shipping_profile_id',p=>p.title)+'</select></label><br><label>Processing profile <select name="processing">'+options(s.processing,'readiness_state_id',p=>p.processing_days_display_label)+'</select></label><br><label>Return policy <select name="returns">'+options(s.returns,'return_policy_id',p=>p.accepts_returns?'Returns within '+p.return_deadline+' days':'No returns')+'</select></label><p>Recognises ribbons, floral components and items explicitly marked as supplies in a craft category. Matching SKUs are checked against your saved LISTING_TWO master. Missing facts remain visible for review.</p><p><input type="file" id="csvFile" accept=".csv,text/csv"></p><textarea id="csv" name="csv" rows="12" style="width:100%" required placeholder="Choose a CSV file above or paste its contents here"></textarea><p><button>Validate and preview</button></p></form><small>Use selling prices in '+esc(s.shop.currency_code)+'. Weight and dimensions describe the packed shipment. This importer supports eligible physical and digital products without variations. Digital files must be attached in Etsy before publication. It creates drafts; publish reviewed drafts in Etsy.</small><script src="/client.js"></script></section>';
 async function run(p){
  const journal=read('journal.json')||{};
  const lockPath=path.join(root,'.private','upload.lock');let lock;
  try{
   lock=fs.openSync(lockPath,'wx');fs.writeFileSync(lock,JSON.stringify({pid:process.pid,started:new Date().toISOString()}));
   const seen=await existing(p.shop);
   for(const item of p.items.filter(i=>!i.errors.length)){
    const r=item.row,k=norm(r.SKU);if(seen.has(k))continue;seen.add(k);
    journal[k]={sku:r.SKU,title:r.Title,status:'preparing',updated:new Date().toISOString()};save('journal.json',journal);
    let createStarted=false;
    try{
     const image=await fetch(r['Photo 1'],{redirect:'error',signal:AbortSignal.timeout(45000)});if(!image.ok)throw Error('Image download failed: '+image.status);
     const mime=image.headers.get('content-type')||'';if(!/^image\/(jpeg|png|webp)/.test(mime))throw Error('Photo URL did not return a supported image');
     const bytes=await image.arrayBuffer();if(bytes.byteLength>20_000_000)throw Error('Image exceeds 20 MB');
     const fields=require('./listing-fields').fields(r,item,p);
     const form=new URLSearchParams(Object.entries(fields));item.tags.forEach((v,i)=>form.append('tags['+i+']',v));item.materials.forEach((v,i)=>form.append('materials['+i+']',v));split(r['Production Partner IDs']).forEach((v,i)=>form.append('production_partner_ids['+i+']',v));
     journal[k].status='creating';save('journal.json',journal);createStarted=true;
     const draft=await api('/shops/'+p.shop+'/listings',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form});
     journal[k].listing_id=draft.listing_id;journal[k].status='setting SKU';save('journal.json',journal);
     await api('/listings/'+draft.listing_id+'/inventory',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({products:[{sku:r.SKU,property_values:[],offerings:[{price:item.price,quantity:item.quantity,is_enabled:true,readiness_state_id:r['Product type']==='download'?null:Number(p.processing)}]}],price_on_property:[],quantity_on_property:[],sku_on_property:[]})});
     const photo=new FormData();photo.append('image',new Blob([bytes],{type:mime}),'product.'+(mime.includes('png')?'png':mime.includes('webp')?'webp':'jpg'));photo.append('rank','1');photo.append('alt_text',r.Title);
     await api('/shops/'+p.shop+'/listings/'+draft.listing_id+'/images',{method:'POST',body:photo});
     const verified=await api('/listings/'+draft.listing_id+'/inventory');
     const product=verified.products?.find(v=>v.sku===r.SKU),offer=product?.offerings?.[0];
     if(!offer||offer.quantity!==item.quantity||Math.abs(offer.price.amount/offer.price.divisor-item.price)>0.001)throw Error('Saved SKU, price or quantity did not match; inspect draft');
     journal[k].status='draft ready';journal[k].updated=new Date().toISOString();save('journal.json',journal);console.log(r.SKU+' draft ready '+draft.listing_id);
    }catch(e){journal[k].status=createStarted?'needs review':'failed before creation';journal[k].error=e.message;save('journal.json',journal);console.log(r.SKU+' '+journal[k].status+': '+e.message);if(/Etsy (401|403|429)/.test(e.message))break;}
    await new Promise(r=>setTimeout(r,600));
   }
  }catch(e){save('job-error.json',{error:e.message});}finally{if(lock!==undefined){fs.closeSync(lock);fs.unlinkSync(lockPath);}busy=false;}
 }
 const route=async function(req,res,url,send){
  if(url.pathname==='/client.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end("document.getElementById('csvFile').addEventListener('change',async e=>{const f=e.target.files[0];if(f)document.getElementById('csv').value=await f.text();});");return true;}
  if(url.pathname==='/template.csv'){res.writeHead(200,{'Content-Type':'text/csv','Content-Disposition':'attachment; filename=etsy-upload-template.csv'});res.end('SKU,Eligible,Eligibility Basis,Eligibility Details,Manufacture Year,Product type,Title,Description,Price,Quantity,Taxonomy ID,Category Path,Tags,Materials,Weight,Weight Unit,Length,Width,Height,Dimensions Unit,Who Made,Is Supply,When Made,Production Partner IDs,Photo 1\r\n');return true;}
  if(url.pathname==='/upload'){send(200,home(await setup()));return true;}
  if(url.pathname==='/categories'){const s=await setup();send(200,'<section><h2>Taxonomy IDs</h2><p>Use your browser Find to locate the most specific category.</p><a href="/upload">Back</a><table>'+s.taxonomy.map(t=>'<tr><td>'+t.id+'</td><td>'+esc(t.name)+'</td></tr>').join('')+'</table></section>');return true;}
  if(url.pathname==='/preview'&&req.method==='POST'){
   if(busy)throw Error('An upload is already running');const v=new URLSearchParams(await body(req)),s=await setup();
   const selections={shipping:v.get('shipping'),processing:v.get('processing'),returns:v.get('returns')};
   if(!s.shipping.some(i=>String(i.shipping_profile_id)===selections.shipping)||!s.processing.some(i=>String(i.readiness_state_id)===selections.processing)||!s.returns.some(i=>String(i.return_policy_id)===selections.returns))throw Error('Choose valid shop profiles');
   const rows=parseCSV(v.get('csv')||'');if(!rows.length||rows.length>1000)throw Error('Choose 1 to 1000 CSV rows');
   const sourceRows=read('source-master.json')||[];
   const sourceMap=new Map(sourceRows.map(r=>[norm(r.SKU),r]));
   const seen=await existing(s.shop.shop_id);preview={...selections,shop:s.shop.shop_id,id:crypto.randomBytes(24).toString('hex'),items:rows.map(r=>{
    const corrected=require('./listing-normalize').normalise(r,s.taxonomy,sourceMap.get(norm(r.SKU)));
    const item=validate(corrected.row,seen,s.taxonomy);
    item.errors=[...new Set([...corrected.issues,...item.errors])];item.changes=corrected.changes||[];return item;
   })};
   const ready=preview.items.filter(i=>!i.errors.length).length;
   send(200,'<section><h2>Preview: '+ready+' ready, '+(rows.length-ready)+' skipped</h2><table><tr><th>SKU</th><th>Title</th><th>Price</th><th>Qty</th><th>Result</th></tr>'+preview.items.map(i=>'<tr><td>'+esc(i.row.SKU)+'</td><td>'+esc(i.row.Title)+'</td><td>'+esc(i.row.Price)+'</td><td>'+esc(i.row.Quantity)+'</td><td>'+esc(i.errors.join('; ')||'Ready for draft creation')+(i.changes?.length?'<details><summary>Corrections</summary>'+esc(i.changes.join('; '))+'</details>':'')+'</td></tr>').join('')+'</table>'+(ready?'<form method="post" action="/create"><input type="hidden" name="id" value="'+preview.id+'"><p><button>Create '+ready+' draft'+(ready===1?'':'s')+'</button></p></form>':'')+'<a href="/upload">Change CSV</a></section>');return true;
  }
  if(url.pathname==='/create'&&req.method==='POST'){
   const v=new URLSearchParams(await body(req));if(busy||!preview||preview.id!==v.get('id'))throw Error('Preview expired or upload already running');const p=preview;preview=null;busy=true;run(p);res.writeHead(303,{Location:'/jobs'});res.end();return true;
  }
  if(url.pathname==='/jobs'){
   const j=read('journal.json')||{};send(200,'<section><h2>Upload history</h2><p>'+ (busy?'Upload running. Refresh to see progress.':'No upload running.')+'</p><a href="/jobs">Refresh status</a> · <a href="/upload">Upload CSV</a><table><tr><th>SKU</th><th>Status</th><th>Draft</th><th>Details</th></tr>'+Object.values(j).map(i=>'<tr><td>'+esc(i.sku)+'</td><td>'+esc(i.status)+'</td><td>'+(i.listing_id?'<a target="_blank" rel="noopener" href="https://www.etsy.com/your/shops/me/listing-editor/edit/'+i.listing_id+'">Open draft</a>':'')+'</td><td>'+esc(i.error||'')+'</td></tr>').join('')+'</table><p>'+esc(read('job-error.json')?.error||'')+'</p><small>Interrupted or failed creations are retained here to prevent accidental duplicates. Inspect any partial draft before trying that SKU again.</small></section>');return true;
  }
  return false;
 };
 route.setup=setup;route.existing=existing;route.runBatch=async p=>{if(busy)throw Error('Another upload is running');busy=true;await run(p);};
 return route;
};
module.exports.parseCSV=parseCSV;
module.exports.validate=validate;

const {parseCSV}=require('./bulk');
const key=s=>String(s??'').replace(/^\uFEFF/,'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
const skuKey=s=>String(s??'').normalize('NFC').trim().toUpperCase();
const clean=s=>String(s??'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
function objects(sheets){
 const candidates=[];
 for(const sheet of sheets){const ix=sheet.values.slice(0,30).findIndex(row=>row.some(v=>['sku','vendorsku','assignsku','sellersku','itemsku'].includes(key(v))));if(ix<0)continue;
  const headers=sheet.values[ix].map(v=>String(v??'').trim());const rows=sheet.values.slice(ix+1).filter(r=>r.some(v=>v!==null&&v!==''&&v!==undefined)).map(r=>Object.fromEntries(headers.map((h,i)=>[h,String(r[i]??'')]).filter(([h])=>h)));
  candidates.push({sheet:sheet.name,rows});
 }
 if(!candidates.length)throw Error('No worksheet contains a SKU column. Supported names include SKU, Vendor SKU, Assign SKU and Seller SKU.');
 return candidates;
}
function csvObjects(text){
 const rows=parseCSV(text);if(!rows.length)throw Error('CSV contains no product rows.');
 if(!Object.keys(rows[0]).some(s=>['sku','vendorsku','assignsku','sellersku','itemsku'].includes(key(s))))throw Error('CSV requires a SKU column.');
 return [{sheet:'CSV',rows}];
}
function lookup(row,names){const m=new Map(Object.entries(row).map(([k,v])=>[key(k),v]));for(const name of names){const v=m.get(key(name));if(v!==undefined&&String(v).trim()!=='')return String(v).trim();}return '';}
const aliases={SKU:['SKU','Assign SKU','Seller SKU','Vendor SKU','Item SKU'],Title:['Title','Product Title','Product Name','Name'],Description:['Description','Product Description'],Price:['Price','Selling Price','Our Price','Sale Price'],Quantity:['Quantity','Stock','Available Quantity','Inventory'],Category:['Category PATH','Full Path','Category'],Materials:['Material','Materials'],Weight:['Weight','Item Weight'],Length:['Length','Package Length'],Width:['Width','Package Width'],Height:['Height','Package Height'],'Photo 1':['ImageUrl','Image URL','Photo 1','Main Image','Image'],Color:['Color','Colour'],'Weight Unit':['Weight Unit'],'Dimensions Unit':['Dimensions Unit'],'Who Made':['Who Made','Who made it?'],'When Made':['When Made','When was it made?'],'Is Supply':['Is Supply'],'Product type':['Product type','Type'],Tags:['Tags'],'Taxonomy ID':['Taxonomy ID']};
function canonical(row){return Object.fromEntries(Object.entries(aliases).map(([k,n])=>[k,lookup(row,n)]));}
const money=s=>{const t=String(s??'').replace(/^\$|^USD\s*/i,'').trim();return /^\d+(?:,\d{3})*(?:\.\d+)?$/.test(t)?Number(t.replace(/,/g,'')):NaN;};
const rulePaths={ribbon:'Craft Supplies & Tools > Fabric & Notions > Ribbon',dried:'Craft Supplies & Tools > Floral Arranging Supplies > Flowers > Dried Flowers',floral:'Craft Supplies & Tools > Floral Arranging Supplies > Floral Accents',artificial:'Craft Supplies & Tools > Floral Arranging Supplies > Flowers > Artificial Flowers'};
function classify(title){
 if(/\b(ribbon)\b|\d\s*(?:yd|yards)\b/i.test(title))return 'ribbon';
 if(/\b(potted|planter|tree|trees|topiary|hedge|wreath|garland|arrangement|swag)\b/i.test(title)&&!(/\b(wreath form|wreath frame|garland wire)\b/i.test(title)))return '';
 if(/\b(dried|preserved)\b/i.test(title)&&/\b(flower|stem|grass|palm|bunch|bouquet|leaf|leaves|pampas|eucalyptus)\b/i.test(title))return 'dried';
 if(/\b(stem|stems|spray|sprays|pick|picks|twig|twigs|branch|branches)\b/i.test(title)&&!/(?:dura-lit|\bled\b|\blighted\b|\blights\b)/i.test(title))return 'floral';
 if(/\b(flower|flowers|flwr|flw|flowr)\b/i.test(title))return 'artificial';
 if(/\b(artificial|faux)\b/i.test(title)&&/\b(flower|flowers|rose|roses|tulip|tulips)\b/i.test(title))return 'artificial';
 return '';
}
function correct(input,source,settings,taxonomy){
 const original=canonical(input),facts=source?canonical(source):original;
 const changes=[],issues=[],warnings=[];
 let title=clean(facts.Title||original.Title).replace(/\s*Faux Botanical Pick Stem for Floor Vase Filler Home Decor\s*$/i,'');
 title=title.replace(/(\d(?:[\d.]*))"/g,'$1 inches').replace(/\bPk\s*(\d+)\b/gi,'Pack of $1').replace(/\s+/g,' ').trim();
 for(const c of ['%',':','&','+']){let count=0;title=title.split('').map(x=>x===c&&++count>1?' ':x).join('');}
 if(title.length>140){title=title.slice(0,141).replace(/\s+\S*$/,'').trim();warnings.push('Title shortened to Etsy length limit; confirm size and pack details remain.');}
 let kind=classify(title);
 if(kind&&/\b(dried|preserved)\b/i.test(title+' '+facts.Description)&&!/\b(artificial|faux)\b/i.test(title+' '+facts.Description))kind='dried';
 if(kind&&/\bmoss\b/i.test(title))kind='floral';
 const row={...original,SKU:facts.SKU||original.SKU,Title:title,Description:'',Eligible:'','Taxonomy ID':original['Taxonomy ID'],Tags:'',Materials:'','Photo 1':facts['Photo 1']||original['Photo 1'],'Product type':original['Product type'].toLowerCase()==='digital'?'download':original['Product type'].toLowerCase()||'physical'};
 let desc=clean(facts.Description||original.Description);
 if(/content you provided|please share|happy to assist|typically indicates a lack of data/i.test(desc)){desc=title+'.';issues.push('Source description is an AI placeholder; product details need verification.');}
 if(source&&/COMBO/i.test(row.SKU)&&/pack|bag|set|pieces|sprays/i.test(desc)){issues.push('Bundle quantity needs verification: source title and description describe inner packs differently.');}
 if(desc.length>150&&!/[.!?]$/.test(desc)){const stop=Math.max(desc.lastIndexOf('. '),desc.lastIndexOf('! '),desc.lastIndexOf('? '));if(stop>30){desc=desc.slice(0,stop+1);warnings.push('Unfinished trailing source sentence removed.');}}
 desc=desc.replace(/\bwithg\b/g,'with');
 const generic=/Bring authentic natural elegance|this faux botanical arrangement|Product Highlights:/i.test(desc);
 if(generic){desc=title+'.';warnings.push('Generic template description replaced; check product details against system data.');}
 if(/\b(?:ri|fe|th|wit|an)\s*$/i.test(desc)){desc=desc.replace(/[^.!?]*$/,'').trim()||title+'.';warnings.push('Incomplete source sentence removed.');}
 const details=[];if(facts.Color)details.push('Color: '+clean(facts.Color)+'.');
 let material=clean(facts.Materials);if(['0','n/a','na','null'].includes(material.toLowerCase()))material='';
 if(generic&&!source&&material){warnings.push('Template material needs manufacturer confirmation.');material='';}
 row.Materials=material.split(/[,;/]/).map(v=>v.replace(/[^\p{L}\p{Nd}\p{Zs}]/gu,' ').trim()).filter(Boolean).slice(0,13).join(', ');
 if(row.Materials)details.push('Materials: '+row.Materials+'.');
 row.Description=[desc,...details].filter(Boolean).join('\n\n');
 for(const k of ['Weight','Length','Width','Height'])row[k]=original[k]||facts[k];
 if(['Length','Width','Height'].every(k=>Number(row[k])===1)&&source&&['Length','Width','Height'].some(k=>Number(facts[k])<=0))issues.push('Shipment dimensions are placeholder 1 x 1 x 1; actual packed measurements are required.');
 if(source&&Number(facts.Quantity)===0&&Number(original.Quantity)>0)issues.push('Stock conflict: source master has zero quantity; uploaded file has stock. Verify availability.');
 row['Weight Unit']=facts['Weight Unit']||settings.weightUnit||'';row['Dimensions Unit']=facts['Dimensions Unit']||settings.dimensionsUnit||'';
 row.Quantity=original.Quantity||facts.Quantity;const qty=Number(row.Quantity);if(qty>999){row.Quantity='999';changes.push('Quantity limited to Etsy maximum 999; original stock '+qty+'.');}
 let price=money(original.Price||facts.Price);
 if(!Number.isFinite(price)&&settings.markup!==''&&settings.markup!==undefined){const cost=money(lookup(source||input,['Total Buy Price','Cost','Buy Price']));if(Number.isFinite(cost)&&Number(settings.markup)>=0){price=Math.ceil(cost*(1+Number(settings.markup)/100)*100)/100;changes.push('Selling price calculated from cost with '+settings.markup+'% markup.');}}
 if(Number.isFinite(price)&&price>0)row.Price=price.toFixed(2);else{row.Price='';issues.push('Missing selling price. Supply Price or choose an explicit cost markup.');}
 const map=money(lookup(source||input,['MAP']));if(map>price&&price>0)issues.push('Selling price is below supplied MAP '+map+'.');
 const made=original['Who Made'].toLowerCase();row['Who Made']=({'another company or person':'someone_else','another company':'someone_else','someone_else':'someone_else','i did':'i_did','i_did':'i_did','a member of my shop':'collective','collective':'collective'})[made]||'';
 row['Is Supply']=original['Is Supply'].toLowerCase();const what=lookup(input,['What is it?']).toLowerCase();if(!row['Is Supply']&&what)row['Is Supply']=what.includes('supply')||what.includes('tool')?'true':'false';
 row['When Made']=(original['When Made']||settings.whenMade||'').replace(/\s*-\s*/g,'_').replace(/\s+/g,'_').toLowerCase();
 if(kind){row['Who Made']=row['Who Made']||'someone_else';row['Is Supply']='true';row.Eligible='yes';
  const cat=taxonomy.find(t=>key(t.name)===key(rulePaths[kind]));if(cat)row['Taxonomy ID']=String(cat.id);
  changes.push('Classified as a '+(kind==='ribbon'?'ribbon':kind==='dried'?'dried floral':'floral')+' craft component from the product title.');
 }else{
  row.Eligible='';issues.push('Confirm Etsy eligibility and who made this item. Imported for review.');
 }
 if(!row['Taxonomy ID']){const cat=taxonomy.find(t=>key(t.name)===key(original.Category));if(cat)row['Taxonomy ID']=String(cat.id);else issues.push('Choose an Etsy category.');}
 const tagBase=(kind==='ribbon'?['craft ribbon','ribbon supplies','sewing supplies','gift wrapping','bow making']:kind==='dried'?['dried flowers','floral supplies','floral arranging','dried stems']:kind?['floral supplies','floral arranging','craft supplies','wreath supplies']:[]);
 const words=title.toLowerCase().replace(/[^\p{L}\p{Nd}\s-]/gu,' ').split(/\s+/).filter(w=>w.length>2&&!/^(inches|pack|set|the|and|for|with|vickerman)$/.test(w));
 const pairTags=words.slice(0,10).slice(0,-1).map((w,i)=>w+' '+words[i+1]);
 row.Tags=[...new Set([...original.Tags.split(/[,|]/),...pairTags,...tagBase].map(t=>t.replace(/[^\p{L}\p{Nd}\s\-'™©®]/gu,'').replace(/\s+/g,' ').trim()).filter(t=>t&&t.length<=20))].slice(0,13).join(', ');
 if(source&&kind)row.Tags=[...new Set([...pairTags,...tagBase].filter(t=>t.length<=20))].slice(0,13).join(', ');
 if(!row.Materials)warnings.push('Material omitted because it is missing or unverified.');
 for(let i=2;i<=10;i++)row['Photo '+i]=lookup(source||input,['Photo '+i]);
 for(const k of ['Variation 1','Variation 2'])row[k]=lookup(input,[k]);
 for(const k of ['Title','Description','Tags','Materials','Price','Quantity','Who Made','Is Supply','Taxonomy ID'])if(String(row[k]??'')!==String(original[k]??''))changes.push(k+' corrected');
 return {row,original:input,source:source||null,changes:[...new Set(changes)],issues:[...new Set(issues)],warnings:[...new Set(warnings)],images:[],approved:false};
}
function prepare(rows,sourceRows,selection,settings,taxonomy,existing){
 const sourceMap=new Map(),sourceDuplicate=new Set();for(const r of sourceRows||[]){const k=skuKey(canonical(r).SKU);if(sourceMap.has(k))sourceDuplicate.add(k);else sourceMap.set(k,r);}
 const wanted=selection?.length?new Set(selection.map(skuKey)):null,seen=new Set(),items=[],duplicates=[];
 for(const raw of rows){const sku=canonical(raw).SKU,k=skuKey(sku);if(wanted&&!wanted.has(k))continue;
  if(k&&(seen.has(k)||existing.has(k))){duplicates.push({sku,reason:seen.has(k)?'Repeated in uploaded file':'Already listed on Etsy or recorded in upload history'});continue;}if(k)seen.add(k);
  const item=correct(raw,sourceMap.get(k),settings,taxonomy);if(!k)item.issues.push('Missing SKU.');if(sourceDuplicate.has(k))item.issues.push('Duplicate SKU in system master; reconcile conflicting rows.');items.push(item);
 }
 if(wanted)for(const k of wanted)if(!seen.has(k)&&!duplicates.some(d=>skuKey(d.sku)===k))items.push({row:{SKU:k},original:{},source:null,changes:[],warnings:[],issues:['Requested SKU not found in the uploaded master sheet.'],images:[],approved:false});
 return {items,duplicates};
}
module.exports={objects,csvObjects,canonical,prepare,correct,skuKey,clean};

const {canonical,clean}=require('./import-core');
const craft=require('./craft-normalize');
const norm=s=>String(s??'').trim().toLowerCase();
const bool=s=>['yes','true','1'].includes(norm(s))?'true':['no','false','0'].includes(norm(s))?'false':'';
function normalise(raw,taxonomy,source){
 const c=canonical(raw),issues=[],changes=[];
 if(bool(raw.Eligible)==='false')issues.push('This row is marked ineligible. Review its Etsy eligibility before importing.');
 const path=raw.Taxonomy||raw['Category Path']||c.Category;
 const byId=taxonomy.find(t=>t.id===Number(c['Taxonomy ID']));
 const byPath=taxonomy.find(t=>norm(t.name)===norm(path));
 const category=byId||byPath;
 if(byId&&byPath&&byId.id!==byPath.id)issues.push('Taxonomy ID and category path disagree.');
 const basis=norm(raw['Eligibility Basis']).replace(/[ -]+/g,'_');
 if(!basis&&!issues.length&&!['digital','download'].includes(norm(c['Product type']))&&(!category||category.name.startsWith('Craft Supplies & Tools'))){
  const inferred=craft.normalise({...raw,'Taxonomy ID':category?.id||c['Taxonomy ID']},taxonomy,source);
  if(inferred.row.Eligible==='yes')return {...inferred,row:{...inferred.row,'Product type':'physical','Eligibility Basis':'craft_supply'}};
 }
 const makers={'another company or person':'someone_else','another company':'someone_else','someone_else':'someone_else','i did':'i_did','i_did':'i_did','a member of my shop':'collective','collective':'collective'};
 if(c['Product type']&&!['physical','digital','download'].includes(norm(c['Product type'])))issues.push('Product type must be physical or download.');
 const row={...raw,...c,Title:clean(c.Title),Description:String(c.Description||'').replace(/<[^>]*>/g,' ').trim(),Eligible:bool(raw.Eligible)==='true'?'yes':'','Taxonomy ID':String(category?.id||c['Taxonomy ID']||''),'Who Made':makers[norm(c['Who Made'])]||'','Is Supply':bool(c['Is Supply']),'When Made':norm(c['When Made']).replace(/\s*-\s*/g,'_').replace(/\s+/g,'_'),'Weight Unit':norm(c['Weight Unit']),'Dimensions Unit':norm(c['Dimensions Unit']),'Product type':['digital','download'].includes(norm(c['Product type']))?'download':'physical','Eligibility Basis':basis};
 if(!row['Is Supply']&&/finished/i.test(raw['What is it?']||''))row['Is Supply']='false';
 if(!row['Is Supply']&&/supply|tool/i.test(raw['What is it?']||''))row['Is Supply']='true';
 if(category&&!c['Taxonomy ID'])changes.push('Matched category path to Etsy taxonomy ID.');
 let effective=basis;
 if(!effective&&category?.name.startsWith('Craft Supplies & Tools')&&row['Is Supply']==='true')effective='craft_supply';
 if(!effective&&['i_did','collective'].includes(row['Who Made']))effective=row['Product type']==='download'?'designed_by_seller':'made_by_seller';
 if(!effective)issues.push('Enter Eligibility Basis: made_by_seller, designed_by_seller, craft_supply, party_supply, vintage, nature, or curated_gift_set.');
 else if(!['made_by_seller','designed_by_seller','craft_supply','party_supply','vintage','nature','curated_gift_set'].includes(effective))issues.push('Unknown Eligibility Basis.');
 if(['craft_supply','party_supply'].includes(effective)){
  row['Is Supply']='true';if(!row['Who Made'])row['Who Made']='someone_else';
  if(effective==='craft_supply'&&!category?.name.startsWith('Craft Supplies & Tools'))issues.push('Choose a craft-supply category for a craft component.');
 }else if(effective){row['Is Supply']='false';}
 if(effective==='made_by_seller'&&!['i_did','collective'].includes(row['Who Made']))issues.push('Made-by-seller items require the seller or shop member as maker.');
 if(effective==='designed_by_seller'&&row['Product type']==='physical'&&row['Who Made']==='someone_else'&&!raw['Production Partner IDs'])issues.push('Supply Etsy Production Partner IDs for a partner-produced original design.');
 if(row['Product type']==='download'&&(!['made_by_seller','designed_by_seller'].includes(effective)||!['i_did','collective'].includes(row['Who Made'])))issues.push('Digital downloads must be original work made or designed by your shop.');
 if(effective==='vintage'){
  const year=Number(raw['Manufacture Year']);if(!Number.isInteger(year)||year<1||year>new Date().getFullYear()-20)issues.push('Vintage items require a Manufacture Year at least 20 years ago.');
  const date=row['When Made'];if(['made_to_order','2020_2026','2010_2019','2007_2009'].includes(date))issues.push('When Made conflicts with vintage age.');
 }
 if(['nature','curated_gift_set'].includes(effective)&&!String(raw['Eligibility Details']||'').trim())issues.push('Describe how you personally found/cultivated the natural item or curated the themed gift set in Eligibility Details.');
 if(row.Eligible!=='yes'&&effective==='craft_supply')row.Eligible='yes';
 if(row.Eligible!=='yes')issues.push('Set Eligible to YES after confirming this product meets Etsy creativity and prohibited-item rules.');
 row['Eligibility Basis']=effective;
 changes.push('Normalised product type, maker, supply and date fields.');
 return {row,issues,changes};
}
module.exports={normalise};

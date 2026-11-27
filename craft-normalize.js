// Normalise marketplace fields only after identifying a craft supply.
const {canonical,correct}=require('./import-core');
const norm=s=>String(s??'').trim().toLowerCase();
function normalise(raw,taxonomy,source){
 const c=canonical(raw);
 const category=taxonomy.find(t=>t.id===Number(c['Taxonomy ID']));
 const explicitSupply=['true','yes','1'].includes(norm(c['Is Supply']))||/supply|tool/i.test(raw['What is it?']||'');
 const craftCategory=category?.name.startsWith('Craft Supplies & Tools >');
 const knownMaker={'another company or person':'someone_else','another company':'someone_else','someone_else':'someone_else','i did':'i_did','i_did':'i_did','a member of my shop':'collective','collective':'collective'};
 if(explicitSupply&&craftCategory){
  const row={...raw,...c,Eligible:'yes','Is Supply':'true','Who Made':knownMaker[norm(c['Who Made'])]||'someone_else','When Made':norm(c['When Made']).replace(/\s*-\s*/g,'_'),'Weight Unit':norm(c['Weight Unit']),'Dimensions Unit':norm(c['Dimensions Unit'])};
  return {row,issues:[],changes:['Recognised a craft supply from its supply field and craft category.','Normalised maker and supply values.']};
 }
 const item=correct(raw,source,{weightUnit:c['Weight Unit'],dimensionsUnit:c['Dimensions Unit'],whenMade:c['When Made']},taxonomy);
 if(!item.row.Eligible){item.issues=['Craft-supply classification needs review. Select the correct craft category and set Is Supply to TRUE if this is a craft component.',...item.issues.filter(x=>!x.includes('Confirm Etsy eligibility'))];}
 return item;
}
module.exports={normalise};

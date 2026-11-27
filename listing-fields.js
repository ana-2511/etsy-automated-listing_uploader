function fields(r,item,p){
 const result={title:r.Title,description:r.Description,quantity:item.quantity,price:item.price,taxonomy_id:item.taxonomy_id,who_made:r['Who Made'],when_made:r['When Made'],is_supply:r['Is Supply']==='true',type:r['Product type']||'physical',should_auto_renew:false};
 if(result.type==='physical')Object.assign(result,{shipping_profile_id:p.shipping,readiness_state_id:p.processing,return_policy_id:p.returns,item_weight:Number(r.Weight),item_weight_unit:r['Weight Unit'],item_length:Number(r.Length),item_width:Number(r.Width),item_height:Number(r.Height),item_dimensions_unit:r['Dimensions Unit']});
 return result;
}
module.exports={fields};

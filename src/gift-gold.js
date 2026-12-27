const same=(a,b)=>String(a)===String(b);
const finite=(n)=>Number.isFinite(Number(n));
const dateOk=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;

// Only the unsold remainder of a purchase can be reclassified. A purchase
// that belonged to the user before a later gift requires a dated transfer,
// not a retrospective classification.
export function giftedPurchaseCandidates(txns){
 const groups=new Map(),out=[];
 for(const t of txns.filter(t=>t.assetType==='Gold')){
  if(!groups.has(t.assetName))groups.set(t.assetName,[]);
  groups.get(t.assetName).push(t);
 }
 for(const rows of groups.values()){
  const queue=[];
  for(const t of [...rows].sort((a,b)=>a.date.localeCompare(b.date))){
   const q=Math.abs(Number(t.qty)||0);
   if(t.action==='Buy'&&q>0)queue.push({txn:t,remaining:q});
   if(t.action==='Sell'){let left=q;for(const l of queue){const used=Math.min(l.remaining,left);l.remaining-=used;left-=used;if(left<=1e-8)break;}}
  }
  for(const l of queue)if(l.remaining>1e-8&&Math.abs(l.remaining-Math.abs(Number(l.txn.qty)))<1e-8)out.push(l.txn);
 }
 return out.sort((a,b)=>b.date.localeCompare(a.date));
}
export function validateGiftGold(g){
 if(!g.id||!String(g.name||'').trim()||!dateOk(g.purchaseDate)||!dateOk(g.giftDate)||g.giftDate<g.purchaseDate)throw Error('راجع اسم القطعة وتواريخ الشراء والإهداء');
 if(!finite(g.grams)||Number(g.grams)<=0||!finite(g.karat)||Number(g.karat)<=0||Number(g.karat)>24)throw Error('الوزن والعيار غير صالحين');
 if(g.costSAR!=null&&(!finite(g.costSAR)||Number(g.costSAR)<0))throw Error('تكلفة غير صالحة');
 return {...g,name:String(g.name).trim().slice(0,160),grams:Number(g.grams),karat:Number(g.karat),costSAR:g.costSAR==null?null:Number(g.costSAR),notes:String(g.notes||'').slice(0,1000)};
}
export function moveGiftPurchase(d,id,input){
 const t=giftedPurchaseCandidates(d.txns).find(t=>same(t.id,id));
 if(!t)throw Error('الدفعة غير متاحة بالكامل أو تم بيع جزء منها');
 if(d.giftedGold.some(g=>same(g.sourcePurchase?.id,id)))throw Error('الدفعة مفصولة بالفعل');
 const cash=d.txns.find(x=>same(x.id,t.linkedTxnId)&&x.assetType==='Cash'&&x.action==='Withdrawal'&&same(x.linkedTxnId,t.id));
 if(t.linkedTxnId&&!cash)throw Error('راجع رابط الحركة النقدية قبل الفصل');
 const gift=validateGiftGold({...input,id:String(input.id),purchaseDate:t.date,grams:Math.abs(Number(t.qty)),costSAR:Math.abs(Number(t.totalCostSAR)),sourceIndex:d.txns.indexOf(t),sourcePurchase:structuredClone(t),sourceCash:cash?structuredClone(cash):null});
 // Retain the real cash withdrawal once. Never create sale proceeds.
 if(cash)cash.linkedTxnId=null;
 d.txns=d.txns.filter(x=>!same(x.id,id));
 d.giftedGold.push(gift);
 return gift;
}
export function giftMetalValue(g,ounceUSD,usdSAR){
 if(ounceUSD==null||!finite(ounceUSD)||Number(ounceUSD)<=0||!finite(usdSAR)||Number(usdSAR)<=0)return null;
 return Number(ounceUSD)*Number(usdSAR)/31.1034768*Number(g.grams)*Number(g.karat)/24;
}

export function restoreGiftPurchase(d,id){
 const g=d.giftedGold.find(x=>same(x.id,id)&&x.sourcePurchase);
 if(!g)throw Error('الدفعة غير موجودة');
 const t=structuredClone(g.sourcePurchase);
 if(d.txns.some(x=>same(x.id,t.id)))throw Error('الدفعة موجودة في المحفظة');
 const cash=g.sourceCash&&d.txns.find(x=>same(x.id,g.sourceCash.id));
 // Reattach only the untouched original withdrawal, never create or change
 // actual cash amounts when correcting categorization.
 if(cash&&JSON.stringify({...cash,linkedTxnId:g.sourceCash.linkedTxnId})===JSON.stringify(g.sourceCash)&&cash.linkedTxnId==null)cash.linkedTxnId=t.id;
 else t.linkedTxnId=null;
 d.txns.splice(Math.max(0,Math.min(d.txns.length,g.sourceIndex??d.txns.length)),0,t);
 d.giftedGold=d.giftedGold.filter(x=>!same(x.id,id));
}

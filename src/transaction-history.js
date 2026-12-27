export const actionLabel=t=>t.incomeType==='Dividend'?'توزيعات':({Buy:'شراء',Sell:'بيع',Deposit:'إيداع',Withdrawal:'سحب'})[t.action]||t.action;
export function filterTransactions(rows,filters={}){
 const q=String(filters.q||'').trim().toLowerCase();
 return rows.filter(t=>{
  const action=t.incomeType==='Dividend'?'Dividend':t.action;
  return (!filters.type||filters.type===t.assetType)&&(!filters.action||filters.action===action)&&
   (!filters.asset||filters.asset===t.assetName)&&(!filters.from||t.date>=filters.from)&&(!filters.to||t.date<=filters.to)&&
   (!q||[t.assetName,t.date,t.remarks,t.currency,t.assetType,t.action,actionLabel(t),t.sourceAssetName,String(t.id)].some(v=>String(v??'').toLowerCase().includes(q)));
 }).sort((a,b)=>(filters.sort==='oldest'?1:-1)*(a.date.localeCompare(b.date)||String(a.id).localeCompare(String(b.id),undefined,{numeric:true})));
}

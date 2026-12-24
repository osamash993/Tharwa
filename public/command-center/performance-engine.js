/* Pure, read-only performance calculations. SAR is the accounting currency.
   Transactions use the same FIFO order and booked SAR amounts as the existing engine. */
const day=86400000, dateNum=d=>Date.parse(d+'T00:00:00Z'), iso=t=>new Date(t).toISOString().slice(0,10);
const valid=n=>Number.isFinite(n), amount=n=>Number(n), total=(a,f)=>a.reduce((s,x)=>s+f(x),0);
const nullable=(a,f)=>a.every(x=>f(x)!=null&&valid(f(x)))?total(a,f):null;
export const previousDay=d=>iso(dateNum(d)-day);
export function periodFor(year,today,first){
 const start=year==='all'?first:year+'-01-01',end=year==='all'||year===today.slice(0,4)?today:year+'-12-31';
 return {start,end};
}
export function normalizePerformance(snapshot){
 const names=new Map();
 for(const row of snapshot.TXNS||[]){
  const [date,name,action,qty,,,,,meta]=row, a=snapshot.AS?.[name];
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(dateNum(date))||!a||!['Stock','Gold'].includes(a.t)||!['Buy','Sell'].includes(action))continue;
  if(!names.has(name))names.set(name,{...a,name,kind:a.t==='Gold'?'gold':snapshot.XRAY_DATA?.[name]?.kind==='etf'?'etf':'stock',tx:[],div:[]});
  names.get(name).tx.push({id:meta?.id,date,action,qty:Math.abs(amount(qty)),sar:Math.abs(amount(meta?.totalCostSAR))});
 }
 for(const t of snapshot.dividends||[]){const a=[...names.values()].find(x=>String(x.id)===String(t.sourceAssetId))||names.get(t.sourceAssetName);if(a)a.div.push({date:t.date,sar:Math.abs(amount(t.totalCostSAR))});}
 return [...names.values()].filter(a=>a.tx.length);
}
export function marketSymbols(assets){
 const currencies=new Set(assets.filter(a=>a.kind!=='gold').map(a=>a.cur==='GBp'||a.cur==='GBX'?'GBP':a.cur));
 return [...new Set([...assets.map(a=>a.yh).filter(Boolean),...[...currencies].filter(c=>c&&c!=='SAR'&&c!=='USD'&&/^[A-Z]{3}$/.test(c)).map(c=>c==='HKD'?'HKDUSD=X':c+'SAR=X')])];
}
function lookup(h,d){
 if(!h?.ok||!Array.isArray(h.points))return null;
 const pts=h.points;let l=0,r=pts.length-1,j=-1;
 while(l<=r){const m=(l+r)>>1;if(pts[m].d<=d){j=m;l=m+1}else r=m-1}
 const p=pts[j];return p&&valid(p.p)&&p.p>0&&dateNum(d)-dateNum(p.d)<=8*day?p:null;
}
export function unitQuote(asset,d,histories){
 const hist=histories[asset.yh],p=lookup(hist,d);
 if(!p)return null;
 // Yahoo closes are split-adjusted. Do not blend them with raw transaction quantities
 // when the ledger spans a reported split. Require confirmation of the ledger's share units.
 if(asset.kind!=='gold'&&(hist.splits||[]).some(s=>asset.tx.some(t=>t.date<s.d)))return null;
 if(asset.kind==='gold'){
  // same modeled 21K resale rate used by Tharwa's existing gold valuation
  if(hist.currency!=='USD')return null;
  const value=(p.p*.997*.02055-5)/.188;return value>0?{value,date:p.d,estimated:true}:null;
 }
 const raw=hist.currency,cur=raw==='GBp'||raw==='GBX'?'GBP':raw;
 if(!cur)return null;
 const fxSymbol=cur==='SAR'||cur==='USD'?null:cur==='HKD'?'HKDUSD=X':cur+'SAR=X',fx=fxSymbol?lookup(histories[fxSymbol],d):null;
 const rate=cur==='SAR'?1:cur==='USD'?3.75:cur==='HKD'?(fx?.p??NaN)*3.75:fx?.p;
 if(!valid(rate)||rate<=0)return null;
 return {value:p.p*rate/(raw==='GBp'||raw==='GBX'?100:1),date:p.d,estimated:false,fxSymbol,fxDate:fx?.d??null};
}
function replay(asset,cut){
 const lots=[],ordered=asset.tx.filter(t=>t.date<=cut).sort((a,b)=>a.date.localeCompare(b.date));let error=false;
 for(const t of ordered){
  if(!valid(t.qty)||t.qty<=0||!valid(t.sar)){error=true;continue}
  if(t.action==='Buy')lots.push({id:t.id,date:t.date,qty:t.qty,remaining:t.qty,cost:t.sar,disposals:[]});
  else{
   let left=t.qty;
   for(const l of lots){const q=Math.min(l.remaining,left);if(q>1e-10){l.remaining-=q;l.disposals.push({date:t.date,qty:q,proceeds:t.sar*q/t.qty});left-=q}if(left<=1e-8)break;}
   if(left>1e-8)error=true;
  }
 }
 return {lots,error};
}
function quantitiesAt(l,date){return l.date>date?0:Math.max(0,l.qty-total(l.disposals.filter(s=>s.date<=date),s=>s.qty));}
function closingValue(q,quote){return q<1e-8?0:quote?quote.value*q:null}
export function assetReport(asset,period,histories,{currentQuote=null}={}){
 const {start,end}=period,pre=previousDay(start),{lots,error}=replay(asset,end);
 const openingQuote=unitQuote(asset,pre,histories),endQuote=currentQuote||unitQuote(asset,end,histories);
 const periodLots=[],lifetimeLots=[];
 for(const l of lots){
  const q0=quantitiesAt(l,pre),q1=l.remaining,newLot=l.date>=start,disposed=l.disposals.filter(s=>s.date>=start&&s.date<=end);
  const endValue=closingValue(q1,endQuote),allProceeds=total(l.disposals,s=>s.proceeds),lifetimePnl=endValue==null?null:endValue+allProceeds-l.cost;
  lifetimeLots.push({...l,openingQty:0,periodQty:l.qty,disposedQty:l.qty-q1,base:l.cost,endValue,proceeds:allProceeds,pnl:lifetimePnl,returnPct:lifetimePnl==null||l.cost<=0?null:lifetimePnl/l.cost*100});
  if(!newLot&&q0<1e-8)continue;
  const base=newLot?l.cost:closingValue(q0,openingQuote),proceeds=total(disposed,s=>s.proceeds),pnl=base==null||endValue==null?null:endValue+proceeds-base;
  periodLots.push({...l,openingQty:q0,periodQty:newLot?l.qty:q0,disposedQty:total(disposed,s=>s.qty),base,endValue,proceeds,pnl,returnPct:pnl==null||base<=0?null:pnl/base*100});
 }
 const opening=closingValue(total(lots,l=>quantitiesAt(l,pre)),openingQuote),ending=closingValue(total(lots,l=>l.remaining),endQuote);
 const tx=asset.tx.filter(t=>t.date>=start&&t.date<=end),buy=total(tx.filter(t=>t.action==='Buy'),t=>t.sar),sell=total(tx.filter(t=>t.action==='Sell'),t=>t.sar);
 const div=total(asset.div.filter(t=>t.date>=start&&t.date<=end),t=>t.sar),lifeDiv=total(asset.div.filter(t=>t.date<=end),t=>t.sar);
 const lifeCost=total(lots,l=>l.cost),lifeSell=total(lots,l=>total(l.disposals,s=>s.proceeds)),lifePnl=ending==null||error?null:ending+lifeSell+lifeDiv-lifeCost;
 const pnl=opening==null||ending==null||error?null:ending-opening-buy+sell+div;
 const validFlows=asset.tx.every(t=>valid(t.qty)&&valid(t.sar))&&asset.div.every(t=>valid(t.sar));
 return {asset,period,opening:error?null:opening,ending:error?null:ending,buy,sell,div,pnl,lifeCost,lifePnl,lifeReturn:lifePnl!=null&&lifeCost>0?lifePnl/lifeCost*100:null,lifeDiv,periodLots,lifetimeLots,endQuote,openingQuote,error:error||!validFlows};
}
export function xirr(flows){
 const f=flows.filter(v=>valid(v.sar)&&Math.abs(v.sar)>1e-10).sort((a,b)=>a.date.localeCompare(b.date));
 if(f.length<2||!f.some(x=>x.sar>0)||!f.some(x=>x.sar<0)||f[0].date===f.at(-1).date)return null;
 const base=dateNum(f[0].date),npv=r=>total(f,x=>x.sar/Math.pow(1+r,(dateNum(x.date)-base)/(365*day)));
 // detect sign changes across logarithmically spaced rate candidates; multiple roots are not reported.
 const bounds=[-.999999,-.99,-.95,-.8,-.5,-.25,0,.25,.5,1,2,5,10,50,100,1000];
 const roots=[];for(let i=1;i<bounds.length;i++){
  let lo=bounds[i-1],hi=bounds[i],a=npv(lo),b=npv(hi);if(!valid(a)||!valid(b))continue;
  if(Math.abs(a)<1e-7)roots.push(lo);else if(a*b<0){for(let j=0;j<100;j++){const m=(lo+hi)/2,c=npv(m);if(a*c<=0)hi=m;else{lo=m;a=c}}roots.push((lo+hi)/2);}
 }
 if(Math.abs(npv(bounds.at(-1)))<1e-7)roots.push(bounds.at(-1));
 return roots.length===1?roots[0]*100:null;
}
export function performanceReport(assets,period,histories,currentQuotes={}){
 const {start,end}=period,pre=previousDay(start),rows=assets.filter(a=>a.tx.some(t=>t.date<=end)).map(a=>assetReport(a,period,histories,{currentQuote:currentQuotes[a.name]}));
 const applicable=rows.filter(r=>r.opening!==0||r.buy||r.sell||r.div||r.ending!==0||r.error);
 const opening=nullable(applicable,r=>r.opening),ending=nullable(applicable,r=>r.ending),buy=total(applicable,r=>r.buy),sell=total(applicable,r=>r.sell),div=total(applicable,r=>r.div),pnl=nullable(applicable,r=>r.pnl);
 const flows=[...(opening==null?[]:[{date:pre,sar:-opening}]),...(ending==null?[]:[{date:end,sar:ending}])];
 for(const r of applicable){for(const t of r.asset.tx.filter(t=>t.date>=start&&t.date<=end))flows.push({date:t.date,sar:t.action==='Buy'?-t.sar:t.sar});for(const t of r.asset.div.filter(t=>t.date>=start&&t.date<=end))flows.push(t);}
 const investorReturn=opening==null||ending==null||applicable.some(r=>r.error)?null:xirr(flows);
 const timeline=calculateTwr(applicable.map(r=>r.asset),period,histories,currentQuotes);
 return {rows:applicable,opening,ending,buy,sell,div,pnl,investorReturn,twr:timeline?.twr??null,series:timeline?.series||[],firstFunded:timeline?.firstFunded??null,coverage:applicable.filter(r=>r.pnl!=null).length,count:applicable.length};
}
// A carried price can support an indicative value, but it cannot establish
// a final annual comparison. Weekends are known; an unverified exchange holiday
// deliberately remains provisional rather than being silently treated as final.
export function expectedYearEndSession(symbol,end){
 let d=end,weekend=/\.SR$/i.test(symbol)?[5,6]:[0,6];
 while(weekend.includes(new Date(dateNum(d)).getUTCDay()))d=previousDay(d);
 return d;
}
export function yearEndStatus(report,period,histories){
 const issues=[];
 const check=(r,q,cut,side)=>{
  const expected=expectedYearEndSession(r.asset.yh||'',cut);
  // A current-day daily bar can still be intraday. Require history fetched after
  // the UTC date closed, even if Riyadh has already moved to the next year.
  const complete=(symbol,date,want)=>date===want&&Number(histories[symbol]?.at)>=dateNum(want)+day;
  if(!q||q.live||!complete(r.asset.yh,q.date,expected))
   issues.push({asset:r.asset.name,side,symbol:r.asset.yh,expected,actual:q?.date??null});
  if(q?.fxSymbol){
   const fxExpected=expectedYearEndSession(q.fxSymbol,cut);
   if(!complete(q.fxSymbol,q.fxDate,fxExpected))issues.push({asset:r.asset.name,side,symbol:q.fxSymbol,expected:fxExpected,actual:q.fxDate??null});
  }
 };
 for(const r of report.rows){
  if(r.opening!==0)check(r,r.openingQuote,previousDay(period.start),'opening');
  if(r.ending!==0)check(r,r.endQuote,period.end,'closing');
 }
 return {final:report.count>0&&report.coverage===report.count&&report.twr!=null&&!issues.length,issues};
}
export function calculateTwr(assets,{start,end},histories,currentQuotes={}){
 if(!assets.length||dateNum(end)<dateNum(start)||dateNum(end)-dateNum(start)>366*12*day)return null;
 const by=assets.map(asset=>({asset,q:total(asset.tx.filter(t=>t.date<start),t=>(t.action==='Buy'?1:-1)*t.qty),tx:new Map(),dv:new Map()}));
 for(const b of by){for(const t of b.asset.tx.filter(t=>t.date>=start&&t.date<=end)){const f=b.tx.get(t.date)||[];f.push(t);b.tx.set(t.date,f)}for(const t of b.asset.div.filter(t=>t.date>=start&&t.date<=end))b.dv.set(t.date,(b.dv.get(t.date)||0)+t.sar)}
 const valAt=d=>nullable(by,b=>closingValue(Math.max(0,b.q),d===end&&currentQuotes[b.asset.name]?currentQuotes[b.asset.name]:unitQuote(b.asset,d,histories)));
 let prev=valAt(previousDay(start)),growth=1,firstFunded=prev>0?start:null,series=[];if(prev==null||by.some(b=>b.q< -1e-8))return null;
 for(let time=dateNum(start);time<=dateNum(end);time+=day){
  const d=iso(time);let purchases=0,proceeds=0,div=0;
  for(const b of by){for(const t of b.tx.get(d)||[]){if(!valid(t.qty)||!valid(t.sar))return null;if(t.action==='Buy'){purchases+=t.sar;b.q+=t.qty}else{proceeds+=t.sar;b.q-=t.qty}}div+=b.dv.get(d)||0;if(b.q< -1e-8)return null;}
  const v=valAt(d);if(v==null)return null;
  // Daily convention: purchases funded at start of day, sale proceeds and received dividends withdrawn at close.
  const denom=prev+purchases;
  if(denom>0){if(!firstFunded)firstFunded=d;growth*=(v+proceeds+div)/denom;}else if(v+proceeds+div>1e-8)return null;
  if(!valid(growth))return null;
  if(firstFunded)series.push({d,r:(growth-1)*100});
  prev=v;
 }
 return firstFunded?{twr:(growth-1)*100,series,firstFunded}:null;
}

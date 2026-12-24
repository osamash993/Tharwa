import {parseChinaMobileDividends,parseIssuerDividends,normalizeYahooDividends,projectDistributions,issuerPageURL} from './dividend-sources.js';
import {parseNewsRSS,searchNewsRows,mergeNewsBatches} from './news-policy.js';
import {fetchRemote,getPrices} from './remote.js';
import {getOfficialEconomics} from './economic-calendar.js';
const cache=new Map();
async function cached(key,ttl,fn){const hit=cache.get(key);if(hit&&Date.now()-hit.at<ttl)return hit.value;const value=await fn();if(cache.size>250)cache.delete(cache.keys().next().value);cache.set(key,{value,at:Date.now()});return value;}
function symbol(s){if(typeof s!=='string'||!/^[A-Za-z0-9.^=\-]{1,30}$/.test(s))throw Error('Invalid symbol');return s;}
async function json(url){const r=await fetchRemote(url);if(r.getResponseCode()!==200)throw Error('Source unavailable');return JSON.parse(r.getContentText());}
export async function getHistory(s){s=symbol(s);return cached('history:'+s,43200000,async()=>{const r=await json('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(s)+'?interval=1d&range=1y');const d=r.chart?.result?.[0];if(!d)throw Error('No history');const points=(d.timestamp||[]).map((t,i)=>({d:new Date(t*1000).toISOString().slice(0,10),p:d.indicators.quote[0].close[i]})).filter(x=>Number.isFinite(x.p));return {ok:true,symbol:s,currency:d.meta.currency,points,source:'Yahoo Finance',at:Date.now()};});}
function list(value,max=30){if(!Array.isArray(value)||value.length>max)throw Error('Invalid list');return value.map(x=>({...x,symbol:symbol(x.symbol)}));}
export async function getCompanyQuotes(value){const l=list(value,40);return cached('quotes:'+JSON.stringify(l),900000,async()=>{const quotes=await getPrices(l.map(x=>x.symbol).join(','));return {ok:true,quotes:Object.fromEntries(l.filter(x=>!quotes[x.symbol]?.error).map(x=>[x.key,{...quotes[x.symbol],symbol:x.symbol}]))};});}
export async function getNews(value){const l=list(value,30).slice(0,24);return cached('news-v2:'+JSON.stringify(l),900000,async()=>{const batches=[];let successes=0;for(let i=0;i<l.length;i+=4)await Promise.all(l.slice(i,i+4).map(async item=>{try{let rows=[];try{const r=await fetchRemote('https://feeds.finance.yahoo.com/rss/2.0/headline?s='+encodeURIComponent(item.symbol)+'&region=US&lang=en-US');if(r.getResponseCode()!==200)throw Error();rows=parseNewsRSS(r.getContentText(),item);}catch{}if(!rows.length){const r=await json('https://query1.finance.yahoo.com/v1/finance/search?q='+encodeURIComponent(item.symbol)+'&quotesCount=0&newsCount=8');rows=searchNewsRows(r,item);}successes++;batches.push({item,rows:rows.slice(0,8)});}catch{}}));return {ok:successes>0||!l.length,items:mergeNewsBatches(batches),queried:l.length,available:successes,error:successes?null:'الأخبار غير متاحة من المصدر'};});}

export async function getCalendar(value,options={}){
 const l=list(value,60),key=typeof Deno!=='undefined'?Deno.env.get('FMP_API_KEY'):null;
 return cached('calendar:'+JSON.stringify([l,options]),86400000,async()=>{
  const from=new Date().toISOString().slice(0,10),to=new Date(Date.now()+180*86400000).toISOString().slice(0,10),items=[],unavailable=[];
  const official=await getOfficialEconomics(from,to);items.push(...official.items);
  if(key){
   try{const data=await json('https://financialmodelingprep.com/stable/earnings-calendar?from='+from+'&to='+to+'&apikey='+encodeURIComponent(key));if(!Array.isArray(data))throw Error();for(const e of data){const a=l.find(x=>x.symbol===e.symbol);if(a)items.push({c:'earn',d:e.date,t:'نتائج '+a.name,s:'FMP · موعد معلن قابل للتغيير',src:'FMP',asset:a.asset||a.name});}}catch{unavailable.push('تقويم الأرباح غير متاح باشتراك المصدر الحالي');}
   try{const data=await json('https://financialmodelingprep.com/stable/economic-calendar?from='+from+'&to='+to+'&apikey='+encodeURIComponent(key));if(!Array.isArray(data))throw Error();const countries=new Set((options.countries||[]).slice(0,100));for(const e of data)if(countries.has(e.country)&&/high/i.test(e.impact||'')&&/interest|rate|inflation|cpi/i.test(e.event||''))items.push({c:'macro',d:String(e.date).slice(0,10),t:e.event,s:e.country+' · FMP',src:'FMP'});}catch{unavailable.push('التقويم الاقتصادي غير متاح باشتراك المصدر الحالي');}
  }else unavailable.push('تقويم نتائج الشركات يحتاج مفتاح FMP على الخادم');
  const direct=l.filter(x=>!x.component).slice(0,12);let divSuccess=0;
  for(let i=0;i<direct.length;i+=4)await Promise.all(direct.slice(i,i+4).map(async a=>{try{const r=await json('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(a.symbol)+'?interval=1mo&range=2y&events=div');const dividends=Object.values(r.chart?.result?.[0]?.events?.dividends||{}).map(x=>x.date*1000).sort((a,b)=>a-b);divSuccess++;if(dividends.length<3)return;const intervals=dividends.slice(1).map((d,i)=>(d-dividends[i])/86400000).sort((a,b)=>a-b),gap=intervals[Math.floor(intervals.length/2)];if(gap<20||gap>380||intervals.some(x=>Math.abs(x-gap)>gap*.25))return;const next=dividends.at(-1)+gap*86400000;if(next<Date.now()||next>Date.now()+180*86400000)return;items.push({c:'div',d:new Date(next).toISOString().slice(0,10),t:'توزيع '+a.name+' — تقديري',s:'تقدير من انتظام التوزيعات السابقة؛ ليس إعلانًا مؤكدًا',src:'Yahoo',asset:a.name});}catch{}}));
  if(direct.length&&!divSuccess)unavailable.push('سجل التوزيعات غير متاح');
  if(options.msci){try{const rows=await cached('msci',30*86400000,async()=>{const r=await fetchRemote('https://www.msci.com/eqb/pressreleases/archive/ir_dates.csv');if(r.getResponseCode()!==200)throw Error();return r.getContentText();});let count=0;for(const row of rows.split(/\r?\n/)){const cells=row.match(/("[^"]*"|[^,]+)(,|$)/g)||[];const dates=cells.map(x=>x.replace(/,$/,'').replace(/^"|"$/g,'').trim()).filter(x=>/\d/.test(x)&&/[\/-]/.test(x)).map(x=>new Date(x)).filter(x=>Number.isFinite(+x));dates.forEach((d,i)=>{const date=d.toISOString().slice(0,10);if(date>=from&&date<=to){items.push({c:'idx',d:date,t:i?'سريان مراجعة MSCI':'إعلان مراجعة MSCI',s:'الجدول الرسمي لمراجعات المؤشرات',src:'MSCI'});count++;}});}if(!count)unavailable.push('لا مواعيد MSCI مقروءة في الفترة القادمة');}catch{unavailable.push('ملف مواعيد MSCI غير متاح من المصدر');}}
  const unique=[...new Map(items.map(e=>[e.d+'|'+e.t,e])).values()];return {ok:true,items:unique,unavailable,sources:official.status,at:Date.now()};
 });
}
export async function getMarketStatus(s){s=symbol(s);const d=await json('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(s)+'?interval=1d&range=1d');const m=d.chart?.result?.[0]?.meta,p=m?.currentTradingPeriod?.regular,now=Date.now()/1000;return {ok:!!p,open:p?now>=p.start&&now<=p.end:null,timestamp:m?.regularMarketTime};}

export async function getDividends(value,options={}){
 const l=list(value,60).map(a=>({symbol:a.symbol,issuerUrl:issuerPageURL(a.issuerUrl,a.symbol)}));
 const cacheKey='dividends-v2:'+JSON.stringify(l);if(options?.refresh===true)cache.delete(cacheKey);
 return cached(cacheKey,43200000,async()=>{
  const results=[];
  for(let i=0;i<l.length;i+=4)await Promise.all(l.slice(i,i+4).map(async a=>{
   let history=[],source='Yahoo Finance',url='https://finance.yahoo.com/quote/'+encodeURIComponent(a.symbol)+'/history/?filter=div';
   try{
    if(/^0*941\.HK$/i.test(a.symbol)){
     try{const u='https://www.chinamobileltd.com/en/ir/dividend.php',r=await fetchRemote(u);if(r.getResponseCode()===200){history=parseChinaMobileDividends(r.getContentText());if(history.length){source='China Mobile · Investor Relations';url=u;}}}catch{}
    }
    if(!history.length&&a.issuerUrl){try{const r=await fetchRemote(a.issuerUrl);if(r.getResponseCode()===200){history=parseIssuerDividends(r.getContentText());if(history.length){source='iShares / BlackRock';url=a.issuerUrl;}}}catch{}}
    if(!history.length){const r=await json('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(a.symbol)+'?interval=1mo&range=5y&events=div');const d=r.chart?.result?.[0];if(!d)throw Error();history=normalizeYahooDividends(d);}
    const projection=projectDistributions(history);
    results.push({symbol:a.symbol,ok:true,history:history.slice(-60),...projection,source,url,at:Date.now()});
   }catch{results.push({symbol:a.symbol,ok:false,history:[],upcoming:[],error:'تعذّر قراءة مصدر التوزيعات'});}
  }));
  return {ok:true,results,at:Date.now()};
 });
}

// The same authenticated quotation path, with a five-minute cache for the globe.
export async function getGlobeQuotes(value){const l=list(value,40);return cached('globe:'+JSON.stringify(l),300000,async()=>{const quotes=await getPrices(l.map(x=>x.symbol).join(','));return {ok:true,quotes:Object.fromEntries(l.filter(x=>!quotes[x.symbol]?.error).map(x=>[x.key,{...quotes[x.symbol],symbol:x.symbol}])),unavailable:l.filter(x=>quotes[x.symbol]?.error).map(x=>x.key),at:Date.now()};});}
export async function getMarketBriefing(){return cached('briefing-v1',900000,async()=>{
 const feeds=[{url:'https://www.federalreserve.gov/feeds/press_monetary.xml',source:'Federal Reserve',countryCodes:['US']},{url:'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC&region=US&lang=en-US',source:'Yahoo Finance'},{url:'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EHSI&region=US&lang=en-US',source:'Yahoo Finance',countryCodes:['CN','HK']},{url:'https://feeds.finance.yahoo.com/rss/2.0/headline?s=GC%3DF&region=US&lang=en-US',source:'Yahoo Finance'}];
 const items=[],unavailable=[];await Promise.all(feeds.map(async f=>{try{const r=await fetchRemote(f.url);if(r.getResponseCode()!==200)throw Error();const rows=parseNewsRSS(r.getContentText(),{name:'',symbol:''}).filter(n=>n.date&&Date.now()-Date.parse(n.date)<7*86400000&&/federal|fomc|fed\b|rates?|treasury|yields?|inflation|cpi|pce|payroll|employment|gdp|china|chinese|beijing|hong kong|oil|brent|opec|crude|tariff|sanction|war|gold|bullion|retail|pmi|ism\b/i.test(n.t));for(const n of rows)items.push({...n,source:f.source,scope:'macro',a:'اقتصاد وأسواق',related:[],countryCodes:f.countryCodes});}catch{unavailable.push(f.source);}}));return {ok:unavailable.length<feeds.length,items:[...new Map(items.map(n=>[n.url,n])).values()].sort((a,b)=>b.date.localeCompare(a.date)),unavailable};});}
// Performance history is separate from the existing one-year chart contract.
export async function getPerformanceHistory(s,options={}){
 s=symbol(s);
 // Explicit refresh revalidates the same cache entry, with a one-minute
 // minimum TTL to avoid repeated requests to the upstream provider.
 return cached('performance-history-v1:'+s,options?.refresh===true?60000:43200000,async()=>{
  const r=await json('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(s)+'?interval=1d&range=10y&events=splits');
  const d=r.chart?.result?.[0],closes=d?.indicators?.quote?.[0]?.close;
  if(!d||!Array.isArray(closes))throw Error('No historical closes');
  const points=(d.timestamp||[]).map((t,i)=>({d:new Date(t*1000).toISOString().slice(0,10),p:closes[i]})).filter(x=>Number.isFinite(x.p)&&x.p>0);
  const splits=Object.values(d.events?.splits||{}).filter(x=>Number.isFinite(x.date)).map(x=>({d:new Date(x.date*1000).toISOString().slice(0,10),ratio:x.splitRatio||null}));
  if(!points.length)throw Error('No historical closes');
  return {ok:true,symbol:s,currency:d.meta.currency,points,splits,source:'Yahoo Finance historical closes',at:Date.now(),range:'10y'};
 });
}

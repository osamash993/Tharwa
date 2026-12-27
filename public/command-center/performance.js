import {normalizePerformance,marketSymbols,periodFor,performanceReport,calculateTwr,yearEndStatus} from './performance-engine.js?v=45701b720ded';
// UI only: figures come from performance-engine.js. Shared helpers (S, fmtC, fmt, cell, esc, modalHead, openHolo,
// activeDialog, refreshingDialog, baseCur) are the dashboard's own globals from app.js.
const $=id=>document.getElementById(id),engine=parent.commandEngine;
const state={tab:'overview',year:'',filter:'all',asset:null,mode:'period',histories:{},loaded:false,loading:false,signature:'',run:0,loadedDay:'',loadedAt:0};
const today=()=>new Date(Date.now()+3*3600000).toISOString().slice(0,10),thisYear=()=>today().slice(0,4);
const dayKey=()=>today()+'|'+new Date().toISOString().slice(0,10);
const has=n=>n!=null&&Number.isFinite(n),tone=n=>!has(n)?'mu':n<0?'dn':'up';
const money=n=>!has(n)?'غير متاح':n<0?'−'+fmtC(-n):fmtC(n),signed=n=>has(n)&&n>0?'+'+fmtC(n):money(n);
const pct=n=>!has(n)?'—':(n>0?'+':n<0?'−':'')+fmt(Math.abs(n),1)+'%',qty=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(n);
const num=(v,c='')=>`<span class="n ${c}">${v}</span>`,sect=(icon,t)=>`<div class="sect"><i class="ti ${icon}"></i> ${t}</div>`;
const assetList=s=>normalizePerformance(s).filter(a=>a.tx.some(t=>t.date<=today()));
const key=assets=>JSON.stringify(assets.map(a=>[a.name,a.yh,a.cur,a.tx,a.div]));
const dialogOpen=()=>$('ov').classList.contains('open')&&!!$('perfDialog');
function currentQuotes(s,assets){const out={};for(const a of assets){const p=s.POS?.find(p=>p.n===a.name);if(!p?.hasPx||!(p.qty>0)||!(p.val>0))continue;const d=typeof p.timestamp==='number'?new Date(p.timestamp*(p.timestamp<1e12?1000:1)):new Date(p.timestamp||'');if(Number.isFinite(+d)){const date=d.toISOString().slice(0,10);if(Date.parse(today())-Date.parse(date)<=8*86400000&&date<=today())out[a.name]={value:p.val/p.qty,date,estimated:a.kind==='gold',live:true};}}return out}

// ── Data ────────────────────────────────────────────────
let memo={key:'',reports:new Map()},viewKey='';
function model(){
 const assets=assetList(S),now=today(),first=assets.flatMap(a=>a.tx).map(t=>t.date).filter(d=>d<=now).sort()[0];
 if(!first)return null;
 const quotes=currentQuotes(S,assets),k=[key(assets),JSON.stringify(quotes),state.run,state.loaded,Object.keys(state.histories).length,now].join('|');
 if(memo.key!==k)memo={key:k,reports:new Map()};
 const years=[];for(let y=Number(first.slice(0,4));y<=Number(now.slice(0,4))&&years.length<100;y++)years.push(String(y));
 const get=y=>{if(!memo.reports.has(y)){const period=periodFor(y,now,first),report=performanceReport(assets,period,state.histories,period.end===now?quotes:{});memo.reports.set(y,{period,report,close:y==='all'||y===thisYear()?null:yearEndStatus(report,period,state.histories)});}return memo.reports.get(y)};
 return {years,get,quotes};
}
async function refresh(force=false){
 const assets=assetList(S),signature=key(assets),syms=marketSymbols(assets);if(state.loading&&!force)return;
 const refreshDay=dayKey();force=force||!!state.loadedDay&&(state.loadedDay!==refreshDay||Date.now()-state.loadedAt>=43200000);
 if(!force&&state.loaded&&signature===state.signature){render();return}
 const run=++state.run;state.loading=true;state.signature=signature;state.loaded=false;render();
 for(let i=0;i<syms.length;i+=3){
  await Promise.all(syms.slice(i,i+3).map(async sym=>{if(!force&&state.histories[sym]?.ok)return;try{const r=await engine.market('getPerformanceHistory',sym,{refresh:force});if(run!==state.run)return;state.histories[sym]=r?.ok?{...r,points:[...r.points].sort((a,b)=>a.d.localeCompare(b.d))}:{ok:false,error:r?.error||r?.err};}catch{if(run===state.run)state.histories[sym]={ok:false}}}));
  if(run!==state.run)return;
 }
 state.loaded=true;state.loading=false;state.loadedDay=refreshDay;state.loadedAt=Date.now();render();
}
function status({report,close}){
 if(state.loading)return {text:'جاري جلب أسعار الإغلاق التاريخية والصرف. تظهر النتائج المتوفرة فقط.'};
 if(report.coverage<report.count||report.twr==null){const missing=report.rows.filter(r=>r.pnl==null).map(r=>r.asset.name);return {warn:true,text:'تقييم غير مكتمل'+(missing.length?' · '+missing.join('، '):'')+'؛ السعر أو الصرف التاريخي أو وحدة السهم بحاجة تحقق. لا نستبدل القيم الناقصة بالتكلفة أو الصفر.'};}
 if(close&&!close.final)return {warn:true,text:'إغلاق مبدئي؛ المقارنة مع أهداف 7% و10% ليست نهائية. بانتظار التحقق من آخر جلسة عمل وأسعار الصرف.'};
 return {ok:true,text:(close?'أسعار نهاية السنة مكتملة حسب البيانات المتاحة. النتائج يعاد حسابها من السجل الحالي وليست لقطة محفوظة. ':'النتائج وفق أسعار السوق المتاحة. ')+'الذهب بحسب معادلة إعادة البيع المستخدمة في ثروة.'};
}

// ── Shared pieces ───────────────────────────────────────
// Drawn at its real pixel width, so type and line weights never scale with the screen.
function chart({report:r,period},id,W){
 if(!r.series.length)return `<div class="perf-gap">${state.loading?'جاري جلب الأسعار التاريخية…':'لا يمكن رسم العائد الفعلي بدون أسعار تاريخية مكتملة.'}</div>`;
 const H=190,R=W-36,B=H-26,T=10,pts=r.series,first=Date.parse(r.firstFunded),days=Math.max(1,(Date.parse(period.end)-first)/86400000+1);
 const bench=(v,d)=>100*(Math.pow(1+v,(Math.max(0,Date.parse(d)-first)/86400000+1)/365)-1),top=Math.max(4,...pts.map(p=>p.r),bench(.1,period.end)),low=Math.min(0,...pts.map(p=>p.r)),step=Math.max(1,Math.ceil((top-low)/4)),hi=Math.ceil(top/step)*step,lo=Math.floor(low/step)*step;
 const X=d=>8+(R-8)*Math.max(0,(Date.parse(d)-first)/86400000)/Math.max(1,days-1),Y=v=>B-(v-lo)/(hi-lo)*(B-T),path=f=>pts.map((p,i)=>(i?'L':'M')+X(p.d).toFixed(1)+','+Y(f(p)).toFixed(1)).join('');
 let grid='';for(let v=lo;v<=hi;v+=step)grid+=`<line x1="8" x2="${R}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(79,216,255,${v===0&&lo<0?.2:.08})"/><text x="${R+8}" y="${Y(v)+3}" font-size="9">${v}%</text>`;
 let last='',ticks='';const long=days>370,months=[];for(const p of pts){const m=p.d.slice(0,7);if(m!==last){months.push(p.d);last=m;}}
 const every=long?Math.ceil(months.length/Math.max(3,Math.floor(W/90))):1;months.forEach((d,i)=>{if(i%every===0&&X(d)<R-(long?20:0))ticks+=`<text x="${X(d)}" y="${H-5}" font-size="8">${long?d.slice(0,7):d.slice(5,7)}</text>`;});
 const line=path(p=>p.r),end=pts.at(-1);
 return `<div class="cleg"><span><i></i>محفظتك</span><span>┄ هدف 7%</span><span>⋯ هدف 10%</span></div><svg class="perf-chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="أداء المحفظة ${pct(r.twr)} مقابل هدفي 7% و10% سنوياً"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4fd8ff" stop-opacity=".14"/><stop offset="1" stop-color="#4fd8ff" stop-opacity="0"/></linearGradient></defs>${grid}${ticks}<path d="${line}L${X(end.d)},${Y(lo)}L${X(pts[0].d)},${Y(lo)}Z" fill="url(#${id})"/><path d="${path(p=>bench(.07,p.d))}" fill="none" stroke="#b4f3ff" stroke-opacity=".5" stroke-dasharray="6 4"/><path d="${path(p=>bench(.1,p.d))}" fill="none" stroke="#56768a" stroke-dasharray="2 4"/><path d="${line}" fill="none" stroke="#4fd8ff" stroke-width="1.3" stroke-opacity=".85" stroke-linejoin="round"/><circle cx="${X(end.d)}" cy="${Y(end.r)}" r="2.5" fill="#b4f3ff"/></svg>`;
}
const slot=id=>`<div class="perf-slot" data-chart="${id}"></div>`;
function drawChart(sel,id){const el=document.querySelector(`[data-chart="${id}"]`);if(el)el.innerHTML=chart(sel,id,Math.max(240,Math.round(el.clientWidth)||640));}
const bar=(action,value,label,width,v,display,dim)=>`<button type="button" class="hr perf-bar" data-perf="${action}" data-value="${esc(value)}"><span class="k n">${esc(label)}</span><span class="b"><i class="${v<0?'loss':''}" style="width:${Math.max(0,Math.min(100,width)).toFixed(1)}%;opacity:${dim?.35:.65}"></i></span><span class="v n ${v<0?'dn':''}">${display}</span></button>`;

// Current holdings come first, largest value on top; fully sold assets always follow them.
const held=r=>r.lifetimeLots.some(l=>l.remaining>1e-8),byHolding=rows=>[...rows].sort((a,b)=>held(b)-held(a)||(b.ending??b.lifeCost)-(a.ending??a.lifeCost));

// ── Home strip ──────────────────────────────────────────
function renderHome(m){
 const box=$('perfHome');if(!m){box.innerHTML=`<div class="empty">${S.loaded?'أضف حركات شراء لتظهر نتائج الأداء':'جاري تحميل الأداء…'}</div>`;return;}
 const cur=m.get(thisYear()),r=cur.report,st=status(cur),rows=byHolding(r.rows),own=rows.filter(held),shown=own.slice(0,8),sold=rows.filter(x=>!held(x)),soldPnl=sold.every(x=>has(x.pnl))?sold.reduce((n,x)=>n+x.pnl,0):null,max=Math.max(1,...shown.map(x=>Math.abs(x.pnl??0)));
 const years=m.years.slice(-3).reverse().map(y=>({y,twr:m.get(y).report.twr})),peak=Math.max(1,...years.map(x=>Math.abs(x.twr??0)));
 box.innerHTML=`<div class="perf-strip-grid"><div><div class="perf-lead">صافي الربح · ${num(thisYear())} حتى اليوم</div><div class="n perf-total ${r.pnl<0?'dn':''}">${money(r.pnl)}</div><div class="perf-split">سعري <b class="n">${money(r.pnl==null?null:r.pnl-r.div)}</b> · توزيعات <b class="n">${money(r.div)}</b></div><div class="kg2">${cell('أداء المحفظة',pct(r.twr),tone(r.twr))}${cell('عائدك السنوي',pct(r.investorReturn),tone(r.investorReturn))}${cell('صافي ما استثمرته',money(r.buy-r.sell))}${cell('القيمة الآن',money(r.ending))}</div>${st.ok?'':`<div class="perf-note">${esc(st.text)}</div>`}</div>
 <div>${sect('ti-chart-line','الأداء مقابل الهدف')}${slot('perfAreaHome')}</div>
 <div>${sect('ti-briefcase','مساهمة كل أصل بالربح')}${shown.map(x=>bar('asset',x.asset.name,x.asset.name,Math.abs(x.pnl??0)/max*100,x.pnl,signed(x.pnl))).join('')}${sold.length?`<button type="button" class="hr perf-bar perf-sold" data-perf="tab" data-value="assets"><span class="nm">متخارج منها · ${sold.map(x=>esc(x.asset.name)).join('، ')}</span><span class="v n">${signed(soldPnl)}</span></button>`:''}${own.length>shown.length?`<button type="button" class="tourbtn" data-perf="tab" data-value="assets">كل الأصول (${rows.length})</button>`:''}${sect('ti-calendar-event','سنة بسنة')}${years.map(x=>bar('open-year',x.y,x.y,Math.abs(x.twr??0)/peak*100,x.twr,pct(x.twr),x.y!==thisYear())).join('')}</div></div>`;
 drawChart(cur,'perfAreaHome');
}

// ── Details dialog ──────────────────────────────────────
function overviewTab(sel){
 const r=sel.report,row=(k,v,c='')=>`<div class="pj"><span class="k">${k}</span>${num(v,c)}</div>`;
 return `<div class="mg"><div>${sect('ti-chart-line','الأداء مقابل الهدف')}${slot('perfAreaDialog')}<div class="perf-note">العائد الزمني يعزل أثر الشراء والبيع، بافتراض تمويل الشراء أول اليوم والسحب والتوزيعات بنهايته. الأهداف مركبة منذ أول استثمار بالفترة، وليست مضمونة.</div></div><div>${sect('ti-arrows-exchange','كيف وصلت لقيمة نهاية الفترة')}${row('قيمة البداية',money(r.opening))}${row('المشتريات',signed(r.buy))}${row('المبيعات',money(-r.sell))}${row('الربح السعري',signed(r.pnl==null?null:r.pnl-r.div),tone(r.pnl==null?null:r.pnl-r.div))}${row('قيمة نهاية الفترة',money(r.ending),'up')}${row('التوزيعات النقدية · منفصلة',money(r.div))}</div></div>`;
}
function assetDetail(r){
 const all=state.mode==='all'||state.year==='all',lots=all?r.lifetimeLots:r.periodLots,sum=f=>lots.every(x=>has(f(x)))?lots.reduce((n,x)=>n+f(x),0):null,pnl=sum(x=>x.pnl),unit=r.asset.kind==='gold'?' غ':'';
 const mode=(k,l)=>`<button type="button" class="${(all?'all':'period')===k?'on':''}" data-perf="mode" data-value="${k}" ${state.year==='all'&&k==='period'?'disabled':''}>${l}</button>`;
 return `<section class="perf-asset" id="perfAsset"><div class="perf-asset-head"><div><div class="perf-lead">تفاصيل الأصل المختار</div><h3>${esc(r.asset.name)}</h3><div class="perf-note" style="margin:0">${esc(r.asset.full||r.asset.yh||'')}</div></div><div class="fseg sm">${mode('period','الفترة المختارة')}${mode('all','منذ الشراء')}</div></div>
 <div class="kg">${cell('أساس المقارنة',money(sum(x=>x.base)))}${cell('القيمة المتبقية',money(sum(x=>x.endValue)))}${cell('متحصلات البيع',money(sum(x=>x.proceeds)))}${cell('ربح السعر · بدون التوزيعات',signed(pnl),tone(pnl))}</div>
 ${sect('ti-stack-2','دفعات الشراء')}<div class="perf-scroll"><table class="tbl lots"><thead><tr><th scope="col">تاريخ الشراء</th>${['الكمية الأصلية','كمية الفترة','المباعة','المتبقية','تكلفة الدفعة',all?'تكلفة الدفعة الأصلية':'قيمة البداية / تكلفة الشراء','متحصلات البيع','قيمة النهاية','الربح السعري','العائد'].map(h=>`<th scope="col" class="num">${h}</th>`).join('')}</tr></thead><tbody>${lots.map(l=>`<tr><td>${num(l.date)}<small>${l.remaining<1e-8?'مباعة بالكامل':l.disposedQty>0?'مباعة جزئياً':'محتفظ بها'}</small></td>${[l.qty,l.periodQty,l.disposedQty,l.remaining].map(n=>`<td class="num">${num(qty(n))}${unit}</td>`).join('')}${[l.cost,l.base,l.proceeds,l.endValue].map(n=>`<td class="num">${num(money(n))}</td>`).join('')}<td class="num">${num(signed(l.pnl),tone(l.pnl))}</td><td class="num">${num(pct(l.returnPct),tone(l.returnPct))}</td></tr>`).join('')||'<tr><td colspan="11" class="mu">لا توجد دفعات ضمن الفترة.</td></tr>'}</tbody></table></div>
 <div class="perf-note">${all?'الدفعات من تاريخ شرائها حتى نهاية الفترة المختارة.':'الدفعة القديمة تُقارن بقيمتها أول السنة؛ الدفعة الجديدة بتكلفتها.'} المبيعات موزعة FIFO حسب سجل الحركات. التوزيعات تظهر على مستوى الأصل وليس الدفعة. عائد الدفعة سعري غير سنوي. التوزيعات ${num(money(all?r.lifeDiv:r.div))}.</div></section>`;
}
function assetsTab(m,sel){
 const visible=byHolding(sel.report.rows).filter(r=>state.filter==='all'||r.asset.kind===state.filter);if(!visible.some(r=>r.asset.name===state.asset))state.asset=visible[0]?.asset.name??null;
 const issues=r=>(sel.close?.issues||[]).filter(i=>i.asset===r.asset.name).map(i=>`<small>${i.side==='opening'?'بداية':'نهاية'}: ${esc(i.symbol||'السوق')} · ${i.actual||'غير متاح'} / المتوقع ${i.expected}</small>`).join('');
 const rows=visible.map(r=>{const a=r.asset,twr=calculateTwr([a],sel.period,state.histories,sel.period.end===today()?m.quotes:{})?.twr??null;return `<tr class="${a.name===state.asset?'on':''} ${held(r)?'':'sold'}" data-perf="pick" data-value="${esc(a.name)}" tabindex="0" role="button" aria-pressed="${a.name===state.asset}"><td><b>${esc(a.name)}</b>${held(r)?'':' <span class="kt">متخارج</span>'}${held(r)&&r.endQuote?.date?`<small>سعر ${num(r.endQuote.date)}${r.endQuote.estimated?' · تقديري':''}</small>`:''}${issues(r)}</td>${[r.opening,r.buy,r.sell,r.ending,r.div].map(n=>`<td class="num">${num(money(n))}</td>`).join('')}<td class="num">${num(signed(r.pnl),tone(r.pnl))}</td><td class="num">${num(pct(twr),tone(twr))}</td><td class="num">${num(pct(r.lifeReturn),tone(r.lifeReturn))}</td></tr>`;}).join('');
 const chosen=visible.find(r=>r.asset.name===state.asset);
 return `<div class="fl">${[['all','الكل'],['etf','صناديق'],['stock','أسهم'],['gold','ذهب']].map(([k,l])=>`<button type="button" class="${state.filter===k?'on':''}" data-perf="filter" data-value="${k}">${l}</button>`).join('')}</div><div class="perf-scroll"><table class="tbl"><thead><tr><th scope="col">الأصل</th>${['بداية الفترة','المشتريات','المبيعات','نهاية الفترة','التوزيعات','صافي الربح','أداء الفترة','منذ الشراء*'].map(h=>`<th scope="col" class="num">${h}</th>`).join('')}</tr></thead><tbody>${rows||'<tr><td colspan="9" class="mu">لا أصول ضمن هذا التصنيف</td></tr>'}</tbody></table></div><div class="perf-note">اضغط على الأصل لعرض تفاصيله ودفعاته. * العائد البسيط منذ الشراء = الربح الشامل للتوزيعات / مجموع تكلفة الدفعات. يشمل الأصول المباعة ولا يفترض أن التوزيعات المتوقعة استُلمت.</div>${chosen?assetDetail(chosen):''}`;
}
function yearsTab(m){
 const list=[...m.years].reverse().map(y=>({y,...m.get(y)})),peak=Math.max(1,...list.map(x=>Math.abs(x.report.twr??0)));
 return `${sect('ti-calendar-event','العائد في كل سنة')}<div class="perf-years">${list.map(({y,report:r,close})=>`<button type="button" class="go ${state.year===y?'on':''}" data-perf="open-year" data-value="${y}"><span class="h">${num(y)}${num(pct(r.twr),tone(r.twr))}</span><span class="tr" style="display:block"><i class="${r.twr<0?'loss':''}" style="width:${(Math.abs(r.twr??0)/peak*100).toFixed(1)}%"></i></span><span class="f"><span>${y===thisYear()?'حتى اليوم':close.final?'أسعار نهاية السنة':'إغلاق مبدئي'}</span><span>صافي الربح ${num(signed(r.pnl))}</span></span></button>`).join('')}</div><div class="perf-note">اضغط على السنة لعرض تفاصيلها.</div>`;
}
function dialogHTML(){
 const m=model(),head=px=>`<div class="mh"><div><div class="code">PERFORMANCE</div><h2>الأداء الاستثماري</h2><div class="full">الأسهم والصناديق والذهب</div></div>${px}</div>`;
 if(!m)return `<div class="perf-dialog" id="perfDialog">${head('')}<div class="empty">لا توجد حركات أسهم أو ذهب مسجّلة في المحفظة.</div></div>`;
 if(!m.years.includes(state.year)&&state.year!=='all')state.year=thisYear();
 const sel=m.get(state.year),r=sel.report,st=status(sel),tab=(k,l)=>`<button type="button" class="${state.tab===k?'on':''}" data-perf="tab" data-value="${k}">${l}</button>`;
 const label=y=>y+(y===thisYear()?' حتى اليوم':m.get(y).close.final?' · أسعار مكتملة':' · إغلاق مبدئي');
 return `<div class="perf-dialog" id="perfDialog">${head(`<div class="px"><div class="mu">صافي الربح</div><b class="n ${r.pnl<0?'dn':''}">${money(r.pnl)}</b><div class="${tone(r.twr)}">${num(pct(r.twr))} ${state.year==='all'?'تراكمي':'أداء الفترة'}</div></div>`)}
 <div class="kg">${cell('قيمة أول الفترة',money(r.opening))}${cell('صافي ما استثمرته',money(r.buy-r.sell))}${cell('قيمة نهاية الفترة',money(r.ending))}${cell('عائدك السنوي (XIRR)',pct(r.investorReturn),tone(r.investorReturn))}</div>
 <div class="perf-tools"><div class="fseg sm">${tab('overview','نظرة عامة')}${tab('assets','حسب الأصل')}${tab('years','السجل السنوي')}</div><select class="fi" id="perfYear" aria-label="فترة الأداء">${[...m.years].reverse().map(y=>`<option value="${y}" ${state.year===y?'selected':''}>${label(y)}</option>`).join('')}<option value="all" ${state.year==='all'?'selected':''}>منذ البداية</option></select><button type="button" class="fbtn sm ghost" data-perf="reload" ${state.loading?'disabled':''}><i class="ti ti-refresh"></i> تحديث الأسعار</button></div>
 <div class="fmsg ${st.warn?'wr':''}" role="status"><i class="ti ${st.warn?'ti-alert-triangle':'ti-info-circle'}"></i><span>${esc(st.text)} · ${num(sel.period.start+' → '+sel.period.end)}</span></div>
 ${state.tab==='assets'?assetsTab(m,sel):state.tab==='years'?yearsTab(m):overviewTab(sel)}
 <div class="perf-note">المصدر: الحركات المحفوظة في ثروة وأسعار الإغلاق التاريخية من Yahoo Finance. صرف USD/SAR على أساس 3.75، وHKD بسعر HKD/USD التاريخي × 3.75، وبقية العملات بسعرها التاريخي. الذهب تقدير وفق معادلة ثروة وليس عرض شراء تاجر. الإغلاق السنوي يعاد احتسابه من السجل.</div></div>`;
}
// Redraw in place: keeps the page scroll, sideways table scroll and keyboard focus.
function redraw(){
 if(!dialogOpen())return;
 const x=[...document.querySelectorAll('#perfDialog .perf-scroll')].map(e=>e.scrollLeft),f=document.activeElement?.closest?.('#perfDialog [data-perf],#perfYear'),id=f&&(f.id?'#'+f.id:`[data-perf="${f.dataset.perf}"]`+(f.dataset.value!=null?`[data-value="${CSS.escape(f.dataset.value)}"]`:''));
 const was=refreshingDialog;refreshingDialog=true;try{showDialog();}finally{refreshingDialog=was;}
 document.querySelectorAll('#perfDialog .perf-scroll').forEach((e,i)=>{e.scrollLeft=x[i]||0;});
 if(id)document.querySelector('#perfDialog '+id)?.focus({preventScroll:true});
}
function render(){viewKey=currentKey();renderHome(model());redraw();}
const currentKey=()=>key(assetList(S))+JSON.stringify(S.POS)+baseCur+S.loaded;
function showDialog(){openHolo(dialogHTML());const m=model();if(m&&state.tab==='overview')drawChart(m.get(state.year),'perfAreaDialog');}
function openDialog(){activeDialog={fn:'openInvestmentPerformance',args:[]};showDialog();}
const showAsset=()=>requestAnimationFrame(()=>$('perfAsset')?.scrollIntoView({block:'nearest',behavior:document.body.classList.contains('reduce')?'auto':'smooth'}));
window.openInvestmentPerformance=asset=>{
 if(refreshingDialog){showDialog();return;}
 state.year=thisYear();state.tab=asset?'assets':'overview';state.mode='period';
 if(asset){state.asset=asset;state.filter='all';const m=model();if(m&&!m.get(state.year).report.rows.some(r=>r.asset.name===asset))state.year='all';}
 openDialog();if(asset)setTimeout(showAsset,600);
 if(!state.loaded)refresh();
};
const actions={
 open:()=>window.openInvestmentPerformance(),
 reload:()=>refresh(true),
 asset:v=>window.openInvestmentPerformance(v),
 'open-year':v=>{if(!dialogOpen())window.openInvestmentPerformance();state.year=v;state.tab='overview';redraw();},
 tab:v=>{if(!dialogOpen())window.openInvestmentPerformance();state.tab=v;redraw();},
 filter:v=>{state.filter=v;redraw();},
 mode:v=>{state.mode=v;redraw();},
 pick:v=>{state.asset=v;redraw();showAsset();}
};
document.addEventListener('click',e=>{const t=e.target.closest?.('[data-perf]');if(t)actions[t.dataset.perf]?.(t.dataset.value);});
document.addEventListener('keydown',e=>{const t=e.target;if((e.key==='Enter'||e.key===' ')&&t.matches?.('tr[data-perf]')){e.preventDefault();actions[t.dataset.perf](t.dataset.value);}});
document.addEventListener('change',e=>{if(e.target.id==='perfYear'){state.year=e.target.value;redraw();}});
let timer=null,resizing=null,width=0;
const sync=()=>{if(S.loaded&&(currentKey()!==viewKey||state.loadedDay&&state.loadedDay!==dayKey()))refresh();};
parent.addEventListener('portfolio:changed',()=>{clearTimeout(timer);timer=setTimeout(sync,500);});
new ResizeObserver(()=>{const w=$('perfHome').clientWidth;if(!w||w===width)return;width=w;clearTimeout(resizing);resizing=setTimeout(render,200);}).observe($('perfHome'));
const start=setInterval(()=>{if(S.loaded){clearInterval(start);sync();}},1000);

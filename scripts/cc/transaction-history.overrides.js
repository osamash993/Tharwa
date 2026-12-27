let allTxnFilters={};
function openAllTransactions(){
 activeDialog={fn:'openAllTransactions',args:[]};
 const f=allTxnFilters,rows=parent.commandStorage.raw().txns||[];
 const names=[...new Set(rows.map(t=>t.assetName))].sort((a,b)=>a.localeCompare(b));
 const opts=(pairs,value)=>pairs.map(([v,l])=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(l)}</option>`).join('');
 openHolo(`<div class="all-txn-dialog">${modalHead('TRANSACTION HISTORY','كل الحركات','سجل متصل لجميع السنوات، بدون التنقل بين الأشهر')}
 <div class="fgrid history-filters">
 <label class="ff">بحث<input id="histQ" class="fi" value="${esc(f.q||'')}" placeholder="أصل، ملاحظات، تاريخ..." oninput="updateAllTransactions()"></label>
 <label class="ff">الأصل أو الحساب<select id="histAsset" class="fi" onchange="updateAllTransactions()">${opts([['','كل الأصول'],...names.map(n=>[n,n])],f.asset||'')}</select></label>
 <label class="ff">الفئة<select id="histType" class="fi" onchange="updateAllTransactions()">${opts([['','كل الفئات'],['Stock','أسهم وصناديق'],['Gold','ذهب'],['Property','أملاك'],['Cash','نقدي']],f.type||'')}</select></label>
 <label class="ff">العملية<select id="histAction" class="fi" onchange="updateAllTransactions()">${opts([['','كل العمليات'],['Buy','شراء'],['Sell','بيع'],['Deposit','إيداع'],['Dividend','توزيعات'],['Withdrawal','سحب']],f.action||'')}</select></label>
 <label class="ff">من تاريخ<input id="histFrom" type="date" class="fi" value="${esc(f.from||'')}" onchange="updateAllTransactions()"></label>
 <label class="ff">إلى تاريخ<input id="histTo" type="date" class="fi" value="${esc(f.to||'')}" onchange="updateAllTransactions()"></label>
 <label class="ff">الترتيب<select id="histSort" class="fi" onchange="updateAllTransactions()">${opts([['newest','الأحدث أولاً'],['oldest','الأقدم أولاً']],f.sort||'newest')}</select></label>
 <button class="fbtn sm ghost" onclick="allTxnFilters={};openAllTransactions()">مسح الفلاتر</button></div>
 <div class="section-heading"><h3>سجل الحركات</h3><span id="histCount" class="n mu"></span></div>
 <div id="histRows" class="history-rows"></div></div>`);
 updateAllTransactions();
}
function updateAllTransactions(){
 const fields={q:'histQ',asset:'histAsset',type:'histType',action:'histAction',from:'histFrom',to:'histTo',sort:'histSort'};
 allTxnFilters=Object.fromEntries(Object.entries(fields).map(([k,id])=>[k,$(id)?.value||'']));
 const all=parent.commandStorage.raw().txns||[],rows=parent.transactionHistory.filterTransactions(all,allTxnFilters);
 $('histCount').textContent=rows.length+' / '+all.length+' حركة';
 $('histRows').innerHTML=rows.map(t=>`<button type="button" class="row clk history-row" data-history-id="${esc(t.id)}"><div class="nm"><div class="t">${esc(parent.transactionHistory.actionLabel(t))} · ${esc(t.assetName)}</div><div class="s"><span class="n">${esc(t.date)}</span> · ${esc(KLF[t.assetType]||t.assetType)}${t.qty?' · '+fmt(Math.abs(Number(t.qty)),t.assetType==='Gold'?2:0)+(t.assetType==='Gold'?' غ':' وحدة'):''}${t.remarks?' · '+esc(t.remarks):''}</div></div><span class="n">${fmtC(Math.abs(Number(t.totalCostSAR)||0))}</span><i class="ti ti-chevron-left"></i></button>`).join('')||'<p class="empty">لا توجد حركات مطابقة للفلاتر.</p>';
 $('histRows').querySelectorAll('[data-history-id]').forEach(b=>b.onclick=()=>openHistoryTxn(b.dataset.historyId));
}
function openHistoryTxn(id){
 const it=TXNS.findIndex(t=>String(t[8]?.id)===String(id)),ct=CTX.findIndex(t=>String(t.id)===String(id));
 if(it>=0)openTx(it);else if(ct>=0)openCtx(ct);else{const t=parent.commandStorage.raw().txns.find(t=>String(t.id)===String(id));if(!t)return;activeDialog=null;openHolo(modalHead('TRANSACTION',t.assetName,esc(t.date))+`<div class="kg">${cell('الحركة',esc(parent.transactionHistory.actionLabel(t)))}${cell('القيمة',fmtC(Math.abs(Number(t.totalCostSAR)||0)))}</div>`);}
 const back=document.createElement('button');back.type='button';back.className='fbtn sm ghost';back.textContent='العودة لكل الحركات';back.onclick=openAllTransactions;$('hb').append(back);
}

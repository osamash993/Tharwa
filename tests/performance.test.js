import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePerformance,marketSymbols,assetReport,performanceReport,calculateTwr,unitQuote,xirr,periodFor} from '../public/command-center/performance-engine.js';
const asset={name:'A',id:'1',kind:'stock',cur:'SAR',yh:'A',tx:[{id:1,date:'2025-12-29',action:'Buy',qty:10,sar:100},{id:2,date:'2026-01-02',action:'Buy',qty:5,sar:60},{id:3,date:'2026-01-03',action:'Sell',qty:4,sar:52}],div:[{date:'2026-01-03',sar:3}]};
const h={A:{ok:true,currency:'SAR',points:[{d:'2025-12-29',p:10},{d:'2025-12-31',p:11},{d:'2026-01-01',p:11},{d:'2026-01-02',p:12},{d:'2026-01-03',p:13},{d:'2026-01-04',p:14}],splits:[]}};
const period={start:'2026-01-01',end:'2026-01-04'};
test('FIFO period uses opening value, allocates partial proceeds and separates dividends',()=>{
 const r=assetReport(asset,period,h);
 assert.equal(r.opening,110);assert.equal(r.ending,154);assert.equal(r.buy,60);assert.equal(r.sell,52);assert.equal(r.div,3);assert.equal(r.pnl,39);
 assert.equal(r.periodLots[0].base,110);assert.equal(r.periodLots[0].remaining,6);assert.equal(r.periodLots[0].pnl,26);
 assert.equal(r.periodLots[1].pnl,10);assert.equal(r.lifetimeLots[0].pnl,36);
 assert.equal(r.lifePnl,49);assert.equal(r.lifeCost,160);
});
test('closed lots and sold asset remain in lifetime and relevant annual reports',()=>{
 const a={...asset,tx:[asset.tx[0],{id:4,date:'2026-01-03',action:'Sell',qty:10,sar:130}],div:[]};
 const r=assetReport(a,period,h);assert.equal(r.ending,0);assert.equal(r.pnl,20);assert.equal(r.lifetimeLots[0].remaining,0);
 const all=performanceReport([a],period,h);assert.equal(all.rows.length,1);assert.equal(all.pnl,20)
});
test('year-end cutoff does not consider future buys or disposals',()=>{
 const r=assetReport(asset,periodFor('2025','2026-01-04','2025-12-29'),h);
 assert.equal(r.ending,110);assert.equal(r.pnl,10);assert.equal(r.lifetimeLots.length,1);
});
test('missing prices never substitute cost or zero; realized proceeds and lots survive',()=>{
 const r=assetReport(asset,period,{});assert.equal(r.ending,null);assert.equal(r.opening,null);assert.equal(r.pnl,null);assert.equal(r.sell,52);
 const p=performanceReport([asset],period,{});assert.equal(p.twr,null);assert.equal(p.investorReturn,null);assert.equal(p.coverage,0);
});
test('TWR applies stated beginning-buy/end-sale convention and includes received dividends',()=>{
 const r=calculateTwr([asset],period,h);
 const expected=(1*(180/170)*((143+52+3)/180)*(154/143)-1)*100;
 assert.ok(Math.abs(r.twr-expected)<1e-8);assert.equal(r.series.length,4);
});
test('cash inflows alone do not create TWR profit',()=>{
 const a={...asset,div:[],tx:[{date:'2025-12-29',action:'Buy',qty:10,sar:100},{date:'2026-01-02',action:'Buy',qty:10,sar:100}]};
 const hist={A:{ok:true,currency:'SAR',points:h.A.points.map(p=>({...p,p:10}))}};
 assert.equal(calculateTwr([a],period,hist).twr,0);
});
test('currency conversion respects GBp, historical FX, USD peg and split guard',()=>{
 const a={...asset,cur:'GBp',yh:'GBPTEST'};
 const hist={GBPTEST:{ok:true,currency:'GBp',points:[{d:'2026-01-03',p:5000}],splits:[]},'GBPSAR=X':{ok:true,currency:'SAR',points:[{d:'2026-01-03',p:4.8}]}};
 assert.equal(unitQuote(a,'2026-01-04',hist).value,240);assert.equal(unitQuote(a,'2026-01-04',{GBPTEST:hist.GBPTEST}),null);
 hist.GBPTEST.splits=[{d:'2026-01-01',ratio:'3:1'}];assert.equal(unitQuote(a,'2026-01-04',hist),null);
 assert.equal(unitQuote({...asset,yh:'USD'},'2026-01-04',{USD:{ok:true,currency:'USD',points:[{d:'2026-01-03',p:10}]}}).value,37.5);
 assert.equal(unitQuote(a,'2026-02-01',hist),null);
});
test('gold uses existing modeled resale formula and never invents quote',()=>{
 const g={...asset,kind:'gold',yh:'GC=F'};
 const v=unitQuote(g,'2026-01-04',{'GC=F':{ok:true,currency:'USD',points:[{d:'2026-01-03',p:3000}]}});
 assert.equal(v.value,(3000*.997*.02055-5)/.188);assert.equal(v.estimated,true);
});
test('XIRR annualized exact one-year simple case, no result when insufficient dated flows',()=>{
 assert.ok(Math.abs(xirr([{date:'2025-01-01',sar:-100},{date:'2026-01-01',sar:110}])-10)<1e-7);
 assert.equal(xirr([{date:'2025-01-01',sar:-100},{date:'2025-01-01',sar:110}]),null);
});
test('adapter uses booked SAR, includes only stock and gold and uses received dividend ledger once',()=>{
 const s={AS:{F:{id:'a',t:'Stock',cur:'GBp',yh:'F.L'},Cash:{id:'b',t:'Cash'}},XRAY_DATA:{F:{kind:'etf'}},TXNS:[['2025-02-01','F','Buy',2,100,0.05,'',null,{id:'1',totalCostSAR:10}],['2025-02-01','Cash','Deposit',2,1,1,'',null,{totalCostSAR:2}]],dividends:[{sourceAssetId:'a',sourceAssetName:'F',date:'2025-06-01',totalCostSAR:3}]};
 const a=normalizePerformance(s);assert.equal(a.length,1);assert.equal(a[0].kind,'etf');assert.equal(a[0].tx[0].sar,10);assert.equal(a[0].div[0].sar,3);assert.deepEqual(marketSymbols(a),['F.L','GBPSAR=X']);
});
test('HKD uses actual historical HKD/USD cross; not current FX or a one-day SARHKD series',()=>{
 const a={...asset,cur:'HKD',yh:'HK'};
 const hist={HK:{ok:true,currency:'HKD',points:[{d:'2026-01-03',p:100}],splits:[]},'HKDUSD=X':{ok:true,currency:'USD',points:[{d:'2026-01-03',p:.128}]}};
 assert.equal(unitQuote(a,'2026-01-04',hist).value,48);assert.deepEqual(marketSymbols([a]),['HK','HKDUSD=X']);
});

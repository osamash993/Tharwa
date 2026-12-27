import test from 'node:test';
import assert from 'node:assert/strict';
import {mutatePortfolio,emptyPortfolio} from '../src/state.js';
import {giftedPurchaseCandidates,giftMetalValue} from '../src/gift-gold.js';
import {filterTransactions} from '../src/transaction-history.js';
const gold=(id,date,qty,cash=null)=>({id,date,assetName:'Gold',assetType:'Gold',action:'Buy',qty,price:400,fees:0,currency:'SAR',rate:1,totalCostSAR:qty*400,linkedTxnId:cash});
const g={id:'gift-1',name:'هدية',grams:2,karat:21,costSAR:800,purchaseDate:'2026-07-02',giftDate:'2026-07-02'};
test('manual gifts never enter personal transactions, assets or cash',()=>{
 const p=emptyPortfolio();p.txns=[gold(1,'2026-07-01',10)];
 const q=mutatePortfolio(p,'registerGiftGold',[g]).data;
 assert.deepEqual(q.txns,p.txns);assert.deepEqual(q.assets,p.assets);assert.equal(q.giftedGold.length,1);
 assert.equal(giftMetalValue(g,null,3.75),null);assert.ok(giftMetalValue(g,3000,3.75)>0);
});
test('reclassify only a fully unsold purchase, retain cash once and restore exact original',()=>{
 const p=emptyPortfolio(),t=gold(2,'2026-07-02',2,3),cash={id:3,date:t.date,assetName:'Bank',assetType:'Cash',action:'Withdrawal',qty:800,price:1,currency:'SAR',rate:1,totalCostSAR:800,linkedTxnId:2};
 p.txns=[gold(1,'2026-07-01',10),t,cash];
 const q=mutatePortfolio(p,'moveGiftPurchase',[2,g]).data;
 assert.equal(q.txns.length,2);assert.equal(q.txns[0].qty,10);assert.equal(q.txns[1].totalCostSAR,800);assert.equal(q.txns[1].linkedTxnId,null);
 assert.deepEqual(q.giftedGold[0].sourcePurchase,t);assert.equal(q.giftedGold[0].grams,2);
 assert.equal(q.txns.some(t=>t.action==='Sell'||t.action==='Deposit'),false);
 assert.deepEqual(mutatePortfolio(q,'restoreGiftPurchase',[g.id]).data,p);
});
test('sold or partly sold lots cannot be reclassified retrospectively',()=>{
 const p=emptyPortfolio();p.txns=[gold(1,'2026-07-01',10),gold(2,'2026-07-02',2),{...gold(3,'2026-07-03',2),action:'Sell'}];
 assert.deepEqual(giftedPurchaseCandidates(p.txns).map(t=>t.id),[2]);
 assert.throws(()=>mutatePortfolio(p,'moveGiftPurchase',[1,g]),/غير متاحة/);
});
test('all history includes years and cash, filters compound and sorts',()=>{
 const p=[gold(1,'2025-01-01',10),gold(2,'2026-07-02',2),{id:3,date:'2026-04-01',assetName:'Bank',assetType:'Cash',action:'Deposit',incomeType:'Dividend',sourceAssetName:'Fund',remarks:'income'}];
 assert.deepEqual(filterTransactions(p).map(t=>t.id),[2,3,1]);
 assert.deepEqual(filterTransactions(p,{type:'Gold',from:'2026-01-01',action:'Buy'}).map(t=>t.id),[2]);
 assert.deepEqual(filterTransactions(p,{action:'Dividend',q:'Fund'}).map(t=>t.id),[3]);
 assert.deepEqual(filterTransactions(p,{action:'Deposit'}),[]);
 assert.deepEqual(filterTransactions(p,{sort:'oldest'}).map(t=>t.id),[1,3,2]);
});

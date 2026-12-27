import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../public/command-center/'+p,import.meta.url),'utf8');
const html=read('index.html'),js=read('performance.js');
test('performance lives in the home grid, after the map row and before transactions',()=>{
 assert.doesNotMatch(html,/perfWorkspace/);
 const grid=html.indexOf('id="bnDashboard"'),globe=html.indexOf('id="globeWrap"'),strip=html.indexOf('id="perfStrip"'),bottom=html.indexOf('<section class="bottom">');
 assert.ok(grid<globe&&globe<strip&&strip<bottom);
});
test('charts are drawn at their real width so type never scales with the screen',()=>{
 assert.match(js,/el\.clientWidth/);assert.match(js,/width="\$\{W\}" height="\$\{H\}"/);assert.doesNotMatch(read('performance.css'),/\.perf-chart\{[^}]*width:100%;/);
});
test('details open in the shared dialog and keep the selected asset section',()=>{
 assert.match(js,/openHolo\(dialogHTML\(\)\)/);assert.match(js,/window\.openInvestmentPerformance=asset=>/);
 for(const text of ['تفاصيل الأصل المختار','دفعات الشراء','أساس المقارنة','متحصلات البيع','منذ الشراء','السجل السنوي','الكمية الأصلية','المتبقية'])assert.ok(js.includes(text),text);
 for(const action of js.matchAll(/data-perf="([a-z-]+)"/g))assert.match(js,new RegExp(`['\\s{]${action[1]}'?:`),action[1]);
});
test('home lists every current holding by value and never a sold asset in its place',()=>{
 const src=js.match(/const held=[^\n]*/)[0],byHolding=new Function(src+'return byHolding')();
 const row=(n,ending,remaining,pnl)=>({n,ending,pnl,lifeCost:1,lifetimeLots:[{remaining}]});
 const order=byHolding([row('SOLD',0,0,9),row('small',10,1,-5),row('big',90,1,0)]).map(r=>r.n);
 assert.deepEqual(order,['big','small','SOLD']);
});

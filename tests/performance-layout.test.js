import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../public/command-center/'+p,import.meta.url),'utf8');
const html=read('index.html'),js=read('performance.js');
test('performance lives in the home grid, after the map row and before transactions',()=>{
 assert.doesNotMatch(html,/perfWorkspace/);
 const grid=html.indexOf('id="bnDashboard"'),globe=html.indexOf('id="globeWrap"'),strip=html.indexOf('id="perfStrip"'),bottom=html.indexOf('<section class="bottom">');
 assert.ok(grid<globe&&globe<strip&&strip<bottom);
});
test('details open in the shared dialog and keep the selected asset section',()=>{
 assert.match(js,/openHolo\(dialogHTML\(\)\)/);assert.match(js,/window\.openInvestmentPerformance=asset=>/);
 for(const text of ['تفاصيل الأصل المختار','دفعات الشراء','أساس المقارنة','متحصلات البيع','منذ الشراء','السجل السنوي','الكمية الأصلية','المتبقية'])assert.ok(js.includes(text),text);
 for(const action of js.matchAll(/data-perf="([a-z-]+)"/g))assert.match(js,new RegExp(`['\\s{]${action[1]}'?:`),action[1]);
});

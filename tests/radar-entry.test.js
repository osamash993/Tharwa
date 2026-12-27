import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../public/command-center/'+p,import.meta.url),'utf8');
test('opportunity radar is reachable from settings only, with a way back',()=>{
 const html=read('index.html'),app=read('app.js'),header=html.slice(html.indexOf('<header'),html.indexOf('</header>'));
 assert.doesNotMatch(header,/رادار الفرص/);assert.doesNotMatch(html+read('performance.js'),/bnNav/);
 assert.match(app,/onclick="openOpportunityRadar\(\)"/);assert.match(html,/window\.openOpportunityRadar=/);assert.match(html,/id="bnHome"/);
});

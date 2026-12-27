import {createClient} from '@supabase/supabase-js';
import Chart from 'chart.js/auto';
import {marked} from 'marked';
import DOMPurify from 'dompurify';
import '@tabler/icons-webfont/dist/tabler-icons.min.css';
import commandIconFont from '@tabler/icons-webfont/dist/fonts/tabler-icons.woff2?url';
window.commandIconFont=commandIconFont;
const commandFonts=document.createElement('link');commandFonts.rel='stylesheet';commandFonts.href=import.meta.env.BASE_URL+'command-center/fonts.css';document.head.append(commandFonts);
import './original-layout.css';
import './command-auth.css';
import 'jsvectormap/dist/jsvectormap.css';
import {setupOriginalLayout} from './original-layout.js';
import {createCommandView} from './command-view.js';
import * as dividendLedger from './dividends.js';
window.dividendLedger=dividendLedger;
import {createAPI} from './api.js';
import {needsLogin} from './auth-requests.js';
import {setupCommandData} from './command-data.js';
import {supabaseUrl, supabasePublishableKey} from './public-config.js';

window.loadTharwaMap=async()=>{
 const {default:VectorMap}=await import('jsvectormap');
 window.jsVectorMap=VectorMap;
 await import('jsvectormap/dist/maps/world.js');
 window._geoWorldLoaded=true;
};
setupOriginalLayout();
window.Chart=Chart;window.marked={setOptions:opts=>marked.setOptions(opts),parse:md=>DOMPurify.sanitize(marked.parse(md))};window.sanitizeHTML=x=>DOMPurify.sanitize(x);
const url=import.meta.env.VITE_SUPABASE_URL||supabaseUrl,key=import.meta.env.VITE_SUPABASE_ANON_KEY||supabasePublishableKey;
const configured=!!url&&!!key&&!url.includes('YOUR_PROJECT');
const client=configured?createClient(url,key):null;
const demo=new URLSearchParams(location.search).get('demo')==='1';
const screen=document.getElementById('auth-screen');
// Keep browser chrome in step with login and the app's own light/dark setting.
function syncBrowserTheme(){
 const dark=!document.body.classList.contains('ready')||(document.body.dataset.portfolioView==='cc'||document.documentElement.classList.contains('ios-dark'));
 document.querySelector('meta[name="theme-color"]').content=dark?'#02070c':'#f2f2f7';
}
const browserThemeObserver=new MutationObserver(syncBrowserTheme);
browserThemeObserver.observe(document.body,{attributes:true,attributeFilter:['class','data-portfolio-view']});
browserThemeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
syncBrowserTheme();
const indicator=document.getElementById('cloud-indicator');
function clearCloudError(){const box=document.getElementById('cloud-error');box.hidden=true;box.replaceChildren();delete indicator.dataset.error;}
window.cloudFailure=e=>{
 const box=document.getElementById('cloud-error');box.hidden=false;box.replaceChildren();
 const login=needsLogin(e),market=e.scope==='market',conflict=String(e.message).includes('CONFLICT');
 box.textContent=login?'انتهت جلسة الدخول. تعذّر تجديدها تلقائيًا؛ سجّل دخولك للمتابعة.':market?'تعذّر تحديث أسعار السوق حاليًا. بيانات المحفظة منفصلة عن أسعار السوق.':conflict?'يوجد تعديل أحدث من جهاز آخر. صدّر تعديلاتك ثم أعد تحميل الصفحة.':!window.portfolioLoaded?'تعذّر تحميل المحفظة. تحقق من الاتصال وحاول مجددًا.':'تعذّر حفظ التعديل أو مزامنة البيانات. صدّر تعديلاتك قبل إعادة تحميل الصفحة.';
 indicator.textContent=login?'يلزم تسجيل الدخول':market?'الأسعار غير متاحة':'تعذّر الاتصال';indicator.dataset.error='true';
 if(login||!window.portfolioLoaded){const button=document.createElement('button');button.type='button';button.textContent=login?'تسجيل الدخول':'إعادة المحاولة';button.onclick=()=>login?returnToLogin():start();box.append(' ',button);}
 const errorBox=document.getElementById('auth-error');if(errorBox&&!window.portfolioLoaded)errorBox.textContent=box.firstChild.textContent;
};
const api=createAPI(client,{demo,onError:window.cloudFailure,onAuthRequired:window.cloudFailure,onStatus:message=>{indicator.textContent=message;if(!api.isBlocked())clearCloudError();}});
window.portfolioAPI=api.rpc;
import * as giftGold from './gift-gold.js';
import * as transactionHistory from './transaction-history.js';
import {mountGiftGold} from './gift-gold-ui.js';
window.mountGiftGold=mountGiftGold;
window.giftGold=giftGold;
window.transactionHistory=transactionHistory;
setupCommandData({api,client,demo,onError:window.cloudFailure});
const commandView=createCommandView({api,onError:window.cloudFailure});
window.openDividendEditor=id=>commandView.editDividend(id);
window.downloadTransactions=async txns=>{try{const {exportTransactions,download}=await import('./workbook.js');download(await exportTransactions(txns),'Tharwa_Transactions_'+new Date().toISOString().slice(0,10)+'.xlsx');}catch(e){window.cloudFailure(e);}};
window.refreshOverview=()=>{};
window.reloadPortfolio=async()=>{const data=await api.call('loadAll');window.portfolioBridge.load(data);};
async function loadScript(path){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=import.meta.env.BASE_URL+path+'?v='+encodeURIComponent(import.meta.url);s.onload=resolve;s.onerror=reject;document.body.append(s);});}
let started=false,scriptsReady=false;
async function start(){
 if(started)return;started=true;
 try{
  if(!scriptsReady){await loadScript('legacy/app.js');await loadScript('legacy/command-bridge.js');scriptsReady=true;}
  document.body.classList.add('starting');
  indicator.textContent=demo?'تجربة — البيانات هنا لا تُحفظ':'جاري الاتصال…';
  const data=await api.call('loadAll');
  window.portfolioBridge.load(data);clearCloudError();
  await commandView.initialize();
  screen.hidden=true;document.body.classList.add('ready');document.body.classList.remove('starting');
 }catch(e){document.body.classList.remove('starting');started=false;window.cloudFailure(e);}
}
const menu=document.getElementById('topMenu');
function menuAction(id,label,icon,handler){
 const button=document.createElement('button');button.id=id;button.className='tab-btn';button.innerHTML=`<i class="ti ${icon}"></i><span>${label}</span>`;
 button.onclick=()=>{menu.classList.remove('open');handler();};menu.insertBefore(button,menu.querySelector('.top-menu-sync'));return button;
}
const file=document.createElement('input');file.type='file';file.accept='.xlsx';file.hidden=true;document.body.append(file);
menuAction('th-export','تنزيل الحركات Excel','ti-download',()=>window.portfolioBridge.export());
menuAction('th-import','استيراد Excel','ti-upload',()=>file.click());
let leaving=false;
function returnToLogin(){
 if(leaving)return;leaving=true;
 document.body.classList.remove('ready');screen.hidden=false;
 // Replace the current entry and discard demo parameters on every logout path.
 location.replace(location.pathname+'?login=1');
}
menuAction('th-exit',demo?'العودة لتسجيل الدخول':'تسجيل الخروج','ti-logout',async()=>{
 try{
  if(client&&!demo){const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;}
  returnToLogin();
 }catch(e){alert('تعذّر تسجيل الخروج. تحقق من الاتصال وحاول مرة ثانية.');}
});
menu.querySelector('.top-menu-sync').append(indicator);
file.onchange=async()=>{
 try{
  if(!file.files[0])return;
  const {readWorkbook}=await import('./workbook.js');const p=await readWorkbook(await file.files[0].arrayBuffer());
  if(!confirm(`استيراد ${p.txns.length} حركة، ${p.assets.length} أصل، ${p.notes.length} ملاحظات؟\nسيحل الملف محل البيانات الحالية. تُحفظ النسخة الحالية تلقائياً ضمن سجل قاعدة البيانات.`))return;
  await api.call('importPortfolio',p);await window.reloadPortfolio();
 }catch(e){window.cloudFailure(e);}finally{file.value='';}
};
screen.innerHTML=`<div class="auth-shell"><aside class="auth-intro"><div class="auth-lockup" dir="ltr"><div class="auth-logo">O.db</div><div class="auth-code">COMMAND CENTER</div></div><h2>كل ثروتك، بنظرة واحدة.</h2><p>مراكزك، حركاتك وأهدافك المالية<br>في مساحة واحدة خاصة فيك.</p><svg class="auth-emblem" aria-hidden="true" viewBox="0 0 220 220">
      <polygon class="hex2" points="110,8 198,59 198,161 110,212 22,161 22,59"/>
      <polygon class="hex" points="110,24 184,67 184,153 110,196 36,153 36,67"/>
      <circle class="r1" cx="110" cy="110" r="64"/>
      <circle class="r2" cx="110" cy="110" r="50"/>
      <g class="tk"><line x1="110" y1="34" x2="110" y2="48"/><line x1="110" y1="172" x2="110" y2="186"/><line x1="34" y1="110" x2="48" y2="110"/><line x1="172" y1="110" x2="186" y2="110"/></g>
      <circle class="core" cx="110" cy="110" r="9"/>
    </svg><div class="auth-footer">PORTFOLIO · INSIGHTS · CONTROL</div></aside><form class="auth-card"><div class="auth-brand">ثروة <span class="auth-wordmark" dir="ltr">/ O.db</span></div><p class="auth-kicker">SECURE ACCESS</p><h1>${configured?'أهلاً بعودتك':'المشروع جاهز للربط'}</h1><p>${configured?'سجّل دخولك للوصول إلى محفظتك من الكمبيوتر والموبايل.':'يحتاج التطبيق إعداد اتصال Supabase لبدء الحفظ والمزامنة.'}</p>${configured?'<label>البريد الإلكتروني<input type="email" name="email" autocomplete="username" required dir="ltr"></label><label>كلمة المرور<input type="password" name="password" autocomplete="current-password" required dir="ltr"></label><button class="auth-submit">دخول آمن ←</button>':''}<p id="auth-error" role="alert"></p><a class="demo-link" href="?demo=1">استكشاف الواجهة بدون حفظ</a><small>استخدم حساب التطبيق وكلمة مروره المستقلة. بياناتك المالية محفوظة بشكل خاص.</small></form></div>`;
screen.querySelector('form').onsubmit=async e=>{
 e.preventDefault();const form=new FormData(e.currentTarget);const btn=e.currentTarget.querySelector('button');btn.disabled=true;
 const errorBox=document.getElementById('auth-error');errorBox.textContent='';
 try{
  const {error}=await client.auth.signInWithPassword({email:form.get('email'),password:form.get('password')});
  if(error)errorBox.textContent='تعذّر تسجيل الدخول. تحقق من البريد وكلمة المرور.';
  else {const next=new URL(location.href);next.searchParams.delete('login');history.replaceState(null,'',next.pathname+next.search+next.hash);await start();}
 }catch(e){errorBox.textContent='تعذّر الاتصال. تحقق من الإنترنت وحاول مرة ثانية.';}
 finally{btn.disabled=false;}
};
if(demo)await start();
else if(client){
 client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'&&started&&!leaving)window.cloudFailure(Object.assign(new Error('انتهت الجلسة'),{code:'SESSION_EXPIRED'}));});
 try{const {data,error}=await client.auth.getSession();if(!error&&data.session&&!new URLSearchParams(location.search).has('login'))await start();}
 catch(e){document.getElementById('auth-error').textContent='تعذّر التحقق من الجلسة. سجّل دخولك مرة ثانية.';}
}

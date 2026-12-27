import {giftedPurchaseCandidates,giftMetalValue} from './gift-gold.js';
export function mountGiftGold(root,{spot,usdSAR,format,styles='legacy'}){
 if(!root)return;
 const {txns=[],giftedGold=[]}=window.commandStorage.raw();
 const available=giftedPurchaseCandidates(txns);
 const signature=JSON.stringify([giftedGold,available,spot,usdSAR]);
 if(root.dataset.signature===signature)return;
 // Do not erase a form in progress when a price or another device changes.
 const oldForm=root.querySelector('form');
 if(oldForm?.dataset.dirty==='true'&&root.contains(root.ownerDocument.activeElement))return;
 root.dataset.signature=signature;
 const doc=root.ownerDocument,el=(tag,cls,txt)=>{const x=doc.createElement(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x;};
 const btn=(label)=>{const b=el('button',styles==='cc'?'fbtn sm':'btn-soft-gold',label);b.type='button';return b;};
 const input=(type,value='',min)=>{const x=el('input',styles==='cc'?'fi':'gift-input');x.type=type;x.value=value;if(min!=null)x.min=min;return x;};
 const field=(label,x)=>{const l=el('label',styles==='cc'?'ff':'gift-field');l.append(el('span','',label),x);return l;};
 const title=el('div','gift-heading');title.append(el('strong','','الذهب المهدي'),el('small','','سجل مستقل للمتابعة فقط · غير محسوب ضمن ثروتك أو زكاتك'));
 const list=el('div','gift-list');
 const render=()=>{delete root.dataset.signature;mountGiftGold(root,{spot,usdSAR,format,styles});};
 const money=v=>v==null?'غير متاح':format(v);
 for(const g of giftedGold){
  const row=el('div','gift-record'),a=el('div','gift-record-title');
  a.append(el('b','',g.name),el('small','',g.grams+' غ · عيار '+g.karat+' · شراء '+g.purchaseDate+' · إهداء '+g.giftDate));
  if(g.notes)a.append(el('small','',g.notes));
  if(g.sourcePurchase)a.append(el('small','','دفعة شراء مصنّفة كهدية من البداية'));
  const vals=el('div','gift-values');
  vals.append(el('small','','التكلفة'),el('b','',money(g.costSAR)),el('small','','قيمة المعدن التقديرية'),el('b','',money(giftMetalValue(g,spot,usdSAR))));
  row.append(a,vals);
  if(g.sourcePurchase){const undo=btn('إلغاء الفصل');undo.onclick=async()=>{if(!confirm('إرجاع الدفعة الأصلية إلى ثروتك الشخصية؟'))return;undo.disabled=true;try{await window.commandStorage.write('restoreGiftPurchase',g.id);render();}catch(e){undo.disabled=false;alert(e.message);}};row.append(undo);}
  else{const rm=btn('حذف');rm.onclick=async()=>{if(!confirm('حذف هذه القطعة من سجل المتابعة فقط؟'))return;rm.disabled=true;try{await window.commandStorage.write('removeGiftGold',g.id);render();}catch(e){rm.disabled=false;alert(e.message);}};row.append(rm);}
  list.append(row);
 }
 if(!giftedGold.length)list.append(el('p','gift-muted','لا توجد قطع مسجّلة هنا بعد.'));
 const actions=el('div','gift-actions'),add=btn('إضافة قطعة للمتابعة'),move=btn('فصل دفعة شراء مسجّلة');
 move.disabled=!available.length;actions.append(add,move);
 const editor=el('div','gift-editor');
 function showForm(mode){
  editor.replaceChildren();
  const form=el('form','gift-form'),heading=el('p','gift-muted',mode==='move'?'استخدم هذا الخيار فقط إذا كانت الدفعة مشتراة للغير من البداية. ستُستبعد من الأداء منذ الشراء، ويظل السحب النقدي الحقيقي كما هو. للذهب الذي كان ملكك ثم أُهدي لاحقاً يلزم تسجيل نقل ملكية بتاريخ الهدية.':'سجّل هنا القطع غير الموجودة في محفظتك الشخصية. الإضافة لا تنشئ شراءً أو سحباً نقدياً.');
  form.append(heading);
  const grid=el('div','gift-grid'),name=input('text'),grams=input('number','','0.001'),karat=input('number','21','1'),cost=input('number','','0'),today=new Date().toISOString().slice(0,10),purchase=input('date',today),gift=input('date',today),note=input('text');
  grams.step='any';karat.step='any';karat.max=24;cost.step='any';name.required=grams.required=karat.required=purchase.required=gift.required=true;
  let pick=null;
  if(mode==='move'){
   pick=el('select',styles==='cc'?'fi':'gift-input');for(const t of available){const opt=el('option','',t.date+' · '+t.assetName+' · '+t.qty+' غ · '+money(Math.abs(Number(t.totalCostSAR)))+(t.remarks?' · '+t.remarks:''));opt.value=String(t.id);pick.append(opt);}
   grid.append(field('دفعة الشراء الكاملة',pick));
   const fill=()=>{const t=available.find(t=>String(t.id)===pick.value);name.value=t.assetName;grams.value=Math.abs(Number(t.qty));cost.value=Math.abs(Number(t.totalCostSAR));purchase.value=t.date;gift.value=t.date;};
   pick.onchange=fill;fill();for(const x of [grams,cost,purchase])x.readOnly=true;
  }
  grid.append(field('اسم القطعة',name),field('الوزن (غ)',grams),field('العيار',karat),field('تكلفة الشراء (SAR، اختيارية)',cost),field('تاريخ الشراء',purchase),field('تاريخ الإهداء',gift),field('ملاحظات',note));
  const save=btn(mode==='move'?'تأكيد الفصل':'حفظ القطعة');save.type='submit';const cancel=btn('إلغاء'),status=el('p','gift-muted');cancel.onclick=()=>editor.replaceChildren();
  form.append(grid,save,cancel,status);form.oninput=()=>{form.dataset.dirty='true';};
  form.onsubmit=async e=>{e.preventDefault();if(mode==='move'&&!confirm('تأكيد أن هذه الدفعة كانت هدية للغير من تاريخ شرائها؟ سيتم فصلها عن محفظتك دون تسجيل بيع.'))return;
   const record={id:'gift-'+crypto.randomUUID(),name:name.value,grams:Number(grams.value),karat:Number(karat.value),costSAR:cost.value===''?null:Number(cost.value),purchaseDate:purchase.value,giftDate:gift.value,notes:note.value};save.disabled=true;
   try{await window.commandStorage.write(mode==='move'?'moveGiftPurchase':'registerGiftGold',...(mode==='move'?[pick.value,record]:[record]));form.dataset.dirty='false';editor.replaceChildren();render();}catch(err){status.textContent=err.message;save.disabled=false;}
  };editor.append(form);
 }
 add.onclick=()=>showForm('add');move.onclick=()=>showForm('move');
 root.replaceChildren(title,list,actions,editor,el('p','gift-muted','القيمة تقدير لمحتوى الذهب حسب العيار وسعر الأونصة المتاح، دون المصنعية أو هامش التاجر.'));
}

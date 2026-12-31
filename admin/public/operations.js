(()=>{
const statusText={open:'مفتوحة',working:'قيد المعالجة',closed:'مغلقة'};
const money=n=>(n/100).toLocaleString('ar-DZ',{maximumFractionDigits:2})+' دج';
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Algiers'}).format(new Date());

function assess(d,row,now){
  const h=row.health,age=row.at?Math.max(0,(now-row.at)/60000):Infinity;
  const state=!row.at?'unknown':age<=20?'recent':age<=45?'late':'silent';
  const issues=[];
  const flag=(kind,label,points=0)=>issues.push({kind,label,points});
  if(state==='late'||state==='silent')flag('offline','تأخر التقرير');
  if(h){
    if(h.limited)flag('security','تجاوز حد الطلبات × '+h.limited,15);
    if(h.login)flag('security','دخول مرفوض × '+h.login,Math.min(15,h.login*3));
    if(h.forbidden||h.unauthorized)flag('security','رفض وصول × '+((h.forbidden||0)+(h.unauthorized||0)),5);
    if(h.sql)flag('fault','أخطاء قاعدة البيانات × '+h.sql,20);
    if(h.api)flag('fault','أخطاء الخادم × '+h.api,15);
    if(h.sync)flag('fault','أخطاء المزامنة × '+h.sync,10);
    if(h.renderer)flag('fault','بلاغات الواجهة × '+h.renderer,5);
    if(h.slow||h.waiting)flag('fault','بطء أو انتظار استعلامات',5);
    if(h.backup){
      const limit={daily:30,weekly:192,monthly:768,manual:72}[h.backup.schedule];
      if(h.backup.ageHours===null)flag('backup','لا توجد نسخة محلية',20);
      else if(h.backup.ageHours>=limit)flag('backup','آخر نسخة محلية قبل '+h.backup.ageHours+' ساعة عند التقرير',20);
    }
  }
  if(d.licenses?.backup && (!row.cloud||now-row.cloud>7*86400000))flag('backup',row.cloud?'النسخة السحابية أقدم من أسبوع':'لا توجد نسخة سحابية',10);
  if(row.ops?.open)flag('ticket','تذاكر مفتوحة × '+row.ops.open);
  if(row.ops?.end<today())flag('bill','انتهى آخر اشتراك');
  if(row.ops?.owed)flag('bill','رصيد مستحق '+money(row.ops.owed));
  return {state,issues,score:state==='recent'&&h?Math.max(0,100-issues.reduce((n,i)=>n+i.points,0)):null};
}
const states={recent:'اتصال حديث',late:'متأخر',silent:'غائب عن المتابعة',unknown:'لا يوجد تقرير'};
window.openOperations=()=>{
  const dlg=document.createElement('dialog');
  dlg.className='ops';
  dlg.dir='rtl';
  dlg.innerHTML=`<header><div><small>PayZina · Windows</small><h2>مركز المتابعة</h2></div><button data-refresh>تحديث</button><button data-exit>إغلاق</button></header>
    <p role="status">جارٍ تحميل الأجهزة…</p><main>
    <div class="opsCards"></div>
    <details data-roll><summary>توزيع تحديثات Windows</summary>
    <form><label>الإصدار المنشور <input name="version" dir="ltr" required placeholder="0.6.12"></label>
    <label>النسبة % <input name="percent" required type="number" min="0" max="100"></label>
    <label>معرّفات الأجهزة المستهدفة، اتركها فارغة لكل الأجهزة
    <textarea dir="ltr" name="targets" rows="3" placeholder="PZ-…"></textarea></label>
    <label><input type="checkbox" name="paused" checked> إيقاف التوزيع</label>
    <p>ارفع النسبة تدريجيًا لتوسيع العينة الثابتة. اختر 100٪ لتشمل كل الأجهزة المحددة. يتوقف التوزيع بعد فشل جهازين على الأقل بنسبة 20٪ أو أكثر.</p>
    <button type="submit">حفظ خطة التوزيع</button><output></output></form></details>
    <div class="opsFilters"><input type="search" placeholder="المحل، الجهاز أو الإصدار" aria-label="بحث الأجهزة">
    <select aria-label="تصفية"><option value="">كل الأجهزة</option><option value="recent">اتصال حديث</option><option value="offline">تقرير متأخر</option><option value="unknown">دون تقرير</option><option value="security">تنبيهات الأمان</option><option value="fault">أعطال وبطء</option><option value="backup">مشاكل النسخ</option><option value="ticket">تذاكر مفتوحة</option><option value="bill">اشتراكات منتهية أو مستحقات</option></select></div>
    <details><summary>كيف تُحسب الحالة والدرجة؟</summary>
    <p>يرسل الكمبيوتر المفعّل تقريرًا كل 15 دقيقة. الاتصال حديث حتى 20 دقيقة، ومتأخر حتى 45 دقيقة ثم يُعد غائبًا. غياب التقرير لا يثبت توقف الجهاز. الدرجة تقديرية للبيانات المتاحة فقط. تبدأ من 100 وتظهر الخصومات بجوار التنبيهات. مؤشرات الأمان تستند إلى آخر ساعة مسجلة ولا تثبت وقوع اختراق.</p>
    <p>تنبيه عمر آخر ملف محلي عند التقرير حسب الجدول، 30 ساعة لليومي و8 أيام للأسبوعي و32 يومًا للشهري و72 ساعة لليدوي. للسحابة 7 أيام عند وجود الترخيص. العمر لا يثبت سلامة النسخة.</p></details>
    <div class="table-wrap"><table><thead><tr><th>المحل والجهاز</th><th>آخر تقرير</th><th>الصحة</th><th>آخر نسخة</th><th>التنبيهات</th><th>المتابعة</th></tr></thead><tbody></tbody></table></div></main>
    <section hidden></section>`;
  document.body.append(dlg);
  dlg.showModal();
  const $=s=>dlg.querySelector(s),main=$('main'),detail=$('section'),notice=$('[role=status]');
  let rows=[],info={},pending=false;
  $('[data-exit]').onclick=()=>dlg.close();
  const name=d=>d.reported_shop||d.shop||d.customer||d.computer_name||'جهاز غير مسمى';
  function draw(){
    const q=$('.opsFilters input').value.trim().toLowerCase(),filter=$('select').value;
    const all=rows.map(d=>({d,...assess(d,info.devices[d.device_code]||{},info.now)}));
    const match=(a,k)=>!k||a.state===k||a.issues.some(i=>i.kind===k);
    $('.opsCards').innerHTML=[['','أجهزة Windows'],['recent','اتصال حديث'],['security','أمان'],['backup','النسخ'],['ticket','أجهزة بتذاكر'],['bill','متابعة مالية']].map(([key,title])=>`<button data-key="${key}" aria-pressed="${filter===key}">${title}<b>${all.filter(a=>match(a,key)).length}</b></button>`).join('');
    const list=all.filter(a=>match(a,filter)&&[name(a.d),a.d.device_code,a.d.app_version,a.d.computer_name].join(' ').toLowerCase().includes(q));
    $('tbody').innerHTML=list.map(({d,state,score,issues},i)=>{
      const r=info.devices[d.device_code]||{},backup=r.health?.backup;
      return `<tr><td><b>${esc(name(d))}</b><small>${esc(d.computer_name)} · ${esc(d.app_version)}</small><small dir="ltr">${esc(d.device_code)}</small></td>
        <td><b class="${state}">${states[state]}</b><small>${r.at?dt(r.at):'—'}</small>
          ${r.care?.checks?'<details><summary>PayZina Care · '+dt(r.careAt)+'</summary>'+
            ['الاتصال','الجداول','الترحيلات','سلامة القاعدة'].map((label,j)=>
              '<small>'+label+' · '+['سليم','تنبيه','غير متاح','عطل'][r.care.checks[j]]+'</small>').join('')+'</details>':''}</td>
        <td><strong dir="ltr">${score===null?'—':score+'/100'}</strong></td>
        <td>محلي · ${backup?.ageHours!=null?backup.ageHours+' س عند التقرير':'—'}<small>سحابي · ${r.cloud?dt(r.cloud):'—'}</small></td>
        <td>${issues.map(x=>'<small class="issue">'+esc(x.label)+(x.points&&score!==null?' (−'+x.points+')':'')+'</small>').join('')||'—'}</td>
        <td><button data-item="${i}">فتح الملف</button></td></tr>`;
    }).join('')||'<tr><td colspan="6">لا توجد أجهزة مطابقة.</td></tr>';
    $('tbody').querySelectorAll('button').forEach(b=>b.onclick=()=>show(list[b.dataset.item].d));
  }
  $('.opsCards').onclick=e=>{const b=e.target.closest('button');if(b){$('select').value=b.dataset.key;draw()}};
  $('.opsFilters input').oninput=draw;
  $('select').onchange=draw;
  const roll=$('[data-roll]'),form=roll.querySelector('form'),fields=form.elements,result=form.querySelector('output');
  let revision;
  function displayPlan(p){
    revision=p.revision;
    fields.version.value=p.version||'';
    fields.percent.value=p.percent;
    fields.targets.value=p.targets.join('\n');
    fields.paused.checked=p.paused;
    result.textContent=' • '+(p.paused?'متوقف':'نشط')+' · نتائج '+(p.count||0)+' · فشل '+(p.failed||0);
  }
  roll.ontoggle=async()=>{
    if(!roll.open)return;
    revision=undefined;
    try{displayPlan(await api('/api/rollout'))}catch(e){result.textContent=e.message}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(revision===undefined)return;
    const plan={revision,version:fields.version.value.trim(),percent:Number(fields.percent.value),
      targets:fields.targets.value.trim().toUpperCase().split(/[\s,،]+/).filter(Boolean),paused:fields.paused.checked};
    if(!plan.paused&&plan.percent&&!confirm('تفعيل التوزيع بنسبة '+plan.percent+'٪ على '+(plan.targets.length?plan.targets.length+' جهاز':'جميع الأجهزة')+'؟'))return;
    try{displayPlan(await api('/api/rollout',{method:'POST',body:JSON.stringify(plan)}))}catch(e){result.textContent=e.message}
  };
  async function reload(){
    if(pending||main.hidden||!dlg.open)return;
    pending=true;
    try{
      const next=await api('/api/operations');
      const devices=new Map();
      for(let page=0;dlg.open;page++){
        const data=await api('/api/desktop-license/manage',{method:'POST',body:JSON.stringify({action:'search',query:'',page})});
        for(const d of data.devices)if(d.licenses?.desktop||d.installation_id)devices.set(d.device_code,d);
        if(!data.more)break;
      }
      if(!dlg.open)return;
      rows=[...devices.values()];info=next;
      notice.textContent='آخر تحديث '+dt(info.now)+' · تحديث كل دقيقتين · Telegram '+(info.telegram===null?'تعذر التحقق':info.telegram?'مضبوط، لم يُختبر التسليم':'غير مضبوط');
      draw();
    }catch(e){notice.textContent='تعذر تحديث القائمة. '+e.message}
    finally{pending=false}
  }
  $('[data-refresh]').onclick=reload;
  const timer=setInterval(()=>{if(!document.hidden)reload()},120000);
  dlg.onclose=()=>{clearInterval(timer);dlg.remove()};
  reload();
  async function show(d){
    main.hidden=true;detail.hidden=false;detail.innerHTML='';
    $('[data-refresh]').hidden=true;
    const endpoint='/api/operations?device='+encodeURIComponent(d.device_code);
    const back=()=>{main.hidden=false;detail.hidden=true;detail.innerHTML='';$('[data-refresh]').hidden=false;draw();reload()};
    notice.textContent='جارٍ تحميل الملف…';
    let record;
    try{record=await api(endpoint)}catch(e){
      notice.textContent=e.message;detail.innerHTML='<button>الرجوع</button>';detail.firstChild.onclick=back;return;
    }
    const amountInput='<input name="amount" type="number" step="0.01" min="0.01" max="21474836.47" required placeholder="المبلغ بالدينار" aria-label="المبلغ بالدينار">';
    function display(){
      notice.textContent='سجل إداري يدوي بالدينار الجزائري. لا يسحب الأموال ولا يوقف التراخيص. تجنّب إدخال كلمات السر وبيانات البطاقات.';
      const {tickets,plans}=record.data;
      detail.innerHTML=`<button data-back>الرجوع للأجهزة</button><h3>${esc(name(d))} · <bdi>${esc(d.device_code)}</bdi></h3>
        <details><summary>الأداء والأمان</summary><div class="deviceHealth"></div></details>
        <h3>تذاكر الدعم</h3><form data-action="ticket"><input name="text" required maxlength="350" placeholder="وصف المشكلة"><button>فتح تذكرة</button></form>
        ${tickets.map(t=>`<article><b>${esc(t.text)}</b> · ${statusText[t.status]} · ${dt(t.at)}
          ${t.history.map(x=>`<small>${dt(x.at)} · ${statusText[x.status]} · ${esc(x.text)}</small>`).join('')}
          <form data-action="status" data-id="${t.id}"><select name="status">${Object.entries(statusText).map(([k,label])=>`<option value="${k}" ${k===t.status?'selected':''}>${label}</option>`).join('')}</select>
          <input name="text" maxlength="350" placeholder="ملاحظة المتابعة"><button>حفظ المتابعة</button></form></article>`).join('')}
        <h3>الاشتراكات والتحصيل</h3>
        <form data-action="plan"><input name="text" placeholder="اسم الاشتراك" required maxlength="100"><label>من <input type="date" name="start" value="${today()}" required></label><label>إلى <input type="date" name="end" required></label>${amountInput}<button>تسجيل اشتراك</button></form>
        ${plans.map(p=>{
          const due=p.amount-p.payments.reduce((s,x)=>s+x.amount,0);
          return `<article><b>${esc(p.text)}</b> · ${p.start} — ${p.end} · ${p.end<today()?'منتهٍ':p.start>today()?'قادم':'ساري'}
            <p>القيمة ${money(p.amount)} · المدفوع ${money(p.amount-due)} · المتبقي ${money(due)}</p>
            ${p.payments.map(x=>`<small>${dt(x.at)} · ${money(x.amount)} · ${esc(x.text)}</small>`).join('')}
            ${due?`<form data-action="payment" data-id="${p.id}">${amountInput}<input name="text" maxlength="100" placeholder="مرجع الدفع"><button>تسجيل دفعة</button></form>`:''}</article>`;
        }).join('')}`;
      detail.querySelector('[data-back]').onclick=back;
      const perf=detail.querySelector('details');
      perf.ontoggle=()=>{if(perf.open)showDeviceHealth(perf.querySelector('div'),d.device_code)};
    }
    detail.onsubmit=async e=>{
      e.preventDefault();
      const f=e.target;
      const body={...Object.fromEntries(new FormData(f)),action:f.dataset.action,id:f.dataset.id,revision:record.revision};
      if(body.amount)body.amount=Math.round(Number(body.amount)*100);
      if(body.action==='payment'&&!confirm('تأكيد تسجيل استلام '+money(body.amount)+'؟'))return;
      detail.inert=true;
      try{
        record=await api(endpoint,{method:'POST',body:JSON.stringify(body)});
        (info.devices[d.device_code]??={}).ops=record.brief;
        display();notice.textContent='تم حفظ العملية.';
      }catch(e){notice.textContent=e.message}
      finally{detail.inert=false}
    };
    display();
  }
};
})();

const app = document.getElementById("app");
const webPerf = { calls: [], active: 0, peak: 0, errors: 0 };
window.addEventListener('error',()=>webPerf.errors++);
window.addEventListener('unhandledrejection',()=>webPerf.errors++);
async function measuredFetch(path,options){
  const start=performance.now();
  const group=path.split(/[/?]/)[2];
  const name=['stores','desktop-license','mfa','connections','dashboard','r2-usage','me','licenses','devices','reports','login','logout'].includes(group)?group:'other';
  webPerf.peak=Math.max(++webPerf.active,webPerf.peak);
  let status=0;
  try{
    const response=await fetch(path,options);
    status=response.status;
    return response;
  }finally{
    webPerf.active--;
    webPerf.calls.push({name,status,ms:Math.round(performance.now()-start)});
    if(webPerf.calls.length>500)webPerf.calls.shift();
  }
}
function openPerformance(){
  const dialog=document.createElement('dialog');
  dialog.className='webPerformance';
  dialog.dir='rtl';
  dialog.innerHTML='<button autofocus>إغلاق</button><h2>أداء لوحة الإدارة</h2><p>طلبات هذه الصفحة حتى وصول ترويسات الاستجابة · آخر 500 طلب في الجلسة</p><section></section>';
  const update=()=>{
    const calls=webPerf.calls;
    const groups=[...new Set(calls.map(r=>r.name))].map(name=>{
      const rows=calls.filter(r=>r.name===name).sort((a,b)=>a.ms-b.ms);
      return {name,rows,total:rows.reduce((n,r)=>n+r.ms,0)};
    }).sort((a,b)=>b.total-a.total);
    dialog.querySelector('section').innerHTML=`
      <p>الطلبات ${calls.length} · قيد التنفيذ ${webPerf.active} · ذروة التزامن ${webPerf.peak} · أخطاء المتصفح ${webPerf.errors}</p>
      <div class="table-wrap"><table><thead><tr><th>المسار</th><th>العدد</th><th>متوسط</th><th>P95</th><th>بطيء</th><th>5xx</th><th>4xx</th><th>شبكة</th></tr></thead>
      <tbody>${groups.map(({name,rows,total})=>`<tr><td>${name}</td><td>${rows.length}</td><td>${Math.round(total/rows.length)}</td><td>${rows[Math.ceil(rows.length*.95)-1].ms}</td><td>${rows.filter(r=>r.ms>=1000).length}</td><td>${rows.filter(r=>r.status>=500).length}</td><td>${rows.filter(r=>r.status>=400&&r.status<500).length}</td><td>${rows.filter(r=>!r.status).length}</td></tr>`).join('')}</tbody></table></div>
      <p>الزمن بالمللي ثانية · الطلب البطيء يستغرق ثانية أو أكثر · الترتيب حسب الزمن الإجمالي</p>`;
  };
  document.body.append(dialog);
  dialog.querySelector('button').onclick=()=>dialog.close();
  update();
  const timer=setInterval(update,2000);
  dialog.onclose=()=>{clearInterval(timer);dialog.remove()};
  dialog.showModal();
}
let refreshTimer = null;
const fmt = value => value == null ? "—" : new Intl.NumberFormat("ar-DZ").format(value);
const dt = value => value ? new Date(value).toLocaleString("ar-DZ") : "لم يسجل";
const statusText = value => ({active:"نشط",archived:"مؤرشف",pending:"قيد التسجيل",approved:"مقبول",rejected:"مرفوض"}[value] || value || "غير معروف");
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
async function api(path, options={}) {
  const response = await measuredFetch(path, {cache:"no-store", ...options, headers:{"content-type":"application/json", ...(options.headers||{})}});
  const body = await response.json().catch(()=>({}));
  if (response.status === 403 && body.setupRequired) {
    const error = new Error(body.error || "يلزم إكمال إعداد Authenticator.");
    error.code = "MFA_SETUP_REQUIRED";
    throw error;
  }
  if (response.status === 401 && !["/api/login", "/api/login/totp"].includes(path)) { renderLogin(); throw new Error("انتهت الجلسة، سجل الدخول مجدداً."); }
  if (!response.ok) throw new Error(body.error || "تعذر تنفيذ الطلب.");
  return body;
}
function renderLogin(message="") {
  document.querySelector("dialog.ops")?.close();
  webPerf.calls.length=0; webPerf.errors=0; webPerf.peak=0;
  app.innerHTML = `<main class="login-shell"><div class="login-layout">
    <section class="login-story" aria-label="عن منصة PayZina">
      <div class="story-brand"><span class="brand-mark">PZ</span><span><b>PayZina</b><small>ADMINISTRATION</small></span></div>
      <div class="story-copy"><p class="eyebrow">إدارة مركزية • رؤية أوضح</p><h1>كل أعمالك الإدارية،<br><span>في مكان واحد.</span></h1><p>مساحة موحّدة لمتابعة المتاجر والأجهزة والمزامنة السحابية، بواجهة واضحة تساعدك على الوصول للمعلومة بسرعة.</p></div>
      <div class="story-points"><div><i>01</i><span><b>متابعة منظمة</b><small>بيانات المتاجر والأجهزة في لوحة واحدة</small></span></div><div><i>02</i><span><b>مؤشرات واضحة</b><small>حالة الاتصال وآخر نشاط مسجّل</small></span></div><div><i>03</i><span><b>دخول محمي</b><small>كلمة مرور وتحقق بخطوتين</small></span></div></div>
      <div class="story-footer"><span class="story-dot"></span> بوابة إدارية مخصصة لمسؤول النظام</div>
    </section>
    <section class="login-card"><div class="login-card-head"><div class="brand-mark">PZ</div><span class="secure-label"><i></i> اتصال محمي</span></div><p class="eyebrow">مرحباً بعودتك</p><h2>تسجيل الدخول</h2><p class="muted">أدخل بيانات مسؤول النظام للمتابعة إلى لوحة الإدارة.</p>
      <form id="login-form"><label>اسم المستخدم<input name="username" autocomplete="username" placeholder="اسم المستخدم" required></label><label>كلمة المرور<input name="password" type="password" autocomplete="current-password" placeholder="كلمة المرور" required></label><p id="login-error" class="error" hidden></p><button class="primary full">دخول إلى لوحة الإدارة <span aria-hidden="true">←</span></button></form>
      <p class="tiny"><span aria-hidden="true">⌁</span> بعد كلمة المرور سيُطلب رمز Authenticator للتحقق بخطوتين.</p>
    </section>
  </div></main>`;
  const form = document.getElementById("login-form");
  form.addEventListener("submit", async event => {
    event.preventDefault(); const button=form.querySelector("button"); button.disabled=true; button.textContent="جارٍ التحقق...";
    try {
      const result=await api("/api/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))});
      if(result.requiresTotp) return renderTotpLogin();
      const state=await api("/api/me");
      if(state.setupRequired) return renderMfaSetup();
      if(state.authenticated) return renderDashboard();
      renderLogin("انتهت جلسة الدخول. أعد المحاولة.");
    } catch(error) { const node=document.getElementById("login-error"); if(node){node.textContent=error.message;node.hidden=false;} }
    finally { if(button.isConnected){button.disabled=false;button.innerHTML='دخول إلى لوحة الإدارة <span aria-hidden="true">←</span>';} }
  });
  if(message){const node=document.getElementById("login-error");node.textContent=message;node.hidden=false;}
}
function renderTotpLogin(message="") {
  app.innerHTML = `<main class="login-shell"><section class="login-card"><div class="brand-mark">PZ</div><p class="eyebrow">التحقق بخطوتين</p><h1>افتح تطبيق Authenticator</h1><p class="muted">أدخل الرمز المكوّن من 6 أرقام، أو أحد رموز الاسترداد الاحتياطية.</p><form id="totp-login-form"><label>رمز التحقق<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="16" required></label><p id="totp-error" class="error" hidden></p><button class="primary full">تحقق ودخول</button></form><p class="tiny">الرمز صالح لفترة قصيرة ولا يمكن استخدامه مرتين.</p></section></main>`;
  const form=document.getElementById("totp-login-form");
  form.addEventListener("submit",async event=>{
    event.preventDefault();const button=form.querySelector("button");button.disabled=true;button.textContent="جارٍ التحقق...";
    try{await api("/api/login/totp",{method:"POST",body:JSON.stringify({code:new FormData(form).get("code")})});await renderDashboard();}
    catch(error){const node=document.getElementById("totp-error");if(node){node.textContent=error.message;node.hidden=false;}}
    finally{if(button.isConnected){button.disabled=false;button.textContent="تحقق ودخول";}}
  });
  if(message){const node=document.getElementById("totp-error");node.textContent=message;node.hidden=false;}
}

async function renderMfaSetup() {
  app.innerHTML='<div class="loading-screen">جارٍ تجهيز Authenticator...</div>';
  try {
    const setup=await api("/api/mfa/setup",{method:"POST"});
    app.innerHTML=`<main class="login-shell"><section class="login-card"><div class="brand-mark">PZ</div><p class="eyebrow">إعداد الحماية الإضافية</p><h1>اربط تطبيق Authenticator</h1><p class="muted">افتح Google Authenticator أو Microsoft Authenticator، واختر إضافة حساب بإدخال مفتاح الإعداد يدوياً.</p><label>مفتاح الإعداد الخاص بك<input class="mfa-secret" readonly dir="ltr" value="${esc(setup.secret)}"></label><p class="notice">اسم الحساب: PayZina Admin<br>النوع: Time-based (TOTP)<br>الخوارزمية: SHA1 • 6 أرقام • 30 ثانية</p><p class="muted">بعد إضافة المفتاح، أدخل الرمز الظاهر في التطبيق لتأكيد الربط.</p><form id="mfa-confirm-form"><label>رمز التأكيد<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label><p id="mfa-error" class="error" hidden></p><button class="primary full">تأكيد وتفعيل الحماية</button></form><p class="tiny">لن تُفتح لوحة الإدارة قبل إكمال هذه الخطوة.</p></section></main>`;
    const form=document.getElementById("mfa-confirm-form");
    form.addEventListener("submit",async event=>{
      event.preventDefault();const button=form.querySelector("button");button.disabled=true;button.textContent="جارٍ تفعيل الحماية...";
      try{const result=await api("/api/mfa/confirm",{method:"POST",body:JSON.stringify({code:new FormData(form).get("code")})});renderRecoveryCodes(result.recoveryCodes||[]);}
      catch(error){const node=document.getElementById("mfa-error");node.textContent=error.message;node.hidden=false;}
      finally{if(button.isConnected){button.disabled=false;button.textContent="تأكيد وتفعيل الحماية";}}
    });
  } catch(error) { renderLogin(error.message); }
}
function renderRecoveryCodes(codes) {
  const content=codes.map(code=>`<code dir="ltr">${esc(code)}</code>`).join("");
  app.innerHTML=`<main class="login-shell"><section class="login-card"><div class="brand-mark">PZ</div><p class="eyebrow">اكتمل إعداد الحماية</p><h1>احفظ رموز الاسترداد</h1><p class="muted">كل رمز يُستخدم مرة واحدة فقط عند فقدان الهاتف. احفظها في مكان آمن خارج هذا الجهاز؛ لن تظهر مجدداً.</p><div class="recovery-grid">${content}</div><button id="continue-admin" class="primary full" type="button">حفظتها — فتح لوحة الإدارة</button></section></main>`;
  document.getElementById("continue-admin").addEventListener("click",renderDashboard);
}

function metric(label,value,note="") { return `<article class="metric"><span>${label}</span><strong>${fmt(value)}</strong>${note?`<small>${note}</small>`:""}</article>`; }

function bindShell(refresh) {
  document.getElementById("webPerf")?.addEventListener("click",openPerformance);
  document.getElementById("refresh")?.addEventListener("click", refresh);
  document.getElementById("logout")?.addEventListener("click", async () => {
    try { await api("/api/logout", {method:"POST"}); }
    finally { if (refreshTimer) clearInterval(refreshTimer); renderLogin(); }
  });
}
function openLicenseIssuer() {
  const dialog = document.createElement("dialog");
  dialog.className = "licenseIssuer";
  dialog.innerHTML = `<form>
    <h2>${icon("key")} إصدار سيريال لجهاز واحد</h2>
    <label>الترخيص<select name="product">
      <option value="desktop">تشغيل البرنامج</option>
      <option value="phone">ربط الهاتف</option>
      <option value="backup">النسخ الاحتياطي السحابي</option>
    </select></label>
    <label>طريقة التفعيل<select name="kind">
      <option value="online">عبر الإنترنت عند أول استخدام</option>
      <option value="offline">دون إنترنت على جهاز محدد</option>
    </select></label>
    <label hidden>رمز جهاز العميل<input dir="ltr" name="device" placeholder="PZ-…" maxlength="42"/></label>
    <p>انسخ السيريال قبل الإغلاق. لا يمكن عرض السيريال الجاهز مرة أخرى.</p>
    <textarea readonly hidden dir="ltr" aria-label="السيريال"></textarea>
    <p role="status"></p>
    <button type="submit">إصدار السيريال</button>
    <button type="button" hidden id="copySerial">نسخ السيريال</button>
    <button type="button" id="closeIssuer">إغلاق</button>
  </form>`;
  app.append(dialog);
  const form = dialog.querySelector("form");
  const {kind,device,product}=form.elements;
  const result=form.querySelector("textarea"), submit=form.querySelector("[type=submit]");
  const status=form.querySelector("[role=status]"), copy=form.querySelector("#copySerial");
  kind.onchange=()=>{device.required=kind.value==="offline";device.parentElement.hidden=!device.required;};
  form.onsubmit=async e=>{
    e.preventDefault();
    submit.disabled=true;
    product.disabled=kind.disabled=device.disabled=true;
    status.textContent="جارٍ الإصدار…";
    try {
      const {serial}=await api("/api/desktop-license/issue",{method:"POST",body:JSON.stringify({kind:kind.value,product:product.value,device:device.value.trim().toUpperCase()})});
      result.value=serial;
      result.hidden=copy.hidden=false;
      submit.hidden=true;
      status.textContent="تم الإصدار. أرسل السيريال للعميل فقط.";
    } catch(error) {
      status.textContent=error.message;
      submit.disabled=product.disabled=kind.disabled=device.disabled=false;
    }
  };
  copy.onclick=async()=>{result.select();try{await navigator.clipboard.writeText(result.value);status.textContent="تم النسخ";}catch{status.textContent="اضغط Ctrl+C للنسخ";}};
  form.querySelector("#closeIssuer").onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  dialog.showModal();
}

async function showStorage(panel){
  panel.textContent='جارٍ قراءة مساحة R2…';
  delete panel.dataset.level;
  try{
    const response=await measuredFetch('/api/r2-usage',{cache:'no-store'});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(data.connected===false){
      panel.textContent='النسخ السحابية · لم تُربط حاوية R2 بعد';
      return;
    }
    const {total,count,backupBytes,uploadLimit}=data;
    if(!data.connected || ![total,count,backupBytes,uploadLimit].every(n=>Number.isSafeInteger(n)&&n>=0)
      || !uploadLimit || backupBytes>total)throw Error();
    const remaining=Math.max(0,uploadLimit-total);
    const size=bytes=>{
      const [scale,unit]=bytes>=1e9?[1e9,'GB']:bytes>=1e6?[1e6,'MB']:bytes>=1e3?[1e3,'KB']:[1,'B'];
      const value=(bytes/scale).toLocaleString('en-US',{maximumFractionDigits:3});
      return `<bdi dir="ltr" title="${bytes.toLocaleString('en-US')} B">${value} ${unit}</bdi>`;
    };
    panel.dataset.level=remaining<=1e9?'danger':remaining<=2e9?'warning':'normal';
    panel.innerHTML=`
      <strong>${icon('cloud')} النسخ السحابية <bdi dir="ltr">R2</bdi></strong>
      <span class="pz-total">عدد النسخ <b>${fmt(count)}</b></span>
      <span>حجم النسخ ${size(backupBytes)}</span>
      <button type="button" aria-label="تحديث مساحة التخزين">${icon('refresh')} تحديث المساحة</button>
      <div class="pz-capacity">
        <span>المستخدم في الحاوية ${size(total)}</span>
        <span>حدّ الرفع ${size(uploadLimit)}</span>
        <span>المتبقي ${size(remaining)}</span>
        <progress aria-label="المساحة المستخدمة من حد الرفع" max="${uploadLimit}" value="${total}"></progress>
      </div>`;
    panel.querySelector('button').onclick=()=>showStorage(panel);
    if(remaining<=2e9){
      const warning=document.createElement('strong');
      warning.textContent=!remaining?'توقف الرفع عند حد الأمان':remaining<=1e9?'اقترب التخزين من حد الإيقاف':'راجع المساحة المتبقية';
      panel.append(warning);
    }
  }catch{panel.textContent='تعذّر قراءة مساحة R2 حاليًا. أعد تحديث البيانات.';}
}

const symbols = {
  shop:"M3 10v11h18V10 M2 10l2-7h16l2 7q-2 5-5 0-2 5-5 0-2 5-5 0-3 5-5 0 M9 21v-6h6v6",
  active:"M21 11a9 9 0 1 1-6-7.5 M8 11l4 4L22 4",
  devices:"M12 16H3V4h17v3M9 16v4m-4 0h7 M15 10h7v11h-7z M18 18h1",
  link:"M10 14l4-4 M9 8l3-3a5 5 0 0 1 7 7l-3 3 M15 16l-3 3a5 5 0 0 1-7-7l3-3",
  grid:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  key:"M10 14a6 6 0 1 1 4 1L8 21H3v-4l2-2h3v-2z M16 8h.1",
  exit:"M10 4H3v16h7m-1-8h12m-5-5 5 5-5 5",
  refresh:"M21 4v6h-6M3 20v-6h6M21 10A9 9 0 0 0 4 8m-1 6a9 9 0 0 0 17 2",
  cloud:"M8 19H6a5 5 0 0 1-1-10 7 7 0 0 1 14 1 4.5 4.5 0 0 1-1 9h-2 M12 21V11m-4 4 4-4 4 4",
  search:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  arrow:"M15 6l-6 6 6 6"
};
const icon = name => `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${symbols[name]}"/></svg>`;
function boardDate(value) {
  if (!value) return 'لم يُسجّل';
  const d=new Date(value);
  return `<bdi dir="ltr">${d.toLocaleDateString('en-GB').replaceAll('/','-')}</bdi> <small>${d.toLocaleTimeString('ar-DZ',{hour:'2-digit',minute:'2-digit'})}</small>`;
}
function boardCard(symbol,label,value) {
  return `<article class="pz-${symbol}"><div>${label}<strong>${fmt(value)}</strong></div><i>${icon(symbol)}</i></article>`;
}
function boardRow(s) {
  return `<tr class="clickable" data-id="${esc(s.store_id)}">
    <td><button class="pz-name"><i>${icon('shop')}</i><span>${esc(s.display_name||s.store_key||"متجر بلا اسم")}
      <small dir="ltr" title="${esc(s.store_id)}">${esc(s.store_id.slice(0,13))}…</small></span></button></td>
    <td><span class="pz-state ${esc(s.status)}">${esc(statusText(s.status))}</span></td>
    <td>${fmt(s.usersCount)}</td><td>${fmt(s.devicesCount)}</td>
    <td>${fmt(s.metrics.products)}</td><td>${fmt(s.metrics.customers)}</td>
    <td>${boardDate(s.lastPhoneSeenAt)}</td><td>${boardDate(s.updated_at)}</td><td>${icon('arrow')}</td>
  </tr>`;
}

function bindApprovals(){
  const button=document.getElementById('approvals');
  const list=()=>api('/api/windows-approvals',{method:'POST',body:JSON.stringify({action:'list'})});
  function badge(rows){button.querySelector('span').textContent=rows.length?' ('+rows.length+')':'';}
  list().then(({requests})=>badge(requests)).catch(()=>{});
  button.onclick=()=>{
    const dlg=document.createElement('dialog');
    dlg.className='licenseIssuer directory approvals';
    dlg.innerHTML=`<header><h2>${icon('devices')} طلبات استرجاع Windows</h2>
      <button class="soft">إغلاق</button></header>
      <p>تأكّد من هوية المالك عبر وسيلة معروفة ثم أدخل الرمز خلال 5 دقائق. اسم الكمبيوتر يرسله الجهاز الطالب.</p>
      <div role="status"></div><div class="tickets"></div>`;
    document.body.append(dlg);
    const box=dlg.querySelector('.tickets'),notice=dlg.querySelector('[role=status]');
    let busy=false,previous='';
    async function refresh(){
      if(busy||!dlg.open)return;
      busy=true;
      try{
        const {requests}=await list();
        badge(requests);
        const fingerprint=JSON.stringify(requests);
        if(previous===fingerprint)return;
        previous=fingerprint;
        const existing=new Map([...box.querySelectorAll('form')].map(el=>[el.dataset.id,el]));
        if(!requests.length){box.textContent='لا توجد طلبات معلّقة.';return;}
        if(!existing.size)box.replaceChildren();
        for(const r of requests){
          if(existing.delete(r.id))continue;
          const form=document.createElement('form');
          form.dataset.id=r.id;
          form.innerHTML=`<strong>${esc(r.display_name)} · <bdi>${esc(r.device_label)}</bdi></strong>
            <small>معرّف التثبيت <bdi dir="ltr">${esc(r.installation_id)}</bdi></small>
            <small>ينتهي الساعة ${esc(new Date(r.expires_at).toLocaleTimeString('ar-DZ'))}</small>
            <div><input dir="ltr" type="text" inputmode="numeric" name="code" required maxlength="6" pattern="[0-9]{6}" autocomplete="off" placeholder="000000" aria-label="رمز الزبون">
            <button value="approve">موافقة</button><button class="soft" value="reject" formnovalidate>رفض</button></div>`;
          form.onsubmit=async e=>{
            e.preventDefault();
            const action=e.submitter?.value;
            if(busy||!action)return;
            if(!confirm((action==='approve'?'الموافقة على استرجاع اعتماد ':'رفض طلب ')+r.display_name+' · '+r.device_label+'؟'))return;
            busy=true;
            try{
              const {state}=await api('/api/windows-approvals',{method:'POST',body:JSON.stringify({
                action,id:r.id,storeId:r.store_id,code:action==='approve'?form.elements.code.value:undefined
              })});
              notice.textContent=state==='approved'?'تمت الموافقة. يكتمل الاسترجاع عند اتصال الكمبيوتر قبل انتهاء المهلة.':'رُفض الطلب.';
            }catch(err){notice.textContent=err.message;form.reset();}
            finally{busy=false;refresh();}
          };
          box.prepend(form);
        }
        existing.forEach(el=>el.remove());
      }catch(e){notice.textContent=e.message;}
      finally{busy=false;}
    }
    const timer=setInterval(refresh,10000);
    dlg.onclose=()=>{clearInterval(timer);dlg.remove();};
    dlg.querySelector('header button').onclick=()=>dlg.close();
    dlg.showModal();refresh();
  };
}

async function renderDashboard() {
  const filters = ['search','status','sort'].map(id=>document.querySelector('.pz-board #'+id)?.value);
  if (refreshTimer) clearInterval(refreshTimer);
  app.innerHTML='<div class="loading-screen">جارٍ جلب بيانات المتاجر...</div>';
  try {
    const data=await api("/api/stores"); const stores=data.stores||[];
    const devices=stores.reduce((n,s)=>n+s.devicesCount,0);
    const active=stores.filter(s=>s.status==="active").length;
    app.innerHTML=`<div class="pz-board">
      <header><nav>
        <a href="/" class="pz-brand"><b>PZ</b>PayZina</a>
        <a href="/" aria-current="page">${icon('grid')} لوحة التحكم</a>
        <button id="directoryBtn">${icon('key')} إدارة التراخيص والعملاء</button>
        <button id="opsBtn">${icon("devices")} مركز المتابعة</button>
        <span class="pz-state active">متصل</span>
        <button id="logout">${icon('exit')} خروج</button>
      </nav></header>
      <main>
        <div class="pz-head">
          <div><h1>المتاجر المسجلة</h1>آخر تحديث &nbsp; ${boardDate(data.generatedAt)}</div>
          <button id="approvals">${icon("devices")} طلبات الاسترجاع<span></span></button>
          <button id="webPerf">مراقبة الأداء</button>
          <button id="refresh">${icon('refresh')} تحديث البيانات</button>
          <button id="licenses">${icon('key')} سيريالات الكمبيوتر</button>
        </div>
        <section class="pz-stats">
          ${boardCard('shop','إجمالي المتاجر',stores.length)}
          ${boardCard('active','المتاجر النشطة',active)}
          ${boardCard('devices','الأجهزة المسجلة',devices)}
          ${boardCard('link','متاجر مرتبطة بأجهزة',stores.filter(s=>s.devicesCount>0).length)}
        </section>
        <section id="r2-usage" role="status">جارٍ قراءة مساحة R2…</section>
        <section class="pz-list">
          <div class="pz-tools">
            <h2>دليل المتاجر</h2><span id="result-count"></span>
            <label>${icon('search')}<input type="search" id="search" aria-label="بحث عن متجر" placeholder="ابحث باسم المتجر أو معرّفه"></label>
            <select id="status" aria-label="الحالة"><option value="all">كل الحالات</option><option value="active">نشط</option><option value="archived">مؤرشف</option><option value="pending">قيد التسجيل</option></select>
            <select id="sort" aria-label="ترتيب المتاجر"><option value="updated">الأحدث تحديثًا</option><option value="name">الاسم</option><option value="products">عدد المنتجات</option></select>
          </div>
          <div class="pz-scroll"><table><thead><tr><th>المتجر ومعرّفه</th><th>الحالة</th><th>المستخدمون</th><th>الأجهزة</th><th>المنتجات*</th><th>العملاء*</th><th>آخر اتصال للهاتف</th><th>آخر تحديث</th><th></th></tr></thead><tbody id="stores-body"></tbody></table></div>
          <footer>* أعداد المنتجات والعملاء من آخر نسخة سحابية وقد تختلف عن البيانات المحلية.</footer>
        </section>
      </main></div>`;
    showStorage(document.getElementById("r2-usage"));
    bindShell(()=>renderDashboard());
    document.getElementById("licenses").onclick = openLicenseIssuer;
    bindApprovals();
    document.getElementById("directoryBtn").onclick=openDirectory;
    document.getElementById("opsBtn").onclick=()=>window.openOperations();
    const body=document.getElementById("stores-body");
    const draw=()=>{
      const q=document.getElementById("search").value.toLowerCase(), st=document.getElementById("status").value, sort=document.getElementById("sort").value;
      const list=stores.filter(s=>(`${s.display_name||""} ${s.store_key||""} ${s.store_id}`).toLowerCase().includes(q)&&(st==="all"||s.status===st));
      list.sort((a,b)=>sort==="name"?(a.display_name||"").localeCompare(b.display_name||"","ar"):sort==="products"?(b.metrics.products||0)-(a.metrics.products||0):new Date(b.updated_at||0)-new Date(a.updated_at||0));
      document.getElementById("result-count").textContent=fmt(list.length);
      body.innerHTML=list.map(boardRow).join("") || '<tr><td colspan="9">لا توجد متاجر مطابقة.</td></tr>';
      body.querySelectorAll("tr[data-id]").forEach(row=>row.addEventListener("click",()=>renderDetail(row.dataset.id)));
    };
    ["search","status","sort"].forEach((id,i)=>{if(filters[i]!=null)document.getElementById(id).value=filters[i];});
    ["search","status","sort"].forEach(id=>document.getElementById(id).addEventListener(id==="search"?"input":"change",draw));
    draw();
    refreshTimer=setInterval(()=>{if(document.querySelector(".pz-board") && !document.querySelector(".pz-board input:focus, .pz-board select:focus, dialog[open]") && !document.querySelector(".connections-page, .licenseIssuer"))renderDashboard();},60000);
  } catch(error) {
    if(error.code === "MFA_SETUP_REQUIRED") return renderMfaSetup();
    renderLogin(error.message);
  }
}

async function renderConnections() {
  if (refreshTimer) clearInterval(refreshTimer);
  app.innerHTML='<div class="loading-screen">جارٍ تحميل بيانات الاتصال والمزامنة...</div>';
  try {
    const data=await api("/api/connections");
    const devices=data.devices||[], events=data.recentSyncEvents||[];
    const active=devices.filter(x=>x.status==="active"||x.status==="approved").length;
    const pending=devices.filter(x=>x.status==="pending").length;
    app.innerHTML=`<div class="app-shell"><main class="main-area"><header class="topbar"><div><span class="eyebrow">مركز المراقبة</span><h2>الاتصال والمزامنة</h2></div><div class="top-actions"><span class="live"><i></i> متصل</span><button id="refresh" class="ghost">تحديث</button><button id="logout" class="ghost">خروج</button></div></header><div class="content connections-page"><div class="page-heading"><div><h1>حالة الاتصال والمزامنة</h1><p class="muted">متابعة الأجهزة وآخر أحداث المزامنة المسجلة سحابياً.</p></div><span class="updated">آخر قراءة: ${dt(data.generatedAt)}</span></div><section class="metric-grid">${metric("إجمالي الأجهزة",devices.length)}${metric("أجهزة نشطة",active)}${metric("أجهزة قيد التسجيل",pending)}${metric("أحداث المزامنة المعروضة",events.length)}</section><section class="panel"><div class="panel-heading"><div><h2>الأجهزة والاتصال</h2><p class="muted">بيانات قراءة فقط من سجل الأجهزة السحابي.</p></div></div><div class="filters"><input id="connection-search" placeholder="ابحث باسم المتجر أو معرّف الجهاز..."></div><div class="table-wrap"><table><thead><tr><th>المتجر</th><th>الجهاز</th><th>النظام</th><th>إصدار التطبيق</th><th>الحالة</th><th>آخر اتصال</th></tr></thead><tbody id="connections-devices"></tbody></table></div></section><section class="panel"><h2>أحدث أحداث المزامنة</h2><div class="table-wrap"><table><thead><tr><th>المتجر</th><th>الحدث</th><th>الكيان</th><th>معرّف الكيان</th><th>وقت الاستقبال</th><th>وقت التطبيق</th></tr></thead><tbody>${events.length?events.map(x=>`<tr><td>${esc(x.storeName)}</td><td>${esc(x.eventType)}</td><td>${esc(x.entityType)}</td><td><code>${esc(x.entityId||"—")}</code></td><td>${dt(x.receivedAt)}</td><td>${x.appliedAt?dt(x.appliedAt):"لم يطبق بعد"}</td></tr>`).join(""):'<tr><td colspan="6">لا توجد أحداث مزامنة مسجلة.</td></tr>'}</tbody></table></div></section></div></main>`;
    const deviceBody=document.getElementById("connections-devices");
    const draw=()=>{
      const q=document.getElementById("connection-search").value.toLowerCase();
      const filtered=devices.filter(x=>`${x.storeName||""} ${x.deviceId||""} ${x.platform||""}`.toLowerCase().includes(q));
      deviceBody.innerHTML=filtered.length?filtered.map(x=>`<tr><td>${esc(x.storeName)}</td><td><code>${esc((x.deviceId||"").slice(0,14))}…</code></td><td>${esc(x.platform)}</td><td>${esc(x.appVersion)}</td><td><span class="status ${esc(x.status)}">${esc(statusText(x.status))}</span></td><td>${dt(x.lastSeenAt)}</td></tr>`).join(""):'<tr><td colspan="6">لا توجد أجهزة مطابقة للبحث.</td></tr>';
    };
    document.getElementById("connection-search").addEventListener("input",draw);
    draw();
    bindShell(renderConnections);
    refreshTimer=setInterval(()=>{if(document.querySelector(".connections-page"))renderConnections();},60000);
  } catch(error) { renderLogin(error.message); }
}

function recoveryPanel(storeId){
  const form=document.getElementById('windows-recovery');
  const input=form.elements.password;
  const status=form.querySelector('[role=status]');
  const save=form.querySelector('[type=submit]');
  const disable=form.querySelector('[data-disable]');
  const reveal=form.querySelector('[data-reveal]');
  const controls=form.querySelector('fieldset');
  function visible(show){
    input.type=show?'text':'password';
    reveal.textContent=show?'إخفاء':'إظهار';
  }
  reveal.onclick=()=>visible(input.type==='password');
  form.querySelector('[data-generate]').onclick=()=>{
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    input.value=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>alphabet[b&63]).join('');
    visible(true);
    input.select();
    status.textContent='انسخ الكلمة واحفظها في مكان آمن قبل الحفظ. لن تُعرض مرة أخرى.';
  };
  async function submit(action){
    controls.disabled=true;
    status.textContent='جارٍ التحقق…';
    try{
      const {enabled}=await api('/api/stores/'+encodeURIComponent(storeId)+'/windows-recovery',{
        method:'POST',body:JSON.stringify({action,password:action==='set'?input.value:undefined})
      });
      form.reset();visible(false);
      save.textContent=enabled?'تغيير كلمة السر':'تعيين كلمة السر';
      disable.hidden=!enabled;
      status.textContent=action==='status'?(enabled?'الاسترجاع مفعّل لهذا المتجر.':'لم تُعيّن كلمة سر لهذا المتجر بعد.'):
        (enabled?'حُفظت كلمة الاسترجاع وأُلغيت طلبات الاسترجاع بكلمة السر السابقة.':'أُلغي الاسترجاع بكلمة السر. تظل موافقة الهاتف متاحة.');
      controls.disabled=false;
    }catch(e){
      controls.disabled=action==='status';
      status.textContent=e.message;
    }
  }
  form.onsubmit=e=>{
    e.preventDefault();
    if([...input.value.trim()].length<14){status.textContent='أدخل 14 حرفًا على الأقل.';return;}
    if(disable.hidden||confirm('تغيير كلمة السر وإبطال الطلبات المعلّقة بهذه الطريقة؟'))submit('set');
  };
  disable.onclick=()=>{if(confirm('إلغاء كلمة سر الاسترجاع لهذا المتجر؟'))submit('disable');};
  submit('status');
}

async function renderDetail(id) {
  if (refreshTimer) clearInterval(refreshTimer);
  app.innerHTML='<div class="loading-screen">جارٍ تحميل ملف المتجر...</div>';
  try {
    const d=await api("/api/stores/"+encodeURIComponent(id)); const s=d.store,m=d.metrics;
    const rows=(items,heads,render)=>`<div class="table-wrap"><table><thead><tr>${heads.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${items.length?items.map(render).join(""):`<tr><td class="pz-empty" colspan="${heads.length}">لا توجد سجلات لعرضها</td></tr>`}</tbody></table></div>`;
    app.innerHTML=`<main class="detail-page"><button id="back" class="back">${icon("grid")} العودة إلى المتاجر</button><div class="page-heading"><div><p class="eyebrow">${icon("shop")} ملف المتجر</p><h1>${esc(s.display_name||s.store_key)}</h1><code dir="ltr">${esc(s.store_id)}</code></div><span class="status ${esc(s.status)}">${esc(statusText(s.status))}</span></div><section class="metric-grid">${metric("المستخدمون",d.users.length)}${metric("الأجهزة",d.devices.length)}${metric("المنتجات النشطة",m.activeProducts,"من اللقطة السحابية")}${metric("المنتجات غير النشطة",m.inactiveProducts,"من اللقطة السحابية")}${metric("إجمالي المنتجات",m.products,"من اللقطة السحابية")}${metric("العملاء",m.customers,"من اللقطة السحابية")}${metric("المبيعات",m.sales,"سجلات في اللقطة")}${metric("الديون",m.debtors)}${metric("المصاريف",m.expenses)}${metric("المرتجعات",m.returns)}</section><section class="panel"><h2>${icon("shop")} هوية المتجر والاتصال</h2><div class="facts"><div><span>معرّف المتجر</span><b>${esc(s.store_id)}</b></div><div><span>معرّف التثبيت</span><b>${esc(s.installation_id)}</b></div><div><span>تاريخ التسجيل</span><b>${dt(s.registered_at)}</b></div><div><span>آخر تحديث للسجل</span><b>${dt(s.updated_at)}</b></div><div><span>آخر تحديث للّقطة</span><b>${dt(m.snapshotUpdatedAt)}</b></div><div><span>آخر تسلسل مطبق</span><b>${fmt(d.syncState?.last_applied_sequence)}</b></div></div><p class="notice">الأعداد تعكس آخر لقطة سحابية معروفة، ولا تمثل بالضرورة العدد الحالي في PostgreSQL المحلي لدى العميل.</p></section><section class="panel"><h2>${icon("devices")} الأجهزة وآخر اتصال للهاتف</h2>${rows(d.devices,["الجهاز","النظام","الإصدار","الحالة","آخر اتصال"],x=>`<tr><td>${esc((x.deviceId||"").slice(0,12))}…</td><td>${esc(x.platform)}</td><td>${esc(x.appVersion)}</td><td>${esc(statusText(x.status))}</td><td>${dt(x.lastSeenAt)}</td></tr>`)}</section><form class="panel" id="windows-recovery" autocomplete="off">
  <h2>${icon("key")} كلمة سر استرجاع اعتماد Windows</h2>
  <p class="muted">خاصة بهذا المتجر عند تعذّر الوصول إلى هاتف المالك. استخدم كلمة فريدة من 14 إلى 128 حرفًا. بعد 5 محاولات خاطئة يتوقف الاسترجاع بكلمة السر لمدة 15 دقيقة.</p>
  <fieldset disabled>
    <input aria-label="كلمة سر الاسترجاع الجديدة" type="password" dir="auto" name="password" autocomplete="new-password" required minlength="14" maxlength="128">
    <button type="button" data-reveal>إظهار</button>
    <button type="button" data-generate>توليد كلمة قوية</button>
    <button type="submit" class="primary">تعيين كلمة السر</button>
    <button type="button" data-disable hidden>إلغاء كلمة السر</button>
  </fieldset>
  <div role="status"></div>
</form>
<section class="panel"><h2>${icon("key")} استعادة كلمة مرور مؤقتة</h2><p class="muted">يُنشئ النظام كلمة مؤقتة للحساب المحدد. لا يعمل الطلب إلا عندما يكون كمبيوتر المتجر متصلاً ويستقبل المزامنة.</p><form id="password-reset-form" class="filters"><select name="sourceUserId" required><option value="">اختر حساب المستخدم</option>${d.users.filter(x=>x.active&&x.id).map(x=>`<option value="${esc(x.id)}">${esc(x.username)} — ${esc(x.displayName)}</option>`).join("")}</select><button class="primary" type="submit">إنشاء كلمة مؤقتة</button></form><div id="password-reset-result" class="notice" hidden></div></section><section class="panel"><h2>${icon("grid")} حسابات المستخدمين</h2>${rows(d.users,["اسم المستخدم","الاسم الظاهر","الحالة","آخر مزامنة"],x=>`<tr><td>${esc(x.username)}</td><td>${esc(x.displayName)}</td><td>${x.active?"نشط":"موقوف"}</td><td>${dt(x.syncedAt)}</td></tr>`)}</section><section class="panel"><h2>${icon("refresh")} آخر أحداث المزامنة</h2>${rows(d.recentSyncEvents,["الحدث","الكيان","معرّف الكيان","استُقبل","طُبّق"],x=>`<tr><td>${esc(x.eventType)}</td><td>${esc(x.entityType)}</td><td>${esc(x.entityId)}</td><td>${dt(x.receivedAt)}</td><td>${dt(x.appliedAt)}</td></tr>`)}</section></main>`;
    document.getElementById("back").addEventListener("click",renderDashboard);
    recoveryPanel(id);
    document.getElementById("password-reset-form").addEventListener("submit",async event=>{
      event.preventDefault();
      const form=event.currentTarget,button=form.querySelector("button"),result=document.getElementById("password-reset-result");
      button.disabled=true;button.textContent="جارٍ إنشاء الطلب...";
      result.hidden=true;
      try{
        const body=await api(`/api/stores/${encodeURIComponent(id)}/password-reset`,{
          method:"POST",body:JSON.stringify({sourceUserId:new FormData(form).get("sourceUserId")})
        });
        result.innerHTML=`تم إنشاء كلمة المرور المؤقتة للحساب <b>${esc(body.data.username)}</b>. سلّمها للمستخدم الآن: <code dir="ltr">${esc(body.data.temporaryPassword)}</code><br>يجب تغييرها بعد الدخول. صلاحيتها 30 دقيقة، ويجب أن يكون كمبيوتر المحل متصلاً ليطبق الطلب.`;
        result.hidden=false;
      }catch(error){result.textContent=error.message;result.hidden=false;}
      finally{button.disabled=false;button.textContent="إنشاء كلمة مؤقتة";}
    });
  } catch(error) { renderDashboard(); alert(error.message); }
}
(async()=>{try{const state=await api("/api/me");if(state.setupRequired)renderMfaSetup();else if(state.authenticated)renderDashboard();else renderLogin();}catch{renderLogin();}})();
function openDirectory(){
  const labels={desktop:'تشغيل البرنامج',phone:'ربط الهاتف',backup:'النسخ السحابي'};
  const dlg=document.createElement('dialog');
  dlg.className='licenseIssuer directory';
  dlg.setAttribute('aria-label','إدارة التراخيص والعملاء');
  dlg.innerHTML=`<header><h2>${icon("key")} إدارة التراخيص والعملاء</h2><button class="soft" id="exit">إغلاق</button></header>
    <form id="lookup"><input type="search" maxlength="120" aria-label="بحث" placeholder="معرّف الجهاز، العميل، المحل أو الهاتف">
    <label><input type="checkbox"> طلبات النقل المفتوحة</label><button>${icon("search")} بحث</button></form>
    <div role="status"></div><div id="records"></div>`;
  document.body.append(dlg);
  dlg.onclose=()=>dlg.remove();
  dlg.showModal();
  const $=s=>dlg.querySelector(s), box=$('#records'), status=$('[role=status]');
  const call=data=>api('/api/desktop-license/manage',{method:'POST',body:JSON.stringify(data)});
  let device,query='',pending=false,page=0,busy=false;
  $('#exit').onclick=()=>dlg.close();
  async function run(task){
    if(busy)return;
    busy=true;
    status.textContent='جارٍ التنفيذ…';
    box.inert=true;
    try{await task();if(status.textContent==='جارٍ التنفيذ…')status.textContent='';}
    catch(e){status.textContent=e.message;}
    finally{box.inert=false;busy=false;}
  }
  function pager(index,more,load){
    if(!index&&!more)return;
    const nav=document.createElement('footer');
    nav.innerHTML=`<button class="soft" ${index?'':'disabled'}>السابق</button> صفحة ${index+1} <button class="soft" ${more?'':'disabled'}>التالي</button>`;
    nav.firstElementChild.onclick=()=>run(()=>load(index-1));
    nav.lastElementChild.onclick=()=>run(()=>load(index+1));
    box.append(nav);
  }
  $('#lookup').onsubmit=e=>{
    e.preventDefault();
    run(async()=>{
      query=$('[type=search]').value.trim();
      pending=$('[type=checkbox]').checked;
      await list(0);
    });
  };
  async function list(index){
    const {devices,more}=await call({action:'search',query,pending,page:index});
    page=index;
    $('#lookup').hidden=false;
    box.innerHTML=devices.map(d=>`<button class="device">
      <strong>${icon("devices")} ${esc(d.reported_shop||d.shop||d.customer||d.computer_name||'بانتظار مزامنة اسم المحل')}</strong>
      <span>${esc(d.shop?d.customer:'')} <bdi>${esc(d.phone)}</bdi></span>
      <code dir="ltr">${esc(d.device_code)}</code>
      <small>${d.computer_name?esc(d.computer_name)+" · ":""}${Object.keys(d.licenses).map(k=>`<b class="pz-entitlement">${esc(labels[k])}</b>`).join(' ')}${d.pending?' · طلب نقل مفتوح':''}</small>
      </button>`).join('')||'<p>لا توجد أجهزة مطابقة. تظهر التراخيص بعد ارتباطها بجهاز.</p>';
    box.querySelectorAll('.device').forEach((btn,i)=>btn.onclick=()=>run(async()=>{
      device=devices[i].device_code;
      await details();
    }));
    pager(page,more,list);
  }
  async function details(index=0){
    const {client:c,history,more}=await call({action:'details',device,page:index});
    $('#lookup').hidden=true;
    const products=Object.keys(c.licenses);
    box.innerHTML=`<header><button id="backList" class="soft">الرجوع للأجهزة</button><code dir="ltr">${esc(device)}</code></header>
      <section class="installationInfo">
        ${icon("devices")}
        ${c.installation_id?`<strong>${esc(c.reported_shop||'اسم المحل غير محدد')}</strong>
        <div>الكمبيوتر · <bdi>${esc(c.computer_name)}</bdi> · PayZina ${esc(c.app_version)}</div>
        <div>معرّف التثبيت · <bdi>${esc(c.installation_id)}</bdi></div>
        <small>آخر تحديث للبيانات · ${esc(dt(c.reported_at))}</small>
        ${c.linked_store_id?'<button id="linkedShop" class="soft">فتح ملف المحل</button>':''}`
        :'افتح نسخة Windows المحدّثة على هذا الجهاز مع اتصال بالإنترنت لمزامنة اسم المحل تلقائيًا.'}
      </section>
      <section class="deviceHealth"><header><h3>الأداء والأمان</h3><button type="button" id="healthRefresh" class="soft">تحديث</button></header><div id="healthData" aria-live="polite"></div></section>
      <form id="profile">
      <label>اسم العميل<input name="customer" maxlength="100" value="${esc(c.customer)}"></label>
      <label>اسم المحل اليدوي<input name="shop" maxlength="120" value="${esc(c.shop)}"></label>
      <label>الهاتف<input type="tel" dir="ltr" name="phone" maxlength="30" value="${esc(c.phone)}"></label>
      <label>ملاحظات<textarea name="notes" maxlength="1000">${esc(c.notes)}</textarea></label>
      <button>حفظ البيانات</button></form>
      <h3>تراخيص الجهاز</h3>
      ${Object.entries(labels).map(([k,label])=>{
        const l=c.licenses[k];
        return `<div class="feature"><b>${icon({desktop:'devices',phone:'link',backup:'cloud'}[k])} ${label}</b>${l?`<span>الإصدار · ${esc(dt(l.issued))}<br>${l.kind==='online'?'التفعيل':'الربط دون إنترنت'} · ${esc(dt(l.activated))}</span>
        <button data-product="${k}">إعادة إصدار</button>`:'<span>غير مسجّل</span>'}</div>`;
      }).join('')}
      <div id="certificate" hidden><label>سيريال الجهاز المحدد<textarea readonly dir="ltr"></textarea></label><button id="copy">نسخ السيريال</button> <button class="soft" id="hide">إخفاء</button></div>
      <details><summary>تسجيل طلب نقل ترخيص</summary>
      <p>للمراجعة فقط. يبقى التفعيل القديم صالحًا، ولا يتم تفعيل الجهاز الجديد تلقائيًا.</p>
      <form id="transfer"><select name="product" aria-label="الترخيص">${products.map(k=>`<option value="${k}">${labels[k]}</option>`).join('')}</select>
      <input name="target" aria-label="معرّف الجهاز الجديد" dir="ltr" placeholder="PZ-…" required maxlength="42"><button>تسجيل الطلب</button></form></details>
      <h3>سجل إعادة الإصدار والنقل</h3>
      ${history.map(h=>`<div class="feature"><b>${labels[h.product]}</b><span>${h.action==='reissue'?'إعادة إصدار':(h.closed_at?'طلب مغلق':'طلب مفتوح')+' ← <bdi>'+esc(h.target)+'</bdi>'}<br>${esc(dt(h.created_at))} · ${esc(h.actor)}</span>
        ${h.target&&!h.closed_at?`<button data-close="${esc(h.id)}" class="soft">إغلاق الطلب</button>`:''}</div>`).join('')||'<p>لا توجد عمليات مسجّلة بعد.</p>'}`;
    if(c.linked_store_id)$('#linkedShop').onclick=()=>{dlg.close();renderDetail(c.linked_store_id);};
    const loadHealth=()=>showDeviceHealth($('#healthData'),device);
    $('#healthRefresh').onclick=loadHealth;
    void loadHealth();
    $('#backList').onclick=()=>run(()=>list(page));
    $('#profile').onsubmit=e=>{
      e.preventDefault();
      run(async()=>{
        await call({action:'save',device,...Object.fromEntries(new FormData($('#profile')))});
        status.textContent='تم حفظ بيانات العميل.';
      });
    };
    const hide=()=>{$('#certificate textarea').value='';$('#certificate').hidden=true;};
    $('#hide').onclick=hide;
    $('#copy').onclick=async()=>{
      const field=$('#certificate textarea');field.select();
      try{await navigator.clipboard.writeText(field.value);status.textContent='تم النسخ.';}
      catch{status.textContent='اضغط Ctrl+C للنسخ.';}
    };
    box.querySelectorAll('[data-product]').forEach(btn=>btn.onclick=()=>{
      const product=btn.dataset.product;
      if(!confirm('هل تحققت من هوية العميل وتريد إعادة إصدار ترخيص '+labels[product]+' لهذا الجهاز؟'))return;
      run(async()=>{
        hide();
        const {serial}=await call({action:'reissue',device,product});
        $('#certificate textarea').value=serial;
        $('#certificate').hidden=false;
        $('#certificate').scrollIntoView({block:'nearest'});
        status.textContent='انسخ السيريال قبل مغادرة الصفحة.';
        if(!index){
          const entry=document.createElement('p');
          entry.textContent='إعادة إصدار · '+labels[product]+' · الآن';
          box.querySelector('h3:last-of-type').after(entry);
        }
      });
    });
    $('#transfer').onsubmit=e=>{
      e.preventDefault();
      run(async()=>{
        const form=$('#transfer').elements;
        await call({action:'transfer',device,target:form.target.value.trim().toUpperCase(),product:form.product.value});
        await details();
        status.textContent='سُجّل الطلب للمراجعة.';
      });
    };
    box.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>{
      if(confirm('إغلاق الطلب دون تغيير أي ترخيص؟'))run(async()=>{
        await call({action:'close',device,id:btn.dataset.close});
        await details(index);
      });
    });
    pager(index,more,details);
  }
  run(()=>list(0));
}

async function showDeviceHealth(panel,device){
  panel.textContent='جارٍ تحميل أحدث تقرير…';
  try{
    const {at,report:r}=await api('/api/device-health?device='+encodeURIComponent(device));
    if(!r){
      panel.textContent='لم يصل تقرير بعد. يلزم تشغيل نسخة Windows المحدّثة والمفعّلة مع اتصال بالإنترنت.';
      return;
    }
    const age=Math.max(0,Math.floor((Date.now()-Date.parse(at))/60000));
    const {api:http,sql,sync}=r.totals;
    const peak=Math.max(1,...r.traffic);
    const bars=r.traffic.map((n,index)=>{
      const height=Math.max(1,Math.round(n*48/peak));
      return `<rect x="${index*10}" y="${50-height}" width="7" height="${height}" rx="1"><title>قبل ${59-index} دقيقة من التقرير · ${fmt(n)} طلب</title></rect>`;
    }).join('');
    const cards=[
      ['طلبات الخادم',http.count,'بطيئة',http.slow],
      ['استعلامات القاعدة',sql.count,'أخطاء',sql.errors],
      ['أخطاء الخادم والانقطاع',http.errors,'بلاغات الواجهة',r.events.renderer||0],
      ['دخول مرفوض',r.events.login||0,'تجاوز الحد 429',r.events.limited||0],
      ['رفض الصلاحية 403',r.events.forbidden||0,'طلبات أخرى 401',r.events.unauthorized||0],
      ['مزامنة الهاتف',sync.count,'فشل',sync.errors]
    ];
    const cells=cards.map(([title,n,sub,value])=>`<article>${title}<strong>${fmt(n)}</strong><small>${sub} · ${fmt(value)}</small></article>`).join('');
    const rows=r.items.map(i=>`<tr><td dir="ltr">${esc(i.name)}</td>${['count','avg','p95','max','slow','errors'].map(k=>'<td>'+fmt(i[k])+'</td>').join('')}</tr>`).join('');
    panel.innerHTML=`<p>${age>30?'⚠ تقرير قديم · ':''}آخر وصول ${esc(dt(at))} · آخر ساعة أو منذ تشغيل الخادم · يُرسل كل 15 دقيقة</p>
      <div class="deviceStats">${cells}</div>
      <svg class="deviceTraffic" viewBox="0 0 600 52" role="img" aria-label="الطلبات في الدقيقة خلال آخر ساعة، الأحدث على اليمين">${bars}</svg>
      <small>الطلبات بالدقيقة · الأحدث على اليمين · مدة تشغيل الخادم ${fmt(Math.floor(r.uptime/60))} دقيقة</small>
      <p>ذروة الطلبات في الدقيقة ${fmt(Math.max(...r.traffic))} · قيد التنفيذ ${fmt(r.active)} · ذاكرة الخادم ${fmt(r.rss)} MB · تأخر حلقة الأحداث P95 منذ التشغيل ${fmt(r.lag)} ملث</p>
      <p>اتصالات PostgreSQL المشغولة ${fmt(r.busy)} من ${fmt(r.capacity)} · في الانتظار ${fmt(r.waiting)} · استعلامات بطيئة ${fmt(sql.slow)}</p>
      <details><summary>مصادر البطء وأزمنة الاستجابة</summary>
      <p>أعلى 10 عمليات في كل فئة حسب إجمالي الوقت. الزمن بالمللي ثانية وP95 تقديري. حد البطء 200 للاستعلام و500 للطلبات والمزامنة.</p>
      <div class="table-wrap"><table><thead><tr><th>العملية</th><th>العدد</th><th>المتوسط</th><th>P95</th><th>الأقصى</th><th>بطيئة</th><th>أخطاء</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${rows?'':'لا توجد عمليات في الفترة.'}</details>`;
  }catch{panel.textContent='تعذر قراءة التقرير. تحقق من جلسة المسؤول واتصال التخزين.'}
}

const app = document.getElementById("app");
let refreshTimer = null;
const fmt = value => value == null ? "—" : new Intl.NumberFormat("ar-DZ").format(value);
const dt = value => value ? new Date(value).toLocaleString("ar-DZ") : "لم يسجل";
const statusText = value => ({active:"نشط",archived:"مؤرشف",pending:"قيد التسجيل",approved:"مقبول",rejected:"مرفوض"}[value] || value || "غير معروف");
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
async function api(path, options={}) {
  const response = await fetch(path, {cache:"no-store", ...options, headers:{"content-type":"application/json", ...(options.headers||{})}});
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
    <h2>إصدار سيريال لجهاز واحد</h2>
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
  try{
    const response=await fetch('/api/r2-usage',{cache:'no-store'});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(data.connected===false){
      panel.textContent='النسخ السحابية · لم تُربط حاوية R2 بعد';
      return;
    }
    if(!Number.isSafeInteger(data.total)||!Number.isSafeInteger(data.count))throw Error();
    const gb=data.total/1e9;
    const used=gb>=1?gb.toFixed(2)+' GB':(data.total/1e6).toFixed(2)+' MB';
    panel.dataset.level=gb>=8?'danger':gb>=7?'warning':'normal';
    panel.innerHTML='<strong>النسخ السحابية · R2</strong><span>'+data.count+' نسخة</span>'+
      '<progress aria-label="المساحة المستخدمة من حد الرفع" max="9000000000" value="'+data.total+'"></progress>'+
      '<bdi dir="ltr">'+used+' / 9 GB</bdi><span></span>';
    panel.lastElementChild.textContent=gb>=9?'توقف الرفع عند حد الأمان':gb>=8?'اقترب التخزين من حد الإيقاف':gb>=7?'راجع المساحة المتبقية':'حد الرفع للحاوية';
  }catch{panel.textContent='تعذّر قراءة مساحة R2 حاليًا';}
}

async function renderDashboard() {
  if (refreshTimer) clearInterval(refreshTimer);
  app.innerHTML='<div class="loading-screen">جارٍ جلب بيانات المتاجر...</div>';
  try {
    const data=await api("/api/stores"); const stores=data.stores||[];
    const devices=stores.reduce((n,s)=>n+s.devicesCount,0);
    const active=stores.filter(s=>s.status==="active").length;
    app.innerHTML=`<div class="app-shell admin-layout"><aside class="admin-sidebar" aria-label="التنقل الرئيسي"><a class="admin-brand" href="/"><span class="brand-mark">PZ</span><span><b>PayZina</b><small>لوحة الإدارة</small></span></a><div class="sidebar-caption">مساحة العمل</div><a class="side-link active" href="/" aria-current="page"><span class="side-icon">▦</span> لوحة التحكم</a><div class="sidebar-bottom"><span class="sidebar-status"><i></i> الخدمة متصلة</span><small>إدارة آمنة ومركزية</small></div></aside><main class="main-area"><header class="topbar"><div class="topbar-title"><span class="eyebrow">مساحة الإدارة</span><h2>نظرة عامة</h2></div><div class="top-actions"><span class="live"><i></i> متصل</span><button id="licenses" class="ghost">سيريالات الكمبيوتر</button><button id="refresh" class="ghost">↻ <span>تحديث البيانات</span></button><button id="logout" class="ghost">خروج</button></div></header><div class="content"><div class="page-heading"><div><span class="section-kicker">ملخص النظام</span><h1>المتاجر المسجلة</h1><p class="muted">تابع المتاجر والأجهزة ومؤشرات المزامنة السحابية من مكان واحد.</p></div><span class="updated">آخر قراءة: ${dt(data.generatedAt)}</span></div><button class="ghost" id="directoryBtn">إدارة التراخيص والعملاء</button><section id="r2-usage" role="status">جارٍ قراءة مساحة R2…</section><section class="metric-grid">${metric("إجمالي المتاجر",stores.length)}${metric("متاجر نشطة",active)}${metric("الأجهزة المسجلة",devices)}${metric("متاجر لها أجهزة",stores.filter(s=>s.devicesCount>0).length)}</section><section class="panel"><div class="panel-heading"><div><h2>دليل المتاجر</h2><p class="muted">اضغط على أي متجر لعرض ملفه التشخيصي.</p></div><span id="result-count" class="count">${fmt(stores.length)} متجر</span></div><div class="filters"><input id="search" placeholder="ابحث بالاسم أو Store ID..."><select id="status"><option value="all">كل الحالات</option><option value="active">نشط</option><option value="archived">مؤرشف</option><option value="pending">قيد التسجيل</option></select><select id="sort"><option value="updated">الأحدث تحديثاً</option><option value="name">الاسم</option><option value="products">عدد المنتجات</option></select></div><div class="table-wrap"><table><thead><tr><th>المتجر</th><th>Store ID</th><th>الحالة</th><th>المستخدمون</th><th>الأجهزة</th><th>إجمالي المنتجات*</th><th>العملاء*</th><th>آخر اتصال هاتف</th><th>آخر تحديث</th></tr></thead><tbody id="stores-body"></tbody></table></div><p class="notice">* أعداد المنتجات والعملاء مأخوذة من آخر لقطة سحابية، وليست قراءة مباشرة من قاعدة PostgreSQL المحلية لدى العميل.</p></section></div></main>`;
    showStorage(document.getElementById("r2-usage"));
    bindShell(()=>renderDashboard());
    document.getElementById("licenses").onclick = openLicenseIssuer;
    document.getElementById("directoryBtn").onclick=openDirectory;
    const body=document.getElementById("stores-body");
    const draw=()=>{
      const q=document.getElementById("search").value.toLowerCase(), st=document.getElementById("status").value, sort=document.getElementById("sort").value;
      const list=stores.filter(s=>(`${s.display_name||""} ${s.store_key||""} ${s.store_id}`).toLowerCase().includes(q)&&(st==="all"||s.status===st));
      list.sort((a,b)=>sort==="name"?(a.display_name||"").localeCompare(b.display_name||"","ar"):sort==="products"?(b.metrics.products||0)-(a.metrics.products||0):new Date(b.updated_at||0)-new Date(a.updated_at||0));
      document.getElementById("result-count").textContent=`${fmt(list.length)} متجر`;
      body.innerHTML=list.map(s=>`<tr class="clickable" data-id="${esc(s.store_id)}"><td><b>${esc(s.display_name||s.store_key||"متجر بلا اسم")}</b></td><td><code>${esc(s.store_id.slice(0,13))}…</code></td><td><span class="status ${esc(s.status)}">${esc(statusText(s.status))}</span></td><td>${fmt(s.usersCount)}</td><td>${fmt(s.devicesCount)}</td><td>${fmt(s.metrics.products)}</td><td>${fmt(s.metrics.customers)}</td><td>${dt(s.lastPhoneSeenAt)}</td><td>${dt(s.updated_at)}</td></tr>`).join("");
      body.querySelectorAll("tr[data-id]").forEach(row=>row.addEventListener("click",()=>renderDetail(row.dataset.id)));
    };
    ["search","status","sort"].forEach(id=>document.getElementById(id).addEventListener(id==="search"?"input":"change",draw));
    draw();
    refreshTimer=setInterval(()=>{if(document.querySelector(".app-shell") && !document.querySelector(".connections-page, .licenseIssuer"))renderDashboard();},60000);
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

async function renderDetail(id) {
  if (refreshTimer) clearInterval(refreshTimer);
  app.innerHTML='<div class="loading-screen">جارٍ تحميل ملف المتجر...</div>';
  try {
    const d=await api("/api/stores/"+encodeURIComponent(id)); const s=d.store,m=d.metrics;
    const rows=(items,heads,render)=>`<div class="table-wrap"><table><thead><tr>${heads.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${items.map(render).join("")}</tbody></table></div>`;
    app.innerHTML=`<main class="detail-page"><button id="back" class="back">← العودة إلى المتاجر</button><div class="page-heading"><div><p class="eyebrow">ملف المتجر</p><h1>${esc(s.display_name||s.store_key)}</h1><code>${esc(s.store_id)}</code></div><span class="status ${esc(s.status)}">${esc(statusText(s.status))}</span></div><section class="metric-grid">${metric("المستخدمون",d.users.length)}${metric("الأجهزة",d.devices.length)}${metric("المنتجات النشطة",m.activeProducts,"من اللقطة السحابية")}${metric("المنتجات غير النشطة",m.inactiveProducts,"من اللقطة السحابية")}${metric("إجمالي المنتجات",m.products,"من اللقطة السحابية")}${metric("العملاء",m.customers,"من اللقطة السحابية")}${metric("المبيعات",m.sales,"سجلات في اللقطة")}${metric("الديون",m.debtors)}${metric("المصاريف",m.expenses)}${metric("المرتجعات",m.returns)}</section><section class="panel"><h2>هوية المتجر والاتصال</h2><div class="facts"><div><span>معرّف المتجر</span><b>${esc(s.store_id)}</b></div><div><span>معرّف التثبيت</span><b>${esc(s.installation_id)}</b></div><div><span>تاريخ التسجيل</span><b>${dt(s.registered_at)}</b></div><div><span>آخر تحديث للسجل</span><b>${dt(s.updated_at)}</b></div><div><span>آخر تحديث للّقطة</span><b>${dt(m.snapshotUpdatedAt)}</b></div><div><span>آخر تسلسل مطبق</span><b>${fmt(d.syncState?.last_applied_sequence)}</b></div></div><p class="notice">الأعداد تعكس آخر لقطة سحابية معروفة، ولا تمثل بالضرورة العدد الحالي في PostgreSQL المحلي لدى العميل.</p></section><section class="panel"><h2>الأجهزة وآخر اتصال للهاتف</h2>${rows(d.devices,["الجهاز","النظام","الإصدار","الحالة","آخر اتصال"],x=>`<tr><td>${esc((x.deviceId||"").slice(0,12))}…</td><td>${esc(x.platform)}</td><td>${esc(x.appVersion)}</td><td>${esc(statusText(x.status))}</td><td>${dt(x.lastSeenAt)}</td></tr>`)}</section><section class="panel"><h2>استعادة كلمة مرور مؤقتة</h2><p class="muted">يُنشئ النظام كلمة مؤقتة للحساب المحدد. لا يعمل الطلب إلا عندما يكون كمبيوتر المتجر متصلاً ويستقبل المزامنة.</p><form id="password-reset-form" class="filters"><select name="sourceUserId" required><option value="">اختر حساب المستخدم</option>${d.users.filter(x=>x.active&&x.id).map(x=>`<option value="${esc(x.id)}">${esc(x.username)} — ${esc(x.displayName)}</option>`).join("")}</select><button class="primary" type="submit">إنشاء كلمة مؤقتة</button></form><div id="password-reset-result" class="notice" hidden></div></section><section class="panel"><h2>حسابات المستخدمين</h2>${rows(d.users,["اسم المستخدم","الاسم الظاهر","الحالة","آخر مزامنة"],x=>`<tr><td>${esc(x.username)}</td><td>${esc(x.displayName)}</td><td>${x.active?"نشط":"موقوف"}</td><td>${dt(x.syncedAt)}</td></tr>`)}</section><section class="panel"><h2>آخر أحداث المزامنة</h2>${rows(d.recentSyncEvents,["الحدث","الكيان","معرّف الكيان","استُقبل","طُبّق"],x=>`<tr><td>${esc(x.eventType)}</td><td>${esc(x.entityType)}</td><td>${esc(x.entityId)}</td><td>${dt(x.receivedAt)}</td><td>${dt(x.appliedAt)}</td></tr>`)}</section></main>`;
    document.getElementById("back").addEventListener("click",renderDashboard);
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
  dlg.innerHTML=`<header><h2>إدارة التراخيص والعملاء</h2><button class="soft" id="exit">إغلاق</button></header>
    <form id="lookup"><input type="search" maxlength="120" aria-label="بحث" placeholder="معرّف الجهاز، العميل، المحل أو الهاتف">
    <label><input type="checkbox"> طلبات النقل المفتوحة</label><button>بحث</button></form>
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
      <strong>${esc(d.reported_shop||d.shop||d.customer||d.computer_name||'بانتظار مزامنة اسم المحل')}</strong>
      <span>${esc(d.shop?d.customer:'')} <bdi>${esc(d.phone)}</bdi></span>
      <code dir="ltr">${esc(d.device_code)}</code>
      <small>${d.computer_name?esc(d.computer_name)+" · ":""}${Object.keys(d.licenses).map(k=>labels[k]).join(' · ')}${d.pending?' · طلب نقل مفتوح':''}</small>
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
        ${c.installation_id?`<strong>${esc(c.reported_shop||'اسم المحل غير محدد')}</strong>
        <div>الكمبيوتر · <bdi>${esc(c.computer_name)}</bdi> · PayZina ${esc(c.app_version)}</div>
        <div>معرّف التثبيت · <bdi>${esc(c.installation_id)}</bdi></div>
        <small>آخر تحديث للبيانات · ${esc(dt(c.reported_at))}</small>
        ${c.linked_store_id?'<button id="linkedShop" class="soft">فتح ملف المحل</button>':''}`
        :'افتح نسخة Windows المحدّثة على هذا الجهاز مع اتصال بالإنترنت لمزامنة اسم المحل تلقائيًا.'}
      </section>
      <form id="profile">
      <label>اسم العميل<input name="customer" maxlength="100" value="${esc(c.customer)}"></label>
      <label>اسم المحل اليدوي<input name="shop" maxlength="120" value="${esc(c.shop)}"></label>
      <label>الهاتف<input type="tel" dir="ltr" name="phone" maxlength="30" value="${esc(c.phone)}"></label>
      <label>ملاحظات<textarea name="notes" maxlength="1000">${esc(c.notes)}</textarea></label>
      <button>حفظ البيانات</button></form>
      <h3>تراخيص الجهاز</h3>
      ${Object.entries(labels).map(([k,label])=>{
        const l=c.licenses[k];
        return `<div class="feature"><b>${label}</b>${l?`<span>الإصدار · ${esc(dt(l.issued))}<br>${l.kind==='online'?'التفعيل':'الربط دون إنترنت'} · ${esc(dt(l.activated))}</span>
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

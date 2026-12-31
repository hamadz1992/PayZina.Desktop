import {RefreshCw, QrCode, MonitorCheck, Smartphone, CircleAlert} from "lucide-react";
import React,{useCallback,useEffect,useState} from "react";
import {api} from "./api-client.js";
import {qrSvg} from "./qr.js";
import "./cloud-devices.css";

const statusLabel={pending:"بانتظار الموافقة",approved:"مفعّل",rejected:"مرفوض",revoked:"ملغى"};

function PairPhone({devices=[]}){
  const [users,setUsers]=useState([]);
  const [userId,setUserId]=useState("");
  const [replaceDeviceId,setReplaceDeviceId]=useState("");
  const [pairing,setPairing]=useState(null);
  const [left,setLeft]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [usersLoading,setUsersLoading]=useState(true);
  useEffect(()=>{let mounted=true;(async()=>{try{
    const list=await api("/cloud/pairing/users");
    const rows=(Array.isArray(list)?list:Array.isArray(list?.data)?list.data:[]).filter(u=>u.active!==false);
    if(!mounted)return;
    setUsers(rows);setUserId(current=>rows.some(user=>user.id===current)?current:(rows[0]?.id||""));
    if(!rows.length)setError("لربط الهاتف، فعّل حساب مستخدم من صفحة المستخدمين وعيّن له كلمة مرور.");
  }catch(e){if(mounted)setError(e?.message||"تعذر تحميل مستخدمي الربط. تأكد من تسجيل الدخول بحساب المالك.");}
  finally{if(mounted)setUsersLoading(false);}
  })();return()=>{mounted=false;};},[]);
  useEffect(()=>{
    if(!pairing)return;
    const tick=()=>{const seconds=Math.max(0,Math.round((new Date(pairing.expiresAt).getTime()-Date.now())/1000));setLeft(seconds);if(!seconds)setPairing(null);};
    tick();const id=setInterval(tick,1000);return()=>clearInterval(id);
  },[pairing]);
  const create=async()=>{
    if(replaceDeviceId&&!window.confirm("سيُلغى هذا الهاتف المحدد وجلساته ورموز إشعاراته عند إكمال الربط. هل تريد المتابعة؟"))return;
    setBusy(true);setError("");
    try{
      const result=await api("/cloud/pairing",{method:"POST",body:JSON.stringify({sourceUserId:userId,replaceMode:replaceDeviceId?"replace":"none",replaceDeviceId:replaceDeviceId||null})});
      setPairing(result?.data||result);
    }catch(e){setError(e?.message||"تعذر إنشاء رمز الربط");}
    finally{setBusy(false);}
  };
  const code=pairing?.code||"";
  return <div className="cloudPairBox">
    <h3><QrCode size={20}/>ربط هاتف جديد دون كلمة مرور</h3>
    <p>اختر المستخدم، ثم حدّد إن كنت تريد استبدال هاتف قديم. رمز الربط صالح لمرة واحدة خلال دقيقتين.</p>
    <div className="cloudPairRow">
      <select aria-label="المستخدم المراد ربط الهاتف به" value={userId} onChange={e=>setUserId(e.target.value)} disabled={usersLoading||busy||!!pairing||users.length===0}>
        {usersLoading?<option value="">جارٍ تحميل المستخدمين...</option>:users.length===0?<option value="">لا يوجد مستخدمون متاحون</option>:users.map(u=><option key={u.id} value={u.id}>{u.name||u.username}</option>)}
      </select>
      <select aria-label="الجهاز القديم المراد استبداله" value={replaceDeviceId} onChange={e=>setReplaceDeviceId(e.target.value)} disabled={busy||!!pairing}>
        <option value="">جهاز جديد دون استبدال</option>
        {devices.filter(d=>d.platform==="android"&&d.status==="approved").map(d=><option key={d.device_id} value={d.device_id}>هاتف Android · {d.device_id}</option>)}
      </select>
      <button className="pairPrimary" type="button" disabled={usersLoading||busy||!userId||users.length===0} onClick={create}><QrCode size={17}/>{busy?"جارٍ الإنشاء...":pairing?"رمز جديد":"إنشاء رمز ربط"}</button>
    </div>
    {error&&<div className="cloudDevicesError" role="alert"><CircleAlert size={17}/>{error}</div>}
    {pairing&&<div className="cloudPairResult">
      <div className="cloudPairQr" dangerouslySetInnerHTML={{__html:qrSvg("bazaarpair:"+code,{scale:6})}}/>
      <div className="cloudPairCode" dir="ltr">{code.slice(0,4)} {code.slice(4)}</div>
       <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(code);setError("تم نسخ رمز الربط. أرسله لصاحب الهاتف قبل انتهاء صلاحيته.");}catch{setError("تعذر النسخ تلقائياً؛ أدخل الرمز الظاهر يدوياً في الهاتف.");}}}>نسخ الرمز لإرساله</button>
      <small>ينتهي بعد {Math.floor(left/60)}:{String(left%60).padStart(2,"0")}</small>
    </div>}
  </div>;
}

export function CloudInstallationRekey({reload}){
  const [visible,setVisible]=useState(false);
  const [success,setSuccess]=useState("");
  const [approval,setApproval]=useState(null);
  async function approved(){
    setApproval(null);setError("");setRequest(null);
    setSuccess("تم استرجاع اعتماد Windows. جارٍ تحديث الأجهزة واستئناف المزامنة.");
    await reload();
  }
  async function startApproval(){
    setBusy(true);setError("");setSuccess("");setRequest(null);
    try{
      const result=await api("/cloud/installation-rekey/code",{method:"POST",body:"{}",timeoutMs:90000});
      const data=result.data||result;
      if(data.recovered)return await approved();
      setApproval(data);
    }catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  useEffect(()=>{
    if(!approval)return;
    let stopped=false,timer;
    const tick=()=>setLeft(Math.max(0,Math.ceil((approval.expiresAt-Date.now())/1000)));
    tick();
    const clock=setInterval(tick,1000);
    async function poll(){
      try{
        const res=await api("/cloud/installation-rekey/status",{method:"POST",body:"{}",timeoutMs:70000});
        if(stopped)return;
        const data=res.data||res;
        if(data.recovered)return await approved();
        if(data.state==="rejected"){
          setApproval(null);setError("رُفض الطلب. تواصل مع المسؤول.");return;
        }
        if(data.state==="expired"||Date.now()>=approval.expiresAt){
          setApproval(null);setError("انتهت صلاحية الرمز. اطلب رمزًا جديدًا.");return;
        }
        setError("");
      }catch{
        if(stopped)return;
        if(Date.now()>=approval.expiresAt){setApproval(null);setError("تعذّر تأكيد النتيجة. أعد المحاولة.");return;}
        setError("تعذّر الاتصال مؤقتًا. ستتم إعادة المحاولة تلقائيًا.");
      }
      timer=setTimeout(poll,5000);
    }
    timer=setTimeout(poll,5000);
    return()=>{stopped=true;clearInterval(clock);clearTimeout(timer);};
  },[approval,reload]);
  async function recover(e){
    e.preventDefault();
    if(busy)return;
    const form=e.currentTarget;
    setBusy(true);setSuccess("");setError("");
    try{
      await api("/cloud/installation-rekey/recover",{method:"POST",timeoutMs:100000,
        body:JSON.stringify({password:form.elements.recovery.value})});
      setRequest(null);
      setSuccess("تم استرجاع اعتماد Windows. جارٍ تحديث الأجهزة واستئناف المزامنة.");
      await reload();
    }catch(e){setError(e.message||"تعذّر استرجاع اعتماد Windows.");}
    finally{form.reset();setVisible(false);setBusy(false);}
  }
  const [request,setRequest]=useState(null);
  const [left,setLeft]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    if(!request)return;
    const tick=()=>{
      const seconds=Math.max(0,Math.ceil((new Date(request.expiresAt).getTime()-Date.now())/1000));
      setLeft(seconds);
      if(!seconds)setRequest(null);
    };
    tick();
    const id=setInterval(tick,1000);
    return()=>clearInterval(id);
  },[request]);
  const create=async()=>{
    setBusy(true);setError("");setSuccess("");setRequest(null);
    try{
      const result=await api("/cloud/installation-rekey",{method:"POST",body:"{}"});
      const data=result?.data||result;
      if(!/^\d{8}$/.test(String(data?.code||""))||!data?.expiresAt)throw new Error("الخادم لم يُرجع رمز إعادة اعتماد صالحاً.");
      setRequest(data);
    }catch(e){setError(e?.message||"تعذر إنشاء طلب إعادة اعتماد Windows.");}
    finally{setBusy(false);}
  };
  return <div className="cloudPairBox">
    <h3><MonitorCheck size={20}/>إصلاح اعتماد Windows</h3>
    <p>اطلب رمزًا وأعطه لمسؤول البرنامج. اترك هذه الصفحة مفتوحة حتى تصلك الموافقة.</p>
    {success&&<p role="status">{success}</p>}
    {error&&<div className="cloudDevicesError" role="alert"><CircleAlert size={17}/>{error}</div>}
    {approval?<div className="cloudPairResult" role="status">
      <b className="cloudPairCode" dir="ltr">{approval.code}</b>
      <small>بانتظار موافقة المسؤول · <bdi dir="ltr">{Math.floor(left/60)}:{String(left%60).padStart(2,"0")}</bdi></small>
    </div>:<>
    <div className="cloudPairRow"><button disabled={busy} type="button" onClick={startApproval}>طلب استرجاع الاعتماد</button></div>
    <details className="recoveryAlternatives"><summary>طرق أخرى · هاتف المالك أو كلمة الاسترجاع</summary>
    <p>أدخل رمز الهاتف في إعدادات هاتف المالك المعتمد ضمن إعادة اعتماد Windows.</p>
    <div className="cloudPairRow">
      <button type="button" disabled={busy} onClick={create}>{busy?"جارٍ التنفيذ…":"طلب إعادة اعتماد Windows"}</button>
    </div>
    <form className="recoveryWindows" onSubmit={recover}>
      <label htmlFor="win-recovery">إعادة الاعتماد باستخدام كلمة سر الاسترجاع</label>
      <div className="cloudPairRow">
        <input id="win-recovery" type={visible?"text":"password"} name="recovery" dir="auto"
          autoComplete="off" required maxLength={128} disabled={busy} placeholder="كلمة سر الاسترجاع"/>
        <button type="button" disabled={busy} onClick={()=>setVisible(!visible)}>{visible?"إخفاء":"إظهار"}</button>
        <button type="submit" disabled={busy}>استرجاع الاعتماد</button>
      </div>
    </form>
    {request&&<div className="cloudPairResult">
      <div className="cloudPairCode" dir="ltr">{request.code}</div>
      <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(request.code);setError("تم نسخ الرمز. أدخله في هاتف مالك المتجر المعتمد.");}catch{setError("تعذر النسخ؛ أدخل الرمز الظاهر يدوياً في الهاتف.");}}}>نسخ رمز الموافقة</button>
      <small>صالح لمدة {Math.floor(left/60)}:{String(left%60).padStart(2,"0")} دقيقة. بعد موافقة الهاتف اضغط «تحديث القائمة».</small>
    </div>}
    </details></>}
  </div>;
}

export default function CloudDevicesView(){
  const [devices,setDevices]=useState([]);
  const [registered,setRegistered]=useState(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [selectedDevice,setSelectedDevice]=useState(null);
  const load=useCallback(async()=>{
    try{
      const result=await api("/cloud/devices");
      setRegistered(result?.registered!==false);
      setDevices(Array.isArray(result?.devices)?result.devices:Array.isArray(result?.data?.devices)?result.data.devices:[]);
      setError("");
    }catch(e){
      setError(e.message?.includes("list_devices failed (401)")?
        "رفضت السحابة توقيع Windows. استخدم إصلاح اعتماد Windows بالهاتف أو بكلمة سر الاسترجاع.":e?.message||"تعذر تحميل الأجهزة");
    }
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{load();const id=setInterval(load,15000);return()=>clearInterval(id);},[load]);
  useEffect(()=>{if(!selectedDevice)return;const onKeyDown=e=>{if(e.key==="Escape")setSelectedDevice(null);};window.addEventListener("keydown",onKeyDown);return()=>window.removeEventListener("keydown",onKeyDown);},[selectedDevice]);
  const decide=async(deviceId,decision)=>{
    if(decision==="revoke"&&!window.confirm("فك ربط هذا الهاتف؟ سيتوقف عن الوصول إلى المحل، ولن يعود إلا برمز ربط جديد من الكمبيوتر."))return;
    setBusy(deviceId+decision);setError("");
    try{await api("/cloud/devices/decision",{method:"POST",body:JSON.stringify({deviceId,decision})});await load();setSelectedDevice(null);}
    catch(e){setError(e?.message||"تعذر تنفيذ القرار");}
    finally{setBusy("");}
  };
  return <section className="cloudDevicesView" dir="rtl">
    <header className="cloudDevicesHead"><div><h2><Smartphone size={21}/>تفعيل هواتف Android</h2><p>إنشاء الرمز يُعدّ موافقة المالك. يتفعّل الهاتف فور مسح رمز QR أو إدخال الرمز يدويًا.</p></div><button type="button" onClick={load} disabled={loading}><RefreshCw size={16}/>تحديث القائمة</button></header>
    {registered!==false&&<div className="deviceSetup"><PairPhone devices={devices}/><CloudInstallationRekey reload={load}/></div>}
    {error&&<div className="cloudDevicesError" role="alert"><CircleAlert size={17}/>{error}</div>}
    {registered===false&&<div className="cloudDevicesEmpty">لم يُسجّل هذا المحل في السحابة بعد. تأكد من تحديث قاعدة البيانات والاتصال بالإنترنت.</div>}
    {registered!==false&&<h3><Smartphone size={18}/>الأجهزة وطلبات التفعيل</h3>}
    {registered!==false&&(loading?<div className="cloudDevicesEmpty">جارٍ تحميل الأجهزة...</div>:devices.length===0?<div className="cloudDevicesEmpty">لا توجد طلبات أو أجهزة مسجلة حالياً.</div>:<div className="cloudDevicesList">{devices.map(d=>{
      const accountName=d.account?.display_name||d.account?.username||"حساب غير معروف";
      const deviceLabel=d.device_name||d.device_model||"هاتف Android";
      const shortId=String(d.device_id||"").slice(-5);
      return <button type="button" className="cloudDeviceRow" key={d.device_id} onClick={()=>setSelectedDevice(d)}>
        <span className="cloudDeviceGlyph" aria-hidden="true"><Smartphone size={19}/></span>
        <span className="cloudDeviceSummaryText"><strong>{deviceLabel}{shortId?" · "+shortId:""}</strong><small>{accountName}</small></span>
        <span className={"cloudDeviceStatus status-"+d.status}>{statusLabel[d.status]||d.status}</span>
        <span className="cloudDeviceChevron" aria-hidden="true">‹</span>
      </button>;
    })}</div>)}
    {selectedDevice&&<div className="cloudDeviceModalBackdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelectedDevice(null);}}>
      <section className="cloudDeviceModal" role="dialog" aria-modal="true" aria-labelledby="cloudDeviceModalTitle" dir="rtl">
        <header className="cloudDeviceModalHead">
          <div><h3 id="cloudDeviceModalTitle">{selectedDevice.device_name||selectedDevice.device_model||"هاتف Android"}</h3><p>{selectedDevice.account?.display_name||selectedDevice.account?.username||"حساب غير معروف"}</p></div>
          <button type="button" className="cloudDeviceModalClose" aria-label="إغلاق" onClick={()=>setSelectedDevice(null)}>×</button>
        </header>
        <div className="cloudDeviceModalBody">
          <div className="cloudDeviceMeta"><span>الحالة</span><strong>{statusLabel[selectedDevice.status]||selectedDevice.status}</strong></div>
          <div className="cloudDeviceMeta"><span>المستخدم</span><strong>{selectedDevice.account?.display_name||selectedDevice.account?.username||"حساب غير معروف"}</strong></div>
          <div className="cloudDeviceMeta"><span>اسم الدخول</span><strong>{selectedDevice.account?.username||"—"}</strong></div>
          <div className="cloudDeviceMeta"><span>معرّف الجهاز</span><code>{selectedDevice.device_id}</code></div>
          <div className="cloudDeviceMeta"><span>إصدار التطبيق</span><strong>{selectedDevice.app_version||"غير معروف"}</strong></div>
          <div className="cloudDeviceMeta"><span>آخر اتصال</span><strong>{selectedDevice.last_seen_at?new Date(selectedDevice.last_seen_at).toLocaleString("ar-DZ"):"—"}</strong></div>
        </div>
        <div className="cloudDeviceActions">
          {selectedDevice.status!=="approved"&&<button type="button" disabled={!!busy} onClick={()=>decide(selectedDevice.device_id,"approve")}>{busy===selectedDevice.device_id+"approve"?"جارٍ...":"قبول"}</button>}
          {selectedDevice.status!=="rejected"&&<button type="button" className="danger" disabled={!!busy} onClick={()=>decide(selectedDevice.device_id,"reject")}>{busy===selectedDevice.device_id+"reject"?"جارٍ...":"رفض"}</button>}
          {selectedDevice.status==="approved"&&<button type="button" className="danger" disabled={!!busy} onClick={()=>decide(selectedDevice.device_id,"revoke")}>فك ربط الهاتف</button>}
        </div>
      </section>
    </div>}
  </section>;
}

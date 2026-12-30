import React,{useEffect,useState} from 'react';
import {KeyRound,Copy,Monitor,Smartphone,Cloud,ShieldCheck} from 'lucide-react';
import {useAppearance} from './useAppearance.js';
import './activation.css';

const features={
  desktop:[Monitor,'تفعيل البرنامج','لتشغيل البرنامج على هذا الكمبيوتر، أدخل السيريال أو أرسل رمز الجهاز إلى صاحب البرنامج لشراء ترخيص.'],
  phone:[Smartphone,'تفعيل ربط الهاتف','هذه الإضافة تتيح ربط الهاتف بالكمبيوتر عبر الإنترنت.'],
  backup:[Cloud,'تفعيل النسخ الاحتياطي السحابي','تحتاج هذه الخدمة إلى سيريال مستقل. النسخ الاحتياطي المحلي متاح دون هذه الإضافة.']
};
const desktop=window.desktopAPI;
function ActivationForm({product,device,onActive}){
  const [Icon,title,info]=features[product];
  const [serial,setSerial]=useState('');
  const [contact,setContact]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{desktop.licenseContact().then(setContact).catch(()=>{});},[]);
  async function submit(e){
    e.preventDefault();
    if(busy||!serial.trim())return;
    setBusy(true);setMessage('');
    try{
      const state=await desktop.activateLicense(product,serial.trim());
      if(state?.active?.[product])onActive(state);
      else setMessage(state?.error||'تعذّر التفعيل.');
    }catch{setMessage('تعذّر التفعيل. أعد المحاولة.');}
    finally{setBusy(false);}
  }
  return <form className="activationForm" dir="rtl" onSubmit={submit}>
    <Icon size={34}/>
    <h2>{title}</h2><p>{info}</p>
    <label htmlFor="deviceCode">رمز هذا الكمبيوتر</label>
    <div className="deviceCodeLine">
      <input id="deviceCode" value={device} readOnly dir="ltr" onFocus={e=>e.target.select()}/>
      <button type="button" aria-label="نسخ رمز الجهاز" title="نسخ رمز الجهاز" onClick={async()=>{
        try{await navigator.clipboard.writeText(device);setMessage('تم نسخ رمز الجهاز');}
        catch{document.getElementById('deviceCode').select();setMessage('اضغط Ctrl+C للنسخ');}
      }}><Copy size={18}/></button>
    </div>
    <label htmlFor="licenseSerial">سيريال التفعيل</label>
    <textarea id="licenseSerial" dir="ltr" rows={2} required maxLength={200} autoComplete="off" spellCheck={false}
      value={serial} placeholder="PZ1.… / PZ2-…" onChange={e=>{setSerial(e.target.value);setMessage('');}}/>
    <small>السيريال الجاهز يتطلب الإنترنت عند التفعيل. سيريال رمز الجهاز يعمل دون اتصال.</small>
    {message&&<strong role="status">{message}</strong>}
    <button type="submit" disabled={busy||!serial.trim()}><KeyRound size={19}/>{busy?'جارٍ التحقق…':'تفعيل الآن'}</button>
    <p>للشراء تواصل مع صاحب البرنامج {contact&&<bdi>{contact}</bdi>}</p>
  </form>;
}
function PendingActivation({product,state,setState}){
  useAppearance();
  return <div className="activationStage">
    {!state?<p role="status">جارٍ التحقق من الترخيص…</p>:state.device?
      <ActivationForm product={product} device={state.device} onActive={setState}/>:
      <p role="alert">{state.error||'تعذر التحقق من الترخيص.'} <button onClick={()=>location.reload()}>إعادة المحاولة</button></p>}
  </div>;
}
export function LicenseGate({product,children,bar=null}){
  const [state,setState]=useState(null);
  const skip=!desktop?.licenseStatus;
  useEffect(()=>{
    if(!skip)desktop.licenseStatus().then(s=>setState(s||{})).catch(()=>setState({}));
  },[skip]);
  if(skip||state?.active?.[product])return children;
  return <>{bar}<PendingActivation product={product} state={state} setState={setState}/></>;
}
export function LicenseSettings(){
  const [state,setState]=useState(null);
  const [selected,select]=useState('');
  useEffect(()=>{desktop.licenseStatus().then(setState).catch(()=>setState({}));},[]);
  if(!state?.active)return <p>تعذر قراءة التراخيص أو ما زال التحقق جاريًا.</p>;
  return <div className="licenseSettings">
    {Object.entries(features).map(([key,[Icon,title]])=><div className="licenseRow" key={key}>
      <Icon size={22}/><b>{title}</b>
      {state.active[key]?<span><ShieldCheck size={18}/> مفعّل</span>:
      <button type="button" onClick={()=>select(selected===key?'':key)}>{selected===key?'إغلاق':'إدخال السيريال'}</button>}
    </div>)}
    {selected&&<ActivationForm key={selected} product={selected} device={state.device} onActive={s=>{setState(s);select('');}}/>}
  </div>;
}

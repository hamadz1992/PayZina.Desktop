import React,{useEffect,useState} from 'react';
import {KeyRound,Copy,Monitor,Smartphone,Cloud,ShieldCheck} from 'lucide-react';
import {useAppearance} from './useAppearance.js';
import './activation.css';

const features={
  desktop:[Monitor,'تفعيل برنامج Windows','لتشغيل البرنامج على هذا الكمبيوتر، أدخل السيريال أو أرسل رمز الجهاز إلى صاحب البرنامج لشراء ترخيص.'],
  phone:[Smartphone,'تفعيل ربط الهاتف','هذه الإضافة تتيح ربط الهاتف بالكمبيوتر عبر الإنترنت.'],
  backup:[Cloud,'تفعيل النسخ الاحتياطي السحابي','تحتاج هذه الخدمة إلى سيريال مستقل. النسخ الاحتياطي المحلي متاح دون هذه الإضافة.']
};
const desktop=window.desktopAPI;
function DeviceCode({device}){
  const [copied,setCopied]=useState(false);
  return <div className="licenseDevice">
    <label htmlFor="deviceCode">رمز هذا الكمبيوتر</label>
    <div className="deviceCodeLine">
      <input id="deviceCode" value={device} readOnly dir="ltr" onFocus={e=>e.target.select()}/>
      <button type="button" aria-label="نسخ رمز الجهاز" title="نسخ رمز الجهاز" onClick={async()=>{
        try{await navigator.clipboard.writeText(device);setCopied(true);}
        catch{document.getElementById('deviceCode').select();setCopied(false);}
      }}><Copy size={18}/></button>
    </div>
    {copied&&<small role="status">تم نسخ رمز الجهاز</small>}
  </div>;
}
const descriptions={
  desktop:'تشغيل البرنامج والبيع على هذا الكمبيوتر، حتى دون اتصال بالإنترنت.',
  phone:'ربط الهاتف بالكمبيوتر ومزامنة بيانات المحل عبر الإنترنت.',
  backup:'رفع نسخة مشفّرة من قاعدة البيانات إلى السحابة وتنزيلها عند الحاجة.'
};
function ActivationForm({product,device,onActive,inline=false,active=false}){
  const [Icon,title,info]=features[product];
  const [serial,setSerial]=useState('');
  const [contact,setContact]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{if(!inline)desktop.licenseContact().then(setContact).catch(()=>{});},[inline]);
  async function submit(e){
    e.preventDefault();
    if(busy||!serial.trim())return;
    setBusy(true);setMessage('');
    try{
      const state=await desktop.activateLicense(product,serial.trim());
      if(state?.active?.[product]){
        setSerial('');
        setMessage(active?'تم التحقق من السيريال.':'تم التفعيل بنجاح.');
        onActive(state);
      }
      else setMessage(state?.error||'تعذّر التفعيل.');
    }catch{setMessage('تعذّر التفعيل. أعد المحاولة.');}
    finally{setBusy(false);}
  }
  if(inline)return <form className="featureLicense" onSubmit={submit}>
    <div className="featureHeading">
      <Icon size={24}/>
      <span className={active?'licenseActive':'licenseInactive'}>{active&&<ShieldCheck size={16}/>}{active?'مفعّل':'غير مفعّل'}</span>
    </div>
    <h3>{title}</h3>
    <p>{descriptions[product]}</p>
    <label htmlFor={'serial-'+product}>سيريال {product==='desktop'?'Windows':product==='phone'?'ربط الهاتف':'النسخ السحابي'}</label>
    <input id={'serial-'+product} dir="ltr" type="text" required autoComplete="off" spellCheck={false} maxLength={200}
      placeholder="PZ1.… / PZ2-…" value={serial} onChange={e=>{setSerial(e.target.value);setMessage('');}}/>
    <button type="submit" disabled={busy||!serial.trim()}><KeyRound size={17}/>{busy?'جارٍ التحقق…':active?'إعادة التحقق':'تفعيل الآن'}</button>
    <small role="status">{message}</small>
  </form>;
  return <form className="activationForm" dir="rtl" onSubmit={submit}>
    <Icon size={34}/>
    <h2>{title}</h2><p>{info}</p>
    <DeviceCode device={device}/>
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
  const [contact,setContact]=useState('');
  useEffect(()=>{
    if(!desktop?.licenseStatus)return;
    desktop.licenseStatus().then(s=>setState(s||{})).catch(()=>setState({}));
    desktop.licenseContact?.().then(setContact).catch(()=>{});
  },[]);
  if(!desktop?.licenseStatus)return <p>حدّث نسخة Windows لإدارة التفعيلات.</p>;
  if(!state)return <p role="status">جارٍ التحقق من التفعيلات…</p>;
  if(!state.device||!state.active)return <p role="alert">{state.error||'إدارة التفعيلات متاحة في نسخة Windows المثبّتة.'}</p>;
  return <div className="licenseSettings">
    <div className="licenseOverview">
      <div><h2>تفعيلات هذا الكمبيوتر</h2>
        <p>لكل خدمة سيريال مستقل. أرسل رمز الجهاز عند طلب تفعيل دون اتصال.</p>
        {contact&&<bdi>{contact}</bdi>}
      </div>
      <DeviceCode device={state.device}/>
    </div>
    <div className="licenseGrid">
      {Object.keys(features).map(product=><ActivationForm key={product} product={product} inline active={state.active[product]} onActive={setState}/>)}
    </div>
  </div>;
}

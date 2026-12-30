import React,{useState,useEffect} from 'react';
import {Cloud,CloudUpload,CloudDownload} from 'lucide-react';
import {api} from './api-client.js';

export default function CloudBackup({refresh}){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [versions,setVersions]=useState(null);
  const [error,setError]=useState('');
  async function load(){
    try{
      const data=await api('/backup/cloud',{method:'POST',body:JSON.stringify({action:'list'})});
      setVersions(data.versions);setError('');
    }catch(e){setError(e.message);setVersions(null);}
  }
  useEffect(()=>{load();},[]);
  const size=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(2)+' MiB';
  const used=versions?.reduce((sum,v)=>sum+v.size,0)??0;
  const capacity=3*48*1024*1024;
  async function submit(event){
    event.preventDefault();
    const form=event.currentTarget;
    const action=event.nativeEvent.submitter?.value;
    if(!action||busy)return;
    const password=form.elements.passphrase.value;
    if(action==='upload'){
      if(password!==form.elements.repeat.value){setMessage('أعد كتابة كلمة المرور نفسها للتأكيد.');return;}
      if(!confirm('سيتم رفع نسخة مشفّرة. عند تجاوز ثلاث نسخ تُحذف الأقدم بعد نجاح الرفع. هل تريد المتابعة؟'))return;
    }
    setBusy(true);setMessage('جارٍ تنفيذ الطلب…');
    try{
      const result=await api('/backup/cloud',{method:'POST',body:JSON.stringify({action,password,version:form.elements.version?.value}),timeoutMs:240000});
      form.reset();
      if(result.uploaded)await load();
      await refresh();
      setMessage(result.uploaded?'تم رفع النسخة المشفّرة بنجاح.':'تم تنزيل النسخة إلى قائمة النسخ المحلية دون تغيير البيانات الحالية: '+result.name);
    }catch(e){setMessage(e.message||'تعذر تنفيذ الطلب.');}
    finally{setBusy(false);}
  }
  return <form className="backupCard encryptedBackup" onSubmit={submit}>
    <div className="backupCardHead"><Cloud/><h2>النسخة السحابية المشفّرة</h2></div>
    {error&&<p role="alert">{error}</p>}
    {versions&&<div className="cloudUsage">
      <span>نسخ الجهاز <b>{versions.length} من 3</b></span>
      <progress aria-label="مساحة النسخ المستخدمة لهذا الجهاز" value={used} max={capacity}/>
      <bdi dir="ltr">{size(used)} / 144 MiB</bdi>
    </div>}
    <p>تُحفظ آخر 3 نسخ بحدّ 48 ميغابايت للنسخة. احتفظ بكلمة التشفير خارج الجهاز لاستعادة النسخة.</p>
    {versions?.length>0&&<label className="cloudVersion">نسخة التنزيل
      <select name="version" disabled={busy} key={versions[0].id}>
        {versions.map(v=><option key={v.id} value={v.id}>{new Date(v.date).toLocaleString('ar-DZ')} · {size(v.size)}</option>)}
      </select>
    </label>}
    <label>كلمة التشفير (6 أحرف على الأقل)
      <input name="passphrase" autoComplete="new-password" required type="password" minLength={6} maxLength={128}/>
    </label>
    <label>التأكيد عند الرفع فقط
      <input name="repeat" autoComplete="new-password" type="password" maxLength={128}/>
    </label>
    <div className="backupActions">
      <button disabled={busy} className="saveBackup" type="submit" value="upload"><CloudUpload size={18}/>رفع نسخة جديدة</button>
      <button disabled={busy||!versions?.length} className="uploadBtn" type="submit" value="download"><CloudDownload size={18}/>تنزيل إلى الجهاز</button>
    </div>
    {message&&<p role="status">{message}</p>}
  </form>;
}

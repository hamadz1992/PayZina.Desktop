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
    <p>تُحفظ آخر 3 نسخ لهذا الجهاز، بحد أقصى 48 ميغابايت لكل نسخة. احتفظ بكلمة التشفير خارج الكمبيوتر، فلن يمكن استعادة النسخة بدونها.</p>
    {error&&<p role="alert">{error}</p>}
    {versions&&<p>نسخ الجهاز {versions.length} من 3 · المساحة المستخدمة <bdi dir="ltr">{size(versions.reduce((n,v)=>n+v.size,0))}</bdi></p>}
    {versions?.length>0&&<label className="cloudVersion">اختر النسخة للتنزيل
      <select name="version" disabled={busy} key={versions[0].id}>
        {versions.map(v=><option key={v.id} value={v.id}>{new Date(v.date).toLocaleString('ar-DZ')} · {size(v.size)}</option>)}
      </select>
    </label>}
    <label>كلمة تشفير مستقلة (12 حرفًا على الأقل)
      <input name="passphrase" autoComplete="new-password" required type="password" minLength={12} maxLength={128}/>
    </label>
    <label>تأكيد كلمة التشفير للرفع فقط
      <input name="repeat" autoComplete="new-password" type="password" maxLength={128}/>
    </label>
    <div className="backupActions">
      <button disabled={busy} className="saveBackup" type="submit" value="upload"><CloudUpload size={18}/>رفع نسخة جديدة</button>
      <button disabled={busy||!versions?.length} className="uploadBtn" type="submit" value="download"><CloudDownload size={18}/>تنزيل إلى الجهاز</button>
    </div>
    {message&&<p role="status">{message}</p>}
  </form>;
}

import React,{useState} from 'react';
import {Cloud,CloudUpload,CloudDownload} from 'lucide-react';
import {api} from './api-client.js';

export default function CloudBackup({refresh}){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function submit(event){
    event.preventDefault();
    const form=event.currentTarget;
    const action=event.nativeEvent.submitter?.value;
    if(!action||busy)return;
    const password=form.elements.passphrase.value;
    if(action==='upload'){
      if(password!==form.elements.repeat.value){setMessage('أعد كتابة كلمة المرور نفسها للتأكيد.');return;}
      if(!confirm('سيتم رفع نسخة مشفّرة واستبدال آخر نسخة سحابية لهذا الجهاز. هل تريد المتابعة؟'))return;
    }
    setBusy(true);setMessage('جارٍ تنفيذ الطلب…');
    try{
      const result=await api('/backup/cloud',{method:'POST',body:JSON.stringify({action,password}),timeoutMs:240000});
      form.reset();
      await refresh();
      setMessage(result.uploaded?'تم رفع النسخة المشفّرة بنجاح.':'تم تنزيل النسخة إلى قائمة النسخ المحلية دون تغيير البيانات الحالية: '+result.name);
    }catch(e){setMessage(e.message||'تعذر تنفيذ الطلب.');}
    finally{setBusy(false);}
  }
  return <form className="backupCard encryptedBackup" onSubmit={submit}>
    <div className="backupCardHead"><Cloud/><h2>النسخة السحابية المشفّرة</h2></div>
    <p>تُحفظ آخر نسخة لهذا الجهاز فقط، بحد أقصى 48 ميغابايت. احتفظ بكلمة التشفير خارج الكمبيوتر، فلن يمكن استعادة النسخة بدونها.</p>
    <label>كلمة تشفير مستقلة (12 حرفًا على الأقل)
      <input name="passphrase" autoComplete="new-password" required type="password" minLength={12} maxLength={128}/>
    </label>
    <label>تأكيد كلمة التشفير للرفع فقط
      <input name="repeat" autoComplete="new-password" type="password" maxLength={128}/>
    </label>
    <div className="backupActions">
      <button disabled={busy} className="saveBackup" type="submit" value="upload"><CloudUpload size={18}/>رفع نسخة جديدة</button>
      <button disabled={busy} className="uploadBtn" type="submit" value="download"><CloudDownload size={18}/>تنزيل إلى الجهاز</button>
    </div>
    {message&&<p role="status">{message}</p>}
  </form>;
}

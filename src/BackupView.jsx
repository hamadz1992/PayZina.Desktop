import React,{useEffect,useState} from 'react';
import {Download,Upload,Database,Clock,RefreshCw,Save,Plus,Trash2,FolderOpen,RotateCcw} from 'lucide-react';
import {api} from './api-client.js';
import './backup.css';

const DEFAULT_SCHEDULE={enabled:false,frequency:'daily',times:['02:00']};

const REPAIR_STATES={fixable:'يمكن تصحيحه',repaired:'صُحّح سابقاً',inactive:'سلعة محذوفة أو غير نشطة (مستبعدة)',review_adjusted:'مراجعة يدوية: عُدّل المخزون أو جُرد بعد الإلغاء',review_stock:'مراجعة يدوية: المخزون أقل من الفائض'};

function ReturnRepair(){
  const [rows,setRows]=useState(null);
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const fixable=(rows||[]).filter(row=>row.state==='fixable');
  const check=async()=>{
    setBusy(true);setNote('');
    try{setRows(await api('/maintenance/return-conflicts'));}
    catch(e){setNote(e.message||'تعذر الفحص.');}
    finally{setBusy(false);}
  };
  const repair=async()=>{
    if(!window.confirm(`سيتم أخذ نسخة احتياطية ثم خصم الكمية الزائدة من ${fixable.length} سطر. لن تُحذف أي فاتورة. هل تريد المتابعة؟`))return;
    setBusy(true);setNote('جاري أخذ النسخة الاحتياطية ثم التصحيح...');
    try{const result=await api('/maintenance/return-conflicts/repair',{method:'POST'});setRows(await api('/maintenance/return-conflicts'));setNote(`صُحّح ${result.fixed.length} سطر. النسخة الاحتياطية: ${result.backup||'لم تلزم'}`);}
    catch(e){setNote(e.message||'تعذر التصحيح، ولم يتغير المخزون.');}
    finally{setBusy(false);}
  };
  return <section className="backupCard">
    <div className="backupCardHead"><RotateCcw/><div><h2>فحص المرتجعات المزدوجة</h2><strong>فواتير أُلغيت بعد تسجيل مرتجع</strong></div></div>
    <div className="backupActions"><button className="saveBackup" onClick={check} disabled={busy}>فحص دون تعديل</button>{fixable.length>0&&<button className="saveBackup createBackupNow" onClick={repair} disabled={busy}>نسخ احتياطي ثم تصحيح</button>}</div>
    {rows&&!rows.length&&<div className="restoreEmpty">لا توجد سجلات متضررة.</div>}
    {rows&&rows.length>0&&<table style={{width:'100%'}}><thead><tr><th>الفاتورة</th><th>السلعة</th><th>الزيادة</th><th>المخزون الحالي</th><th>مبلغ مردود مسجل</th><th>الحالة</th></tr></thead>
      <tbody>{rows.map(row=><tr key={`${row.saleId}-${row.productId}`}><td>{row.invoiceNumber}</td><td>{row.productName}</td><td>{row.excess}</td><td>{row.currentStock}</td><td>{row.refunded}</td><td>{REPAIR_STATES[row.state]}</td></tr>)}</tbody></table>}
    {note&&<div className="backupMessage">{note}</div>}
  </section>;
}

export default function BackupView(){
  const [info,setInfo]=useState({directory:'',files:[]});
  const [schedule,setSchedule]=useState(DEFAULT_SCHEDULE);
  const [msg,setMsg]=useState('');
  const [busy,setBusy]=useState(false);

  const refresh=async()=>{
    try{const [backupInfo,backupSchedule]=await Promise.all([api('/backup'),api('/backup/schedule')]);setInfo(backupInfo||{directory:'',files:[]});setSchedule({...DEFAULT_SCHEDULE,...(backupSchedule||{}),times:Array.isArray(backupSchedule?.times)&&backupSchedule.times.length?backupSchedule.times:['02:00']});}
    catch(e){setMsg(e.message||'تعذر تحميل بيانات النسخ الاحتياطي.');}
  };
  useEffect(()=>{refresh();},[]);
  useEffect(()=>{const t=setInterval(refresh,30000);return()=>clearInterval(t)},[]);

  const formatSize=n=>n?`${(n/1024).toFixed(n<1024*1024?1:0)} ${n<1024*1024?'KB':'MB'}`:'—';
  const latest=info.files?.[0];

  const createNow=async()=>{
    setBusy(true);setMsg('');
    try{await api('/backup/create',{method:'POST'});await refresh();setMsg('تم إنشاء النسخة الاحتياطية بنجاح.');}
    catch(e){setMsg(e.message||'تعذر إنشاء النسخة الاحتياطية.');}
    finally{setBusy(false);}
  };

  const saveSchedule=async()=>{
    setBusy(true);setMsg('');
    try{const clean=[...new Set((schedule.times||[]).filter(v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v)))]; if(!clean.length)throw new Error('أضف وقتًا واحدًا على الأقل.'); const saved=await api('/backup/schedule',{method:'PUT',body:JSON.stringify({...schedule,times:clean})});setSchedule({...schedule,...saved,times:saved.times});setMsg(saved.enabled?'تم حفظ النسخ التلقائي.':'تم حفظ الإعدادات وإيقاف النسخ التلقائي.');}
    catch(e){setMsg(e.message||'تعذر حفظ إعدادات النسخ التلقائي.');}
    finally{setBusy(false);}
  };

  const addTime=()=>setSchedule(s=>({...s,times:[...(s.times||[]),'02:00']}));
  const setTime=(index,value)=>setSchedule(s=>({...s,times:s.times.map((t,i)=>i===index?value:t)}));
  const removeTime=index=>setSchedule(s=>({...s,times:s.times.filter((_,i)=>i!==index)}));

  const restore=async(filename)=>{
    if(!filename){setMsg('اختر نسخة احتياطية أولًا.');return;}
    if(!window.confirm(`سيتم استعادة النسخة:\n${filename}\n\nسيتم استبدال بيانات قاعدة البيانات الحالية. هل تريد المتابعة؟`))return;
    setBusy(true);setMsg('جاري استعادة قاعدة البيانات...');
    try{await api('/backup/restore',{method:'POST',body:JSON.stringify({filename})});setMsg('تمت الاستعادة بنجاح. أغلق البرنامج وشغّله من جديد لإعادة تحميل جميع البيانات.');await refresh();}
    catch(e){setMsg(e.message||'تعذر استعادة النسخة.');}
    finally{setBusy(false);}
  };

  return <div className="backupView">
    <div className="backupHeader"><h1><Database/> النسخ الاحتياطي</h1><p>نسخ PostgreSQL حقيقية محفوظة تلقائيًا داخل مجلد النسخ الاحتياطية في الجهاز.</p></div>
    <div className="backupGrid">
      <section className="backupCard backupHistory">
        <div className="backupCardHead"><Database/><div><h2>النسخ الاحتياطية المتاحة</h2><strong>{info.files?.length||0} نسخة محفوظة</strong></div></div>
        {latest ? <div className="latestBackupInfo">
          <div className="latestBackupTitle"><Clock size={16}/><strong>أحدث نسخة</strong><span>{new Date(latest.modifiedAt).toLocaleString('ar-DZ')}</span></div>
          <div className="latestBackupDetails"><b>{latest.name}</b><small>{formatSize(latest.size||0)}</small></div>
          <div className="backupPath"><FolderOpen size={15}/>{info.directory||'—'}</div>
        </div> : <div className="restoreEmpty">لا توجد نسخ احتياطية بعد.</div>}
        <div className="restoreList backupHistoryList">
          {info.files?.length ? info.files.map(file=><div className="restoreRow" key={file.name}>
            <div><b>{file.name}</b><small>{new Date(file.modifiedAt).toLocaleString('ar-DZ')} · {formatSize(file.size)}</small></div>
            <button className="uploadBtn" onClick={()=>restore(file.name)} disabled={busy}><RotateCcw size={17}/> استعادة</button>
          </div>) : null}
        </div>
      </section>


      <section className="backupCard autoBackup">
        <div className="backupCardHead"><RefreshCw/><div><h2>النسخ التلقائي</h2><strong>اختر التكرار والوقت أو عدة أوقات</strong></div></div>
        <div className="backupSettings">
          <label>التكرار<select value={schedule.frequency} onChange={e=>setSchedule({...schedule,frequency:e.target.value})}><option value="daily">يومي</option><option value="weekly">أسبوعي</option><option value="monthly">شهري</option></select></label>
          <label className="backupToggle"><input type="checkbox" checked={schedule.enabled} onChange={e=>setSchedule({...schedule,enabled:e.target.checked})}/> تفعيل الحفظ التلقائي</label>
        </div>
        <div className="backupTimes">
          {(schedule.times||[]).map((time,index)=><div className="backupTimeRow" key={`${index}-${time}`}><input type="time" value={time} onChange={e=>setTime(index,e.target.value)}/><button type="button" className="iconBtn" onClick={()=>removeTime(index)} title="حذف الوقت"><Trash2 size={16}/></button></div>)}
          <button type="button" className="addTimeBtn" onClick={addTime}><Plus size={16}/> إضافة وقت</button>
        </div>
        <small>يمكن اختيار أكثر من وقت في اليوم. يعمل الحفظ تلقائيًا من خدمة الـAPI أثناء تشغيل البرنامج.</small>
        <div className="backupActions"><button className="saveBackup" onClick={saveSchedule} disabled={busy}><Save size={17}/> حفظ الجدولة</button><button className="saveBackup createBackupNow" onClick={createNow} disabled={busy}><Download size={17}/> حفظ نسخة الآن</button></div>
      </section>
    </div>
    <ReturnRepair/>
    {msg&&<div className="backupMessage">{msg}</div>}
  </div>
}

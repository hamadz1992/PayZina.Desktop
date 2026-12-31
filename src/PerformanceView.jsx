import React,{useState,useEffect} from 'react';
import {api} from './api-client.js';
import './performance.css';

let crashes=0,rejections=0;
window.addEventListener('error',()=>crashes++);
window.addEventListener('unhandledrejection',()=>rejections++);

export default function PerformanceView(){
  const [minutes,setMinutes]=useState(15);
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    let closed=false,timer;
    async function refresh(){
      try{
        const result=await api('/performance?minutes='+minutes);
        if(!closed){setData(result);setError('')}
      }catch(e){
        if(closed)return;
        setError(e.status===403?'تحتاج إلى صلاحية إدارة الصلاحيات لعرض الأداء.':'تعذر تحديث القياسات. تحقق من الخادم المحلي.');
        if(e.status===403)return;
      }
      if(!closed)timer=setTimeout(refresh,10000);
    }
    refresh();
    return ()=>{closed=true;clearTimeout(timer)};
  },[minutes]);
  if(error||!data)return <p role="status">{error||'جارٍ قراءة مؤشرات الأداء…'}</p>;
  const sum=(type,key)=>data.items.filter(i=>i.type===type).reduce((s,i)=>s+i[key],0);
  const cards=[
    ['طلبات API',sum('api','count'),'قيد التنفيذ الآن '+data.active],
    ['استعلامات PostgreSQL',sum('sql','count'),'اتصالات مشغولة '+data.busy+' من '+data.capacity+' · انتظار '+data.waiting],
    ['أخطاء الخادم والانقطاع',sum('api','errors'),'أخطاء الاستعلامات '+sum('sql','errors')],
    ['أخطاء الواجهة',crashes+rejections,'منذ فتح النافذة · أخطاء غير معالجة في المهام الخلفية '+rejections],
    ['طلبات بطيئة',sum('api','slow'),'استعلامات بطيئة '+sum('sql','slow')],
    ['ذاكرة الخادم',data.rss+' MB','تأخر حلقة الأحداث P95 منذ التشغيل '+(data.lag??'—')+' ملث']
  ];
  const peak=Math.max(1,...data.traffic);
  return <section className="pzPerf" dir="rtl">
    <header><h2>أداء الجهاز</h2><select aria-label="الفترة" value={minutes} onChange={e=>{setData(null);setMinutes(Number(e.target.value))}}>
      <option value="15">آخر 15 دقيقة</option><option value="60">آخر ساعة</option></select></header>
    <p>تحديث كل 10 ثوانٍ · يعمل الخادم منذ {Math.floor(data.uptime/60)} دقيقة · تُصفّر القياسات عند إعادة التشغيل.</p>
    <div className="pzStats">{cards.map(([label,value,note])=><article key={label}>{label}<strong dir="ltr">{value}</strong><small>{note}</small></article>)}</div>
    <h3>الطلبات في الدقيقة · الذروة {Math.max(...data.traffic)}</h3>
    <div className="pzBars" dir="ltr">{data.traffic.map((n,i)=><span key={i} style={{height:Math.max(2,100*n/peak)+'%'}} title={'قبل '+(minutes-i-1)+' دقيقة · '+n+' طلب'}/>)}</div>
    <header><small>الآن</small><small>بداية الفترة</small></header>
    <p>الترتيب حسب الوقت الإجمالي. الأزمنة بالمللي ثانية. P95 حد تقريبي لزمن 95٪ من العمليات.</p>
    {['api','sql','sync'].map(t=><React.Fragment key={t}>
      <h3>{t==='sync'?'مزامنة الهاتف الدورية · بطيء من 500 ملث':t==='sql'?'الاستعلامات حسب المصدر · بطيء من 200 ملث':'مسارات API · بطيء من 500 ملث'}</h3>
      <div className="pzScroll"><table><thead><tr>{['العملية','العدد','المتوسط','P95','الأقصى','بطيئة','أخطاء'].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{data.items.filter(r=>r.type===t).map(r=><tr key={r.name}><td dir="ltr">{r.name}</td>{['count','avg','p95','max','slow','errors'].map(k=><td key={k} className={r[k]&&['slow','errors'].includes(k)?'pzWarn':''}>{r[k]}</td>)}</tr>)}</tbody></table></div>
      {!sum(t,'count')&&<p>لا توجد عمليات خلال الفترة.</p>}
    </React.Fragment>)}
  </section>;
}

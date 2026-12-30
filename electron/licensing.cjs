'use strict';
const {windowsLicenses,products}=require('../server/device-license.cjs');
const endpoint='https://payzina-admin-production.up.railway.app/api/desktop-license';

function createLicensing(directory,required,{open=windowsLicenses,request=fetch}={}) {
  let local, busy=false;
  function status(){
    if(required && !local){
      try { local=open(directory); }
      catch { return {error:'تعذّر قراءة هوية الكمبيوتر. أعد المحاولة أو تواصل مع الدعم.',active:{}}; }
    }
    return {device:local?.device, active:Object.fromEntries(products.map(p=>[p,!required || local.stores[p].active()]))};
  }
  async function contact(){
    try{
      const res=await request(endpoint+'/info',{signal:AbortSignal.timeout(6000),redirect:'error'});
      const value=(await res.json()).contact;
      return typeof value==='string'?value.slice(0,120):'';
    }catch{return '';}
  }
  async function activate(product,input) {
    if(busy || !required || !products.includes(product) || typeof input!=='string' || input.length>200) return {error:'تحقق من السيريال.'};
    const current=status();
    if(current.error)return current;
    if(product!=='desktop'&&!current.active.desktop)return {error:'فعّل البرنامج أولًا.'};
    if(current.active[product])return current;
    busy=true;
    try {
      let serial=input.trim();
      if(/^PZ2-/i.test(serial)){
        try{
          const res=await request(endpoint+'/activate',{
            method:'POST',headers:{'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(18000),
            body:JSON.stringify({device:local.device,product,serial:serial.toUpperCase()})
          });
          if(res.status===409)return {error:'السيريال غير صالح لهذه الخدمة أو مرتبط بجهاز آخر.'};
          if(res.status===429)return {error:'محاولات كثيرة. حاول بعد 15 دقيقة.'};
          if(!res.ok)throw new Error('unavailable');
          serial=(await res.json()).serial;
        }catch{return {error:'تعذر الاتصال بخادم التفعيل. تحقق من الإنترنت وأعد المحاولة.'};}
      }
      if(!local.stores[product].activate(serial))return {error:'السيريال لا يطابق هذا الجهاز أو هذه الخدمة.'};
      return status();
    }catch{return {error:'تعذّر حفظ التفعيل على هذا الجهاز.'};}
    finally{busy=false;}
  }
  return {status,activate,contact};
}
module.exports={createLicensing};

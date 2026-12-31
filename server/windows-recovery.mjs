import {randomUUID} from 'node:crypto';
const failure=(message,statusCode=503)=>Object.assign(new Error(message),{statusCode});
const storageError=()=>failure('تعذّر الوصول إلى التخزين الآمن. أعد فتح تطبيق Windows المحدّث.');
function protectedKey(operation,secret){
  return new Promise((resolve,reject)=>{
    if(!process.connected||!process.send)return reject(storageError());
    const id=randomUUID();
    const timer=setTimeout(()=>finish(),10000);
    function finish(reply){
      clearTimeout(timer);
      process.off('message',receive);
      if(reply?.ok)resolve(reply.secret);
      else reject(storageError());
    }
    function receive(m){if(m?.type==='windows-recovery'&&m.id===id)finish(m);}
    process.on('message',receive);
    process.send({type:'windows-recovery',operation,secret,id},e=>{if(e)finish();});
  });
}

export function recoveryClient({identity,probe,endpoint,storage=protectedKey,activate,post=fetch}){
  let busy=false;
  async function commit(key){
    await storage('commit',key);
    activate(key);
  }
  // If approval reached the relay but its reply was lost, only a successful
  // signed request with the staged key can promote it on the next startup.
  async function reconcile(){
    const key=await storage('read');
    if(!key)return false;
    try{await probe(key);}
    catch(e){
      if(e.httpStatus!==401)throw failure('تعذّر التحقق من طلب سابق. تحقق من الاتصال وأعد المحاولة.');
      await storage('discard',key);
      return false;
    }
    await commit(key);
    return true;
  }
  async function run(owner,password,resume=false){
    if(busy)throw failure('طلب الاسترجاع قيد التنفيذ.',409);
    busy=true;
    try{
      const {storeId,installationId,ownerSourceUserId,registrationState}=await identity();
      if(!resume && owner!==ownerSourceUserId)throw failure('الاسترجاع متاح لمالك المتجر فقط.',403);
      if(!storeId||registrationState!=='registered')throw failure('المتجر غير مسجّل سحابيًا.',409);
      if(await reconcile())return {recovered:true};
      if(resume)return {recovered:false};
      if(typeof password!=='string'||!password.length||password.length>128)throw failure('أدخل كلمة سر الاسترجاع.',400);
      const url=endpoint();
      if(!url)throw failure('خدمة المزامنة غير مهيأة.');
      const installationSecret=await storage('stage');
      const base={storeId,installationId,ownerSourceUserId,installationSecret};
      async function call(action,extra){
        let response,data;
        try{
          response=await post(url+'/api/windows/recovery/'+action,{
            method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({...base,...extra}),signal:AbortSignal.timeout(20000)
          });
          data=await response.json();
        }catch{
          throw failure('انقطع الاتصال بخدمة الاسترجاع. أعد المحاولة للتحقق من حالة الاعتماد.');
        }
        if(!response.ok||!data?.ok){
          if([400,403,409,429].includes(response.status))await storage('discard',installationSecret);
          throw failure(data?.error||'تعذّر الاسترجاع.',[400,403,409,429].includes(response.status)?response.status:503);
        }
        return data.data;
      }
      const ticket=(await call('request',{}))?.ticket;
      if(!/^[A-Za-z0-9_-]{43}$/.test(ticket||''))throw failure('طلب الاسترجاع غير صالح.');
      if((await call('approve',{ticket,password}))?.approved!==true)throw failure('لم يتم تأكيد الاسترجاع.');
      await commit(installationSecret);
      return {recovered:true};
    }finally{busy=false;}
  }
  return {recover:run,resume:()=>run(null,null,true)};
}

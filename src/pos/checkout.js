// Store only a random attempt ID per cashier. Wait for durable commit before POST.
function journal(owner, value){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('payzina-checkout',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('pending');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      try{
        const tx=db.transaction('pending','readwrite',{durability:'strict'});
        const store=tx.objectStore('pending');
        const op=value===undefined?store.get(owner):value===null?store.delete(owner):store.put(value,owner);
        tx.oncomplete=()=>resolve(op.result);
        tx.onabort=()=>reject(tx.error);
      }catch(e){reject(e)}
      finally{db.close()}
    };
  }).catch(()=>{throw new Error('تعذر الوصول إلى سجل البيع الآمن. لا تمسح بيانات البرنامج. تحقّق من الفواتير قبل إعادة المحاولة.')});
}

export function checkoutSession(api,save=journal,onSettled){
  let previous=null;
  return async function checkout(payload,cart){
    const {id:owner}=await api('/auth/me');
    if(!owner)throw new Error('تعذر تحديد البائع.');
    return navigator.locks.request('payzina-sale-'+owner,{ifAvailable:true},async lock=>{
      if(!lock)throw new Error('توجد عملية بيع قيد التحقق. انتظر حتى تكتمل.');
      let requestId=await save(owner);
      const signature=JSON.stringify(payload);
      if(requestId && (!payload || previous?.requestId!==requestId || previous.signature!==signature || previous.cart!==cart)){
        const result=await api('/sales/reconcile',{method:'POST',body:JSON.stringify({requestId})});
        if(typeof result?.saved!=='boolean')throw new Error('تعذر التحقق من البيع السابق.');
        window.alert(result.saved
          ? 'تم حفظ الفاتورة السابقة رقم '+result.invoice+' بالفعل. راجع سجل المبيعات ولا تسجلها مرة أخرى.'
          : 'لم تُحفظ الفاتورة السابقة. أُغلقت المحاولة المعلّقة. راجع السلة قبل إتمام البيع.');
        await onSettled?.(result.saved,{clearCart:previous===null});
        await save(owner,null);
        previous=null;
        if(payload)throw new Error('توقّف الإرسال لمراجعة العملية السابقة.');
        return;
      }
      if(!payload)return;
      if(!requestId){
        requestId=crypto.randomUUID();
        await save(owner,requestId);
      }
      previous={requestId,signature,cart};
      let receipt;
      try{
        receipt=await api('/sales',{method:'POST',body:JSON.stringify({...payload,requestId,cashierId:owner})});
        if(!receipt?.id)throw new Error('لم يصل تأكيد البيع.');
      }catch(e){
        if([400,422].includes(e.status)){
          await save(owner,null);
          previous=null;
        }
        throw e;
      }
      previous=null;
      await onSettled?.(true,{clearCart:true});
      await save(owner,null);
      return receipt;
    });
  };
}

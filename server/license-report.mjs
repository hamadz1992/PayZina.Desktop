import {createHmac} from 'node:crypto';
import {hostname} from 'node:os';
import endpoint from './desktop-cloud-endpoint.cjs';

export function createReporter({credentials,query,request=fetch}){
  let pending=false,dirty=false,last='';
  return async function report(){
    if(pending){dirty=true;return;}
    pending=true;
    try{
      do{
        dirty=false;
        const license=credentials();
        if(!license)return;
        const {rows:[row]}=await query(`SELECT i.installation_id,
          CASE WHEN i.registration_state='registered' THEN i.store_id END AS store_id,
          s.store_name FROM cloud_store_identity i LEFT JOIN store_settings s ON s.id=1
          WHERE i.singleton=true`);
        if(!row?.installation_id)return;
        const snapshot=[license.device,row.installation_id,row.store_id||null,
          String(row.store_name||'').trim().slice(0,120),hostname().slice(0,100),
          (process.env.PZ_DESKTOP_VERSION||'').slice(0,40)];
        if(last===JSON.stringify(snapshot))continue;
        const payload=JSON.stringify([...snapshot,Date.now()]);
        const proof=createHmac('sha256',license.serial).update('installation/v1:'+payload).digest('hex');
        const res=await request(endpoint+'/installation',{
          method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({payload,proof}),
          redirect:'error',signal:AbortSignal.timeout(12000)
        });
        if(res.ok && (await res.json()).ok)last=JSON.stringify(snapshot);
      }while(dirty);
    }catch{
      // Offline activation and local sales must remain available. Retry on the next tick.
    }finally{pending=false;}
  };
}

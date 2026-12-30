import {createHmac,timingSafeEqual} from 'node:crypto';
const valid = value => typeof value==='string' && /^PZ-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(value);
const directory='desktop_license_directory', events='desktop_license_events';
const fields='device_code,customer,shop,phone,licenses,pending,installation_id,reported_shop,computer_name,app_version,reported_at,linked_store_id';
const invalid=[400,{error:'تحقق من البيانات المدخلة.'}];

export async function manageLicenses(input,{rows,insert,upsert,patch,service,actor}){
  const {action,device,product,target,page=0}=input;
  if(!Number.isSafeInteger(page)||page<0||page>100000)return invalid;
  const filter={offset:String(page*20)};
  if(action==='search'){
    const q=String(input.query||'').trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632));
    if(q.length>120)return invalid;
    const term=q.replace(/[^\p{L}\p{N} -]/gu,' ').trim();
    if(q&&!term)return invalid;
    if(term){
      const parts=['device_code','customer','shop','reported_shop','computer_name'].map(k=>k+'.ilike.*'+term+'*');
      if(/^[+0-9 ().-]+$/.test(q)&&/\d/.test(q))parts.push('phone_digits.like.*'+q.replace(/\D/g,'')+'*');
      filter.or='('+parts.join(',')+')';
    }
    if(input.pending===true)filter.pending='eq.true';
    const data=await rows(directory,fields,filter,'last_activity.desc,device_code.asc',21);
    return [200,{devices:data.slice(0,20),more:data.length>20}];
  }
  if(!valid(device))return invalid;
  const match={device_code:'eq.'+device};
  const [client]=await rows(directory,fields+',notes',match);
  if(!client)return [404,{error:'لا توجد تراخيص مسجلة لهذا الجهاز.'}];
  if(action==='details'){
    const history=await rows(events,'id,product,action,target,created_at,closed_at,actor',
      {...match,...filter},'created_at.desc,id.desc',21);
    return [200,{client,history:history.slice(0,20),more:history.length>20}];
  }
  if(action==='save'){
    const profile={device_code:device};
    for(const [key,max] of Object.entries({customer:100,shop:120,phone:30,notes:1000})){
      if(typeof input[key]!=='string'||input[key].length>max)return invalid;
      profile[key]=input[key].trim();
    }
    profile.phone=profile.phone.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632));
    if(!/^[0-9 +().-]*$/.test(profile.phone))return invalid;
    await upsert('desktop_license_clients',profile,'device_code');
    return [200,{ok:true}];
  }
  if(action==='close' && typeof input.id==='string' && /^[0-9a-f-]{36}$/.test(input.id)){
    const changed=await patch(events,{...match,id:'eq.'+input.id,action:'eq.transfer',closed_at:'is.null'},
      {closed_at:new Date().toISOString()});
    return changed.length?[200,{ok:true}]:invalid;
  }
  if(typeof product!=='string'||!Object.hasOwn(client.licenses,product))return invalid;
  const event={device_code:device,product,actor,action};
  if(action==='reissue'){
    const serial=service().reissue(device,product);
    await insert(events,event);
    return [200,{serial}];
  }
  if(action==='transfer'&&valid(target)&&target!==device){
    try{await insert(events,{...event,target});}
    catch(e){
      if(e.status===409)return [409,{error:'يوجد طلب نقل مفتوح لهذا الترخيص.'}];
      throw e;
    }
    return [201,{ok:true}];
  }
  return invalid;
}

const uuid=value=>typeof value==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
export async function recordInstallation({payload,proof},{service,upsert}){
  if(typeof payload!=='string'||typeof proof!=='string'||!/^[a-f0-9]{64}$/.test(proof))return invalid;
  let data;
  try{data=JSON.parse(payload);}catch{return invalid;}
  if(!Array.isArray(data)||data.length!==7)return invalid;
  const [device,installation,store,shop,computer,version,time]=data;
  if(!valid(device)||!uuid(installation)||(store!==null&&!uuid(store))||
    !Number.isSafeInteger(time)||Math.abs(Date.now()-time)>600000||
    ![shop,computer,version].every((v,i)=>typeof v==='string'&&v.length<=[120,100,40][i]))return invalid;
  const cert=service().reissue(device,'desktop');
  const expected=createHmac('sha256',cert).update('installation/v1:'+payload).digest();
  if(!timingSafeEqual(expected,Buffer.from(proof,'hex')))return [403,{error:'تعذّر التحقق من التفعيل.'}];
  await upsert('desktop_license_installations',{
    device_code:device,installation_id:installation,store_id:store,shop_name:shop.trim(),
    computer_name:computer,app_version:version,reported_at:new Date().toISOString()
  },'device_code');
  return [200,{ok:true}];
}

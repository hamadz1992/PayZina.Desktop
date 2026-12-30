const valid = value => typeof value==='string' && /^PZ-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(value);
const directory='desktop_license_directory', events='desktop_license_events';
const fields='device_code,customer,shop,phone,licenses,pending';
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
      const parts=['device_code','customer','shop'].map(k=>k+'.ilike.*'+term+'*');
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

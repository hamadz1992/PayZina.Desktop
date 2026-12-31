const base = 'https://sfkexloenuyjkofkrktl.supabase.co/functions/v1/payzina-admin';
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/api/version') {
      return json({revision:'__BUILD_REVISION__',backupBinding:typeof env.BACKUPS?.list === 'function'});
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if(url.pathname==='/api/desktop-license/backup'){
      if(request.headers.has('origin'))return new Response(null,{status:403});
      try{return await backups(request,env.BACKUPS,url);}catch{return json({},502);}
    }
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return new Response(null,{status:403});
    const headers = new Headers(request.headers);
    headers.set('x-pz-host',url.host);
    if(url.pathname==='/api/care-report'){
      if(request.method!=='PUT'||request.headers.has('origin'))return json({},403);
      try{return await saveCare(request,env.BACKUPS)}catch{return json({},502)}
    }
    const health=url.pathname==='/api/device-health';
    if(health && request.method==='PUT'){
      if(request.headers.has('origin'))return json({},403);
      try{return await saveHealth(request,env.BACKUPS)}catch{return json({},502)}
    }
    if(url.pathname==='/api/update-check'){
      try{return await rolloutClient(request,env.BACKUPS)}catch{return json({},503)}
    }
    const rollout=url.pathname==='/api/rollout';
    const ops=rollout||url.pathname==='/api/operations';
    if(ops && request.method==='POST'){
      if(origin!==url.origin || !request.headers.get('content-type')?.startsWith('application/json'))return json({},403);
      headers.delete('content-length');
    }
    if(health || ops || url.pathname==='/api/r2-usage'){
      if(request.method!=='GET' && !(ops && request.method==='POST'))return json({},405);
      try{
        const auth=await fetch(base+'/api/me',{headers,redirect:'error'});
        if(!auth.ok)return json({},403);
        const session=await auth.json();
        if(!session.authenticated || !session.mfaEnabled || session.setupRequired)return json({},403);
        if(rollout)return await rolloutAdmin(request,env.BACKUPS);
        if(ops)return await operations(request,url,env.BACKUPS);
        if(health){
          const device=url.searchParams.get('device');
          if(!devicePattern.test(device))return json({},400);
          if(!env.BACKUPS)return json({},503);
          const file=await env.BACKUPS.get('health/'+device+'.json');
          return json(file?{at:file.uploaded,report:await file.json()}:{report:null});
        }
        if(!env.BACKUPS)return json({connected:false});
        return json({connected:true,uploadLimit,...await usage(env.BACKUPS)});
      }catch{return json({},502);}
    }
    return fetch(base + url.pathname + url.search, {
      method:request.method, headers, body:request.body, redirect:'manual'
    });
  }
};

const uploadLimit = 9_000_000_000;
const maxSize = 48 * 1024 * 1024;
const decode = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c=>c.charCodeAt(0));
const json = (data,status=200) => Response.json(data,{status,headers:{'cache-control':'no-store'}});

const devicePattern=/^PZ-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/;
async function licensedDevice(request,product){
  const device=request.headers.get('x-pz-device')||'';
  const sig=request.headers.get('authorization')?.match(/^Bearer PZ1\.([\w-]{86})$/)?.[1];
  if(!sig || !devicePattern.test(device))return null;
  const key=await crypto.subtle.importKey('spki',decode('MCowBQYDK2VwAyEAH+cixJf3ftuPrAP/NyhcBT6sjg4+lGkeF1RV5SYyym4='),'Ed25519',false,['verify']);
  const message=new TextEncoder().encode('PayZina.Desktop/license/v1:'+product+':'+device);
  if(!await crypto.subtle.verify('Ed25519',key,decode(sig),message))return null;
  return device;
}

async function backups(request,bucket,url){
  const device=await licensedDevice(request,'backup');
  if(!device)return json({},403);
  if(!bucket)return json({},503);
  const prefix='v1/'+device+'/';
  const versions=async()=>{
    const page=await bucket.list({prefix});
    if(page.truncated)throw new Error('Unexpected version count');
    return page.objects.filter(o=>/^[0-9a-f-]{36}\.pzb$/.test(o.key.slice(prefix.length)))
      .sort((a,b)=>b.uploaded-a.uploaded || b.key.localeCompare(a.key));
  };
  if(request.method==='GET'){
    const rows=(await versions()).slice(0,3);
    if(url.searchParams.has('list'))return json({versions:rows.map(o=>({
      id:o.key.slice(prefix.length,-4),size:o.size,date:o.uploaded
    }))});
    const id=url.searchParams.get('version');
    const row=id?rows.find(o=>o.key===prefix+id+'.pzb'):rows[0];
    const file=row && await bucket.get(row.key);
    if(!file)return json({},404);
    return new Response(file.body,{headers:{'content-type':'application/octet-stream','cache-control':'no-store'}});
  }
  if(request.method!=='PUT')return json({},405);
  const length=Number(request.headers.get('content-length'));
  if(!Number.isSafeInteger(length)||length<=48||length>maxSize)return json({},413);
  const checksum=request.headers.get('x-pz-sha256');
  if(!/^[0-9a-f]{64}$/.test(checksum))return json({},400);
  // Reserve headroom for concurrent requests. This checks this bucket only.
  if((await usage(bucket)).total+length>uploadLimit)return json({},507);
  const bytes=await request.arrayBuffer();
  if(bytes.byteLength!==length || new DataView(bytes).getUint32(0)!==0x505a4231)return json({},400);
  const name=prefix+crypto.randomUUID()+'.pzb';
  const saved=await bucket.put(name,bytes,{sha256:checksum});
  if(!saved || saved.size!==length)return json({},502);
  const expired=(await versions()).slice(3);
  if(expired.length)await bucket.delete(expired.map(o=>o.key));
  return json({ok:true});
}

async function usage(bucket){
  let total=0,count=0,backupBytes=0,cursor;
  do {
    const page=await bucket.list({limit:1000,cursor});
    for(const o of page.objects){
      total+=o.size;
      if(o.key.startsWith('v1/') && o.key.endsWith('.pzb')){
        count++;
        backupBytes+=o.size;
      }
    }
    cursor=page.truncated?page.cursor:undefined;
  } while(cursor);
  return {total,count,backupBytes};
}

const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
function validHealth(data){
  const only=(obj,keys)=>obj && typeof obj==='object' && !Array.isArray(obj) &&
    Object.keys(obj).every(k=>keys.includes(k));
  const stats=['count','errors','slow'];
  const gauges=['active','rss','busy','waiting','capacity','uptime'];
  const types=['api','sql','sync'];
  if(data?.backup!==undefined && !(only(data.backup,['ageHours','schedule']) &&
    (data.backup.ageHours===null||integer(data.backup.ageHours)) &&
    ['daily','weekly','monthly','manual'].includes(data.backup.schedule)))return false;
  if(!only(data,[...gauges,'backup','lag','traffic','events','totals','items']) ||
    !gauges.every(k=>integer(data[k])) || !(data.lag===null||integer(data.lag)) ||
    !Array.isArray(data.traffic)||data.traffic.length!==60||!data.traffic.every(integer)||
    !only(data.events,['renderer','login','limited','forbidden','unauthorized'])||
    !Object.values(data.events).every(integer)||!only(data.totals,types)||
    !types.every(t=>only(data.totals[t],stats)&&stats.every(k=>integer(data.totals[t][k]))))return false;
  const metrics=[...stats,'avg','max','p95'];
  const route='(?:GET|PUT|POST|PATCH|OPTIONS|DELETE|OTHER) /api/(?:auth|catalog|discovery|favorites|import|roles|zakat|cloud|customers|expenses|products|sales|returns|suppliers|settings|reports(?:/(?:dashboard|top-products|daily-sales|expense-summary|debtors|stagnant-products))?|diagnostics|backup|backups|users|permissions|inventory|health|mobile|setup|sync|dashboard|purchases|other)';
  const labels={api:new RegExp('^'+route+'$'),sql:new RegExp('^(SELECT|UPDATE|DELETE|INSERT|BEGIN|COMMIT|ROLLBACK|WITH|OTHER) · (background|'+route+')$'),sync:/^مزامنة الهاتف$/};
  return Array.isArray(data.items)&&data.items.length<=21&&data.items.every(r=>
    only(r,[...metrics,'name','type'])&&types.includes(r.type)&&typeof r.name==='string'&&
    labels[r.type].test(r.name)&&metrics.every(k=>integer(r[k])));
}

async function saveHealth(request,bucket){
  const device=await licensedDevice(request,'desktop');
  if(!device)return json({},403);
  if(!bucket)return json({},503);
  const length=Number(request.headers.get('content-length'));
  if(!Number.isSafeInteger(length)||length<1||length>8192)return json({},413);
  const data=await request.json().catch(()=>null);
  if(!validHealth(data))return json({},400);
  const key='health/'+device+'.json';
  const last=await bucket.head(key);
  if(last && Date.now()-last.uploaded.getTime()<300000)return json({},429);
  const {api,sql,sync}=data.totals;
  const brief={...data.events,api:api.errors,sql:sql.errors,sync:sync.errors,slow:api.slow+sql.slow,waiting:data.waiting,backup:data.backup};
  const saved=await bucket.put(key,JSON.stringify(data),{customMetadata:{brief:JSON.stringify(brief)},onlyIf:last?{etagMatches:last.etag}:{etagDoesNotMatch:'*'}});
  return json({ok:!!saved},saved?200:409);
}

// Only the MFA-gated route above can access operations. Keep billing outside backup prefixes.
async function operations(request,url,bucket){
  if(!bucket)return json({error:'تخزين R2 غير متاح'},503);
  const device=url.searchParams.get('device');
  if(device===null && request.method==='GET'){
    const devices={};
    let cursor;
    do{
      const page=await bucket.list({cursor,include:['customMetadata']});
      for(const obj of page.objects){
        const [prefix,part]=obj.key.split('/');
        if(!['health','ops','v1','care'].includes(prefix))continue;
        const id=part?.replace(/\.json$/,'');
        if(!devicePattern.test(id))continue;
        const row=devices[id]??={};
        if(prefix==='v1'){
          if(obj.key.endsWith('.pzb'))row.cloud=Math.max(row.cloud||0,+obj.uploaded);
        }else{
          if(prefix==='care')row.careAt=+obj.uploaded;
          if(prefix==='health')row.at=+obj.uploaded;
          if(obj.customMetadata?.brief)row[prefix]=JSON.parse(obj.customMetadata.brief);
        }
      }
      cursor=page.truncated?page.cursor:undefined;
    }while(cursor);
    let telegram=null;
    try{
      const response=await fetch(base.replace('/payzina-admin','/bazaar-error-relay/health'),{redirect:'error',signal:AbortSignal.timeout(4000)});
      if(response.ok)telegram=(await response.json()).configured===true;
    }catch{}
    return json({devices,telegram,now:Date.now()});
  }
  if(!devicePattern.test(device))return json({},400);
  const key='ops/'+device+'.json';
  const previous=await bucket.get(key);
  const data=previous?await previous.json():{tickets:[],plans:[]};
  const revision=previous?.etag||'new';
  if(request.method==='GET')return json({data,revision});
  if(!(Number(request.headers.get('content-length'))>0 && Number(request.headers.get('content-length'))<=4096))return json({},413);
  const input=await request.json().catch(()=>null);
  const invalid=()=>json({error:'تحقق من الحقول والمبلغ والتاريخ.'},400);
  const retry=()=>json({error:'تغيّر السجل. أعد فتح الجهاز وتحقق من آخر عملية قبل المحاولة.'},409);
  if(!input)return invalid();
  if(input.revision!==revision)return retry();
  const text=typeof input.text==='string'?input.text.trim():'';
  if(text.length>350)return invalid();
  const at=new Date().toISOString(),id=crypto.randomUUID();
  const money=n=>integer(n)&&n>0;
  const date=s=>typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s)&& Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
  if(input.action==='ticket' && text){
    data.tickets.unshift({id,text,at,status:'open',history:[]});
  }else if(input.action==='status'){
    const item=data.tickets.find(t=>t.id===input.id);
    if(!item||!['open','working','closed'].includes(input.status))return invalid();
    item.history.push({at,text,status:input.status});
    item.status=input.status;
  }else if(input.action==='plan'&&text&&date(input.start)&&date(input.end)&&input.end>=input.start&&money(input.amount)){
    data.plans.unshift({id,text,at,start:input.start,end:input.end,amount:input.amount,payments:[]});
  }else if(input.action==='payment'&&money(input.amount)){
    const plan=data.plans.find(p=>p.id===input.id);
    if(!plan||plan.payments.reduce((s,p)=>s+p.amount,0)+input.amount>plan.amount)return invalid();
    plan.payments.push({id,at,text,amount:input.amount});
  }else return invalid();
  const brief={open:data.tickets.filter(t=>t.status!=='closed').length,
    end:data.plans.map(p=>p.end).sort().at(-1),
    owed:data.plans.reduce((s,p)=>s+p.amount-p.payments.reduce((a,b)=>a+b.amount,0),0)};
  const saved=await bucket.put(key,JSON.stringify(data),{customMetadata:{brief:JSON.stringify(brief)},
    onlyIf:previous?{etagMatches:revision}:new Headers({'If-None-Match':'*'})});
  return saved?json({data,revision:saved.etag,brief}):retry();
}

// One current report per licensed machine. Only operations (MFA) exposes the summary.
async function saveCare(request,bucket){
  const device=await licensedDevice(request,'desktop');
  if(!device)return json({},403);
  if(!bucket)return json({},503);
  const length=Number(request.headers.get('content-length'));
  if(!Number.isInteger(length)||length<1||length>128)return json({},413);
  const data=await request.json().catch(()=>null);
  if(!Array.isArray(data?.checks)||Object.keys(data).length!==1||
    data.checks.length!==4||!data.checks.every(n=>Number.isInteger(n)&&n>=0&&n<=3))return json({},400);
  const key='care/'+device+'.json';
  const last=await bucket.head(key);
  if(last && Date.now()-last.uploaded.getTime()<60000)return json({},429);
  const brief=JSON.stringify({checks:data.checks});
  const saved=await bucket.put(key,brief,{customMetadata:{brief},
    onlyIf:last?{etagMatches:last.etag}:{etagDoesNotMatch:'*'}});
  return json({ok:!!saved},saved?200:409);
}

// One active release. CAS prevents a concurrent edit from clearing a failure stop.
const rolloutKey='updates/current.json';
const releaseVersion=/^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
function publicPlan(plan){
 const outcomes=Object.values(plan.outcomes);
 const {version,percent,targets,paused,revision}=plan;
 return {version,percent,targets,paused,revision,count:outcomes.length,failed:outcomes.filter(x=>x==='failed').length};
}
function eligible(plan,device,version){
 if(!plan||plan.paused||version!==plan.version||plan.outcomes[device]==='failed')return false;
 if(plan.targets.length&&!plan.targets.includes(device))return false;
 return parseInt(device.slice(3,7),16)*100/65536<plan.percent;
}
async function rolloutAdmin(request,bucket){
 const last=await bucket.get(rolloutKey);
 const prior=last?await last.json():null;
 if(request.method==='GET')return json(prior?publicPlan(prior):{revision:0,paused:true,targets:[],percent:0});
 const p=await request.json().catch(()=>null);
 if(!p||typeof p.version!=='string'||!releaseVersion.test(p.version)||!Array.isArray(p.targets)||p.targets.length>500||
   !p.targets.every(d=>typeof d==='string'&&devicePattern.test(d))||!Number.isInteger(p.percent)||p.percent<0||p.percent>100||typeof p.paused!=='boolean')return json({error:'راجع الإصدار والنسبة ومعرّفات الأجهزة'},400);
 if(p.revision!==(prior?.revision||0))return json({error:'تغيرت الخطة. أعد تحميلها.'},409);
 const plan={version:p.version,targets:[...new Set(p.targets)],percent:p.percent,paused:p.paused,
 revision:p.revision+1,outcomes:prior?.version===p.version?prior.outcomes:{}};
 const ok=await bucket.put(rolloutKey,JSON.stringify(plan),{onlyIf:last?{etagMatches:last.etag}:{etagDoesNotMatch:'*'}});
 return ok?json(publicPlan(plan)):json({},409);
}
async function rolloutClient(request,bucket){
 if(request.method!=='POST'||request.headers.has('origin'))return json({},403);
 const device=await licensedDevice(request,'desktop');
 if(!device)return json({},403);
 const p=await request.json().catch(()=>null);
 if(!p||!releaseVersion.test(p.version)||!['check','ok','failed'].includes(p.action))return json({},400);
 for(let i=0;i<4;i++){
  const file=await bucket.get(rolloutKey);
  const plan=file&&await file.json();
  const allowed=eligible(plan,device,p.version);
  if(p.action==='check')return json({allowed});
  if(!plan||plan.version!==p.version||!eligible({...plan,paused:false},device,p.version)||plan.outcomes[device]===p.action)return json({allowed:false});
  plan.outcomes[device]=p.action;
  const {failed,count}=publicPlan(plan);
  if(failed>=2&&failed/count>=0.2)plan.paused=true;
  plan.revision++;
  if(await bucket.put(rolloutKey,JSON.stringify(plan),{onlyIf:{etagMatches:file.etag}}))return json({ok:true});
 }
 return json({},409);
}

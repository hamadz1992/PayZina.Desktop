const base = 'https://sfkexloenuyjkofkrktl.supabase.co/functions/v1/payzina-admin';
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/api/version') {
      return json({revision:'__BUILD_REVISION__',backupBinding:typeof env.BACKUPS?.list === 'function'});
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    // Do not forward uploads from older clients to the upstream admin API.
    if(['/api/device-health','/api/operations'].includes(url.pathname))return new Response(null,{status:410});
    if(url.pathname==='/api/desktop-license/backup'){
      if(request.headers.has('origin'))return new Response(null,{status:403});
      try{return await backups(request,env.BACKUPS,url);}catch{return json({},502);}
    }
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return new Response(null,{status:403});
    const headers = new Headers(request.headers);
    headers.set('x-pz-host',url.host);
    const care=url.pathname==='/api/care-report';
    if(care && request.method!=='GET'){
      if(request.method!=='PUT'||request.headers.has('origin'))return json({},403);
      try{return await saveCare(request,env.BACKUPS)}catch{return json({},502)}
    }
    if(url.pathname==='/api/update-check'){
      try{return await rolloutClient(request,env.BACKUPS)}catch{return json({},503)}
    }
    const rollout=url.pathname==='/api/rollout';
    if(rollout && request.method==='POST'){
      if(origin!==url.origin || !request.headers.get('content-type')?.startsWith('application/json'))return json({},403);
      headers.delete('content-length');
    }
    if(care || rollout || url.pathname==='/api/r2-usage'){
      if(request.method!=='GET' && !(rollout && request.method==='POST'))return json({},405);
      try{
        const auth=await fetch(base+'/api/me',{headers,redirect:'error'});
        if(!auth.ok)return json({},auth.status===401?401:403);
        const session=await auth.json();
        if(!session.authenticated)return json({},401);
        if(!session.mfaEnabled || session.setupRequired)return json({},403);
        if(rollout)return await rolloutAdmin(request,env.BACKUPS);
        if(care){
          const device=url.searchParams.get('device');
          if(!devicePattern.test(device))return json({},400);
          if(!env.BACKUPS)return json({},503);
          const file=await env.BACKUPS.get('care/'+device+'.json');
          return json(file?{at:file.uploaded,checks:(await file.json()).checks}:{checks:null});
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

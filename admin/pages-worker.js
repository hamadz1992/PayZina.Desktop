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
    const health=url.pathname==='/api/device-health';
    if(health && request.method==='PUT'){
      if(request.headers.has('origin'))return json({},403);
      try{return await saveHealth(request,env.BACKUPS)}catch{return json({},502)}
    }
    if(health || url.pathname==='/api/r2-usage'){
      if(request.method!=='GET')return json({},405);
      try{
        const auth=await fetch(base+'/api/me',{headers,redirect:'error'});
        if(!auth.ok)return json({},403);
        const session=await auth.json();
        if(!session.authenticated || !session.mfaEnabled || session.setupRequired)return json({},403);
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
  if(!only(data,[...gauges,'lag','traffic','events','totals','items']) ||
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
  const saved=await bucket.put(key,JSON.stringify(data),{onlyIf:last?{etagMatches:last.etag}:{etagDoesNotMatch:'*'}});
  return json({ok:!!saved},saved?200:409);
}

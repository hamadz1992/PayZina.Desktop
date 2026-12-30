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
    // Ephemeral storage probe. Accept exactly one precomputed synthetic ciphertext.
    if(url.pathname==='/api/r2-roundtrip' && request.method==='POST'){
      if(Date.now()>1798650780331 || request.headers.get('content-length')!=='1072')return json({},403);
      const bytes=await request.arrayBuffer();
      const digest=await crypto.subtle.digest('SHA-256',bytes);
      const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
      if(hex!=='5544166f16c355a6c112ae768ae20d2ccf27653b4e10203a67debfbba9852aab')return json({},403);
      const bucket=env.BACKUPS;
      if(!bucket)return json({},503);
      const name='diagnostics/'+crypto.randomUUID()+'.pzb';
      let copy;
      try {
        await bucket.put(name,bytes,{sha256:hex});
        copy=await (await bucket.get(name)).arrayBuffer();
      } finally {
        await bucket.delete(name);
      }
      if(await bucket.head(name))return json({},502);
      return new Response(copy,{headers:{'content-type':'application/octet-stream','cache-control':'no-store'}});
    }
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return new Response(null,{status:403});
    const headers = new Headers(request.headers);
    headers.set('x-pz-host',url.host);
    if(url.pathname==='/api/r2-usage'){
      if(request.method!=='GET')return json({},405);
      try{
        const auth=await fetch(base+'/api/me',{headers,redirect:'error'});
        if(!auth.ok)return json({},403);
        const session=await auth.json();
        if(!session.authenticated || !session.mfaEnabled || session.setupRequired)return json({},403);
        if(!env.BACKUPS)return json({connected:false});
        return json({connected:true,...await usage(env.BACKUPS)});
      }catch{return json({},502);}
    }
    return fetch(base + url.pathname + url.search, {
      method:request.method, headers, body:request.body, redirect:'manual'
    });
  }
};

const maxSize = 48 * 1024 * 1024;
const decode = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c=>c.charCodeAt(0));
const json = (data,status=200) => Response.json(data,{status,headers:{'cache-control':'no-store'}});

async function backups(request,bucket,url){
  const device=request.headers.get('x-pz-device')||'';
  const sig=request.headers.get('authorization')?.match(/^Bearer PZ1\.([\w-]{86})$/)?.[1];
  if(!sig || !/^PZ-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(device))return json({},403);
  const key=await crypto.subtle.importKey('spki',decode('MCowBQYDK2VwAyEAH+cixJf3ftuPrAP/NyhcBT6sjg4+lGkeF1RV5SYyym4='),'Ed25519',false,['verify']);
  const message=new TextEncoder().encode('PayZina.Desktop/license/v1:backup:'+device);
  if(!await crypto.subtle.verify('Ed25519',key,decode(sig),message))return json({},403);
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
  if((await usage(bucket)).total+length>9000000000)return json({},507);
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
  let total=0,count=0,cursor;
  do {
    const page=await bucket.list({limit:1000,cursor});
    for(const o of page.objects){
      total+=o.size;
      if(o.key.startsWith('v1/') && o.key.endsWith('.pzb'))count++;
    }
    cursor=page.truncated?page.cursor:undefined;
  } while(cursor);
  return {total,count};
}

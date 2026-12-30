import {verify,createHash} from 'node:crypto';
const bucket='payzina-private-desktop-backups';
const maxSize=48*1024*1024;

export async function desktopBackup(req,res,publicKey,sendJson,request=fetch) {
  const device=req.headers['x-pz-device'];
  const serial=req.headers.authorization?.match(/^Bearer PZ1\.([A-Za-z0-9_-]{86})$/)?.[1];
  if(!serial || !/^PZ-(?:[0-9A-F]{4}-){7}[0-9A-F]{4}$/.test(device) ||
     !verify(null,Buffer.from('PayZina.Desktop/license/v1:backup:'+device),publicKey,Buffer.from(serial,'base64url'))) {
    return sendJson(res,403,{error:'يلزم ترخيص النسخ السحابي.'});
  }
  const id=createHash('sha256').update(device).digest('hex');
  const base=process.env.SUPABASE_URL.replace(/\/+$/,'')+'/storage/v1';
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const storage=(route,options={})=>request(base+route,{
    ...options,signal:AbortSignal.timeout(90000),redirect:'error',
    headers:{apikey:key,authorization:'Bearer '+key,...options.headers}
  });
  const fail=()=>sendJson(res,502,{error:'تعذّر الوصول للتخزين الخاص.'});
  let meta=await storage('/bucket/'+bucket);
  if(!meta.ok && req.method==='PUT' && [400,404].includes(meta.status)){
    await storage('/bucket',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({id:bucket,name:bucket,public:false,file_size_limit:maxSize})});
    meta=await storage('/bucket/'+bucket);
  }
  if(!meta.ok || (await meta.json()).public!==false)return fail();
  const object='/object/'+bucket+'/'+id+'.pzb';
  if(req.method==='GET'){
    const file=await storage(object);
    if(!file.ok)return sendJson(res,404,{error:'لا توجد نسخة متاحة.'});
    const bytes=Buffer.from(await file.arrayBuffer());
    res.writeHead(200,{'cache-control':'no-store','content-type':'application/octet-stream'});
    return res.end(bytes);
  }
  const chunks=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    if(size>maxSize)return sendJson(res,413,{error:'حجم النسخة كبير.'});
    chunks.push(chunk);
  }
  const body=Buffer.concat(chunks);
  if(size<=48||body.toString('ascii',0,4)!=='PZB1')return sendJson(res,400,{error:'ملف غير صالح.'});
  const result=await storage(object,{method:'POST',headers:{'content-type':'application/octet-stream','x-upsert':'true'},body});
  return result.ok?sendJson(res,200,{ok:true}):fail();
}

const endpoint='https://payzina-admin.pages.dev/api/desktop-license/backup';
import fs from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import path from 'node:path';
import {createBackup,getBackupDir} from './backup.mjs';
import {encryptBackup,decryptBackup} from './backup-envelope.mjs';
import {backupCredentials} from './licensed-features.mjs';

let running=false;
const fail=(message,statusCode=400)=>{throw Object.assign(new Error(message),{statusCode});};
export async function cloudBackup({action,password,version}){
  const credentials=backupCredentials();
  if(!credentials)fail('يلزم تفعيل النسخ الاحتياطي السحابي.',403);
  if(!['upload','download','list'].includes(action))fail('طلب غير صالح.');
  if(action!=='list' && (typeof password!=='string'||password.length<12||password.length>128))
    fail('اختر كلمة مرور من 12 إلى 128 حرفًا.');
  if(running)fail('عملية النسخ السحابي قيد التنفيذ.',409);
  running=true;
  try{
    const upload=action==='upload';
    let body;
    if(upload){
      const file=await createBackup();
      if(file.size+48>48*1024*1024)fail('تتجاوز النسخة حد الرفع 48 ميغابايت. حُفظت محليًا فقط.');
      body=await encryptBackup(await fs.readFile(file.path),password);
    }
    const url=new URL(endpoint);
    if(action==='list')url.searchParams.set('list','1');
    if(action==='download'&&version)url.searchParams.set('version',version);
    const response=await fetch(url,{
      method:upload?'PUT':'GET',redirect:'error',signal:AbortSignal.timeout(120000),body,
      headers:{...(body?{'x-pz-sha256':createHash('sha256').update(body).digest('hex')}:{}),'x-pz-device':credentials.device,authorization:'Bearer '+credentials.serial,'content-type':'application/octet-stream'}
    });
    if(response.status===404)fail('لا توجد نسخة متاحة لهذا الجهاز.',404);
    if(response.status===507)fail('بلغ التخزين السحابي حد الأمان. حُفظت النسخة محليًا.',507);
    if(response.status===503)fail('التخزين السحابي غير مهيأ حاليًا.',503);
    if(!response.ok)fail('تعذر الوصول إلى النسخة السحابية.',503);
    if(action==='list')return await response.json();
    if(upload){
      if((await response.json()).ok!==true)fail('تعذر تأكيد الحفظ السحابي.');
      return {uploaded:true};
    }
    const encrypted=Buffer.from(await response.arrayBuffer());
    let dump;
    try{dump=await decryptBackup(encrypted,password);}
    catch{fail('كلمة المرور خاطئة أو النسخة غير سليمة.');}
    if(dump.toString('ascii',0,5)!=='PGDMP')fail('الملف ليس نسخة PostgreSQL صالحة.');
    const directory=getBackupDir(),name='Cloud_'+randomUUID()+'.dump';
    await fs.mkdir(directory,{recursive:true});
    await fs.writeFile(path.join(directory,name),dump,{flag:'wx',mode:0o600});
    return {name};
  }finally{running=false;}
}

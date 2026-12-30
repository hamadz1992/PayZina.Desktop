import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import licenses from '../server/device-license.cjs';
import {desktopLicenses} from '../admin/desktop-licenses.mjs';

const {privateKey}=generateKeyPairSync('ed25519');
function service(){
  const records=[];
  const match=filters=>records.filter(row=>Object.entries(filters).every(([k,v])=>v==='is.null'?row[k]==null:'eq.'+row[k]===v));
  return desktopLicenses(privateKey.export({format:'der',type:'pkcs8'}).toString('base64'),{
    insert:async (_,row)=>records.push(row),
    rows:async (_,cols,filters)=>match(filters),
    patch:async (_,filters,patch)=>match(filters).map(r=>Object.assign(r,patch))
  });
}
const a=licenses.deviceCode(randomUUID(),randomUUID()),b=licenses.deviceCode(randomUUID(),randomUUID());
test('online serial binds once, survives retries and cannot cross products',async()=>{
  const s=service(), product='desktop',serial=await s.issue({kind:'online',product});
  assert.equal(await s.redeem({product:'phone',serial,device:a}),null);
  const results=await Promise.all([a,b].map(device=>s.redeem({product,device,serial})));
  assert.ok(results[0]);assert.equal(results[1],null);
  assert.equal(await s.redeem({product,device:a,serial}),results[0]);
  assert.ok(licenses.validSerial(s.publicKey,a,product,results[0]));
});
test('offline certificates are device and feature specific and persist locally',async t=>{
  const s=service(),dir=mkdtempSync(join(tmpdir(),'pz-license-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for(const product of licenses.products){
    const serial=await s.issue({kind:'offline',device:a,product});
    const store=licenses.licenseStore(dir,s.publicKey,a,product);
    assert.equal(store.active(),false);
    assert.ok(store.activate(serial));
    assert.ok(licenses.licenseStore(dir,s.publicKey,a,product).active());
    assert.equal(licenses.licenseStore(dir,s.publicKey,b,product).active(),false);
    assert.equal(store.activate(serial.slice(0,-2)+'!!'),false);
    for(const other of licenses.products)assert.equal(licenses.validSerial(s.publicKey,a,other,serial),product===other);
  }
  assert.throws(()=>licenses.deviceCode('',randomUUID()));
});

test('online activation stores a signed license and restarts offline',async t=>{
  const {createLicensing}=await import('../electron/licensing.cjs').then(m=>m.default);
  const serviceInstance=service();
  const dir=mkdtempSync(join(tmpdir(),'pz-restart-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const open=directory=>({device:a,stores:Object.fromEntries(licenses.products.map(p=>[p,licenses.licenseStore(directory,serviceInstance.publicKey,a,p)]))});
  const request=async (_,opts)=>Response.json({serial:await serviceInstance.redeem(JSON.parse(opts.body))});
  const app=createLicensing(dir,true,{open,request});
  assert.equal(app.status().active.desktop,false);
  const phone=await serviceInstance.issue({kind:'offline',device:a,product:'phone'});
  assert.ok((await app.activate('phone',phone)).error);
  const online=await serviceInstance.issue({kind:'online',product:'desktop'});
  assert.ok((await app.activate('desktop',online)).active.desktop);
  assert.ok((await app.activate("desktop",phone)).error);
  assert.ok(app.status().active.desktop);
  const restarted=createLicensing(dir,true,{open,request:()=>{throw Error('offline')}});
  assert.deepEqual(restarted.status().active,{desktop:true,backup:false,phone:false});
  assert.ok((await restarted.activate('phone',phone)).active.phone);
  assert.equal(restarted.status().active.backup,false);
});

test('cloud archives require the backup entitlement and the original encryption password',async()=>{
  const {encryptBackup,decryptBackup}=await import('../server/backup-envelope.mjs');
  const {desktopBackup}=await import('../admin/desktop-backup.mjs');
  const {Readable}=await import('node:stream');
  const s=service(), password=randomUUID(), dump=Buffer.from('PGDMP private records');
  const blob=await encryptBackup(dump,password);
  assert.ok(!blob.includes(dump));
  await assert.rejects(decryptBackup(blob,'wrong password'));
  const tampered=Buffer.from(blob);tampered[48]^=1;
  await assert.rejects(decryptBackup(tampered,password));
  let stored;
  const storage=async (url,opts)=>{
    if(url.includes('/bucket/'))return Response.json({public:false});
    if(opts.method==='POST'){stored=opts.body;return Response.json({ok:true});}
    return new Response(stored);
  };
  const previous=process.env.SUPABASE_URL;
  process.env.SUPABASE_URL='https://test.invalid';
  try{
    async function send(product,method){
      const serial=await s.issue({kind:'offline',device:a,product});
      const req=Object.assign(Readable.from([blob]),{method,headers:{'x-pz-device':a,authorization:'Bearer '+serial}});
      return desktopBackup(req,{writeHead(){},end:b=>b},s.publicKey,(_,status)=>status,storage);
    }
    assert.equal(await send('phone','PUT'),403);
    assert.equal(await send('desktop','GET'),403);
    assert.equal(await send('backup','PUT'),200);
    assert.deepEqual(await decryptBackup(await send('backup','GET'),password),dump);
  }finally{if(previous)process.env.SUPABASE_URL=previous;else delete process.env.SUPABASE_URL;}
});

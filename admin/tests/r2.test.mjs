import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {encryptBackup,decryptBackup} from '../../server/backup-envelope.mjs';

const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const source=readFileSync(new URL('../pages-worker.js',import.meta.url),'utf8');
const original=readFileSync(new URL('../../server/desktop-license-public.pem',import.meta.url),'utf8').split('\n')[1];
assert.ok(source.includes(original));
const fixture=source.replace(original,publicKey.export({format:'der',type:'spki'}).toString('base64'));
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fixture).toString('base64'));
const device='PZ-'+'1234-'.repeat(7)+'ABCD';
const password='example for tests';
const sha=bytes=>createHash('sha256').update(Buffer.from(bytes)).digest('hex');
function send(bucket,query='',body,product='backup'){
  const cert=sign(null,Buffer.from('PayZina.Desktop/license/v1:'+product+':'+device),privateKey);
  const headers={'x-pz-device':device,authorization:'Bearer PZ1.'+cert.toString('base64url')};
  if(body)Object.assign(headers,{'content-length':String(body.length),'x-pz-sha256':sha(body)});
  return worker.fetch(new Request('https://test.invalid/api/desktop-license/backup'+query,
    {method:body?'PUT':'GET',headers,body}),{BACKUPS:bucket});
}
test('private R2 retention and encrypted recovery',async()=>{
  const rows=new Map();
  let time=1;
  const bucket={
    list:async({prefix=''})=>({objects:[...rows.values()].filter(o=>o.key.startsWith(prefix))}),
    get:async key=>rows.get(key),
    put:async(key,body,opts)=>{
      assert.equal(sha(body),opts.sha256);
      const item={key,body,size:body.byteLength,uploaded:new Date(time++)};
      rows.set(key,item);return item;
    },
    delete:async keys=>keys.forEach(k=>rows.delete(k))
  };
  assert.equal((await send(null)).status,503);
  assert.equal((await send(bucket,'',null,'phone')).status,403);
  for(let n=1;n<=4;n++){
    const body=await encryptBackup(Buffer.from('PGDMP'+n),password);
    assert.equal((await send(bucket,'',body)).status,200);
  }
  assert.equal(rows.size,3);
  const {versions}=await (await send(bucket,'?list')).json();
  for(const [index,v] of versions.entries()){
    const file=await send(bucket,'?version='+v.id);
    const bytes=Buffer.from(await file.arrayBuffer());
    assert.equal(bytes.length,v.size);
    assert.equal((await decryptBackup(bytes,password)).toString(),'PGDMP'+(4-index));
  }
  assert.equal((await send(bucket,'?version=missing')).status,404);
  const bytes=await encryptBackup(Buffer.from('PGDMP5'),password);
  const before=[...rows.keys()];
  assert.equal((await send({...bucket,put:async()=>{throw Error()}},'',bytes)).status,502);
  assert.equal((await send({...bucket,list:async()=>({objects:[{key:'other',size:9000000000}]})},'',bytes)).status,507);
  assert.deepEqual([...rows.keys()],before);
});

test('usage requires MFA and totals all pages without disclosing keys',async t=>{
  const req=new Request('https://test.invalid/api/r2-usage');
  let verified=false;
  t.mock.method(globalThis,'fetch',async()=>Response.json({authenticated:true,mfaEnabled:verified}));
  const BACKUPS={list:async({cursor})=>cursor?
    {objects:[{key:'other',size:25}]}:
    {objects:[{key:'v1/private/file.pzb',size:75}],truncated:true,cursor:'next'}};
  assert.equal((await worker.fetch(req,{BACKUPS})).status,403);
  verified=true;
  assert.deepEqual(await (await worker.fetch(req,{})).json(),{connected:false});
  const empty={list:async()=>({objects:[]})};
  assert.deepEqual(await (await worker.fetch(req,{BACKUPS:empty})).json(),
    {connected:true,count:0,total:0,backupBytes:0,uploadLimit:9000000000});
  assert.deepEqual(await (await worker.fetch(req,{BACKUPS})).json(),{connected:true,count:1,total:100,backupBytes:75,uploadLimit:9000000000});
});

test('Care accepts four states only, scoped to the licensed computer',async t=>{
  let record;
  const env={BACKUPS:{get:async key=>key==='care/'+device+'.json'?record:null,head:async()=>record,put:async(key,value,opts)=>{
    assert.equal(key,'care/'+device+'.json');
    record={uploaded:new Date(),brief:opts.customMetadata.brief,json:async()=>JSON.parse(value)};
    return record;
  }}};
  const sendCare=async(data,product='desktop',target=device)=>{
    const body=JSON.stringify(data);
    const cert=sign(null,Buffer.from('PayZina.Desktop/license/v1:'+product+':'+device),privateKey);
    const headers={'content-length':String(body.length),'x-pz-device':target,authorization:'Bearer PZ1.'+cert.toString('base64url')};
    return (await worker.fetch(new Request('https://test.invalid/api/care-report',{method:'PUT',headers,body}),env)).status;
  };
  const report={checks:[0,1,2,3]};
  assert.equal(await sendCare(report,'phone'),403);
  assert.equal(await sendCare(report,'desktop',device.replace('ABCD','ABCE')),403);
  assert.equal(await sendCare({...report,password:'test'}),400);
  assert.equal(await sendCare({checks:[0,1,2,4]}),400);
  assert.equal(await sendCare(report),200);
  assert.deepEqual(JSON.parse(record.brief),report);
  assert.equal(await sendCare(report),429);
  let verified=false;
  t.mock.method(globalThis,'fetch',async()=>Response.json({authenticated:true,mfaEnabled:verified}));
  const read=id=>worker.fetch(new Request('https://test.invalid/api/care-report?device='+id),env);
  assert.equal((await read(device)).status,403);
  verified=true;
  assert.deepEqual((await (await read(device)).json()).checks,report.checks);
  assert.equal((await (await read(device.replace('ABCD','ABCE'))).json()).checks,null);
});

test('rollout requires MFA, targets a stable cohort, counts unique failures and stops',async t=>{
 let data,verified=false;
 const env={BACKUPS:{get:async()=>data,put:async(k,v)=>data={etag:'v',json:async()=>JSON.parse(v)}}};
 t.mock.method(globalThis,'fetch',async()=>Response.json({authenticated:true,mfaEnabled:verified}));
 const save=plan=>worker.fetch(new Request('https://test.invalid/api/rollout',{method:'POST',headers:{origin:'https://test.invalid','content-type':'application/json'},body:JSON.stringify(plan)}),env);
 const other=device.replace('ABCD','AAAA');
 const version='1.2.3';
 const post=async(id,action='check')=>{
  const cert=sign(null,Buffer.from('PayZina.Desktop/license/v1:desktop:'+id),privateKey);
  const headers={'x-pz-device':id,authorization:'Bearer PZ1.'+cert.toString('base64url')};
  return (await worker.fetch(new Request('https://test.invalid/api/update-check',{method:'POST',headers,body:JSON.stringify({version,action})}),env)).json();
 };
 const plan={revision:0,version,percent:10,targets:[device],paused:false};
 assert.equal((await save(plan)).status,403);verified=true;
 assert.equal((await post(device)).allowed,false);
 assert.equal((await save(plan)).status,200);
 assert.equal((await post(device)).allowed,true);assert.equal((await post(other)).allowed,false);
 assert.equal((await save({...plan,revision:1,targets:[],percent:100})).status,200);
 await post(device,'failed');await post(device,'failed');
 assert.equal((await post(other)).allowed,true);
 await post(other,'failed');assert.equal((await data.json()).paused,true);
 assert.equal((await post(device.replace('ABCD','BBBB'))).allowed,false);
});

test('expired sessions return to login before loading any private storage',async t=>{
  let status=200;
  t.mock.method(globalThis,'fetch',async()=>Response.json({authenticated:false},{status}));
  for(status of [200,401]){
    for(const route of ['rollout','care-report?device='+device,'r2-usage']){
      const response=await worker.fetch(new Request('https://test.invalid/api/'+route),{});
      assert.equal(response.status,401);
    }
  }
});

test('retired clients never forward obsolete reports upstream',async t=>{
  const upstream=t.mock.method(globalThis,'fetch',async()=>Response.json({}));
  for(const [path,method] of [['operations','GET'],['operations','POST'],['device-health','PUT']]){
    const response=await worker.fetch(new Request('https://test.invalid/api/'+path,{method}),{});
    assert.equal(response.status,410);
  }
  assert.equal(upstream.mock.callCount(),0);
});

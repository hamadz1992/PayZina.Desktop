import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID,randomBytes,createHmac} from 'node:crypto';
import {transformSync} from 'esbuild';
import {recoveryClient} from '../../server/windows-recovery.mjs';
import {createApiHandler,createPasswordHash} from '../../admin/server.mjs';

const require=createRequire(import.meta.url);
const {PGlite}=require('@electric-sql/pglite');
const {pgcrypto}=require('@electric-sql/pglite/contrib/pgcrypto');
const pg=new PGlite({extensions:{pgcrypto}});
const source=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
const sql=async(q,params=[])=>(await pg.query(q,params)).rows[0];
const migration=file=>pg.exec(source('supabase/migrations/'+file+'.sql'));
const secret=()=>randomBytes(32).toString('base64url');
const password=secret();
const store=()=>({storeId:randomUUID(),installationId:randomUUID(),ownerSourceUserId:randomUUID(),registrationState:'registered'});
const a=store(),b=store();
const env={SUPABASE_URL:'https://test.invalid',SUPABASE_SERVICE_ROLE_KEY:secret(),
 PAYZINA_ADMIN_USERNAME:'tester',PAYZINA_ADMIN_PASSWORD_HASH:createPasswordHash(secret()),PAYZINA_ADMIN_SESSION_SECRET:secret()+secret()};
Object.assign(process.env,env);
const oldFetch=globalThis.fetch;
after(async()=>{globalThis.fetch=oldFetch;await pg.close()});
await pg.exec(`
create role anon; create role authenticated; create role service_role;
create table cloud_stores(display_name text default 'test shop',store_id uuid primary key,installation_id uuid,owner_source_user_id uuid,status text);
create table cloud_installation_credentials(store_id uuid,installation_id uuid,secret_ciphertext text,revoked_at timestamptz);
create table cloud_accounts(store_id uuid,source_user_id uuid,active boolean);
create table cloud_mobile_push_tokens(store_id uuid,device_id text,source_user_id uuid,active boolean,platform text);
create table cloud_devices(store_id uuid,device_id text,source_user_id uuid,status text);
create table cloud_store_sync_state(store_id uuid,last_applied_sequence integer);
create table sync_events(store_id uuid,sequence integer);
`);
await migration('20261219152222_owner_approved_cloud_installation_rekey');
await migration('20261226195604_recover_revoked_windows_installation_credential');
await migration('20261231062459_windows_password_recovery');
await migration('20261231074519_admin_windows_code');
await migration('20261231210000_care_status');
const nonces=new Set();
const db={
 from(table){
  assert(['cloud_installation_credentials','cloud_stores','cloud_devices','cloud_store_sync_state','sync_events','cloud_accounts','cloud_mobile_push_tokens'].includes(table));
  return {select:()=>({eq:(field,id)=>{
   assert(['installation_id','store_id'].includes(field));
   const query='select * from '+table+' where '+field+'=$1';
   return {
    eq:(column,value)=>{
     if(table==='cloud_devices'){
      assert.equal(column,'status');
      return pg.query(query+' and status=$2',[id,value]).then(({rows})=>({data:rows}));
     }
     assert.equal(column,'active');
     return {eq:(key,platform)=>{
      assert.equal(key,'platform');
      return pg.query(query+' and active=$2 and platform=$3',[id,value,platform]).then(({rows})=>({data:rows}));
     }};
    },
    maybeSingle:async()=>({data:await sql(query,[id])}),
    order:async()=>({data:(await pg.query(query,[id])).rows}),
    in:async()=>({data:(await pg.query(query,[id])).rows}),
    gt:(_,after)=>({order:()=>({limit:async limit=>({data:(await pg.query(query+' and sequence>$2 order by sequence limit $3',[id,after,limit])).rows})})})
   };
  }})};
 },
 async rpc(name,args){
  if(name==='consume_cloud_request_nonce'){
   const fresh=!nonces.has(args.p_nonce_hash);nonces.add(args.p_nonce_hash);return {data:fresh};
  }
  assert.match(name,/^windows_(recovery|code)_(admin|rekey)$/);
  const values=Object.keys(args).map((k,i)=>k+'=> $'+(i+1));
  return {data:(await sql('select public.'+name+'('+values.join(',')+') as result',Object.values(args))).result};
 }
};
// Execute the production relay handlers and signature verifier with only the
// network/database adapter replaced. No live credentials or stores are used.
const relaySource=source('supabase/functions/payzina-sync-relay/index.ts')
 .replace(/^import "jsr:.*$/m,'').replace(/^import .*https:.*$/m,'')
 .replace(/^import .*snapshot-delta.*$/m,'').replace(/^const db = createClient.*$/m,'');
let handler;
const relay=new Function('require','Deno','db',transformSync(relaySource,{loader:'ts',format:'cjs'}).code+
 '\nreturn {verifyWindowsSignature,encryptInstallationSecret};')(require,{env:{get:k=>env[k]},serve:fn=>{handler=fn}},db);
let codeHandler;
const codeSource=source('supabase/functions/payzina-windows-code/index.ts')
 .replace(/^import "jsr:.*$/m,'').replace(/^import .*https:.*$/m,'')
 .replace(/^const db = createClient.*$/m,'');
new Function('require','Deno','db',transformSync(codeSource,{loader:'ts',format:'cjs'}).code)(
 require,{env:{get:k=>env[k]},serve:fn=>{codeHandler=fn}},db);
const old=secret();
for(const s of [a,b]){
 const ids=[s.storeId,s.installationId,s.ownerSourceUserId];
 await sql("insert into cloud_stores(store_id,installation_id,owner_source_user_id,status) values ($1,$2,$3,'active')",ids);
 await sql('insert into cloud_accounts values ($1,$2,true)',[s.storeId,s.ownerSourceUserId]);
 await sql('insert into cloud_installation_credentials values ($1,$2,$3,null)',[...ids.slice(0,2),relay.encryptInstallationSecret(old)]);
}
const adminHandler=createApiHandler();
globalThis.fetch=async(url,init)=>{
 const rpc=url.split('/').pop();
 assert(['windows_code_admin','windows_recovery_admin'].includes(rpc));
 assert(!init.body.includes(password));
 return Response.json((await db.rpc(rpc,JSON.parse(init.body))).data);
};
async function admin(s,action,password,mfaVerified=true){
 const payload=Buffer.from(JSON.stringify({sub:'tester',typ:'session',exp:Date.now(),mfaVerified})).toString('base64url');
 const sig=createHmac('sha256',env.PAYZINA_ADMIN_SESSION_SECRET).update(payload).digest('base64url');
 const req={method:'POST',url:s.approval?'/api/windows-approvals':'/api/stores/'+s.storeId+'/windows-recovery',
  headers:{cookie:'__Host-payzina_admin='+payload+'.'+sig,host:'test.invalid',origin:'https://test.invalid'},
  async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(s.approval?{action,...s.approval}:{action,password}))}};
 const res={writeHead(status){this.status=status},end(body){this.body=JSON.parse(body)}};
 await adminHandler(req,res);return res;
}
const post=(url,init)=>(url.includes('/functions/v1/payzina-windows-code/')?codeHandler:handler)(new Request(url,init));
const send=(action,body)=>post(env.SUPABASE_URL+(['start','poll'].includes(action)?'/functions/v1/payzina-windows-code':'')+'/api/windows/recovery/'+action,{method:'POST',body:JSON.stringify(body)});
async function request(s=a){
 const body={...s,installationSecret:secret()};
 const res=await send('request',body);
 const {data}=await res.json();
 assert.equal(res.status,200);
 return {...body,ticket:data.ticket,password};
}
async function signed(key,s=a,action='list_devices'){
 const raw=JSON.stringify({action,installationId:s.installationId,ownerSourceUserId:s.ownerSourceUserId});
 const t=Math.floor(Date.now()/1000),nonce=secret();
 const h=createHmac('sha256',key).update(t+'.'+nonce+'.'+raw).digest('hex');
 const response=await post('https://test.invalid',{method:'POST',body:raw,headers:{
  'x-bazaar-timestamp':String(t),'x-bazaar-nonce':nonce,'x-bazaar-signature':h}});
 return action==='list_devices'?response.ok:response.json();
}
test('MFA, isolation and salted storage',async()=>{
 assert.equal((await admin(a,'set',password,false)).status,401);
 for(const s of [a,b])assert.equal((await admin(s,'set',password)).body.enabled,true);
 const {n}=await sql('select count(distinct password_hash)::int n from payzina_recovery.settings');
 assert.equal(n,2);
 assert.equal((await sql("select has_function_privilege('anon','public.windows_recovery_admin(uuid,text,text,text)','execute') allowed")).allowed,false);
});
test('wrong store, installation, candidate and expired ticket cannot rotate a credential',async()=>{
 const pending=await request();
 for(const changes of [b,{installationId:b.installationId},{installationSecret:secret()}])
  assert.notEqual((await send('approve',{...pending,...changes})).status,200);
 await sql('update payzina_recovery.requests set expires_at=now()');
 assert.equal((await send('approve',pending)).status,409);
 assert(await signed(old));
});
test('five wrong passwords block requests across tickets and leave other store unaffected',async()=>{
 for(let i=1;i<=5;i++){
  const pending=await request();
  assert.equal((await send('approve',{...pending,password:'wrong'})).status,i===5?429:403);
  if(i===1)assert.equal((await send('approve',pending)).status,409);
 }
 assert.equal((await send('request',{...a,installationSecret:secret()})).status,429);
 await request(b);
 await sql("update payzina_recovery.settings set blocked_until=now()-interval '1 second'");
});
test('successful single-use recovery restores revoked installation and replaces the signing key',async()=>{
 await sql('update cloud_installation_credentials set revoked_at=now() where store_id=$1',[a.storeId]);
 const ticket=await request();
 assert.equal((await send('approve',ticket)).status,200);
 assert.equal((await send('approve',ticket)).status,409);
 assert(await signed(ticket.installationSecret));
 assert.equal(await signed(old),false);
 assert(await signed(old,b));
});
test('password change and removal cancel pending requests, audit contains no secrets',async()=>{
 const ticket=await request();
 await admin(a,'set',secret());
 assert.equal((await send('approve',ticket)).status,409);
 assert.equal((await send('approve',await request())).status,403);
 assert.equal((await admin(a,'disable')).body.enabled,false);
 assert.equal((await send('request',{...a,installationSecret:secret()})).status,403);
 const log=(await pg.query('select * from payzina_recovery.audit')).rows;
 for(const outcome of ['created','approved','denied','locked','changed','disabled','expired'])assert(log.some(r=>r.outcome===outcome));
 assert(!JSON.stringify(log).includes(password));
});
test('existing owner phone still rotates credentials and invalidates pending password tickets',async()=>{
 await admin(a,'set',password);
 const pending=await request();
 const key=secret(),code='a'.repeat(64),ip='b'.repeat(64);
 await sql("insert into cloud_devices values ($1,'phone-test',$2,'approved')",[a.storeId,a.ownerSourceUserId]);
 assert.equal((await sql("select create_cloud_installation_rekey_request($1,$2,$3,$4,$5,$6,now()+interval '5 minutes') result",
  [a.storeId,a.installationId,a.ownerSourceUserId,relay.encryptInstallationSecret(key),code,ip])).result,'created');
 assert.equal((await sql("select approve_cloud_installation_rekey($1,$2,$3,'phone-test',$4) result",
  [code,a.storeId,a.ownerSourceUserId,ip])).result,'approved');
 assert.equal((await send('approve',pending)).status,409);
 assert(await signed(key));
});
test('desktop owner recovery, lost approval response, signed device list and sync cursor',async()=>{
 const saved={};
 const storage=async(action,key)=>{
  if(action==='stage')return saved.pending=secret();
  if(action==='read')return saved.pending;
  assert.equal(key,saved.pending);
  if(action==='commit')saved.key=key;
  delete saved.pending;
 };
 let loseResponse=false;
 const client=()=>recoveryClient({
  identity:async()=>a,endpoint:()=>env.SUPABASE_URL,storage,
  activate:key=>{saved.active=key;},
  probe:async key=>{if(!await signed(key))throw Object.assign(new Error(),{httpStatus:401});},
  post:async(url,init)=>{
   const res=await post(url,init);
   if(loseResponse&&url.endsWith('/approve')&&res.ok)throw new Error('simulation');
   return res;
  }
 });
 await assert.rejects(client().recover(b.ownerSourceUserId,password),{statusCode:403});
 await assert.rejects(client().recover(a.ownerSourceUserId,'wrong'),{statusCode:403});
 assert(!saved.pending&&!saved.key);
 await client().recover(a.ownerSourceUserId,password);
 const before=saved.active;
 assert(await signed(before));
 loseResponse=true;
 await assert.rejects(client().recover(a.ownerSourceUserId,password),{statusCode:503});
 assert.equal(saved.active,before);
 assert.equal((await client().resume()).recovered,true);
 assert.equal(saved.active,saved.key);
 assert.notEqual(saved.active,before);
 assert(await signed(saved.active));
 assert.equal(await signed(before),false);
 await sql('insert into cloud_store_sync_state values ($1,7)',[a.storeId]);
 await sql('insert into sync_events values ($1,7),($1,8),($2,9)',[a.storeId,b.storeId]);
 const sync=await signed(saved.active,a,'pull_windows_events');
 assert.equal(sync.data.after,7);
 assert.deepEqual(sync.data.events,[{store_id:a.storeId,sequence:8}]);
 assert.equal(sync.data.nextCursor,8);
 assert.equal((await sql('select status from cloud_devices where store_id=$1',[a.storeId])).status,'approved');
});

test('Electron storage stages privately, rejects an unrelated commit and preserves the original on failure',async t=>{
 const fs=await import('node:fs');
 const {join}=await import('node:path');
 const {tmpdir}=await import('node:os');
 const {EventEmitter}=await import('node:events');
 const {bindRecovery}=require('../../electron/windows-recovery.cjs');
 const dir=fs.mkdtempSync(join(tmpdir(),'recovery-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'cloud-installation-secret.bin');
 fs.writeFileSync(file,'original');
 const channel=new EventEmitter();
 // Opaque mock backend. No OS keychain required for this lifecycle test.
 const vault=new Map();
 const safeStorage={
  isEncryptionAvailable:()=>true,
  encryptString:key=>{const token=randomUUID();vault.set(token,key);return Buffer.from(token);},
  decryptString:blob=>vault.get(blob.toString())
 };
 bindRecovery(channel,dir,safeStorage);
 const send=(operation,secret)=>new Promise(resolve=>{
  channel.send=resolve;
  channel.emit('message',{type:'windows-recovery',id:randomUUID(),operation,secret});
 });
 const pending=(await send('stage')).secret;
 assert.equal(fs.readFileSync(file,'utf8'),'original');
 assert(!fs.readFileSync(file+'.pending','utf8').includes(pending));
 assert.equal((await send('commit',secret())).ok,false);
 assert.equal((await send('read')).secret,pending);
 assert.equal((await send('commit',pending)).ok,true);
 assert.equal(safeStorage.decryptString(fs.readFileSync(file)),pending);
 assert(!fs.existsSync(file+'.pending'));
 safeStorage.isEncryptionAvailable=()=>false;
 assert.equal((await send('stage')).ok,false);
 assert.equal(safeStorage.decryptString(fs.readFileSync(file)),pending);
});

const decide=(action,fields={},mfa=true)=>admin({approval:fields},action,null,mfa);
test('six digit admin approval requires MFA, correct store and computer, expires and cannot replay',async()=>{
 const body={...a,installationSecret:secret(),device:'PC-Z'};
 const start=async()=> (await (await send('start',body)).json()).data;
 const {id,code}=await start();
 assert.match(code,/^[0-9]{6}$/);
 const request={id,code,storeId:a.storeId};
 assert.equal((await decide('list',{},false)).status,401);
 assert.equal((await decide('approve',request,false)).status,401);
 const rows=(await decide('list')).body.requests;
 assert.equal(rows[0].device_label,'PC-Z');
 assert(!('code_mac' in rows[0]||'code' in rows[0]||'proof' in rows[0]));
 assert.equal((await decide('approve',{...request,storeId:b.storeId})).status,409);
 assert.equal((await decide('approve',{...request,code:code==='000000'?'111111':'000000'})).status,400);
 const poll=async(extra={})=>(await (await send('poll',{...body,id,...extra})).json()).data.state;
 assert.equal(await poll(),'pending');
 assert.equal((await decide('approve',request)).body.state,'approved');
 assert.equal((await decide('approve',request)).status,409);
 assert.equal(await poll({installationSecret:secret()}),'expired');
 assert.equal(await poll(),'completed');
 assert.equal(await poll(),'expired');
 assert(await signed(body.installationSecret));
 const expired=await start();
 await sql("update payzina_recovery.approvals set expires_at=now() where id=$1",[expired.id]);
 assert.equal((await decide('approve',{...expired,storeId:a.storeId})).status,409);
 const denied=await start();
 assert.equal((await decide('reject',{id:denied.id,storeId:a.storeId})).body.state,'rejected');
 assert.equal(await poll({id:denied.id}),'rejected');
});
test('desktop automatically completes an approved request without a recovery password',async()=>{
 const saved={};
 const client=recoveryClient({identity:async()=>b,endpoint:mode=>env.SUPABASE_URL+(mode==='password'?'':'/functions/v1/payzina-windows-code'),post,
  storage:async(action,key)=>{
   if(action==='read')return saved.pending;
   if(action==='stage')return saved.pending=secret();
   if(action==='commit')assert.equal(saved.pending,key);
  },activate:key=>{saved.active=key;}});
 await admin(b,'disable');
 const {code}=await client.code(b.ownerSourceUserId,false);
 assert.match(code,/^[0-9]{6}$/);
 assert.equal((await client.code(b.ownerSourceUserId,true)).state,'pending');
 const row=(await decide('list')).body.requests.find(r=>r.store_id===b.storeId);
 assert.equal((await decide('approve',{id:row.id,storeId:b.storeId,code})).body.state,'approved');
 assert.equal((await client.code(b.ownerSourceUserId,true)).recovered,true);
 assert(await signed(saved.active,b));
 assert.equal(await signed(old,b),false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../pages-worker.js';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

test('operations enforce MFA, same origin, revision checks and integer balances',async t=>{
  let verified=false,record;
  const device='PZ-'+'1234-'.repeat(7)+'ABCD';
  const base='https://payzina-admin.pages.dev';
  const endpoint=base+'/api/operations';
  t.mock.method(globalThis,'fetch',async url=>Response.json(url.endsWith('/health')?{configured:false}:{authenticated:true,mfaEnabled:verified}));
  const env={BACKUPS:{
    get:async()=>record,
    put:async(key,value,opts)=>{
      if(record)assert.equal(opts.onlyIf.etagMatches,record.etag);
      else assert.equal(opts.onlyIf.get('if-none-match'),'*');
      record={key,etag:crypto.randomUUID(),customMetadata:opts.customMetadata,json:async()=>JSON.parse(value)};
      return record;
    },list:async()=>({objects:[record,{key:'health/'+device+'.json',uploaded:new Date(),customMetadata:{brief:'{"login":4}'}},{key:'v1/'+device+'/a.pzb',uploaded:new Date()}]})
  }};
  const send=(input,origin=base)=>{
    const body=JSON.stringify(input);
    return worker.fetch(new Request(endpoint+'?device='+device,{method:'POST',body,headers:{origin,'content-type':'application/json','content-length':String(Buffer.byteLength(body))}}),env);
  };
  const ticket={action:'ticket',text:'طلب مساعدة',revision:'new'};
  assert.equal((await send(ticket)).status,403);
  verified=true;
  assert.equal((await send(ticket,'https://other.invalid')).status,403);
  const first=await (await send(ticket)).json();
  assert.equal(first.brief.open,1);
  assert.equal((await send(ticket)).status,409);
  const closed=await (await send({action:'status',revision:first.revision,id:first.data.tickets[0].id,status:'closed'})).json();
  assert.equal(closed.brief.open,0);
  const plan={action:'plan',revision:closed.revision,start:'2026-01-01',end:'2026-01-31',amount:5500,text:'دعم'};
  assert.equal((await send({...plan,end:'2026-02-31'})).status,400);
  const created=await (await send(plan)).json();
  const pay={action:'payment',id:created.data.plans[0].id,amount:3000,revision:created.revision};
  assert.equal((await (await send(pay)).json()).brief.owed,2500);
  assert.equal((await send(pay)).status,409);
  assert.equal((await send({...pay,revision:record.etag})).status,400);
  const index=await (await worker.fetch(new Request(endpoint),env)).json();
  assert.equal(index.devices[device].ops.owed,2500);
  assert.equal(index.devices[device].health.login,4);
  assert.ok(index.devices[device].cloud);
  assert.equal(index.telegram,false);
  assert.ok(!JSON.stringify(index).includes('طلب مساعدة'));
});

test('score excludes silent devices and separates stale backups from security',()=>{
  const source=readFileSync(new URL('../public/operations.js',import.meta.url),'utf8');
  const context={window:{}};
  vm.runInNewContext(source.replace('window.openOperations=', 'window.assess=assess;window.openOperations='),context);
  const now=Date.now(),check=row=>context.window.assess({licenses:{}},row,now);
  assert.equal(check({}).score,null);
  assert.equal(check({at:now-3600000,health:{}}).score,null);
  const result=check({at:now,health:{login:2,backup:{ageHours:31,schedule:'daily'}}});
  assert.equal(result.score,74);
  assert.equal(result.issues.length,2);
  assert.equal(check({at:now,health:{backup:{ageHours:31,schedule:'weekly'}}}).score,100);
});

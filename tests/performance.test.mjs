import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {instrumentClient,observe,snapshot,trackSync} from '../server/performance.mjs';
const pool={totalCount:3,idleCount:1,waitingCount:2,options:{max:10}};

test('request and query timing excludes identifiers and monitor traffic',async()=>{
  const client={query:async()=>42};
  instrumentClient(client);
  const call=observe(async(req,res)=>{
    assert.equal(await client.query('select private_value'),42);
    res.statusCode=503;
    res.writableFinished=true;
    res.emit('finish');
    res.emit('close');
  });
  for(const url of ['/api/reports/dashboard?q=private','/api/customers/private','/api/performance']){
    await call({url,method:'GET'},new EventEmitter());
  }
  const data=snapshot(pool);
  assert.equal(data.active,0);
  assert.equal(data.busy,2);
  assert.equal(data.traffic.reduce((a,b)=>a+b),2);
  assert.ok(!JSON.stringify(data).includes('private'));
  assert.equal(data.items.filter(r=>r.type==='sql').length,2);
  assert.equal(data.items.find(i=>i.name==='GET /api/reports/dashboard').errors,1);
});

test('aborts, callback errors and failed sync cycles are counted',()=>{
  const res=new EventEmitter();
  observe(()=>{} )({method:'POST',url:'/api/sales'},res);
  assert.equal(snapshot(pool).active,1);
  res.emit('close');
  const err=new Error('sensitive');
  const client={query:(sql,cb)=>cb(err)};
  instrumentClient(client);
  client.query('update sensitive',e=>assert.equal(e,err));
  trackSync(630,true);
  const data=snapshot(pool,60);
  assert.equal(data.traffic.length,60);
  assert.equal(data.items.find(r=>r.name==='POST /api/sales').errors,1);
  assert.equal(data.items.find(r=>r.name.startsWith('UPDATE')).errors,1);
  assert.equal(data.items.find(r=>r.type==='sync').slow,1);
  assert.ok(!JSON.stringify(data).includes('sensitive'));
});

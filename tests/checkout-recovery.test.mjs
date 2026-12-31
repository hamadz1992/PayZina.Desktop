import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutSession} from '../src/pos/checkout.js';

test('lost sale replies reuse an ID, then retire it after acknowledgement',async t=>{
  const alerts=[],requests=[];
  let pending;
  const save=async(owner,key)=>{
    assert.equal(owner,'cashier');
    if(key!==undefined)pending=key;
    return pending;
  };
  const api=async(path,opts)=>{
    if(path==='/auth/me')return {id:'cashier'};
    const body=JSON.parse(opts.body);
    assert.equal(body.requestId,pending);
    if(path==='/sales/reconcile')return {saved:true,invoice:'INV-123'};
    requests.push(body.requestId);
    if(requests.length!==2)throw Error('lost reply');
    return {id:'original-sale'};
  };
  const lock={request:async(name,options,run)=>run({name})};
  Object.defineProperty(navigator,'locks',{value:lock,configurable:true});
  globalThis.window={alert:m=>alerts.push(m)};
  t.after(()=>{delete navigator.locks;delete globalThis.window});
  const checkout=checkoutSession(api,save);
  await assert.rejects(checkout({paid:150},0),/lost reply/);
  assert.equal((await checkout({paid:150},0)).id,'original-sale');
  assert.equal(requests[0],requests[1]);
  assert.equal(pending,null);
  await assert.rejects(checkout({paid:150},0),/lost reply/);
  assert.notEqual(requests[1],requests[2]);
  await checkoutSession(api,save)();
  assert.match(alerts[0],/INV-123/);
  assert.equal(requests.length,3);
  assert.equal(pending,null);
  const blocked=checkoutSession(api,async()=>{throw Error('disk unavailable')});
  await assert.rejects(blocked({paid:100},0),/disk unavailable/);
  assert.equal(requests.length,3);
});

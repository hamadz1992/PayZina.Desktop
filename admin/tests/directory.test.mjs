import test from 'node:test';
import assert from 'node:assert/strict';
import {manageLicenses} from '../license-directory.mjs';
const device='PZ-'+'ABCD-'.repeat(7)+'1234';
const target=device.replace('1234','2345');
const client={device_code:device,licenses:{desktop:{kind:'online'}}};
test('directory searches numeric phones and never selects token hashes',async()=>{
  const [status,result]=await manageLicenses({action:'search',query:'٠٥ ٦٧'},{
    rows:async(table,fields,filters)=>{
      assert.equal(table,'desktop_license_directory');
      assert.ok(!fields.includes('token_hash'));
      assert.match(filters.or,/phone_digits.like.\*0567\*/);
      return Array(21).fill(client);
    }
  });
  assert.equal(status,200);assert.equal(result.devices.length,20);assert.ok(result.more);
});
test('reissue only owned products, log before returning, transfer never issues',async()=>{
  const events=[];
  const deps={actor:'admin',rows:async()=>[client],service:()=>({reissue:()=> 'certificate'}),
    insert:async(_,event)=>events.push(event)};
  const run=(action,product='desktop',extra={})=>manageLicenses({action,product,device,...extra},deps);
  assert.equal((await run('reissue','backup'))[0],400);
  assert.equal((await run('transfer','desktop',{target:device}))[0],400);
  assert.equal(events.length,0);
  assert.deepEqual(await run('reissue'),[200,{serial:'certificate'}]);
  assert.deepEqual(events[0],{actor:'admin',device_code:device,product:'desktop',action:'reissue'});
  assert.deepEqual(await run('transfer','desktop',{target}),[201,{ok:true}]);
  assert.equal(events[1].target,target);
  deps.insert=async()=>{throw Error('unavailable')};
  await assert.rejects(run('reissue'));
});

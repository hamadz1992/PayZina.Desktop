import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {desktopLicenses} from '../desktop-licenses.mjs';
import {createReporter} from '../../server/license-report.mjs';
import {recordInstallation} from '../license-directory.mjs';

test('existing license syncs shop automatically, retries offline and prevents forged updates',async()=>{
  const {privateKey}=generateKeyPairSync('ed25519');
  const service=()=>desktopLicenses(privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),{});
  const device='PZ-'+'1234-'.repeat(7)+'ABCD';
  const serial=service().reissue(device,'desktop');
  const row={installation_id:randomUUID(),store_id:randomUUID(),store_name:'محل أول'};
  let sent=0,packet;
  const writes=[];
  const deps={service,upsert:async(table,record,key)=>writes.push({table,record,key})};
  const report=createReporter({credentials:()=>({device,serial}),query:async()=>({rows:[row]}),
    request:async(url,{body})=>{
      if(++sent===1)throw Error('offline');
      packet=JSON.parse(body);
      const [status,data]=await recordInstallation(packet,deps);
      return Response.json(data,{status});
    }});
  await report();assert.equal(writes.length,0);
  await report();await report();
  assert.equal(sent,2);
  assert.equal(writes[0].key,'device_code');
  assert.equal(writes[0].record.shop_name,row.store_name);
  assert.equal(writes[0].record.device_code,device);
  assert.equal(writes[0].record.store_id,row.store_id);
  assert.ok(!JSON.stringify(packet).includes(serial));
  const fake={...packet,payload:packet.payload.replace('محل أول','محل آخر')};
  assert.equal((await recordInstallation(fake,deps))[0],403);
  assert.equal(writes.length,1);
  row.store_name='اسم جديد';await report();
  assert.equal(writes[1].record.shop_name,row.store_name);
});

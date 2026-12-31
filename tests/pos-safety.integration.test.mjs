import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import pg from 'pg';

// Only restore into a fresh, uniquely named loopback database created by this test.
test('duplicate sale, lost acknowledgement, failed backup and restore round trip',
  {skip:!process.env.PZ_SAFETY_TEST_URL},async()=>{
  const url=new URL(process.env.PZ_SAFETY_TEST_URL);
  assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
  const admin=new pg.Client({connectionString:url.href});
  const name='safety_'+randomUUID().replaceAll('-','')+'_test';
  const dir=await mkdtemp(join(tmpdir(),'pz-restore-'));
  await admin.connect();
  let pool;
  try{
    await admin.query('CREATE DATABASE '+name);
    url.pathname='/'+name;
    process.env.DATABASE_URL=url.href;
    process.env.LOCALAPPDATA=dir;
    const run=spawnSync(process.execPath,['server/ensure-cloud-store-identity.mjs'],{encoding:'utf8'});
    assert.equal(run.status,0,run.stderr);
    const db=await import('../server/db.mjs');
    pool=db.pool;
    const {query}=db;
    const {submitSale,reconcileSale}=await import('../server/pos-requests.mjs');
    const {createBackup,restoreBackup,getBackupInfo}=await import('../server/backup.mjs');
    const userId=(await query("INSERT INTO users(name,username,password_hash) VALUES('Test','tester','unused') RETURNING id")).rows[0].id;
    const productId=(await query("INSERT INTO products(name,barcode,purchase_price,sale_price,current_stock,minimum_stock,active) VALUES('Test','12345',10,100,10,0,true) RETURNING id")).rows[0].id;
    const original=await createBackup();
    const payload={userId,requestId:randomUUID(),items:[{productId,quantity:1,price:100,itemType:'product'}],paid:100,discount:0,paymentMethod:'cash'};
    const results=await Promise.all(Array.from({length:4},()=>submitSale(payload)));
    assert.equal(new Set(results.map(r=>r.id)).size,1);
    assert.equal(results.filter(r=>r.replayed).length,3);
    assert.equal((await reconcileSale(payload.requestId,userId)).invoice,results[0].invoice_number);
    await assert.rejects(submitSale({...payload,paid:200}),{statusCode:409});
    await assert.rejects(reconcileSale(payload.requestId,randomUUID()),{statusCode:403});
    const late=randomUUID();
    assert.equal((await reconcileSale(late,userId)).saved,false);
    await assert.rejects(submitSale({...payload,requestId:late}),{statusCode:409});
    const state=async()=> (await query('SELECT (SELECT count(*)::int FROM sales) sales,(SELECT count(*)::int FROM payments) payments,current_stock::int stock FROM products WHERE id=$1',[productId])).rows[0];
    const after={sales:1,payments:1,stock:9};
    assert.deepEqual(await state(),after);
    if(process.platform!=='win32'){
      const bin=process.env.PG_BIN_DIR;
      await writeFile(join(dir,'pg_dump'),'#!/bin/sh\nexit 1\n',{mode:0o700});
      process.env.PG_BIN_DIR=dir;
      try{await assert.rejects(restoreBackup(original.name),/نسخة الأمان/)}
      finally{if(bin)process.env.PG_BIN_DIR=bin;else delete process.env.PG_BIN_DIR}
      assert.deepEqual(await state(),after);
    }
    // Simulate the normal seven-backup retention boundary.
    for(let i=0;i<6;i++)await writeFile(join(original.directory,'Backup_'+i+'.dump'),await readFile(original.path));
    const restoring=restoreBackup(original.name);
    await assert.rejects(restoreBackup(original.name),{statusCode:409});
    await assert.rejects(submitSale(payload),{statusCode:503});
    const {safetyBackup}=await restoring;
    assert.match(safetyBackup,/^BeforeRestore_/);
    assert.equal((await getBackupInfo()).files.length,8);
    assert.deepEqual(await state(),{sales:0,payments:0,stock:10});
    await restoreBackup(safetyBackup);
    assert.deepEqual(await state(),after);
    assert.equal((await submitSale(payload)).replayed,true);
    assert.deepEqual(await state(),after);
    await submitSale({...payload,requestId:randomUUID()});
    assert.deepEqual(await state(),{sales:2,payments:2,stock:8});
  }finally{
    await pool?.end();
    await admin.query('DROP DATABASE IF EXISTS '+name);
    await admin.end();
    await rm(dir,{recursive:true,force:true});
  }
});

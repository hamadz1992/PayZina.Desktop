import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import inventory from '../scripts/care-manifest.cjs';
test('Windows inventory covers runtime and unpacked server, rejects incomplete staging',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'inventory-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const generate=()=>inventory({electronPlatformName:'win32',appOutDir:root,packager:{appInfo:{version:'1.0.0'}}});
 await assert.rejects(generate,/Missing packaged/);
 for(const name of ['app.asar','app.asar.unpacked/server/index.mjs','node/node.exe']){
   const file=path.join(root,'resources',name);
   fs.mkdirSync(path.dirname(file),{recursive:true});
   fs.writeFileSync(file,'abc');
 }
 await generate();
 await generate();
 const info=JSON.parse(fs.readFileSync(path.join(root,'resources/care-integrity.json')));
 assert.equal(Object.keys(info.files).length,3);
 assert.equal(info.files['resources/app.asar'],'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

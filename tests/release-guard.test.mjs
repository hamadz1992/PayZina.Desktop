import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function fixture(){
 const files=new Map(),sent=[];
 const fake={
  electron:{app:{getPath:()=>'/profile',getVersion:()=>'1.2.3',isPackaged:true}},
  'node:fs':{existsSync:f=>files.has(f),readFileSync:f=>files.get(f),unlinkSync:f=>files.delete(f),rmSync:f=>files.delete(f)},
  'node:path':{join:(...v)=>v.join('/')},'node:child_process':{},
  '../server/device-license.cjs':{windowsLicenses:()=>({device:'test',stores:{desktop:{certificate:()=>'cert'}}})}
 };
 const ctx={module:{},require:n=>fake[n],process:{platform:'win32'},AbortSignal,
  setTimeout:cb=>cb(),fetch:async(url,init)=>{sent.push(JSON.parse(init.body));return Response.json({allowed:true})}};
 vm.runInNewContext(readFileSync('electron/release-guard.cjs','utf8'),ctx);
 return {guard:ctx.module.exports,files,sent};
}
test('restart requires matching version, live UI and responding local API',async()=>{
 const {guard,files,sent}=fixture();
 const marker='/profile/release-probe.json';
 const win={isDestroyed:()=>false,webContents:{isCrashed:()=>false,executeJavaScript:async()=>true}};
 files.set(marker,JSON.stringify({version:'2.0.0',id:'one'}));
 await guard.startup(win,async()=>true);
 assert.ok(files.has(marker));
 files.set(marker,JSON.stringify({version:'1.2.3',id:'one'}));
 await guard.startup(win,async()=>false);
 assert.ok(files.has(marker));
 await guard.startup(win,async()=>true);
 assert.ok(!files.has(marker));
 assert.deepEqual(sent,[{version:'1.2.3',action:'ok'}]);
});
test('repeated crashes are reported once and absent fallback blocks install',async()=>{
 const {guard,sent}=fixture();
 guard.fault();assert.equal(sent.length,0);
 guard.fault();guard.fault();
 assert.deepEqual(sent,[{version:'1.2.3',action:'failed'}]);
 await assert.rejects(guard.arm('1.2.4',{}),/مثبّت سابق/);
});

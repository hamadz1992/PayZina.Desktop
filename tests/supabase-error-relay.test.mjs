import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=fs.readFileSync(new URL('../supabase/functions/bazaar-error-relay/index.ts',import.meta.url),'utf8');
function harness(){
 let handler;const pending=[];const stored=[];let storageStatus=200;
 vm.runInNewContext(stripTypeScriptTypes(source),{Deno:{env:{get:name=>({TELEGRAM_BOT_TOKEN:'test',TELEGRAM_CHAT_ID:'test',SUPABASE_URL:'https://storage.invalid',MONITORING_INGEST_SECRET:'test-secret'})[name]},serve:o=>{handler=o}},Response,URL,TextEncoder,crypto:globalThis.crypto,AbortSignal,fetch:(url,opts)=>{if(url.startsWith('https://storage.invalid/')){stored.push(JSON.parse(opts.body));return Promise.resolve(Response.json({ok:storageStatus===200},{status:storageStatus}));}return new Promise(resolve=>pending.push(resolve));}});
 return {pending,stored,failStorage:()=>{storageStatus=503},send:()=>handler(new Request('https://example.invalid/bazaar-error-relay/api/report',{method:'POST',body:JSON.stringify({platform:'desktop',message:'TEST ONLY'})}))};
}
const tick=async h=>{for(let i=0;i<100&&!h.pending.length;i++)await new Promise(r=>setTimeout(r,5));assert.ok(h.pending.length)};
test('concurrent duplicate is not acknowledged before Telegram success',async()=>{
 const h=harness();const first=h.send();await tick(h);
 assert.equal((await h.send()).status,503);
 h.pending.shift()(new Response('{}',{status:500}));assert.equal((await first).status,503);
 const retry=h.send();await tick(h);h.pending.shift()(Response.json({ok:true}));assert.equal((await retry).status,202);
 const duplicate=await h.send();assert.equal(duplicate.status,202);assert.equal((await duplicate.json()).deduplicated,true);
});

test('storage failure prevents Telegram and acknowledgement',async()=>{const h=harness();h.failStorage();assert.equal((await h.send()).status,503);assert.equal(h.pending.length,0);assert.equal(h.stored.length,1);});
test('report is persisted before delivery and retry uses stable key',async()=>{const h=harness();const first=h.send();await tick(h);assert.equal(h.stored.length,1);h.pending.shift()(new Response('{}',{status:500}));assert.equal((await first).status,503);const retry=h.send();await tick(h);assert.equal(h.stored[0].p_report_key,h.stored[1].p_report_key);h.pending.shift()(Response.json({ok:true}));assert.equal((await retry).status,202);});

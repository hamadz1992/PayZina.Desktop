import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const source=fs.readFileSync(new URL('../monitoring/railway/error-relay.ts',import.meta.url),'utf8');
function harness(){
 let handler;const pending=[];
 vm.runInNewContext(stripTypeScriptTypes(source),{Bun:{env:{TELEGRAM_BOT_TOKEN:'test',TELEGRAM_CHAT_ID:'test'},serve:o=>{handler=o.fetch}},Response,URL,TextEncoder,crypto:globalThis.crypto,AbortSignal,fetch:()=>new Promise(resolve=>pending.push(resolve))});
 return {pending,send:()=>handler(new Request('https://example.invalid/api/report',{method:'POST',body:JSON.stringify({platform:'desktop',message:'TEST ONLY'})}))};
}
const tick=async h=>{for(let i=0;i<100&&!h.pending.length;i++)await new Promise(r=>setTimeout(r,5));assert.ok(h.pending.length)};
test('concurrent duplicate is not acknowledged before Telegram success',async()=>{
 const h=harness();const first=h.send();await tick(h);
 assert.equal((await h.send()).status,503);
 h.pending.shift()(new Response('{}',{status:500}));assert.equal((await first).status,503);
 const retry=h.send();await tick(h);h.pending.shift()(Response.json({ok:true}));assert.equal((await retry).status,202);
 const duplicate=await h.send();assert.equal(duplicate.status,202);assert.equal((await duplicate.json()).deduplicated,true);
});

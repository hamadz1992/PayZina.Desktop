import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

test('browser metrics bound history, distinguish transport failures and omit private paths',async()=>{
  const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  const ctx={window:{addEventListener(){}},performance,fetch:async()=>({status:504})};
  vm.runInNewContext(source.slice(source.indexOf('const webPerf'),source.indexOf('function openPerformance'))+';globalThis.data=webPerf;',ctx);
  for(let i=0;i<501;i++)await ctx.measuredFetch('/api/stores/private?q=secret');
  ctx.fetch=async()=>{throw new Error('private')};
  await assert.rejects(ctx.measuredFetch('/api/login'));
  assert.equal(ctx.data.calls.length,500);
  assert.equal(ctx.data.active,0);
  assert.equal(ctx.data.calls[0].status,504);
  assert.equal(ctx.data.calls.at(-1).status,0);
  assert.doesNotMatch(JSON.stringify(ctx.data),/private|secret/);
});

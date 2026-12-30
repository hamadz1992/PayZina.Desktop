import test from 'node:test';
import assert from 'node:assert/strict';
import {serve} from '../edge.mjs';
import worker from '../pages-worker.js';
test('missing credentials keep admin unavailable',async()=>{
  delete process.env.PAYZINA_ADMIN_PASSWORD_HASH;
  assert.equal((await serve(new Request('https://example.org/payzina-admin/api/health'))).status,503);
});
test('cross-origin login blocked before proxy',async()=>{
  const req=new Request('https://admin.example/api/login',{method:'POST',headers:{origin:'https://other.example'}});
  assert.equal((await worker.fetch(req,{})).status,403);
});

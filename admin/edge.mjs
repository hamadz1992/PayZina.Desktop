import {createPrivateKey,createPublicKey} from 'node:crypto';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { createApiHandler } from './server.mjs';

Object.assign(globalThis, { Buffer, process });
let handle;
export async function serve(request) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/(?:functions\/v1\/)?payzina-admin\//, '/');
  if (!path.startsWith('/api/')) return new Response(null,{status:404});
  try {
    handle ??= createApiHandler();
    const key = createPrivateKey({key:Buffer.from(process.env.PZ_DESKTOP_SIGNING_KEY,'base64'),format:'der',type:'pkcs8'});
    const pub = createPublicKey(key).export({type:'spki',format:'der'}).toString('base64');
    if (pub !== 'MCowBQYDK2VwAyEAH+cixJf3ftuPrAP/NyhcBT6sjg4+lGkeF1RV5SYyym4=' || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.SUPABASE_URL) throw new Error('Configuration mismatch');
  } catch {
    return Response.json({error:'configuration_required'}, {status:503});
  }
  const headers = Object.fromEntries(request.headers);
  headers.host = headers['x-pz-host'] || url.host;
  if (headers.origin && headers.origin !== 'https://' + headers.host)
    return new Response(null,{status:403});
  const req = {
    method:request.method, url:path + url.search, headers,
    socket:{remoteAddress:headers['cf-connecting-ip'] || 'unknown'},
    async *[Symbol.asyncIterator]() {
      if (request.body) for await (const chunk of request.body) yield Buffer.from(chunk);
    }
  };
  let response;
  const out = new Headers();
  let status = 200;
  await handle(req, {
    writeHead(code, fields) {
      status = code;
      for (const [key,value] of Object.entries(fields))
        for (const v of [].concat(value)) out.append(key,v);
    },
    end(body) { response = new Response(body,{headers:out,status}); }
  });
  return response;
}
if (import.meta.main) Deno.serve(serve);

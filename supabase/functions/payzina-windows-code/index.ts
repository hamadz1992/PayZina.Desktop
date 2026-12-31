import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { createCipheriv, createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { Buffer } from "node:buffer";
const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
function json(status: number, body: Record<string, unknown>) { return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }); }
function credentialEncryptionKey() {
  return createHash("sha256").update("bazaar-cloud-installation-credential-v1:" + serviceKey, "utf8").digest();
}
function encryptInstallationSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", credentialEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}
function requestIp(req: Request) { const forwarded = req.headers.get("x-forwarded-for") || ""; return (req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || forwarded.split(",").at(-1) || "unknown").trim().slice(0, 80); }
function isUuidV4(value: unknown) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
Deno.serve(async (req:Request):Promise<Response>=>{
  const path=new URL(req.url).pathname;
  if(req.method!=="POST" || req.headers.has("origin"))return json(403,{ok:false});
  const operation=path.endsWith("/api/windows/recovery/start")?"start":path.endsWith("/api/windows/recovery/poll")?"poll":null;
  if(!operation)return json(404,{ok:false});
  if(Number(req.headers.get("content-length"))>4096)return json(413,{ok:false});
  const invalid=()=>json(400,{ok:false,error:"بيانات طلب الاسترجاع غير صالحة."});
  let body;
  try { body=await req.json(); } catch { return invalid(); }
  if (!body || typeof body!=="object") return invalid();
  const {storeId,installationId,ownerSourceUserId,installationSecret}=body;
  if (![storeId,installationId,ownerSourceUserId,installationSecret].every(v=>typeof v==="string") ||
      !isUuidV4(storeId) || !isUuidV4(installationId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ownerSourceUserId) ||
      !/^[A-Za-z0-9_-]{43}$/.test(installationSecret)) return invalid();
  const start=operation==="start";
  const id=start?crypto.randomUUID():body.id;
  if(!isUuidV4(id))return invalid();
  const code=start?String(randomInt(0,1000000)).padStart(6,"0"):null;
  const mac=(value:string)=>createHmac("sha256",serviceKey).update(value).digest("hex");
  const {data,error}=await db.rpc("windows_code_rekey",{
    p_action:operation,p_actor:mac(requestIp(req)),p_id:id,p_store:storeId,p_installation:installationId,p_owner:ownerSourceUserId,
    p_label:start?String(body.device||"Windows").replace(/[^\p{L}\p{N}._ -]/gu,"").trim().slice(0,80)||"Windows":null,
    p_proof:mac(JSON.stringify(["care-proof",id,storeId,installationId,ownerSourceUserId,installationSecret])),
    p_mac:start?mac("care-code:"+id+":"+code):null,
    p_candidate:start?null:encryptInstallationSecret(installationSecret)
  });
  if(error)return json(503,{ok:false,error:"خدمة الموافقة غير متاحة."});
  if(data==="created")return json(200,{ok:true,data:{id,code,ttlSeconds:300}});
  if(data==="limited")return json(429,{ok:false,error:"طلبات كثيرة. حاول بعد 15 دقيقة."});
  if(data==="pending"||data==="completed"||data==="rejected"||data==="expired")
    return json(200,{ok:true,data:{state:data}});
  return invalid();
});

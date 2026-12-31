import { createHash } from 'node:crypto';
import { withTransaction } from './db.mjs';
import { createSale } from './sales.mjs';

function fail(message,statusCode=409){
  throw Object.assign(new Error(message),{statusCode});
}

// The unique insert waits for a concurrent sale to commit or roll back.
// An abandoned request cannot be silently submitted after reconciliation.
async function claim(client,id,userId){
  if(typeof id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))
    fail('معرّف محاولة البيع غير صالح.',400);
  const inserted=await client.query(
    'INSERT INTO pos_sale_requests(request_id,cashier_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING request_id',[id,userId]);
  if(inserted.rowCount)return null;
  const {rows:[prior]}=await client.query(
    'SELECT cashier_id,payload_hash,receipt FROM pos_sale_requests WHERE request_id=$1',[id]);
  if(!prior||prior.cashier_id!==userId)fail('سجّل الدخول بحساب البائع الذي بدأ العملية للتحقق منها.',403);
  return prior;
}

export function reconcileSale(requestId,userId){
  return withTransaction(async client=>{
    const prior=await claim(client,requestId,userId);
    return {saved:!!prior?.receipt, invoice:prior?.receipt?.invoice_number??null};
  });
}

export async function submitSale(body){
  const {requestId,...payload}=body;
  if(requestId===undefined)return createSale(payload,null,{requireWalkInPaid:true});
  if(payload.cashierId!==undefined&&payload.cashierId!==payload.userId)fail("تغيّر البائع. راجع العملية السابقة.",403);
  const hash=createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  return withTransaction(async client=>{
    const prior=await claim(client,requestId,payload.userId);
    if(prior){
      if(!prior.receipt||prior.payload_hash!==hash)fail('محاولة البيع مغلقة أو تغيّرت الفاتورة. تحقّق من السجل.');
      return {...prior.receipt,replayed:true};
    }
    const sale=await createSale(payload,client,{requireWalkInPaid:true});
    await client.query('UPDATE pos_sale_requests SET payload_hash=$2,receipt=$3 WHERE request_id=$1',
      [requestId,hash,JSON.stringify(sale)]);
    return sale;
  });
}

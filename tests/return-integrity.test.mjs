import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('TEST_DATABASE_URL is required for financial tests');
process.env.DATABASE_URL = databaseUrl;

const { query, pool } = await import('../server/db.mjs');
const { createSale, cancelSale } = await import('../server/sales.mjs');
const { createReturn, createProductReturn } = await import('../server/returns.mjs');
const { applySyncOperation } = await import('../server/sync.mjs');
const { getCustomerBalanceTx } = await import('../server/customers.mjs');
const { findReturnConflicts, repairReturnConflicts } = await import('../server/return-repair.mjs');
const { dashboard } = await import('../server/reports.mjs');
const { publicError } = await import('../server/http.mjs');

const tag = `RI-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
let n = 0;

async function product(stock = 10) {
  return (await query(`INSERT INTO products(name,barcode,purchase_price,sale_price,current_stock,minimum_stock,active)
    VALUES($1,$1,60,100,$2,0,true) RETURNING id`, [`${tag}-${++n}`, stock])).rows[0].id;
}
async function sale(productId, quantity, extra = {}) {
  const row = await createSale({ invoiceNumber: `${tag}-S${++n}`, customerId: null, discount: 0,
    paid: quantity * 100, paymentMethod: 'cash', items: [{ productId, quantity, itemType: 'product' }], ...extra });
  const itemId = (await query('SELECT id FROM sale_items WHERE sale_id=$1', [row.id])).rows[0].id;
  return { id: row.id, itemId };
}
const stock = async id => Number((await query('SELECT current_stock FROM products WHERE id=$1', [id])).rows[0].current_stock);
const items = (s, quantity) => [{ saleItemId: s.itemId, quantity }];
const returnCount = async id => Number((await query('SELECT COUNT(*) n FROM returns WHERE sale_id=$1', [id])).rows[0].n);

test.after(() => pool.end());

test('partial and full returns block cancellation and never exceed the sold quantity', async () => {
  const p = await product(); const s = await sale(p, 3);
  await createReturn(s.id, items(s, 1), 'partial', null, null, null, 'cash');
  await assert.rejects(cancelSale(s.id), e => e.statusCode === 409);
  await assert.rejects(createReturn(s.id, items(s, 3), 'too much', null, null, null, 'cash'), e => e.statusCode === 409);
  await createReturn(s.id, items(s, 2), 'rest', null, null, null, 'cash');
  await assert.rejects(cancelSale(s.id), e => e.statusCode === 409);
  assert.equal(await stock(p), 10);
});

test('a cancelled invoice cannot be returned', async () => {
  const p = await product(); const s = await sale(p, 2);
  await cancelSale(s.id);
  await assert.rejects(createReturn(s.id, items(s, 1), 'late', null, null, null, 'cash'), e => e.statusCode === 409);
  assert.equal(await stock(p), 10);
});

test('the database rejects conflicting writes even when application checks are bypassed', async () => {
  const p = await product(); const a = await sale(p, 2); const b = await sale(p, 1);
  await cancelSale(a.id);
  await assert.rejects(query('INSERT INTO returns(sale_id,total) VALUES($1,0)', [a.id]), e => publicError(e).status === 409);
  const ret = await createReturn(b.id, items(b, 1), 'ok', null, null, null, 'cash');
  await assert.rejects(query(`UPDATE sales SET status='cancelled' WHERE id=$1`, [b.id]), e => publicError(e).status === 409);
  await assert.rejects(query(`INSERT INTO return_items(return_id,sale_item_id,product_id,quantity,unit_price,line_total)
    VALUES($1,$2,$3,1,100,100)`, [ret.id, b.itemId, p]), e => e.message === 'PZ_RETURN_EXCEEDS_SOLD');
});

test('a resent return is applied once, directly or through offline sync', async () => {
  const p = await product(); const s = await sale(p, 5);
  const returnId = crypto.randomUUID();
  await createReturn(s.id, items(s, 1), 'direct', null, null, returnId, 'cash');
  const again = await createReturn(s.id, items(s, 1), 'direct', null, null, returnId, 'cash');
  assert.equal(again.duplicate, true);
  await assert.rejects(createReturn(s.id, items(s, 2), 'changed', null, null, returnId, 'cash'), e => e.statusCode === 409);
  // The same phone operation arriving again over a different transport.
  const payload = { saleId: s.id, returnId, items: items(s, 1), refundMethod: 'cash' };
  await applySyncOperation({ deviceId: `${tag}-relay`, operationId: 'op-1', entityType: 'return', payload, userId: null });
  await applySyncOperation({ deviceId: `${tag}-relay`, operationId: 'op-1', entityType: 'return', payload, userId: null });
  assert.equal(await returnCount(s.id), 1);
  assert.equal(await stock(p), 6);
});

test('an offline return for an invoice cancelled meanwhile changes nothing', async () => {
  const p = await product(); const s = await sale(p, 2);
  await cancelSale(s.id);
  await assert.rejects(applySyncOperation({ deviceId: `${tag}-late`, operationId: 'op', entityType: 'return',
    payload: { saleId: s.id, returnId: crypto.randomUUID(), items: items(s, 1), refundMethod: 'cash' }, userId: null }),
  e => e.statusCode === 409);
  assert.equal(await stock(p), 10);
});

test('a resent product return is applied once', async () => {
  const p = await product(); const s = await sale(p, 3);
  const requestId = crypto.randomUUID();
  await createProductReturn(p, 1, 'pos', null, requestId);
  const again = await createProductReturn(p, 1, 'pos', null, requestId);
  assert.equal(again.duplicate, true);
  assert.equal(await returnCount(s.id), 1);
  assert.equal(await stock(p), 8);
});

test('returns reduce customer debt before paying out, and sales figures follow', async () => {
  const customerId = (await query('INSERT INTO customers(name) VALUES($1) RETURNING id', [`${tag}-c`])).rows[0].id;
  const p = await product();
  const before = await dashboard();
  const s = await sale(p, 2, { customerId, paid: 50 });
  const result = await createReturn(s.id, items(s, 1), 'debt', null, null, null, 'cash');
  assert.equal(Number(result.debt_reduction), 100);
  assert.equal(Number(result.refund_amount), 0);
  const after = await dashboard();
  assert.equal(after.netSales - before.netSales, 100);
  assert.equal(after.profit - before.profit, 40);
  assert.equal(after.debt - before.debt, 50);
  assert.equal(await returnCount(s.id), 1);
});

test('report debt matches the customer ledger after a direct cash refund', async () => {
  const customerId = (await query('INSERT INTO customers(name) VALUES($1) RETURNING id', [`${tag}-l`])).rows[0].id;
  const p = await product();
  const before = await dashboard();
  const s = await sale(p, 1, { customerId, paid: 50 });
  await createReturn(s.id, items(s, 0.3), 'quick', null, null, null, 'legacy');
  assert.equal(await getCustomerBalanceTx({ query }, customerId), 50);
  assert.equal((await dashboard()).debt - before.debt, 50);
});

test('historical double restocks are corrected once, with a backup, keeping every record', async () => {
  const p = await product(); const inactive = await product(); 
  const a = await sale(p, 3); const b = await sale(inactive, 1);
  await createReturn(a.id, items(a, 2), 'old', null, null, null, 'cash');
  await createReturn(b.id, items(b, 1), 'old', null, null, null, 'cash');
  // Recreate the old defect: the guard did not exist, so cancelling restocked everything again.
  await query('ALTER TABLE sales DISABLE TRIGGER trg_pz_guard_sale_cancel');
  for (const [s, productId, quantity] of [[a, p, 3], [b, inactive, 1]]) {
    await query(`UPDATE sales SET status='cancelled' WHERE id=$1`, [s.id]);
    await query('UPDATE products SET current_stock=current_stock+$1 WHERE id=$2', [quantity, productId]);
    await query(`INSERT INTO stock_movements(product_id,type,quantity,reference_type,reference_id) VALUES($1,'CANCEL',$2,'sale',$3)`, [productId, quantity, s.id]);
  }
  await query('ALTER TABLE sales ENABLE TRIGGER trg_pz_guard_sale_cancel');
  await query('UPDATE products SET active=false WHERE id=$1', [inactive]);
  assert.equal(await stock(p), 12);

  const mine = async () => (await findReturnConflicts()).filter(r => [a.id, b.id].includes(r.saleId));
  assert.deepEqual((await mine()).map(r => r.state).sort(), ['fixable', 'inactive']);
  await assert.rejects(repairReturnConflicts({ createBackup: async () => { throw new Error('backup failed'); } }));
  assert.equal(await stock(p), 12);

  const done = await repairReturnConflicts({ createBackup: async () => ({ name: 'test.dump' }) });
  assert.equal(done.backup, 'test.dump');
  assert.equal(await stock(p), 10);
  assert.equal(await stock(inactive), 11);
  await repairReturnConflicts({ createBackup: async () => ({ name: 'again.dump' }) });
  assert.equal(await stock(p), 10);
  assert.equal(await returnCount(a.id), 1);
  assert.equal((await query('SELECT status FROM sales WHERE id=$1', [a.id])).rows[0].status, 'cancelled');
});

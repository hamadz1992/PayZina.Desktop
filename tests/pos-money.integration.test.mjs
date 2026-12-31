import assert from 'node:assert/strict';
import test from 'node:test';

if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is required');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const { query, pool } = await import('../server/db.mjs');
const { createSale, updateSale, listSales } = await import('../server/sales.mjs');
const { submitSale } = await import('../server/pos-requests.mjs');
const { catalogVersion } = await import('../server/catalog-version.mjs');
test.after(() => pool.end());

const product = async price => (await query(
  `INSERT INTO products(name,sale_price,purchase_price,current_stock) VALUES ('pos-money-'||gen_random_uuid(),$1,$2,20) RETURNING id`,
  [price, price / 2])).rows[0].id;

test('editing an invoice keeps the sold price and cost, even for a deactivated product', async () => {
  const a = await product(100);
  const b = await product(40);
  const sale = await createSale({ items: [{ productId: a, quantity: 2 }, { productId: b, quantity: 1 }] });
  const found = await listSales({search:sale.id,limit:1});
  assert.deepEqual(found.map(row=>row.id),[sale.id]);
  await query('UPDATE products SET sale_price=150, purchase_price=90 WHERE id=$1', [a]);
  await query('UPDATE products SET active=false WHERE id=$1', [b]);
  const edited = await updateSale(sale.id, { items: [{ productId: a, quantity: 3 }, { productId: b, quantity: 1 }] });
  assert.equal(Number(edited.total), 340);
  const lines = (await query('SELECT unit_price,purchase_price FROM sale_items WHERE sale_id=$1 ORDER BY unit_price DESC', [sale.id])).rows;
  assert.deepEqual(lines.map(l => [Number(l.unit_price), Number(l.purchase_price)]), [[100, 50], [40, 20]]);
  await assert.rejects(createSale({ items: [{ productId: b, quantity: 1 }] }), { statusCode: 404 });
});

test('the desktop POS refuses a partial payment from a walk-in customer', async () => {
  const a = await product(100);
  await assert.rejects(submitSale({ items: [{ productId: a, quantity: 1 }], paid: 50 }), { statusCode: 400 });
  const sale = await submitSale({ items: [{ productId: a, quantity: 1 }], paid: 100 });
  await assert.rejects(updateSale(sale.id, { items: [{ productId: a, quantity: 1 }], paid: 10 }), { statusCode: 400 });
  const stock = (await query('SELECT current_stock FROM products WHERE id=$1', [a])).rows[0].current_stock;
  assert.equal(Number(stock), 19);
});

test('the catalog fingerprint changes only when the catalog changes', async () => {
  const user = '00000000-0000-0000-0000-000000000000';
  const a = await product(10);
  const first = (await catalogVersion(user)).version;
  assert.equal((await catalogVersion(user)).version, first);
  await query('UPDATE products SET sale_price=11 WHERE id=$1', [a]);
  assert.notEqual((await catalogVersion(user)).version, first);
});

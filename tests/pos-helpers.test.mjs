import assert from 'node:assert/strict';
import test from 'node:test';
import { invoiceToCart } from '../src/pos/pos-products.js';
import { chartScale } from '../src/chart-scale.js';
import { checkoutSession } from '../src/pos/checkout.js';

test('an edited invoice keeps its prices and lines that are no longer on sale', () => {
  const cart = invoiceToCart(
    [{ id: 'i1', product_id: 'a', name: 'old', price: '100', quantity: '2', item_type: 'product' },
     { id: 'i2', product_id: 'gone', name: 'stopped', price: '40', quantity: '1', item_type: 'product' }],
    [{ id: 'a', name: 'new name', price: 150, stock: 5 }]);
  assert.deepEqual(cart.map(i => [i.id, i.price, i.quantity, i.max]), [['a', 100, 2, 7], ['gone', 40, 1, 1]]);
});

test('the chart axis covers the real sales', () => {
  for (const top of [0, 90, 13999, 250000]) assert.ok(chartScale([top]).max >= top);
  assert.deepEqual(chartScale([14000]).labels, ['14K', '12K', '10K', '8K', '6K', '4K', '2K', '0']);
});

test('after a restart, a sale already saved is reported before its journal is closed', async () => {
  let journal = 'request-1';
  const events = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: (n, o, run) => run({}) } } });
  globalThis.window = { alert: () => {} };
  const api = async path => (path === '/auth/me' ? { id: 'u' } : { saved: true, invoice: '1' });
  const save = async (owner, value) => {
    if (value === undefined) return journal;
    events.push('journal closed'); journal = value;
  };
  await checkoutSession(api, save, async (saved, { clearCart }) => events.push(`saved=${saved} clear=${clearCart}`))();
  assert.deepEqual(events, ['saved=true clear=true', 'journal closed']);
});

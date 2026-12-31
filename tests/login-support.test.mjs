import test from 'node:test';
import assert from 'node:assert/strict';
import { loginSupportIdentity } from '../server/login-support.mjs';

test('login support rejects remote clients before reading store data', async () => {
  const req = {socket:{remoteAddress:'192.168.0.2'},headers:{'x-forwarded-for':'127.0.0.1'}};
  assert.equal(await loginSupportIdentity(req, () => assert.fail()), null);
});

test('local login support returns only the store name and ID', async () => {
  const identity = {storeName:'محل تجريبي',storeId:'123'};
  const req = {socket:{remoteAddress:'::ffff:127.0.0.1'}};
  const data = await loginSupportIdentity(req, async () => ({rows:[{...identity, password:'private'}]}));
  assert.deepEqual(data, identity);
});

import { supportMessage, whatsappUrl } from '../src/login-support.js';
test('support message excludes credentials and keeps the full store ID', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const message = supportMessage({storeName:'محل & بقالة',storeId:id,password:'private'});
  assert.ok(message.includes(id) && message.includes('محل & بقالة'));
  assert.ok(!message.includes('private'));
  assert.match(supportMessage({}), /لم يُسجّل/);
});

test('WhatsApp link encodes Arabic and targets the configured support number', () => {
  const identity = {storeName:'محل & #1', storeId:'123'};
  const url = new URL(whatsappUrl(identity, '+213555000000'));
  assert.equal(url.pathname, '/213555000000');
  assert.equal(url.searchParams.get('text'), supportMessage(identity));
  assert.equal(new URL(whatsappUrl(identity)).pathname, '/213541447949');
  assert.throws(() => whatsappUrl(identity, 'example.com'));
});

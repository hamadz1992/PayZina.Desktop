import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { processBackupQueue } from '../server/mobile-backup-queue.mjs';

async function fixture(t, report, fail = false) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'backup-queue-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const installation = randomUUID(), id = randomUUID();
  const messages = [], created = [];
  const run = (rows = [{ id }]) => processBackupQueue(root, installation, async (action, message) => {
    if (action === 'pull_mobile_backup_requests') return rows;
    assert.equal(action, 'complete_mobile_backup_request');
    messages.push(message);
    return report(message, messages.length);
  }, async requestId => {
    created.push(requestId);
    if (fail) throw new Error('private diagnostic');
    return { name: 'Backup_test.dump', size: 128, createdAt: new Date().toISOString(), directory: 'private' };
  });
  return { run, messages, created, id };
}

test('lost connection retries the saved success without a fresh claim or another dump', async t => {
  const f = await fixture(t, (message, n) => {
    if (n === 1) throw new Error('offline');
    return message;
  });
  const first = await f.run();
  assert.equal(first.pending, 1);
  assert.equal(first.failed, 0);
  assert.equal((await f.run([])).completed, 1);
  await f.run();
  assert.deepEqual(f.created, [f.id]);
  assert.equal(f.messages.length, 2);
  assert.deepEqual(f.messages[0], f.messages[1]);
  assert.equal(f.messages[0].status, 'completed');
  assert.deepEqual(Object.keys(f.messages[0].result).sort(), ['createdAt','fileName','size']);
});

test('already handled confirmation closes the retry without reporting failure', async t => {
  const f = await fixture(t, (_, n) => {
    throw Object.assign(new Error('relay'), { httpStatus: n === 1 ? 503 : 409 });
  });
  await f.run();
  assert.equal((await f.run()).closed, 1);
  await f.run();
  assert.deepEqual(f.created, [f.id]);
  assert.deepEqual(f.messages.map(m => m.status), ['completed','completed']);
});

test('local failure sends only a generic error even after retry', async t => {
  const f = await fixture(t, (message, n) => n === 1 ? {} : message, true);
  assert.equal((await f.run()).pending, 1);
  assert.equal((await f.run()).failed, 1);
  assert.deepEqual(f.created, [f.id]);
  assert.deepEqual(f.messages[0], f.messages[1]);
  assert.doesNotMatch(JSON.stringify(f.messages), /private/);
});

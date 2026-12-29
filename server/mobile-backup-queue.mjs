import fs from 'node:fs/promises';
import path from 'node:path';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const failure = 'تعذر إنشاء النسخة الاحتياطية على الكمبيوتر.';

async function save(file, state) {
  await fs.writeFile(file + '.tmp', JSON.stringify(state), { mode: 0o600, flush: true });
  await fs.rename(file + '.tmp', file);
}

export async function processBackupQueue(root, installationId, send, createBackup) {
  const dir = path.join(root, '.requests', installationId);
  await fs.mkdir(dir, { recursive: true });
  const known = new Set();
  const counts = { processed: 0, completed: 0, failed: 0, pending: 0, closed: 0 };

  async function deliver(file, requestId, state) {
    // Only transmit the public summary, never the local path or exception.
    const message = state.result
      ? { requestId, status: 'completed', result: {
          fileName: state.result.fileName, size: state.result.size, createdAt: state.result.createdAt
        } }
      : { requestId, status: 'failed', errorMessage: failure };
    try {
      const response = await send('complete_mobile_backup_request', message);
      if (response?.requestId !== requestId || response.status !== message.status) {
        throw new Error('Missing backup confirmation');
      }
      counts[message.status]++;
    } catch (error) {
      // The relay returns 409 when already handled, expired or no longer claimed.
      if (error.httpStatus !== 409) {
        counts.pending++;
        console.warn('[cloud-backup] confirmation pending', requestId);
        return;
      }
      counts.closed++;
    }
    await save(file, { ...state, acknowledged: true });
  }

  async function processRequest(requestId, state) {
    known.add(requestId);
    const file = path.join(dir, requestId + '.json');
    if (!state || state.creating) {
      if (!state) await save(file, { creating: true, savedAt: Date.now() });
      let backup;
      try {
        backup = await createBackup(requestId);
      } catch (error) {
        console.error('[cloud-backup] local backup creation failed:', error.message);
      }
      state = { savedAt: Date.now(), result: backup ? {
        fileName: backup.name, size: Number(backup.size), createdAt: backup.createdAt
      } : null };
      await save(file, state);
    }
    counts.processed++;
    await deliver(file, requestId, state);
  }

  // Retry before pulling: a claimed request will not be offered again for an hour.
  for (const name of await fs.readdir(dir)) {
    if (!name.endsWith('.json') || !uuid.test(name.slice(0, -5))) continue;
    const file = path.join(dir, name);
    const state = JSON.parse(await fs.readFile(file, 'utf8'));
    const requestId = name.slice(0, -5);
    // The relay never accepts a result beyond the 24-hour request lifetime.
    if (Date.now() - state.savedAt > 86400000) {
      await fs.unlink(file);
    } else if (state.acknowledged) {
      known.add(requestId);
    } else {
      await processRequest(requestId, state);
    }
  }
  const pulled = await send('pull_mobile_backup_requests', { limit: 3 });
  for (const request of Array.isArray(pulled) ? pulled : pulled.requests || []) {
    const id = request?.id;
    if (uuid.test(id) && !known.has(id)) await processRequest(id);
  }
  return counts;
}

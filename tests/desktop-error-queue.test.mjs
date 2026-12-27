import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
const source = fs.readFileSync(new URL('../electron/main.cjs', import.meta.url), 'utf8');
function harness() {
  let rows = [], pending = [], retries = 0;
  const ctx = vm.createContext({
    app: { isReady: () => true, getVersion: () => 'test' },
    net: { isOnline: () => true }, getDesktopDeviceInfo: () => ({}),
    sanitizeDiagnosticText: x => String(x), require: () => ({randomUUID}),
    readDesktopErrorQueue: () => structuredClone(rows),
    writeDesktopErrorQueue: x => { rows = structuredClone(x); },
    scheduleDesktopErrorRetry: () => { retries++; },
    ERROR_REPORT_URL: 'https://example.invalid', AbortSignal,
    setTimeout: fn => { queueMicrotask(fn); },
    fetch: (_, options) => new Promise(resolve => pending.push({resolve, payload: JSON.parse(options.body)}))
  });
  const start = source.indexOf('function desktopErrorFingerprint(');
  const end = source.indexOf("process.on('uncaughtExceptionMonitor'", start);
  assert.ok(start >= 0 && end > start);
  vm.runInContext('let desktopErrorFlushBusy = false; let desktopErrorInFlightId = null; const DESKTOP_ERROR_DEDUPE_MS = 3600000;\n' + source.slice(start,end),ctx);
  return { report: (type) => ctx.reportDesktopError(type,'test'), flush: () => ctx.flushDesktopErrorQueue(), rows: () => rows, pending, retries: () => retries };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
test('new and repeated reports survive an in-flight successful delivery', async () => {
  const h = harness();
  h.report('first'); h.report('second'); h.report('first');
  assert.equal(h.rows().length,3);
  h.pending[0].resolve({ok:true}); await tick();
  assert.equal(h.rows().length,2);
  assert.equal(h.pending[1].payload.type,'second');
  h.pending[1].resolve({ok:true}); await tick();
  assert.equal(h.pending[2].payload.type,'first');
  h.pending[2].resolve({ok:true}); await tick();
  assert.equal(h.rows().length,0);
});
test('failed delivery retains both reports for retry', async () => {
  const h = harness();
  h.report('first'); h.report('second');
  h.pending[0].resolve({ok:false}); await tick();
  assert.equal(h.rows().length,2);
  assert.equal(h.retries(),1);
  const flush = h.flush();
  h.pending[1].resolve({ok:true}); await tick();
  h.pending[2].resolve({ok:true}); await flush;
  assert.equal(h.rows().length,0);
});

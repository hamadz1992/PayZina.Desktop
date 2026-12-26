import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { normalizeOfficeTaskInput } from "../server.mjs";
import { sanitizeSyncSnapshots, analyzeSyncSnapshot } from "../sync-monitor.mjs";

test("sync monitor task input is bounded and always assigned to the sync agent", () => {
  assert.deepEqual(normalizeOfficeTaskInput({
    instruction: "حلل تأخر المزامنة في المتاجر",
    priority: "operational",
    agent_id: "security"
  }), {
    agent_id: "sync",
    title: "حلل تأخر المزامنة في المتاجر",
    instruction: "حلل تأخر المزامنة في المتاجر",
    priority: "operational"
  });
});

test("sync monitor task validation rejects short, oversized, and invalid priority input", () => {
  assert.throws(() => normalizeOfficeTaskInput({ instruction: "ab" }), /invalid_task_instruction/);
  assert.throws(() => normalizeOfficeTaskInput({ instruction: "x".repeat(8001) }), /invalid_task_instruction/);
  assert.throws(() => normalizeOfficeTaskInput({ instruction: "تحليل المزامنة", priority: "critical" }), /invalid_task_priority/);
});

test("local report is deterministic and uses only sanitized Cloud Relay projections", () => {
  const snapshot = sanitizeSyncSnapshots([
    { display_name: "متجر ألف", status: "active", devicesCount: 2, activeDevicesCount: 1,
      metrics: { snapshotUpdatedAt: "2026-12-25T00:00:00.000Z" } },
    { display_name: "متجر متوقف", status: "paused", devicesCount: 1, activeDevicesCount: 0,
      metrics: { snapshotUpdatedAt: "2026-12-26T11:00:00.000Z" } }
  ], {
    generatedAt: "2026-12-26T12:00:00.000Z",
    devices: [{ storeName: "متجر ألف", platform: "android", status: "active", deviceId: "private-id" }],
    recentSyncEvents: [{ storeName: "متجر ألف", eventType: "upsert", entityId: "private-entity",
      receivedAt: "2026-12-26T11:50:00.000Z" }]
  });
  const task = { task_text: "حلل حالة المزامنة", priority: "operational" };
  const now = "2026-12-26T12:00:00.000Z";
  const first = analyzeSyncSnapshot(task, snapshot, now);
  const second = analyzeSyncSnapshot(task, snapshot, now);
  assert.equal(first, second);
  assert.match(first, /تقرير محلي مجاني/);
  assert.match(first, /متجر ألف/);
  assert.match(first, /متجر متوقف/);
  assert.match(first, /ليست اتصالاً مباشراً بقاعدة Windows/);
  assert.equal("deviceId" in snapshot.devices[0], false);
  assert.equal("entityId" in snapshot.recentSyncEvents[0], false);
});

test("Sync Monitor worker has no paid provider key or external LLM endpoint", async () => {
  const source = await readFile(fileURLToPath(new URL("../server.mjs", import.meta.url)), "utf8");
  assert.doesNotMatch(source, /OPENAI_API_KEY|OPENAI_MODEL|api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com/);
});

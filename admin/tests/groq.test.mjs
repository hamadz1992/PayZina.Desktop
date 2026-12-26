import assert from "node:assert/strict";
import { test } from "node:test";
import { runBoardTask } from "../groq.mjs";

const reply = (status, data) => async () => ({ status, ok: status < 300, json: async () => data });

test("validates input and requires a key", async () => {
  assert.equal((await runBoardTask({ taskText: " " }, { apiKey: "k" })).status, 400);
  assert.equal((await runBoardTask({ taskText: "x".repeat(2001) }, { apiKey: "k" })).status, 400);
  assert.equal((await runBoardTask({ taskText: "x" }, { apiKey: "" })).status, 503);
});

test("returns the reply and never echoes the key on errors", async () => {
  const ok = await runBoardTask({ taskText: "x", agentName: "الأمن" }, { apiKey: "secret", fetchImpl: reply(200, { choices: [{ message: { content: " رد " } }] }) });
  assert.deepEqual(ok, { status: 200, body: { reply: "رد" } });
  assert.equal((await runBoardTask({ taskText: "x" }, { apiKey: "secret", fetchImpl: reply(429, {}) })).status, 429);
  const bad = await runBoardTask({ taskText: "x" }, { apiKey: "secret", fetchImpl: reply(401, {}) });
  assert.equal(bad.status, 502);
  assert.ok(!bad.body.error.includes("secret"));
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateDiagnosticSignals, evaluateSecuritySignals } from "../office-agent-status.mjs";

const now = Date.parse("2026-12-26T20:00:00.000Z");
const recent = hours => new Date(now - hours * 60 * 60 * 1000).toISOString();

test("security stays no-data when all recorded security signals are stale or absent", () => {
  const result = evaluateSecuritySignals({
    loginAttempts: [{ failed_count: 5, updated_at: recent(144) }],
    rekeyAttempts: [{ attempt_count: 2, updated_at: recent(96) }],
    auditLogs: [],
    now
  });
  assert.equal(result.status, "no_data");
  assert.match(result.summary, /لا توجد سجلات أمنية حديثة/);
});

test("security is healthy only when recent audit or security telemetry exists without a trigger", () => {
  const result = evaluateSecuritySignals({
    loginAttempts: [{ failed_count: 1, updated_at: recent(3) }],
    rekeyAttempts: [],
    auditLogs: [{ action: "admin.session.created", created_at: recent(2) }],
    now
  });
  assert.equal(result.status, "healthy");
});

test("security requires intervention for a current block or repeated recent failures", () => {
  const blocked = evaluateSecuritySignals({
    loginAttempts: [{ failed_count: 2, blocked_until: recent(-1), updated_at: recent(1) }],
    auditLogs: [{ action: "admin.session.created", created_at: recent(1) }],
    now
  });
  assert.equal(blocked.status, "needs_intervention");
  const repeated = evaluateSecuritySignals({
    loginAttempts: [{ failed_count: 5, updated_at: recent(1) }],
    auditLogs: [{ action: "admin.session.created", created_at: recent(1) }],
    now
  });
  assert.equal(repeated.status, "needs_intervention");
});

test("diagnostics stays no-data without fresh device, sync, or request telemetry", () => {
  const result = evaluateDiagnosticSignals({
    devices: [{ store_id: "active-1", status: "approved", last_seen_at: recent(120) }],
    stores: [{ store_id: "active-1", status: "active" }],
    syncStates: [{ store_id: "active-1", last_applied_sequence: 0 }],
    syncEvents: [],
    passwordResets: [],
    backupRequests: [],
    now
  });
  assert.equal(result.status, "no_data");
});

test("diagnostics is healthy for fresh device and sync signals without failures", () => {
  const result = evaluateDiagnosticSignals({
    devices: [{ store_id: "active-1", status: "approved", last_seen_at: recent(1) }],
    stores: [{ store_id: "active-1", status: "active" }],
    syncStates: [{ store_id: "active-1", last_applied_sequence: 1 }],
    syncEvents: [{ store_id: "active-1", sequence: 1, event_type: "sale.created", received_at: recent(2) }],
    passwordResets: [{ store_id: "active-1", status: "completed", created_at: recent(3) }],
    backupRequests: [],
    now
  });
  assert.equal(result.status, "healthy");
});

test("diagnostics requires intervention for failed requests, stale devices, or stuck sync events", () => {
  const result = evaluateDiagnosticSignals({
    devices: [{ store_id: "active-1", status: "approved", last_seen_at: recent(100) }],
    stores: [{ store_id: "active-1", status: "active" }],
    syncStates: [{ store_id: "active-1", last_applied_sequence: 1 }],
    syncEvents: [{ store_id: "active-1", sequence: 2, event_type: "sale.created", received_at: recent(4) }],
    passwordResets: [{ store_id: "active-1", status: "failed", created_at: recent(2) }],
    backupRequests: [],
    now
  });
  assert.equal(result.status, "needs_intervention");
  assert.equal(result.reasons.length, 3);
});

test("diagnostics ignores pending sequence rows belonging to archived stores", () => {
  const result = evaluateDiagnosticSignals({
    devices: [{ store_id: "active-1", status: "approved", last_seen_at: recent(1) }],
    stores: [
      { store_id: "active-1", status: "active" },
      { store_id: "archived-1", status: "archived" }
    ],
    syncStates: [
      { store_id: "active-1", last_applied_sequence: 5 },
      { store_id: "archived-1", last_applied_sequence: 0 }
    ],
    syncEvents: [
      { store_id: "active-1", sequence: 5, received_at: recent(2) },
      { store_id: "archived-1", sequence: 3, received_at: recent(120) }
    ],
    now
  });
  assert.equal(result.status, "healthy");
  assert.equal(result.reasons.length, 0);
});

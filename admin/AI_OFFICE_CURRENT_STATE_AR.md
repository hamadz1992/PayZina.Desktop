# PayZina AI Office — current-state audit

Audit date: 2026-12-26  
Scope: repository code on `main` after removal of AI provider routing. This document describes code paths and configured data sources; it is not a claim that every live customer device is currently reporting.

## Executive status

The office contains four named agent profiles and a manager report inbox. The first two agents have limited, rule-based monitoring based on Cloud Relay projections. Security and issue-detection profiles are present in the UI and report model, but their device, application, and server telemetry sources are not connected. There is no active LLM provider integration in this office runtime.

## Four named agents

| Agent | Implemented behavior | Data source | Important limitation |
|---|---|---|---|
| `bazaar_sync` — بزار كل شيء بالمعقول | Reports inactive store registration or missing store snapshot | `cloud_stores`, `cloud_store_snapshots` via `GET /api/stores` | A Cloud Relay snapshot is not a direct Windows database connectivity test |
| `store_dev_sync` — محل تطوير | Independently reports stale store snapshots and linked phones not seen recently | Same store projection plus `cloud_devices` and recent sync events via `GET /api/connections` | Independent report logic, but it shares the same underlying telemetry; it is not an independent physical probe |
| `security` — الأمن | UI profile and report identity only | No security event or endpoint telemetry is connected | Cannot currently scan files, processes, devices, secrets, or server security posture |
| `issue_detection` — اكتشاف المشاكل | UI profile and report identity only | No application crash, installer, operating-system, or server diagnostic feed is connected | Cannot currently diagnose faults outside the available sync projection |

## Manager office

- Reports are stored in `manager_office_reports`.
- Reports are validated against the four named agent IDs and de-duplicated by a stable fingerprint while an earlier report remains pending or approved.
- The manager inbox can approve or reject a recommendation.
- Approval/rejection records a manager decision only. It does not run a repair, modify business data, or deploy infrastructure.
- The report API explicitly marks security and diagnostics telemetry as `not_connected`.

## Separate local sync task worker

The `sync_monitor_tasks` queue is a separate rule-based worker, not a fifth named office agent. It reads sanitized Cloud Relay store/device/event projections and creates local deterministic reports. It does not call a hosted LLM API and does not require a paid AI key. Sensitive requests are held for review; approval still does not execute an operation.

The worker is request/in-process driven, not a durable always-on worker. The office page refreshes its store monitor every five minutes while open; the manager report inbox refreshes more frequently while the page is open.

## Free implementation sequence

1. **Make the existing monitoring trustworthy:** expose source timestamps and data freshness per store/device, distinguish `unknown` from `healthy`, and test edge cases such as missing timestamps, future timestamps, and duplicate devices.
2. **Add authenticated telemetry intake:** accept narrowly defined Windows/mobile/server heartbeats and diagnostic events. Require per-installation credentials or signed requests, timestamp/replay protection, rate limits, strict payload schemas, and bounded retention. Never accept service-role keys or secrets from clients.
3. **Connect security signals:** collect allowlisted security events only; do not remotely enumerate private files or extract credentials. Keep detections read-only and report evidence plus confidence.
4. **Connect diagnostics:** collect application version, platform, bounded error codes, crash summaries, and service health timestamps. Avoid personal data and full log dumps by default.
5. **Preserve manager approval:** every proposed repair must include a preview, exact target, expected effect, expiry, and audit record. No automatic execution.
6. **Validate in tests and staging:** test spoofed/stale/replayed telemetry, authorization, RLS, retention, report deduplication, and manager approval boundaries before any production rollout.

## Explicit non-goals

- No paid LLM API or paid provider routing.
- No direct public exposure of Windows/PostgreSQL.
- No automatic repair, restart, deletion, deployment, or business-data mutation.
- No claim of continuous monitoring when the dashboard is closed or a client heartbeat is absent.
- No production migration or deployment is authorized by this audit.

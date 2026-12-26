# PayZina Sync Monitor

## Runtime and cost
The current worker uses the deterministic, local rules in `admin/sync-monitor.mjs`. It does not call OpenAI or another hosted language-model API, and it does not require `OPENAI_API_KEY`. Do not add paid API credentials for this worker.

## Database
The task queue uses `sync_monitor_tasks` from `admin/migrations/20261226_sync_monitor_tasks.sql`. The migration is part of the existing production setup. RLS is enabled; browser roles do not receive direct table access. The Admin server accesses Supabase with its server-side service-role credential. Task endpoints require the PayZina Admin session and MFA verification.

## Data scope
The worker reads only the server-side projections exposed by `GET /api/stores` and `GET /api/connections`. It sanitizes the store, device, and recent sync-event fields before evaluating them. Its report identifies stale or inactive store snapshots and explicitly states that Cloud Relay data is not a direct connection to the Windows database.

## Execution boundary
This is a rule-based task worker, not a generative AI agent. Analytical tasks are evaluated locally and stored as reports. Requests classified as sensitive are held for manager review. Approving or rejecting a request records the decision only; it does not perform a business or infrastructure operation.

The worker is not a continuously running background service. New tasks are scheduled in-process, and the authenticated task endpoint dispatches pending tasks when polled. The office dashboard's store monitoring refreshes every five minutes while the page is open.

## Task states
`new` → `in_progress` → `completed` for analysis, or `pending_approval` for sensitive requests; failures are `failed`. The worker makes one attempt per task; failed tasks are not automatically retried.

## Limitations
- This task worker is separate from the four named office agents.
- Its results are limited to the latest Cloud Relay projections.
- It cannot establish that an offline Windows database or device is healthy without a fresh heartbeat or snapshot.
- Security and application-diagnostics telemetry are not connected by this worker.

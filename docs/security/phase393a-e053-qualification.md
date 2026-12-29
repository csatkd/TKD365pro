# Phase 39.3-A — E05.3 qualification

Status: OPEN / not approved for migration or deployment.

## Observed CI evidence
- 52559526262: Node and targeted structural rehearsal passed; full rehearsal cancelled.
- 52560445239: Node passed; structural failed; full cancelled.
- 52560822806: Node passed; structural failed; full was in progress at inspection.
- Both structural failures: `column reference "old.request_id" is ambiguous` in phase393a probes.
- Fix 62a9be9250ce2d14fb673d0d71d8b7061ace32ed renames the conflicting alias to previous_effect. Requalification required.

## Scope
Candidate SQL only; disposable local PostgreSQL. No production access, real migration, merge or deployment. UI and hosting options untouched.

## Outstanding gates
- Confirm successive territory changes and clearance probes on corrected revision.
- Confirm two-session admission uniqueness; this is a direct privileged insert test, not a concurrent dispatcher test.
- Add explicit actor spoofing, role cycling, historical grade retention, concurrent dispatcher and competing transfer tests.
- Audit lock ordering, RLS/RPC integration and profile authorization writes; JWT revocation and offline queue integration are not implemented.
- Verify server-side evidence file digest, operation replay and authorization changes; admission is not approval.
- Refresh residual object/column ledger from successful CI; do not infer counts from earlier revisions.
- Require successful targeted and full rehearsals on the same head, review remaining risks and obtain separate migration approval. No release approval implied.

## E05.3.10.1 — observed post-fix evidence (2026-12-29)
Workflow 52561554496: Node job 162629830550 and targeted structural job 162630051166 succeeded; full job 162630051261 was still running at inspection. Structural log reports revision `b8fb70f15d96e387abd7c51b4a3124778dad4362` (as emitted by CI), `PHASE393A_CONCURRENT_ADMISSION_PASSED` and `PHASE393A_PROBES_PASSED`. Measured 246 tables, 246 RLS-enabled, 3828 columns, 101 enums, 3175 sites, 2767 matching sites, 120 missing objects, 42 missing columns, zero remaining critical objects and zero newly visible critical columns. The previous ambiguous OLD alias failure is no longer reproduced. This qualifies the targeted fixture only; full rehearsal and outstanding gates remain open. No migration or deployment approval.

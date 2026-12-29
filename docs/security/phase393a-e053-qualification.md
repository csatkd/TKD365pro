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

# Revised single-website acceptance ledger

Batch 1 and its 492-check report are accepted. The approved baseline passed 512 checks. The protected-candidate audit passed 521 checks and both production builds. [Local evidence](../milestones/07.md#protected-candidate-audit). The original 16 gates remain in the [Milestone 7 report](../milestones/07.md#release-gates). This ledger applies only to the existing recruiter website and retains the AWS exceptions for traceability.

| Revised gate | State | Evidence still required |
| --- | --- | --- |
| M7-A1 · Baseline and scope | Local PASS; approval pending | Exact candidate SHA and owner approval of protected configuration and live budget. |
| M7-A2 · Database and corpus | Batch 1 PASS; addition pending | Demo-only forward migration review, 15-entry readback, approved library transaction and eight live corpus vectors plus five fixed-query vectors. |
| M7-A3 · Auth, writer and TLS | Pending hosted | Verified pooler TLS and connection budget, signed JWTs, restricted grants and cross-project denial. Batch 1 writer evidence retained. |
| M7-A4 · S3 | DEFERRED / original BLOCKED | Hosted S3 excluded. Preserve [local AWS verification](../milestones/02.md#final-configuration-and-live-verification). |
| M7-A5 · AWS OIDC | DEFERRED / original BLOCKED | Managed AWS Free project forbids external OIDC provider creation. Public AWS isolation still required. |
| M7-A6 · Turnstile and isolation | Pending hosted | Real challenge and failure cases, visitor and role boundaries, 30-minute access expiry and cleanup schedules. |
| M7-A7 · CSP and browser security | Pending hosted | Enforced headers, successful hydration and real Turnstile on the exact protected deployment. |
| M7-A8 · Inference and spending | Pending hosted | Real responses with grounded citations, unsupported-question abstention, provider limits, actual billable usage, fallback and reconciliation. |
| M7-A9 · CI and delivery | Pending GitHub | Passing same-SHA run and reviewed environment dispatch. Confirm protection and free allowance. |
| M7-A10 · Protection | Pending hosted | One immutable protected deployment, signed-out denial and no accidental alias promotion. |
| M7-A11 · Workflow regression | Pending hosted | Both roles and both exact fixtures, education library, previews, review records and audit. |
| M7-A12 · Performance and reliability | Pending hosted | Bounded cold/warm, concurrency and failure measurements on the exact candidate. |
| M7-A13 · Monitoring and costs | Pending hosted | Provider alert or notification drill, safe aggregate usage metrics, cleanup backlog and $0 infrastructure usage. |
| M7-A14 · Backup and recovery | Pending rehearsal | Verify encrypted backup, local restore and time to close admission and recover. |
| M7-A15 · Public URL | Pending owner approval | Promote exact tested candidate, verify canonical URL and retained protection elsewhere. |
| M7-A16 · Handoff | Pending public release | Record public URL, SHA, evidence, cost and operator handoff. |

For a PASS, record artifact ID or SHA, target, actual observation and timestamp with redacted evidence. Local tests and the protected run prove different stages. Completion of this ledger leaves original A4 and A5 open and supports the revised portfolio release only.

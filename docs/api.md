# API

Application endpoints return JSON with `Cache-Control: private, no-store` and an
`X-Request-Id` header.

## Envelope

```jsonc
// success
{ "success": true, "data": { /* ... */ }, "requestId": "uuid" }
// error
{ "success": false, "error": { "code": "BAD_REQUEST|UNAUTHENTICATED|FORBIDDEN|NOT_FOUND|INTERNAL_ERROR", "message": "safe text" }, "requestId": "uuid" }
```

Errors never include stack traces, SQL, PostgREST codes or echoed input. Unexpected failures log a
one-line summary (request id, path, error name/code) on the server and return a generic 500.

Order of checks on private endpoints: **authenticate (401) → active profile (403) → capability
(403) → validate input (400) → query through RLS (404 when not visible)**.

## Endpoints

### `GET /api/health`
Public. `200 { status: "ok", service: "dentassist-ai", time }`. No database details.

### `GET /api/auth/me`
| Status | When |
| --- | --- |
| 200 | `{ id, fullName, role, isActive }` for an active staff profile |
| 401 | No session, or the session/JWT failed verification |
| 403 | Authenticated but no active staff profile (inactive or missing) |

### `GET /api/dashboard/metrics`

Requires an active staff profile. Counts use the caller's session and existing row-level security.
Existing callers can continue to use this endpoint. The staff dashboard uses the Milestone 4 stats endpoint.

| Field | Count |
| --- | --- |
| `pendingReviews` | Workflows in `pending_review` |
| `documentsInProgress` | Distinct documents with a pending upload or at least one `submitted` or `processing` workflow |
| `approvedThisWeek` | Approval decisions since Monday at 00:00 UTC |
| `needsRevision` | Workflows in `needs_revision` |

### `GET /api/patients?page=&pageSize=`
- `page`: integer 1–10000, default 1. `pageSize`: integer 1–100, default 20. Unknown or repeated
  parameters return 400.
- 200: `{ items: PatientSummary[], pagination: { page, pageSize, total, totalPages } }`, ordered by
  `patientCode`. A page past the end returns an empty `items`.
- 401 / 403 as above.

`PatientSummary = { id, patientCode, displayName, ageGroup | null, isSynthetic: true, createdAt }`

### `GET /api/patients/:id`
- `id` must be a UUID (400 otherwise).
- 200: `PatientSummary`. 404 when the patient is missing **or not visible** (indistinguishable by
  design).

### Shared document and clinical draft endpoints

Clinical read and generation operations require an active dentist, assistant, or practice administrator. Shared
document operations authorize the requested category using the session and existing RLS.
`insurance_pdf` requires administrative staff or practice administrator. Completion also requires
ownership of the upload. IDs are UUIDs.

| Method and path | Input | Success data |
| --- | --- | --- |
| `POST /api/documents/upload-url` | `patientId`, `documentType: "clinical_transcript"`, `filename`, `mimeType: "text/plain"`, `sizeBytes`, SHA-256 hex `checksum` | 201 `{ documentId, uploadUrl, requiredHeaders, expiresInSeconds }` |
| `POST /api/documents/complete` | `{ documentId }` after signed PUT succeeds | 200 `{ documentId, uploadStatus: "verified", sizeBytes }`. A repeat preserves the bound version. |
| `GET /api/documents` | `page`, `pageSize`, optional `patientId`, `uploadStatus`, `documentType` (defaults to clinical) | 200 `{ items, pagination }` |
| `GET /api/documents/:id` | Document ID | 200 safe metadata, including `sourceAvailable` |
| `GET /api/documents/:id/download-url` | Verified document ID | 200 `{ downloadUrl, expiresInSeconds }` |
| `POST /api/clinical-notes/generate` | `patientId`, exactly one of `transcript` or `documentId`, `idempotencyKey` | 201 new or 200 replay, with the clinical note detail |
| `GET /api/clinical-notes` | `page`, `pageSize`, optional `patientId`, `status` | 200 `{ items, pagination }` |
| `GET /api/clinical-notes/:id` | Clinical note ID | 200 note ID, workflow/patient/document IDs, status/version, `generatedNote`, `requiresReview`, evidence, warnings, source metadata and provider |

Signed URLs expire in 300 seconds. Use the returned headers unchanged for PUT. Mock capability URLs
return raw bytes or an empty response. The original M1 fixtures have no stored bytes, and their note
details may have a null structured draft. A successful M2 generation always returns
`pending_review` and `requiresReview: true`. Source offsets count UTF-16 code units, with an exclusive
end offset. Unsupported facts are omitted with warnings.

The clinical endpoints use 409 for in-progress or conflicting requests and a failed key cannot
restart work. Uploads use 413 for size, 415 for file type, and 422 for invalid bodies, text or checksum.
Provider errors use 502, configuration or storage unavailability 503, and deadline expiry 504.
Authentication and resource checks keep the existing 401, 403 and 404 behavior.

### Insurance draft endpoints

Use `documentType: "insurance_pdf"` and `mimeType: "application/pdf"` at the shared upload
endpoint. The server validates the checksum, exact bytes, PDF type, page limits and readability
on completion, then binds the verified storage version. The same version is verified before
extraction. The upload and download URLs use the existing five-minute contract. Insurance PUTs
bind the exact reserved Content-Length and require the returned `If-None-Match: *` header, so an
existing object cannot be overwritten. Send the selected PDF as the request body so the browser
sets Content-Length. The normalized source endpoint uses the version recorded on the draft so
evidence offsets remain stable.

| Method and path | Input | Success data |
| --- | --- | --- |
| `POST /api/insurance/extract` | `patientId`, `documentId`, `idempotencyKey` | 201 for a new pending-review draft, 200 for replay of the same draft |
| `GET /api/insurance` | `page`, `pageSize`, optional `patientId` and `status` | 200 with draft summaries and pagination |
| `GET /api/insurance/:id` | Insurance record UUID | 200 with workflow status, draft, evidence, warnings and safe source metadata |
| `GET /api/insurance/:id/source` | Insurance record UUID | 200 with bounded normalized text by one-based page number |

A staff session needs insurance access for all four routes. The same request key is bound to the
caller, patient, verified document version, checksum and provider configuration. Reusing it for
other input, after a failed attempt, or while the original is running returns 409. Invalid PDFs
use 413, 415 or 422. Provider failures and deadlines use 502 or 504. Foundation insurance records
can have a null structured draft. All M3 results require human review.

### Any other `/api/*`
404 envelope.

## Client usage

`composables/useApi.ts` (`useApiGet`) forwards cookies during SSR and returns the envelope.
`composables/useStaffProfile.ts` loads `/api/auth/me` and keeps the profile in `useState`.

### Human review

Use the result ID from the authorized record detail. Clinical mutations require an active dentist.
Insurance mutations require active administrative staff or a practice administrator.
Clinical generation permissions stay in effect for dentists, assistants, and practice administrators.

| Method and path | JSON body | Success data |
| --- | --- | --- |
| `PATCH /api/clinical-notes/:id`, `PATCH /api/insurance/:id` | `{ expectedVersion, intent: "save" \| "resubmit", payload, correctionReason }` | `{ id, status, version }` |
| `POST /api/clinical-notes/:id/review`, `POST /api/insurance/:id/review` | `{ expectedVersion, decision: "approve" \| "reject" \| "request_revision", comment?, acknowledgedWarnings? }` | `{ id, status, version }` |

`expectedVersion` is a positive integer from the detail response. Corrections replace the full
editable SOAP or insurance values object. Clinical corrections omit `requiresReview`. Insurance
corrections omit parser, schema and normalization versions and the original missing-fields list.
Both schemas reject unknown fields, even within nested values. Insurance values preserve nullable
fields, numeric zero, currency, calendar dates and separate tiers. The correction reason is mandatory
(1–4,000 characters after trimming). Rejection and revision requests require a reason in `comment`.

Edits are allowed in `pending_review` or `needs_revision`. Only `needs_revision` can be explicitly
resubmitted. A decision requires `pending_review`. Approval uses the current saved correction
or the validated original as its snapshot. Send one acknowledgment for each distinct nonblocking warning
code on approval. Missing optional facts can stay null. Insurance approval also requires a current
PDF normalization, non-null member and group IDs, and resolution of all blocking warnings. A saved
correction with rationale can address a blocking `MISSING_IDENTIFIER` on its specific field. Acknowledgments
do not resolve blocking warnings.

| Status | Review mutation failure |
| --- | --- |
| 400 | Malformed JSON, invalid result ID or unknown body fields |
| 401 / 403 | No valid session, inactive/missing profile, or role cannot perform the category action |
| 404 | Result absent or outside the requested category |
| 409 | Version mismatch or disallowed transition, including terminal edits |
| 413 | Request exceeds 256 KiB |
| 422 | Invalid field values, missing rationale, unresolved approval warnings or unavailable verified source binding |
| 500 | Unexpected transactional error |

Both detail responses now include `review: { corrected, approved, approval, history }` and workflow
`version`. The API returns the 50 most recent protected history entries, including staff identity,
decision or edit intent, rationale and versions, in descending workflow version order. An approved
payload and metadata come from the matching immutable approval row. The source routes and
original AI output retain their existing fields and access scope.

### Staff workflow and audit reads

| Method and path | Filters | Success data |
| --- | --- | --- |
| `GET /api/reviews/pending` | `page`, `pageSize`, optional `type` and `status` (pending review or needs revision) | `{ items, pagination }` |
| `GET /api/workflows` | Same pagination, optional `type` and any workflow `status` | `{ items, pagination }` |
| `GET /api/dashboard/stats` | Active staff session | `{ documentsProcessed, pendingReviews, needsRevision, approvedOutputs, failures, activity }` |
| `GET /api/audit` | `page` and `pageSize`, practice administrator only | `{ items, pagination }` |

Workflow rows contain result/workflow IDs, category, state, version, synthetic patient code and
timestamps. Rows sort by update time and ID, newest first. The dashboard includes up to 10 workflow updates, corrections or decisions in descending event time and ID order. Processed documents are distinct verified sources with a result and a review-side
workflow state. Approvals require a review row for the current approved version. Failure counts
reflect workflow states. Audit returns allowlisted action and category metadata, actor and resource
IDs, versions and time in descending time/ID order. Decision comments, corrections, and source
content are available through their protected record paths.

### Request and resource protection

Browser mutations require a same-origin request. Set `NUXT_TRUSTED_WEB_ORIGIN` to the canonical
application origin in hosted environments. Private pages and requests use `private, no-store`.
Source uploads sign the reserved byte count and `If-None-Match: *` for both TXT and PDF. Repeating
a successful PUT returns a storage precondition failure. Completion remains idempotent.

PostgreSQL enforces shared quotas for source operations and generation. Over-quota work returns
429. Disabled live inference or unavailable quota enforcement returns 503. See the [readiness
report](deployment/readiness.md) for limits and scope.

### Isolated fixture demo

When the explicit hosted demo flags and database owner switch are enabled, a verified
Supabase anonymous session can `POST /api/demo/session` with a single selected role.
`POST /api/demo/generate` takes a category, a workspace patient ID and an idempotency UUID.
It binds a packaged synthetic fixture and returns the generated record ID.
`GET /api/demo/source/:id` returns the bound fixture only for an authorized, unexpired visitor.
Public demo edits and decisions are constrained to the fixture choices. See the [readiness
report](deployment/readiness.md) for prerequisites and the cleanup operation.

## Dental knowledge and education

Knowledge requests use the same active-staff and same-origin checks as existing draft routes. The server accepts general questions up to 500 characters and returns an answered or abstained result. Answered claims have numbered, server-resolved citations with the saved source revision and exact excerpts from the curated snapshot. Similarity scores stay internal to the HTTP answer flow. The source metadata endpoint lists 20 active sources at a time and omits staff-only URLs.

| Route | Access and request |
| --- | --- |
| `POST /api/knowledge/query` | Staff send `{ question }`. Isolated anonymous demo sessions send `{ topic }` and receive a curated fixture. |
| `GET /api/knowledge/sources?offset=0` | Active staff outside demo mode. |
| `GET /api/education` | Public read. Optional `q` (100 characters), `category` (approved topic key), and `offset` (0–500). Stable title/slug order, 20 results per page. |
| `GET /api/education/:slug` | Public read of the current published snapshot. Unpublished, withdrawn, expired-source and unknown articles return 404. |
| `POST /api/education/drafts` | Staff send `{ topic, idempotencyKey }`. Demo sessions send `{ topic }` and receive a transient simulation. |
| `GET /api/education/drafts`, `GET /api/education/drafts/:id` | Active staff outside demo mode. Detail includes the original generation and up to 30 history entries. |
| `PATCH /api/education/drafts/:id` | Creator, dentist or practice administrator. Send `{ expectedVersion, content }`. The working copy has plain-text title, summary and sections, each with paragraphs and public citation references `{ chunkId, quote }`. |
| `POST /api/education/:id/submit`, `POST /api/education/:id/revise` | Creator, dentist or practice administrator sends `{ expectedVersion }`. |
| `POST /api/education/:id/review` | Dentist sends `{ expectedVersion, decision }`. Include `reason` on rejection. |
| `POST /api/education/:id/publish`, `POST /api/education/:id/unpublish` | Practice administrator sends `{ expectedVersion }`. Publication requires current dentist approval. |

All mutations use the standard private, no-store API envelope. Stale versions or invalid transitions return 409. Quota exhaustion returns 429. Unavailable or disabled OpenAI returns 503 and a provider deadline returns 504. Public article reads also use no-store so withdrawal and source retirement take effect on the next request.

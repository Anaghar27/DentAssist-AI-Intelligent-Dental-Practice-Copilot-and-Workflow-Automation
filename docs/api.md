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
The dashboard refreshes when its tab regains focus or becomes visible, and every 15 seconds while visible.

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

Clinical operations require an active dentist, assistant, or practice administrator. Shared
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

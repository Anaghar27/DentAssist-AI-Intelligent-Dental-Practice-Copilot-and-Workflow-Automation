# API (Milestone 1)

All endpoints are `GET` and return JSON with `Cache-Control: private, no-store` and an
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

### Any other `/api/*`
404 envelope.

## Client usage

`composables/useApi.ts` (`useApiGet`) forwards cookies during SSR and returns the envelope.
`composables/useStaffProfile.ts` loads `/api/auth/me` and keeps the profile in `useState`.

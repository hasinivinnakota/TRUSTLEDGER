# TrustLedger API

OpenAPI/Swagger UI is served at `/docs`; the JSON specification is at
`/openapi.json`.

## Authentication

All organisation-specific routes require `Authorization: Bearer <token>`.
Obtain a token with email and password. `organization_id` is optional because
user email addresses are unique across organizations:

```http
POST /api/auth/token
Content-Type: application/json

{
  "email": "investigator@example.test",
  "password": "..."
}
```

Create a workspace and its first administrator with:

```http
POST /api/auth/register
Content-Type: application/json

{
  "organization_name": "Acme Operations",
  "email": "analyst@example.test",
  "password": "at-least-eight-characters"
}
```

The response contains a bearer token. If Hindsight is unavailable during
workspace provisioning, the account is still created and can sign in; the
registration response reports that memory-dependent features may be degraded.
`POST /api/auth/demo` provides the demo account only when the backend
`ENVIRONMENT` is `development`. The UI's Demo Analyst button initializes or
signs in to that account in development. `GET /api/auth/me` returns the
authenticated user and organization context.

## Health

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Liveness |
| GET | `/api/health/ready` | PostgreSQL readiness; returns 503 if the database is unavailable. Hindsight is not probed. |

## Incidents

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/incidents/` | Create an incident and retain its unverified summary |
| GET | `/api/incidents/` | Paginated organisation incidents (`offset`, `limit`) |
| GET | `/api/incidents/{incident_id}` | Retrieve an incident |
| PATCH | `/api/incidents/{incident_id}` | Update an incident |
| GET | `/api/incidents/{incident_id}/relationships` | Retrieve proposed/verified relationships |

Creation accepts `title`, `description`, `incident_type`, optional `occurred_at`,
`severity`, evidence records, and explicit entities. Evidence descriptions and
source references are bounded; source references are not fetched by TrustLedger.
The response includes `memory_status` (`retained`, `failed`, or `pending`) so a
Hindsight outage is visible. Incident responses also include the organisation-
scoped `entities` referenced by that incident, allowing the constellation graph
to connect shared entities before an investigation creates relationship records.

PATCH can update incident fields and optionally replace the explicit `entities`
list. If `entities` is omitted, explicitly supplied entities are preserved while
entities extracted from the title and description are refreshed.

## Investigations

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/investigations/{incident_id}/run` | Recall, reflect, analyze, and persist a report |
| GET | `/api/investigations/{investigation_id}` | Retrieve investigation and findings |
| GET | `/api/investigations/{investigation_id}/report` | Retrieve structured report |

The report includes a qualitative risk assessment, source evidence, recalled
Hindsight memories and metadata, reflection source IDs, related incidents,
verified facts, rejected historical findings, unverified hypotheses, missing
information, and verification steps. Status is `degraded` if Hindsight analysis
was unavailable.

## Memory

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/memory/status` | Check Hindsight connectivity/version and the organisation's bank status |
| GET | `/api/memory/recall?q=...` | Search only the authenticated organisation's bank |
| POST | `/api/memory/retain` | Retry a stored incident or feedback retention |

The status response includes `status`, optional `api_version`, and
organisation-specific `bank_status`. The retain retry body must contain exactly
one resource:

```json
{"incident_id": "UUID"}
```

or

```json
{"feedback_id": "UUID"}
```

Bank IDs cannot be supplied by clients.

## Feedback

`POST /api/feedback/` accepts an `investigation_id`, exactly one of
`finding_id`/`relationship_id`, `decision` (`confirm`, `reject`, or `correct`),
and an `idempotency_key`. `correct` requires `correction`. A reused key with
different request data returns 409. `GET /api/feedback/{investigation_id}`
returns that investigation's audit-friendly reviewer decisions.

Feedback never overwrites the original AI finding. Rejections are retained as
rejections; corrections are separately retained as human-verified corrections.

# Railway deployment

TrustLedger can run on Railway as four services: the public frontend, the private FastAPI API, a Railway PostgreSQL database, and a private Hindsight container. Railway does not run this repository's Docker Compose file directly; configure each service in one Railway project. The frontend's Nginx server forwards `/api` requests over Railway private networking, so the browser uses one HTTPS origin without CORS setup.

## Before you start

- Connect this repository to a Railway project and use the same Railway environment for all four services.
- Obtain a Hindsight-compatible LLM provider API key with sufficient quota. The last verified retention attempt in this project returned HTTP 429; deploying the app does not fix a provider rate limit.
- Plan adequate memory and storage for Hindsight. The full Hindsight image includes local embedding and reranking models; see the [Hindsight installation requirements](https://hindsight.vectorize.io/developer/installation) and Railway's [volume limits](https://docs.railway.com/volumes/reference) before selecting a plan.
- Generate a unique JWT secret locally (at least 32 characters). Do not put credentials in the repository or build arguments.

## 1. Create the database service

Add a Railway PostgreSQL database to the project. Leave it private; do not generate a public TCP proxy for it. The API will use Railway's internal connection string. The backend accepts Railway's `postgres://` or `postgresql://` URL schemes and normalizes them to the installed `psycopg` driver. Alembic migrations run when the API container starts.

## 2. Create the Hindsight service

Add a service using the pinned Hindsight image digest in the root `.env.production.example` file. Do not use a floating `latest` tag for a persistent production bank. Add a Railway Volume mounted at:

```text
/home/hindsight/.pg0
```

Set these service variables:

| Variable | Value |
| --- | --- |
| `HINDSIGHT_API_LLM_API_KEY` | Your provider key, entered as a Railway secret |
| `HINDSIGHT_API_WORKER_ID` | `trustledger-railway` |

Keep the Hindsight service private; do not generate a public domain. The Railway volume is essential: it preserves Hindsight's embedded database across deployments. Railway's volume is not a substitute for off-platform backups.

## 3. Create the API service

Create a service from this repository and set its **Root Directory** to `/backend`. Railway will build `backend/Dockerfile`. The container applies Alembic migrations and binds Uvicorn to the `PORT` environment variable (defaulting to 8000 for local Compose).

Add these service variables. The service names in Railway reference expressions are case-sensitive; use the exact names you give the database and Hindsight services.

| Variable | Value |
| --- | --- |
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `HINDSIGHT_BASE_URL` | `http://${{Hindsight.RAILWAY_PRIVATE_DOMAIN}}:8888` |
| `JWT_SECRET_KEY` | Locally generated random secret of at least 32 characters |
| `PORT` | `8000` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` |

Replace `Postgres` and `Hindsight` in the reference expressions if your services have different names. Do not add a public domain to the API service. In Railway's deployment settings, set the API health check path to `/api/health`; this liveness endpoint does not fail merely because Hindsight is still starting. `/api/health/ready` checks PostgreSQL only so optional Hindsight health checks cannot block API requests.

## 4. Create the public frontend service

Create another service from the same repository:

- Set its **Root Directory** to the repository root.
- Set its Dockerfile path to `frontend/Dockerfile` (or set `RAILWAY_DOCKERFILE_PATH=frontend/Dockerfile`).
- Set `API_UPSTREAM` to `${{API.RAILWAY_PRIVATE_DOMAIN}}:8000`, substituting your API service's exact name.
- Set the service health check path to `/healthz`.
- Generate a public domain for this service only.

The frontend image uses Railway's runtime `PORT` for Nginx and proxies `/api` to the private API service. It serves the React single-page application for all other paths. Railway terminates public HTTPS; do not add the DigitalOcean Caddy service or expose PostgreSQL, Hindsight, or the API publicly.

## 5. Create the first organization administrator

After the API deployment is healthy, open a shell for the API service in Railway and run:

```sh
python -m app.cli create-organization
```

The command prompts for the organization name, administrator email, and password. Use a unique password and store it in a password manager. The public registration endpoint remains enabled and currently does not verify email addresses; consider restricting access or adding invitation/email verification before opening registration broadly.

## 6. Restore the demo incidents

After confirming that the existing `TrustLedger Demo Organization` and
`demo@trustledger.local` account are present, open a shell for the API service
in Railway and run:

```sh
python -m app.seed_demo_data
```

The command loads the packaged copy of `sample_data/demo_incidents.json`. It
refuses to create or alter organizations and accounts, writes incidents and
their evidence, entity links, audit records, and Hindsight retention records
only for the verified demo tenant, and skips incidents already present by
their stable `demo://` evidence references. Retention uses the demo
organization's existing Hindsight bank; unavailable Hindsight leaves the
standard retryable retention status.

## 7. Verify the deployment

Replace `<your-railway-domain>` with the generated frontend domain:

```sh
curl -fsS https://<your-railway-domain>/api/health
curl -fsS https://<your-railway-domain>/api/health/ready
```

The readiness endpoint should report `postgres` as `ok` and `hindsight` as `not_checked`. Hindsight is checked when memory features are used. Confirm production demo login is disabled:

```sh
curl -i -X POST https://<your-railway-domain>/api/auth/demo
```

It should return 404. Sign in with the administrator account, create a clearly identified test incident, and verify its `memory_status` becomes `retained`. A healthy Hindsight endpoint alone does not prove that provider-backed retention works; check Railway service logs for provider errors, including HTTP 429.

## Operations and limitations

- Keep PostgreSQL and Hindsight private. Only the frontend needs a public domain.
- Back up PostgreSQL and Hindsight separately and keep copies outside Railway. Test restoring them before storing important investigation data.
- The database migration is part of API startup. Keep one API replica during initial deployment and migration; do not run concurrent releases against a schema migration.
- Production authentication rejects a missing or too-short JWT secret. The demo-token endpoint is disabled outside development, and demo-login UI is omitted from production builds.
- This is a deployment configuration guide, not a claim that Railway resources have been created or live integration has been verified.

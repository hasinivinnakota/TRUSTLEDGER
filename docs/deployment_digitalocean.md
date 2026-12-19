# DigitalOcean deployment

This deploys the current application to one Ubuntu Droplet with Docker Compose. It is a single-node deployment; it is not highly available. The static frontend and API share one HTTPS origin, while PostgreSQL and Hindsight stay on private Compose networks without published ports.

## What runs

- Caddy terminates HTTPS and routes `/api` to FastAPI; all other paths go to the frontend.
- FastAPI authenticates users, scopes database queries and Hindsight bank access to the authenticated organization, and runs migrations when it starts.
- PostgreSQL stores application records. Hindsight has its own persistent volume and uses the configured external LLM provider.
- Only Caddy publishes ports 80 and 443. Do not expose ports 8000, 5432, or 8888 to the public internet.

The Compose file pins Hindsight to the image digest currently present in the locally verified setup. That deployment had a healthy Hindsight API, but its latest real retention request was rejected by the provider's HTTP 429 token-rate limit. The pin does not imply that retention is currently succeeding; confirm provider capacity and perform a real retention test before relying on memory-backed investigations.

## 1. Create the Droplet and DNS

Create an Ubuntu 24.04 Droplet with enough disk and memory for PostgreSQL, the Hindsight container, and its persistent data. Check the [Hindsight self-hosting requirements](https://hindsight.vectorize.io/developer/installation) before choosing the Droplet size; its full container can be substantial. For more dependable storage, attach a DigitalOcean Volume and plan regular backups.

Point an `A` record for your chosen hostname (for example, `ledger.example.com`) to the Droplet's public IPv4 address. Configure an `AAAA` record only if the Droplet's IPv6 routing and firewall are set up too. Allow inbound TCP 80 and 443. Restrict SSH (TCP 22) to your own administrative IP where possible.

Install Docker Engine and the Docker Compose plugin using DigitalOcean's supported Ubuntu instructions. Do not expose Docker's remote API.

## 2. Set production secrets

From the repository root on the Droplet:

```sh
cp .env.production.example .env.production
chmod 600 .env.production
```

Edit `.env.production` locally on the server. Set:

- `TRUSTLEDGER_DOMAIN` to the DNS hostname pointing at this Droplet.
- `POSTGRES_PASSWORD` to a new random password. Use a URL-safe value because the Compose file builds the PostgreSQL URL from these fields; for example, generate a hex value with `openssl rand -hex 32`.
- `JWT_SECRET_KEY` to a separate value generated with `openssl rand -hex 32`. Do not reuse the database password.
- `HINDSIGHT_API_LLM_API_KEY` to a valid provider key with sufficient rate limit and billing. Keep it only in this server-side environment file.
- `HINDSIGHT_IMAGE` to the pinned image reference in the example file, or to a different exact image digest you have tested.

Do not copy the development `.env` or use the SQLite database. `TEST_DATABASE_URL` belongs only in an isolated test environment; it is deliberately absent from the production Compose configuration. The root `.gitignore` excludes `.env.production`.

The production backend rejects a missing or shorter-than-32-character JWT secret during startup. The `/api/auth/demo` endpoint returns 404 outside development, and the production frontend hides the demo-login controls and credentials. Use the server-side CLI to create the first administrator:

```sh
docker compose --env-file .env.production -f docker-compose.digitalocean.yml exec api python -m app.cli create-organization
```

The CLI prompts for the organization name, administrator email, and password. Store those credentials in your password manager.

Organization registration through the web UI is currently open and does not verify email addresses. That may be acceptable for a controlled evaluation deployment; before opening sign-up broadly, add an invitation or email-verification policy and abuse controls.

## 3. Start and verify the stack

Run these commands from the repository root. `config --quiet` validates interpolation without printing resolved secrets:

```sh
docker compose --env-file .env.production -f docker-compose.digitalocean.yml config --quiet
docker compose --env-file .env.production -f docker-compose.digitalocean.yml up -d --build
docker compose --env-file .env.production -f docker-compose.digitalocean.yml ps
```

After DNS has propagated and Caddy has obtained a certificate, verify:

```sh
curl -fsS https://ledger.example.com/api/health
curl -fsS https://ledger.example.com/api/health/ready
```

Use your actual hostname in place of `ledger.example.com`. The readiness endpoint checks database connectivity only; Hindsight is optional and is not probed during readiness, and this check does **not** prove that an LLM-backed retain or reflect operation succeeds. Sign in through the browser with the administrator created by the CLI. For a production build, requests use the same-origin `/api` path, so the browser does not need a cross-origin API configuration.

Confirm the production demo route is disabled:

```sh
curl -i -X POST https://ledger.example.com/api/auth/demo
```

It should return 404. Do not use the development demo credentials in production.

Before entering real incidents, create a clearly identified test incident and verify its `memory_status` becomes `retained`. If it remains `failed`, inspect Hindsight and provider logs and resolve the provider limit; a healthy container or ready endpoint is not a substitute for this check.

## 4. Operations and data safety

Back up PostgreSQL and Hindsight data separately, store backups off the Droplet, and test restoring them. For example, a PostgreSQL dump can be streamed with:

```sh
docker compose --env-file .env.production -f docker-compose.digitalocean.yml exec -T postgres sh -lc 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > trustledger-postgres.sql
```

Use Hindsight's documented backup/export process or a consistent volume snapshot for its data. Do not remove persistent volumes to troubleshoot. In particular, never use `docker compose down -v` on the production stack.

Before upgrading, back up both stores and test the new application and Hindsight image against a separate environment. Keep the Hindsight image pinned by digest rather than switching production to `latest`. Review logs for provider rate-limit failures after deployment; provider quota is independent of DigitalOcean health.

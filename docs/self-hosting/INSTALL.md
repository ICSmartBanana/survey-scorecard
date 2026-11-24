# Installing Assay (self-hosted)

This guide covers running Assay in your own cloud or data centre from the source code you received under your licence. The hosted service runs the same code on Netlify + Supabase; nothing here changes it.

- [Requirements](#requirements)
- [Quick start with Docker Compose](#quick-start-with-docker-compose)
- [First-run setup](#first-run-setup)
- [Environment variables](#environment-variables)
- [Running without Docker](#running-without-docker)
- [Database and migrations](#database-and-migrations)
- [Scheduler](#scheduler)
- [Single sign-on (OIDC) and SCIM](#single-sign-on-oidc-and-scim)
- [Backups and restore](#backups-and-restore)
- [Production checklist](#production-checklist)

See also [UPGRADE.md](UPGRADE.md), [SECURITY.md](SECURITY.md) and [LICENSE-COMMERCIAL.md](LICENSE-COMMERCIAL.md).

## Requirements

| Component | Minimum | Notes |
|---|---|---|
| Container runtime | Docker 24+ with Compose v2, or any OCI runtime / Kubernetes | The image is built from the `Dockerfile` in the repository root. |
| CPU / memory | 2 vCPU, 2 GB RAM for the app | Document reading and PDF parsing are memory-hungry; give 4 GB for large uploads or videos. |
| PostgreSQL | 14+ (16 recommended) | Managed Postgres (RDS, Cloud SQL, Azure Database, Supabase, Neon) works. |
| Disk | 10 GB + your evidence files | Uploaded evidence lives on the `uploads` volume (`UPLOAD_DIR`). Plan for 24+ months of retention. |
| Outbound network | optional | `api.anthropic.com` for AI extraction, your SMTP server or `api.resend.com` for email, your IdP for SSO, and any systems you connect. |
| Building from source without Docker | Node.js 22, npm 10, `poppler-utils` (`pdftotext`), `ffmpeg` | The Docker image already contains these. |

## Quick start with Docker Compose

```bash
# 1. In the source directory
cp .env.selfhost.example .env
#    edit .env: set POSTGRES_PASSWORD, CRON_SECRET, CONNECTOR_SECRET_KEY (openssl rand -hex 32 — the bundled DATABASE_URL embeds POSTGRES_PASSWORD, so avoid URL-special characters there)
#    and APP_URL (the URL your users will open)

# 2. Build and start Postgres, the app and the scheduler
docker compose up -d --build

# 3. Check it is healthy
curl http://localhost:3000/api/health      # {"ok":true,"db":"up",...}

# 4. Create the first organization
open http://localhost:3000/setup
```

What `docker-compose.yml` runs:

| Service | What it does |
|---|---|
| `db` | `postgres:16-alpine` with its data on the `pgdata` volume. |
| `app` | The Assay image: Next.js standalone server on port 3000 as an unprivileged user (uid 1001), with `pdftotext` and `ffmpeg` installed. On start it applies pending database migrations (`MIGRATE_ON_START=1`), then serves. Evidence files are stored on the `uploads` volume mounted at `/data/uploads`. |
| `scheduler` | A tiny `curl` loop that calls `POST /api/cron` with `CRON_SECRET` every 5 minutes (issues survey requests, sends reminders and overdue notices, enforces retention). |

Put a TLS-terminating reverse proxy (nginx, Caddy, Traefik, a cloud load balancer) in front of port 3000 and set `APP_URL` to the public `https://` address. Session cookies are marked `Secure` in production, so sign-in needs HTTPS (or `localhost`).

To use a managed database instead of the bundled one, remove the `db` service and set `DATABASE_URL` for `app` directly.

## First-run setup

A fresh installation has no organizations. Open **`/setup`** and create the first organization and its owner account; the sign-in page also links there while the database is empty. As soon as any organization exists `/setup` returns 404, so it cannot be used to take over an installation later.

For a single-company (single-tenant) install keep `ALLOW_PUBLIC_SIGNUP=0` (the compose default): `/signup` is then disabled and the landing page hides its sign-up buttons. Further users are invited by the owner, imported from CSV, provisioned via SCIM, or created on first SSO sign-in.

Set `DEMO_MODE=1` only for evaluation: it creates a sample organization `acme` with two years of data and shows the demo passwords on the sign-in page.

## Environment variables

Required variables are in **bold**.

| Variable | Default | Purpose |
|---|---|---|
| **`DATABASE_URL`** | – | PostgreSQL connection string, e.g. `postgres://assay:secret@db:5432/assay?connection_limit=10`. Add `&schema=<name>` to keep Assay's tables in their own schema (migrations honour it). Behind PgBouncer in transaction mode add `pgbouncer=true`. |
| **`APP_URL`** | `http://localhost:3000` | Public base URL. Used in email links, survey links, the SSO redirect URI (`$APP_URL/api/auth/sso/callback`), OAuth callbacks and the SCIM base URL shown in settings. No trailing slash. |
| **`CRON_SECRET`** | – | Shared secret for `POST /api/cron` (`Authorization: Bearer …`). Long and random. |
| **`CONNECTOR_SECRET_KEY`** | – (required in production) | Key for AES-256-GCM encryption of connected-system credentials (API keys, OAuth tokens). Any long random string. **Back it up separately from the database**; if it is lost or changed, stored connector credentials cannot be decrypted and must be re-entered. |
| `ANTHROPIC_API_KEY` | unset | Enables AI extraction, verification and questionnaire import with Claude. Without it a heuristic reader extracts from text-layer documents only. |
| `SMTP_URL` | unset | Send email through SMTP, e.g. `smtp://user:pass@smtp.example.com:587` (`smtps://` for implicit TLS). |
| `RESEND_API_KEY` | unset | Send email through the Resend HTTP API instead of SMTP (takes precedence over `SMTP_URL`). With neither set, emails are only recorded in the in-app **Outbox**. |
| `EMAIL_FROM` | `Assay <onboarding@resend.dev>` | Sender address. Must be allowed by your mail provider (SPF/DKIM). |
| `EMAIL_REDIRECT_TO` | unset | Testing only: deliver every email to this one inbox (the real recipient is kept in the subject). Leave unset in production. |
| `STORAGE_DRIVER` | unset (local disk) | Leave unset for self-hosting: evidence files are written under `UPLOAD_DIR`. (`blobs` is Netlify Blobs and only works on Netlify.) |
| `UPLOAD_DIR` | `./uploads` (`/data/uploads` in the image) | Directory for evidence files. Must be persistent and shared by all app replicas (a volume, NFS/EFS/Filestore, or similar). |
| `DEMO_MODE` | `0` | `1` creates and advertises the `acme` demo organization. Evaluation only. |
| `ALLOW_PRIVATE_CONNECTORS` | `0` | `1` lets connectors call private / internal network addresses and plain `http://`. Off by default as an SSRF guard; enable only if your connected systems are on your private network and you trust every admin who can create connectors. |
| `ALLOW_PUBLIC_SIGNUP` | `1` (compose sets `0`) | `0` disables self-service organization sign-up (`/signup` and its action) and hides the sign-up buttons. First-run `/setup` still works on an empty database. |
| `APP_NAME` | `Assay` | Product name shown on the landing, sign-in, sign-up and setup pages. Per-organization branding is configured in the app. |
| `PORT` / `HOSTNAME` | `3000` / `0.0.0.0` (image) | Listening address of the server. |
| `MIGRATE_ON_START` | `1` (image) | Run `scripts/migrate.mjs` before the server starts. Set `0` if you run migrations as a separate deployment step. |

## Running without Docker

```bash
npm ci                                  # also runs prisma generate
BUILD_STANDALONE=1 npm run build        # produces .next/standalone
npm run db:migrate                      # apply database migrations
cp -r .next/static .next/standalone/.next/static
cp -r public .next/standalone/public
cd .next/standalone && NODE_ENV=production PORT=3000 node server.js
```

Or skip standalone output and use `npm run build && npm start` from the source directory. Install `poppler-utils` and `ffmpeg` on the host so PDF text extraction and video keyframes work. Run the scheduler with `npm run worker` (long-running) or any cron calling `/api/cron`.

On Kubernetes, run the image as a Deployment (replicas share `UPLOAD_DIR` through a ReadWriteMany volume), run `node scripts/migrate.mjs` as a pre-deploy Job with `MIGRATE_ON_START=0`, and use a CronJob (`*/5 * * * *`) for `/api/cron`.

## Database and migrations

Schema changes ship as plain SQL files in `prisma/sql/` (`0001_init.sql`, `0002_…`). `npm run db:migrate` (`node scripts/migrate.mjs`) applies the ones that have not run yet, in filename order, each inside a transaction, and records them with a checksum in the `_assay_migrations` table.

- Re-running is safe: applied files are skipped.
- If an already-applied file has been modified, the runner refuses to continue.
- `npm run db:migrate -- --status` lists pending files without changing anything.
- If `DATABASE_URL` contains `?schema=assay`, the tables and the tracking table are created in that schema.
- **Existing database** (created earlier with `npm run db:push` or by applying the SQL by hand): run `npm run db:migrate -- --baseline` once to record the current files as applied, then use `db:migrate` normally. The runner detects this situation and tells you.
- Don't mix `prisma db push` with `db:migrate` on a production database — `db push` does not know about `_assay_migrations` and may try to drop it.

## Scheduler

Survey requests, reminders, overdue notices and retention all run from `runScheduler()`. Call it every 5–15 minutes, either with the bundled `scheduler` service, a cron/CronJob:

```bash
curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://assay.example.com/api/cron
```

or `npm run worker` in a long-running process. The scheduler is idempotent, so overlapping runs are harmless.

## Single sign-on (OIDC) and SCIM

Configured per organization by an owner/admin under **Settings**.

**OIDC SSO** (Okta, Microsoft Entra ID, Google Workspace, Auth0, Keycloak, …):

1. In your IdP create a *Web* OIDC application with redirect URI `https://<APP_URL>/api/auth/sso/callback` and scopes `openid email profile`.
2. In Assay → Settings → Single sign-on enter the issuer URL (e.g. `https://login.microsoftonline.com/<tenant>/v2.0`, `https://<org>.okta.com`), client ID and client secret, the email domains that belong to you (for home-realm discovery from the sign-in page), and the role given to new users on first sign-in.
3. Optionally tick **Require SSO for staff**. Owners keep password sign-in as a break-glass account.

The app must be able to reach the issuer's discovery document (`/.well-known/openid-configuration`) over HTTPS.

**SCIM 2.0** user provisioning: create a token under Settings → SCIM provisioning (shown once), then configure your IdP with base URL `https://<APP_URL>/api/scim/v2` and that bearer token. Users are created, updated and deactivated automatically; send a role in `roles[0].value` (`ADMIN`, `MANAGER`, `REVIEWER`, `VIEWER`) or the SSO default role is used.

## Backups and restore

Back up three things, together:

1. **The database** — everything except the evidence files.
   ```bash
   docker compose exec -T db pg_dump -U assay -d assay -Fc > assay-$(date +%F).dump
   # restore into an empty database:
   docker compose exec -T db pg_restore -U assay -d assay --clean --if-exists < assay-2026-11-24.dump
   ```
   With managed Postgres, enable automated snapshots and point-in-time recovery.
2. **The uploads volume** (`UPLOAD_DIR`) — the evidence files referenced by the database.
   ```bash
   docker run --rm -v assay_uploads:/data -v "$PWD":/backup alpine tar czf /backup/uploads-$(date +%F).tgz -C /data .
   ```
   Or snapshot the volume / sync it to object storage with versioning.
3. **Secrets** — `.env` (especially `CONNECTOR_SECRET_KEY` and `CRON_SECRET`) in your secret manager.

Take the database dump first and the uploads copy right after, so every file the database references is in the copy. Test a restore regularly. Keep backups at least as long as your organizations' data-retention setting (minimum 24 months).

## Production checklist

- [ ] HTTPS in front of the app; `APP_URL` is the public `https://` URL.
- [ ] Strong, unique `POSTGRES_PASSWORD`, `CRON_SECRET`, `CONNECTOR_SECRET_KEY`, stored in a secret manager.
- [ ] `ALLOW_PUBLIC_SIGNUP=0` unless you intentionally run a multi-tenant service; `DEMO_MODE=0`.
- [ ] `ALLOW_PRIVATE_CONNECTORS=0` unless you need internal connectors.
- [ ] Email configured (`SMTP_URL` or `RESEND_API_KEY`) and `EMAIL_FROM` passes SPF/DKIM; `EMAIL_REDIRECT_TO` unset.
- [ ] Scheduler running (check the `scheduler` logs or the Outbox for reminders).
- [ ] Database and uploads backed up and a restore tested.
- [ ] `/api/health` monitored.

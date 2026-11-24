# Upgrading a self-hosted Assay installation

Releases are delivered as a new copy of the source (a tagged archive or access to the release repository, depending on your licence). Each release lists its notable changes and any manual steps in its release notes. Read them before upgrading.

## Before you start

1. **Back up** the database and the uploads volume, as described in [INSTALL.md → Backups](INSTALL.md#backups-and-restore). Database migrations are forward-only; restoring the backup is how you roll back.
2. Check the release notes for new or changed environment variables and add them to your `.env`.
3. Plan a short maintenance window. Migrations run in a transaction per file and are usually quick, but large tables can take longer.

## Docker Compose

```bash
cd /path/to/assay

# 1. Get the new version (git, or unpack the release archive over the old source)
git fetch --tags && git checkout v1.2.0
#   keep your .env and docker-compose.override.yml if you have one

# 2. Rebuild the image and restart. The app applies pending migrations on start (MIGRATE_ON_START=1).
docker compose build app
docker compose up -d

# 3. Check
docker compose logs app | grep -E "applied|up to date|Migration failed"
curl -fsS http://localhost:3000/api/health
```

If you run migrations as a separate step (`MIGRATE_ON_START=0`), run them before starting the new version:

```bash
docker compose run --rm app node scripts/migrate.mjs --status   # what will run
docker compose run --rm app node scripts/migrate.mjs            # apply
docker compose up -d
```

## Without Docker

```bash
git checkout v1.2.0            # or unpack the new release
npm ci                         # installs dependencies and regenerates the Prisma client
npm run db:migrate             # applies new prisma/sql/*.sql files
BUILD_STANDALONE=1 npm run build
# copy .next/static and public into .next/standalone as in INSTALL.md, then restart the service
```

## Kubernetes

Build and push the new image, run `node scripts/migrate.mjs` as a Job (or Helm pre-upgrade hook) with `MIGRATE_ON_START=0` on the Deployment, then roll the Deployment. Old and new pods can overlap briefly; releases keep migrations backward-compatible for one version where possible and say so in the notes when they cannot.

## How migrations behave

- Files in `prisma/sql/` are applied in filename order, each in its own transaction, and recorded with a checksum in `_assay_migrations`.
- Running `db:migrate` again does nothing when you are up to date.
- If a file that was already applied has changed on disk, the runner stops with an error. That means the source tree has been modified; restore the shipped file. Put your own schema changes (if your licence allows modifications) in separate, later-numbered files with a distinct prefix so they never collide with ours, e.g. `9000_local_reporting_view.sql`.
- An installation that was created with `prisma db push` instead of the migration runner needs a one-time `npm run db:migrate -- --baseline` first (on the version that matches its schema).

## Rolling back

Stop the app, restore the database and uploads from the backup taken before the upgrade, check out the previous version, rebuild and start it. Do not run an older version against a database that a newer version has migrated.

## Support and updates

Access to new versions and to support depends on your licence and any update/support subscription. See [LICENSE-COMMERCIAL.md](LICENSE-COMMERCIAL.md) and your order form.

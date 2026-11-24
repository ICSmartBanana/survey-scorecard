# syntax=docker/dockerfile:1.7
# Production image for self-hosted Assay.
#   docker build -t assay .
#   docker compose up -d        (see docker-compose.yml and docs/self-hosting/INSTALL.md)
# The hosted demo is built by Netlify from the same source; this file does not affect it.

ARG NODE_IMAGE=node:22-bookworm-slim

# ---- 1. dependencies (incl. dev deps needed to build; postinstall runs `prisma generate`) ----
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

# ---- 2. build (Next.js standalone output) ----
FROM deps AS builder
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 \
    BUILD_STANDALONE=1
RUN npm run build \
 && node scripts/complete-standalone.mjs

# ---- 3. runtime ----
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
# poppler-utils: pdftotext (PDF text layer) · ffmpeg: video keyframes · openssl: Prisma engine
RUN apt-get update \
 && apt-get install -y --no-install-recommends poppler-utils ffmpeg openssl ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    UPLOAD_DIR=/data/uploads \
    MIGRATE_ON_START=1

RUN groupadd --system --gid 1001 assay \
 && useradd --system --uid 1001 --gid assay --home-dir /app --shell /usr/sbin/nologin assay \
 && mkdir -p /data/uploads \
 && chown -R assay:assay /data

# Standalone server + traced node_modules (completed to whole packages by scripts/complete-standalone.mjs so the
# externalized readers in next.config.ts serverExternalPackages — unpdf, mammoth, exceljs — load fully),
# then the static assets standalone output does not copy itself.
COPY --from=builder --chown=assay:assay /app/.next/standalone ./
COPY --from=builder --chown=assay:assay /app/.next/static ./.next/static
COPY --from=builder --chown=assay:assay /app/public ./public
# Prisma: the full client and the generated client + query engine (tracing can miss the engine binary).
COPY --from=builder --chown=assay:assay /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder --chown=assay:assay /app/node_modules/.prisma ./node_modules/.prisma
# Migrations + runner (npm run db:migrate equivalent: node scripts/migrate.mjs)
COPY --from=builder --chown=assay:assay /app/prisma ./prisma
COPY --from=builder --chown=assay:assay /app/scripts/migrate.mjs /app/scripts/migrate-lib.mjs ./scripts/

USER assay
EXPOSE 3000
VOLUME ["/data/uploads"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--"]
# Applies pending prisma/sql migrations (set MIGRATE_ON_START=0 to run them yourself), then starts the server.
CMD ["sh", "-c", "if [ \"$MIGRATE_ON_START\" = \"1\" ]; then node scripts/migrate.mjs || exit 1; fi; exec node server.js"]

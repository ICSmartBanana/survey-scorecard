# Assay — vendor data collection, verification & rating

Assay lets an organization **define its own rating parameters**, **send recurring surveys** (monthly / quarterly / yearly) to many vendors, **collect evidence documents**, have **AI agents extract and verify data** from those documents, and **score vendors** on weighted, nested parameter groups — with two-plus years of auditable history.

It is generic by design: ESG / Scope 3 supplier data is the first use case, but the same engine runs supplier performance scorecards, third-party risk onboarding, site audits and portfolio-company KPI collection.

## What's in the box

| Area | What it does |
|---|---|
| **Multi-tenant orgs** | Separate organizations; every query is scoped by `orgId`. Internal roles: Owner, Admin, Manager, Reviewer, Viewer. Each vendor has its own users with roles: Vendor admin (fill + submit + manage team), Contributor (fill), Viewer. |
| **Sign-in** | Per-org password login, **OIDC SSO** (Okta, Entra ID, Google Workspace, Auth0, Keycloak…) with home-realm discovery by email domain, JIT provisioning, optional SSO enforcement (owners keep break-glass password). |
| **User provisioning** | **CSV bulk import** of the whole org (staff and vendor users in one file), plus a **SCIM 2.0** endpoint (`/api/scim/v2/Users`) so the IdP creates / updates / deactivates users automatically. |
| **Dynamic templates** | Visual builder + JSON editor. 14 input types: short/long text, number, email, URL, date, **date range**, dropdown, single choice, multiple choice, yes/no, rating, **file upload (PDF, DOCX, XLSX/CSV, images, video)**, computed. Conditional questions (`showIf`), option scores, calculated metrics. Published versions are immutable so history stays comparable. |
| **Questionnaire import** | Upload an existing Word / PDF / Excel / photo questionnaire; the import agent rebuilds it as an editable template. |
| **Formula engine** | Safe parser (no `eval`): arithmetic, logic, ternary, `if`, `min/max/sum/avg/count`, `score(q)`, `contains`, `days(range)`, `pct_change`, `prev.<key>` (last period), `period.days`. Dependency-ordered, cycle detection. |
| **Rating framework** | Parameters → raw value formula → 0–100 score (linear range, threshold bands, or custom formula). Groups nest to any depth with weights. Missing data is excluded and weights re-normalised; coverage is tracked. Grades A–E. |
| **Scheduling** | Campaigns send a template to selected vendors / vendor categories on a frequency. Each request covers the period that just ended. Due dates, reminders (e.g. 7/3/1 days before), overdue notices. Idempotent scheduler (`npm run worker` or `POST /api/cron`). |
| **AI agents** | Router → specialist readers (**PDF text layer, scanned-PDF OCR, image OCR, DOCX, spreadsheet, video keyframes, plain text**) → **extraction agent** (Claude structured outputs against the template's extraction schema: value + confidence + verbatim evidence + summary) → **verification agent** → **prefill**. |
| **Verification** | Expected document type, required fields, low confidence, document date inside the reporting period, account holder ≈ vendor name, custom consistency rules (formulas over extracted fields), change vs. last period above a threshold, exact-duplicate files across vendors/periods. Clean documents are auto-accepted; flagged ones go to the review queue. |
| **Human in the loop** | Review queue with flags, evidence viewer, accept/reject per document, reviewer corrections, request-changes loop, approve → score. |
| **History & audit** | Every answer change recorded with source (vendor / ai / reviewer) and actor. Org-wide audit log. Retention ≥ 24 months enforced (configurable upward), including evidence files. |
| **Connected systems** | Connect any number of **REST APIs** (API key, bearer, basic, OAuth 2 client-credentials, OAuth 2 sign-in-and-approve with PKCE), **MCP servers** and **AI agents** (A2A or plain HTTP). Questions marked *answered by our systems* are filled by the **data agent**: fixed mappings first (JSON paths, MCP tool calls, agent questions — no AI needed), then Claude with tools (REST calls, agent questions, MCP via Claude's MCP connector) for anything unmapped. Every value records its source; credentials are AES-GCM encrypted; private-network targets are blocked; read-only. Built-in demo QMS (REST+OAuth), VMS (MCP) and procurement agent (A2A). |
| **Data dictionary** | Canonical fields with units and synonyms. Document extraction matches labels by meaning ("Units consumed" = electricity kWh), converts units (MWh→kWh, m³→litres…), lists *discovered* facts beyond the schema with suggested fields, and fills matching empty questions. Reviewers map or promote discovered facts; mappings become synonyms. |
| **Survey features** | Matrix/Likert, ranking, slider, NPS, star rating, time, "Other (please specify)", randomized options, one-section-per-page with progress bar, piping (`{{question_key}}` in labels), custom thank-you, public anonymous link + QR code with response limit, close date and tracking variables (`?v_source=…`), results analytics (charts, NPS, matrix, ranking), CSV/Excel export, question library, template gallery. |
| **Notifications** | Invites, reminders, overdue, submitted (to reviewers), changes requested, approved, welcome. SMTP when `SMTP_URL` is set, otherwise recorded to the in-app Outbox. |

## Quick start (local)

```bash
npm install
cp .env.example .env          # set ANTHROPIC_API_KEY for AI extraction (otherwise heuristic demo mode)
npm run db:local              # terminal 1: local Postgres-compatible DB (keep running)
npm run db:push               # terminal 2: create tables
npm run seed                  # demo org "acme" with 2 years of history
npm run dev                   # http://localhost:3000/login?org=acme
```

## Self-hosting (Docker)

Assay can run in your own cloud from the source code: `docker compose up -d --build` starts Postgres, the app (with `pdftotext` and `ffmpeg` for the document readers) and a scheduler; open `/setup` to create the first organization. Schema changes are applied with `npm run db:migrate`. Set `ALLOW_PUBLIC_SIGNUP=0` for a single-tenant install.

- [Install guide](docs/self-hosting/INSTALL.md) — requirements, Docker Compose quick start, environment variables, SSO/SCIM, backups
- [Upgrading](docs/self-hosting/UPGRADE.md) — new versions and database migrations
- [Security notes](docs/self-hosting/SECURITY.md) — what's encrypted, SSRF guard, data residency, reporting issues
- [Commercial licence (template)](docs/self-hosting/LICENSE-COMMERCIAL.md) — draft for legal review, not for use as-is

## Deploying (Netlify + any Postgres)

- `netlify.toml` builds Next.js with `@netlify/plugin-nextjs`; a scheduled function calls `/api/cron` every 15 minutes and a background function seeds the demo.
- Environment variables on Netlify: `CONNECTOR_SECRET_KEY` (encrypts connector credentials — required), `DATABASE_URL` (Postgres; for Supabase use the **pooler** URL on port 6543 with `?pgbouncer=true&connection_limit=3&schema=assay`), `STORAGE_DRIVER=blobs`, `CRON_SECRET`, `APP_URL`, optional `DEMO_MODE=1`, `ANTHROPIC_API_KEY`, `SMTP_URL`.
- Schema: `npm run db:migrate` with `DATABASE_URL` pointing at the target database applies `prisma/sql/*.sql` in order and records them in `_assay_migrations` (it honours `?schema=assay`). For a database that already has the schema, run `npm run db:migrate -- --baseline` once first.
- Put the database in the same region as your functions (Netlify defaults to us-east-2) — cross-region round trips make every page slow.
- `GET /api/health` reports database connectivity.

Demo logins (password `demo-password-123`): `owner@acme.test`, `reviewer@acme.test`, `buyer@acme.test` (manager), `cfo@acme.test` (viewer), vendor users `admin@northwind.test`, `data@bluepeak.test` (contributor). The seed prints two open vendor survey links. Upload any electricity bill PDF to see prefill.

Run the scheduler continuously with `npm run worker`, or call `POST /api/cron` with `Authorization: Bearer $CRON_SECRET` every 5–15 minutes.

Tests: `npm test` (formula engine, scoring, periods, verification, extraction heuristics, template/answer validation, questionnaire import, retention).

## Architecture

```
Next.js 15 (App Router, server actions)          Prisma (SQLite dev → Postgres prod)
├─ (auth)  login · signup · OIDC SSO              Organization ─┬─ User (internal | vendor, role)
├─ (app)   dashboard · vendors · people ·          ├─ Vendor ── User (vendor users)
│          templates/builder · framework ·         ├─ ParameterGroup (tree) ── Parameter
│          campaigns · reviews · settings ·        ├─ Template ── TemplateVersion (immutable)
│          outbox · audit                          ├─ Campaign ── CampaignVendor
├─ /portal vendor home (team mgmt by role)        ├─ Submission (period) ─┬─ Attachment (extraction, checks)
├─ /s/[token] vendor survey (upload-first)        │                       ├─ AnswerChange (history)
└─ /api    survey · files · cron · scim           │                       └─ ScoreResult
                                                  └─ AuditLog · EmailLog · SsoConfig · ScimToken
src/lib
├─ formula.ts        safe expression engine        ├─ scheduler.ts   issue · remind · overdue · retention
├─ scoring.ts        weighted nested scoring       ├─ agents/readers.ts      specialist readers
├─ periods.ts        monthly/quarterly/yearly      ├─ agents/extractor.ts    Claude structured extraction
├─ validate-template.ts                            ├─ agents/verify.ts       verification checks
├─ rbac.ts · auth.ts · sso.ts · scim.ts            ├─ agents/pipeline.ts     orchestration + prefill
└─ starter.ts        starter ESG framework         └─ agents/template-import.ts
```

AI model: `claude-opus-5-5` with structured outputs (`output_config.format` JSON schema generated from each template's extraction schema) and server-side refusal fallback enabled. Scanned PDFs and images go to the model as native document/image blocks; videos are sampled into keyframes with ffmpeg (audio transcription is on the roadmap). Without an API key, a label-proximity heuristic keeps the demo working for text-layer documents.

System packages used by readers: `poppler-utils` (pdftotext) and `ffmpeg`.

## Verification: what's automated and what isn't

Proving a document is *authentic* is a different problem from extracting it. Assay takes a tiered approach and keeps a human in the loop:

1. **Built** — consistency checks that catch most real-world problems cheaply: wrong period, wrong company, duplicates, impossible values, unusual jumps, low-confidence reads, wrong document type. Clean documents can be auto-accepted.
2. **Next** — document forensics: PDF metadata and incremental-save history, font/layout inconsistencies, image error-level analysis and EXIF, near-duplicate detection (perceptual hash / text similarity, not only exact hashes).
3. **Later** — source verification: utility data APIs, e-invoice / GST IRN lookups, certificate registries (e.g. IAF CertSearch), QR codes on bills, and an auditor/assurance role for third-party sign-off.

## Production notes / roadmap

- Switch `datasource` to PostgreSQL; move `storage.ts` to S3/GCS (same three functions); run the worker or a cron.
- Process attachments on a job queue (currently `after()` in the request) for large volumes; batch API for back-fills.
- SAML (via an SSO broker), per-org "require vendor login" policy, partner/consultant console across client orgs, VSME / BRSR / CBAM template library, emission-factor library, PDF/Excel score reports, webhooks & ERP connectors.

See [`docs/market-analysis.md`](docs/market-analysis.md) and [`docs/go-to-market.md`](docs/go-to-market.md).

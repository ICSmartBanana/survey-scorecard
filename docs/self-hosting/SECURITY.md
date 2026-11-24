# Security notes for self-hosted Assay

This describes how Assay protects data and what is left to you as the operator. It reflects the current source; check it against the version you run.

## Responsibilities

When you self-host, you operate the infrastructure: network exposure, TLS, operating system and container patching, database and volume encryption, backups, access to the host and to secrets, monitoring and incident response. The application provides the controls below.

## Authentication and sessions

- **Passwords** are hashed with bcrypt. Minimum length 10 characters.
- **Sessions** use a random token in an `HttpOnly`, `SameSite=Lax` cookie (marked `Secure` when `NODE_ENV=production`). Only a SHA-256 hash of the token is stored in the database, so a database leak does not expose live sessions.
- **OIDC single sign-on** (authorization code flow with PKCE and state, via `openid-client`); optional enforcement for staff, with owners keeping password sign-in as a break-glass account.
- **SCIM tokens** are shown once and stored only as SHA-256 hashes.
- **Public sign-up** can be disabled with `ALLOW_PUBLIC_SIGNUP=0`. The first-run `/setup` page only works while the database contains no organizations.
- **Authorization**: every query is scoped to the user's organization; roles (Owner, Admin, Manager, Reviewer, Viewer, and vendor roles) are checked server-side on each action.

## What is encrypted

| Data | Protection |
|---|---|
| Connected-system credentials (API keys, bearer tokens, basic-auth passwords, OAuth client secrets, access/refresh tokens) | AES-256-GCM in the application, key derived from `CONNECTOR_SECRET_KEY`. Shown masked in the UI. |
| User passwords | bcrypt hash |
| Session tokens, SCIM tokens | SHA-256 hash |
| SSO client secret (per organization) | Stored in the database **unencrypted**; protect it with database encryption at rest and access controls. |
| Webhook signing secrets | Stored in the database (needed to sign deliveries); shown once in the UI. |
| Survey answers, extracted data, audit log, emails in the Outbox | Stored in the database **unencrypted at the application level** |
| Evidence files (uploads) | Stored as files under `UPLOAD_DIR` **unencrypted at the application level** |

Turn on encryption at rest for the database (managed Postgres does this by default; otherwise use encrypted disks) and for the uploads volume. Use TLS between the app and the database when they are on different hosts (`sslmode=require` in `DATABASE_URL`).

`CONNECTOR_SECRET_KEY` should be a long random value kept in a secret manager, separate from database backups. Rotating it currently requires re-entering connector credentials.

## Outbound requests and SSRF protection

Organizations can connect REST APIs, MCP servers and AI agents. To stop these connectors from being used to reach internal services:

- Only `https://` URLs are allowed, and credentials may not be embedded in the URL.
- The host name is resolved and the request is refused if **any** resolved address is private or internal: loopback, RFC 1918 (10/8, 172.16/12, 192.168/16), link-local (169.254/16, including cloud metadata endpoints), carrier-grade NAT (100.64/10), multicast/reserved, and IPv6 loopback, unique-local (fc00::/7) and link-local (fe80::/10).
- Connectors are read-only by design (data is pulled to answer survey questions).

`ALLOW_PRIVATE_CONNECTORS=1` disables the private-address check and allows plain `http://`. Only set it if your connected systems live on your private network, and then restrict who can create connectors (Owner/Admin) and consider an egress proxy or network policy that limits what the app container can reach.

Other outbound traffic: `api.anthropic.com` (when `ANTHROPIC_API_KEY` is set), your SMTP server or `api.resend.com`, your OIDC issuer, and webhook URLs configured by organization admins. If you need strict egress control, allow only these.

## Data residency and AI processing

- All application data and evidence files stay in the database and storage you run, in the region you choose.
- When `ANTHROPIC_API_KEY` is set, document text, page images and video keyframes are sent to the Anthropic API for extraction, verification and questionnaire import. Review Anthropic's commercial terms and data-retention policy for your use, and whether the API region meets your residency requirements. Without a key, extraction runs locally with a heuristic reader (text-layer documents only) and nothing is sent.
- Questions answered from connected systems may send the question and retrieved data to the AI model when no fixed mapping is configured.
- Email content goes to the mail provider you configure.
- Retention: each organization keeps at least 24 months of submissions and evidence (configurable upward); the scheduler purges data older than the organization's retention setting, including files. Backups follow your own retention policy.

## Hardening checklist

- Run behind HTTPS; don't expose the database or port 3000 directly to the internet.
- The container runs as an unprivileged user (uid 1001); keep it that way and mount only the uploads volume as writable.
- Keep `DEMO_MODE=0` and `EMAIL_REDIRECT_TO` unset in production.
- Use long random values for `CRON_SECRET`, `CONNECTOR_SECRET_KEY` and database passwords.
- Apply OS/base-image updates by rebuilding the image regularly; apply Assay updates per [UPGRADE.md](UPGRADE.md).
- Review the in-app audit log and restrict Owner/Admin roles.

## Reporting a vulnerability

Please report suspected vulnerabilities privately to the security contact named in your licence or order form (if none is named, to your Assay support contact), not in public issue trackers. Include the affected version, steps to reproduce and impact. We aim to acknowledge reports within 3 business days and to provide a fix or mitigation for confirmed high-severity issues as quickly as possible; customers with an active update subscription receive security releases.

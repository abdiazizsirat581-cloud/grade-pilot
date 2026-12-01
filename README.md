# GradePilot

GradePilot is a Cloudflare Workers, Hono, D1 and vanilla JavaScript academic grade estimate application.

## Features

- Pending/approved/disabled/rejected account workflow
- Secure PBKDF2 passwords and HttpOnly 12-hour sessions
- Student semesters, units and CAT/examination assessment records
- CAT Mode A (15 + 15) and CAT Mode B (normalized 30)
- Configurable grading and optional degree classification rules
- Administrator user management, bulk actions and audit logs
- Printable/private academic statement with browser PDF export
- Ownership checks and role middleware on all student/admin APIs

## Local setup

Requirements: Node.js 20+ and npm.

```powers
npm install
npm run db:migrate:local
```

Provision the first local administrator (use a strong password of at least 12 characters):

```powers
$env:ADMIN_FULL_NAME="Local Administrator"
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="ReplaceThisWithAStrongPassword"
npm run admin:provision
```

Start the application:

```powers
npm run dev
```

Open `http://localhost:8787`.
The development command explicitly sets `APP_ENV=local` so the session cookie works over local HTTP. Production uses secure cookies over HTTPS.

The local migration uses `.wrangler/state/v3/d1`, separate from production. Never run the local migration against production.

## Tests and build

```powers
npm test
npm run build
```

## Cloudflare D1 setup

1. Authenticate: `npx wrangler login`
2. Create the database: `npx wrangler d1 create gradepilot-db`
3. Copy the returned database ID into `wrangler.jsonc` in place of `REPLACE_WITH_D1_DATABASE_ID`.
4. Apply migrations: `npm run db:migrate:prod`
5. Provision the production administrator only after step 4 succeeds. `ADMIN_PRODUCTION=1` makes the script target the remote database; without it, provisioning explicitly targets the local D1 database:

```powers
$env:ADMIN_FULL_NAME="Administrator Name"
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="StrongProductionPassword"
$env:ADMIN_PRODUCTION="1"
npm run admin:provision
```

The provisioning script passes SQL through a short-lived temporary file to avoid command-line quoting issues, then removes the file. Duplicate email errors are returned rather than silently ignored.

Set `APP_ENV=production` in the Wrangler deploy environment by updating `vars`, or by a deployment environment configuration.

## Deployment

```powers
npm run build
npx wrangler deploy
```

For GitHub Actions/CI, use a Cloudflare API token and account ID, run migrations against the intended named D1 database, then run `npm run deploy`. Do not commit API tokens or database credentials.

## Project structure

- `src/worker.ts` - Hono API and authorization
- `src/grade.ts` - Grade calculation engine
- `src/styles.css` - Tailwind source
- `public/index.html` - Application shell
- `public/assets/app.js` - Vanilla JavaScript interface
- `migrations/` - D1 migrations
- `scripts/provision-admin.mjs` - Secure first-administrator provisioning
- `tests/grade.test.ts` - Calculation tests

## Database schema

`users`, `sessions`, `semesters`, `units`, `assessments`, `grading_rules`, `degree_classification_rules`, and `audit_logs`, with foreign keys and indexes. Semesters cascade to units and assessments; sessions and academic records cascade from their owners.

## Security configuration

Passwords use 120,000-round PBKDF2-SHA256 with random salts. Sessions are random UUIDs stored in D1 and sent using HttpOnly, SameSite=Lax cookies. Cross-origin state-changing requests with an Origin header are rejected when the origin host differs. Public registration cannot assign administrative roles. Administrator account deletion/disable paths protect the final administrator.

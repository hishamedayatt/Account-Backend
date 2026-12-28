# Washnah Backend

This standalone Next.js service owns the Washnah portal's APIs, authentication, permissions, and PostgreSQL connection.

## Run locally

Use Node.js 22.12 or newer on the 22.x line, or Node.js 24 or later. Set `DATABASE_URL` and `SESSION_SECRET` in a private `.env` using `.env.example` for the variable names.

```powershell
npm.cmd ci
npm.cmd run db:generate
npm.cmd run dev
```

The backend runs on port 3001 in development. Check `http://localhost:3001/api/health`.

## Password changes

Apply migration `0007_password_sessions` with `npm run db:deploy` on the intended database before starting this release. Deploy the matching portal with the backend. Existing accounts keep their current password-change flags.

New accounts, including administrators, start with a temporary password. An administrator can issue a new temporary password to another user in User Management. Until the user changes it, the session can access the password form and sign out, and the API blocks module access. Changing or resetting a password invalidates earlier sessions. A successful self-service change issues a new session for the current browser.

## Cloudflare Workers automatic configuration

This repository uses the package name `account-backend` to match the existing Cloudflare Worker. When Wrangler generates the OpenNext configuration, it uses the package name for the `WORKER_SELF_REFERENCE` service. Keep both names aligned to avoid Cloudflare error 10143. If your build uses a separate Wrangler configuration, set both `name` and the self-reference service to `account-backend` there too.

Review the configuration diff before uploading. Generated settings can enable the workers.dev URL, preview URLs and logs even if they were disabled in the dashboard.

## Deploy on Render

Create a Web Service from the backend repository. Create or select PostgreSQL in the same region. Use the database's Internal Database URL.

| Setting | Value |
| --- | --- |
| Root Directory | Repository root |
| Build Command | `npm ci && npm run build` |
| Pre-Deploy Command | `npm run db:deploy` |
| Start Command | `npm start -- --hostname 0.0.0.0` |
| Health Check Path | `/api/health` |
| `NODE_VERSION` | `24.22.1` |
| `DATABASE_URL` | Render PostgreSQL Internal Database URL |
| `SESSION_SECRET` | A private random value of at least 32 characters |

If the service has no Pre-Deploy Command field, use `npm run db:deploy && npm start -- --hostname 0.0.0.0` as its Start Command. After the backend reports a connected database, set the frontend's `BACKEND_URL` to the public HTTPS origin.

Run `npm run db:deploy` on a fresh database. If the existing schema was created with `db:push`, take a restorable backup and first run `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. If the matching tables exist and the diff exits zero, record the baseline with `npx prisma migrate resolve --applied 0001_baseline` before deploying migrations.

To provision an administrator in a new database, temporarily provide `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD` and run `npm run db:admin`. If you restore your existing database records, the existing users are included.

## Database credentials

Use a fresh PostgreSQL login role named `washnah_app` for the web service. Give it no elevated role memberships or ownership. From `psql` as the database owner, create the role with `CREATE ROLE washnah_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS` and set its password with `\password washnah_app`. Grant it `CONNECT` on the portal database if the database has restricted connections.

After running migrations, apply [runtime-grants.sql](prisma/runtime-grants.sql) as the owner. This grants access to the six application tables in the `public` schema. Add grants explicitly when a future migration introduces a table used by the app. Verify that the runtime role owns no application tables and has no schema `CREATE` or table `TRUNCATE` privilege.

Set the web service's `DATABASE_URL` to the runtime role's URL. On the host or release job that runs `npm run db:deploy`, set `MIGRATION_DATABASE_URL` to the migration owner's URL for the same database. Prisma CLI falls back to `DATABASE_URL` when the migration variable is unset. Keep the migration credential in the release environment when available.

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

# User Service

NestJS (Fastify, ESM) service that will own user **profile** data for Libris.
Currently it contains the foundation (configuration, the database, a health endpoint) and **verify-only JWT authentication**: every route requires a valid Auth Service access token unless marked @Public(). There are no profile endpoints yet.

| | |
| --- | --- |
| Port | `3002` (`PORT`) |
| Database | `user_db` (PostgreSQL, same container as `auth_db`, separate database) |
| ORM | Prisma 7 with the `@prisma/adapter-pg` driver adapter |
| Endpoint | `GET /health` (public; every other route requires a Bearer access token) |

## What it owns

- The `user_profiles` table (`UserProfile`): `id`, `displayName`, `bio`, `avatarUrl`, `createdAt`, `updatedAt`.
- `UserProfile.id` **is the user's ID in the Auth Service**. It is supplied by the caller and has no default, and there is no foreign key because the two services use different databases.

## What it does not own

- Credentials, passwords or password hashes, email addresses used for login, access tokens and refresh tokens: all of these stay in the Auth Service (`auth_db`).
- Signing or issuing tokens. The Auth Service is the only service that can sign access tokens; this service only verifies them, locally, with a public key. It never calls the Auth Service and never touches uth_db.
- Routing. It is not exposed through the API Gateway yet.
- It has no message broker, Redis or event consumers.

## Environment

Variables are read from real environment variables first, then `apps/user-service/.env`, then the repository root `.env`. The same files are used by NestJS and by the Prisma CLI (`prisma.config.ts`).

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `USER_DATABASE_URL` | yes | | `postgresql://USER:PASSWORD@HOST:PORT/user_db?schema=public`. Validated at startup; never logged. |
| `JWT_ACCESS_PUBLIC_KEY` | yes | | EC P-256 (`prime256v1`) **public** key, SPKI PEM. Escaped `\n` newlines are supported for single-line `.env` values. Validated at startup; private keys are rejected; error messages never include key material. |
| `JWT_ISSUER` | no | `libris-auth` | Required `iss` claim. Must match the Auth Service. |
| `JWT_AUDIENCE` | no | `libris-api` | Required `aud` claim. Must match the Auth Service. |
| `PORT` | no | `3002` | |
| `NODE_ENV` | no | `development` | `development`, `test` or `production` |

Copy `.env.example` to `.env` (in this directory, or put `USER_DATABASE_URL` in the root `.env` next to `AUTH_DATABASE_URL`) and use the same user and password as the root `POSTGRES_*` values. Never commit real credentials.

## Authentication

The service verifies the ES256 access tokens issued by the Auth Service. There is no private-key setting and no signing code here.

- **Guard**: AccessTokenGuard is registered globally (APP_GUARD in AuthModule), so all routes are protected by default. Opt a route or controller out with @Public() (currently only GET /health).
- **Token source**: only the Authorization header, strictly Bearer <token> (case-insensitive scheme, exactly one space, no whitespace in the token). Query parameters, bodies, cookies and identity headers such as x-user-id are never trusted.
- **Verification** (AccessTokenVerifier): signature with the configured public key, algorithm pinned to ES256 (so 
one and HS256 are rejected), iss, ud, a required exp, and a sub that is a UUID.
- **Failure**: always 401 with Invalid or missing access token; the reason is never revealed and tokens/claims are never logged.
- **Identity**: after successful verification the guard sets equest.user = { id: sub }. Read it in a controller with @CurrentUser() user: AuthenticatedUser (user.id is a readonly UUID).

### Configuring the public key

Derive the public key from the Auth Service's private key (the private key is read but never printed), and put the output in JWT_ACCESS_PUBLIC_KEY:

```bash
node --env-file=apps/auth-service/.env -e "const { createPublicKey } = require('node:crypto'); const pem = process.env.JWT_ACCESS_PRIVATE_KEY.replace(/\\\\n/g, '\n'); console.log(createPublicKey(pem).export({ type: 'spki', format: 'pem' }).trim().replace(/\n/g, '\\\\n'));"
```

In production, set JWT_ACCESS_PUBLIC_KEY from your secret/config manager. Rotating the Auth Service key means updating this value too (there is no JWKS or key-id support yet).

## Database setup (once)

The PostgreSQL container (`libris-postgres`) only creates `auth_db` itself. Create `user_db` without touching existing data:

```bash
docker exec libris-postgres psql -U <POSTGRES_USER> -d postgres -c "CREATE DATABASE user_db"
```

(It fails harmlessly if the database already exists.)

## Prisma migrations

Run from `apps/user-service`:

```bash
pnpm run prisma:generate         # generate the client (also runs on pnpm install)
pnpm run prisma:validate         # validate the schema
pnpm run prisma:migrate:status   # compare migrations with user_db
pnpm run prisma:migrate:deploy   # apply pending migrations (non-destructive)
pnpm run prisma:migrate:dev      # create a new migration while developing
```

Do not use `prisma db push` or `prisma migrate reset` here. Migrations: `20261129153000_init_user_schema` creates `user_profiles` with length limits and a CHECK that a `displayName` is not blank.

## Run

```bash
pnpm run start:dev    # watch mode
pnpm run build && pnpm run start:prod

curl http://localhost:3002/health
# {"status":"ok","service":"user-service"}
```

`/health` is a liveness check only: it does not query the database and exposes no configuration.

## Tests

```bash
pnpm run lint
pnpm test            # unit tests (no database needed)
pnpm run test:e2e    # needs the running PostgreSQL container and the applied migration
```

The e2e tests create rows with random IDs and delete only those rows.

## Layout

- `src/config/`: environment file paths and Joi validation (including the public-key check).
- `src/auth/`: `AuthModule`, `AuthSettings`, `AccessTokenVerifier`, global `AccessTokenGuard`, `@Public()`, `@CurrentUser()` and `AuthenticatedUser`.
- `src/prisma/`: `PrismaModule` / `PrismaService` (single client, connects on init, disconnects on shutdown).
- `src/health/`: `HealthController`.
- `src/generated/prisma/`: generated client (gitignored).

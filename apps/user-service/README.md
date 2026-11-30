# User Service

NestJS (Fastify, ESM) service that will own user **profile** data for Libris.
Currently it contains the foundation (configuration, the database, a health endpoint), **verify-only JWT authentication** (every route requires a valid Auth Service access token unless marked @Public()) and the first business functionality: the authenticated user's profile (`GET`/`PATCH /profiles/me`).

| | |
| --- | --- |
| Port | `3002` (`PORT`) |
| Database | `user_db` (PostgreSQL, same container as `auth_db`, separate database) |
| ORM | Prisma 7 with the `@prisma/adapter-pg` driver adapter |
| Endpoints | `GET /health` (public), `GET /profiles/me` and `PATCH /profiles/me` (Bearer access token required) |

## What it owns

- The `user_profiles` table (`UserProfile`): `id`, `displayName`, `bio`, `avatarUrl`, `profileVersion` (starts at 0), `createdAt`, `updatedAt`.
- The `outbox_events` table (`OutboxEvent`): the Transactional Outbox. It has no relation to `user_profiles`. Nothing writes to or publishes from it yet.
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
| `OUTBOX_PUBLISHER_ENABLED` | no | `true` | `false` turns the outbox publisher off, and `RABBITMQ_URL` is then not required (the e2e tests do this). |
| `RABBITMQ_URL` | when the publisher is enabled | | `amqp://` or `amqps://` URL with a host. Validated at startup; never logged or echoed in errors. |
| `RABBITMQ_EXCHANGE` | no | `libris.events` | |
| `OUTBOX_POLL_INTERVAL_MS` | no | `1000` | 100 to 60000 |
| `OUTBOX_BATCH_SIZE` | no | `50` | 1 to 500 |
| `OUTBOX_LEASE_MS` | no | `30000` | 5000 to 600000 |
| `OUTBOX_MAX_RETRIES` | no | `10` | 1 to 100 |
| `OUTBOX_RETRY_BASE_DELAY_MS` | no | `1000` | 100 to 60000 |
| `OUTBOX_RETRY_MAX_DELAY_MS` | no | `60000` | 1000 to 3600000; must be at least `OUTBOX_RETRY_BASE_DELAY_MS` |
| `OUTBOX_CONNECT_TIMEOUT_MS` | no | `5000` | 1000 to 60000 |
| `OUTBOX_PUBLISH_TIMEOUT_MS` | no | `5000` | 500 to 60000; must be less than `OUTBOX_LEASE_MS` (when unset it is lowered to `OUTBOX_LEASE_MS - 1` for a lease of 5000) |
| `OUTBOX_RECONNECT_BASE_DELAY_MS` | no | `1000` | 100 to 60000 |
| `OUTBOX_RECONNECT_MAX_DELAY_MS` | no | `30000` | 1000 to 300000; must be at least `OUTBOX_RECONNECT_BASE_DELAY_MS` (when unset it is raised to the base if that is higher) |
| `OUTBOX_SHUTDOWN_TIMEOUT_MS` | no | `10000` | 1000 to 60000 |
| `RABBITMQ_HEARTBEAT_SEC` | no | `30` | 5 to 300 |

The `OUTBOX_*` and `RABBITMQ_*` settings are validated now. The RabbitMQ transport (see [RabbitMQ outbox transport](#rabbitmq-outbox-transport)) reads them, but nothing starts publishing yet: the publisher arrives in a later task.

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

## Profile API

Both endpoints act on the **authenticated user's own profile**. The profile ID is always the access token's `sub` (via `@CurrentUser()`): there is no ID in the path, query or body, and query parameters or headers such as `x-user-id` are ignored. Neither route is `@Public()`, so the global `AccessTokenGuard` protects them.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/profiles/me` | Return the profile, creating an empty one on first use |
| `PATCH` | `/profiles/me` | Partially update the profile (creating it if missing) |

**Authentication**: send `Authorization: Bearer <access token>` (an ES256 token issued by the Auth Service). A missing or invalid token returns the generic `401` `Invalid or missing access token`.

**Response** (both endpoints, status `200`, `Cache-Control: no-store`):

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string (UUID) | The user's ID |
| `displayName` | string or `null` | |
| `bio` | string or `null` | |
| `avatarUrl` | string or `null` | A URL only; there are no uploads |
| `createdAt` | ISO 8601 string | |
| `updatedAt` | ISO 8601 string | Maintained by Prisma |

### `GET /profiles/me`

The Auth Service does not create a profile when a user registers, so the first `GET` creates an empty one (`displayName`, `bio` and `avatarUrl` are `null`) using the token's user ID. This is a single Prisma `upsert` on the primary key (`INSERT ... ON CONFLICT`), so simultaneous first requests create exactly one row. Later requests return the stored profile without modifying it (`updatedAt` does not change).

```bash
curl http://localhost:3002/profiles/me -H "Authorization: Bearer $ACCESS_TOKEN"
```

```json
{
  "id": "0192f5a0-0000-7000-8000-000000000001",
  "displayName": null,
  "bio": null,
  "avatarUrl": null,
  "createdAt": "2026-11-29T18:30:00.000Z",
  "updatedAt": "2026-11-29T18:30:00.000Z"
}
```

### `PATCH /profiles/me`

```bash
curl -X PATCH http://localhost:3002/profiles/me \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"displayName":"Reader One","bio":"I like books.","avatarUrl":"https://cdn.example.com/avatars/1.png"}'
```

```json
{
  "id": "0192f5a0-0000-7000-8000-000000000001",
  "displayName": "Reader One",
  "bio": "I like books.",
  "avatarUrl": "https://cdn.example.com/avatars/1.png",
  "createdAt": "2026-11-29T18:30:00.000Z",
  "updatedAt": "2026-11-29T18:31:12.000Z"
}
```

Validation (Zod, via Nest's `StandardSchemaValidationPipe`, the same convention as the Auth Service; failures return `400 Bad Request` and never echo submitted values):

| Field | Rule |
| --- | --- |
| `displayName` | Optional string. Whitespace is trimmed; 1 to 100 characters after trimming. Never `null` or blank. |
| `bio` | Optional, nullable string, at most 500 characters. |
| `avatarUrl` | Optional, nullable string, at most 2048 characters. A non-null value must be a valid `http` or `https` URL without whitespace. |
| anything else | Rejected (`id`, `createdAt`, `updatedAt`, user or auth fields, ...). |

- The body must contain at least one field; `{}` is rejected.
- **Omitted fields are preserved**; only supplied fields are written.
- **`null` clears** `bio` and `avatarUrl` (`{"bio": null}`). `displayName` cannot be cleared.
- If the profile does not exist yet, `PATCH` creates it with the token's user ID and the supplied fields (one `upsert`, so it is also race-safe).
- Unexpected database failures return a generic `500`; error details are never returned or logged.

## RabbitMQ outbox transport

> **Status: the transport exists, but nothing publishes yet.** `OutboxTransportModule` is not imported by `AppModule`, nothing calls `connect()`, and no outbox row is read or updated. The polling publisher (which claims events, uses the transport and records the outcome) is a later task.

`RabbitMqOutboxTransport` (`src/outbox/rabbitmq-outbox-transport.ts`) implements the small `OutboxTransport` interface (`src/outbox/outbox-transport.ts`): `connect()`, `publish(event)`, `isConnected()` and `close()`. It is provided by `OutboxTransportModule` under the `OUTBOX_TRANSPORT` token. Construction has no side effects; it connects only when `connect()` is called. It never touches PostgreSQL or `OutboxRepository`.

**Connection.** It uses `amqplib` with `RABBITMQ_URL`, `RABBITMQ_HEARTBEAT_SEC` and `OUTBOX_CONNECT_TIMEOUT_MS`, opens one confirm channel and asserts the exchange `libris.events` (`RABBITMQ_EXCHANGE`) as `topic`, `durable: true`, `autoDelete: false`. `connect()` is idempotent and shares one attempt between callers. A failed connect rejects with `BROKER_CONNECTION_LOST` and never crashes the application. The transport has no reconnect timer: the publisher decides when to call `connect()` again, using `OUTBOX_RECONNECT_*`. The URL and credentials are never logged.

**Exchange and routing key.** Messages go to `libris.events` with the event type as the routing key, for example `UserProfileUpdated.v1`. The body is the JSON event payload.

**Message properties.**

| Property | Value |
| --- | --- |
| `persistent` (delivery mode 2) | `true` |
| `mandatory` | `false` |
| `contentType` / `contentEncoding` | `application/json` / `utf-8` |
| `messageId` | the outbox event ID (consumers can deduplicate on it) |
| `type` | the event type |
| `appId` | `user-service` |
| `timestamp` | when the event occurred (`created_at`), in Unix seconds |
| header `x-event-version` | the event version (number) |
| header `x-aggregate-type` | the aggregate type |
| header `x-aggregate-id` | the aggregate ID |

No profile data goes into properties or headers.

**Publisher confirms.** `publish(event)` resolves only after RabbitMQ confirms the message. That means the broker accepted it, not that a consumer processed it. Publishes run one at a time, in call order, and wait at most `OUTBOX_PUBLISH_TIMEOUT_MS` for the confirm. Failures reject with an `OutboxPublishError` that carries one allowlisted code and nothing else (no message text, URL, payload or stack):

| Code | Meaning |
| --- | --- |
| `PUBLISH_NACK` | the broker refused the message |
| `PUBLISH_TIMEOUT` | no confirm in time (the broker may still have accepted the message) |
| `BROKER_CHANNEL_CLOSED` | the channel closed |
| `BROKER_CONNECTION_LOST` | the connection was lost, refused, or never made |
| `BROKER_BLOCKED` | the broker is blocking publishers (memory or disk alarm) |
| `PUBLISH_FAILED` | the event could not be encoded or sent |

**Backpressure.** When `channel.publish()` returns `false` the write buffer is full. That is not a failure: the message is still awaited. The next publish waits for the channel's `drain` event, and gives up if the channel or connection closes or the publish timeout passes, so it cannot hang.

**At-least-once delivery.** A timeout does not mean the message was lost: the broker may have accepted it just before the confirm was due. The publisher retries failed events, so a consumer can receive the same event twice. Publishing is at-least-once, never exactly-once, and consumers must deduplicate on `messageId`.

**`mandatory: false` and unbound exchanges.** A topic exchange does not store messages. If no queue is bound to `libris.events` for a routing key, RabbitMQ discards the message, and still confirms it, because the broker did accept it. No consumer queues exist yet, so anything published now is dropped. Once durable queues are bound to the exchange they retain messages for their consumers.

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

Do not use `prisma db push` or `prisma migrate reset` here. Migrations: `20261129153000_init_user_schema` creates `user_profiles` with length limits and a CHECK that a `displayName` is not blank. `20261130153000_add_outbox_events` adds `user_profiles.profile_version` (`INTEGER NOT NULL DEFAULT 0`), the `outbox_event_status` enum and the `outbox_events` table, with CHECK constraints (`retry_count >= 0`, `event_version >= 1`, `published_at` set only when `status = 'PUBLISHED'`) and a partial index on `(next_retry_at, created_at, id)` for `PENDING` rows.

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
- `src/profiles/`: `ProfilesModule`, `ProfilesController`, `ProfilesService` and the Zod DTOs (`dto/`).
- `src/outbox/`: outbox writer, repository, retry policy, publisher settings and the RabbitMQ transport (`OutboxTransportModule`, not yet registered in `AppModule`).
- `src/health/`: `HealthController`.
- `src/generated/prisma/`: generated client (gitignored).

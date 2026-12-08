<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ pnpm install
```

## Database (Prisma ORM 7 + PostgreSQL)

The Auth Service stores its data in the `auth_db` PostgreSQL database through
[Prisma ORM 7](https://docs.prisma.io) and the `@prisma/adapter-pg` driver adapter.

- Schema: `prisma/schema.prisma` (models `User`, `RefreshSession`, password-reset challenges, and OAuth identity/state tables).
- CLI configuration: `prisma.config.ts`. Migrations: `prisma/migrations/`.
- Generated client: `src/generated/prisma` (git-ignored, created by `prisma generate`; also runs on `pnpm install`).
- Runtime: `PrismaModule` / `PrismaService` in `src/prisma/` (one shared client, connected on module init and disconnected on shutdown). Import `PrismaModule` in a feature module and inject `PrismaService`.
- Password-reset OTP + Google OAuth setup: [`docs/AUTH_PASSWORD_RESET_AND_GOOGLE_OAUTH.md`](./docs/AUTH_PASSWORD_RESET_AND_GOOGLE_OAUTH.md).
- Service-to-service authentication (service JWTs + internal admin directory): [`docs/S2S_AUTHENTICATION.md`](./docs/S2S_AUTHENTICATION.md).

### Local connection settings

1. Start PostgreSQL: `docker compose -f infrastructure/docker/docker-compose.yml up -d` (published on `127.0.0.1:${POSTGRES_PORT}`, `5435` locally).
2. In the root `.env` (copy it from `.env.example`), set `AUTH_DATABASE_URL`, e.g.
   `postgresql://<user>:<password>@localhost:5435/auth_db?schema=public`.
   Use the same user and password as `POSTGRES_USER` / `POSTGRES_PASSWORD`, and URL-encode special characters in the password.

NestJS and the Prisma CLI read the same files (`apps/auth-service/.env`, then the root `.env`; real environment variables win), so they always use the same `AUTH_DATABASE_URL`, whatever the working directory.

### Commands

Run from the repository root (or drop `--filter auth-service` inside `apps/auth-service`):

```bash
pnpm --filter auth-service prisma:generate        # generate the Prisma Client
pnpm --filter auth-service prisma:validate        # validate the schema
pnpm --filter auth-service prisma:migrate:dev     # create/apply migrations in development
pnpm --filter auth-service prisma:migrate:deploy  # apply pending migrations (CI/production)
```

To create a new migration without applying it, run
`pnpm --filter auth-service exec prisma migrate dev --create-only --name <name>`.
Never use `db push` or `migrate reset` against a database whose data you want to keep.

Notes: emails must be stored trimmed and lower-cased (a database CHECK constraint enforces this), and only hashes of passwords and refresh tokens may be stored.

## API

### `POST /auth/register`

Registers a new user and issues a session immediately (same shape as login). No follow-up login or `/auth/me` call is required.

Request body (JSON):

```json
{
  "email": "user@example.com",
  "password": "StrongPassword123!"
}
```

| Field      | Rules                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| `email`    | Required, valid email, max 254 characters. Trimmed and lower-cased before validation and storage.       |
| `password` | Required string, 12 to 128 characters. Used exactly as sent (never trimmed or modified).                |
| (others)   | Any unexpected property is rejected with `400`.                                                         |

Responses:

| Status | When                                                          |
| ------ | ------------------------------------------------------------- |
| `201`  | User created and signed in. Refresh token is set as an HttpOnly cookie. |
| `400`  | Validation failed (message list never echoes submitted values). |
| `409`  | An account with this (normalized) email already exists.       |
| `500`  | Unexpected failure; generic body, no internals.               |

`201 Created`:

```json
{
  "accessToken": "<jwt>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "user": { "id": "0192f5a0-7c4e-7b1a-9d3e-2f6a8c1b4e50", "role": "USER" }
}
```

`409 Conflict`:

```json
{
  "statusCode": 409,
  "error": "Conflict",
  "message": "An account with this email already exists"
}
```

`400 Bad Request`:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": ["password: Too small: expected string to have >=12 characters"]
}
```

Example:

```bash
curl -X POST http://localhost:3001/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"StrongPassword123!"}'
```

Implementation notes:

- Passwords are hashed with Argon2id (`argon2` package; 19 MiB memory, 2 iterations, 1 lane, random salt). Only the hash is stored (`users.password_hash`); it is never returned or logged.
- Request validation uses Zod through Nest's `StandardSchemaValidationPipe`, registered globally in `AppModule` (`src/auth/dto/register.dto.ts`).
- Concurrent registrations of the same email are resolved by the database unique index: the Prisma `P2002` error is mapped to `409`.

## Authentication (JWT access tokens + rotating refresh sessions)

| Token         | Format                              | Lifetime (default)                          | Where it lives                                                              |
| ------------- | ----------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------- |
| Access token  | Signed JWT (ES256 / EC P-256)       | 15 minutes (`JWT_ACCESS_TTL_SECONDS=900`)   | JSON response body; the client sends it as `Authorization: Bearer <token>`. |
| Refresh token | Opaque, 256-bit random (base64url)  | 7 days (`REFRESH_TOKEN_TTL_SECONDS=604800`) | `HttpOnly` cookie only. Never in a response body.                           |

Access-token claims are limited to `sub` (user ID), `jti` (unique ID), `iss` (issuer), `aud` (audience), `iat` and `exp`.
Only the SHA-256 hash of a refresh token is stored (`refresh_sessions.token_hash`); the raw value exists only in the cookie.
The existing `User` and `RefreshSession` models are used as they are; no migration is needed.

### Environment variables

Validated at startup; the service refuses to boot when a required one is missing or invalid (messages never echo private key material). See `.env.example`.

| Variable                    | Required | Default       | Description                                                                                                                          |
| --------------------------- | -------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `JWT_ACCESS_PRIVATE_KEY`    | yes      | -             | EC P-256 (`prime256v1`) private key in PEM format (escaped `\n` supported for single-line `.env` values). Placeholder values are rejected. |
| `JWT_ISSUER`                | no       | `libris-auth` | Issuer (`iss`) claim written on signed tokens and required on verification.                                                          |
| `JWT_AUDIENCE`              | no       | `libris-api`  | Audience (`aud`) claim written on signed tokens and required on verification.                                                        |
| `JWT_ACCESS_TTL_SECONDS`    | no       | `900`         | Access-token lifetime in seconds (1 to 3600).                                                                                        |
| `REFRESH_TOKEN_TTL_SECONDS` | no       | `604800`      | Refresh-session lifetime in seconds (60 to 90 days).                                                                                 |
| `REFRESH_COOKIE_PATH`       | no       | `/auth`       | Path the refresh cookie is restricted to. Change it if a gateway exposes the service under a prefix.                                 |

The verification public key is derived automatically at startup from `JWT_ACCESS_PRIVATE_KEY` via Node's `crypto.createPublicKey()` — no separate public-key variable is required in Auth Service.

Generate an EC P-256 private key formatted for `.env`:

```bash
node -e "const { generateKeyPairSync } = require('crypto'); const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1', privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }); console.log(privateKey.trim().replace(/\n/g, '\\\\n'));"
```

Keep `JWT_ACCESS_PRIVATE_KEY` secret: store it only in your git-ignored `.env` locally or in a secret manager in production, and never commit real keys to version control.

### Refresh cookie

Name `refresh_token`, set by login and refresh, cleared by logout and by a rejected refresh:

- `HttpOnly`: not readable from JavaScript.
- `Secure`: enabled when `NODE_ENV=production` (plain HTTP is allowed in development and tests).
- `SameSite=Strict`: never sent on cross-site requests, which is the CSRF defence for the cookie-authenticated endpoints.
- `Path=/auth` (`REFRESH_COOKIE_PATH`): a cookie path is a prefix match, so the browser also sends it to `/auth/login` and `/auth/register`, which ignore it. It is never sent to other routes.
- `Max-Age` / `Expires` equal the refresh-session lifetime. Clearing uses the same attributes so browsers match and delete it.

### `POST /auth/login`

Body (same email normalization as registration; the password is used exactly as sent):

```json
{ "email": "user@example.com", "password": "StrongPassword123!" }
```

| Status | When                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------- |
| `200`  | Authenticated. Sets the refresh cookie and returns the access token.                                  |
| `400`  | Malformed body (invalid email, missing/empty/over-long password, unknown property).                  |
| `401`  | Unknown email or wrong password: one generic body, so the response never reveals which was wrong.     |

```json
{
  "accessToken": "<jwt>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "user": { "id": "0192f5a0-7c4e-7b1a-9d3e-2f6a8c1b4e50", "role": "USER" }
}
```

An unknown email still performs an Argon2 verification (against a dummy hash) so response time does not reveal registered emails. The `user` field matches `GET /auth/me` so clients can skip that round-trip after login or refresh.

### `POST /auth/refresh`

No body. Reads the `refresh_token` cookie, then in one database transaction revokes that session and creates a new one (rotation). Returns a new access token and sets a new refresh cookie.

| Status | When                                                                                                                   |
| ------ | ---------------------------------------------------------------------------------------------------------------------- |
| `200`  | Rotated. Same body as login; new cookie set.                                                                           |
| `401`  | Cookie missing, malformed, unknown, expired, revoked or already used. The cookie is cleared. Body: `Invalid or expired refresh token`. |

Rotation is concurrency-safe: revocation is a conditional update (`WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > now()`), so when several requests present the same token exactly one succeeds and the others get `401`. A used token can never be redeemed again.

### `POST /auth/logout`

No body. Revokes the session of the `refresh_token` cookie and clears the cookie. Always returns `204 No Content`, including when the cookie is missing, malformed, unknown or already revoked (idempotent). Only that session is revoked; the user's other sessions stay valid.

### Examples

```bash
curl -i -c cookies.txt -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"StrongPassword123!"}'

curl -i -b cookies.txt -c cookies.txt -X POST http://localhost:3001/auth/refresh
curl -i -b cookies.txt -c cookies.txt -X POST http://localhost:3001/auth/logout
```

(Over plain HTTP, `curl` only stores the cookie because `Secure` is off outside production.)

### Code layout (`src/auth/`)

- `auth.controller.ts`: HTTP only (routes, status codes, cookie hand-off, `Cache-Control: no-store`).
- `auth.service.ts`: login, rotation and logout orchestration against Prisma.
- `access-token.service.ts`: JWT signing/verification through `@nestjs/jwt` (algorithm pinned to ES256, validating `iss` and `aud`).
- `refresh-token.service.ts`: random token generation and SHA-256 hashing.
- `refresh-cookie.service.ts`: the only place that builds, reads and clears the cookie.
- `auth-settings.ts`: typed view of the validated environment. `password.service.ts`: Argon2id hash/verify.
- `src/app.setup.ts` registers `@fastify/cookie`; it is shared by `main.ts` and the e2e tests.

### Security notes and limits

- There is no rate limiting or lockout yet; add `@nestjs/throttler` (or gateway limits) on `/auth/login` and `/auth/refresh` before exposing the service publicly.
- A reused (already rotated) token is rejected, but the user's other sessions are not revoked automatically (token-family revocation is a possible future hardening).
- Expired and revoked `refresh_sessions` rows are not deleted yet; a cleanup job can use the `expires_at` index.
- Access tokens are signed with an asymmetric ES256 private key owned solely by Auth Service; downstream services can verify tokens using only the derived public key without being able to sign.
- Access tokens are stateless and cannot be revoked before expiry; the short lifetime bounds exposure after logout.
- Running behind a TLS-terminating proxy: keep `NODE_ENV=production` so cookies are `Secure`.

## Compile and run the project

```bash
# development
$ pnpm run start

# watch mode
$ pnpm run start:dev

# production mode
$ pnpm run start:prod
```

## Run tests

```bash
# unit tests
$ pnpm run test

# e2e tests
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ pnpm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It installs `@nestjs/observe`, wires it into `AppModule` and `main.ts`, and writes the app key and secret into `.env`, which every `nest start` script (`start`, `start:dev`, `start:debug`) then loads. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand:

```bash
$ pnpm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/sdk) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

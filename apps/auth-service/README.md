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

- Schema: `prisma/schema.prisma` (models `User` and `RefreshSession`, tables `users` and `refresh_sessions`).
- CLI configuration: `prisma.config.ts`. Migrations: `prisma/migrations/`.
- Generated client: `src/generated/prisma` (git-ignored, created by `prisma generate`; also runs on `pnpm install`).
- Runtime: `PrismaModule` / `PrismaService` in `src/prisma/` (one shared client, connected on module init and disconnected on shutdown). Import `PrismaModule` in a feature module and inject `PrismaService`.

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

Registers a new user. Login, JWTs and refresh tokens are not implemented yet.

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
| `201`  | User created.                                                 |
| `400`  | Validation failed (message list never echoes submitted values). |
| `409`  | An account with this (normalized) email already exists.       |
| `500`  | Unexpected failure; generic body, no internals.               |

`201 Created`:

```json
{
  "id": "0192f5a0-7c4e-7b1a-9d3e-2f6a8c1b4e50",
  "email": "user@example.com",
  "createdAt": "2026-11-28T10:53:17.330Z"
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

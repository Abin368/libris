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

## Routes

The gateway is an HTTP proxy. It does **not** verify JWTs or implement any business logic; each route is declared explicitly and mapped to a fixed upstream path (no wildcard or client-supplied paths are forwarded).

| Gateway route | Upstream |
| --- | --- |
| `POST /api/auth/register`, `/login`, `/refresh`, `/logout` | auth-service `POST /auth/...` |
| `GET /api/auth/me` | auth-service `GET /auth/me` |
| `GET /api/users/me` | user-service `GET /profiles/me` |
| `PATCH /api/users/me` | user-service `PATCH /profiles/me` |
| `GET|POST /api/library`, `GET /api/library/counts`, `GET|DELETE /api/library/:id`, `PATCH /api/library/:id/status`, `PATCH /api/library/:id/progress` | reading-service `/library...` |
| `GET /api/books/*` (search, discovery, provider, import, `:id`) | book-catalog-service `/books/*` |

Everything else returns `404` without contacting an upstream.

### Reading service proxy

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `READING_SERVICE_URL` | yes | | `http` or `https` base URL of the reading-service, e.g. `http://localhost:3005`. |
| `READING_SERVICE_TIMEOUT_MS` | no | `5000` | Per-request upstream timeout, 100 to 60000. |
| `REVIEW_SERVICE_URL` | yes | | `http` or `https` base URL of the review-service, e.g. `http://localhost:3006`. |
| `REVIEW_SERVICE_TIMEOUT_MS` | no | `5000` | Per-request upstream timeout, 100 to 60000. |

Add both to `apps/api-gateway/.env` (see `.env.example`). The gateway forwards `Authorization` (not cookies or identity headers); the reading-service verifies the JWT itself.

### User service proxy

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `USER_SERVICE_URL` | yes | | `http` or `https` base URL of the user-service, e.g. `http://localhost:3002`. |
| `USER_SERVICE_TIMEOUT_MS` | no | `5000` | Per-request upstream timeout, 100 to 60000. |

Add both to `apps/api-gateway/.env` (see `.env.example`); `USER_SERVICE_URL` is required, so an existing `.env` must be updated before the gateway starts.

- **Authentication**: the gateway forwards the `Authorization` header and nothing more. The user-service verifies the ES256 access token **independently**; the gateway adds no identity header and trusts none.
- **Headers forwarded** to the user-service: `authorization`, `content-type`, `accept`, `accept-language`, `user-agent`. Everything else is dropped. In particular **cookies (including the refresh-token cookie) and client identity headers such as `x-user-id` or `x-forwarded-user` are never forwarded**, nor are hop-by-hop headers, `host` or `content-length`.
- **Request**: the raw `PATCH` body is forwarded byte for byte. The query string is not forwarded (the profile endpoints take none).
- **Response**: the upstream status, body and headers are returned unchanged, including errors such as `400` and `401` and `Cache-Control: no-store`. Only hop-by-hop and framing headers are removed. Redirects are not followed.
- **Failures**: upstream timeout returns `504 Gateway Timeout`; an unreachable upstream returns `502 Bad Gateway`. Both use generic messages; tokens, cookies, profile content and upstream addresses are never logged or returned.
- **Rate limiting**: none is applied to `/api/users/me` yet; the auth login, register and refresh limits do not affect it.

## Project setup

```bash
$ pnpm install
```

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

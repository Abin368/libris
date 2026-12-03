# Social Service

Follow graph, activity feed, and the **first** RabbitMQ domain-event consumer in Libris. NestJS + Fastify (ESM), Prisma 7, JWT verify-only (ES256), Vitest, oxlint.

Default HTTP port: **3007**. Database: `social_db` via `SOCIAL_DATABASE_URL`.

## HTTP API (authenticated except `/health`)

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Liveness (public) |
| `POST` | `/social/follow/:userId` | Follow a user (201 created, 200 if already following). 400 self-follow. 404 unknown profile. |
| `DELETE` | `/social/follow/:userId` | Unfollow (204, idempotent) |
| `GET` | `/social/followers/:userId` | Paginated followers (`limit` 1–50, default 20) |
| `GET` | `/social/following/:userId` | Paginated following |
| `GET` | `/social/follow/me` | Profiles of users you follow |
| `GET` | `/social/follow/me/counts` | `{ followers, following }` for the current user |
| `GET` | `/social/feed` | Newest-first feed: your activities + people you follow; soft-deleted items excluded |
| `GET` | `/social/users/:userId/activities` | Paginated activities for one user |

Feed and activity responses enrich **actor** `{ id, displayName, avatarUrl }` and **book** `{ id, title, authors, coverImageUrl }` or `null` if the catalog entry is missing.

## Visibility (MVP)

All profiles are treated as **public** for follow and feed purposes. There are no private accounts or follow-approval flows in this service.

## Upstream dependencies

- **User Service**: `GET /profiles/:userId`, `POST /profiles/batch` with body `{ ids: string[] }`. The caller's `Authorization` header is forwarded. Profiles are never created for arbitrary IDs; 404 means the user does not exist.
- **Book Catalog**: `GET /books/:id` for display fields. Batch enrichment uses bounded concurrency (chunks of 8); missing books become `null` on the feed, not a hard error.

## Domain events (consumer)

Exchange: `libris.events` (topic, durable). Queue: `social-service.activities`. DLQ: `social-service.activities.dlq` via exchange `libris.events.dlx`.

| Routing key | Effect |
|-------------|--------|
| `BookAddedToLibrary.v1` | Insert activity (idempotent on `eventId`) |
| `ReadingStarted.v1` | Insert activity |
| `ReadingProgressUpdated.v1` | Insert activity |
| `BookCompleted.v1` | Insert activity |
| `ReviewPublished.v1` | Upsert by `reviewId` (metadata refreshed on edit) |
| `ReviewUnpublished.v1` | Soft-delete (`deletedAt`) review activity |

**Idempotency**: prefer RabbitMQ `messageId`; else `payload.eventId` (unique on `activities.event_id`).

**Actor identity** always comes from the event payload (`userId`) produced by reading/review services — never from HTTP.

### Payload contract (outbox style)

See `src/events/activity-events.ts`. Expected fields:

```json
{
  "eventId": "uuid",
  "eventType": "ReadingStarted.v1",
  "eventVersion": 1,
  "occurredAt": "ISO-8601",
  "producer": "reading-service",
  "aggregateType": "LibraryEntry",
  "aggregateId": "uuid",
  "userId": "uuid",
  "bookId": "uuid",
  "libraryEntryId": "uuid",
  "status": "reading",
  "currentPage": 42,
  "totalPagesSnapshot": 300,
  "reviewId": "uuid",
  "rating": 4,
  "hasWrittenReview": true
}
```

Only whitelisted metadata fields are stored in `activities.metadata` (JSON).

## Environment

| Variable | Required | Default | Notes |
|----------|----------|---------|-------|
| `PORT` | no | `3007` | |
| `SOCIAL_DATABASE_URL` | yes | | PostgreSQL URL for `social_db` |
| `JWT_ACCESS_PUBLIC_KEY` | yes | | ES256 public PEM (verify only) |
| `JWT_ISSUER` | no | `libris-auth` | |
| `JWT_AUDIENCE` | no | `libris-api` | |
| `USER_SERVICE_URL` | yes | | |
| `USER_SERVICE_TIMEOUT_MS` | no | `5000` | |
| `BOOK_CATALOG_SERVICE_URL` | yes | | |
| `BOOK_CATALOG_TIMEOUT_MS` | no | `5000` | |
| `ACTIVITY_CONSUMER_ENABLED` | no | `false` | Set `true` to connect to RabbitMQ on boot |
| `RABBITMQ_URL` | if consumer enabled | | Never logged |
| `RABBITMQ_EXCHANGE` | no | `libris.events` | |
| `RABBITMQ_HEARTBEAT` | no | `60` | |
| `ACTIVITY_CONSUMER_QUEUE` | no | `social-service.activities` | |
| `ACTIVITY_CONSUMER_DLQ` | no | `social-service.activities.dlq` | |

## Development

```bash
pnpm install
pnpm --filter social-service prisma:validate
pnpm --filter social-service test
pnpm --filter social-service lint
pnpm --filter social-service build
```

Apply migrations separately when a database is available (`prisma migrate deploy`); this scaffold only ships SQL under `prisma/migrations/`.
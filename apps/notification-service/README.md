# Notification Service

In-app notifications for Libris. Owns `notification_db`, verifies JWTs locally, and consumes domain events from the shared `libris.events` RabbitMQ topic exchange.

Service-to-service auth clients (`ServiceAuthClient`, `AdminDirectoryClient`) talk to Auth Service on the internal network using client credentials. Auth Service issues and verifies short-lived service JWTs; Notification does not verify those tokens locally. `CoverIssueReported.v1` fans out `COVER_ISSUE_REPORTED` notifications to the administrator directory via S2S — see [`docs/COVER_ISSUE_REPORTED_S2S_PREREQUISITE.md`](./docs/COVER_ISSUE_REPORTED_S2S_PREREQUISITE.md) and Auth [`docs/S2S_AUTHENTICATION.md`](../auth-service/docs/S2S_AUTHENTICATION.md).

## Delivery guarantees

- **At-least-once** consumption from RabbitMQ with manual ack after successful processing.
- **Idempotent** writes via unique `delivery_key` (`{eventId}:{recipientId}`). Cover-report fan-out uses `{eventId}:{adminId}`.
- **Transient failures** are republished on a RabbitMQ **confirm channel** up to `NOTIFICATION_CONSUMER_MAX_RETRIES`, with `x-original-routing-key` preserving the event identity when `fields.routingKey` becomes the queue name. The original delivery is acknowledged only after a **positive publisher confirm**. Permanent/validation failures, exhausted retries, unknown/unresolvable event identities, and unconfirmed retry publishes (exception, negative confirm, or write-buffer backpressure) go to the DLQ via `nack(requeue=false)` — never immediate requeue — so republish failures cannot hot-loop.
- **Broker interruptions** trigger single-flight reconnect with bounded exponential backoff and jitter (`NOTIFICATION_CONSUMER_RECONNECT_*`). Connection/channel `error`/`close` listeners clear the session and recover exchange, queues, DLQ, bindings, prefetch, and the consumer. Duplicate active consumers are prevented.
- **Graceful shutdown** cancels the consumer, stops reconnects, waits up to `NOTIFICATION_CONSUMER_SHUTDOWN_TIMEOUT_MS` for in-flight handlers, then closes the channel/connection. Unacknowledged deliveries remain eligible for redelivery. Ack/nack through a closed channel is swallowed so handlers cannot raise unhandled rejections.
- **Follow graph** is projected locally from `UserFollowed.v1` / `UserUnfollowed.v1`. Activity fan-out uses the projection (not Social’s database). Relationship changes are eventually consistent; a short window can exist after unfollow until the unfollow event is applied.
- **Cover reports** (`CoverIssueReported.v1`) notify every current ADMIN from Auth’s internal directory. Accepted `issueType` values match Book Catalog: `MISSING`, `INCORRECT`, `WRONG_EDITION`, `OTHER`. Admin IDs are never taken from the event payload. An empty directory completes without notifications (no retry loop). Auth timeouts/5xx retry; S2S misconfiguration/401/403 are permanent.
- **Self-notifications** are never created.
- **Rating-only** `ReviewPublished.v1` events (`hasWrittenReview !== true`) do not create notifications.

## Local database (requires approval)

```bash
docker exec -it libris-postgres psql -U libris -d postgres -c "CREATE DATABASE notification_db;"
pnpm --filter notification-service prisma:migrate:deploy
```

Do not change `POSTGRES_DB` in Docker Compose.

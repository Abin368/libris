# Notification Service

In-app notifications for Libris. Owns `notification_db`, verifies JWTs locally, and consumes domain events from the shared `libris.events` RabbitMQ topic exchange.

## Delivery guarantees

- **At-least-once** consumption from RabbitMQ with manual ack after successful processing.
- **Idempotent** writes via unique `delivery_key` (`{eventId}:{recipientId}`).
- **Transient failures** are requeued up to `NOTIFICATION_CONSUMER_MAX_RETRIES`; permanent/validation failures and exhausted retries go to the DLQ.
- **Follow graph** is projected locally from `UserFollowed.v1` / `UserUnfollowed.v1`. Activity fan-out uses the projection (not Social’s database). Relationship changes are eventually consistent; a short window can exist after unfollow until the unfollow event is applied.
- **Self-notifications** are never created.
- **Rating-only** `ReviewPublished.v1` events (`hasWrittenReview !== true`) do not create notifications.

## Local database (requires approval)

```bash
docker exec -it libris-postgres psql -U libris -d postgres -c "CREATE DATABASE notification_db;"
pnpm --filter notification-service prisma:migrate:deploy
```

Do not change `POSTGRES_DB` in Docker Compose.

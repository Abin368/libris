# Profile provisioning DLQ recovery

Operational runbook for Auth `UserRegistered.v1` events that fail while the User Service profile provisioning consumer processes them.

**Do not enable the consumer or run backfills until M1 hardening is approved.** This document is for operators after those controls are intentionally turned on.

## Where failed events go

| Resource | Default name |
| --- | --- |
| Work queue | `user-service.profile-provisioning` (`PROFILE_PROVISIONING_QUEUE`) |
| Dead-letter exchange | `{RABBITMQ_EXCHANGE}.dlx` (default `libris.events.dlx`) |
| Dead-letter queue (DLQ) | `user-service.profile-provisioning.dlq` (`PROFILE_PROVISIONING_DLQ`) |

On final failure the consumer **nacks without requeue** (`nack(msg, false, false)`). RabbitMQ routes the message through the DLX to the DLQ using the work queue name as the dead-letter routing key.

Transient failures first attempt a **durable republish** to the work queue with:

- `x-retry-count` incremented
- `x-original-routing-key` set to `UserRegistered.v1` (so identity survives `sendToQueue` redelivery)

Only after `PROFILE_PROVISIONING_MAX_RETRIES` (default 5) is exceeded, or on permanent errors / failed republish confirmation, does the message land in the DLQ.

## How to inspect the DLQ

Use the RabbitMQ Management UI (`http://localhost:15672` locally) or `rabbitmqadmin` / `rabbitmqctl`.

1. Open **Queues** → `user-service.profile-provisioning.dlq`.
2. Check **Ready** message count and **Get messages** (ack mode: **Nack message requeue true** while inspecting so you do not lose the payload).
3. For each message note:
   - Body JSON: `eventId`, `userId`, `eventType`, `occurredAt` (no email/password is published).
   - Headers: `x-retry-count`, `x-original-routing-key`, any death/`x-death` metadata.
   - Properties: `messageId` (should match `eventId` when present).

Do not log or paste full broker credentials. Prefer `eventId` / `userId` UUIDs in tickets.

## Transient vs permanent failures

| Class | Typical cause | Consumer behaviour |
| --- | --- | --- |
| Permanent | Invalid JSON, missing/invalid UUIDs, `eventType` mismatch (`PermanentEventError`) | Immediate DLQ (no retry republish) |
| Transient | Database connectivity, Prisma init/request failures, unexpected infra errors (`TransientEventError` or default classification) | Republish to work queue until max retries, then DLQ |
| Republish failure | Broker backpressure / negative confirm while retrying | Original nacked to DLQ **without requeue** (avoids hot-loops) |

Permanent payload defects need a publisher or data fix; replaying the same body will fail again.

## Safe replay

There is **no automated replay CLI** in this codebase. Replay manually and carefully:

1. Confirm the failure cause is resolved (DB healthy, schema present, consumer running).
2. From the DLQ, **move** messages back to `user-service.profile-provisioning` (Management UI shovel / move messages, or a controlled `rabbitmqadmin publish` of the **exact** original body and headers).
3. Preserve `eventId` and payload identity. Prefer keeping `x-retry-count` / `x-original-routing-key` for audit; resetting `x-retry-count` to `0` is acceptable only when the outage is fixed and you intentionally want a fresh retry budget.
4. Process one message or a small batch first; watch User Service logs for successful ack.
5. Do **not** use `nack(..., requeue=true)` in a tight loop against a still-broken dependency.

### Duplicate delivery

Provisioning is idempotent:

- `processed_registration_events.event_id` records successful handling.
- Replayed duplicates skip profile mutation after the event row exists.
- `ensureProfile` never changes an existing Libris ID.

Duplicate or at-least-once replay is therefore expected and safe.

## Verify all profiles were provisioned

Compare Auth users to User Service profiles (read-only SQL; do not write):

```sql
-- auth_db: count users
SELECT COUNT(*) AS auth_users FROM users;

-- user_db: count profiles
SELECT COUNT(*) AS profiles FROM user_profiles;
```

Investigate Auth `user.id` values missing from `user_profiles.id`. Those users need either a successful `UserRegistered.v1` delivery or an approved registration backfill (`apps/auth-service` CLI with `--confirm`).

Also check:

- Auth outbox: pending/failed `UserRegistered.v1` rows.
- Work queue + DLQ depths (should trend to zero after recovery).
- `processed_registration_events` count vs distinct provisioned users.

## Verify all Libris IDs were assigned

```sql
-- user_db
SELECT COUNT(*) AS missing_libris_id
FROM user_profiles
WHERE libris_id IS NULL;
```

A non-zero count means lazy on-read assignment, the Libris ID backfill (`apps/user-service` CLI with `--confirm`), or both still need to run. After backfill or traffic:

```sql
SELECT COUNT(*) AS still_missing
FROM user_profiles
WHERE libris_id IS NULL;
-- expect 0 before enabling NOT NULL migration (Stage 2 follow-up)
```

Dry-run first:

```bash
pnpm --filter user-service exec tsx src/profiles/libris-id-backfill.cli.ts --dry-run
```

## Related commands (manual only)

```bash
# Auth: enqueue UserRegistered.v1 for existing users (writes require --confirm)
pnpm --filter auth-service exec tsx src/auth/user-registration-backfill.cli.ts --dry-run
pnpm --filter auth-service exec tsx src/auth/user-registration-backfill.cli.ts --confirm

# User: assign missing Libris IDs
pnpm --filter user-service exec tsx src/profiles/libris-id-backfill.cli.ts --dry-run
pnpm --filter user-service exec tsx src/profiles/libris-id-backfill.cli.ts --confirm
```

Neither CLI runs during service startup. Consumer enablement remains opt-in via `PROFILE_PROVISIONING_CONSUMER_ENABLED` (default `false`).

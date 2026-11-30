-- CreateEnum
CREATE TYPE "outbox_event_status" AS ENUM ('PENDING', 'PUBLISHED', 'FAILED');

-- AlterTable
-- Additive: existing rows are populated with the constant default 0 (NOT NULL is satisfied by it).
ALTER TABLE "user_profiles" ADD COLUMN     "profile_version" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "aggregate_type" TEXT NOT NULL,
    "aggregate_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "event_version" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "outbox_event_status" NOT NULL DEFAULT 'PENDING',
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "next_retry_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMPTZ(3),
    "locked_by" TEXT,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(3),

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- Hand-written: Prisma cannot express CHECK constraints or partial indexes in the schema.
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_retry_count_non_negative_check" CHECK ("retry_count" >= 0);

ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_event_version_positive_check" CHECK ("event_version" >= 1);

-- published_at is set if and only if the event is PUBLISHED.
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_published_at_matches_status_check" CHECK (
    ("status" = 'PUBLISHED' AND "published_at" IS NOT NULL)
    OR ("status" <> 'PUBLISHED' AND "published_at" IS NULL)
);

-- Serves the publisher's poll: PENDING events that are due, oldest first.
-- Matches ORDER BY next_retry_at, created_at, id. Only PENDING rows are indexed, so the
-- index stays small as PUBLISHED / FAILED rows accumulate.
CREATE INDEX "outbox_events_pending_poll_idx" ON "outbox_events" ("next_retry_at", "created_at", "id") WHERE "status" = 'PENDING';

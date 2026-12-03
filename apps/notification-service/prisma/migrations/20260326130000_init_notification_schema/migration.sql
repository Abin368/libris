-- CreateEnum
CREATE TYPE "notification_type" AS ENUM (
  'USER_FOLLOWED',
  'REVIEW_PUBLISHED',
  'BOOK_COMPLETED',
  'READING_STARTED'
);

-- CreateEnum
CREATE TYPE "notification_resource_type" AS ENUM (
  'USER',
  'BOOK',
  'REVIEW',
  'LIBRARY_ENTRY'
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "type" "notification_type" NOT NULL,
    "actor_id" UUID,
    "resource_type" "notification_resource_type",
    "resource_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "message" VARCHAR(500) NOT NULL,
    "event_id" UUID NOT NULL,
    "delivery_key" VARCHAR(120) NOT NULL,
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "follow_edges" (
    "id" UUID NOT NULL,
    "follower_id" UUID NOT NULL,
    "following_id" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "last_event_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "follow_edges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processed_follow_events" (
    "event_id" UUID NOT NULL,
    "event_type" VARCHAR(80) NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "processed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_follow_events_pkey" PRIMARY KEY ("event_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notifications_delivery_key_key" ON "notifications"("delivery_key");

CREATE INDEX "notifications_recipient_id_created_at_id_idx"
  ON "notifications"("recipient_id", "created_at" DESC, "id" DESC);

CREATE INDEX "notifications_recipient_id_read_at_created_at_idx"
  ON "notifications"("recipient_id", "read_at", "created_at" DESC);

CREATE INDEX "notifications_event_id_idx" ON "notifications"("event_id");

CREATE UNIQUE INDEX "follow_edges_follower_id_following_id_key"
  ON "follow_edges"("follower_id", "following_id");

CREATE INDEX "follow_edges_following_id_active_idx"
  ON "follow_edges"("following_id", "active");

CREATE INDEX "follow_edges_follower_id_idx" ON "follow_edges"("follower_id");

-- Unread lookups: partial index for recipient + unread rows.
CREATE INDEX "notifications_recipient_unread_created_at_idx"
  ON "notifications"("recipient_id", "created_at" DESC, "id" DESC)
  WHERE "read_at" IS NULL;

-- Title/message length guards (Prisma VarChar already constrains; keep explicit CHECKs).
ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_title_not_blank_check"
  CHECK (char_length(btrim("title")) > 0);

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_message_not_blank_check"
  CHECK (char_length(btrim("message")) > 0);

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_resource_pair_check"
  CHECK (
    ("resource_type" IS NULL AND "resource_id" IS NULL)
    OR ("resource_type" IS NOT NULL AND "resource_id" IS NOT NULL)
  );

ALTER TABLE "follow_edges"
  ADD CONSTRAINT "follow_edges_not_self_check"
  CHECK ("follower_id" <> "following_id");

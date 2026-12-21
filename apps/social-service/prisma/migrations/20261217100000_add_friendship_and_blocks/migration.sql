-- Additive M2 friendship / block schema for social_db.
-- Do NOT apply until the project owner has reviewed this SQL.
-- Existing follows, activities, and outbox rows are unchanged.

-- CreateEnum
CREATE TYPE "friend_request_status" AS ENUM (
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'CANCELLED'
);

-- CreateTable
CREATE TABLE "friend_requests" (
    "id" UUID NOT NULL,
    "requester_id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "status" "friend_request_status" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "responded_at" TIMESTAMPTZ(3),

    CONSTRAINT "friend_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "friendships" (
    "id" UUID NOT NULL,
    "user_low_id" UUID NOT NULL,
    "user_high_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "friendships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_blocks" (
    "id" UUID NOT NULL,
    "blocker_id" UUID NOT NULL,
    "blocked_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "friend_requests_recipient_id_status_created_at_idx"
  ON "friend_requests"("recipient_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "friend_requests_requester_id_status_created_at_idx"
  ON "friend_requests"("requester_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "friend_requests_requester_id_recipient_id_status_idx"
  ON "friend_requests"("requester_id", "recipient_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "friendships_user_low_id_user_high_id_key"
  ON "friendships"("user_low_id", "user_high_id");

-- CreateIndex
CREATE INDEX "friendships_user_low_id_idx" ON "friendships"("user_low_id");

-- CreateIndex
CREATE INDEX "friendships_user_high_id_idx" ON "friendships"("user_high_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_blocks_blocker_id_blocked_id_key"
  ON "user_blocks"("blocker_id", "blocked_id");

-- CreateIndex
CREATE INDEX "user_blocks_blocker_id_idx" ON "user_blocks"("blocker_id");

-- CreateIndex
CREATE INDEX "user_blocks_blocked_id_idx" ON "user_blocks"("blocked_id");

-- Hand-written: Prisma cannot express CHECK constraints or partial unique indexes.
ALTER TABLE "friend_requests"
  ADD CONSTRAINT "friend_requests_no_self_request"
  CHECK ("requester_id" <> "recipient_id");

-- responded_at is set iff the request is no longer PENDING.
ALTER TABLE "friend_requests"
  ADD CONSTRAINT "friend_requests_responded_at_matches_status"
  CHECK (
    ("status" = 'PENDING' AND "responded_at" IS NULL)
    OR ("status" <> 'PENDING' AND "responded_at" IS NOT NULL)
  );

-- One pending request per directed pair. Historical non-pending rows remain.
CREATE UNIQUE INDEX "friend_requests_pending_directed_pair_key"
  ON "friend_requests"("requester_id", "recipient_id")
  WHERE "status" = 'PENDING';

ALTER TABLE "friendships"
  ADD CONSTRAINT "friendships_canonical_pair"
  CHECK ("user_low_id" < "user_high_id");

ALTER TABLE "user_blocks"
  ADD CONSTRAINT "user_blocks_no_self_block"
  CHECK ("blocker_id" <> "blocked_id");

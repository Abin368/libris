-- CreateEnum
CREATE TYPE "activity_type" AS ENUM (
  'BOOK_ADDED_TO_LIBRARY',
  'READING_STARTED',
  'READING_PROGRESS_UPDATED',
  'BOOK_COMPLETED',
  'REVIEW_PUBLISHED'
);

-- CreateTable
CREATE TABLE "follows" (
    "id" UUID NOT NULL,
    "follower_id" UUID NOT NULL,
    "following_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "follows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activities" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "book_id" UUID NOT NULL,
    "activity_type" "activity_type" NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "review_id" UUID,
    "library_entry_id" UUID,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "activities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "follows_follower_id_following_id_key" ON "follows"("follower_id", "following_id");

-- CreateIndex
CREATE INDEX "follows_follower_id_idx" ON "follows"("follower_id");

-- CreateIndex
CREATE INDEX "follows_following_id_idx" ON "follows"("following_id");

-- CreateIndex
CREATE UNIQUE INDEX "activities_event_id_key" ON "activities"("event_id");

-- CreateIndex
CREATE INDEX "activities_actor_id_occurred_at_id_idx" ON "activities"("actor_id", "occurred_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "activities_occurred_at_id_idx" ON "activities"("occurred_at" DESC, "id" DESC);

-- Partial unique: one published-review activity per review (update-on-edit).
CREATE UNIQUE INDEX "activities_review_published_review_id_key"
  ON "activities"("activity_type", "review_id")
  WHERE "review_id" IS NOT NULL;

-- Hand-written CHECK: users cannot follow themselves.
ALTER TABLE "follows"
  ADD CONSTRAINT "follows_no_self_follow"
  CHECK ("follower_id" <> "following_id");
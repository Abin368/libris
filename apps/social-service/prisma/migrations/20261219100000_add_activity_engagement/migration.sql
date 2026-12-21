-- Additive M3 activity engagement schema for social_db.
-- Do NOT apply until the project owner has reviewed this SQL.
-- Existing activities, follows, friendships, blocks and outbox rows are unchanged.

-- CreateTable
CREATE TABLE "activity_likes" (
    "id" UUID NOT NULL,
    "activity_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_likes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_comments" (
    "id" UUID NOT NULL,
    "activity_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" VARCHAR(1000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "edited_at" TIMESTAMPTZ(3),

    CONSTRAINT "activity_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "activity_likes_activity_id_user_id_key"
  ON "activity_likes"("activity_id", "user_id");

-- CreateIndex
CREATE INDEX "activity_likes_user_id_idx" ON "activity_likes"("user_id");

-- CreateIndex
CREATE INDEX "activity_comments_activity_id_created_at_id_idx"
  ON "activity_comments"("activity_id", "created_at", "id");

-- CreateIndex (per-user comment rate limit)
CREATE INDEX "activity_comments_author_id_created_at_idx"
  ON "activity_comments"("author_id", "created_at");

-- CreateIndex (reading-progress coalescing lookup per reader and book)
CREATE INDEX "activities_actor_id_book_id_activity_type_occurred_at_idx"
  ON "activities"("actor_id", "book_id", "activity_type", "occurred_at" DESC);

-- AddForeignKey (same database; activities are only ever soft-deleted)
ALTER TABLE "activity_likes"
  ADD CONSTRAINT "activity_likes_activity_id_fkey"
  FOREIGN KEY ("activity_id") REFERENCES "activities"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_comments"
  ADD CONSTRAINT "activity_comments_activity_id_fkey"
  FOREIGN KEY ("activity_id") REFERENCES "activities"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: Prisma cannot express CHECK constraints.
ALTER TABLE "activity_comments"
  ADD CONSTRAINT "activity_comments_body_not_blank"
  CHECK (char_length(btrim("body")) BETWEEN 1 AND 1000);
